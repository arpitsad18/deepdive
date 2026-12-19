/* AUTO-GENERATED from whale.js by build-classic.mjs — do not edit directly. */
/* Classic-script mirror for opening preview.html from a file:// URL; the ES module is whale.js. */
/**
 * DeepDive <dd-whale> — a self-contained, dependency-free animated DeepSeek whale mascot.
 *
 * Usage:
 *   import './mascot/whale.js';            // registers <dd-whale>
 *   const whale = document.querySelector('dd-whale');
 *   whale.setState('thinking');
 *   whale.setGaze(0.4, -0.6);
 *   whale.pulse(1);
 *
 * Public API on the element:
 *   setState(name)       idle | sleepy | hover | listening | thinking | replying | happy | error | poked
 *   getState()           currently displayed state (may be "poked" during a transient poke)
 *   setGaze(dx, dy)      -1..1 pupil / face target; clamped; defaults to (0, 0)
 *   pulse(strength = 1)  token-driven reply spring impulse (strength 0..3)
 *   poke(dx?, dy?)       squish + ripple + startled face; returns to the previous state
 *   getBaseState()       state to return to after a transient poke
 *
 * Event: the host receives "dd-whale-state" (bubbles, composed) with
 *   detail = { state, baseState, transient } whenever the displayed state changes.
 *
 * Attributes (optional):
 *   state="thinking"     initial / declarative state (setState() is the primary control)
 *   motion="reduced"     force the reduced-motion pose (also follows prefers-reduced-motion)
 *   no-poke              disable the automatic click-to-poke handler
 *   aria-label="..."     override the automatic per-state accessible label
 *
 * A click on the host triggers poke() automatically unless `no-poke` is present.
 * What this file calls the "classic" mirror (whale.classic.js) is generated from this ES module
 * by build-classic.mjs so preview.html can also run from a file:// URL without a server.
 */

const STATE_NAMES = ['idle', 'sleepy', 'hover', 'listening', 'thinking', 'replying', 'happy', 'error', 'poked'];

const WHALE_STATES = Object.freeze([...STATE_NAMES]);

const STATE_LABELS = {
  idle: 'idle',
  sleepy: 'dozing',
  hover: 'perking up',
  listening: 'listening',
  thinking: 'thinking',
  replying: 'replying',
  happy: 'happy',
  error: 'a little worried',
  poked: 'startled',
};

/**
 * Numeric pose + motion targets per state.
 * Angles are degrees, distances are viewBox units (240 × 240), speeds are radians / second.
 * `still` values are what the reduced-motion / review-sheet pose uses.
 */
const STATE_CONFIG = {
  idle: {
    bobAmp: 3.2, bobSpeed: 1.5, breathe: 0.008,
    tilt: 0, lift: 0,
    tail: 0, tailAmp: 2.1, tailSpeed: 1.35,
    fin: 0, finAmp: 1.7, finSpeed: 1.2,
    eyeScale: 1, pupilScale: 1,
    gaze: [0, 0], gazeWeight: 1, drift: 0.045,
    blink: [2.7, 5.3],
    still: { lift: -0.8, tilt: 0.5, tail: 1.5, fin: 0.9 },
  },
  sleepy: {
    bobAmp: 1.35, bobSpeed: 0.72, breathe: 0.014,
    tilt: -4.2, lift: 3.6,
    tail: 8.5, tailAmp: 0.9, tailSpeed: 0.6,
    fin: 8, finAmp: 0.5, finSpeed: 0.5,
    eyeScale: 1, pupilScale: 1,
    gaze: [0, 0.15], gazeWeight: 0.2,
    closed: 'sleep',
    still: {},
  },
  hover: {
    bobAmp: 2.1, bobSpeed: 2.3, breathe: 0.006,
    tilt: 2.3, lift: -4.2,
    tail: -3.2, tailAmp: 3.8, tailSpeed: 3.0,
    fin: -9, finAmp: 3.2, finSpeed: 2.6,
    eyeScale: 1.065, pupilScale: 1.03,
    gaze: [0, -0.12], gazeWeight: 1.15,
    blink: [2.8, 5.0],
    still: { lift: -4.8, tail: -6.2, fin: -10 },
  },
  listening: {
    bobAmp: 1.9, bobSpeed: 1.7, breathe: 0.007,
    tilt: -1.8, lift: -2.6,
    tail: -3.2, tailAmp: 2.0, tailSpeed: 1.5,
    fin: -7, finAmp: 1.5, finSpeed: 1.2,
    eyeScale: 1.045, pupilScale: 0.98,
    gaze: [0.05, -0.6], gazeWeight: 0.75,
    blink: [3.4, 6.0],
    still: { tail: -4.6, fin: -8 },
  },
  thinking: {
    bobAmp: 2.3, bobSpeed: 1.35, breathe: 0.007,
    tilt: 2.8, lift: -1.2,
    tail: -5.0, tailAmp: 2.4, tailSpeed: 1.15,
    fin: 2.5, finAmp: 1.4, finSpeed: 1.1,
    eyeScale: 1.0, pupilScale: 0.96,
    gaze: [0.55, -0.82], gazeWeight: 0.35,
    blink: [4.2, 6.8],
    still: { tail: -6.5, fin: 3, tilt: 3.0 },
  },
  replying: {
    bobAmp: 2.8, bobSpeed: 2.0, breathe: 0.008,
    tilt: 0.6, lift: -2.4,
    tail: -4.6, tailAmp: 4.2, tailSpeed: 2.2,
    fin: -4.5, finAmp: 3.0, finSpeed: 2.2,
    eyeScale: 1.025, pupilScale: 1.0,
    gaze: [0, -0.06], gazeWeight: 1,
    blink: [3.0, 5.8],
    still: { lift: -3.0, tail: -5.4, fin: -5.5 },
  },
  happy: {
    bobAmp: 4.4, bobSpeed: 2.35, breathe: 0.010,
    tilt: -2.6, lift: -5.0,
    tail: -1.2, tailAmp: 7.4, tailSpeed: 4.2,
    fin: -6.5, finAmp: 5.0, finSpeed: 3.8,
    eyeScale: 1.02, pupilScale: 1.0,
    gaze: [0, -0.05], gazeWeight: 0.5,
    closed: 'happy',
    still: { lift: -7.2, tail: -9.0, fin: -8.0, tilt: -3.4 },
  },
  error: {
    bobAmp: 0.8, bobSpeed: 0.6, breathe: 0.009,
    tilt: -4.6, lift: 4.0,
    tail: 9.0, tailAmp: 0.9, tailSpeed: 0.5,
    fin: 9.0, finAmp: 0.5, finSpeed: 0.5,
    eyeScale: 0.95, pupilScale: 0.95,
    gaze: [-0.2, -0.4], gazeWeight: 0.45,
    blink: [4.6, 7.5],
    still: {},
  },
  poked: {
    bobAmp: 0, bobSpeed: 1.0, breathe: 0,
    tilt: -2.4, lift: -1.2,
    tail: -5.0, tailAmp: 1.2, tailSpeed: 2.0,
    fin: -6.5, finAmp: 2.0, finSpeed: 2.2,
    eyeScale: 1.105, pupilScale: 0.8,
    gaze: [0, 0], gazeWeight: 0.35,
    still: {},
  },
};

const POSE_KEYS = [
  'tilt', 'lift', 'tail', 'fin', 'bobAmp', 'bobSpeed', 'tailAmp', 'tailSpeed',
  'finAmp', 'finSpeed', 'eyeScale', 'pupilScale', 'breathe',
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback = 0) => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
};
const fmt = (value) => {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
};
const easeOutCubic = (p) => 1 - Math.pow(1 - p, 3);

const reducedMotionQuery = (typeof window !== 'undefined' && typeof window.matchMedia === 'function')
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : null;

const hasDOM = typeof window !== 'undefined' && typeof document !== 'undefined';
const BaseElement = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};

/* ---------------------------------------------------------------------------------------------
 * Shared animation plumbing: one rAF ticker for all <dd-whale> instances, plus shared visibility
 * and off-screen observers. Nothing ticks while document.hidden or while an instance is off-screen.
 * ------------------------------------------------------------------------------------------- */

const ticker = { raf: 0, last: 0, set: new Set() };
const instances = new Set();
const motionSubscribers = new Set();

function tick(now) {
  ticker.raf = 0;
  if (typeof document !== 'undefined' && document.hidden) return;
  const dt = clamp((now - ticker.last) / 1000, 0.001, 0.05);
  ticker.last = now;
  for (const whale of Array.from(ticker.set)) whale._tick(now, dt);
  if (ticker.set.size && !(typeof document !== 'undefined' && document.hidden)) {
    ticker.raf = requestAnimationFrame(tick);
  }
}

function ensureTicker() {
  if (ticker.raf || !ticker.set.size) return;
  if (typeof document !== 'undefined' && document.hidden) return;
  ticker.last = performance.now();
  ticker.raf = requestAnimationFrame(tick);
}

let sharedObserver = null;
function getObserver() {
  if (typeof IntersectionObserver === 'undefined') return null;
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const whale = entry.target;
        if (whale && typeof whale._onIntersect === 'function') whale._onIntersect(entry.isIntersecting);
      }
    }, { rootMargin: '80px 0px', threshold: 0.001 });
  }
  return sharedObserver;
}

if (hasDOM) {
  document.addEventListener('visibilitychange', () => {
    for (const whale of instances) whale._syncPlayback();
  });
  if (reducedMotionQuery) {
    const notify = () => {
      for (const whale of motionSubscribers) whale._refreshMotionMode();
    };
    if (typeof reducedMotionQuery.addEventListener === 'function') reducedMotionQuery.addEventListener('change', notify);
    else if (typeof reducedMotionQuery.addListener === 'function') reducedMotionQuery.addListener(notify);
  }
}

/* ---------------------------------------------------------------------------------------------
 * Shadow DOM template. Everything is inline SVG + CSS: no external images, fonts, or filters.
 * ------------------------------------------------------------------------------------------- */

const BODY_PATH = 'M 83 53 C 97 51 110 52 121 55 C 128 57 134 54 139 49 C 142 46 146 46 147 50 C 148 55 144 63 143 70 C 142 78 147 84 156 86 C 164 88 171 88 177 92 C 184 96 190 104 194 113 C 200 126 202 141 198 155 C 193 172 177 184 155 188 C 136 192 112 191 91 187 C 67 182 45 169 34 149 C 24 131 25 108 35 88 C 44 70 61 56 83 53 Z';
const TAIL_PATH = 'M 173 120 C 178 111 180 102 180 93 C 179 83 172 70 161 48 C 157 40 160 35 167 39 C 178 46 186 57 191 68 C 192.5 71 194.5 71 196 68 C 201 59 208 51 215 47 C 220.5 44 224 48 222 55 C 219 67 210 79 198 88 C 193 91 193 97 196 104 C 198 110 199 115 199 120 Z';
const BELLY_PATH = 'M 34 134 C 39 149 51 160 68 169 C 86 178 107 184 129 183 C 145 182 158 175 163 163 C 166 157 163 151 156 149 C 149 147 142 148 134 150 C 118 154 104 151 90 146 C 74 140 57 134 42 131 C 38 130 35 131 34 134 Z';
const FIN_PATH = 'M 149 157 C 157 157 166 162.5 174 171 C 180 177 180 182.5 173.5 184.5 C 164 187 152 181 144 172.5 C 139 167 141 159 149 157 Z';

const TEMPLATE = /* html */ `
<style>
  :host {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    aspect-ratio: 1 / 1;
    min-inline-size: 0;
    min-block-size: 0;
    line-height: 0;
    contain: layout style;
    -webkit-tap-highlight-color: transparent;
    -webkit-user-select: none;
    user-select: none;
  }
  :host([hidden]) { display: none !important; }

  * { box-sizing: border-box; }

  .stage {
    /* DeepSeek blue family */
    --blue-hi: #98AEFF;
    --blue-lite: #6F8CFF;
    --blue-mid: #4D6BFE;
    --blue-deep: #364EDB;
    --blue-shadow: #283BAE;
    /* Ink + clouds */
    --ink: #18214D;
    --cloud: #F8FAFF;
    --brow-fill: #FFFFFF;
    --eye-0: #E7ECFA;
    --eye-1: #FFFFFF;
    --eye-2: #F4F7FF;
    --belly-0: #FFFFFF;
    --belly-1: #F6F8FF;
    --belly-2: #D4DEFF;
    --belly-shade: #93A7F5;
    --pleat: #B7C5F4;
    --iris-0: #2B3F9E;
    --iris-1: #1A2760;
    --iris-2: #121B45;
    --pupil-0: #202B5C;
    --pupil-1: #131C43;
    --pupil-2: #0C1231;
    /* One warm accent */
    --blush-strong: #FF9C8B;
    --blush-soft: #FF9C8B;
    --blush-alpha: 0.82;
    --tongue: #FF9E96;
    --cream: #FFF3DF;
    --z-0: #B9C8FF;
    --z-1: #6C86FF;
    --rim-opacity: 0.6;
    --sheen-opacity: 1;
    --pulse-glow: 0;

    position: relative;
    display: block;
    inline-size: 100%;
    block-size: 100%;
    aspect-ratio: 1 / 1;
    isolation: isolate;
    pointer-events: auto;
  }

  /* Error: muted, dusky palette without a filter. All gradient stops transition via stop-color. */
  .stage[data-state="error"] {
    --blue-hi: #A7B1CD;
    --blue-lite: #8B98BE;
    --blue-mid: #6C7CA8;
    --blue-deep: #586894;
    --blue-shadow: #414F79;
    --ink: #232A49;
    --brow-fill: #E4E8F4;
    --eye-0: #DDE2EE;
    --eye-1: #F3F5FA;
    --eye-2: #E8ECF5;
    --belly-0: #F8F9FD;
    --belly-1: #EEF1F9;
    --belly-2: #CDD5E8;
    --belly-shade: #98A3C2;
    --pleat: #AAB3CB;
    --iris-0: #3A466F;
    --iris-1: #252E51;
    --iris-2: #1A2140;
    --pupil-0: #252C4A;
    --pupil-1: #191F3A;
    --pupil-2: #11162C;
    --blush-strong: #D8A9A6;
    --blush-soft: #D8A9A6;
    --tongue: #C99090;
    --z-0: #CBD6FF;
    --z-1: #7E97FF;
    --rim-opacity: 0.32;
    --sheen-opacity: 0.4;
    --blush-alpha: 0.3;
  }
  .stage[data-state="sleepy"] { --blush-alpha: 0.5; }
  .stage[data-state="hover"] { --blush-alpha: 0.9; }
  .stage[data-state="listening"] { --blush-alpha: 0.82; }
  .stage[data-state="thinking"] { --blush-alpha: 0.62; }
  .stage[data-state="replying"] { --blush-alpha: 0.9; }
  .stage[data-state="happy"] { --blush-alpha: 0.96; }
  .stage[data-state="poked"] { --blush-alpha: 0.95; }

  .whale-svg {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    overflow: visible;
  }

  .stop { transition: stop-color 0.35s ease; }
  .st-blue-hi { stop-color: var(--blue-hi); }
  .st-blue-lite { stop-color: var(--blue-lite); }
  .st-blue-mid { stop-color: var(--blue-mid); }
  .st-blue-deep { stop-color: var(--blue-deep); }
  .st-blue-shadow { stop-color: var(--blue-shadow); }
  .st-eye-0 { stop-color: var(--eye-0); }
  .st-eye-1 { stop-color: var(--eye-1); }
  .st-eye-2 { stop-color: var(--eye-2); }
  .st-belly-0 { stop-color: var(--belly-0); }
  .st-belly-1 { stop-color: var(--belly-1); }
  .st-belly-2 { stop-color: var(--belly-2); }
  .st-belly-shade { stop-color: var(--belly-shade); }
  .st-iris-0 { stop-color: var(--iris-0); }
  .st-iris-1 { stop-color: var(--iris-1); }
  .st-iris-2 { stop-color: var(--iris-2); }
  .st-pupil-0 { stop-color: var(--pupil-0); }
  .st-pupil-1 { stop-color: var(--pupil-1); }
  .st-pupil-2 { stop-color: var(--pupil-2); }
  .st-blush { stop-color: var(--blush-strong); }
  .st-z-0 { stop-color: var(--z-0); }
  .st-z-1 { stop-color: var(--z-1); }

  .rim-light { opacity: var(--rim-opacity); transition: opacity 0.35s ease; }
  .sheen { opacity: var(--sheen-opacity); transition: opacity 0.35s ease; }
  .pleat { fill: none; stroke: var(--pleat); stroke-width: 1.9; stroke-linecap: round; transition: stroke 0.35s ease; }
  .tongue { fill: var(--tongue); transition: fill 0.35s ease; }
  .brow-shape { fill: var(--brow-fill); transition: fill 0.35s ease; }
  .brow-shadow { transition: opacity 0.25s ease; }

  /* --- face: blush ---------------------------------------------------------------- */
  .blush {
    opacity: clamp(0, calc(var(--blush-alpha) + var(--pulse-glow, 0)), 1);
    transition: opacity 0.3s ease;
  }
  .stage.pulse-flash { --pulse-glow: 0.3; }

  /* --- face: brow ----------------------------------------------------------------- */
  .brow {
    transform-box: fill-box;
    transform-origin: 60% 65%;
    transition: transform 0.3s cubic-bezier(0.22, 1.25, 0.36, 1), opacity 0.25s ease;
  }
  .stage[data-state="idle"] .brow { transform: translate(0px, 0px) rotate(-1deg); }
  .stage[data-state="sleepy"] .brow { transform: translate(0px, 3.2px) rotate(8deg) scale(0.95); opacity: 0.82; }
  .stage[data-state="hover"] .brow { transform: translate(0px, -3.2px) rotate(-6deg) scale(1.05); }
  .stage[data-state="listening"] .brow { transform: translate(1px, -3.8px) rotate(-10deg) scale(1.04); }
  .stage[data-state="thinking"] .brow { transform: translate(2.4px, -4.6px) rotate(-16deg) scale(1.03); }
  .stage[data-state="replying"] .brow { transform: translate(0px, -2.2px) rotate(-5deg); }
  .stage[data-state="happy"] .brow { transform: translate(0px, -2.8px) rotate(-8deg) scale(1.04); }
  .stage[data-state="error"] .brow { transform: translate(-0.5px, 2.2px) rotate(16deg) scale(0.96); opacity: 0.8; }
  .stage[data-state="poked"] .brow { transform: translate(0px, -4.8px) rotate(-12deg) scale(1.08); }
  .stage[data-state="error"] .brow-shadow { opacity: 0.14; }
  .stage[data-state="sleepy"] .brow-shadow { opacity: 0.18; }

  /* --- face: eyes ----------------------------------------------------------------- */
  .eye-open-wrap, .eye-closed-wrap { transition: opacity 0.055s linear; }
  .eye-closed-wrap { opacity: 0; }
  .face[data-eyes="closed"] .eye-open-wrap { opacity: 0; }
  .face[data-eyes="closed"] .eye-closed-wrap { opacity: 1; }
  .closed-eye { opacity: 0; fill: none; stroke: var(--ink); stroke-width: 3.4; stroke-linecap: round; transition: opacity 0.05s linear; }
  .face[data-eyes="closed"][data-closed-kind="sleep"] .closed-sleep { opacity: 1; }
  .face[data-eyes="closed"][data-closed-kind="happy"] .closed-happy { opacity: 1; }
  .face[data-eyes="closed"][data-closed-kind="blink"] .closed-blink { opacity: 1; }

  /* --- face: mouth ---------------------------------------------------------------- */
  .mouth-part {
    opacity: 0;
    transform: scale(0.86);
    transform-box: fill-box;
    transform-origin: 50% 55%;
    transition: opacity 0.16s ease, transform 0.26s cubic-bezier(0.2, 1.35, 0.4, 1);
  }
  .mouth-stroke { fill: none; stroke: var(--ink); stroke-width: 3.4; stroke-linecap: round; transition: stroke 0.35s ease; }
  .stage[data-state="idle"] .mouth-smile { opacity: 1; transform: scale(1); }
  .stage[data-state="hover"] .mouth-smile { opacity: 1; transform: translateY(-1px) scale(1.05); }
  .stage[data-state="listening"] .mouth-o { opacity: 1; transform: scale(0.84); }
  .stage[data-state="thinking"] .mouth-think { opacity: 1; transform: scale(1); }
  .stage[data-state="replying"] .mouth-open { opacity: 1; transform: scale(1); }
  .stage[data-state="happy"] .mouth-open { opacity: 1; transform: scale(1.08); }
  .stage[data-state="sleepy"] .mouth-sleep { opacity: 1; transform: scale(1); }
  .stage[data-state="error"] .mouth-frown { opacity: 1; transform: scale(1); }
  .stage[data-state="poked"] .mouth-o { opacity: 1; transform: scale(1.12); }

  /* --- accent groups: visibility by state ---------------------------------------- */
  .acc { transition: opacity 0.26s ease; opacity: 0; }
  .acc-poke { opacity: 1; }
  .stage[data-state="idle"] .acc-ambient { opacity: 0.82; }
  .stage[data-state="hover"] .acc-ambient { opacity: 0.95; }
  .stage[data-state="listening"] .acc-ambient { opacity: 0.72; }
  .stage[data-state="replying"] .acc-ambient { opacity: 0.58; }
  .stage[data-state="thinking"] .acc-think { opacity: 1; }
  .stage[data-state="sleepy"] .acc-sleep { opacity: 1; }
  .stage[data-state="happy"] .acc-happy { opacity: 1; }
  .stage[data-state="error"] .acc-error { opacity: 1; }

  /* --- accent motion (only when motion is allowed) ------------------------------- */
  .bubble, .think, .z, .spark, .worry-drop {
    transform-box: fill-box;
    transform-origin: center;
  }
  .stage[data-motion="auto"] .bubble { animation: ddw-bubble 4.9s ease-in-out infinite; }
  .stage[data-motion="auto"] .b2 { animation-duration: 4.3s; animation-delay: 1.6s; }
  .stage[data-motion="auto"] .think-1 { animation: ddw-think 2.6s ease-in-out infinite; }
  .stage[data-motion="auto"] .think-2 { animation: ddw-think 3s ease-in-out 0.2s infinite; }
  .stage[data-motion="auto"] .think-3 { animation: ddw-think 3.4s ease-in-out 0.4s infinite; }
  .stage[data-motion="auto"] .z { animation: ddw-z 4.2s ease-in-out infinite; }
  .stage[data-motion="auto"] .z2 { animation-delay: 0.42s; }
  .stage[data-motion="auto"] .z3 { animation-delay: 0.84s; }
  .stage[data-motion="auto"] .spark { animation: ddw-spark 2.2s ease-in-out infinite; }
  .stage[data-motion="auto"] .s2 { animation-duration: 2.6s; animation-delay: 0.55s; }
  .stage[data-motion="auto"] .s3 { animation-duration: 1.9s; animation-delay: 1s; }
  .stage[data-motion="auto"] .worry-drop { animation: ddw-worry 2.8s ease-in-out infinite; }
  .stage.is-paused .acc, .stage.is-paused .acc * { animation-play-state: paused !important; }

  @keyframes ddw-bubble {
    0% { transform: translate(0, 5px) scale(0.72); opacity: 0; }
    22% { opacity: 0.95; }
    70% { opacity: 0.8; }
    100% { transform: translate(0, -15px) scale(1.05); opacity: 0; }
  }
  @keyframes ddw-think {
    0%, 100% { transform: translateY(0) scale(1); }
    50% { transform: translateY(-2px) scale(1.03); }
  }
  @keyframes ddw-z {
    0% { transform: translateY(4px) scale(0.9); opacity: 0; }
    18% { opacity: 1; }
    64% { opacity: 1; }
    100% { transform: translateY(-7px) scale(1.04); opacity: 0; }
  }
  @keyframes ddw-spark {
    0%, 100% { transform: scale(0.72) rotate(-10deg); opacity: 0.55; }
    50% { transform: scale(1.06) rotate(7deg); opacity: 1; }
  }
  @keyframes ddw-worry {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(2.2px); }
  }
</style>

<div class="stage" data-state="idle" data-motion="auto">
<svg class="whale-svg" viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="DeepDive whale mascot" focusable="false">
  <defs>
    <linearGradient id="bodyGrad" gradientUnits="userSpaceOnUse" x1="46" y1="54" x2="184" y2="188">
      <stop offset="0" class="stop st-blue-hi"/>
      <stop offset="0.26" class="stop st-blue-lite"/>
      <stop offset="0.58" class="stop st-blue-mid"/>
      <stop offset="0.86" class="stop st-blue-deep"/>
      <stop offset="1" class="stop st-blue-shadow"/>
    </linearGradient>
    <linearGradient id="tailGrad" gradientUnits="userSpaceOnUse" x1="168" y1="42" x2="200" y2="116">
      <stop offset="0" class="stop st-blue-hi"/>
      <stop offset="0.42" class="stop st-blue-lite"/>
      <stop offset="0.78" class="stop st-blue-mid"/>
      <stop offset="1" class="stop st-blue-deep"/>
    </linearGradient>
    <linearGradient id="finGrad" gradientUnits="userSpaceOnUse" x1="146" y1="156" x2="176" y2="184">
      <stop offset="0" class="stop st-blue-lite"/>
      <stop offset="0.6" class="stop st-blue-mid"/>
      <stop offset="1" class="stop st-blue-deep"/>
    </linearGradient>
    <linearGradient id="bellyGrad" gradientUnits="userSpaceOnUse" x1="58" y1="130" x2="150" y2="188">
      <stop offset="0" class="stop st-belly-0"/>
      <stop offset="0.52" class="stop st-belly-1"/>
      <stop offset="1" class="stop st-belly-2"/>
    </linearGradient>
    <linearGradient id="bellyShade" gradientUnits="userSpaceOnUse" x1="90" y1="142" x2="120" y2="190">
      <stop offset="0" stop-color="#BECBFF" stop-opacity="0"/>
      <stop offset="0.68" class="stop st-belly-shade" stop-opacity="0"/>
      <stop offset="1" class="stop st-belly-shade" stop-opacity="0.55"/>
    </linearGradient>
    <radialGradient id="bodyForm" gradientUnits="userSpaceOnUse" cx="68" cy="68" r="158">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.18"/>
      <stop offset="0.48" stop-color="#FFFFFF" stop-opacity="0"/>
      <stop offset="0.78" stop-color="#1B2B86" stop-opacity="0.08"/>
      <stop offset="1" stop-color="#1A2880" stop-opacity="0.46"/>
    </radialGradient>
    <radialGradient id="sheen" gradientUnits="userSpaceOnUse" cx="52" cy="70" r="46">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.28"/>
      <stop offset="0.55" stop-color="#FFFFFF" stop-opacity="0.06"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="bodyRim" gradientUnits="userSpaceOnUse" x1="40" y1="92" x2="132" y2="58">
      <stop offset="0" stop-color="#EEF3FF" stop-opacity="0"/>
      <stop offset="0.2" stop-color="#EEF3FF" stop-opacity="0.62"/>
      <stop offset="1" stop-color="#EEF3FF" stop-opacity="0.38"/>
    </linearGradient>
    <radialGradient id="shadowGrad">
      <stop offset="0" stop-color="#14204F" stop-opacity="0.34"/>
      <stop offset="0.55" stop-color="#14204F" stop-opacity="0.17"/>
      <stop offset="1" stop-color="#14204F" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="eyeGrad" gradientUnits="userSpaceOnUse" x1="84" y1="88" x2="92" y2="118">
      <stop offset="0" class="stop st-eye-0"/>
      <stop offset="0.42" class="stop st-eye-1"/>
      <stop offset="1" class="stop st-eye-2"/>
    </linearGradient>
    <radialGradient id="irisGrad" cx="0.42" cy="0.36" r="0.75">
      <stop offset="0" class="stop st-iris-0"/>
      <stop offset="0.6" class="stop st-iris-1"/>
      <stop offset="1" class="stop st-iris-2"/>
    </radialGradient>
    <radialGradient id="pupilGrad" cx="0.42" cy="0.36" r="0.8">
      <stop offset="0" class="stop st-pupil-0"/>
      <stop offset="0.62" class="stop st-pupil-1"/>
      <stop offset="1" class="stop st-pupil-2"/>
    </radialGradient>
    <radialGradient id="blushGrad">
      <stop offset="0" class="stop st-blush" stop-opacity="0.82"/>
      <stop offset="0.55" class="stop st-blush" stop-opacity="0.42"/>
      <stop offset="1" class="stop st-blush" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="zGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" class="stop st-z-0"/>
      <stop offset="1" class="stop st-z-1"/>
    </linearGradient>
    <clipPath id="bodyClip"><path d="${BODY_PATH}"/></clipPath>
    <clipPath id="tailClip"><path d="${TAIL_PATH}"/></clipPath>
    <clipPath id="bellyClip"><path d="${BELLY_PATH}"/></clipPath>
    <clipPath id="finClip"><path d="${FIN_PATH}"/></clipPath>
    <clipPath id="eyeClip"><ellipse cx="87" cy="103" rx="12.4" ry="14.8" transform="rotate(-6 87 103)"/></clipPath>
  </defs>

  <!-- grounded contact shadow -->
  <g class="shadow-group" id="shadowEl" opacity="0.9">
    <ellipse cx="127" cy="209" rx="65" ry="9.5" fill="url(#shadowGrad)"/>
    <ellipse cx="125" cy="209" rx="36" ry="4.2" fill="#14204F" opacity="0.12"/>
  </g>

  <!-- poke ripple rings, behind the body -->
  <g class="acc-ripple" aria-hidden="true">
    <ellipse class="ripple r1" cx="126" cy="209" rx="60" ry="9" fill="none" stroke="#A6B8FF" stroke-width="2.2" opacity="0"/>
    <ellipse class="ripple r2" cx="126" cy="209" rx="60" ry="9" fill="none" stroke="#C7D3FF" stroke-width="1.6" opacity="0"/>
  </g>

  <g class="whale-rig" id="rigEl">
    <!-- tail, behind the body so its root tucks into the rump -->
    <g class="tail" id="tailEl">
      <path d="${TAIL_PATH}" fill="url(#tailGrad)" stroke="var(--ink)" stroke-width="2.9" stroke-linejoin="round"/>
      <g clip-path="url(#tailClip)">
        <path d="M 164 43.5 C 173 48.5 181 57.5 186.5 67.5" fill="none" stroke="#EDF2FF" stroke-width="3.2" stroke-linecap="round" opacity="0.55"/>
        <path d="M 220.5 51 C 217.5 60 211 70 201.5 78.5" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" opacity="0.28"/>
        <path d="M 193.5 69 C 194 78 193.5 87 194.5 96" fill="none" stroke="#16214F" stroke-width="1.8" stroke-linecap="round" opacity="0.35"/>
        <path d="M 196 99 C 197 106 198 113 199 120 L 173 120 C 178 111 180 102 180 94 C 186 99 191 101 196 99 Z" fill="#16204F" opacity="0.22"/>
      </g>
    </g>

    <!-- body base -->
    <path d="${BODY_PATH}" fill="url(#bodyGrad)"/>
    <g clip-path="url(#bodyClip)">
      <rect x="18" y="42" width="192" height="156" fill="url(#bodyForm)"/>
      <ellipse class="sheen" cx="52" cy="70" rx="42" ry="25" fill="url(#sheen)" transform="rotate(-30 52 70)"/>
      <path class="rim-light" d="M 41 91 C 47 73 63 60.5 83 58.2 C 100 56.2 115 57.8 128 61.2" fill="none" stroke="url(#bodyRim)" stroke-width="4.4" stroke-linecap="round"/>
      <path d="M 137.5 57 C 140.5 52.4 144 49.6 146.3 50.8" fill="none" stroke="#EFF4FF" stroke-width="3.2" stroke-linecap="round" opacity="0.5"/>

      <!-- white belly crescent -->
      <path d="${BELLY_PATH}" fill="url(#bellyGrad)" stroke="var(--ink)" stroke-width="2.7" stroke-linejoin="round"/>
      <g clip-path="url(#bellyClip)">
        <rect x="30" y="128" width="140" height="62" fill="url(#bellyShade)"/>
        <path d="M 40 135 C 48 148 58 157 71 164" fill="none" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" opacity="0.75"/>
        <path class="pleat" d="M 78 153 C 86 158 95 161 105 163.5"/>
        <path class="pleat" d="M 77 161 C 86 166.5 97 170 108 171.5" opacity="0.9"/>
        <path class="pleat" d="M 81 169 C 90 174 100 177 111 178" opacity="0.75"/>
        <path d="M 144 152 C 155 153 161 158 159 167 C 157 174 146 179 133 181" fill="none" stroke="#B9C7FF" stroke-width="3" stroke-linecap="round" opacity="0.32"/>
      </g>
      <!-- flipper cast shadow -->
      <path d="${FIN_PATH}" fill="#17245F" opacity="0.16" transform="translate(2.5 3.5)"/>
    </g>
    <!-- body outline -->
    <path d="${BODY_PATH}" fill="none" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/>

    <!-- little pectoral flipper, in front -->
    <g class="fin" id="finEl">
      <path d="${FIN_PATH}" fill="url(#finGrad)" stroke="var(--ink)" stroke-width="2.8" stroke-linejoin="round"/>
      <g clip-path="url(#finClip)">
        <path d="M 152 161.5 C 158.5 162.3 165.5 166.8 171 172.5" fill="none" stroke="#EDF3FF" stroke-width="3" stroke-linecap="round" opacity="0.55"/>
        <path d="M 144 172.5 C 147.5 177 153 180 159 182" fill="none" stroke="#17245F" stroke-width="4" stroke-linecap="round" opacity="0.25"/>
      </g>
    </g>

    <!-- face: the emotional core -->
    <g class="face" id="faceEl" data-eyes="open">
      <!-- warm cheek blush -->
      <g class="blush" aria-hidden="true">
        <ellipse cx="46" cy="119" rx="13" ry="7.4" fill="url(#blushGrad)" transform="rotate(-9 46 119)"/>
        <path d="M 41.5 118.5 L 44 115.2 M 46 119.7 L 48.5 116.4" fill="none" stroke="#FFF3EC" stroke-width="1.5" stroke-linecap="round" opacity="0.62"/>
      </g>

      <!-- tapered cloud-white brow + dot: the tiny negative-space echo of the mark -->
      <g class="brow" id="browEl">
        <path class="brow-shape" d="M 76.2 86.6 C 76.8 81.2 82.4 77 92.6 76.8 C 97 76.7 100.4 78.2 102.2 80.7 C 97.8 82.2 92.4 84.2 87.4 86.4 C 83.4 88.2 78.7 89 76.2 86.6 Z"/>
        <path class="brow-shadow" d="M 77.8 88.2 C 81.2 89 84.4 88 87 86.4 C 91.4 84.3 95.6 82.6 99.2 81.4" fill="none" stroke="#1B2A78" stroke-width="1.5" stroke-linecap="round" opacity="0.3"/>
        <circle class="brow-shape" cx="103.4" cy="79.2" r="1.45" opacity="0.95"/>
      </g>

      <!-- closed eyes (sleepy / happy / blink) -->
      <g class="eye-closed-wrap" aria-hidden="true">
        <path class="closed-eye closed-sleep" d="M 76 104 C 81.5 109.8 92.5 109.8 98.5 104.2"/>
        <path class="closed-eye closed-blink" d="M 76.5 104.4 C 82 108.6 92.5 108.6 98 104.4"/>
        <path class="closed-eye closed-happy" d="M 75.5 106.2 C 80.5 96.4 94 96 100.6 106"/>
      </g>

      <!-- open glossy eye -->
      <g class="eye-open-wrap" id="eyeOpenEl">
        <ellipse cx="87" cy="103" rx="12.4" ry="14.8" fill="url(#eyeGrad)" transform="rotate(-6 87 103)"/>
        <g clip-path="url(#eyeClip)">
          <g class="pupil" id="pupilEl">
            <ellipse cx="88.3" cy="104.5" rx="10" ry="12" fill="#4D6BFE" transform="rotate(-6 87 103)" opacity="0.85"/>
            <ellipse cx="88.3" cy="104" rx="8.8" ry="10.8" fill="url(#pupilGrad)" transform="rotate(-6 87 103)"/>
            <circle cx="84.7" cy="99.6" r="3.5" fill="#FFFFFF"/>
            <circle cx="93.0" cy="108.4" r="1.7" fill="#FFFFFF" opacity="0.92"/>
            <circle cx="92.2" cy="97.8" r="0.9" fill="#FFFFFF" opacity="0.72"/>
          </g>
          <path d="M 72 91 C 78 86 94 85 102 91" fill="none" stroke="#8FA4F5" stroke-width="3.2" stroke-linecap="round" opacity="0.4"/>
          <path d="M 77 114 C 83 118 93 118 97 113" fill="none" stroke="#8FA4F5" stroke-width="2.4" stroke-linecap="round" opacity="0.22"/>
        </g>
        <ellipse cx="87" cy="103" rx="12.4" ry="14.8" fill="none" stroke="var(--ink)" stroke-width="2.7" transform="rotate(-6 87 103)"/>
      </g>

      <!-- mouths -->
      <g class="mouths">
        <path class="mouth-part mouth-smile mouth-stroke" d="M 54 124.5 C 59 131.5 70 133.5 79 123.5"/>
        <g class="mouth-part mouth-open">
          <path d="M 54.5 124.5 C 60 127.2 71 127 79 123.5 C 79 134 74 143.5 65.5 143.8 C 58.6 144 54.2 135 54.5 124.5 Z" fill="var(--ink)" stroke="var(--ink)" stroke-width="2.4" stroke-linejoin="round"/>
          <path class="tongue" d="M 60 138.5 C 62.5 134.8 69.2 134.5 72.5 138 C 71.5 142 68 144 64.5 143.5 C 62.3 143.2 60.8 141.2 60 138.5 Z"/>
        </g>
        <g class="mouth-part mouth-o">
          <ellipse cx="66.5" cy="131.5" rx="4.3" ry="5.8" fill="var(--ink)"/>
          <ellipse class="tongue" cx="66.5" cy="134.1" rx="2.3" ry="2" opacity="0.9"/>
        </g>
        <path class="mouth-part mouth-frown mouth-stroke" d="M 55.5 134.8 C 59.8 129.4 65.6 127.6 70.6 128.6 C 73.4 129.2 75.8 131.2 77.6 134.2"/>
        <path class="mouth-part mouth-think mouth-stroke" d="M 58.5 129 C 63.5 126.8 70.2 127.4 75.8 129.5"/>
        <path class="mouth-part mouth-sleep mouth-stroke" d="M 60 128 C 63.5 131.6 69.2 132.2 73.2 128.8"/>
      </g>
    </g>

    <!-- tiny ambient bubbles: idle / hover / listening / replying -->
    <g class="acc acc-ambient" aria-hidden="true">
      <g transform="translate(110 45)"><g class="bubble b1">
        <circle r="3.6" fill="#F8FAFF" fill-opacity="0.84" stroke="var(--ink)" stroke-width="1.6"/>
        <circle cx="-1.1" cy="-1.2" r="1" fill="#FFFFFF" opacity="0.85"/>
      </g></g>
      <g transform="translate(123 33)"><g class="bubble b2">
        <circle r="2.3" fill="#F8FAFF" fill-opacity="0.84" stroke="var(--ink)" stroke-width="1.4"/>
        <circle cx="-0.7" cy="-0.8" r="0.65" fill="#FFFFFF" opacity="0.85"/>
      </g></g>
    </g>

    <!-- thinking: a small trail of thought bubbles -->
    <g class="acc acc-think" aria-hidden="true">
      <g transform="translate(153.5 44.5)"><g class="think think-1">
        <circle r="3.1" fill="#F8FAFF" stroke="var(--ink)" stroke-width="1.9"/>
      </g></g>
      <g transform="translate(166.5 32)"><g class="think think-2">
        <circle r="5" fill="#F8FAFF" stroke="var(--ink)" stroke-width="2"/>
      </g></g>
      <g transform="translate(191.5 16.5)"><g class="think think-3">
        <path d="M -11 8.6 C -14.2 8.6 -16.7 6.3 -16.7 3.4 C -16.7 0.6 -14.5 -1.6 -11.7 -1.8 C -11 -6.2 -7.7 -9.4 -3.5 -9.4 C -0.3 -9.4 2.5 -7.6 3.8 -5 C 5.1 -6.4 7 -7.3 9.1 -7.3 C 13.3 -7.3 16.7 -3.9 16.7 0.3 C 16.7 5 12.9 8.6 8.1 8.6 Z" fill="#F8FAFF" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="-5.5" cy="0.5" r="1.35" fill="var(--ink)"/>
        <circle cx="0" cy="0.9" r="1.35" fill="var(--ink)"/>
        <circle cx="5.5" cy="0.5" r="1.35" fill="var(--ink)"/>
      </g></g>
    </g>

    <!-- sleepy: z z z -->
    <g class="acc acc-sleep" aria-hidden="true">
      <g transform="translate(119 43) scale(0.66)"><g class="z z1">
        <path d="M 0 0 H 10 L 0 10 H 10" fill="none" stroke="url(#zGrad)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      </g></g>
      <g transform="translate(135 28) scale(0.86)"><g class="z z2">
        <path d="M 0 0 H 10 L 0 10 H 10" fill="none" stroke="url(#zGrad)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      </g></g>
      <g transform="translate(153 10) scale(1.08)"><g class="z z3">
        <path d="M 0 0 H 10 L 0 10 H 10" fill="none" stroke="url(#zGrad)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      </g></g>
    </g>

    <!-- happy: three restrained four-point sparkles -->
    <g class="acc acc-happy" aria-hidden="true">
      <g transform="translate(126 36)"><g class="spark s1">
        <path d="M 0 -9.5 C 1.2 -3.3 3.3 -1.2 9.5 0 C 3.3 1.2 1.2 3.3 0 9.5 C -1.2 3.3 -3.3 1.2 -9.5 0 C -3.3 -1.2 -1.2 -3.3 0 -9.5 Z" fill="var(--cream)" stroke="var(--ink)" stroke-width="1.6" stroke-linejoin="round"/>
      </g></g>
      <g transform="translate(45 62) scale(0.74)"><g class="spark s2">
        <path d="M 0 -9.5 C 1.2 -3.3 3.3 -1.2 9.5 0 C 3.3 1.2 1.2 3.3 0 9.5 C -1.2 3.3 -3.3 1.2 -9.5 0 C -3.3 -1.2 -1.2 -3.3 0 -9.5 Z" fill="var(--cream)" stroke="var(--ink)" stroke-width="1.7" stroke-linejoin="round"/>
      </g></g>
      <g transform="translate(214 86) scale(0.56)"><g class="spark s3">
        <path d="M 0 -9.5 C 1.2 -3.3 3.3 -1.2 9.5 0 C 3.3 1.2 1.2 3.3 0 9.5 C -1.2 3.3 -3.3 1.2 -9.5 0 C -3.3 -1.2 -1.2 -3.3 0 -9.5 Z" fill="var(--cream)" stroke="var(--ink)" stroke-width="1.9" stroke-linejoin="round"/>
      </g></g>
    </g>

    <!-- error: one worried droplet -->
    <g class="acc acc-error" aria-hidden="true">
      <g transform="translate(127 34) rotate(-14)"><g class="worry-drop">
        <path d="M 0 -8 C 3.8 -2.8 6.2 1 6.2 4.1 C 6.2 7.8 3.4 10 0 10 C -3.4 10 -6.2 7.8 -6.2 4.1 C -6.2 1 -3.8 -2.8 0 -8 Z" fill="#DCE6FF" stroke="var(--ink)" stroke-width="1.9" stroke-linejoin="round"/>
        <circle cx="-2.1" cy="2.6" r="1.3" fill="#FFFFFF" opacity="0.85"/>
      </g></g>
    </g>

    <!-- poked: two droplets, animated by JS -->
    <g class="acc acc-poke" aria-hidden="true">
      <g class="drop drop-a" opacity="0" transform="translate(94 62) rotate(-25) scale(1)">
        <path d="M 0 -6.5 C 3.1 -2.2 5 1 5 3.4 C 5 6.4 2.8 8.2 0 8.2 C -2.8 8.2 -5 6.4 -5 3.4 C -5 1 -3.1 -2.2 0 -6.5 Z" fill="#DCE6FF" stroke="var(--ink)" stroke-width="1.8" stroke-linejoin="round"/>
        <circle cx="-1.7" cy="2" r="1.1" fill="#FFFFFF" opacity="0.85"/>
      </g>
      <g class="drop drop-b" opacity="0" transform="translate(152 50) rotate(18) scale(0.82)">
        <path d="M 0 -6.5 C 3.1 -2.2 5 1 5 3.4 C 5 6.4 2.8 8.2 0 8.2 C -2.8 8.2 -5 6.4 -5 3.4 C -5 1 -3.1 -2.2 0 -6.5 Z" fill="#DCE6FF" stroke="var(--ink)" stroke-width="1.8" stroke-linejoin="round"/>
        <circle cx="-1.7" cy="2" r="1.1" fill="#FFFFFF" opacity="0.85"/>
      </g>
    </g>
  </g>
</svg>
</div>
`;

/* ---------------------------------------------------------------------------------------------
 * <dd-whale> element
 * ------------------------------------------------------------------------------------------- */

class DDWhale extends BaseElement {
  static get observedAttributes() {
    return ['state', 'motion'];
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = TEMPLATE;

    this._stage = this.shadowRoot.querySelector('.stage');
    this._svg = this.shadowRoot.querySelector('.whale-svg');
    this._rigEl = this.shadowRoot.getElementById('rigEl');
    this._tailEl = this.shadowRoot.getElementById('tailEl');
    this._finEl = this.shadowRoot.getElementById('finEl');
    this._faceEl = this.shadowRoot.getElementById('faceEl');
    this._browEl = this.shadowRoot.getElementById('browEl');
    this._eyeOpenEl = this.shadowRoot.getElementById('eyeOpenEl');
    this._pupilEl = this.shadowRoot.getElementById('pupilEl');
    this._shadowEl = this.shadowRoot.getElementById('shadowEl');
    this._rippleEls = [...this.shadowRoot.querySelectorAll('.ripple')];
    this._dropEls = [...this.shadowRoot.querySelectorAll('.drop')];

    this._state = 'idle';
    this._restoreState = null;
    this._pokeTimer = 0;
    this._pokeToken = 0;
    this._flashTimer = 0;
    this._pokeActive = false;
    this._pokeStart = 0;
    this._pokeDir = [0, -0.6];
    this._fxHidden = true;
    this._connected = false;
    this._visible = true;
    this._reducedMotion = false;
    this._eyeKey = '';
    this._lastGlow = null;

    this._gazeTarget = [0, 0];
    this._gx = 0;
    this._gy = 0;
    this._bobPhase = 0.35;
    this._tailPhase = 0.2;
    this._finPhase = 0.9;
    this._blinkStart = 0;
    this._nextBlinkAt = 0;

    this._pulsePos = 0;
    this._pulseVel = 0;

    this._cur = {};
    for (const key of POSE_KEYS) this._cur[key] = finite(STATE_CONFIG.idle[key], 0);
    this._cur.gaze = [0, 0];
    this._cur.gazeWeight = 1;
    this._cur.drift = STATE_CONFIG.idle.drift;
    this._cur.closed = null;

    this._ownsLabel = false;
    this._onClick = this._handleClick.bind(this);
    this._onIntersect = this._handleIntersect.bind(this);
    this.addEventListener('click', this._onClick);

    this._applyState('idle', { initial: true });
  }

  /* ----- lifecycle ------------------------------------------------------------------------ */

  connectedCallback() {
    if (this._connected) return;
    this._connected = true;
    this._visible = true;
    instances.add(this);
    motionSubscribers.add(this);
    if (!this.hasAttribute('role')) this.setAttribute('role', 'img');
    if (!this._ownsLabel) this._ownsLabel = !this.hasAttribute('aria-label');

    const declarative = this.getAttribute('state');
    if (declarative && STATE_NAMES.includes(declarative) && declarative !== this._state) {
      this._applyState(declarative, { initial: true });
    }
    this._updateLabels();
    this._refreshMotionMode();
    this._renderStatic();
    const observer = getObserver();
    if (observer) observer.observe(this);
    this._syncPlayback();
  }

  disconnectedCallback() {
    this._connected = false;
    instances.delete(this);
    motionSubscribers.delete(this);
    ticker.set.delete(this);
    const observer = getObserver();
    if (observer) observer.unobserve(this);
    window.clearTimeout(this._pokeTimer);
    window.clearTimeout(this._flashTimer);
    this._pokeTimer = 0;
    this._flashTimer = 0;
    this._stage.classList.remove('pulse-flash');
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (name === 'state') {
      if (newValue && STATE_NAMES.includes(newValue) && newValue !== this._state) {
        this.setState(newValue);
      }
    } else if (name === 'motion') {
      this._refreshMotionMode();
    }
  }

  /* ----- public API ----------------------------------------------------------------------- */

  /**
   * Switch expression + motion state. Unknown names are ignored with a console warning.
   * Calling setState() cancels a transient poke and holds the requested state.
   * @param {string} name
   * @returns {string} the resolved state
   */
  setState(name) {
    if (!STATE_NAMES.includes(name)) {
      console.warn(`[dd-whale] Unknown state "${String(name)}". Expected one of: ${STATE_NAMES.join(', ')}.`);
      return this._state;
    }
    const wasPoked = this._state === 'poked';
    this._cancelTransientPoke();
    this._applyState(name);
    // If a poke() is already in flight (or the element is already held in poked), setState('poked')
    // simply makes it persistent: it must not restart or overwrite the click-driven animation.
    if (name === 'poked' && !wasPoked) this._startPokeVisual(0, -0.6);
    return this._state;
  }

  /** @returns {string} currently displayed state (may be "poked" during a transient poke). */
  getState() {
    return this._state;
  }

  /** @returns {string} the state that will be restored after a transient poke. */
  getBaseState() {
    return this._restoreState || this._state;
  }

  /**
   * Aim the pupils, face, and body toward a direction.
   * @param {number} dx -1..1 (left..right)
   * @param {number} dy -1..1 (up..down)
   */
  setGaze(dx = 0, dy = 0) {
    this._gazeTarget[0] = clamp(finite(dx, 0), -1, 1);
    this._gazeTarget[1] = clamp(finite(dy, 0), -1, 1);
    if (this._reducedMotion) this._renderStatic();
    return this;
  }

  /**
   * Token-driven reply pulse: a subtle, under-damped spring pop of the body and cheeks.
   * @param {number} strength 1 by default; clamped to 0..3
   */
  pulse(strength = 1) {
    const amount = clamp(finite(strength, 1), 0, 3);
    if (amount <= 0) return this;
    if (this._reducedMotion) {
      this._flashPulse();
      return this;
    }
    this._pulseVel = clamp(this._pulseVel + 8.4 * amount, -32, 32);
    if (this._connected && this._visible) {
      ticker.set.add(this);
      ensureTicker();
    }
    return this;
  }

  /**
   * Squish + recoil + ripple + droplets + startled face, then return to the previous state.
   * @param {number} dx optional impact direction from the center (used for recoil)
   * @param {number} dy optional impact direction from the center
   */
  poke(dx = 0, dy = -0.6) {
    const returnState = this._restoreState || (this._state === 'poked' ? 'idle' : this._state);
    window.clearTimeout(this._pokeTimer);
    this._restoreState = returnState;
    const token = ++this._pokeToken;

    if (this._state !== 'poked') this._applyState('poked');
    this._startPokeVisual(clamp(finite(dx, 0), -1.4, 1.4), clamp(finite(dy, -0.6), -1.4, 1.4));
    if (this._reducedMotion) this._renderStatic();

    this._pokeTimer = window.setTimeout(() => {
      if (token !== this._pokeToken || this._restoreState !== returnState) return;
      this._pokeTimer = 0;
      this._restoreState = null;
      this._applyState(returnState);
    }, 960);
    return this;
  }

  /* ----- state + motion internals --------------------------------------------------------- */

  _cancelTransientPoke() {
    this._pokeToken += 1;
    window.clearTimeout(this._pokeTimer);
    this._pokeTimer = 0;
    this._restoreState = null;
  }

  _applyState(name, { initial = false } = {}) {
    const next = STATE_NAMES.includes(name) ? name : 'idle';
    const previous = this._state;
    this._state = next;
    this._stage.dataset.state = next;

    this._updateLabels();

    const cfg = STATE_CONFIG[next];
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    this._blinkStart = 0;
    this._nextBlinkAt = cfg.blink ? now + cfg.blink[0] * 1000 : 0;

    if (!initial && next === 'happy') {
      // a small happy hop, carried by the same under-damped spring as reply pulses
      this._pulseVel = clamp(this._pulseVel + 4.6, -32, 32);
    }
    if (next !== 'poked') {
      this._pokeActive = false;
      if (!this._reducedMotion) this._applyFx(null, null);
    }
    if (previous !== next) this._stage.classList.remove('pulse-flash');

    if (this._reducedMotion) this._renderStatic();
    if (this._connected) this._syncPlayback();

    if (!initial && previous !== next && this._connected && typeof CustomEvent !== 'undefined') {
      this.dispatchEvent(new CustomEvent('dd-whale-state', {
        detail: { state: next, baseState: this.getBaseState(), transient: !!this._restoreState },
        bubbles: true,
        composed: true,
      }));
    }
  }

  _startPokeVisual(dx, dy) {
    this._pokeActive = true;
    this._pokeStart = performance.now();
    this._pokeDir = [clamp(finite(dx, 0), -1.4, 1.4), clamp(finite(dy, -0.6), -1.4, 1.4)];
    if (this._reducedMotion) {
      this._renderStatic();
    } else if (this._connected && this._visible) {
      ticker.set.add(this);
      ensureTicker();
    }
  }

  _updateLabels() {
    const label = `DeepDive whale mascot, ${STATE_LABELS[this._state] || this._state}`;
    if (this._svg) this._svg.setAttribute('aria-label', label);
    if (this._ownsLabel) this.setAttribute('aria-label', label);
  }

  _handleClick(event) {
    if (this.hasAttribute('no-poke')) return;
    const rect = this.getBoundingClientRect();
    let dx = 0;
    let dy = -0.6;
    if (event.detail !== 0 && rect.width > 0 && rect.height > 0) {
      const nx = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
      const ny = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
      dx = clamp(nx * 1.15, -1.3, 1.3);
      dy = clamp(ny * 1.15, -1.3, 1.3);
    }
    this.poke(dx, dy);
  }

  _computeReduced() {
    if (this.getAttribute('motion') === 'reduced') return true;
    return !!(reducedMotionQuery && reducedMotionQuery.matches);
  }

  _refreshMotionMode() {
    const reduced = this._computeReduced();
    const changed = reduced !== this._reducedMotion;
    this._reducedMotion = reduced;
    if (this._stage) this._stage.dataset.motion = reduced ? 'reduced' : 'auto';
    if (!this._connected) return;
    if (reduced) {
      this._clearPulseFlash();
      this._renderStatic();
    } else if (changed) {
      this._clearPulseFlash();
    }
    this._syncPlayback();
  }

  _syncPlayback() {
    if (!this._connected) return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    const shouldRun = !this._reducedMotion && this._visible && !hidden;
    if (shouldRun) {
      ticker.set.add(this);
      ensureTicker();
    } else {
      ticker.set.delete(this);
    }
    this._stage.classList.toggle('is-paused', hidden || !this._visible || this._reducedMotion);
  }

  _handleIntersect(isIntersecting) {
    this._visible = !!isIntersecting;
    this._syncPlayback();
  }

  _flashPulse() {
    this._stage.classList.remove('pulse-flash');
    // Restart the CSS transition even if a previous flash is still fading.
    void this._stage.getBoundingClientRect();
    this._stage.classList.add('pulse-flash');
    window.clearTimeout(this._flashTimer);
    this._flashTimer = window.setTimeout(() => {
      this._flashTimer = 0;
      this._stage.classList.remove('pulse-flash');
    }, 230);
  }

  _clearPulseFlash() {
    window.clearTimeout(this._flashTimer);
    this._flashTimer = 0;
    this._stage.classList.remove('pulse-flash');
  }

  /* ----- frame composition ---------------------------------------------------------------- */

  _tick(now, dt) {
    const cfg = STATE_CONFIG[this._state] || STATE_CONFIG.idle;
    const cur = this._cur;
    const t = now / 1000;

    // ease pose values toward the state's targets
    const kPose = 1 - Math.exp(-dt / 0.16);
    for (const key of POSE_KEYS) {
      const target = cfg[key] === undefined ? 0 : cfg[key];
      cur[key] += (target - cur[key]) * kPose;
    }

    // gaze smoothing (+ a tiny idle micro-drift so the eye feels alive)
    const cfgGaze = cfg.gaze || [0, 0];
    const weight = cfg.gazeWeight === undefined ? 1 : cfg.gazeWeight;
    const drift = cfg.drift || 0;
    const driftX = drift * Math.sin(t * 0.43);
    const driftY = drift * 0.5 * Math.sin(t * 0.31 + 1.3);
    const targetGx = clamp(cfgGaze[0] + this._gazeTarget[0] * weight + driftX, -1.3, 1.3);
    const targetGy = clamp(cfgGaze[1] + this._gazeTarget[1] * weight + driftY, -1.3, 1.3);
    const kGaze = 1 - Math.exp(-dt / 0.09);
    this._gx += (targetGx - this._gx) * kGaze;
    this._gy += (targetGy - this._gy) * kGaze;

    // phase integration keeps oscillation continuous as amplitudes/speeds ease between states
    this._bobPhase += dt * cur.bobSpeed;
    this._tailPhase += dt * cur.tailSpeed;
    this._finPhase += dt * cur.finSpeed;

    // reply-pulse spring: k=190, c=11.5 (under-damped, settles in ~0.55s)
    {
      let p = this._pulsePos;
      let v = this._pulseVel;
      const steps = Math.max(1, Math.ceil(dt / 0.008));
      const h = dt / steps;
      for (let i = 0; i < steps; i += 1) {
        const a = -190 * p - 11.5 * v;
        v += a * h;
        p += v * h;
      }
      if (Math.abs(p) < 0.0004 && Math.abs(v) < 0.002) { p = 0; v = 0; }
      this._pulsePos = clamp(p, -1.6, 1.6);
      this._pulseVel = clamp(v, -32, 32);
    }
    const pulse = this._pulsePos;

    // poke spring + ripple + droplets
    let pokeX = 0;
    let pokeY = 0;
    let pokeTilt = 0;
    let pokeSx = 1;
    let pokeSy = 1;
    let pokeTail = 0;
    let ripple = null;
    let drops = null;
    if (this._pokeActive) {
      const age = Math.max(0, (now - this._pokeStart) / 1000);
      if (age >= 0.95) {
        this._pokeActive = false;
        this._applyFx(null, null);
      } else {
        const spring = Math.exp(-5.2 * age) * Math.cos(13.2 * age);
        const [dx, dy] = this._pokeDir;
        pokeX = -dx * 5.4 * spring;
        pokeY = -dy * 4.6 * spring;
        pokeTilt = -dx * 4.2 * spring;
        pokeSx = 1 + 0.064 * spring;
        pokeSy = 1 - 0.098 * spring;
        pokeTail = -dx * 3.5 * spring;

        const p1 = clamp(age / 0.86, 0, 1);
        const e1 = easeOutCubic(p1);
        const p2 = clamp((age - 0.07) / 0.84, 0, 1);
        const e2 = easeOutCubic(p2);
        ripple = {
          r1x: 52 + 46 * e1, r1y: 7.5 + 13.5 * e1, r1o: (1 - p1) * 0.52,
          r2x: 44 + 32 * e2, r2y: 6.2 + 9.6 * e2, r2o: (1 - p2) * 0.42,
        };
        const pd = clamp(age / 0.7, 0, 1);
        const ed = easeOutCubic(pd);
        const dropO = clamp(pd < 0.16 ? pd / 0.16 : (1 - pd) / 0.84, 0, 1) * 0.95;
        drops = [
          { x: 94 - 26 * ed, y: 62 - 22 * ed, rot: -25 - 25 * ed, scale: 1, o: dropO },
          { x: 152 + 12 * ed, y: 50 - 20 * ed, rot: 18 + 22 * ed, scale: 0.82, o: dropO },
        ];
      }
    }

    // eyes
    let showClosed = !!cfg.closed;
    let closedKind = cfg.closed || '';
    if (!showClosed && cfg.blink) {
      if (!this._nextBlinkAt) this._nextBlinkAt = now + cfg.blink[0] * 1000;
      if (now >= this._nextBlinkAt) {
        this._blinkStart = now;
        const wait = cfg.blink[0] + Math.random() * (cfg.blink[1] - cfg.blink[0]);
        this._nextBlinkAt = now + wait * 1000;
      }
      const bAge = now - (this._blinkStart || -9999);
      if (bAge >= 38 && bAge <= 112) {
        showClosed = true;
        closedKind = 'blink';
      }
    }

    // combine everything into one pose
    const bob = Math.sin(this._bobPhase) * cur.bobAmp;
    const breathe = 1 + Math.sin(this._bobPhase * 0.9 + 0.6) * cur.breathe;
    const tailOsc = Math.sin(this._tailPhase) * cur.tailAmp;
    const finOsc = Math.sin(this._finPhase + 0.6) * cur.finAmp;

    const tilt = cur.tilt + this._gx * 2.0 + pokeTilt;
    const lift = cur.lift + bob + this._gy * 1.15;
    const rigX = this._gx * 1.7 + pokeX;
    const rigY = lift + pokeY - 2.8 * pulse;
    const sx = pokeSx * (1 - 0.045 * pulse);
    const sy = breathe * pokeSy * (1 + 0.08 * pulse);
    const elevation = lift + pokeY - 2.8 * pulse;

    this._applyPose({
      rigX,
      rigY,
      tilt,
      sx,
      sy,
      tailRot: cur.tail + tailOsc + pokeTail - 0.6 * pulse,
      finRot: cur.fin + finOsc + 0.9 * pulse,
      faceX: this._gx * 1.35,
      faceY: this._gy * 0.9,
      faceRot: this._gx * 1.5,
      pupilX: this._gx * 3.1,
      pupilY: this._gy * 2.4,
      eyeScale: cur.eyeScale * (1 + 0.025 * pulse),
      pupilScale: cur.pupilScale,
      shadowX: rigX * 0.32,
      shadowScale: clamp(1 + elevation * 0.012, 0.88, 1.08),
      shadowOpacity: clamp(0.92 + elevation * 0.012, 0.72, 1),
      eyesClosed: showClosed,
      closedKind,
      ripple,
      drops,
      pulseGlow: clamp(pulse * 0.5, 0, 0.3),
    });
  }

  _renderStatic() {
    if (!this._stage) return;
    const cfg = STATE_CONFIG[this._state] || STATE_CONFIG.idle;
    const still = cfg.still || {};
    const target = this._gazeTarget;
    const weight = cfg.gazeWeight === undefined ? 1 : cfg.gazeWeight;
    const cfgGaze = cfg.gaze || [0, 0];
    const gx = clamp(cfgGaze[0] + target[0] * weight, -1.3, 1.3);
    const gy = clamp(cfgGaze[1] + target[1] * weight, -1.3, 1.3);
    this._gx = gx;
    this._gy = gy;

    const isPoked = this._state === 'poked';
    const tilt = (still.tilt === undefined ? cfg.tilt : still.tilt) + gx * 2.0;
    const lift = (still.lift === undefined ? cfg.lift : still.lift) + gy * 1.15;
    const tailRot = (still.tail === undefined ? cfg.tail : still.tail) + (isPoked ? 0 : 0);
    const finRot = still.fin === undefined ? cfg.fin : still.fin;

    let rigX = gx * 1.7;
    let rigY = lift;
    let extraTilt = 0;
    let sx = 1;
    let sy = 1;
    let ripple = null;
    let drops = null;
    if (isPoked) {
      rigX += -2.8;
      rigY += -1.4;
      extraTilt = -2.6;
      sx = 1.055;
      sy = 0.945;
      ripple = { r1x: 82, r1y: 14.5, r1o: 0.34, r2x: 64, r2y: 11, r2o: 0.55 };
      drops = [
        { x: 72, y: 44, rot: -38, scale: 1, o: 0.95 },
        { x: 154, y: 33, rot: 30, scale: 0.82, o: 0.95 },
      ];
    }
    const elevation = rigY;
    this._stage.style.removeProperty('--pulse-glow');
    this._lastGlow = null;

    this._applyPose({
      rigX,
      rigY,
      tilt: tilt + extraTilt,
      sx,
      sy,
      tailRot,
      finRot: finRot,
      faceX: gx * 1.35,
      faceY: gy * 0.9,
      faceRot: gx * 1.5,
      pupilX: gx * 3.1,
      pupilY: gy * 2.4,
      eyeScale: cfg.eyeScale,
      pupilScale: cfg.pupilScale,
      shadowX: rigX * 0.32,
      shadowScale: clamp(1 + elevation * 0.012, 0.88, 1.08),
      shadowOpacity: clamp(0.92 + elevation * 0.012, 0.72, 1),
      eyesClosed: !!cfg.closed,
      closedKind: cfg.closed || '',
      ripple,
      drops,
      pulseGlow: 0,
    });
  }

  _applyPose(pose) {
    const rig = `translate(${fmt(pose.rigX)} ${fmt(pose.rigY)}) translate(120 124) rotate(${fmt(pose.tilt)}) scale(${fmt(pose.sx)} ${fmt(pose.sy)}) translate(-120 -124)`;
    this._rigEl.setAttribute('transform', rig);
    this._tailEl.setAttribute('transform', `rotate(${fmt(pose.tailRot)} 184 106)`);
    this._finEl.setAttribute('transform', `rotate(${fmt(pose.finRot)} 148 160)`);
    this._faceEl.setAttribute('transform', `translate(${fmt(pose.faceX)} ${fmt(pose.faceY)}) translate(87 108) rotate(${fmt(pose.faceRot)}) translate(-87 -108)`);
    this._pupilEl.setAttribute('transform', `translate(${fmt(pose.pupilX)} ${fmt(pose.pupilY)}) translate(88.3 104.2) scale(${fmt(pose.pupilScale)}) translate(-88.3 -104.2)`);
    this._eyeOpenEl.setAttribute('transform', `translate(87 103) scale(${fmt(pose.eyeScale)}) translate(-87 -103)`);
    this._shadowEl.setAttribute('transform', `translate(${fmt(pose.shadowX)} 0) translate(127 209) scale(${fmt(pose.shadowScale)} 1) translate(-127 -209)`);
    this._shadowEl.setAttribute('opacity', fmt(pose.shadowOpacity));

    const closed = !!pose.eyesClosed;
    const kind = closed ? (pose.closedKind || 'blink') : '';
    const eyeKey = `${closed ? 'c' : 'o'}:${kind}`;
    if (eyeKey !== this._eyeKey) {
      this._eyeKey = eyeKey;
      this._faceEl.dataset.eyes = closed ? 'closed' : 'open';
      if (closed) this._faceEl.dataset.closedKind = kind;
      else delete this._faceEl.dataset.closedKind;
    }

    this._applyFx(pose.ripple, pose.drops);

    const glow = fmt(pose.pulseGlow);
    if (glow !== this._lastGlow) {
      this._lastGlow = glow;
      this._stage.style.setProperty('--pulse-glow', String(glow));
    }
  }

  _applyFx(ripple, drops) {
    if (!ripple && !drops) {
      if (this._fxHidden) return;
      this._fxHidden = true;
      for (const el of this._rippleEls) el.setAttribute('opacity', '0');
      for (const el of this._dropEls) el.setAttribute('opacity', '0');
      return;
    }
    this._fxHidden = false;

    if (ripple) {
      const [r1, r2] = this._rippleEls;
      if (r1) {
        r1.setAttribute('rx', fmt(ripple.r1x));
        r1.setAttribute('ry', fmt(ripple.r1y));
        r1.setAttribute('opacity', fmt(ripple.r1o));
      }
      if (r2) {
        r2.setAttribute('rx', fmt(ripple.r2x));
        r2.setAttribute('ry', fmt(ripple.r2y));
        r2.setAttribute('opacity', fmt(ripple.r2o));
      }
    } else {
      for (const el of this._rippleEls) el.setAttribute('opacity', '0');
    }

    if (drops) {
      drops.forEach((drop, index) => {
        const el = this._dropEls[index];
        if (!el) return;
        el.setAttribute('transform', `translate(${fmt(drop.x)} ${fmt(drop.y)}) rotate(${fmt(drop.rot)}) scale(${fmt(drop.scale)})`);
        el.setAttribute('opacity', fmt(drop.o));
      });
    } else {
      for (const el of this._dropEls) el.setAttribute('opacity', '0');
    }
  }
}

/**
 * Register the custom element under a tag name (defaults to <dd-whale>).
 * Calling it again for the same tag returns the existing constructor.
 */
function defineWhale(tagName = 'dd-whale') {
  if (typeof customElements === 'undefined') return null;
  const existing = customElements.get(tagName);
  if (existing) return existing;
  customElements.define(tagName, tagName === 'dd-whale' ? DDWhale : class extends DDWhale {});
  return customElements.get(tagName);
}

if (typeof customElements !== 'undefined' && !customElements.get('dd-whale')) {
  customElements.define('dd-whale', DDWhale);
}

if (typeof globalThis !== 'undefined') {
  globalThis.DDWhale = DDWhale;
  globalThis.DeepDiveWhale = Object.freeze({ DDWhale, WHALE_STATES, defineWhale });
}
