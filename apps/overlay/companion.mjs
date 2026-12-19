import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

export function composePrompt(text, memory) {
  const body = memory ? 'Saved user preference: ' + memory + '\n\nCurrent request:\n' + text : text
  if (body.length > 8000) throw new Error('Shorten the message or saved preference to fit 8,000 characters.')
  return body
}

export function targetFor(mark, width, height) {
  if (!(width > 0 && height > 0)) return null
  let { x, y } = mark
  if (mark.kind === 'arrow') {
    x = mark.toX
    y = mark.toY
  } else if (mark.kind === 'box') {
    x += mark.width / 2
    y += mark.height / 2
  } else if (!['circle', 'step'].includes(mark.kind)) return null
  if (!(Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x < width && y >= 0 && y < height)) return null
  return { x: x / width, y: y / height, at: Date.now() }
}

export async function pointAt(target, display) {
  if (!target || Date.now() - target.at > 30000) throw new Error('Ask for a fresh highlight first.')
  if (process.platform !== 'linux' || process.env.XDG_SESSION_TYPE === 'wayland' || !process.env.DISPLAY) {
    throw new Error('Pointer handover requires a Linux X11 session.')
  }
  const { bounds, scaleFactor } = display
  if (bounds.x || bounds.y) throw new Error('Pointer handover needs the primary display at the desktop origin.')
  const pixel = (axis, length) => String(Math.floor(axis * length * scaleFactor))
  await run('xdotool', ['mousemove', pixel(target.x, bounds.width), pixel(target.y, bounds.height)], { timeout: 2000 })
}

export async function dictate(signal, onTranscribe) {
  const model = process.env.DEEPDIVE_WHISPER_MODEL
  if (!model) throw new Error('Set DEEPDIVE_WHISPER_MODEL to a local whisper.cpp model before dictating.')
  const dir = await mkdtemp(join(tmpdir(), 'deepdive-voice-'))
  try {
    const wav = join(dir, 'input.wav')
    await run('arecord', ['-q','-f','S16_LE','-r','16000','-c','1','-d','8',wav], { timeout: 12000, signal })
    onTranscribe()
    const { stdout } = await run('whisper-cli', ['-m',model,'-f',wav,'-nt','-np'], { timeout: 60000, signal })
    if (!stdout.trim()) throw new Error('No speech detected.')
    return stdout.trim()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export function speak(text, signal) {
  const task = run('espeak-ng', ['--stdin'], { signal, timeout: 120000 })
  task.child.stdin.on('error', () => {})
  task.child.stdin.end(text)
  return task
}
