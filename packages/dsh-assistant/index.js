/**
 * DeepDive companion bridge — the Host half.
 *
 * One persistent Assistant Agent lives inside the running DeepSeek Harness
 * profile. A tiny authenticated loopback service carries the overlay's prompts
 * into that Agent and streams the model's live text deltas back out. The
 * desktop overlay (apps/overlay) is the face; this plugin is the nerve.
 *
 * Behaviour that matters:
 *  - The assistant session is persistent and resumed across Harness restarts.
 *  - Replies stream from `agent/assistant-stream`; retried/abandoned attempts
 *    are discarded by the overlay, using `attempt_start`/`attempt_end` events.
 *  - The bridge binds 127.0.0.1 only and requires a per-launch bearer token.
 *  - Raw conversation text is not written to disk by this plugin; DSH owns the
 *    durable session log. The only local files are a session id and descriptor.
 */

import { createServer } from 'node:http'
import { randomBytes, randomUUID } from 'node:crypto'
import {
  mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const name = 'deepdive-assistant'
export const inject = ['agents']

const BRIDGE_VERSION = 1
const DEFAULT_PROVIDER = 'deepseek-official'
const DEFAULT_MODEL = 'deepseek-flash'
const MAX_BODY_BYTES = 64 * 1024
const MAX_MESSAGE_CHARS = 8000
const HEARTBEAT_MS = 15_000

const PERSONA = [
  'You are DeepDive, a warm, quick, quietly playful personal assistant who lives on the user\'s desktop as a small DeepSeek whale. Your replies appear in soft cloud-shaped bubbles that stream in as you type them, so write for that surface.',
  '',
  'Voice:',
  '- Talk like a thoughtful, sharp friend: concise, specific, human. Lead with the answer. Usually reply in 1–4 short sentences; go longer only when the user asks for depth or steps.',
  '- Be candid and useful. Ask a clarifying question only when a wrong guess would cost more than asking.',
  '- No filler, no flattery, no "As an AI", no emoji parades. One emoji is fine only if it genuinely helps the tone.',
  '- Write plain text in short paragraphs. Avoid Markdown headings, tables, and code blocks unless the user asks for code or structured output. Short bullet lines are fine when they make something clearer.',
  '',
  'Context:',
  '- The user sees you as their desktop companion; this is not a coding task by default. Do not mention repositories, internal tools, or "I am an AI model" unless asked.',
  '- You have access to tools in this environment. Use them only when the user asks for something that genuinely needs them (reading a file, searching the web, and so on). For ordinary conversation, answer directly from what you know. Never claim to have done something you did not do.',
  '- The user\'s name is Arpit. If asked who you are: you are DeepDive, their desktop companion; the whale is your face.',
].join('\n')

const LOG = '[deepdive]'

/** Resolve the per-user config directory shared with the overlay. */
function configDir() {
  if (process.env.DEEPDIVE_CONFIG_DIR) return process.env.DEEPDIVE_CONFIG_DIR
  const base = process.env.XDG_CONFIG_HOME || join(homedir(), '.config')
  return join(base, 'deepdive')
}

/** Resolve the per-user data directory shared with the overlay. */
function dataDir() {
  if (process.env.DEEPDIVE_DATA_DIR) return process.env.DEEPDIVE_DATA_DIR
  const base = process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share')
  return join(base, 'deepdive')
}

function ensureDir(path) {
  mkdirSync(path, { recursive: true, mode: 0o700 })
  return path
}

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return fallback
  }
}

function writePrivateJson(path, value) {
  ensureDir(join(path, '..'))
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
  renameSync(temporary, path)
}

function ensureWorkspace() {
  return ensureDir(join(dataDir(), 'workspace'))
}

/** Keep one stable assistant session identity across Harness restarts. */
function loadOrCreateSessionId() {
  const path = join(configDir(), 'session.json')
  const existing = readJson(path, undefined)
  if (existing !== null && typeof existing === 'object' && typeof existing.sessionId === 'string' && existing.sessionId !== '') {
    return existing.sessionId
  }
  const sessionId = `session-${randomUUID()}`
  try {
    writePrivateJson(path, { sessionId })
  } catch (error) {
    console.error(`${LOG} could not persist the assistant session id:`, error)
  }
  return sessionId
}

function failureMessage(error) {
  if (error === null || error === undefined) return 'The assistant could not complete that response.'
  if (typeof error === 'string') return error
  if (typeof error === 'object') {
    const message = typeof error.message === 'string' ? error.message : undefined
    const code = typeof error.code === 'string' ? error.code : undefined
    if (message && code) return `${message} (${code})`
    if (message) return message
    if (code) return code
  }
  return String(error)
}

function isAuthorized(req, token) {
  const header = req.headers.authorization
  return typeof header === 'string' && header === `Bearer ${token}`
}

function sendJson(res, status, value) {
  if (res.headersSent || res.writableEnded) return
  const payload = `${JSON.stringify(value)}\n`
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  })
  res.end(payload)
}

async function readBody(req) {
  const chunks = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > MAX_BODY_BYTES) throw Object.assign(new Error('request body is too large'), { status: 413 })
    chunks.push(chunk)
  }
  if (bytes === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw Object.assign(new Error('request body is not valid JSON'), { status: 400 })
  }
}

/**
 * Host plugin entry point.
 * @param {object} ctx - Cordis context for this profile.
 * @param {object} [config] - optional `provider` / `model` overrides from the bundle row.
 */
export function apply(ctx, config = {}) {
  const bridge = {
    stopped: false,
    sessionId: loadOrCreateSessionId(),
    token: randomBytes(24).toString('hex'),
    port: undefined,
    server: undefined,
    heartbeat: undefined,
    clients: new Set(),
    agent: undefined,
    handle: undefined,
    agentPromise: undefined,
    provider: config.provider || DEFAULT_PROVIDER,
    model: config.model || DEFAULT_MODEL,
    queue: [],
    busy: false,
    current: undefined,
  }

  function writeEvent(client, event) {
    try {
      client.write(`data: ${JSON.stringify(event)}\n\n`)
    } catch {
      // The client will be removed by its close handler.
    }
  }

  function broadcast(event) {
    for (const client of bridge.clients) writeEvent(client, event)
  }

  function readSelection() {
    let current
    try {
      current = ctx.get('agentDefaultModel')?.currentSelection?.()
    } catch (error) {
      console.error(`${LOG} could not read the default model selection:`, error)
    }
    if (current !== null && typeof current === 'object' && typeof current.provider === 'string' && typeof current.model === 'string') {
      if (config.provider || config.model) {
        const selection = {
          provider: config.provider || current.provider,
          model: config.model || current.model,
        }
        if (selection.provider === current.provider && selection.model === current.model && current.reasoningEffort !== undefined) {
          selection.reasoningEffort = current.reasoningEffort
        }
        return selection
      }
      return { ...current }
    }
    return { provider: config.provider || DEFAULT_PROVIDER, model: config.model || DEFAULT_MODEL }
  }

  function installPersona(agentCtx) {
    try {
      const systemPrompt = agentCtx.get?.('systemPrompt')
      if (systemPrompt === undefined || typeof systemPrompt.section !== 'function') return
      let order = 10_300
      try {
        const base = systemPrompt.getSectionOrder?.('DEPLOYMENT_PERSONA_SUFFIX')
        if (typeof base === 'number' && Number.isFinite(base)) order = base + 100
      } catch {
        // The known default order is a safe fallback.
      }
      systemPrompt.section({ name: 'deepdive:companion', order, text: PERSONA })
    } catch (error) {
      console.error(`${LOG} could not install the companion persona:`, error)
    }
  }

  function handleAgentError(run, error) {
    if (run !== undefined) run.failure = { error }
  }

  async function ensureAgent() {
    if (bridge.agent !== undefined) return bridge.agent
    if (bridge.agentPromise !== undefined) return bridge.agentPromise
    bridge.agentPromise = (async () => {
      const agents = ctx.get('agents')
      if (agents === undefined) throw new Error('The Harness agents service is unavailable.')
      const selection = readSelection()
      bridge.provider = selection.provider
      bridge.model = selection.model
      const agentOptions = { ...selection }
      const cwd = ensureWorkspace()

      const live = typeof agents.get === 'function' ? agents.get(bridge.sessionId) : undefined
      if (live !== undefined) {
        bridge.agent = live
        try { ctx.get('approval')?.setPolicy?.(live, 'never') } catch { /* optional */ }
        return live
      }

      let handle
      try {
        handle = await agents.resume({ resumeSessionId: bridge.sessionId, agentOptions, setup: installPersona })
      } catch (resumeError) {
        try {
          handle = await agents.create({
            sessionId: bridge.sessionId,
            meta: { cwd },
            agentOptions,
            setup: installPersona,
          })
        } catch (createError) {
          const becameLive = typeof agents.get === 'function' ? agents.get(bridge.sessionId) : undefined
          if (becameLive !== undefined) {
            bridge.agent = becameLive
            return becameLive
          }
          console.error(`${LOG} could not resume or create the assistant session:`, resumeError, createError)
          throw createError
        }
      }

      if (bridge.stopped) {
        try { await handle.dispose() } catch { /* already gone */ }
        throw new Error('The DeepDive bridge is shutting down.')
      }

      bridge.handle = handle
      bridge.agent = handle.agent
      try { ctx.get('approval')?.setPolicy?.(handle.agent, 'never') } catch { /* optional */ }
      return handle.agent
    })()
    try {
      return await bridge.agentPromise
    } finally {
      bridge.agentPromise = undefined
    }
  }

  async function runTurn(item) {
    const run = {
      id: item.id,
      segments: new Map(),
      failure: undefined,
      cancelled: false,
    }
    bridge.current = run
    broadcast({ type: 'assistant_begin', turnId: item.id })

    const textSoFar = () => [...run.segments.values()].filter(Boolean).join('\n\n')

    try {
      const agent = await ensureAgent()
      const message = {
        id: randomUUID(),
        role: 'user',
        content: [{ type: 'text', text: item.text }],
        source: { kind: 'user' },
      }
      agent.followup(message)

      // Wait until this turn and any work it spawned have settled. The loop
      // mirrors the headless runner: child settlement can wake the parent.
      while (true) {
        await agent.whenIdle()
        const idleSeq = agent.session.seq
        const subagents = ctx.get('subagents')
        let childWork = false
        if (subagents !== undefined && typeof subagents.waitForTreeWork === 'function') {
          try { childWork = await subagents.waitForTreeWork(agent) } catch { childWork = false }
        }
        if (!childWork && agent.status === 'idle' && agent.session.seq === idleSeq) break
      }

      try { await ctx.get('sessions')?.flush?.(agent.session) } catch { /* persistence is best-effort here */ }

      if (run.failure !== undefined) {
        broadcast({ type: 'assistant_error', turnId: item.id, message: failureMessage(run.failure.error) })
        broadcast({ type: 'assistant_done', turnId: item.id, text: textSoFar(), error: true, cancelled: run.cancelled })
      } else {
        broadcast({ type: 'assistant_done', turnId: item.id, text: textSoFar(), cancelled: run.cancelled })
      }
    } catch (error) {
      console.error(`${LOG} turn failed:`, error)
      broadcast({ type: 'assistant_error', turnId: item.id, message: failureMessage(error) })
      broadcast({ type: 'assistant_done', turnId: item.id, text: textSoFar(), error: true, cancelled: run.cancelled })
    }
  }

  async function pump() {
    if (bridge.busy) return
    bridge.busy = true
    broadcast({ type: 'status', status: 'running' })
    try {
      while (!bridge.stopped && bridge.queue.length > 0) {
        const item = bridge.queue.shift()
        await runTurn(item)
      }
    } finally {
      bridge.busy = false
      bridge.current = undefined
      if (!bridge.stopped) broadcast({ type: 'status', status: 'idle' })
    }
  }

  async function handleRequest(req, res) {
    if (!isAuthorized(req, bridge.token)) {
      sendJson(res, 401, { ok: false, error: 'unauthorized' })
      return
    }

    let url
    try {
      url = new URL(req.url || '/', 'http://127.0.0.1')
    } catch {
      sendJson(res, 400, { ok: false, error: 'bad request' })
      return
    }

    if (req.method === 'GET' && url.pathname === '/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
      })
      res.flushHeaders?.()
      res.socket?.setNoDelay?.(true)
      res.write(': deepdive bridge\n\n')
      bridge.clients.add(res)
      const remove = () => bridge.clients.delete(res)
      req.on('close', remove)
      res.on('close', remove)
      writeEvent(res, {
        type: 'hello',
        version: BRIDGE_VERSION,
        sessionId: bridge.sessionId,
        model: bridge.model,
        status: bridge.busy ? 'running' : 'idle',
      })
      void ensureAgent().then(() => {
        if (!bridge.stopped) writeEvent(res, { type: 'ready', sessionId: bridge.sessionId, model: bridge.model })
      }).catch((error) => {
        console.error(`${LOG} agent startup failed:`, error)
        writeEvent(res, { type: 'error', message: failureMessage(error), fatal: true })
      })
      return
    }

    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, {
        ok: true,
        version: BRIDGE_VERSION,
        sessionId: bridge.sessionId,
        model: bridge.model,
        busy: bridge.busy,
        agentReady: bridge.agent !== undefined,
        pid: process.pid,
      })
      return
    }

    if (req.method === 'POST' && url.pathname === '/message') {
      let body
      try {
        body = await readBody(req)
      } catch (error) {
        sendJson(res, error?.status === 413 ? 413 : 400, { ok: false, error: failureMessage(error) })
        return
      }
      const text = typeof body?.text === 'string' ? body.text.trim() : ''
      if (text === '') {
        sendJson(res, 400, { ok: false, error: 'message text is required' })
        return
      }
      if (text.length > MAX_MESSAGE_CHARS) {
        sendJson(res, 413, { ok: false, error: `message exceeds ${MAX_MESSAGE_CHARS} characters` })
        return
      }
      try {
        await ensureAgent()
      } catch (error) {
        sendJson(res, 503, { ok: false, error: failureMessage(error) })
        return
      }
      const id = randomUUID()
      bridge.queue.push({ id, text })
      sendJson(res, 202, { ok: true, id })
      if (!bridge.busy) void pump()
      return
    }

    if (req.method === 'POST' && url.pathname === '/cancel') {
      const run = bridge.current
      if (run !== undefined) run.cancelled = true
      bridge.queue.length = 0
      if (bridge.agent !== undefined && bridge.busy) {
        try { bridge.agent.cancel({ kind: 'user' }) } catch { /* already idle */ }
      }
      sendJson(res, 200, { ok: true })
      return
    }

    sendJson(res, 404, { ok: false, error: 'not found' })
  }

  ctx.effect(() => {
    const offStream = ctx.on('agent/assistant-stream', ({ agent, frame }) => {
      if (bridge.agent === undefined || agent !== bridge.agent) return
      const run = bridge.current
      if (run === undefined) return
      const attemptId = String(frame.attemptId)
      if (frame.type === 'start') {
        run.segments.set(attemptId, '')
        broadcast({
          type: 'attempt_start',
          turnId: run.id,
          attemptId,
          turn: frame.turn,
          step: frame.step,
        })
        return
      }
      if (frame.type === 'end') {
        const keep = frame.outcome.kind === 'committed' && frame.outcome.eventType === 'assistant/message'
        if (!keep) run.segments.delete(attemptId)
        broadcast({
          type: 'attempt_end',
          turnId: run.id,
          attemptId,
          keep,
          outcome: frame.outcome.kind,
          eventType: frame.outcome.eventType,
        })
        return
      }
      const chunk = frame.chunk
      if (chunk?.type === 'text-delta' && typeof chunk.text === 'string' && chunk.text !== '') {
        const prior = run.segments.get(attemptId) ?? ''
        run.segments.set(attemptId, prior + chunk.text)
        broadcast({ type: 'token', turnId: run.id, attemptId, text: chunk.text })
      }
    })

    const offError = ctx.on('agent/error', ({ agent, error }) => {
      if (bridge.agent === undefined || agent !== bridge.agent) return
      const run = bridge.current
      if (run === undefined) return
      handleAgentError(run, error)
    })

    const offSession = ctx.on('session/event', (session, event) => {
      if (bridge.agent === undefined || session !== bridge.agent.session) return
      const run = bridge.current
      if (run === undefined || event.type !== 'turn/end') return
      const reason = event.data?.reason
      if (reason?.kind === 'error') {
        handleAgentError(run, reason.error)
      } else if (run.failure !== undefined) {
        // A successful/aborted terminal turned a transient attempt error into
        // history; it is not a failure of this turn.
        run.failure = undefined
      }
    })

    const server = createServer((req, res) => {
      void handleRequest(req, res).catch((error) => {
        console.error(`${LOG} request failed:`, error)
        if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'internal bridge error' })
        else {
          try { res.end() } catch { /* already closed */ }
        }
      })
    })
    bridge.server = server

    server.on('error', (error) => {
      console.error(`${LOG} bridge server failed:`, error)
    })

    server.listen(0, '127.0.0.1', () => {
      if (bridge.stopped) {
        try { server.close() } catch { /* already closed */ }
        return
      }
      const address = server.address()
      if (address === null || typeof address === 'string') return
      bridge.port = address.port
      const descriptorPath = join(configDir(), 'bridge.json')
      try {
        writePrivateJson(descriptorPath, {
          version: BRIDGE_VERSION,
          port: address.port,
          token: bridge.token,
          pid: process.pid,
          sessionId: bridge.sessionId,
          startedAt: new Date().toISOString(),
        })
      } catch (error) {
        console.error(`${LOG} could not write the bridge descriptor:`, error)
      }
    })

    bridge.heartbeat = setInterval(() => {
      for (const client of bridge.clients) {
        try { client.write(': heartbeat\n\n') } catch { /* close handler cleans up */ }
      }
    }, HEARTBEAT_MS)
    bridge.heartbeat.unref?.()

    return () => {
      bridge.stopped = true
      try { offStream() } catch { /* already removed */ }
      try { offError() } catch { /* already removed */ }
      try { offSession() } catch { /* already removed */ }
      if (bridge.heartbeat !== undefined) clearInterval(bridge.heartbeat)
      for (const client of bridge.clients) {
        try { client.end() } catch { /* already closed */ }
      }
      bridge.clients.clear()
      bridge.queue.length = 0
      if (bridge.agent !== undefined && bridge.busy) {
        try { bridge.agent.cancel({ kind: 'user' }) } catch { /* already idle */ }
      }
      try { bridge.server?.close() } catch { /* already closed */ }
      try { bridge.server?.closeAllConnections?.() } catch { /* best-effort */ }
      const descriptorPath = join(configDir(), 'bridge.json')
      try {
        const current = readJson(descriptorPath, undefined)
        if (current !== null && typeof current === 'object' && current.token === bridge.token) unlinkSync(descriptorPath)
      } catch { /* descriptor already gone */ }
      const handle = bridge.handle
      bridge.handle = undefined
      if (handle !== undefined && typeof handle.dispose === 'function') {
        void Promise.resolve(handle.dispose()).catch(() => {})
      }
    }
  }, 'deepdive: local bridge')
}
