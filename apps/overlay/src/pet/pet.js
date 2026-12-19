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
const stopButton = document.getElementById('stopButton')
const enterHint = document.getElementById('enterHint')
const settingsButton = document.getElementById('settingsButton')
const settingsPanel = document.getElementById('settingsPanel')
const settingsClose = document.getElementById('settingsClose')
const modelSelect = document.getElementById('modelSelect')
const effortOptionsEl = document.getElementById('effortOptions')
const settingsNote = document.getElementById('settingsNote')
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
  cancelling: false,
  settingsOpen: false,
  settingsLoading: false,
  settingsSaving: false,
  settingsError: null,
  settingsData: null,
}

let dwellTimer
let hideTimer
let idleTimer
let happyTimer
let errorTimer
let pokeTimer
let lastBusyUi = null
let lastSettingsBusy = null
let settingsLoadToken = 0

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

const voiceStatus = document.getElementById('voiceStatus')
const memoryDialog = document.getElementById('memoryDialog')
const memoryText = document.getElementById('memoryText')
let inspecting = false

function computeWhaleState() {
  if (!voiceStatus.hidden) return 'listening'
  if (inspecting && state.activityKind === 'tool') return 'hover'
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

function assistantBusy() {
  return state.thinking || state.replying
}

/** Keep the small inline controls truthful to the current bridge state. */
function refreshControls() {
  const busy = assistantBusy()
  const uiBusy = busy || state.sending
  if (uiBusy !== lastBusyUi) {
    lastBusyUi = uiBusy
    stage.classList.toggle('is-busy', uiBusy)
  }
  if (enterHint !== null) enterHint.hidden = uiBusy
  if (stopButton !== null) {
    stopButton.hidden = !busy
    stopButton.disabled = state.cancelling === true
    const label = state.cancelling ? 'Stopping response' : 'Stop response'
    stopButton.setAttribute('aria-label', label)
    stopButton.title = label
  }
  if (settingsButton !== null) {
    settingsButton.classList.toggle('is-active', state.settingsOpen)
    settingsButton.setAttribute('aria-expanded', state.settingsOpen ? 'true' : 'false')
  }
  if (state.settingsOpen && busy !== lastSettingsBusy) {
    lastSettingsBusy = busy
    if (typeof syncSettingsAvailability === 'function') syncSettingsAvailability()
  }
}

function refreshWhale() {
  refreshControls()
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
  if (state.settingsOpen) positionSettingsPanel()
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
  if (state.settingsOpen) {
    if (!force) return
    closeSettings({ refocus: false })
  }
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
  if (state.settingsOpen) return
  clearTimeout(hideTimer)
  hideTimer = setTimeout(() => {
    if (state.settingsOpen) return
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

function setSettingsNote(text, isError = false) {
  if (settingsNote === null) return
  settingsNote.textContent = text
  settingsNote.classList.toggle('is-error', isError)
}

function syncSettingsAvailability() {
  if (!state.settingsOpen || settingsPanel === null) return
  const busy = assistantBusy()
  const disabled = busy || state.settingsSaving || state.settingsLoading
  for (const button of settingsPanel.querySelectorAll('button[data-setting-choice]')) {
    button.disabled = disabled
  }
  const data = state.settingsData
  const hasModels = data !== null && Array.isArray(data.groups) && data.groups.length > 0
  if (modelSelect !== null) modelSelect.disabled = disabled || !hasModels
  if (state.settingsError !== null) {
    setSettingsNote(state.settingsError, true)
  } else if (state.settingsLoading) {
    setSettingsNote('Loading models from Harness…')
  } else if (state.settingsSaving) {
    setSettingsNote('Saving…')
  } else if (busy) {
    setSettingsNote('Stop the current reply to change these.')
  } else if (data !== null && !hasModels) {
    setSettingsNote('No models are available right now.', true)
  } else {
    setSettingsNote('Changes apply to your next reply.')
  }
}

function selectedSettingsModel(data) {
  if (data === null || !Array.isArray(data.groups)) return undefined
  const selection = data.selection ?? {}
  const group = data.groups.find((candidate) => candidate.id === selection.provider)
  return group?.models.find((model) => model.id === selection.model)
}

function chooseEffortForModel(model, selection) {
  if (model === null || model === undefined || !Array.isArray(model.efforts) || model.efforts.length === 0) return undefined
  const previous = typeof selection?.reasoningEffort === 'string' ? selection.reasoningEffort : ''
  if (previous !== '' && model.efforts.some((effort) => effort.id === previous)) return previous
  if (model.efforts.some((effort) => effort.id === 'off')) return 'off'
  if (typeof model.defaultEffort === 'string' && model.efforts.some((effort) => effort.id === model.defaultEffort)) return model.defaultEffort
  return model.efforts[0].id
}

function setSelectPlaceholder(text) {
  if (modelSelect === null) return
  const option = document.createElement('option')
  option.value = ''
  option.textContent = text
  modelSelect.replaceChildren(option)
  modelSelect.disabled = true
}

function renderSettings() {
  if (settingsPanel === null || modelSelect === null || effortOptionsEl === null) return
  const data = state.settingsData
  effortOptionsEl.replaceChildren()
  if (data === null) {
    syncSettingsAvailability()
    return
  }
  const groups = Array.isArray(data.groups) ? data.groups : []
  const selection = data.selection ?? {}
  if (groups.length === 0) {
    setSelectPlaceholder('No models available')
    const none = document.createElement('p')
    none.className = 'settings-efforts__empty'
    none.textContent = 'No effort options without an available model.'
    effortOptionsEl.append(none)
    syncSettingsAvailability()
    return
  }
  modelSelect.replaceChildren()
  for (const group of groups) {
    if (group === null || typeof group !== 'object' || !Array.isArray(group.models) || group.models.length === 0) continue
    const optgroup = document.createElement('optgroup')
    optgroup.label = typeof group.name === 'string' && group.name !== '' ? group.name : group.id
    for (const model of group.models) {
      if (model === null || typeof model !== 'object' || typeof model.id !== 'string') continue
      const option = document.createElement('option')
      option.value = model.id
      option.dataset.provider = group.id
      option.dataset.model = model.id
      option.textContent = typeof model.name === 'string' && model.name !== '' ? model.name : model.id
      if (typeof model.description === 'string' && model.description !== '') option.title = model.description
      optgroup.append(option)
    }
    if (optgroup.children.length > 0) modelSelect.append(optgroup)
  }
  let selectedIndex = -1
  for (let index = 0; index < modelSelect.options.length; index += 1) {
    const option = modelSelect.options[index]
    if (option.dataset.provider === selection.provider && option.dataset.model === selection.model) {
      selectedIndex = index
      break
    }
  }
  if (selectedIndex >= 0) modelSelect.selectedIndex = selectedIndex

  const selected = selectedSettingsModel(data)
  modelSelect.title = selected?.description || 'Model'
  if (selected !== undefined && selected.efforts.length > 0) {
    for (const effort of selected.efforts) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'settings-effort'
      button.setAttribute('role', 'radio')
      button.setAttribute('aria-checked', selection.reasoningEffort === effort.id ? 'true' : 'false')
      button.dataset.effort = effort.id
      button.dataset.settingChoice = 'true'
      button.textContent = effort.name
      button.title = `${effort.name} reasoning effort`
      button.addEventListener('click', () => {
        void changeSelection(selection.provider, selection.model, effort.id)
      })
      effortOptionsEl.append(button)
    }
  } else {
    const empty = document.createElement('p')
    empty.className = 'settings-efforts__empty'
    empty.textContent = selected === undefined
      ? 'Choose a model to see its effort options.'
      : 'This model has no reasoning-effort options.'
    effortOptionsEl.append(empty)
  }
  syncSettingsAvailability()
}

function onModelSelectChange() {
  if (state.settingsLoading || state.settingsSaving || modelSelect === null) return
  const option = modelSelect.selectedOptions?.[0]
  if (option === undefined || option.value === '') return
  const provider = option.dataset.provider
  const modelId = option.dataset.model
  const data = state.settingsData
  if (data === null || !Array.isArray(data.groups)) return
  const group = data.groups.find((candidate) => candidate.id === provider)
  const model = group?.models.find((candidate) => candidate.id === modelId)
  if (group === undefined || model === undefined) return
  const effort = chooseEffortForModel(model, data.selection)
  void changeSelection(group.id, model.id, effort)
}

async function changeSelection(provider, model, reasoningEffort) {
  if (state.settingsSaving || state.settingsLoading) return
  if (assistantBusy()) {
    syncSettingsAvailability()
    return
  }
  const data = state.settingsData
  if (data === null) return
  const current = data.selection ?? {}
  const next = { provider, model, ...(reasoningEffort === undefined ? {} : { reasoningEffort }) }
  if (current.provider === next.provider && current.model === next.model
    && (current.reasoningEffort ?? undefined) === (next.reasoningEffort ?? undefined)) {
    syncSettingsAvailability()
    return
  }
  state.settingsSaving = true
  state.settingsError = null
  touchActivity()
  syncSettingsAvailability()
  let result
  try {
    result = await api.setSelection(next)
  } catch (error) {
    result = { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
  state.settingsSaving = false
  if (!state.settingsOpen) return
  if (result !== null && typeof result === 'object' && result.ok === true && result.selection !== undefined) {
    state.settingsData = { ...data, selection: result.selection }
    state.settingsError = null
    renderSettings()
  } else {
    state.settingsError = result?.error || 'Could not change the model or effort.'
    renderSettings()
  }
}

async function loadSettings() {
  const token = ++settingsLoadToken
  state.settingsLoading = true
  state.settingsError = null
  state.settingsData = null
  setSelectPlaceholder('Loading models…')
  if (effortOptionsEl !== null) effortOptionsEl.replaceChildren()
  syncSettingsAvailability()
  let result
  try {
    result = await api.getControlOptions()
  } catch (error) {
    result = { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
  if (token !== settingsLoadToken || !state.settingsOpen) return
  state.settingsLoading = false
  if (result !== null && typeof result === 'object' && result.ok === true) {
    state.settingsData = {
      selection: result.selection ?? {},
      groups: Array.isArray(result.groups) ? result.groups : [],
    }
    state.settingsError = null
    renderSettings()
  } else {
    state.settingsData = null
    state.settingsError = result?.error || 'Could not load models from DeepSeek Harness.'
    setSelectPlaceholder('Models unavailable')
    if (effortOptionsEl !== null) effortOptionsEl.replaceChildren()
    syncSettingsAvailability()
  }
}

function positionSettingsPanel() {
  if (settingsPanel === null || inputCloud === null) return
  const stageRect = stage.getBoundingClientRect()
  const inputRect = inputCloud.getBoundingClientRect()
  if (stageRect.height === 0) return
  const top = Math.max(72, Math.round(inputRect.bottom - stageRect.top + 8))
  settingsPanel.style.top = `${top}px`
  settingsPanel.style.maxHeight = `${Math.max(0, Math.round(stageRect.height - top - 8))}px`
}

function openSettings() {
  if (state.settingsOpen) return
  clearTimeout(hideTimer)
  cancelDwellFocus()
  showInput()
  touchActivity()
  state.settingsOpen = true
  lastSettingsBusy = assistantBusy()
  state.settingsError = null
  state.settingsData = null
  if (settingsPanel !== null) {
    positionSettingsPanel()
    settingsPanel.hidden = false
  }
  stage.classList.add('is-settings-open')
  if (settingsButton !== null) {
    settingsButton.classList.add('is-active')
    settingsButton.setAttribute('aria-expanded', 'true')
  }
  refreshWhale()
  void loadSettings()
  api.qaMark?.({ type: 'settings-open', busy: assistantBusy() })
}

function closeSettings({ refocus = false } = {}) {
  if (!state.settingsOpen) return
  settingsLoadToken += 1
  state.settingsOpen = false
  state.settingsLoading = false
  state.settingsSaving = false
  state.settingsError = null
  if (settingsPanel !== null) settingsPanel.hidden = true
  stage.classList.remove('is-settings-open')
  if (settingsButton !== null) {
    settingsButton.classList.remove('is-active')
    settingsButton.setAttribute('aria-expanded', 'false')
  }
  refreshWhale()
  api.qaMark?.({ type: 'settings-close', refocus })
  if (refocus && state.inputVisible) void focusPrompt()
}

async function stopResponse() {
  if (state.cancelling || !assistantBusy()) return
  state.cancelling = true
  touchActivity()
  refreshWhale()
  api.qaMark?.({ type: 'stop', cancelling: true })
  let result
  try {
    result = await api.cancelResponse()
  } catch {
    result = { ok: false }
  }
  state.cancelling = false
  api.qaMark?.({ type: 'stop', cancelling: false, ok: result !== null && result !== undefined && result.ok === true })
  if (result === null || result === undefined || result.ok !== true) {
    showInputError('Could not stop that reply. Try again in a moment.')
  }
  refreshWhale()
}

async function submitPrompt() {
  const text = promptEl.value.trim()
  if (text === '' || state.sending) return

  state.sending = true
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
  refreshWhale()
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
      inspecting = event.tool === 'look_at_screen' || event.tool === 'annotate_screen'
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
    if (state.settingsOpen) {
      closeSettings({ refocus: true })
      return
    }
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

function addDraft(text) {
  const draft = promptEl.value ? promptEl.value + '\n' + text : text
  if (draft.length > promptEl.maxLength) return showInputError('Draft exceeds 8,000 characters.')
  promptEl.value = draft
  onInput()
  void focusPrompt()
}

function wireEvents() {
  api.onAction(async ({ action, text }) => {
    if (action === 'draft') addDraft(text)
    if (action === 'voice') {
      voiceStatus.hidden = !text
      voiceStatus.textContent = text
      refreshWhale()
    }
    if (action === 'memory') {
      cancelDwellFocus()
      clearTimeout(hideTimer)
      await api.focusPet()
      memoryText.value = text
      memoryDialog.returnValue = ''
      memoryDialog.showModal()
      memoryText.focus()
    }
  })
  memoryDialog.addEventListener('close', async () => {
    if (memoryDialog.returnValue === 'save') {
      try { await api.saveMemory(memoryText.value) }
      catch { showInputError('Could not save your preference.') }
    }
    memoryText.value = ''
    if (state.inputVisible) void focusPrompt()
    else api.blurPet()
  })
  document.addEventListener('dragover', event => event.preventDefault())
  document.addEventListener('drop', async event => {
    event.preventDefault()
    if (memoryDialog.open) return
    const files = event.dataTransfer?.files
    if (files?.length !== 1 || !/\.(txt|md|csv|json|log)$/i.test(files[0].name)) {
      return showInputError('Drop one TXT, MD, CSV, JSON or LOG file.')
    }
    const file = files[0]
    if (file.size > 32000) return showInputError('Drop a shorter text excerpt.')
    try {
      const text = await file.text()
      if (!text.trim() || /[\0\uFFFD]/.test(text)) return showInputError('Expected readable UTF-8 text.')
      addDraft('Document (' + file.name + '):\n' + text + '\n\n')
    } catch { showInputError('Could not read this file.') }
  })
  petHit.addEventListener('pointerenter', onPetEnter)
  petHit.addEventListener('pointermove', onPetMove)
  petHit.addEventListener('pointerleave', onPetLeave)
  inputCloud.addEventListener('pointerenter', onInputEnter)
  inputCloud.addEventListener('pointerleave', onInputLeave)

  stopButton?.addEventListener('click', (event) => {
    event.stopPropagation()
    void stopResponse()
  })
  settingsButton?.addEventListener('click', (event) => {
    event.stopPropagation()
    if (state.settingsOpen) closeSettings({ refocus: true })
    else openSettings()
  })
  settingsClose?.addEventListener('click', (event) => {
    event.stopPropagation()
    closeSettings({ refocus: true })
  })
  modelSelect?.addEventListener('change', onModelSelectChange)
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.settingsOpen) {
      event.preventDefault()
      event.stopPropagation()
      closeSettings({ refocus: true })
    }
  })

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
    if (inspecting && state.activityKind === 'tool') callMascot('setGaze', -0.7, -0.8)
    else callMascot('setGaze', dx, dy)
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
