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

import { app, BrowserWindow, Menu, ipcMain, screen } from 'electron'
import http from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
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
const PET_HEIGHT = 320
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
let cursorTimer
let bridgeReconnectTimer
let reconnecting = false
let quitting = false
let lastCloudHeight = 0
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
  if (!cloudWindow.isVisible()) cloudWindow.showInactive()
}

function createWindows() {
  const l = layout()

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
  if (petWindow === undefined || cloudWindow === undefined) return
  await Promise.all([
    petWindow.loadFile(join(__dirname, 'src', 'pet', 'index.html')),
    cloudWindow.loadFile(join(__dirname, 'src', 'clouds', 'index.html')),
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
  }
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
    const response = await requestJson(descriptor.port, descriptor.token, '/message', { text })
    if (response.status !== 202 || response.body?.ok !== true || typeof response.body.id !== 'string') {
      return { ok: false, error: response.body?.error || `The bridge refused the message (HTTP ${response.status}).` }
    }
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

function focusPet() {
  if (petWindow === undefined || petWindow.isDestroyed()) return false
  if (!petWindow.isVisible()) petWindow.show()
  petWindow.focus()
  petWindow.webContents.focus()
  if (process.env.DEEPDIVE_QA === '1') console.log(`[qa ${Date.now() % 100000}] focusPet requested, focused=${petWindow.isFocused()}`)
  return true
}

function blurPet() {
  if (petWindow !== undefined && !petWindow.isDestroyed()) petWindow.blur()
}

function showMenu() {
  if (petWindow === undefined || petWindow.isDestroyed()) return
  const menu = Menu.buildFromTemplate([
    {
      label: 'About DeepDive',
      enabled: false,
    },
    { type: 'separator' },
    {
      label: 'Quit DeepDive',
      click: () => { void quitApplication() },
    },
  ])
  menu.popup({ window: petWindow })
}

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
  console.log('[qa] SIGUSR1 window capture / SIGUSR2 cursor probe armed')
}

async function quitApplication() {
  if (quitting) return
  quitting = true
  clearTimeout(bridgeReconnectTimer)
  clearInterval(cursorTimer)
  try { bridgeState.request?.destroy() } catch { /* already closed */ }
  bridgeState.request = undefined
  for (const window of [cloudWindow, petWindow]) {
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
    installQaCapture()
    sendToAll('bridge:status', lastBridgeStatus)
    connectBridge()

    cursorTimer = setInterval(() => {
      if (petWindow === undefined || petWindow.isDestroyed() || !petWindow.isVisible()) return
      const point = screen.getCursorScreenPoint()
      const bounds = petWindow.getBounds()
      petWindow.webContents.send('cursor', {
        x: point.x - bounds.x,
        y: point.y - bounds.y,
        windowWidth: bounds.width,
        windowHeight: bounds.height,
      })
    }, 60)

    screen.on('display-metrics-changed', () => {
      placePet()
      if (lastCloudHeight > 0) placeCloud(lastCloudHeight)
    })
    screen.on('display-added', () => {
      placePet()
      if (lastCloudHeight > 0) placeCloud(lastCloudHeight)
    })
    screen.on('display-removed', () => {
      placePet()
      if (lastCloudHeight > 0) placeCloud(lastCloudHeight)
    })
  })

  app.on('before-quit', () => {
    quitting = true
  })

  process.on('SIGTERM', () => { void quitApplication() })
  process.on('SIGINT', () => { void quitApplication() })
}
