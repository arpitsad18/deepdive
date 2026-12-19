# DeepDive whale mascot — `<dd-whale>`

A self-contained, dependency-free animated whale for the DeepDive overlay: an original, plush 2.5D character built from the DeepSeek mark's curled silhouette, lifted fluke, white belly crescent and DeepSeek blue. One inline SVG, inline CSS, and a small shared rAF ticker. No filters, no network assets, no font dependency inside the component.

Designed for **220 × 220 CSS px** (transparent, scalable; vector-crisp at 2× and beyond). The element fills a sized square host and renders a `0 0 240 240` viewBox with breathing room for bubbles, Zzz, sparkles, droplets and the ground shadow.

## Files

| File | Purpose |
| --- | --- |
| `whale.js` | **ES module entry.** Defines and exports `DDWhale`, registers `<dd-whale>`, inline shadow-DOM SVG + CSS + rAF/spring animation. |
| `preview.html` | Review page: interactive hero, all nine states on light + dark backdrops, light/dark toggle, state buttons, `pulse()`, `poke()`, simulated token stream, reduce-motion toggle. Loads DM Sans from `../../assets/fonts/DMSans-Variable-latin.woff2`. |
| `whale.classic.js` | Generated classic-script mirror of `whale.js` (same source with `export` stripped; exposes `window.DDWhale` / `window.DeepDiveWhale`). Used automatically by `preview.html` on `file://` URLs and available to non-module renderers. **Do not edit by hand.** |
| `build-classic.mjs` | Regenerates `whale.classic.js` from `whale.js`: `node apps/overlay/src/mascot/build-classic.mjs`. |
| `shots/` | Screenshots captured from `preview.html` with headless Google Chrome (see below). |

## Integrate

```html
<div class="pet-slot" style="width: 220px; height: 220px">
  <dd-whale id="whale" aria-label="DeepDive whale companion"></dd-whale>
</div>
```

```js
import { DDWhale, WHALE_STATES } from './mascot/whale.js'; // importing registers <dd-whale>

const whale = document.getElementById('whale');

whale.setState('listening');
whale.setGaze(0.35, -0.55);           // pupils + face + tiny head tilt
whale.setState('replying');
whale.pulse(1);                       // call per token chunk (subtle spring pop)
whale.setState('happy');              // tail flick + hop + sparkles
```

- The element itself has **no background** — it is transparent over whatever the overlay window shows. The host page supplies the font/backdrop; nothing in the whale needs DM Sans.
- `:host` defaults to `display: block; inline-size: 100%; block-size: 100%; aspect-ratio: 1 / 1`, so it fills a 220 × 220 slot out of the box. Give the host a real size (or a width with auto height); it scales from thumbnail to hero sizes.
- **`file://` note:** browsers refuse to load external ES modules from `file://`. If the overlay renderer itself is loaded from `file://` without a bundler/custom protocol, either bundle/import `whale.js` or load the classic mirror before renderer code with `<script src="./mascot/whale.classic.js"></script>`; it registers `<dd-whale>` and exposes `window.DDWhale`. Over HTTP, a custom Electron protocol, or a bundler, the ES module works directly. The preview chooses automatically: `whale.js` over HTTP(S), `whale.classic.js` on `file://`.

## API

All methods are on the `<dd-whale>` element.

| Method | Returns | Behaviour |
| --- | --- | --- |
| `setState(name)` | resolved state string | Switches expression + motion target. `name` is one of `idle`, `sleepy`, `hover`, `listening`, `thinking`, `replying`, `happy`, `error`, `poked`. Invalid names are ignored with a `console.warn`. Cancels any transient poke. Calling `setState('poked')` holds the poked pose until another state is chosen; if a `poke()` is already running (or the element is already held in `poked`), it does **not** restart or replace the running animation — it only cancels the automatic return. |
| `getState()` | string | Currently displayed state; returns `'poked'` during a transient `poke()` too. |
| `getBaseState()` | string | State that will be restored after a transient poke (otherwise the same as `getState()`). |
| `setGaze(dx, dy)` | element | Sets the gaze target, each clamped to `-1..1` (non-finite values become 0; omitting both resets to `0, 0`). Smoothed on the next frames. Drives pupils, a small face shift and head/body lean, layered on top of the state's own look direction (e.g. thinking looks up/away; the target still nudges it). In reduced motion the target is applied immediately. |
| `pulse(strength = 1)` | element | Token-driven reply pulse: adds an impulse to an under-damped spring (`k=190`, `c=11.5`), so the body stretches ~4–5 % at `strength=1`, lifts slightly, nudges tail/fin and warms the cheek, then settles in ~0.55 s. `strength` defaults to 1 and is clamped to `0..3`; repeated calls accumulate up to a safe cap. Under reduced motion it does not move the body — it briefly brightens the cheek instead. |
| `poke(dx = 0, dy = -0.6)` | element | Squish + recoil away from the impact direction (`dx, dy` = direction from center toward the click, optional), ground ripple, two droplets, wide eye + small “o”. Shows `poked` transiently and returns to the previous state after ~960 ms. If the element was already held in `poked`, it returns to `idle`. Calling `setState()` during the transient cancels the return. |
| `defineWhale(tagName = 'dd-whale')` | constructor | Optional helper to register under another tag name; the default tag is already auto-registered on import. |

Exports: `DDWhale` (named + default), `WHALE_STATES` (frozen array of the nine names), `defineWhale`.

### DOM events

`dd-whale-state` — `CustomEvent`, bubbles + composed. Fired when the displayed state changes after connection (not for the initial state). `event.detail = { state, baseState, transient }`. Useful for wiring the pet window's readout/state indicator, especially to catch a click-to-poke return.

```js
whale.addEventListener('dd-whale-state', (event) => {
  const { state, baseState, transient } = event.detail;
  console.log(transient ? `poke -> back to ${baseState}` : state);
});
```

### Attributes

| Attribute | Notes |
| --- | --- |
| `state="thinking"` | Declarative initial state. Later attribute changes call `setState()`; JS calls do **not** reflect back into the attribute. |
| `motion="reduced"` | Force the reduced-motion pose regardless of OS preference. Remove it to return to auto. (`prefers-reduced-motion: reduce` is always respected, even without this attribute.) |
| `no-poke` | Disable the automatic click-to-poke handler; call `poke()` yourself if needed. |
| `aria-label="…"` | Optional. If absent, the element sets `role="img"` and keeps an aria-label in sync with the displayed state. If present in markup, it is left alone (the shadow SVG still tracks state internally). |
| `hidden` | Standard; hides the host. |

### Click / pointer reaction

A click on the element automatically calls `poke()` with the impact direction computed from the click position (the body squishes and recoils away from the click); keyboard-triggered clicks use the default direction. Remove the automatic handler with `no-poke` if the host wants full control. Hover/gaze are host-driven: the pet window sets `hover` (and any other state) and calls `setGaze()` from its pointer tracking; the preview shows both patterns.

### Combining `poke()` and `setState('poked')` (host click handling)

`poke()` already shows the `poked` expression for its duration (≈ 960 ms), emits `dd-whale-state` with `{ state: 'poked', transient: true }`, and auto-returns to the state that was active before. There are two clean patterns:

**A — let it auto-return (simplest).** Do not call `poke()` or `setState('poked')` from your own click handler; let the element's built-in click handler run, or add `no-poke` and call `whale.poke()` / `whale.poke(dx, dy)` yourself if your host owns click hit-testing. Use `whale.getState()` or the `dd-whale-state` event if your UI needs to mirror the transient `poked`; no follow-up `setState` is needed.

```js
// Host owns the click (element has no-poke):
whale.poke(dx, dy);          // click-direction squish + ripple + droplets, auto-returns
```

**B — hold `poked` in your own state machine.** Call `poke()` first, then `setState('poked')` in the same handler/tick. On an already-`poked` element, `setState('poked')` makes the state persistent and cancels only the automatic return; the in-flight click-direction spring, ripple and droplets keep running (it does not restart or overwrite them). Call `setState(previousState)` whenever you want to leave `poked`.

```js
// Keep the element's automatic click handler, and persist the poked state:
whale.addEventListener('click', () => {
  // Runs after the element's own click handler has already called poke(dx, dy).
  whale.setState('poked');   // holds poked; click animation continues untouched
});
// ... later, when your state machine leaves poked:
whale.setState('idle');
```

If your host click handler calls `poke()` itself, add `no-poke` to the element first; otherwise the built-in handler and yours both run, and the second `poke()` replays the squish from the start (with the default direction unless you pass coordinates).

> **Order matters when calling both in one handler:** use `poke()` **then** `setState('poked')` to hold the poke. If you call `setState('poked')` **then** `poke()`, the element treats `poked` as an already-held state, so that `poke()` schedules its normal automatic return to `idle` after ≈ 960 ms. If your host currently does that and you want auto-return, simply drop the `setState('poked')` call; if you want a held poke, swap the calls (or just call `poke()` and let auto-return work). Calling `setState('poked')` repeatedly while already held does not replay or reset the spring/ripple.

## States

| State | Face | Body / motion | Accents |
| --- | --- | --- | --- |
| `idle` | Open glossy eye, soft smile, relaxed brow | Slow float (~4.2 s), gentle breathing scale, swaying tail and flipper, shadow breathes; occasional blink (~2.7–5.3 s) | Two quiet ambient bubbles |
| `sleepy` | Closed relaxed eye arc, small sleepy mouth, lowered brow | Head drooped/leaning, slower smaller float, slow deep breath, tail and flipper relaxed outward | Rising periwinkle `Zzz` |
| `hover` | Widened eye, raised brow, expectant closed smile | Perks up and lifts/leans forward, faster small bob, tail and flipper lifted | Stronger ambient bubbles |
| `listening` | Eyes lift toward input, brow high, small round “o” | Holds stiller, slight upward tilt | Ambient bubbles |
| `thinking` | Gaze up and away, quizzical brow, small flat “hmm” mouth | Head tilts toward the idea, tail curls gently inward | Three-step thought-bubble trail with an ellipsis cloud |
| `replying` | Bright open eye, open talking mouth with tongue, raised brow | Gentle continuous bob, tail/flipper animated; `pulse()` adds the reply spring | Ambient bubbles (dimmed) |
| `happy` | Closed smiling eye arc, big open smile, raised brow | Little hop on entry, stronger float, flicking tail and wagging flipper | Three restrained cream four-point sparkles |
| `error` | Worried tilted brow, open smaller eye, frown, faded blush | Drooped/tilted posture, tiny slow bob; palette shifts to muted dusky blue-grays (gradient stops transition, no filter) | One hanging droplet |
| `poked` | Startled wide eye with small pupil, raised brow, round “o”, strong blush | Squish/recoil spring, ground ripple, then settles; transient by default with `poke()` or auto-click, held if set via `setState('poked')` | Two droplets + ripple rings |

Every state uses the same base drawing, so the face and silhouette stay consistent while expression, gaze, tilt, tail/flipper, palette, accents and motion all change.

## Motion, performance, accessibility

- **One shared rAF ticker** for all instances. Each element only ticks while connected, visible in the viewport (`IntersectionObserver` when available) and the document is not hidden; CSS accent animations get an `.is-paused` class at the same time. Background tabs, covered pet windows and off-screen sheet cells cost nothing.
- **CSS transitions** handle face swaps (brow pose, mouth shapes, closed/open eye, blush), stop-color palette changes and accent fades. **JS** composes the rig each frame: bob/breathe phases, eased pose targets, gaze smoothing, blink scheduling, poke spring and ripple, reply pulse spring, shadow breathing, pupil/face/head parallax, tail/flipper pivots and droplet flight.
- **Springs:** reply pulse is a damped oscillator; the poke is a closed-form damped cosine with click-direction recoil; entering `happy` adds a small spring hop.
- **`prefers-reduced-motion: reduce`** (or `motion="reduced"`): no ticker, no float/sway/blink/particles/spring movement; each state renders a representative still pose with its accents visible. `setGaze()`, state changes and the state event still work; `pulse()` becomes a short cheek flash; `poke()` still changes expression/readout and auto-returns, without the squish/ripple motion. CSS face transitions remain very short.
- **No filters** (no blur/glow/shadow filters); only linear/radial gradients, layered fills, strokes and clip paths.
- **No external assets** and no text elements inside the SVG — Zzz, dots and letters are paths, so the mascot does not require DM Sans. The preview page loads DM Sans solely for its review UI.
- **Markup safety:** all SVG/CSS lives in the shadow root. The element adds `role="img"` and (when it owns the label) an `aria-label` on connect; it only mutates its own attributes, not children of the host.

### Art direction notes

- **Silhouette echo:** plush curled body, swept dorsal flick, two-lobed raised fluke, white belly crescent sweeping under the face, small pectoral flipper, big white-rimmed glossy eye. It should read “cute living whale” first and “DeepSeek” second.
- **Mark echo:** the tapered cloud-white brow + dot above the eye riffs on the mark's negative-space eye/brow; no flat logo, no logo sticker.
- **Palette:** body gradient `#98AEFF → #6F8CFF → #4D6BFE → #364EDB → #283BAE` (DeepSeek blue `#4D6BFE` at the mid stop), ink `#18214D`, belly `#FFFFFF → #F6F8FF → #D4DEFF`, pale periwinkle mist, one warm coral-blush accent (`#FF9C8B`) and warm cream sparkles. Error uses a dusky palette override rather than a desaturating filter.
- **2.5D construction:** soft top-left sheen, radial form shadow toward the lower right, clipped rim light, belly shading + three subtle throat pleats, fin cast shadow, tail highlights/crease, grounded translucent contact shadow. No gradients on top of the whole icon; light and form are drawn into the object.

## Preview page

Open `apps/overlay/src/mascot/preview.html` directly (works from `file://`; DM Sans loads from the relative asset path) or serve `apps/overlay/` and open `/src/mascot/preview.html` (loads `whale.js` as an ES module).

- **Hero:** move the pointer over the stage to steer gaze (`setGaze`); click the whale to trigger its automatic `poke()`; use state buttons for `setState()`; `Pulse` calls `pulse(1)`; `Poke` calls `poke()`; `Stream reply` switches to `replying` and pulses every ~175 ms for 3.2 s; `Reduce motion` toggles `motion="reduced"`; Light/Dark switches the hero backdrop.
- **Sheets:** both backdrops show all nine states as still (`motion="reduced"`) poses next to their notes. Use the hero to inspect motion.
- **Readout:** displays the current displayed state, the call form (`setState("…")` or `poke() → …`), and a one-line behaviour note. During a transient click-poke the selected state button stays on the base state and the readout shows the temporary `poked` detour.
- **URL parameters** (used by the screenshot commands):
  - `view=full` (default) | `sheet` | `hero`
  - `theme=light` | `dark`
  - `state=<one of the nine>` — initial hero state
  - `still=1` — load the hero with `motion="reduced"` for deterministic captures

Examples: `preview.html?view=sheet&theme=dark`, `preview.html?view=hero&theme=dark&state=idle&still=1`, `preview.html?state=thinking`.

## Screenshots

All captured from `preview.html` with headless Google Chrome (file:// URL, no server):

| File | Capture |
| --- | --- |
| `shots/state-sheet-light.png` | `?view=sheet&theme=light`, 1280 × 1180 |
| `shots/state-sheet-dark.png` | `?view=sheet&theme=dark`, 1280 × 1180 |
| `shots/hero-closeup-idle-dark.png` | `?view=hero&theme=dark&state=idle&still=1`, 1000 × 1000 |
| `shots/hero-closeup-happy-light.png` | `?view=hero&theme=light&state=happy&still=1`, 1000 × 1000 |
| `shots/overlay-220-2x.png` | `?view=hero&theme=dark&state=idle&still=1`, 220 × 220 CSS px at 2× device scale (440 × 440 PNG) — overlay-size crispness check |

Reproduce from the repository root (substitute your absolute path):

```bash
BASE="file://$PWD/apps/overlay/src/mascot/preview.html"
OUT=apps/overlay/src/mascot/shots

google-chrome --headless=new --disable-gpu --hide-scrollbars --window-size=1280,1180 \
  --virtual-time-budget=1500 --screenshot="$OUT/state-sheet-light.png" \
  "$BASE?view=sheet&theme=light"

google-chrome --headless=new --disable-gpu --hide-scrollbars --window-size=1280,1180 \
  --virtual-time-budget=1500 --screenshot="$OUT/state-sheet-dark.png" \
  "$BASE?view=sheet&theme=dark"

google-chrome --headless=new --disable-gpu --hide-scrollbars --window-size=1000,1000 \
  --virtual-time-budget=1500 --screenshot="$OUT/hero-closeup-idle-dark.png" \
  "$BASE?view=hero&theme=dark&state=idle&still=1"

google-chrome --headless=new --disable-gpu --hide-scrollbars --window-size=1000,1000 \
  --virtual-time-budget=1500 --screenshot="$OUT/hero-closeup-happy-light.png" \
  "$BASE?view=hero&theme=light&state=happy&still=1"

google-chrome --headless=new --disable-gpu --hide-scrollbars --window-size=220,220 \
  --force-device-scale-factor=2 --virtual-time-budget=1500 \
  --screenshot="$OUT/overlay-220-2x.png" \
  "$BASE?view=hero&theme=dark&state=idle&still=1"
```

## Editing notes

- Edit `whale.js`; then run `node apps/overlay/src/mascot/build-classic.mjs` so the `file://` preview and classic-script hosts stay in sync. The build fails loudly if the module introduces import/export forms the mirror generator does not understand.
- `preview.html` and `whale.js` share no state; the preview drives the public API only (`setState`, `setGaze`, `pulse`, `poke`, `dd-whale-state`, `motion`/`still`).
- The `poked` still pose in the sheets shows droplets and ripple rings; in live motion those are transient spring/ripple effects and disappear after ~0.95 s while a held `setState('poked')` keeps the startled face and recoil-free pose.
