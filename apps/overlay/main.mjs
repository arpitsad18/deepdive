/**
 * DeepDive overlay — Electron main process.
 *
 * Two transparent, always-on-top windows share one screen corner:
 *   - pet:   the living whale and its hover input cloud. Small and interactive.
 *   - cloud: streamed reply clouds. Larger, click-through, never takes focus.
 *
 * The main process owns the loopback bridge connection so renderers stay
 * sandboxed from Node. It also relays cursor position for the whale's gaze,
 * positions/resizes both windows together, and handles window focus safely.
 */

import { composePrompt, targetFor, pointAt, dictate, speak } from './companion.mjs'
import { app, dialog, BrowserWindow, Menu, ipcMain, screen } from 'electron'
import http from 'node:http'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))

if (process.platform === 'linux') {
  // Native Wayland forbids app-controlled always-on-top for toplevels; XWayland
  // gives us compositing, stacking, click-through and focus control. The start
  // script also sets ELECTRON_OZONE_PLATFORM_HINT=x11 before launch.
  app.commandLine.appendSwitch('ozone-platform', process.env.DEEPDIVE_OZONE || 'x11')
  app.commandLine.appendSwitch('enable-transparent-visuals')
  // A tiny vector overlay does not need the GPU compositor, and software
  // rendering keeps the transparent windows alive on desktops where the
  // Electron GPU process is blocked from DRI devices (VMs, remote sessions,
  // hardened desktops). This also avoids a GPU process crash loop.
  app.disableHardwareAcceleration()
  app.commandLine.appendSwitch('disable-gpu')
}
app.setName('DeepDive')

const PET_WIDTH = 360
const PET_HEIGHT = 216
const CLOUD_WIDTH = 430
const EDGE_MARGIN = 16
const CLOUD_OVERLAP = 2
const CLOUD_MIN_HEIGHT = 72

try {
  mkdirSync(configDir(), { recursive: true, mode: 0o700 })
  app.setPath('userData', join(configDir(), 'overlay'))
} catch (error) {
  console.warn('[overlay] could not prepare the user data directory:', error)
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

/** @type {BrowserWindow | undefined} */
let petWindow
/** @type {BrowserWindow | undefined} */
let cloudWindow
/** @type {BrowserWindow | undefined} */
let inkWindow
let cursorTimer
let bridgeReconnectTimer
let reconnecting = false
let quitting = false
let lastCloudHeight = 0
let inkHasContent = false
let target = null
let lastReply = ''
let recording
let reading
const prefsPath = join(app.getPath('userData'), 'companion.json')
let prefs = { memory: '', textOnly: false }
try {
  const data = JSON.parse(readFileSync(prefsPath, 'utf8'))
  prefs = { memory: typeof data.memory === 'string' ? data.memory.slice(0, 600) : '', textOnly: data.textOnly === true }
} catch (error) {
  if (error.code !== 'ENOENT') {
    prefs.textOnly = true
    console.warn('[overlay] Preferences unreadable. Using OCR until preferences are reset.')
  }
}

function savePrefs(changes) {
  const next = { ...prefs, ...changes }
  mkdirSync(dirname(prefsPath), { recursive: true, mode: 0o700 })
  const temp = prefsPath + '.tmp'
  writeFileSync(temp, JSON.stringify(next), { mode: 0o600 })
  renameSync(temp, prefsPath)
  prefs = next
}
/** @type {{pet: boolean, cloud: boolean, ink: boolean} | null} */
let captureHiddenState = null
let captureRestoreTimer
let lastRestingPointer = null
const pointerStill = { x: null, y: null, since: 0 }
let lastBridgeStatus = { status: 'connecting', sessionId: null, model: null, error: null }

const bridgeState = {
  request: undefined,
  status: 'connecting',
  sessionId: null,
  model: null,
  token: null,
  port: null,
  retryDelay: 700,
  lastLoggedError: null,
}

function configDir() {
  if (process.env.DEEPDIVE_CONFIG_DIR) return process.env.DEEPDIVE_CONFIG_DIR
  const base = process.env.XDG_CONFIG_HOME || join(homedir(), '.config')
  return join(base, 'deepdive')
}

function descriptorPath() {
  return join(configDir(), 'bridge.json')
}

function readDescriptor() {
  try {
    const value = JSON.parse(readFileSync(descriptorPath(), 'utf8'))
    if (value !== null && typeof value === 'object' && typeof value.port === 'number' && typeof value.token === 'string') {
      return value
    }
  } catch {
    // Missing, rotated, or partially written descriptor: wait and retry.
  }
  return undefined
}

function sendToAll(channel, payload) {
  for (const window of [petWindow, cloudWindow]) {
    if (window !== undefined && !window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send(channel, payload)
    }
  }
}

function updateBridgeStatus(status, error = null) {
  if (bridgeState.status === status && lastBridgeStatus.error === error) return
  bridgeState.status = status
  lastBridgeStatus = { status, sessionId: bridgeState.sessionId, model: bridgeState.model, error }
  sendToAll('bridge:status', lastBridgeStatus)
}

function layout() {
  const work = screen.getPrimaryDisplay().workArea
  const petX = work.x + work.width - PET_WIDTH - EDGE_MARGIN
  const petY = work.y + work.height - PET_HEIGHT - EDGE_MARGIN
  const cloudWidth = Math.min(CLOUD_WIDTH, Math.max(320, work.width - 24))
  const cloudX = Math.max(work.x + 8, petX + PET_WIDTH - 6 - cloudWidth)
  const cloudMaxHeight = Math.max(CLOUD_MIN_HEIGHT, petY - work.y - 12)
  return { work, petX, petY, cloudWidth, cloudX, cloudMaxHeight }
}

function placePet() {
  if (petWindow === undefined || petWindow.isDestroyed()) return
  const l = layout()
  petWindow.setBounds({ x: l.petX, y: l.petY, width: PET_WIDTH, height: PET_HEIGHT }, false)
}

function placeCloud(height) {
  if (cloudWindow === undefined || cloudWindow.isDestroyed()) return
  const l = layout()
  const sanitized = Number.isFinite(height) ? Math.max(0, Math.ceil(height)) : 0
  const clamped = Math.min(l.cloudMaxHeight, sanitized)
  lastCloudHeight = clamped
  if (clamped <= 0) {
    if (cloudWindow.isVisible()) cloudWindow.hide()
    return
  }
  const y = Math.max(l.work.y + 10, l.petY - CLOUD_OVERLAP - clamped)
  cloudWindow.setBounds({ x: l.cloudX, y, width: l.cloudWidth, height: clamped }, false)
  // A height report can arrive while the overlay is hidden for a screen
  // capture (for example when the activity bubble changes). Never let a
  // resize bring the cloud window back into the screenshot mid-capture.
  if (captureHiddenState === null && !cloudWindow.isVisible()) cloudWindow.showInactive()
}

function pointInBounds(point, bounds) {
  return point.x >= bounds.x && point.x < bounds.x + bounds.width
    && point.y >= bounds.y && point.y < bounds.y + bounds.height
}

function raiseOverlaysAboveInk() {
  for (const window of [petWindow, cloudWindow]) {
    if (window === undefined || window.isDestroyed() || !window.isVisible()) continue
    try { window.moveTop() } catch { /* platform optional; always-on-top is the fallback */ }
  }
}

function placeInk() {
  if (inkWindow === undefined || inkWindow.isDestroyed()) return
  const bounds = screen.getPrimaryDisplay().bounds
  inkWindow.setBounds({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }, false)
}

function showInkWindow() {
  if (inkWindow === undefined || inkWindow.isDestroyed()) return
  if (!inkWindow.isVisible()) {
    inkWindow.setBounds(screen.getPrimaryDisplay().bounds, false)
    inkWindow.showInactive()
  }
  inkWindow.setIgnoreMouseEvents(true)
  raiseOverlaysAboveInk()
}

function clearInk() {
  target = null
  if (inkWindow === undefined || inkWindow.isDestroyed()) return
  if (!inkHasContent && !inkWindow.isVisible()) return
  inkHasContent = false
  inkWindow.webContents.send('ink:update', { type: 'clear' })
  if (inkWindow.isVisible()) inkWindow.hide()
}

function handleAnnotation(event) {
  if (inkWindow === undefined || inkWindow.isDestroyed()) return
  const mode = event.mode === 'add' ? 'add' : event.mode === 'clear' ? 'clear' : 'replace'
  if (mode === 'clear') {
    clearInk()
    return
  }
  const annotations = Array.isArray(event.annotations) ? event.annotations : []
  target = annotations.map(mark => targetFor(mark, event.sourceWidth, event.sourceHeight)).find(Boolean) ?? null
  if (mode === 'replace') inkHasContent = annotations.length > 0
  else if (annotations.length > 0) inkHasContent = true
  showInkWindow()
  inkWindow.webContents.send('ink:update', {
    type: 'annotate',
    mode,
    annotations,
    sourceWidth: Number.isFinite(event.sourceWidth) ? event.sourceWidth : 0,
    sourceHeight: Number.isFinite(event.sourceHeight) ? event.sourceHeight : 0,
  })
}

function ackCaptureReady(id) {
  const descriptor = readDescriptor()
  if (descriptor === undefined) return
  void requestJson(descriptor.port, descriptor.token, '/capture-ready', { id }).catch(() => {})
}

function hideOverlayForCapture(id) {
  if (captureHiddenState === null) {
    captureHiddenState = {
      pet: petWindow !== undefined && !petWindow.isDestroyed() && petWindow.isVisible(),
      cloud: cloudWindow !== undefined && !cloudWindow.isDestroyed() && cloudWindow.isVisible(),
      ink: inkWindow !== undefined && !inkWindow.isDestroyed() && inkWindow.isVisible(),
    }
    if (captureHiddenState.pet) petWindow.hide()
    if (captureHiddenState.cloud) cloudWindow.hide()
    if (captureHiddenState.ink) inkWindow.hide()
    if (process.env.DEEPDIVE_QA === '1') {
      console.log(`[qa ${Date.now() % 100000}] capture hide pet=${captureHiddenState.pet} cloud=${captureHiddenState.cloud} ink=${captureHiddenState.ink}`)
    }
    clearTimeout(captureRestoreTimer)
    // Safety net: if the bridge dies mid-capture, never leave the overlay hidden.
    captureRestoreTimer = setTimeout(() => { restoreOverlayAfterCapture() }, 15_000)
  }
  ackCaptureReady(id)
}

function restoreOverlayAfterCapture() {
  if (captureHiddenState === null) return
  clearTimeout(captureRestoreTimer)
  const hidden = captureHiddenState
  captureHiddenState = null
  if (hidden.pet && petWindow !== undefined && !petWindow.isDestroyed()) petWindow.showInactive()
  if (cloudWindow !== undefined && !cloudWindow.isDestroyed()) {
    // Use the latest measured height, since activity/resize reports may have
    // arrived while the window was hidden. lastCloudHeight > 0 means the cloud
    // window has content that should be visible.
    if (lastCloudHeight > 0) placeCloud(lastCloudHeight)
  }
  if (hidden.ink && inkWindow !== undefined && !inkWindow.isDestroyed()) inkWindow.showInactive()
  if (hidden.ink) raiseOverlaysAboveInk()
  if (process.env.DEEPDIVE_QA === '1') {
    console.log(`[qa ${Date.now() % 100000}] capture show pet=${hidden.pet} cloud=${hidden.cloud} ink=${hidden.ink}`)
  }
}

function trackPointerRest(point) {
  const now = Date.now()
  if (pointerStill.x === null || Math.abs(point.x - pointerStill.x) > 3 || Math.abs(point.y - pointerStill.y) > 3) {
    pointerStill.x = point.x
    pointerStill.y = point.y
    pointerStill.since = now
    return
  }
  if (now - pointerStill.since < 350) return
  const overPet = petWindow !== undefined && !petWindow.isDestroyed() && petWindow.isVisible()
    && pointInBounds(point, petWindow.getBounds())
  const overCloud = cloudWindow !== undefined && !cloudWindow.isDestroyed() && cloudWindow.isVisible()
    && pointInBounds(point, cloudWindow.getBounds())
  if (overPet || overCloud) return
  lastRestingPointer = { x: point.x, y: point.y, at: now }
}

function createInkWindow() {
  const bounds = screen.getPrimaryDisplay().bounds
  inkWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    fullscreenable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    title: 'DeepDive Ink',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  })
  inkWindow.setMenu(null)
  inkWindow.setAlwaysOnTop(true, 'screen-saver')
  inkWindow.setIgnoreMouseEvents(true)
  try { inkWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }) } catch { /* platform optional */ }
  inkWindow.on('closed', () => { if (!quitting) void quitApplication() })
  inkWindow.on('unresponsive', () => console.warn('[overlay] ink window became unresponsive'))
  inkWindow.webContents.on('did-finish-load', () => {
    if (inkWindow !== undefined && !inkWindow.isDestroyed()) inkWindow.setIgnoreMouseEvents(true)
  })
}

function createWindows() {
  const l = layout()

  createInkWindow()

  petWindow = new BrowserWindow({
    width: PET_WIDTH,
    height: PET_HEIGHT,
    x: l.petX,
    y: l.petY,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    fullscreenable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: true,
    title: 'DeepDive Companion',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  })
  petWindow.setMenu(null)
  petWindow.setAlwaysOnTop(true, 'screen-saver')
  try { petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }) } catch { /* platform optional */ }

  cloudWindow = new BrowserWindow({
    width: l.cloudWidth,
    height: 360,
    x: l.cloudX,
    y: l.petY - CLOUD_OVERLAP - 360,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    fullscreenable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    title: 'DeepDive Clouds',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  })
  cloudWindow.setMenu(null)
  cloudWindow.setAlwaysOnTop(true, 'screen-saver')
  cloudWindow.setIgnoreMouseEvents(true)
  try { cloudWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }) } catch { /* platform optional */ }

  petWindow.on('closed', () => { if (!quitting) void quitApplication() })
  cloudWindow.on('closed', () => { if (!quitting) void quitApplication() })
  petWindow.on('unresponsive', () => console.warn('[overlay] pet window became unresponsive'))
  cloudWindow.on('unresponsive', () => console.warn('[overlay] cloud window became unresponsive'))

  cloudWindow.webContents.on('did-finish-load', () => {
    if (cloudWindow !== undefined && !cloudWindow.isDestroyed()) cloudWindow.setIgnoreMouseEvents(true)
  })
}

async function loadWindows() {
  if (petWindow === undefined || cloudWindow === undefined || inkWindow === undefined) return
  await Promise.all([
    petWindow.loadFile(join(__dirname, 'src', 'pet', 'index.html')),
    cloudWindow.loadFile(join(__dirname, 'src', 'clouds', 'index.html')),
    inkWindow.loadFile(join(__dirname, 'src', 'ink', 'index.html')),
  ])
  if (petWindow.isDestroyed()) return
  petWindow.showInactive()
}

function scheduleBridgeReconnect() {
  if (reconnecting || quitting) return
  reconnecting = true
  clearTimeout(bridgeReconnectTimer)
  const delay = bridgeState.retryDelay
  bridgeState.retryDelay = Math.min(4000, Math.round(bridgeState.retryDelay * 1.45))
  bridgeReconnectTimer = setTimeout(() => {
    reconnecting = false
    connectBridge()
  }, delay)
}

function handleBridgeEvent(event) {
  if (event === null || typeof event !== 'object' || typeof event.type !== 'string') return
  if (event.type === 'hello') {
    bridgeState.sessionId = typeof event.sessionId === 'string' ? event.sessionId : null
    bridgeState.model = typeof event.model === 'string' ? event.model : null
    bridgeState.retryDelay = 700
    bridgeState.lastLoggedError = null
    updateBridgeStatus('connected')
  } else if (event.type === 'ready') {
    if (typeof event.model === 'string') bridgeState.model = event.model
    if (typeof event.sessionId === 'string') bridgeState.sessionId = event.sessionId
    updateBridgeStatus('connected')
  } else if (event.type === 'error' && event.fatal === true) {
    console.warn(`[overlay] bridge error: ${event.message}`)
  } else if (event.type === 'annotate') {
    handleAnnotation(event)
    return
  } else if (event.type === 'capture_hide') {
    hideOverlayForCapture(typeof event.id === 'string' ? event.id : '')
    return
  } else if (event.type === 'capture_show') {
    restoreOverlayAfterCapture()
    return
  }
  if (event.type === 'assistant_done' && !event.cancelled && !event.error && typeof event.text === 'string') lastReply = event.text
  sendToAll('bridge:event', event)
}

function connectBridge() {
  if (quitting || bridgeState.request !== undefined) return
  const descriptor = readDescriptor()
  if (descriptor === undefined) {
    bridgeState.retryDelay = 700
    updateBridgeStatus('connecting', 'Waiting for DeepSeek Harness...')
    if (bridgeState.lastLoggedError !== 'missing') {
      bridgeState.lastLoggedError = 'missing'
      console.log('[overlay] waiting for the DeepDive bridge descriptor')
    }
    scheduleBridgeReconnect()
    return
  }

  bridgeState.port = descriptor.port
  bridgeState.token = descriptor.token
  bridgeState.retryDelay = 700

  let settled = false
  const fail = (error) => {
    if (settled) return
    settled = true
    bridgeState.request = undefined
    const message = error instanceof Error ? error.message : String(error)
    if (bridgeState.lastLoggedError !== message) {
      bridgeState.lastLoggedError = message
      console.warn(`[overlay] bridge unavailable: ${message}`)
    }
    updateBridgeStatus('connecting', 'Reconnecting to DeepSeek Harness...')
    if (bridgeState.sessionId === null) sendToAll('bridge:reset', {})
    scheduleBridgeReconnect()
  }

  const request = http.request({
    host: '127.0.0.1',
    port: descriptor.port,
    path: '/events',
    method: 'GET',
    headers: {
      Authorization: `Bearer ${descriptor.token}`,
      Accept: 'text/event-stream',
    },
  }, (response) => {
    if (response.statusCode !== 200) {
      response.resume()
      fail(new Error(`HTTP ${response.statusCode}`))
      return
    }
    console.log('[overlay] connected to the DeepDive bridge')
    bridgeState.request = undefined
    bridgeState.lastLoggedError = null
    response.setEncoding('utf8')
    let buffer = ''
    response.on('data', (chunk) => {
      buffer += chunk
      let newline
      while ((newline = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newline).replace(/\r$/, '')
        buffer = buffer.slice(newline + 1)
        if (line === '' || line.startsWith(':')) continue
        if (!line.startsWith('data: ')) continue
        try {
          handleBridgeEvent(JSON.parse(line.slice(6)))
        } catch (error) {
          console.warn('[overlay] malformed bridge event:', error.message)
        }
      }
    })
    response.on('end', () => {
      if (settled) return
      settled = true
      bridgeState.request = undefined
      updateBridgeStatus('connecting', 'Connection to DeepSeek Harness closed')
      scheduleBridgeReconnect()
    })
    response.on('error', fail)
    response.on('close', () => {
      if (!settled) {
        settled = true
        bridgeState.request = undefined
        updateBridgeStatus('connecting', 'Connection to DeepSeek Harness closed')
        scheduleBridgeReconnect()
      }
    })
  })

  bridgeState.request = request
  request.on('error', fail)
  request.end()
}

function requestJson(port, token, path, body, timeoutMs = 15_000) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : Buffer.from(JSON.stringify(body))
    const request = http.request({
      host: '127.0.0.1',
      port,
      path,
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(payload === undefined ? {} : { 'Content-Type': 'application/json', 'Content-Length': payload.length }),
      },
      timeout: timeoutMs,
    }, (response) => {
      const chunks = []
      response.on('data', (chunk) => chunks.push(chunk))
      response.on('end', () => {
        let parsed
        try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { parsed = undefined }
        resolve({ status: response.statusCode || 0, body: parsed })
      })
    })
    request.on('timeout', () => request.destroy(new Error('The DeepDive bridge timed out.')))
    request.on('error', reject)
    if (payload !== undefined) request.write(payload)
    request.end()
  })
}

async function sendMessage(text) {
  const descriptor = readDescriptor()
  if (descriptor === undefined) {
    return { ok: false, error: 'DeepDive is still waking up. Is DeepSeek Harness running?' }
  }
  try {
    const pointer = lastRestingPointer !== null && Date.now() - lastRestingPointer.at <= 60_000
      ? { x: lastRestingPointer.x, y: lastRestingPointer.y, at: lastRestingPointer.at }
      : undefined
    if (prefs.textOnly && descriptor.screenText !== true) {
      return { ok: false, error: 'Update the DeepDive Harness plugin before using screen text mode.' }
    }
    reading?.abort()
    const payload = { text: composePrompt(text, prefs.memory), pointer, textOnly: prefs.textOnly }
    const response = await requestJson(descriptor.port, descriptor.token, '/message', payload)
    if (response.status !== 202 || response.body?.ok !== true || typeof response.body.id !== 'string') {
      return { ok: false, error: response.body?.error || `The bridge refused the message (HTTP ${response.status}).` }
    }
    // A new request starts a new visual thought; old guidance from the previous
    // exchange is stale the moment the user sends it.
    clearInk()
    const userMessage = { id: response.body.id, text, ts: Date.now() }
    if (cloudWindow !== undefined && !cloudWindow.isDestroyed()) {
      cloudWindow.webContents.send('bridge:user', userMessage)
    }
    return { ok: true, id: response.body.id }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

async function cancelResponse() {
  const descriptor = readDescriptor()
  if (descriptor === undefined) return { ok: false }
  try {
    const response = await requestJson(descriptor.port, descriptor.token, '/cancel', {})
    return { ok: response.status === 200 }
  } catch {
    return { ok: false }
  }
}

async function getControlOptions() {
  const descriptor = readDescriptor()
  if (descriptor === undefined) {
    return { ok: false, error: 'DeepDive is still waking up. Is DeepSeek Harness running?' }
  }
  try {
    const response = await requestJson(descriptor.port, descriptor.token, '/models', undefined, 25_000)
    if (response.status !== 200 || response.body?.ok !== true) {
      return { ok: false, error: response.body?.error || `The bridge refused the model list (HTTP ${response.status}).` }
    }
    return response.body
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

async function setAssistantSelection(selection) {
  const descriptor = readDescriptor()
  if (descriptor === undefined) {
    return { ok: false, error: 'DeepDive is still waking up. Is DeepSeek Harness running?' }
  }
  if (selection === null || typeof selection !== 'object' || Array.isArray(selection)) {
    return { ok: false, error: 'A model selection is required.' }
  }
  try {
    const response = await requestJson(descriptor.port, descriptor.token, '/selection', selection, 25_000)
    if (response.status !== 200 || response.body?.ok !== true) {
      return { ok: false, error: response.body?.error || `The bridge refused that model selection (HTTP ${response.status}).` }
    }
    return response.body
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

function focusPet() {
  if (petWindow === undefined || petWindow.isDestroyed()) return false
  if (captureHiddenState !== null) return false
  if (!petWindow.isVisible()) petWindow.show()
  petWindow.focus()
  petWindow.webContents.focus()
  if (process.env.DEEPDIVE_QA === '1') console.log(`[qa ${Date.now() % 100000}] focusPet requested, focused=${petWindow.isFocused()}`)
  return true
}

function blurPet() {
  if (petWindow !== undefined && !petWindow.isDestroyed()) petWindow.blur()
}

function notifyPet(action, text = '') {
  if (petWindow && !petWindow.isDestroyed()) petWindow.webContents.send('pet:action', { action, text })
}

async function runVoice(input) {
  const controller = new AbortController()
  try {
    if (input) {
      recording = controller
      notifyPet('voice', 'Listening for 8 seconds…')
      const text = await dictate(controller.signal, () => notifyPet('voice', 'Transcribing locally…'))
      if (!controller.signal.aborted) notifyPet('draft', text)
    } else {
      reading = controller
      await speak(lastReply, controller.signal)
    }
  } catch (error) {
    if (!controller.signal.aborted) dialog.showErrorBox('DeepDive voice', error.code === 'ENOENT'
      ? 'Missing local program: ' + error.path : error.message.slice(0, 240))
  } finally {
    if (input) {
      recording = undefined
      notifyPet('voice')
    } else reading = undefined
  }
}

function updateMenuPrefs(changes) {
  try { savePrefs(changes) }
  catch { dialog.showErrorBox('DeepDive', 'Your settings could not be saved. Previous settings still apply.') }
}

function showMenu() {
  if (petWindow === undefined || petWindow.isDestroyed()) return
  const chosen = target
  const menu = Menu.buildFromTemplate([
    { label: 'Explain my screen', click: () => notifyPet('draft', 'Look at my screen and explain what I am looking at.') },
    { label: 'Guide me step by step', click: () => notifyPet('draft', 'Look at my screen and highlight the next step to ') },
    { label: 'Move pointer to first highlight', enabled: !!chosen && Date.now() - chosen.at < 30000,
      click: () => {
        if (chosen && chosen === target) void pointAt(chosen, screen.getPrimaryDisplay())
          .catch(error => dialog.showErrorBox('Pointer handover', error.message))
      } },
    { label: 'Clear highlights', enabled: inkHasContent, click: clearInk },
    { type: 'separator' },
    { label: recording ? 'Cancel dictation' : 'Dictate a message (8 seconds)', enabled: !reading,
      click: () => recording ? recording.abort() : void runVoice(true) },
    { label: reading ? 'Stop reading' : 'Read last reply aloud', enabled: !!lastReply && !recording,
      click: () => reading ? reading.abort() : void runVoice(false) },
    { type: 'separator' },
    { label: 'Use local OCR for new screen requests', type: 'checkbox', checked: prefs.textOnly,
      click: item => updateMenuPrefs({ textOnly: item.checked }) },
    { label: prefs.memory ? 'Edit saved preference…' : 'Save a preference…', click: () => notifyPet('memory', prefs.memory) },
    { label: 'Forget preference', enabled: !!prefs.memory, click: () => updateMenuPrefs({ memory: '' }) },
    { type: 'separator' },
    { label: 'Quit DeepDive', click: () => { void quitApplication() } },
  ])
  menu.popup({ window: petWindow })
}

app.on('before-quit', () => {
  recording?.abort()
  reading?.abort()
})

function installQaCapture() {
  if (process.env.DEEPDIVE_QA !== '1') return
  process.on('SIGUSR1', () => {
    void (async () => {
      try {
        const dir = process.env.DEEPDIVE_QA_DIR || join(configDir(), 'qa')
        mkdirSync(dir, { recursive: true })
        if (petWindow !== undefined && !petWindow.isDestroyed()) {
          const petImage = await petWindow.webContents.capturePage()
          writeFileSync(join(dir, 'pet.png'), petImage.toPNG())
        }
        if (cloudWindow !== undefined && !cloudWindow.isDestroyed()) {
          const cloudImage = await cloudWindow.webContents.capturePage()
          writeFileSync(join(dir, 'cloud.png'), cloudImage.toPNG())
        }
        if (inkWindow !== undefined && !inkWindow.isDestroyed() && inkWindow.isVisible()) {
          const inkImage = await inkWindow.webContents.capturePage()
          writeFileSync(join(dir, 'ink.png'), inkImage.toPNG())
        }
        console.log(`[qa] captured window images to ${dir}`)
      } catch (error) {
        console.error('[qa] window capture failed:', error)
      }
    })()
  })
  process.on('SIGUSR2', () => {
    try {
      const dir = process.env.DEEPDIVE_QA_DIR || join(configDir(), 'qa')
      mkdirSync(dir, { recursive: true })
      const point = screen.getCursorScreenPoint()
      writeFileSync(join(dir, 'cursor.json'), `${JSON.stringify({ x: point.x, y: point.y, at: Date.now() })}\n`)
      console.log(`[qa] cursor ${point.x},${point.y}`)
    } catch (error) {
      console.error('[qa] cursor probe failed:', error)
    }
  })
  // Extra QA signals ride on ordinary Unix signals because Linux has only two
  // USR signals. They are installed only when DEEPDIVE_QA=1, and only the
  // development helper ever sends them.
  process.on('SIGHUP', () => {
    const bounds = screen.getPrimaryDisplay().bounds
    const w = bounds.width
    const h = bounds.height
    handleAnnotation({
      mode: 'replace',
      sourceWidth: w,
      sourceHeight: h,
      annotations: [
        { kind: 'circle', x: Math.round(w * 0.36), y: Math.round(h * 0.3), radius: 110 },
        { kind: 'box', x: Math.round(w * 0.5), y: Math.round(h * 0.2), width: 390, height: 86 },
        { kind: 'underline', x: Math.round(w * 0.5), y: Math.round(h * 0.36), width: 360 },
        { kind: 'arrow', x: Math.round(w * 0.7), y: Math.round(h * 0.68), toX: Math.round(w * 0.58), toY: Math.round(h * 0.43) },
        { kind: 'label', x: Math.round(w * 0.53), y: Math.round(h * 0.11), text: 'Look here' },
        { kind: 'step', x: Math.round(w * 0.23), y: Math.round(h * 0.6), text: 'Open the menu' },
        { kind: 'step', x: Math.round(w * 0.23), y: Math.round(h * 0.68), text: 'Choose Settings' },
        // Layering probes: these two sit under the whale/cloud corner, so the
        // QA frame shows whether the ink layer stays below the reading layer.
        { kind: 'circle', x: Math.round(w * 0.88), y: Math.round(h * 0.78), radius: 180 },
        { kind: 'label', x: Math.round(w * 0.79), y: Math.round(h * 0.42), text: 'Ink below clouds?' },
      ],
    })
    console.log('[qa] sample ink drawn')
  })
  process.on('SIGURG', () => { clearInk(); console.log('[qa] ink cleared') })
  const samples = [
    { kind: 'thinking' },
    { kind: 'analysis' },
    { kind: 'tool', tool: 'bash' },
    { kind: 'web_search' },
    { kind: 'fetch' },
    { kind: 'team', count: 2 },
  ]
  let sampleIndex = 0
  process.on('SIGWINCH', () => {
    if (sampleIndex >= samples.length) {
      sendToAll('bridge:event', { type: 'activity', turnId: 'qa', kind: 'idle' })
      sampleIndex = 0
      console.log('[qa] activity sample idle')
      return
    }
    const sample = samples[sampleIndex]
    sampleIndex += 1
    sendToAll('bridge:event', { type: 'activity', turnId: 'qa', ...sample })
    console.log(`[qa] activity sample ${sample.kind}`)
  })
  console.log('[qa] SIGUSR1 capture / SIGUSR2 cursor / SIGHUP sample ink / SIGWINCH activity samples / SIGURG clear ink armed')
}

async function quitApplication() {
  if (quitting) return
  quitting = true
  clearTimeout(bridgeReconnectTimer)
  clearTimeout(captureRestoreTimer)
  clearInterval(cursorTimer)
  try { bridgeState.request?.destroy() } catch { /* already closed */ }
  bridgeState.request = undefined
  for (const window of [inkWindow, cloudWindow, petWindow]) {
    if (window !== undefined && !window.isDestroyed()) {
      try { window.destroy() } catch { /* already gone */ }
    }
  }
  app.quit()
}

function registerIpc() {
  ipcMain.handle('overlay:state', () => ({
    bridge: lastBridgeStatus,
    version: app.getVersion(),
    platform: process.platform,
  }))
  ipcMain.handle('pet:memory', (_event, text) => {
    if (typeof text !== 'string' || text.length > 600) throw new Error('Preference too long.')
    savePrefs({ memory: text.trim() })
  })
  ipcMain.handle('pet:focus', () => focusPet())
  ipcMain.on('qa:mark', (_event, payload) => {
    if (process.env.DEEPDIVE_QA === '1') console.log(`[qa ${Date.now() % 100000}]`, JSON.stringify(payload))
  })
  ipcMain.handle('pet:blur', () => { blurPet(); return true })
  ipcMain.handle('pet:menu', () => { showMenu(); return true })
  ipcMain.handle('bridge:send', async (_event, text) => {
    if (typeof text !== 'string') return { ok: false, error: 'Message text is required.' }
    return sendMessage(text)
  })
  ipcMain.handle('bridge:cancel', async () => cancelResponse())
  ipcMain.handle('controls:get', async () => getControlOptions())
  ipcMain.handle('controls:set', async (_event, selection) => setAssistantSelection(selection))
  ipcMain.on('cloud:resize', (_event, height) => {
    placeCloud(typeof height === 'number' ? height : 0)
  })
}

if (gotLock) {
  app.on('second-instance', () => {
    focusPet()
  })

  app.whenReady().then(async () => {
    registerIpc()
    createWindows()
    await loadWindows()
    placePet()
    placeInk()
    installQaCapture()
    sendToAll('bridge:status', lastBridgeStatus)
    connectBridge()

    cursorTimer = setInterval(() => {
      if (captureHiddenState !== null) return
      const point = screen.getCursorScreenPoint()
      trackPointerRest(point)
      if (petWindow === undefined || petWindow.isDestroyed() || !petWindow.isVisible()) return
      const bounds = petWindow.getBounds()
      petWindow.webContents.send('cursor', {
        x: point.x - bounds.x,
        y: point.y - bounds.y,
        windowWidth: bounds.width,
        windowHeight: bounds.height,
      })
    }, 60)

    const refreshDisplays = () => {
      placePet()
      placeInk()
      if (lastCloudHeight > 0) placeCloud(lastCloudHeight)
    }
    screen.on('display-metrics-changed', refreshDisplays)
    screen.on('display-added', refreshDisplays)
    screen.on('display-removed', refreshDisplays)
  })

  app.on('before-quit', () => {
    quitting = true
  })

  process.on('SIGTERM', () => { void quitApplication() })
  process.on('SIGINT', () => { void quitApplication() })
}
