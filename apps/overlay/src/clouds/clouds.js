/**
 * Reply clouds renderer.
 *
 * Keeps a small, serialisable turn log (last few turns) in localStorage and
 * renders the newest two groups as cloud boxes. The main process owns the SSE
 * connection and relays bridge events and accepted user messages; this page
 * only decides how the conversation should look.
 *
 * The cloud window is click-through, so nothing here needs pointer handlers.
 * All model text is written with textContent; no reply HTML is ever parsed.
 */

const api = window.deepdive
if (api === undefined) throw new Error('DeepDive preload bridge is unavailable.')

const root = document.querySelector('.cloud-root')
const content = document.getElementById('content')
const thread = document.getElementById('thread')
const activityDock = document.getElementById('activityDock')

const STORAGE_KEY = 'deepdive.thread.v1'
const MAX_HISTORY_TURNS = 16
const MAX_VISIBLE_TURNS = 2
const THINKING_FALLBACK = 'That reply was interrupted.'

/**
 * One small animated scene per kind of work. All geometry is local SVG; the
 * classes are the animation hooks in clouds.css. The whale and the work bubble
 * are the only motion in this window, so the scenes stay tiny and deliberate.
 */
const SCENES = {
  thinking: `<svg viewBox="0 0 36 36" aria-hidden="true" focusable="false"><circle class="th-dot th-dot--a" cx="11" cy="18" r="3.2"/><circle class="th-dot th-dot--b" cx="18" cy="18" r="4"/><circle class="th-dot th-dot--c" cx="25" cy="18" r="3.2"/></svg>`,
  analysis: `<svg viewBox="0 0 36 36" aria-hidden="true" focusable="false"><rect x="6" y="5" width="24" height="26" rx="5" fill="#fff" stroke="#c9d4ff" stroke-width="1.4"/><rect x="10" y="10.5" width="16" height="2.2" rx="1.1" fill="#dbe3ff"/><rect x="10" y="15" width="12" height="2.2" rx="1.1" fill="#dbe3ff"/><rect x="10" y="19.5" width="14" height="2.2" rx="1.1" fill="#dbe3ff"/><rect x="10" y="24" width="9" height="2.2" rx="1.1" fill="#dbe3ff"/><g class="an-scan"><rect x="7.5" y="8" width="21" height="3.4" rx="1.7" fill="#4d6bfe" opacity=".22"/></g><circle class="an-node an-node--a" cx="27" cy="7" r="1.9"/><circle class="an-node an-node--b" cx="8" cy="29" r="1.4"/></svg>`,
  tool: `<svg viewBox="0 0 36 36" aria-hidden="true" focusable="false"><g class="tool-gear"><circle cx="17" cy="18" r="8" fill="none" stroke="#4d6bfe" stroke-width="3.2" stroke-dasharray="4.2 3.1"/><circle cx="17" cy="18" r="3.2" fill="#4d6bfe"/></g><path class="tool-spark" d="M28 9.5l1.2 2.6 2.8.4-2 2 .5 2.8-2.5-1.3-2.5 1.3.5-2.8-2-2 2.8-.4z" fill="#9fb2ff"/></svg>`,
  web_search: `<svg viewBox="0 0 36 36" aria-hidden="true" focusable="false"><g class="search-glass"><circle cx="15" cy="15" r="7.2" fill="rgba(255,255,255,.7)" stroke="#4d6bfe" stroke-width="2.6"/><path d="M20.4 20.4L28 28" fill="none" stroke="#4d6bfe" stroke-width="2.8" stroke-linecap="round"/><path d="M11.5 12.5a4.8 4.8 0 0 1 4-2" fill="none" stroke="#a9b8ff" stroke-width="1.6" stroke-linecap="round"/></g><circle class="search-pip search-pip--a" cx="29" cy="8" r="1.7" fill="#4d6bfe"/><circle class="search-pip search-pip--b" cx="5.5" cy="25.5" r="1.2" fill="#9fb2ff"/><circle class="search-pip search-pip--c" cx="30" cy="24" r="1.2" fill="#9fb2ff"/></svg>`,
  fetch: `<svg viewBox="0 0 36 36" aria-hidden="true" focusable="false"><g class="fetch-page"><rect x="8" y="5" width="17" height="21" rx="3.5" fill="#fff" stroke="#c9d4ff" stroke-width="1.4"/><path d="M16.5 10v8m0 0l-3.2-3.2M16.5 18l3.2-3.2" fill="none" stroke="#4d6bfe" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="fetch-arrow"/></g><g class="fetch-tray"><path d="M8 28h19" fill="none" stroke="#4d6bfe" stroke-width="2.6" stroke-linecap="round"/><path d="M12 28v3h11v-3" fill="none" stroke="#b6c5ff" stroke-width="1.7" stroke-linejoin="round"/></g><circle class="fetch-pip" cx="28.5" cy="10" r="1.6" fill="#4d6bfe"/></svg>`,
  team: `<svg viewBox="0 0 36 36" aria-hidden="true" focusable="false"><g class="team-whale team-whale--back"><path d="M15 21.5c0-4 3.4-6.8 7.8-6.8 3.4 0 5.8 1.7 6.8 4.2l2.5-2.3v5.9l-2.5-1.6c-1 3-3.9 4.9-7.5 4.9-4.4 0-7.1-1.7-7.1-4.3z" fill="#9fb2ff"/><circle cx="22.7" cy="18.2" r="1.2" fill="#fff"/><circle cx="23" cy="18.2" r=".65" fill="#1c2754"/></g><g class="team-whale team-whale--front"><path d="M3 23.4c0-4 3.4-6.8 7.8-6.8 3.4 0 5.8 1.7 6.8 4.2l2.4-2.3v5.9l-2.4-1.6c-1 3-3.9 4.9-7.5 4.9-4.4 0-7.1-1.7-7.1-4.3z" fill="#4d6bfe"/><path d="M4.2 24.5c1.8 2.8 5.9 3.2 9.3 2.2-2.3 2.3-7.3 2.4-9.3-.8z" fill="#fff" opacity=".9"/><circle cx="9.4" cy="20.2" r="1.3" fill="#fff"/><circle cx="9.7" cy="20.2" r=".7" fill="#1c2754"/></g><circle class="team-dot team-dot--a" cx="30" cy="26.5" r="1.4" fill="#4d6bfe"/><circle class="team-dot team-dot--b" cx="3" cy="9" r="1.1" fill="#9fb2ff"/></svg>`,
}

const ACTIVITY_COPY = {
  thinking: { title: 'Thinking', sub: 'finding the thread' },
  analysis: { title: 'Analyzing', sub: 'reading what came back' },
  tool: { title: 'Using a tool', sub: 'working on it' },
  web_search: { title: 'Searching the web', sub: 'sifting sources' },
  fetch: { title: 'Fetching a page', sub: 'pulling in the source' },
  team: { title: 'Helpers on it', sub: 'working alongside you' },
}

/** @type {{ sessionId: string | null, turns: Array<any> }} */
const state = { sessionId: null, turns: [] }
/** @type {{ kind: string | null, tool: string | null, count: number | null }} */
const activity = { kind: null, tool: null, count: null }
/** @type {Map<string, any>} */
const turnsById = new Map()

let saveTimer
let measureQueued = false
let saveQueued = false

function makeAssistant() {
  return {
    status: 'thinking',
    text: '',
    error: null,
    cancelled: false,
    attempts: new Map(),
  }
}

function ensureTurn(id) {
  let turn = turnsById.get(id)
  if (turn === undefined) {
    turn = { id, user: null, assistant: null }
    turnsById.set(id, turn)
    state.turns.push(turn)
  }
  return turn
}

function ensureAssistant(turn) {
  if (turn.assistant === null || turn.assistant === undefined) turn.assistant = makeAssistant()
  return turn.assistant
}

function assistantText(assistant) {
  if (assistant.attempts instanceof Map && assistant.attempts.size > 0) {
    const joined = [...assistant.attempts.values()].filter(Boolean).join('\n\n')
    if (joined !== '') return joined
  }
  return assistant.text || ''
}

/**
 * The cloud shows model text literally. A little display-only softening keeps
 * Markdown emphasis and link syntax from leaking into the compact bubbles;
 * the raw text stays intact in the cache and the Harness session.
 */
function softenMarkdown(text) {
  return text
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1 ($2)')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
}

function trimHistory() {
  while (state.turns.length > MAX_HISTORY_TURNS) {
    const removed = state.turns.shift()
    if (removed !== undefined) turnsById.delete(removed.id)
  }
}

function clearConversation() {
  state.turns.length = 0
  turnsById.clear()
}

function serialise() {
  return {
    sessionId: state.sessionId,
    turns: state.turns.slice(-MAX_HISTORY_TURNS).map((turn) => ({
      id: turn.id,
      user: turn.user,
      assistant: turn.assistant === null ? null : {
        status: turn.assistant.status,
        text: assistantText(turn.assistant),
        error: turn.assistant.error ?? null,
        cancelled: Boolean(turn.assistant.cancelled),
      },
    })),
  }
}

function saveNow() {
  saveQueued = false
  clearTimeout(saveTimer)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serialise()))
  } catch {
    // A full or unavailable localStorage should never stop the conversation.
  }
}

function persist() {
  if (saveQueued) return
  saveQueued = true
  clearTimeout(saveTimer)
  saveTimer = setTimeout(saveNow, 180)
}

function loadStoredHistory() {
  let saved
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
  } catch {
    return
  }
  if (saved === null || typeof saved !== 'object') return
  state.sessionId = typeof saved.sessionId === 'string' ? saved.sessionId : null
  if (!Array.isArray(saved.turns)) return

  for (const raw of saved.turns.slice(-MAX_HISTORY_TURNS)) {
    if (raw === null || typeof raw !== 'object' || typeof raw.id !== 'string' || raw.id === '') continue
    const turn = ensureTurn(raw.id)
    if (raw.user !== null && typeof raw.user === 'object' && typeof raw.user.text === 'string') {
      turn.user = { text: raw.user.text, ts: Number(raw.user.ts) || 0 }
    }
    if (raw.assistant !== null && typeof raw.assistant === 'object') {
      let status = ['done', 'error', 'cancelled', 'thinking', 'streaming'].includes(raw.assistant.status)
        ? raw.assistant.status
        : 'done'
      let text = typeof raw.assistant.text === 'string' ? raw.assistant.text : ''
      let error = typeof raw.assistant.error === 'string' ? raw.assistant.error : null
      if (status === 'thinking' || status === 'streaming') {
        if (text.trim() !== '') status = 'done'
        else {
          status = 'error'
          error = THINKING_FALLBACK
        }
      }
      if (status === 'done' && text.trim() === '') {
        status = 'error'
        error = error || 'No reply was returned.'
      }
      turn.assistant = {
        status,
        text,
        error,
        cancelled: status === 'cancelled',
        attempts: new Map(),
      }
    }
  }
  trimHistory()
}

function buildThinkingDots() {
  const dots = document.createElement('span')
  dots.className = 'thinking'
  dots.setAttribute('aria-label', 'DeepDive is thinking')
  for (let index = 0; index < 3; index += 1) dots.appendChild(document.createElement('i'))
  return dots
}

function buildCloud(assistant) {
  const content = assistantText(assistant)
  const failed = assistant.status === 'error'
  const cancelled = assistant.status === 'cancelled'

  const cloud = document.createElement('div')
  cloud.className = 'cloud'
  if (failed) cloud.classList.add('cloud--error')
  if (cancelled) cloud.classList.add('cloud--cancelled')

  const shape = document.createElement('div')
  shape.className = 'cloud__shape'
  shape.setAttribute('aria-hidden', 'true')
  for (const size of ['a', 'b', 'c']) {
    const puff = document.createElement('i')
    puff.className = `cloud__puff cloud__puff--${size}`
    shape.appendChild(puff)
  }

  const body = document.createElement('div')
  body.className = 'cloud__body'

  if (content !== '') {
    const text = document.createElement('span')
    text.className = 'cloud__text'
    text.textContent = softenMarkdown(content)
    body.appendChild(text)
  }

  if (assistant.status === 'streaming' && content !== '') {
    const caret = document.createElement('span')
    caret.className = 'caret'
    caret.setAttribute('aria-hidden', 'true')
    body.appendChild(caret)
  } else if (content === '' && (assistant.status === 'thinking' || cancelled)) {
    body.appendChild(buildThinkingDots())
  }

  if (failed) {
    const error = document.createElement('span')
    error.className = 'cloud__error'
    error.textContent = assistant.error || 'Could not finish that reply.'
    body.appendChild(error)
  } else if (cancelled) {
    const note = document.createElement('span')
    note.className = 'cloud__note'
    note.textContent = 'Stopped'
    body.appendChild(note)
  }

  cloud.appendChild(shape)
  cloud.appendChild(body)
  return cloud
}

function buildTurn(turn, older) {
  const element = document.createElement('div')
  element.className = 'turn'
  if (older) element.classList.add('is-older')

  if (turn.user !== null && typeof turn.user.text === 'string' && turn.user.text.trim() !== '') {
    const note = document.createElement('div')
    note.className = 'user-note'
    note.textContent = turn.user.text
    element.appendChild(note)
  }
  if (turn.assistant !== null) element.appendChild(buildCloud(turn.assistant))
  return element
}

function clearActivity() {
  if (activity.kind === null && activityDock.hidden) return
  activity.kind = null
  activity.tool = null
  activity.count = null
  activityDock.hidden = true
  activityDock.replaceChildren()
  scheduleMeasure()
}

function showActivity(event) {
  const kind = typeof event.kind === 'string' ? event.kind : ''
  if (kind === 'idle' || kind === '') {
    clearActivity()
    return
  }
  const scene = SCENES[kind]
  if (scene === undefined) return
  const tool = typeof event.tool === 'string' && event.tool !== '' ? event.tool : null
  const count = Number.isFinite(event.count) ? event.count : null
  if (activity.kind === kind && activity.tool === tool && activity.count === count && !activityDock.hidden) return

  let title = ACTIVITY_COPY[kind]?.title ?? 'Working'
  let sub = ACTIVITY_COPY[kind]?.sub ?? 'one moment'
  if (kind === 'tool') {
    if (tool === 'look_at_screen') {
      title = 'Looking at your screen'
      sub = 'taking a clean capture'
    } else if (tool === 'annotate_screen') {
      title = 'Drawing on your screen'
      sub = 'placing the marks'
    } else {
      title = 'Using a tool'
      sub = tool === null ? 'working on it' : tool.replace(/_/g, ' ').slice(0, 42)
    }
  } else if (kind === 'team') {
    title = 'Helpers on it'
    sub = count !== null && count > 1 ? `${count} helpers are on it` : 'a helper is on it'
  }

  activity.kind = kind
  activity.tool = tool
  activity.count = count

  const pill = document.createElement('div')
  pill.className = 'activity-pill'
  const sceneElement = document.createElement('div')
  sceneElement.className = `activity-scene act-${kind}`
  sceneElement.setAttribute('aria-hidden', 'true')
  sceneElement.innerHTML = scene

  const text = document.createElement('div')
  text.className = 'activity-text'
  const titleElement = document.createElement('span')
  titleElement.className = 'activity-title'
  titleElement.textContent = title
  const subElement = document.createElement('span')
  subElement.className = 'activity-sub'
  subElement.textContent = sub
  text.append(titleElement, subElement)
  pill.append(sceneElement, text)
  activityDock.replaceChildren(pill)
  activityDock.hidden = false
  api.qaMark?.({ type: 'activity', kind, tool })
  scheduleMeasure()
}

function render() {
  const visible = state.turns
    .filter((turn) => turn.user !== null || turn.assistant !== null)
    .slice(-MAX_VISIBLE_TURNS)

  const fragment = document.createDocumentFragment()
  visible.forEach((turn, index) => {
    fragment.appendChild(buildTurn(turn, index < visible.length - 1))
  })
  thread.replaceChildren(fragment)
  scheduleMeasure()
}

function reportHeight() {
  const hasThread = thread.childElementCount > 0
  const hasActivity = !activityDock.hidden && activityDock.childElementCount > 0
  if (!hasThread && !hasActivity) {
    api.resizeClouds(0)
    return
  }
  const style = getComputedStyle(root)
  const top = Number.parseFloat(style.paddingTop) || 0
  const bottom = Number.parseFloat(style.paddingBottom) || 0
  const height = Math.ceil(content.getBoundingClientRect().height + top + bottom + 2)
  api.resizeClouds(height)
}

function scheduleMeasure() {
  if (measureQueued) return
  measureQueued = true
  requestAnimationFrame(() => {
    measureQueued = false
    reportHeight()
  })
}

function describeError(error) {
  if (error === null || error === undefined) return 'Something went wrong while replying.'
  if (typeof error === 'string') return error
  if (typeof error === 'object' && typeof error.message === 'string' && error.message !== '') {
    if (typeof error.code === 'string' && error.code !== '') return `${error.message} (${error.code})`
    return error.message
  }
  return 'Something went wrong while replying.'
}

function handleHello(event) {
  const nextSession = typeof event.sessionId === 'string' && event.sessionId !== '' ? event.sessionId : null
  if (nextSession === null) return
  if (state.sessionId !== null && state.sessionId !== nextSession) {
    // A fresh DSH session started under a new identity. Old bubbles belong to
    // the previous session and should not be presented as current memory.
    clearConversation()
    clearActivity()
  }
  state.sessionId = nextSession
  render()
  persist()
}

function handleBridgeEvent(event) {
  if (event === null || typeof event !== 'object' || typeof event.type !== 'string') return

  if (event.type === 'hello') {
    handleHello(event)
    return
  }
  if (event.type === 'activity') {
    showActivity(event)
    return
  }

  const turnId = typeof event.turnId === 'string' && event.turnId !== '' ? event.turnId : null

  switch (event.type) {
    case 'assistant_begin': {
      if (turnId === null) return
      const turn = ensureTurn(turnId)
      const assistant = ensureAssistant(turn)
      if (assistantText(assistant) === '') {
        assistant.status = 'thinking'
        assistant.error = null
        assistant.cancelled = false
      }
      render()
      persist()
      return
    }
    case 'attempt_start': {
      if (turnId === null || typeof event.attemptId !== 'string') return
      const turn = ensureTurn(turnId)
      const assistant = ensureAssistant(turn)
      if (!assistant.attempts.has(event.attemptId)) assistant.attempts.set(event.attemptId, '')
      if (assistantText(assistant) === '') assistant.status = 'thinking'
      return
    }
    case 'token': {
      if (turnId === null || typeof event.attemptId !== 'string' || typeof event.text !== 'string') return
      // Once words are arriving, the reply cloud is the show. A later tool or
      // analysis step sends a fresh activity event and the work bubble returns.
      clearActivity()
      const turn = ensureTurn(turnId)
      const assistant = ensureAssistant(turn)
      const before = assistant.attempts.get(event.attemptId) ?? ''
      assistant.attempts.set(event.attemptId, before + event.text)
      assistant.status = 'streaming'
      assistant.error = null
      assistant.cancelled = false
      render()
      persist()
      return
    }
    case 'attempt_end': {
      if (turnId === null || typeof event.attemptId !== 'string') return
      const turn = turnsById.get(turnId)
      if (turn === undefined || turn.assistant === null) return
      const assistant = turn.assistant
      if (event.keep === true) {
        if (!assistant.attempts.has(event.attemptId)) assistant.attempts.set(event.attemptId, '')
      } else {
        assistant.attempts.delete(event.attemptId)
      }
      if (assistantText(assistant) === '' && assistant.status === 'streaming') assistant.status = 'thinking'
      return
    }
    case 'assistant_error': {
      if (turnId === null) return
      clearActivity()
      const turn = ensureTurn(turnId)
      const assistant = ensureAssistant(turn)
      assistant.error = describeError(event.message ?? event.error)
      assistant.status = 'error'
      render()
      persist()
      return
    }
    case 'assistant_done': {
      if (turnId === null) return
      clearActivity()
      const turn = ensureTurn(turnId)
      const assistant = ensureAssistant(turn)
      const streamed = assistantText(assistant)
      assistant.attempts.clear()
      if (typeof event.text === 'string' && event.text.trim() !== '') assistant.text = event.text
      else if (assistant.text === '') assistant.text = streamed

      if (event.error === true) {
        assistant.status = 'error'
        assistant.error = assistant.error || 'Could not finish that reply.'
      } else if (event.cancelled === true) {
        assistant.status = 'cancelled'
        assistant.cancelled = true
      } else if (assistant.text.trim() === '') {
        assistant.status = 'error'
        assistant.error = 'No reply was returned.'
      } else {
        assistant.status = 'done'
        assistant.error = null
        assistant.cancelled = false
      }
      render()
      saveNow()
      return
    }
    default:
      return
  }
}

function handleUserMessage(message) {
  if (message === null || typeof message !== 'object' || typeof message.id !== 'string') return
  const turn = ensureTurn(message.id)
  turn.user = {
    text: typeof message.text === 'string' ? message.text : '',
    ts: Number(message.ts) || Date.now(),
  }
  const assistant = ensureAssistant(turn)
  if (assistant.status === 'done' || assistant.status === 'error' || assistant.status === 'cancelled') {
    // A late duplicate of an old user event must not reset a finished reply.
  } else if (assistantText(assistant) === '') {
    assistant.status = 'thinking'
    assistant.error = null
    assistant.cancelled = false
  }
  render()
  persist()
}

function markInterrupted() {
  clearActivity()
  let changed = false
  for (const turn of state.turns) {
    const assistant = turn.assistant
    if (assistant === null || (assistant.status !== 'thinking' && assistant.status !== 'streaming')) continue
    assistant.text = assistantText(assistant) || assistant.text
    assistant.attempts.clear()
    assistant.status = 'error'
    assistant.error = 'The connection to DeepSeek Harness dropped before the reply finished.'
    changed = true
  }
  if (changed) {
    render()
    saveNow()
  }
}

function boot() {
  loadStoredHistory()
  render()

  api.onBridgeUser(handleUserMessage)
  api.onBridgeEvent(handleBridgeEvent)
  api.onBridgeStatus((status) => {
    if (status === null || typeof status !== 'object') return
    if (status.status !== 'connected') markInterrupted()
  })

  new ResizeObserver(scheduleMeasure).observe(content)
  window.addEventListener('resize', scheduleMeasure)
  if (document.fonts !== undefined && typeof document.fonts.ready?.then === 'function') {
    document.fonts.ready.then(scheduleMeasure).catch(() => {})
  }
  // Flush any pending partial history before the window closes.
  window.addEventListener('pagehide', saveNow)
}

boot()
