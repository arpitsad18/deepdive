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
const thread = document.getElementById('thread')

const STORAGE_KEY = 'deepdive.thread.v1'
const MAX_HISTORY_TURNS = 16
const MAX_VISIBLE_TURNS = 2
const THINKING_FALLBACK = 'That reply was interrupted.'

/** @type {{ sessionId: string | null, turns: Array<any> }} */
const state = { sessionId: null, turns: [] }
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
    text.textContent = content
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
  if (thread.childElementCount === 0) {
    api.resizeClouds(0)
    return
  }
  const style = getComputedStyle(root)
  const top = Number.parseFloat(style.paddingTop) || 0
  const bottom = Number.parseFloat(style.paddingBottom) || 0
  const height = Math.ceil(thread.getBoundingClientRect().height + top + bottom + 2)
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

  new ResizeObserver(scheduleMeasure).observe(thread)
  window.addEventListener('resize', scheduleMeasure)
  if (document.fonts !== undefined && typeof document.fonts.ready?.then === 'function') {
    document.fonts.ready.then(scheduleMeasure).catch(() => {})
  }
  // Flush any pending partial history before the window closes.
  window.addEventListener('pagehide', saveNow)
}

boot()
