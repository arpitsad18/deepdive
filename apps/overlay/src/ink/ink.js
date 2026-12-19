/**
 * On-screen guidance ink.
 *
 * The main process forwards annotation commands here. Coordinates arrive in
 * pixels of the screenshot the assistant last saw; this renderer maps them
 * onto the full-screen ink window. Everything is painted as vector strokes
 * with a white halo, and labels/steps are HTML pills from the cloud family.
 * The window is click-through; no pointer logic lives here.
 */

const api = window.deepdive
if (api === undefined) throw new Error('DeepDive preload bridge is unavailable.')

const shapes = document.getElementById('shapes')
const labels = document.getElementById('labels')

const SVG_NS = 'http://www.w3.org/2000/svg'
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? { matches: false }

const state = {
  marks: [],
  source: { width: window.innerWidth || 1920, height: window.innerHeight || 1080 },
}

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value))

function svgElement(tag, attributes) {
  const element = document.createElementNS(SVG_NS, tag)
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value))
  return element
}

function animateStroke(element) {
  if (reducedMotion.matches) return
  let length = 0
  try {
    length = element.getTotalLength()
  } catch {
    return
  }
  if (!Number.isFinite(length) || length <= 0) return
  element.style.strokeDasharray = `${length}`
  element.style.strokeDashoffset = `${length}`
  const animation = element.animate(
    [{ strokeDashoffset: length }, { strokeDashoffset: 0 }],
    { duration: 460, easing: 'cubic-bezier(0.25, 0.8, 0.25, 1)', fill: 'forwards' },
  )
  animation.finished.catch(() => {}).finally(() => {
    // The completed keyframe offset is 0; clearing the dash leaves the solid
    // stroke and avoids limiting future re-renders of the same element.
    element.style.strokeDasharray = ''
    element.style.strokeDashoffset = ''
  })
}

function animatePop(element, delay = 0) {
  if (reducedMotion.matches) return
  element.animate(
    [
      { opacity: 0, transform: 'translateY(5px) scale(0.94)' },
      { opacity: 1, transform: 'translateY(0) scale(1)' },
    ],
    { duration: 320, delay, easing: 'cubic-bezier(0.2, 1.25, 0.3, 1)', fill: 'both' },
  )
}

/**
 * Add a geometry element twice: a wider white halo first, then the blue ink.
 * The same geometry object keeps the two strokes pixel-identical.
 */
function addStrokePair(parent, tag, geometry, animate) {
  const halo = svgElement(tag, { ...geometry, class: 'ink-shape ink-halo' })
  const main = svgElement(tag, { ...geometry, class: 'ink-shape ink-main' })
  parent.appendChild(halo)
  parent.appendChild(main)
  if (animate) {
    animateStroke(halo)
    animateStroke(main)
  }
}

function measureAndPlaceLabel(text, variant, preferredLeft, preferredTop) {
  const element = document.createElement('div')
  element.className = variant === 'step' ? 'ink-label ink-label--step' : 'ink-label'
  element.textContent = text
  element.style.visibility = 'hidden'
  element.style.left = '0px'
  element.style.top = '0px'
  labels.appendChild(element)
  const bounds = element.getBoundingClientRect()
  const left = clamp(preferredLeft, 8, Math.max(8, window.innerWidth - bounds.width - 8))
  const top = clamp(preferredTop, 8, Math.max(8, window.innerHeight - bounds.height - 8))
  element.style.left = `${left}px`
  element.style.top = `${top}px`
  element.style.visibility = ''
  return { element, left, top, width: bounds.width, height: bounds.height }
}

function addLabel(text, sx, sy, left, top, animate, variant = 'plain') {
  const placed = measureAndPlaceLabel(text, variant, left, top)
  if (animate) animatePop(placed.element)
  return placed
}

function addBadge(number, pixelX, pixelY, animate) {
  const element = document.createElement('div')
  element.className = 'ink-step-badge'
  element.textContent = String(number)
  element.style.left = `${clamp(pixelX - 16, 8, window.innerWidth - 40)}px`
  element.style.top = `${clamp(pixelY - 16, 8, window.innerHeight - 40)}px`
  labels.appendChild(element)
  if (animate) animatePop(element)
}

function arrowHeadPath(x1, y1, x2, y2) {
  const dx = x2 - x1
  const dy = y2 - y1
  const length = Math.hypot(dx, dy)
  if (length < 1) return ''
  const ux = dx / length
  const uy = dy / length
  const size = Math.min(22, Math.max(12, length * 0.22))
  const baseX = x2 - ux * size
  const baseY = y2 - uy * size
  const wingX = -uy * size * 0.58
  const wingY = ux * size * 0.58
  return `M ${baseX + wingX} ${baseY + wingY} L ${x2} ${y2} L ${baseX - wingX} ${baseY - wingY}`
}

function drawAll(animateFrom = 0) {
  shapes.replaceChildren()
  labels.replaceChildren()

  const width = window.innerWidth || 1920
  const height = window.innerHeight || 1080
  const sx = width / (state.source.width > 0 ? state.source.width : width)
  const sy = height / (state.source.height > 0 ? state.source.height : height)

  let stepNumber = 0
  state.marks.forEach((mark, index) => {
    if (mark === null || typeof mark !== 'object') return
    const animate = index >= animateFrom
    const px = Number(mark.x) * sx
    const py = Number(mark.y) * sy

    switch (mark.kind) {
      case 'circle': {
        const radius = Number.isFinite(mark.radius) && mark.radius > 0 ? mark.radius : 56
        const rx = radius * sx
        const ry = radius * sy
        const geometry = { cx: px, cy: py, rx, ry }
        shapes.appendChild(svgElement('ellipse', { ...geometry, class: 'ink-tint' }))
        addStrokePair(shapes, 'ellipse', geometry, animate)
        break
      }
      case 'box': {
        const boxWidth = Math.max(4, Number(mark.width) * sx)
        const boxHeight = Math.max(4, Number(mark.height) * sy)
        const geometry = { x: px, y: py, width: boxWidth, height: boxHeight, rx: 16, ry: 16 }
        shapes.appendChild(svgElement('rect', { ...geometry, class: 'ink-tint' }))
        addStrokePair(shapes, 'rect', geometry, animate)
        break
      }
      case 'underline': {
        const lineWidth = Math.max(4, Number(mark.width) * sx)
        addStrokePair(shapes, 'line', { x1: px, y1: py, x2: px + lineWidth, y2: py }, animate)
        break
      }
      case 'arrow': {
        const tipX = Number(mark.toX) * sx
        const tipY = Number(mark.toY) * sy
        addStrokePair(shapes, 'line', { x1: px, y1: py, x2: tipX, y2: tipY }, animate)
        const head = arrowHeadPath(px, py, tipX, tipY)
        if (head !== '') addStrokePair(shapes, 'path', { d: head }, animate)
        break
      }
      case 'label': {
        const text = typeof mark.text === 'string' ? mark.text.trim() : ''
        if (text !== '') addLabel(text, sx, sy, px, py, animate)
        break
      }
      case 'step': {
        stepNumber += 1
        const hasTarget = Number.isFinite(mark.width) && mark.width > 0 && Number.isFinite(mark.height) && mark.height > 0
        const targetWidth = hasTarget ? mark.width * sx : 32
        const targetHeight = hasTarget ? mark.height * sy : 32
        const targetLeft = px - targetWidth / 2
        const targetRight = px + targetWidth / 2
        const targetTop = py - targetHeight / 2
        const targetBottom = py + targetHeight / 2
        // With a target extent, pin the badge just outside the top-left corner
        // so the control's own label stays readable; without one, centre it.
        addBadge(stepNumber, hasTarget ? targetLeft - 8 : px, hasTarget ? targetTop - 8 : py, animate)
        const text = typeof mark.text === 'string' ? mark.text.trim() : ''
        if (text !== '') {
          // Measure on a hidden pill first, then try the four placements around
          // the target box. The label sits outside it so a "how do I do this"
          // callout never hides the control it is pointing at.
          const probe = document.createElement('div')
          probe.className = 'ink-label ink-label--step'
          probe.textContent = text
          probe.style.visibility = 'hidden'
          probe.style.left = '0px'
          probe.style.top = '0px'
          labels.appendChild(probe)
          const bounds = probe.getBoundingClientRect()
          const gap = 10
          const margin = 8
          const candidates = [
            { left: px - bounds.width / 2, top: targetTop - gap - bounds.height },
            { left: px - bounds.width / 2, top: targetBottom + gap },
            { left: targetRight + gap, top: py - bounds.height / 2 },
            { left: targetLeft - gap - bounds.width, top: py - bounds.height / 2 },
          ]
          const fits = (candidate) => candidate.left >= margin
            && candidate.top >= margin
            && candidate.left + bounds.width <= window.innerWidth - margin
            && candidate.top + bounds.height <= window.innerHeight - margin
          const chosen = candidates.find(fits) ?? candidates[0]
          probe.style.left = `${clamp(chosen.left, margin, Math.max(margin, window.innerWidth - bounds.width - margin))}px`
          probe.style.top = `${clamp(chosen.top, margin, Math.max(margin, window.innerHeight - bounds.height - margin))}px`
          probe.style.visibility = ''
          if (animate) animatePop(probe)
        }
        break
      }
      default:
        break
    }
  })
}

function handleUpdate(event) {
  if (event === null || typeof event !== 'object') return
  if (event.type === 'clear' || event.mode === 'clear') {
    state.marks = []
    drawAll(0)
    return
  }
  if (!Array.isArray(event.annotations)) return
  const sourceWidth = Number(event.sourceWidth)
  const sourceHeight = Number(event.sourceHeight)
  if (Number.isFinite(sourceWidth) && sourceWidth > 0 && Number.isFinite(sourceHeight) && sourceHeight > 0) {
    state.source = { width: sourceWidth, height: sourceHeight }
  }
  const method = event.mode === 'add' ? 'add' : 'replace'
  const previous = state.marks.length
  if (method === 'add') state.marks = [...state.marks, ...event.annotations]
  else state.marks = [...event.annotations]
  drawAll(method === 'add' ? previous : 0)
}

let resizeTimer
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => {
    // Keep the source frame so annotations scale with the screen instead of
    // being reinterpreted in the new window size.
    drawAll(state.marks.length)
  }, 80)
})

api.onInk(handleUpdate)
