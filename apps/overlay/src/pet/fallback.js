/**
 * A tiny last-resort mascot shown only when the real animated whale module is
 * unavailable. It keeps the overlay alive and the input usable instead of
 * leaving a blank corner. The polished whale lives in ../mascot/whale.js.
 */
export function installFallbackMascot(host) {
  host.style.display = 'block'
  host.style.width = '100%'
  host.style.height = '100%'
  host.innerHTML = `
    <svg class="fallback-whale" viewBox="0 0 240 240" role="img" aria-label="DeepSeek whale">
      <defs>
        <linearGradient id="fallback-body" x1="50" y1="30" x2="190" y2="220" gradientUnits="userSpaceOnUse">
          <stop stop-color="#7f97ff"/>
          <stop offset="0.55" stop-color="#4d6bfe"/>
          <stop offset="1" stop-color="#2f45c8"/>
        </linearGradient>
        <radialGradient id="fallback-belly" cx="0.35" cy="0.25" r="0.9">
          <stop stop-color="#ffffff"/>
          <stop offset="1" stop-color="#dbe4ff"/>
        </radialGradient>
      </defs>
      <ellipse cx="120" cy="212" rx="62" ry="11" fill="#1a275e" opacity="0.16"/>
      <path d="M48 158c-2-36 17-68 50-79 30-10 57 1 72 24 10-4 19-12 25-24 3-7 12-5 13 3 3 18-5 36-20 48 5 12 4 24 0 34-12 34-49 58-92 57-31-1-47-27-48-63Z" fill="url(#fallback-body)"/>
      <path d="M64 159c8-35 34-56 65-54 18 1 28 15 26 32-3 27-31 48-63 49-16 0-25-11-28-27Z" fill="url(#fallback-belly)"/>
      <path d="M160 103c11-2 20-9 26-19 5 15 1 31-10 41" fill="none" stroke="#f7faff" stroke-width="9" stroke-linecap="round" opacity="0.95"/>
      <circle cx="132" cy="116" r="11" fill="#f7faff"/>
      <circle cx="134" cy="117" r="6.2" fill="#142150"/>
      <circle cx="136.4" cy="114.4" r="2.1" fill="#ffffff"/>
      <path d="M112 138c6 4 13 5 20 2" fill="none" stroke="#253a87" stroke-width="4" stroke-linecap="round"/>
      <ellipse cx="153" cy="137" rx="9" ry="5" fill="#ffb4b9" opacity="0.65"/>
      <circle cx="64" cy="72" r="5" fill="#bfe1ff" opacity="0.65"/>
      <circle cx="82" cy="54" r="3" fill="#bfe1ff" opacity="0.5"/>
      <circle cx="48" cy="94" r="2.2" fill="#bfe1ff" opacity="0.42"/>
    </svg>
  `
  let state = 'idle'
  let loaded = false
  if (document.getElementById('fallback-mascot-style') === null) {
    const style = document.createElement('style')
    style.id = 'fallback-mascot-style'
    style.textContent = `
      .fallback-whale { width: 100%; height: 100%; overflow: visible; transform-origin: 50% 72%; }
      dd-whale[data-fallback-state="idle"] .fallback-whale { animation: fallback-float 4.2s ease-in-out infinite; }
      dd-whale[data-fallback-state="hover"] .fallback-whale,
      dd-whale[data-fallback-state="listening"] .fallback-whale { animation: fallback-float 3s ease-in-out infinite; transform: translateY(-3px) scale(1.02); }
      dd-whale[data-fallback-state="thinking"] .fallback-whale { animation: fallback-think 2s ease-in-out infinite; }
      dd-whale[data-fallback-state="replying"] .fallback-whale { animation: fallback-chat 0.7s ease-in-out infinite; }
      dd-whale[data-fallback-state="happy"] .fallback-whale { animation: fallback-happy 0.7s ease-in-out infinite; }
      dd-whale[data-fallback-state="sleepy"] .fallback-whale { opacity: 0.8; transform: translateY(7px) scale(0.97); }
      dd-whale[data-fallback-state="error"] .fallback-whale { opacity: 0.86; transform: rotate(-3deg) translateY(3px); }
      dd-whale[data-fallback-state="poked"] .fallback-whale { transform: scale(0.94, 0.9) translateY(4px); }
      @keyframes fallback-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
      @keyframes fallback-think { 0%, 100% { transform: rotate(-2deg); } 50% { transform: rotate(2deg) translateY(-4px); } }
      @keyframes fallback-chat { 0%, 100% { transform: translateY(0) scale(1); } 50% { transform: translateY(-3px) scale(1.015); } }
      @keyframes fallback-happy { 0%, 100% { transform: translateY(0) rotate(-1.5deg); } 50% { transform: translateY(-9px) rotate(2deg); } }
      @media (prefers-reduced-motion: reduce) { .fallback-whale { animation: none !important; } }
    `
    document.head.appendChild(style)
  }
  host.lang = 'en'
  host.dataset.fallbackState = 'idle'
  host.setState = (next) => {
    if (typeof next !== 'string' || next === state) return
    state = next
    host.dataset.fallbackState = next
  }
  host.setGaze = () => {}
  host.pulse = () => {}
  host.poke = () => {
    host.dataset.fallbackState = 'poked'
    setTimeout(() => { host.dataset.fallbackState = state }, 280)
  }
  loaded = true
  return loaded
}
