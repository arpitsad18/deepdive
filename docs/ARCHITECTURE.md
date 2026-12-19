# Architecture (v0.3.0 — personal assistant, screen guidance, visible sessions, model controls)

DeepDive is three cooperating pieces on one machine: a Host bundle inside DeepSeek Harness, and an Electron overlay with three windows.

```text
┌────────────────────────────── DeepSeek Harness Desktop ──────────────────────────────┐
│  @local/deepdive-assistant  (Host plugin + bundle patch)                               │
│                                                                                       │
│  deepdive agent preset (mounted into this agent's scope):                             │
│    time-context · web_search/search · web_fetch · bash · read/write/edit/glob/grep     │
│    · subagent / subagent_fork / workflow · file-reference tools                        │
│    + DeepDive's scoped look_at_screen / annotate_screen                               │
│                                                                                       │
│  persistent Assistant session (route selectable in the overlay; default              │
│    deepseek-flash via the active DSH account, reasoning off)                          │
│    + companion persona "deepdive:companion"; model/effort in selection.json            │
│    + registered in Harness workspace "DeepDive" so it appears in the session list      │
│    + durable session log and screenshot attachments owned by Harness                  │
│                                                                                       │
│  authenticated loopback bridge                                                        │
│    GET  /events   SSE: hello, ready, status, assistant_begin, attempt_start,          │
│                   token, attempt_end, activity, annotate, capture_hide/show, ...      │
│    GET  /models   live catalog: providers → models → supported reasoning efforts      │
│    POST /selection validate + apply + persist DeepDive's model/effort choice          │
│    POST /message  queue a prompt (+ optional resting-pointer hint)                    │
│    POST /capture-ready  overlay acknowledges windows hidden                           │
│    POST /cancel   stop the active reply, clear the queue (overlay Stop button)        │
│    GET  /health                                                                       │
│                                                                                       │
│  tools: capture-screen.py → GNOME compositor screencast → PNG → attachment            │
│  tools: annotate_screen → validates marks → broadcasts annotate event                 │
└───────────────────────────────────────┬───────────────────────────────────────────────┘
                                        │ http://127.0.0.1:<random>, Bearer token
                                        │ descriptor at ~/.config/deepdive/bridge.json
┌───────────────────────────────────────▼───────────────────────────────────────────────┐
│  Electron overlay  (apps/overlay, XWayland + software rendering)                      │
│                                                                                       │
│  main.mjs                                                                             │
│    ├─ reads descriptor, owns SSE + POSTs, reconnects with backoff                     │
│    ├─ positions the pet, cloud, and ink windows; relays cursor and pointer rest        │
│    ├─ handles capture_hide / capture_show and never lets a resize re-show a window     │
│    │   during a screen capture                                                        │
│    └─ sends annotate events to the ink renderer; clears ink on a new request          │
│                                                                                       │
│  pet window (360×320, interactive)     cloud window (430×auto, click-through)         │
│    ├─ <dd-whale> + two helper whales     ├─ last 2 turns of conversation               │
│    ├─ hover cloud input                  ├─ work bubble + animated scene                │
│    ├─ focus/dwell choreography           ├─ thought trail, streaming caret, errors      │
│    └─ activity → whale posture           └─ in-memory only; fades 30 s after a reply     │
│                                                                                       │
│  ink window (full primary display, click-through, below pet/cloud, above apps)         │
│    ├─ SVG white-halo + blue strokes; circles, boxes, underlines, arrows               │
│    └─ HTML label pills and numbered step badges, placed outside targets                │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

## Why this split

- **DSH stays the brain.** The Assistant's session log, model route, compaction, tools, credentials and token accounting remain owned by DeepSeek Harness. We did not build a second agent loop or copy credentials.
- **The overlay stays the face.** It renders what the bridge sends, holds the input, draws ink, and owns presentation state. If it crashes or restarts, the next message still belongs to the same DSH session.
- **The wire is local-only.** A per-launch bearer token, a `0600` descriptor and a `127.0.0.1` bind keep the bridge off the network. The renderer never receives the token; main.mjs does the HTTP.
- **Screen guidance is on-demand and read-only.** The assistant can look and draw; it has no mouse/keyboard injection tools.

## Host bundle and agent preset

`packages/dsh-assistant/cordis.patch.yml` inserts two things: the `deepdive-assistant` Host plugin and a `preset-deepdive` agent-preset declaration. The preset is deliberately narrow: web, file/shell, and helper agents, plus time context. It does **not** include the standard preset's coding-persona, plan mode, ask-user tool, or presentation tools, so nothing stalls waiting for a UI the overlay does not have.

The session header records `agentPreset: "deepdive"`. A new agent scope is not composed automatically from that header: in its `setup` callback the bridge calls `agentPresets.mount(agentCtx, 'deepdive')` before installing its persona section and the two screen tools. If the preset declaration is missing or fails to load, `setup` fails rather than creating a tool-less assistant.

`session.json` stores `{ sessionId, agentPreset }`. A session created before the preset existed (or under a different preset) cannot gain the preset tools in place, so the bridge writes a fresh session id and logs one migration line; the old session stays in Harness history. That is why the pre-preset upgrade starts a fresh context; later updates keep the session.

### Model and effort selection

The bridge owns a per-assistant selection, not a global setting. On first run `loadInitialSelection()` builds `{ provider, model, reasoningEffort }` from the profile's current default route with `reasoningEffort: "off"` (the profile default is currently `max`; DeepSeek's account route accepts `off`, `low`, `high`, `max`). Bundle config values (`provider`, `model`, `reasoningEffort`) can seed those defaults. Once the user picks something in the overlay, the choice lives in `~/.config/deepdive/selection.json` and takes precedence; deleting that file returns to the profile route with reasoning off. `ensureAgent()` passes the selection in `agentOptions` and calls `agent.model.select(selection)` after create/resume. `POST /selection` applies the same call immediately while the assistant is idle.

The available options are discovered from the live Harness Host services, not hardcoded:

- `llm.listProviders()` gives provider ids/names; `llm.listModels(provider)` gives each provider's catalog. Providers that throw or list no models are skipped, and the current provider's group is sorted first. Models carry id, display name, and optional description.
- `llm.resolveModelInfo(provider, id)` supplies the supported reasoning efforts: each `{id, name}` and the optional default. Effort sets differ by model and provider (DeepSeek Account offers Off/Low/High/Max; other providers may offer subsets such as Low/High/Max or their own ids). The sheet only ever renders those supported choices.
- `POST /selection` requires that provider/model be present in that catalog and that `reasoningEffort`, when the model supports reasoning, is one of the offered ids. It refuses malformed ids and unsupported efforts with a 400 and a readable message. A model without reasoning metadata gets no effort field. `GET /models` re-validates the stored selection; if a previously chosen model has disappeared, it picks a listed fallback and persists it.
- A selection change is refused with 409 while `bridge.busy`; the sheet disables its controls while the pet's thinking/replying state is active. This avoids half-applying a route mid-turn. If the selection changed before a run starts, the next run uses it; `agent.model.select()` appends the normal `model/selection` event to the session.

The catalog is advisory in the same way Harness's own picker is: it shows routes the active providers advertise and does not test-generate a model before offering it. The selection applies only to the bridge's Assistant agent; other Harness sessions keep their own route and effort. `GET /health` reports the live `model` and `reasoningEffort` for diagnostics.

### Sessions visible in Harness: the DeepDive workspace

The Harness sidebar groups sessions by workspace. A session created by this plugin has a canonical cwd under `~/.local/share/deepdive/workspace`, but until now no workspace record owned that directory and the session id was never attached, so the conversation was invisible in Harness even though the session log existed. After the agent exists, `attachHarnessWorkspace(agent)` calls `workspaceRegistry.create(cwd, 'DeepDive')` (idempotent), flushes the session header if necessary, and calls `workspace.attachSession(bridge.sessionId)`. The workspace create/attach is the same service path the Web UI uses for its own workspaces and sessions. Only the bridge's current session is attached; old QA scratch sessions are not backfilled. On a fresh session id the flow runs again, so future sessions appear under the same workspace. Titles come from the normal Harness title service as the conversation gets its first messages.

### Tools

- **`look_at_screen`** (no parameters) returns the image plus its pixel dimensions and, when available, the pointer-rest hint described under "Pointer hint" below. It is the only way the assistant sees the screen.
- **`annotate_screen`** accepts a mode (`replace` / `add` / `clear`) and up to 24 marks, each with screenshot-pixel coordinates. Supported kinds: circle (x,y centre, radius), box and underline (x,y top-left, width/height), arrow (x,y → toX,toY), label (white pill at x,y), and step (numbered badge at x,y, optional text). Steps may include the target's approximate width/height so the badge pins to the target's corner and the label can sit outside the control. The bridge validates the arguments, checks that the overlay is connected, and requires a fresh `look_at_screen` from the same user turn (`bridge.lastScreen` is cleared on every new message; captures older than five minutes are stale). It broadcasts one `annotate` event and returns a count. Clear mode needs no screenshot.
- **Tool results:** the screenshot is validated and admitted through the Host `attachments.saveImage`, then returned as a normal tool result with a `{type:'image', attachment}` block. The image lives in the DSH session's attachment store as part of that tool result; the temporary `.webm`/`.png` files are deleted. This is the only durable copy of the screenshot.
- The tool definitions are registered on the agent's own scope, so other Harness sessions do not get screen tools.

### Persona and tool policy

The persona section is installed at `DEPLOYMENT_PERSONA_SUFFIX + 100`. It sets the companion voice, tells the assistant to use its real screen/web/helper tools rather than guessing, and asks for short plain text (no Markdown syntax). The session's approval policy is still `never`: there is no overlay approval dialog, so the assistant's bash/file/web/helper tools run without blocking. The preset's tools are scoped to this session and run with the user's file permissions; the persona asks for restraint but this is not a security sandbox.

## Screen capture

On this GNOME 50 / Wayland desktop the direct `org.gnome.Shell.Screenshot` D-Bus method is denied to ordinary applications. The compositor's `org.gnome.Shell.Screencast` interface is allowed and is what `capture-screen.py` uses:

1. `look_at_screen` checks that the overlay is connected, then generates a capture id and broadcasts `capture_hide` over SSE.
2. Main hides the pet, cloud and ink windows after recording which were visible, then POSTs `/capture-ready`. The bridge waits for that acknowledgement (or 900 ms).
3. The helper starts a ~0.55 s screencast via PyGObject/Gio over a single session-bus connection, stops it on the same connection, extracts the last frame with `ffmpeg` (`-sseof`), reads dimensions with `ffprobe`, and writes a PNG. No recording is left running. The helper requires PyGObject with Gio and ffmpeg/ffprobe; there is no portal fallback and no non-GNOME backend yet.
4. The bridge reads the PNG, restores the overlay (`capture_show`), attaches the image to the DSH session, records `{width, height, at}` as `lastScreen`, and returns the image plus a pointer hint.
5. The overlay restores pet/cloud/ink windows. `placeCloud` is forbidden from showing a hidden cloud window while `captureHiddenState` is set; this fixed the race where a work-bubble resize made the cloud reappear in the screenshot. A 15-second watchdog restores the overlay if the bridge dies mid-capture.

Captures are the full desktop (primary screen on this single-display setup). The overlay is hidden for the capture, so it never sees the whale, clouds, or ink. The pointer is not drawn. The capture excludes nothing else; anything on screen at that moment is included and stored in the DSH session attachment store. Clear old screenshots by deleting the Assistant session in Harness if that matters.

### Pointer hint ("what's this?")

The main process polls the pointer every 60 ms for the whale's gaze. It also records the last position where the pointer rested for at least 350 ms outside the pet and cloud windows (`lastRestingPointer`). When the user sends a prompt, that coordinate (if less than 60 s old) is included with `POST /message`; the bridge forwards it as an optional `pointer` field in the `look_at_screen` result text. The model is told to use it only as a hint for "this"/"that". The bridge clears both the stored hint and `lastScreen` on each new message.

This works when the resting target was an X11/XWayland window, because Electron on Ozone X11 reads the X pointer. Over native Wayland surfaces the X pointer position can be stale, so the hint may be missing or imprecise; the assistant then reasons from the screenshot alone and can ask for clarification. Verified both cases in [VERIFICATION.md](VERIFICATION.md).

### Ink rendering

The ink window is a full-primary-display, transparent, always-on-top, click-through window created before the pet and cloud windows. The assistant's annotations are rendered only there. On annotation events main shows it inactive, sends the event to `ink:update`, and calls `moveTop()` on the visible pet/cloud windows so the reading layer stays above the ink. `xwininfo` confirms the three windows; the QA frame with an ink circle under the whale and cloud shows the whale and cloud painting over the ink. The call may log an Electron `_NET_RESTACK_WINDOW` atom-cache warning on X11, but the resulting order is correct.

`ink.js` stores only the current mark list and the source dimensions. It maps screenshot pixels onto the window (`scaleX = innerWidth / sourceWidth`, similarly Y), draws geometry twice — a 10px white halo under a 4.5px `#4d6bfe` stroke — with round caps, and animates the stroke draw-in for 460 ms via `getTotalLength()` and the Web Animations API. A translucent blue tint sits inside circles/boxes. Label pills and step badges are HTML from the cloud system: white pill, DM Sans 13–13.5px, soft shadow. Labels are measured, clamped to the viewport and for steps placed above/below/right/left of the target box, choosing the first candidate that fits so they never cover the target. Step badges pin to the target's top-left corner when the model supplied width/height. On resize the current marks re-render from the stored source frame. `prefers-reduced-motion` skips draw-in and pop animations. `clear` empties the SVG/labels; a new user message triggers main's `clearInk()` before the turn starts. Mode `add` appends marks; `replace` starts fresh.

The ink layer is intentionally non-interactive; there is no eraser or click-to-dismiss. Clear by sending a new prompt or asking the assistant to call `annotate_screen` in clear mode. Annotations are not persisted across overlay restarts.

## Work animations

The bridge derives one activity at a time from the assistant's real execution:

- `thinking` is the default from `assistant_begin` until something more specific happens.
- `analysis` is active while a reasoning block is streaming (`block-start`/`reasoning-delta`/`block-end`), if reasoning is enabled, and after any `tool/result` while the model consumes it. With the bridge's reasoning off, it is the post-tool reading signal; there is no reasoning stream. It marks the assistant processing returned information, not a hidden chain of thought.
- `tool`, `web_search`, and `fetch` come from committed `session/event` `tool/call` events. Names `web_search` / `web_fetch` map to their specific scenes; every other tool is the generic gear scene. A tool stays active until its matching `tool/result` arrives.
- `team` comes from active helper agents (`subagent/start` and `subagent/end` events scoped to this assistant's tree) and from team-classified tools (`subagent`, `subagent_fork`, `workflow`, `list_agents`, `wait_agent`, `send_message`, `team_*`). Team outranks other activities.
- When the active tools end after a result, the state falls back to `analysis`; otherwise `thinking`. `assistant_done`/error sends `activity: idle`. The bridge broadcasts on every transition (it does not dedupe identical kinds) so the cloud can re-show a work bubble after a text segment.

The overlay consumes activity events in two places:

- **Cloud window** — `showActivity` builds a small white pill under the latest cloud: a 34px scene (three breathing dots, a note card with a scanning band, a gear with a twinkle, a magnifier panning over result pips, a page/arrow dropping into a tray, two bobbing mini whales) and a two-line label. The cloud also handles the screen tools' labels: "Looking at your screen", "Drawing on your screen", and generic "Using a tool" with the tool name. A token event clears the bubble as soon as reply words arrive; a later activity event brings it back if the assistant starts another tool/analysis step. The bubble is included in the cloud window's measured height, so the window grows/shrinks bottom-anchored. All scene CSS animations are disabled under reduced motion.
- **Pet window** — activity changes the whale posture: `thinking` / tool / fetch / search stay in the thinking pose with its thought cloud; analysis and team lean in with `hover`; reply text takes over with `replying`. For team, two smaller `<dd-whale>` helpers fade in behind the main whale and bob; they hide when the activity ends or text arrives. `replying` and `listening` still take priority over hover in the existing state machine; poke/error remain the top transient states.

The activity dock only represents what the bridge actually reported; it is not a progress bar and does not claim completion. Stage captures for the docs were produced with `DEEPDIVE_QA=1` (SIGHUP sample ink, SIGWINCH activity cycle); real tool events were verified separately from QA logs. The scene label for team uses the live helper count when available.

## Cloud replies

- The renderer keeps an in-memory array of `{id, user, assistant}` turns keyed by the user-message id. It no longer writes or reads localStorage; an overlay restart starts with no clouds. The durable history is the DSH session now attached to the DeepDive workspace.
- Assistant text during an attempt is a `Map` of attempt ids so an abandoned attempt's streamed tokens are removed on `attempt_end`; `assistant_done` replaces attempts with the final committed text. Raw text is kept in the session.
- The newest two turns are rendered. Old hidden turns are not restored from disk; they only exist until the fade clears the in-memory exchange.
- **Fading:** after `assistant_done`/error, when no turn is `thinking`/`streaming` and no work bubble is active, the renderer starts a 30 s timer (`CLOUD_TTL_MS`). New user messages, tokens, assistant activity or a new turn cancel and reset it. On expiry it adds `is-dismissing` to the root (turns and thought trail transition opacity/translation over ~0.8 s), waits `CLOUD_FADE_MS` (0 under reduced motion), then clears the conversation, removes the class, re-renders and lets the measured height hide the cloud window. If a new event arrives during the fade, the class is removed and the timer/token is invalidated so the exchange stays.
- Height is measured from the `.content` wrapper (thread + work bubble) plus padding; a `ResizeObserver` on content and a rAF-throttled reporter keep churn low. Main clamps the height to the space above the pet and hides the window when the measured height is zero. Only when not hidden for a capture does main show it.
- Model text is inserted with `textContent`; no model HTML is parsed. A display-only `softenMarkdown` strips paired `**`/`__`/backtick markers and converts `[label](http…)` to `label (http…)`; the raw text stays in the session.
- All scene SVG strings and label copy are local constants; tool names are inserted with `textContent` and truncated for the sub-label.

## Pet renderer

Unchanged focus choreography from v0: hover shows the input; the first real pointer move schedules a 170 ms dwell focus; moving onto the input focuses immediately; click focuses/pokes; leaving with an empty focused field folds and blurs; leaving with a draft preserves it; Escape folds and returns the keyboard; window blur hides the input and preserves a draft. The previous focus-return bug (`state.inputFocused` cleared by the synchronous blur before checking it) stays fixed by capturing the flag before blur.

Activity handling is layered on top as described above. Pet-state updates are event-driven; QA marks log hover/focus/activity transitions for tests. The whale's own state sheet and API live in [apps/overlay/src/mascot/README.md](../apps/overlay/src/mascot/README.md).

Two inline controls live in the input-cloud body, beside the prompt:

- **Stop** appears only while the pet's thinking/replying state is active, replacing the ↵ hint; it is hidden and re-enabled by `refreshControls()` from the same event-driven state machine. Clicking it calls main's `bridge:cancel`, which reaches the bridge's existing `/cancel` route. The bridge marks the current run cancelled, drops queued prompts and invokes `agent.cancel({ kind: 'user' })`; the resulting turn end/assistant_done events clear the busy state, the cloud shows the stopped note and the Stop control gives way to the ↵ hint again. This is a stop-generation control, not a quit control; Quit remains in the pet's right-click menu.
- **Sliders** always opens/closes the **Model & effort** sheet inside the same pet window, directly under the input cloud (no new window, no click-through changes). The sheet is DOM/CSS in `src/pet`, uses a native `<select>` with `<optgroup>`s for the model list (the active profile exposes two providers here, one with 30 models, so a native list keeps the sheet compact) and custom per-model effort chips. It fetches `GET /models` through main on every open; `change` and chip clicks call `POST /selection` through main; busy/loading/saving/empty/error states disable the relevant controls and update the note. The selection lives in the bridge's `selection.json`, not localStorage. While the sheet is open, scheduled input hiding is suspended and the main window blur closes the sheet and input; Escape or × closes the sheet and returns focus to the prompt. The window stays focusable and no new always-on-top window is added; the sheet overlays the whale but the input cloud remains visible above it, including the Stop control.

## Protocol summary

| Direction | Event | Purpose |
| --- | --- | --- |
| server → client | `hello` | Connection ready; carries session id, model, initial busy status |
| server → client | `ready` | Assistant agent/session resolved |
| server → client | `status` | `running` when the pump starts, `idle` when the queue drains |
| server → client | `assistant_begin` | A queued user turn starts executing |
| server → client | `attempt_start` / `token` / `attempt_end` | Response attempt and text deltas (`keep` on commit) |
| server → client | `activity` | `{kind, tool?, count?}`: thinking, analysis, tool, web_search, fetch, team, idle |
| server → client | `annotate` | Mark list, mode, and source pixel dimensions for the ink window |
| server → client | `capture_hide` / `capture_show` | Hide all overlay windows for a clean capture / restore them |
| server → client | `assistant_error` / `assistant_done` | Turn outcome |
| server → client | `error` | Fatal bridge/agent startup notice |
| client → main | `POST /message` | `{text, pointer?}` → `{ok, id}` |
| client → main | `GET /models` | Provider → model → supported-effort catalog plus current selection |
| client → main | `POST /selection` | `{provider, model, reasoningEffort?}` → validated selection; 400 invalid, 409 while busy |
| main → server | `POST /capture-ready` | `{id}` acknowledgement that overlay windows are hidden |
| client → server | `POST /cancel` | Abort active run, clear queue (used by the Stop button) |
| client → server | `GET /health` | Session/model/effort/busy/agent-ready snapshot |

Main also emits local Electron IPC: `bridge:status`, `bridge:user`, `cursor`, `cloud:resize`, `ink:update`. The pet renderer ignores `bridge:user`; user notes are the cloud renderer's job.

## Local files and lifecycle

- The bridge server starts inside a Cordis effect when the bundle loads and closes when it unloads. Cleanup removes the descriptor only if it still belongs to this launch, closes SSE clients, resolves capture waiters, removes subagent listeners, cancels any active turn, and disposes the agent handle it owns.
- The preset is mounted during `setup`; if mounting fails the agent creation fails with a clear error rather than silently running without the promised tools. Reloading the bundle (Plugins → toggle off/on) starts a new agent epoch; sessions persist. When the bridge resumes or creates its session, it applies the stored/default model selection and ensures the session is attached to the DeepDive workspace.
- DeepDive's selected route is in `~/.config/deepdive/selection.json` (provider, model, optional reasoningEffort; written `0600`). It is separate from Harness's global default model and from the session log. `selection.json` missing or malformed returns to the profile defaults with reasoning off; a saved model that is no longer in the catalog is replaced by a fallback when the sheet (or `GET /models`) is next opened. The bridge host `/models` response is the persisted selection plus the live catalog groups; no credentials or tokens are included.
- The overlay's `userData` holds renderer/window state only; cloud history is in memory. A session-id change still clears the in-memory conversation and activity; `session.json` migration to a new preset therefore starts the overlay with no clouds, while the new session is attached to the workspace.
- The Harness workspace record is stored in Harness's own `workspace.json` (`~/.dsh/storages/workspace.json`) and written through `workspaceRegistry`, not edited by the overlay. Deleting the workspace directory or `session.json` does not delete the workspace registration or old session logs.
- The overlay claims the single-instance lock, opens three windows, and quits when any window closes (right-click whale → Quit). The ink window is hidden until needed. On exit, timers and windows are cleaned up.

## Known limits

No screen input control. No continuous screen stream. No long-term memory layer or recall injection. No voice. No portal/non-GNOME capture backend. No Wayland-native pointer hint. No robust multi-monitor/coordinate mapping: capture is full-desktop on the single primary display and ink maps onto the primary display. The custom preset has no compaction/context-management group yet, so very long sessions may eventually need a new Assistant session (delete `session.json` while Harness is stopped, or remove it and reload the bundle). The overlay keeps one persistent Assistant session at a time and has no session picker or reset button; the DeepDive workspace is where to browse durable conversations. Cloud replies fade after a fixed 30 s; the sheet controls model/reasoning effort but not fade timing. The model sheet lists whichever routes the active Harness providers advertise; it does not test-generate them first, so a listed-but-unusable route (for example missing credentials or credit) can still fail at reply time. Stop cancels the active turn and clears queued prompts through `agent.cancel`; helper jobs or tools already running may settle afterward. The assistant's file/shell/helper tools run with no approval prompts. A GNOME/Electron launch can show an "app is ready" system notification; it is not generated by this code and can be dismissed.
