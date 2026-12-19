# Architecture (v0 personal-assistant slice)

DeepDive is two cooperating pieces that share one local machine and one screen corner.

```text
┌────────────────────────────── DeepSeek Harness Desktop ──────────────────────────────┐
│  @local/deepdive-assistant  (Host plugin, packages/dsh-assistant)                     │
│                                                                                       │
│  context: agents, agentDefaultModel, systemPrompt, approval                            │
│    │                                                                                  │
│    ├─ persistent Assistant agent session (deepseek-flash via the active DSH account) │
│    │     + scoped persona section "deepdive:companion"                               │
│    │                                                                                  │
│    └─ authenticated loopback bridge                                                  │
│          GET  /events   SSE: hello, ready, status, assistant_begin, attempt_start,    │
│                         token, attempt_end, assistant_error, assistant_done          │
│          POST /message  queue a user message and return its id                        │
│          POST /cancel   stop the active reply (endpoint ready; UI control next)        │
│          GET  /health                                                                 │
└───────────────────────────────────────┬───────────────────────────────────────────────┘
                                        │ http://127.0.0.1:<random>, Bearer token
                                        │ descriptor at ~/.config/deepdive/bridge.json
┌───────────────────────────────────────▼───────────────────────────────────────────────┐
│  Electron overlay  (apps/overlay)                                                      │
│                                                                                       │
│  main.mjs                                                                             │
│    ├─ reads descriptor, owns SSE + POSTs, reconnects with backoff                     │
│    ├─ positions two frameless, transparent, always-on-top XWayland windows             │
│    ├─ forwards bridge events + accepted user messages to renderers                    │
│    ├─ polls cursor for the whale's gaze                                               │
│    └─ only activates the pet window when the input needs the keyboard                  │
│                                                                                       │
│  pet window (360×320, interactive)          cloud window (430×auto, click-through)     │
│    ├─ <dd-whale> animated mascot             ├─ last 2 turns of conversation            │
│    ├─ hover cloud input                      ├─ cloud puffs + thought trail              │
│    ├─ focus/dwell choreography               ├─ thinking dots, streaming caret, errors  │
│    └─ state machine for the whale            └─ localStorage cache, 0600 userData       │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

## Why this split

- **DSH stays the brain.** The Assistant's session log, model route, compaction, tools, credentials and token accounting remain owned by DeepSeek Harness. We did not build a second agent loop or copy credentials.
- **The overlay stays dumb.** It renders what the bridge streams, holds the input, and owns only presentation state. If it crashes or restarts, the next message still belongs to the same DSH session.
- **The wire is explicit and local-only.** A per-launch bearer token, a `0600` descriptor and a `127.0.0.1` bind keep the bridge off the network. The renderer never receives the token; main.mjs does the HTTP.

## Host plugin (`packages/dsh-assistant`)

The bundle has one Host row, `@local/deepdive-assistant`, with `inject = ['agents']` and optional lookups for `agentDefaultModel`, `systemPrompt`, `approval`, `sessions`, and `subagents`.

On first message (or when the overlay's event stream connects) it:

1. Reads `~/.config/deepdive/session.json` for the persistent assistant session id. A fresh id is created once if absent.
2. Resumes that session if possible; otherwise creates it with `cwd = ~/.local/share/deepdive/workspace`. If a prior plugin instance still owns the live agent, it is reused instead of competing for the writer lock.
3. Installs a scoped system-prompt section at `DEPLOYMENT_PERSONA_SUFFIX + 100` with the companion voice and boundaries. It is scoped to this agent, so other DSH sessions are untouched.
4. Sets this session's approval policy to `never` after creation, so a chat tool call cannot stall on an approval dialog that has nowhere to appear. The persona asks the model to use tools only when the request genuinely needs them.

### Message → token path

`POST /message` validates text, assigns a message id, queues it and returns `202` immediately. The pump runs one turn at a time. For each turn it broadcasts `assistant_begin`, calls `agent.followup({id, role:'user', content:[{type:'text', text}], source:{kind:'user'}})` and waits for the agent (plus any managed subagent work) to settle.

While the agent runs, a root `agent/assistant-stream` listener filters for the current agent and forwards:

- `attempt_start` / `attempt_end` for each provider attempt. A segment is kept only when the end frame says it committed as `assistant/message`; `assistant/attempt` segments and abandoned attempts are dropped.
- `token` for every non-empty `text-delta`. Reasoning deltas and tool-call deltas stay inside Harness.

`assistant_done` carries the concatenated committed text so the overlay can recover even if an edge was crossed while the stream was reconnecting. `assistant_error` carries a readable failure from agent errors or the final turn's error reason. Live tokens are shown while an attempt is in flight, but attempts that end as `assistant/attempt` or `abandoned` are removed from the bubble, so the settled text matches what the session committed.

`POST /cancel` marks the current run cancelled, clears the queue and calls `agent.cancel({kind:'user'})`. The endpoint exists; a visible Stop control is deliberately left for the next pass so the first slice stays small.

### Lifecycle

The HTTP server starts inside a Cordis effect when the bundle loads and closes when it unloads. Cleanup removes the descriptor only if it still belongs to this launch, closes SSE clients, cancels any active turn, and disposes the agent handle it owns. A stale descriptor is harmless: the overlay retries and a later Harness launch overwrites it.

## Overlay main process (`apps/overlay/main.mjs`)

- **Windowing:** two `BrowserWindow`s with `transparent`, `frame:false`, `hasShadow:false`, `alwaysOnTop`, `skipTaskbar` and `focusable` set per role. On Linux the process is launched on XWayland (`--ozone-platform=x11`) because native Wayland does not allow apps to control z-order. The npm script also unsets `ELECTRON_RUN_AS_NODE`, which is present in the embedding environment and would otherwise turn the launch into a Node process.
- **GPU:** the launch uses `--disable-gpu` (and `app.disableHardwareAcceleration()`), because this desktop's Electron GPU process cannot open DRI under the current sandbox and otherwise crash-loops. A small vector overlay renders cleanly in software. On an unrestricted desktop the flag can be dropped later.
- **Layout:** pet window is bottom-right with a 16px edge margin; cloud window width 430 sits directly above it, bottom-anchored, maximum height `petTop - 12`. The cloud window height follows the renderer's measured content; `placeCloud(0)` hides it when there are no turns.
- **Click-through:** the cloud window is created `focusable:false`, then `setIgnoreMouseEvents(true)` is applied at creation and after load. It never takes focus or blocks the desktop.
- **Input → keyboard activation:** a real pointer move over the whale (or an explicit click) is required before the input is allowed to request the keyboard. A window that appears under a resting pointer does not steal the caret. The pet window is focused only from the input path; the cloud window never is.
- **Window data:** `overlay:state`, `pet:focus`, `pet:blur`, `pet:menu`, `bridge:send`, `bridge:cancel`, `cursor`, `cloud:resize`, and the bridge channels. `preload.cjs` exposes a narrow, explicit contextBridge API; `nodeIntegration` is off and `contextIsolation` is on.
- **Discovery:** each reconnect re-reads `~/.config/deepdive/bridge.json`, so a Harness restart that rotates port/token is picked up without restarting the overlay. Missing descriptor, HTTP failure and stream close schedule a backoff reconnect (700ms → capped 4s).
- **Persistence location:** Electron `userData` is `~/.config/deepdive/overlay`, so the conversation cache (localStorage) lives alongside the bridge descriptor instead of the generic Electron app directory. The cache is keyed by the bridge's session id and is cleared when a different session id connects.
- **Exit:** right-click the whale → Quit DeepDive (or SIGTERM/SIGINT). The cloud window has no controls; the pet window is the only interactive surface.

## Pet renderer (`apps/overlay/src/pet`)

The pet page owns:

- The hover choreography: pointerenter shows the input cloud; first pointermove schedules focus after a 170ms dwell; moving a little further onto the input focuses immediately; clicking also focuses. Leaving with an empty focused field hides and blurs after 280ms; leaving with a draft keeps the draft locally so returning to hover restores it; Escape folds the cloud away and returns the keyboard; window blur folds it away.
- The state machine feeding `<dd-whale>`:
  - `poked` while a click's 900ms squish is held, then `error` while an error notice lasts, then `replying` while deltas stream, `thinking` from submit until the first delta, `happy` for 1.5s after a completed reply, `listening` while the field is focused, `hover` while the pointer is over either interactive surface, `sleepy` after 45s of no activity, otherwise `idle`.
  - Transient signals (`poke`, `error`, `happy`) clear by timestamp; a token burst schedules `pulse()` at most once per 55ms; cursor points from main are normalised against the whale's bounding box and passed to `setGaze`.
- The fallback module in `pet/fallback.js` is only used if `mascot/whale.js` fails to load; it is deliberately small so a broken art module cannot leave the overlay with no way to type.

The `<dd-whale>` itself owns the SVG, the physics and the expression transitions. See `apps/overlay/src/mascot/README.md` for its API, state table, performance notes and reduced-motion behaviour. Its `no-poke` attribute is set here because the host owns the input/state timing; clicking the pet frame calls the host's `triggerPoke`, which holds the poked state.

## Cloud renderer (`apps/overlay/src/clouds`)

- The renderer keeps a serialisable array of `{id, user, assistant}` turns and groups events by `turnId` (the user message id returned by `POST /message`). Assistant text during a turn is a `Map` of attempt ids, so an abandoned attempt's already-streamed tokens can be removed cleanly when its `attempt_end` arrives. `assistant_done` replaces the attempt map with the final committed text.
- Only the newest two turns are rendered, keeping the window readable and the desktop uncluttered. Older turns stay in the history cache and come back if newer turns are absent. The cloud window is bottom-anchored, so if a very long reply exceeds the max height, the top of the older turn clips before the newest text does.
- Layout height is measured from the thread plus the root padding and sent through `cloud:resize`; a `ResizeObserver` on the thread and a `requestAnimationFrame`-throttled reporter keep churn low. Main clamps the height and keeps the window anchored to the pet.
- All model text is assigned with `textContent`; no model HTML is ever parsed. The cache is trimmed to 16 turns and persisted to localStorage with a debounce during streaming and immediately on completion. If the stream drops mid-reply, active turns are marked with a readable interruption line.
- The window is transparent and click-through. Its visual vocabulary — white cloud body, three asymmetric puffs, soft drop shadow, three-bubble thought trail pointing at the whale — lives entirely in CSS; the puffs are elements, not a background image.

## Protocol summary

| Direction | Event | Purpose |
| --- | --- | --- |
| server → client | `hello` | Connection ready; carries session id, model, initial busy status |
| server → client | `ready` | Assistant agent/session resolved |
| server → client | `status` | `running` when the pump starts, `idle` when the queue drains |
| server → client | `assistant_begin` | A queued user turn starts executing |
| server → client | `attempt_start` | Provider attempt begins; `turnId`/`attemptId` |
| server → client | `token` | Non-empty model `text-delta`; carries `turnId`/`attemptId` |
| server → client | `attempt_end` | `keep: true` only for `assistant/message` commits |
| server → client | `assistant_error` | Readable turn failure |
| server → client | `assistant_done` | Turn finished; final text, `error`, `cancelled` |
| server → client | `error` | Fatal bridge/agent startup notice |
| client → server | `POST /message` | `{text}` → `{ok, id}` |
| client → server | `POST /cancel` | Abort active run, clear queue |
| client → server | `GET /health` | Session/model/busy/agent-ready snapshot |

Main also emits local Electron IPC: `bridge:status`, `bridge:user` (accepted message to the cloud renderer), `cursor`, `cloud:resize`. The pet renderer currently ignores `bridge:user`; user notes are the cloud renderer's job.

## Not in this slice

No microphone/STT, no TTS, no screen capture or input injection, no Skydive handover/live loop, no long-term memory store yet, no automatic login/autostart, no cross-platform packaging. The Assistant session's conversation persistence under DSH and the overlay's two-turn visual cache are present; memory as a separate inspectable layer comes next.
