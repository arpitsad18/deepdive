import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const run = promisify(execFile)

// Keep word locations so the assistant can point at individual controls.
export function wordsFromTsv(tsv, pointer) {
  const words = []
  for (const line of tsv.split(/\r?\n/)) {
    const fields = line.split('\t')
    if (fields[0] !== '5' || fields.length < 12) continue
    const [x, y, w, h, confidence] = fields.slice(6, 11).map(Number)
    const text = fields[11].trim()
    if (!text || confidence < 35 || ![x,y,w,h,confidence].every(Number.isFinite)) continue
    const cx = Math.round(x + w/2)
    const cy = Math.round(y + h/2)
    words.push({ line: cx + ',' + cy + ' ' + text.slice(0, 100), index: words.length,
      distance: pointer ? Math.hypot(cx - pointer.x, cy - pointer.y) : 0 })
  }
  if (words.length > 300 && pointer) words.sort((a,b) => a.distance - b.distance)
  return words.slice(0, 300).sort((a,b) => a.index - b.index).map(w => w.line).join('\n') ||
    'No readable words found. Ask the user for more context.'
}

export async function readScreenText(png, pointer, signal) {
  try {
    const task = run('tesseract', ['stdin', 'stdout', '-l', process.env.DEEPDIVE_OCR_LANG || 'eng', '--psm', '11', 'tsv'],
      { timeout: 15000, maxBuffer: 4194304, signal })
    task.child.stdin.on('error', () => {}) // Early exit is reported by execFile.
    task.child.stdin.end(png)
    return wordsFromTsv((await task).stdout, pointer)
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error('Local screen reading failed. Check Tesseract and the installed OCR language. No image was sent.')
  }
}

export function providerRank(group, current) {
  if (group.id === current) return 0
  const key = (group.id + ' ' + group.name).toLowerCase().replace(/[^a-z]/g, '')
  if (key.includes('deepseekofficial')) return 1
  if (key.includes('opencodego')) return 2
  return 3
}
