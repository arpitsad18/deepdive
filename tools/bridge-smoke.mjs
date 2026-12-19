#!/usr/bin/env node
/**
 * Minimal end-to-end smoke test for the DeepDive bridge.
 *
 * Usage:
 *   node tools/bridge-smoke.mjs "Who are you?"
 *
 * Reads ~/.config/deepdive/bridge.json (or $DEEPDIVE_CONFIG_DIR), opens the
 * SSE event stream, sends one message, prints token deltas as they arrive, and
 * exits 0 once the assistant finishes with a non-empty answer.
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const prompt = process.argv.slice(2).join(' ').trim() || 'Introduce yourself in one short sentence.'
const configDir = process.env.DEEPDIVE_CONFIG_DIR || join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'deepdive')
const descriptorPath = join(configDir, 'bridge.json')

let descriptor
try {
  descriptor = JSON.parse(readFileSync(descriptorPath, 'utf8'))
} catch (error) {
  console.error(`No bridge descriptor at ${descriptorPath}. Is DeepSeek Harness running with the DeepDive companion bundle enabled?`)
  process.exit(2)
}

const { port, token, sessionId } = descriptor
if (typeof port !== 'number' || typeof token !== 'string') {
  console.error('Malformed bridge descriptor.')
  process.exit(2)
}

const started = Date.now()
let firstTokenAt
let sent = false
let answer = ''
let finished = false
let events = 0
const timeout = setTimeout(() => {
  console.error(`\n[timeout] no completion after 90s; ${events} events received.`)
  process.exit(1)
}, 90_000)

function finish(code) {
  clearTimeout(timeout)
  if (finished) return
  finished = true
  try { request.destroy() } catch { /* already closed */ }
  process.exit(code)
}

const request = (await import('node:http')).request({
  host: '127.0.0.1',
  port,
  path: '/events',
  method: 'GET',
  headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
}, (response) => {
  if (response.statusCode !== 200) {
    console.error(`bridge returned HTTP ${response.statusCode}`)
    finish(1)
    return
  }
  response.setEncoding('utf8')
  response.on('data', (block) => {
    for (const line of block.split(/\r?\n/)) {
      if (!line.startsWith('data: ')) continue
      let event
      try { event = JSON.parse(line.slice(6)) } catch { continue }
      events += 1
      if (event.type === 'hello') {
        console.log(`[hello] session=${event.sessionId} model=${event.model} status=${event.status}`)
        if (!sent) {
          sent = true
          void sendPrompt(event.sessionId)
        }
      } else if (event.type === 'token') {
        if (firstTokenAt === undefined) firstTokenAt = Date.now()
        answer += event.text
        process.stdout.write(event.text)
      } else if (event.type === 'assistant_error') {
        console.error(`\n[error] ${event.message}`)
      } else if (event.type === 'assistant_done') {
        if (event.text && answer.trim() === '') {
          // Tokens may have been missed if the provider did not stream them.
          answer = event.text
          process.stdout.write(event.text)
        }
        process.stdout.write('\n')
        console.log(`[done] error=${Boolean(event.error)} cancelled=${Boolean(event.cancelled)} chars=${answer.length} firstToken=${firstTokenAt ? `${firstTokenAt - started}ms` : 'n/a'} total=${Date.now() - started}ms`)
        finish(answer.trim() !== '' && !event.error ? 0 : 1)
      } else if (event.type === 'error' && event.fatal) {
        console.error(`\n[fatal] ${event.message}`)
      }
    }
  })
  response.on('end', () => {
    if (!finished) {
      console.error('\n[stream closed before completion]')
      finish(1)
    }
  })
})

request.on('error', (error) => {
  console.error(`bridge request failed: ${error.message}`)
  finish(1)
})
request.end()

async function sendPrompt(sessionId) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/message`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: prompt }),
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok || !body.ok) {
      console.error(`message rejected: HTTP ${response.status} ${JSON.stringify(body)}`)
      finish(1)
    } else {
      console.log(`[sent] id=${body.id} session=${sessionId}`)
    }
  } catch (error) {
    console.error(`message request failed: ${error.message}`)
    finish(1)
  }
}
