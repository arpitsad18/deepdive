/**
 * The whale's renderer: hover input, focus choreography, mascot states, and
 * cursor gaze. The actual whale illustration and animation live in
 * ../mascot/whale.js; this file only tells it how it feels.
 */

const api = window.deepdive
if (api === undefined) throw new Error('DeepDive preload bridge is unavailable.')

const stage = document.getElementById('stage')
const inputCloud = document.getElementById('inputCloud')
const promptEl = document.getElementById('prompt')
const inputError = document.getElementById('inputError')
const petHit = document.getElementById('petHit')
const mascot = document.getElementById('whale')
const helperLeft = document.getElementById('helperLeft')
const helperRight = document.getElementById('helperRight')

const ACTIVITY_KINDS = new Set(['thinking', 'analysis', 'tool', 'web_search', 'fetch', 'team'])
const DWELL_MS = 170
const HIDE_GRACE_MS = 280
const IDLE_MS = 45_000
const HAPPY_MS = 1_500
const ERROR_MS = 3_200
const POKE_MS = 900
const PULSE_GAP_MS = 55

const now = () => performance.now()
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

const state = {
  bridge: 'connecting',
  bridgeError: null,
  sending: false,
  thinking: false,
  replying: false,
  activityKind: null,
  teamActive: false,
  inputVisible: false,
  inputFocused: false,
  hoverPet: false,
  hoverInput: false,
  pointerMoved: false,
  happyUntil: 0,
  errorUntil: 0,
  pokeUntil: 0,
  lastActivity: Date.now(),
  currentWhaleState: '',
  lastPulseAt: 0,
}

let dwellTimer
let hideTimer
let idleTimer
let happyTimer
let errorTimer
let pokeTimer

function callMascot(method, ...args) {
  if (mascot !== null && typeof mascot[method] === 'function') return mascot[method](...args)
  return undefined
}

function setWhaleState(next) {
  if (next === state.currentWhaleState) return
  state.currentWhaleState = next
  stage.dataset.whaleState = next
  if (typeof mascot.setState === 'function') mascot.setState(next)
  else mascot.setAttribute('state', next)
}

function computeWhaleState() {
  const t = now()
  if (t < state.pokeUntil) return 'poked'
  if (t < state.errorUntil) return 'error'
  if (state.replying) return 'replying'
  // Analysis leans in; tool work thinks with the thought bubble. The work
  // bubble in the cloud window carries the more specific scene.
  if (state.activityKind === 'analysis' || state.activityKind === 'team') return 'hover'
  if (state.activityKind !== null) return 'thinking'
  if (state.thinking) return 'thinking'
  if (t < state.happyUntil) return 'happy'
  if (state.inputFocused) return 'listening'
  if (state.hoverPet || state.hoverInput) return 'hover'
  if (Date.now() - state.lastActivity > IDLE_MS) return 'sleepy'
  return 'idle'
}

function syncTeamVisual() {
  const active = state.activityKind === 'team' && !state.replying
  if (active === state.teamActive) return
  state.teamActive = active
  stage.classList.toggle('is-team', active)
  for (const helper of [helperLeft, helperRight]) {
    if (helper === null) continue
    helper.setAttribute('aria-hidden', active ? 'false' : 'true')
    if (typeof helper.setState === 'function') helper.setState(active ? 'hover' : 'idle')
  }
}

function refreshWhale() {
  syncTeamVisual()
  setWhaleState(computeWhaleState())
}

function touchActivity() {
  state.lastActivity = Date.now()
  clearTimeout(idleTimer)
  idleTimer = setTimeout(refreshWhale, IDLE_MS + 80)
}

function triggerHappy(duration = HAPPY_MS) {
  state.happyUntil = now() + duration
  clearTimeout(happyTimer)
  happyTimer = setTimeout(refreshWhale, duration + 40)
  refreshWhale()
}

function triggerError(duration = ERROR_MS) {
  state.happyUntil = 0
  state.errorUntil = now() + duration
  clearTimeout(errorTimer)
  errorTimer = setTimeout(refreshWhale, duration + 40)
  refreshWhale()
}

function triggerPoke() {
  state.happyUntil = 0
  state.pokeUntil = now() + POKE_MS
  clearTimeout(pokeTimer)
  pokeTimer = setTimeout(refreshWhale, POKE_MS + 40)
  // Hold the "poked" expression briefly so input focus changes don't cancel
  // the squish; state priority keeps it on top for POKE_MS.
  refreshWhale()
}

function clearInputError() {
  inputError.textContent = ''
  stage.classList.remove('is-input-error')
}

function showInputError(message) {
  inputError.textContent = message
  stage.classList.add('is-input-error')
  showInput()
}

function autoResize() {
  promptEl.style.height = 'auto'
  const next = Math.min(42, Math.max(21, promptEl.scrollHeight))
  promptEl.style.height = `${next}px`
}

function showInput() {
  if (state.inputVisible) return
  state.inputVisible = true
  stage.classList.add('is-input-visible')
  inputCloud.setAttribute('aria-hidden', 'false')
  refreshWhale()
}

function cancelDwellFocus() {
  if (dwellTimer !== undefined) {
    clearTimeout(dwellTimer)
    dwellTimer = undefined
  }
}

function hideInput({ force = false } = {}) {
  if (!state.inputVisible) return
  if (!force && promptEl.value.trim() !== '') return
  cancelDwellFocus()
  clearTimeout(hideTimer)
  state.inputVisible = false
  stage.classList.remove('is-input-visible', 'is-input-focused', 'is-input-error')
  inputCloud.setAttribute('aria-hidden', 'true')
  clearInputError()
  // Capture this before blur(): the blur event fires synchronously and sets
  // state.inputFocused = false, so testing it afterwards would silently leave
  // the whole pet window holding the keyboard after the cloud folds away.
  const hadKeyboard = state.inputFocused || document.activeElement === promptEl
  if (document.activeElement === promptEl) promptEl.blur()
  state.inputFocused = false
  if (hadKeyboard) api.blurPet()
  refreshWhale()
}

async function focusPrompt() {
  cancelDwellFocus()
  showInput()
  if (document.activeElement === promptEl) return
  try {
    await api.focusPet()
  } catch {
    // The field can still take focus inside this window even if activation
    // was refused; the caret will be ready when the window comes forward.
  }
  if (!state.inputVisible) return
  promptEl.focus({ preventScroll: true })
  api.qaMark?.({
    type: 'focusPrompt',
    active: document.activeElement === promptEl,
    documentFocused: document.hasFocus(),
  })
}

function scheduleHide(delay = HIDE_GRACE_MS) {
  clearTimeout(hideTimer)
  hideTimer = setTimeout(() => {
    if (state.hoverPet || state.hoverInput) return
    if (state.inputFocused && promptEl.value.trim() !== '') return
    hideInput({ force: true })
  }, delay)
}

function scheduleDwellFocus() {
  if (state.inputFocused || state.pointerMoved !== true || dwellTimer !== undefined) return
  dwellTimer = setTimeout(() => {
    dwellTimer = undefined
    if (state.hoverPet || state.hoverInput) void focusPrompt()
  }, DWELL_MS)
}

function onPetEnter() {
  api.qaMark?.({ type: 'hover', value: true })
  state.hoverPet = true
  state.pointerMoved = false
  clearTimeout(hideTimer)
  touchActivity()
  showInput()
  refreshWhale()
}

function onPetMove() {
  // A window that appears under a resting pointer must not grab the keyboard.
  // Only real pointer movement (or a click) wakes the input and schedules focus.
  if (!state.pointerMoved) {
    state.pointerMoved = true
    if (!state.inputVisible) showInput()
    scheduleDwellFocus()
  }
}

function onPetLeave() {
  api.qaMark?.({ type: 'hover', value: false })
  state.hoverPet = false
  state.pointerMoved = false
  cancelDwellFocus()
  scheduleHide()
  refreshWhale()
}

function onInputEnter() {
  api.qaMark?.({ type: 'input-cloud-enter' })
  state.hoverInput = true
  clearTimeout(hideTimer)
  touchActivity()
  if (!state.inputFocused) void focusPrompt()
  refreshWhale()
}

function onInputLeave() {
  api.qaMark?.({ type: 'input-cloud-leave' })
  state.hoverInput = false
  scheduleHide()
  refreshWhale()
}

async function submitPrompt() {
  const text = promptEl.value.trim()
  if (text === '' || state.sending) return

  state.sending = true
  stage.classList.add('is-busy')
  clearInputError()
  state.happyUntil = 0
  state.errorUntil = 0
  state.pokeUntil = 0
  state.activityKind = null
  state.thinking = true
  state.replying = false
  promptEl.value = ''
  autoResize()
  touchActivity()
  refreshWhale()

  let result
  try {
    result = await api.sendMessage(text)
  } catch (error) {
    result = { ok: false, error: error instanceof Error ? error.message : String(error) }
  }

  state.sending = false
  stage.classList.remove('is-busy')
  if (result === null || result === undefined || result.ok !== true) {
    state.activityKind = null
    state.thinking = false
    state.replying = false
    if (promptEl.value.trim() === '') {
      promptEl.value = text
      autoResize()
    }
    showInputError(result?.error || 'DeepDive could not send that message. Try again in a moment.')
    triggerError()
    return
  }
  // The bridge relays the first thinking state via events; the local
  // transition above makes the response feel immediate.
}

function handleBridgeEvent(event) {
  if (event === null || typeof event !== 'object' || typeof event.type !== 'string') return

  switch (event.type) {
    case 'activity': {
      const kind = typeof event.kind === 'string' ? event.kind : 'idle'
      if (kind === 'idle') {
        state.activityKind = null
        state.thinking = false
        state.replying = false
      } else if (ACTIVITY_KINDS.has(kind)) {
        state.activityKind = kind
        state.thinking = true
        state.replying = false
        state.happyUntil = 0
        state.errorUntil = 0
        touchActivity()
      }
      api.qaMark?.({ type: 'activity', kind })
      refreshWhale()
      return
    }
    case 'status': {
      if (event.status === 'running') {
        if (!state.thinking && !state.replying) {
          state.thinking = true
          touchActivity()
          refreshWhale()
        }
      } else if (event.status === 'idle') {
        state.activityKind = null
        state.thinking = false
        if (state.replying) state.replying = false
        refreshWhale()
      }
      return
    }
    case 'assistant_begin': {
      state.activityKind = null
      state.thinking = true
      state.replying = false
      state.happyUntil = 0
      state.errorUntil = 0
      touchActivity()
      refreshWhale()
      return
    }
    case 'attempt_start': {
      if (!state.replying) state.thinking = true
      touchActivity()
      refreshWhale()
      return
    }
    case 'token': {
      const first = !state.replying
      state.thinking = false
      state.replying = true
      state.happyUntil = 0
      state.errorUntil = 0
      touchActivity()
      if (first) refreshWhale()
      const timestamp = now()
      if (timestamp - state.lastPulseAt >= PULSE_GAP_MS) {
        state.lastPulseAt = timestamp
        callMascot('pulse', 1)
      }
      return
    }
    case 'assistant_error': {
      state.activityKind = null
      state.thinking = false
      state.replying = false
      triggerError()
      return
    }
    case 'assistant_done': {
      state.activityKind = null
      state.thinking = false
      state.replying = false
      touchActivity()
      if (event.error === true) triggerError()
      else if (event.cancelled === true) refreshWhale()
      else triggerHappy()
      return
    }
    case 'error': {
      if (event.fatal === true) {
        state.activityKind = null
        triggerError()
      }
      return
    }
    default:
      return
  }
}

function handleBridgeStatus(status) {
  if (status === null || typeof status !== 'object') return
  const next = typeof status.status === 'string' ? status.status : 'connecting'
  const previous = state.bridge
  state.bridge = next
  state.bridgeError = typeof status.error === 'string' ? status.error : null
  promptEl.placeholder = next === 'connected' ? 'Ask DeepDive…' : 'Waking up DeepDive…'
  if (next !== 'connected') state.activityKind = null

  if (next !== 'connected' && previous === 'connected' && (state.thinking || state.replying)) {
    state.thinking = false
    state.replying = false
    triggerError()
  }
  refreshWhale()
}

function onKeyDown(event) {
  if (event.key === 'Escape') {
    event.preventDefault()
    hideInput({ force: true })
    if (document.activeElement === promptEl) promptEl.blur()
    return
  }
  if (event.key === 'Enter' && !event.shiftKey) {
    if (event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    void submitPrompt()
  }
}

function onInput() {
  clearInputError()
  autoResize()
  touchActivity()
  if (promptEl.value.trim() === '' && !state.hoverPet && !state.hoverInput) {
    scheduleHide(700)
  }
}

function bootMascot() {
  // Importing the module registers <dd-whale>. A missing or broken module
  // should not take down the input; the fallback keeps the overlay usable.
  return import('../mascot/whale.js').catch((error) => {
    console.error('[deepdive] mascot module failed to load:', error)
    installFallbackMascot()
  })
}

function installFallbackMascot() {
  stage.classList.add('mascot-fallback')
  return import('./fallback.js').then((module) => module.installFallbackMascot(mascot)).catch((error) => {
    console.error('[deepdive] fallback mascot failed to load:', error)
  })
}

function wireEvents() {
  petHit.addEventListener('pointerenter', onPetEnter)
  petHit.addEventListener('pointermove', onPetMove)
  petHit.addEventListener('pointerleave', onPetLeave)
  inputCloud.addEventListener('pointerenter', onInputEnter)
  inputCloud.addEventListener('pointerleave', onInputLeave)

  petHit.addEventListener('click', (event) => {
    if (event.button !== 0) return
    showInput()
    void focusPrompt()
    triggerPoke()
  })
  petHit.addEventListener('contextmenu', (event) => {
    event.preventDefault()
    api.showMenu()
  })
  petHit.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      showInput()
      void focusPrompt()
    }
  })

  promptEl.addEventListener('focus', () => {
    state.inputFocused = true
    cancelDwellFocus()
    clearTimeout(hideTimer)
    stage.classList.add('is-input-focused')
    touchActivity()
    api.qaMark?.({ type: 'input-focus', value: true, documentFocused: document.hasFocus() })
    refreshWhale()
  })
  promptEl.addEventListener('blur', () => {
    state.inputFocused = false
    stage.classList.remove('is-input-focused')
    api.qaMark?.({ type: 'input-focus', value: false, documentFocused: document.hasFocus() })
    if (state.inputVisible && promptEl.value.trim() === '' && !state.hoverPet && !state.hoverInput) {
      scheduleHide(80)
    }
    refreshWhale()
  })
  promptEl.addEventListener('input', onInput)
  promptEl.addEventListener('keydown', onKeyDown)

  window.addEventListener('blur', () => {
    api.qaMark?.({ type: 'window-blur', inputVisible: state.inputVisible, inputFocused: state.inputFocused })
    cancelDwellFocus()
    state.pointerMoved = false
    if (!state.inputVisible) {
      refreshWhale()
      return
    }
    state.inputFocused = false
    stage.classList.remove('is-input-focused')
    if (document.activeElement === promptEl) promptEl.blur()
    // Keep a draft, but let the little cloud fold away when focus is gone.
    hideInput({ force: true })
    refreshWhale()
  })

  api.onBridgeStatus(handleBridgeStatus)
  api.onBridgeEvent(handleBridgeEvent)
  api.onBridgeUser(() => { /* The pet reacts to assistant events; clouds own user notes. */ })
  api.onCursor((position) => {
    if (position === null || typeof position !== 'object') return
    const rect = petHit.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    const centerX = rect.left + rect.width * 0.5
    const centerY = rect.top + rect.height * 0.5
    const dx = clamp((position.x - centerX) / (rect.width * 0.7), -1, 1)
    const dy = clamp((position.y - centerY) / (rect.height * 0.7), -1, 1)
    callMascot('setGaze', dx, dy)
  })
}

async function boot() {
  promptEl.placeholder = 'Waking up DeepDive…'
  autoResize()
  await bootMascot()
  wireEvents()
  touchActivity()
  refreshWhale()

  try {
    const initial = await api.getState()
    if (initial !== null && typeof initial === 'object' && initial.bridge !== undefined) {
      handleBridgeStatus(initial.bridge)
    }
  } catch {
    // Status events will arrive when available.
  }
}

void boot()
