# Verification notes — v0.3.0 personal assistant, screen guidance, visible sessions, model controls

Verified on 2026-12-19 on the target desktop:

| Fact | Value |
| --- | --- |
| OS / session | Linux (Ubuntu), GNOME 50.1, Wayland session with XWayland |
| Display | 1920×1080, scale factor 1.0; single display |
| DeepSeek Harness | Desktop `0.2.2-rc.2`, active `desktop` profile |
| Assistant route | Default `deepseek-account` / `deepseek-flash` with reasoning `off` (profile default `max`); selectable per DeepDive in `selection.json` from the live Harness catalog |
| Overlay | Electron 45.8.2 on `--ozone-platform=x11` with `--no-sandbox --disable-gpu`; XWayland |
| Assistant preset | `deepdive` (bundle `@local/deepdive-assistant` 0.3.0) |
| Capture helper | PyGObject/Gio + `org.gnome.Shell.Screencast` + ffmpeg/ffprobe; 1920×1080 PNG |

QA used kernel-level virtual pointer/keyboard injection (`tools/qa-input.py`) because `xdotool` pointer motion does not reliably reach XWayland windows on this GNOME Wayland session. The worker signals described at the end are QA-only.

## 0. v0.3.0 checks — Model & effort sheet and Stop

### Catalog and selection API

- `GET /models` built its list live from `llm.listProviders()`, `llm.listModels(provider)`, and `llm.resolveModelInfo(provider, id)`. It returned two groups: **DeepSeek Account** (`DeepSeek-V4.1-Flash`, `DeepSeek-V4-Pro`; both Off/Low/High/Max, default High) and **opencode-go** (30 models with varied effort sets, for example Low/High/Max for `deepseek-v4.1-flash`, Off/High/Max for `deepseek-v4-pro`, and Max only for `kimi-k3`). The request took about 17 ms.
- `POST /selection` accepted `deepseek-account` / `deepseek-v4-pro` / `high` and returned the normalized selection. An unsupported effort (`banana`) returned HTTP 400 with `"banana" is not a reasoning effort offered by DeepSeek-V4.1-Flash.` Setting `deepseek-account` / `deepseek-flash` / `off` again succeeded.
- `~/.config/deepdive/selection.json` was written with mode `600`. `/health` reported `model` and `reasoningEffort`, and the live agent appended `model/selection` events. The 409-when-busy guard is implemented but was not exercised against a real running turn in this pass.

### Sheet UI and model/effort changes

- The sliders button in the input cloud opened a **Model & effort** sheet inside the 360×320 pet window; no new window was created. QA captures showed the input cloud above and the sheet below it, with a provider-grouped native `<select>` (DeepSeek Account and opencode-go), an effort chip row for the selected model, a load/save/error note, and a close ×. The sheet is plain DOM/CSS in `src/pet`, not a separate renderer.
- Selecting an opencode-go model from the native list changed the bridge selection, wrote `selection.json`, and appended a `model/selection` event. Its effort row recomputed to Low/High/Max; because the previous `off` was not offered by that model, the UI picked a supported fallback (`low`). Clicking High and then Max in the effort row appended `model/selection` events with `high` and `max`, and `/health` followed each change. The sheet disabled model/effort changes while a reply is active by design.
- QA input used kernel-level virtual mouse/keyboard injection. The native select popup is drawn above the pet window and did not close the pet window or its sheet. The close × returned focus to the prompt, and window blur closed the sheet (seen in the earlier QA pass). Escape handling is implemented in the prompt/document handlers.
- After the selector checks the provider/model was restored to `deepseek-account` / `deepseek-flash`, keeping the `max` effort that had been chosen in the live sheet; no test prompts were injected into the conversation by this verification. Model/selection events were appended to the real session, but no user message was added by the checks.

### Stop control

- With the pet in a QA busy state (activity sample `thinking`), the ↵ hint was replaced by the rose Stop button; the row otherwise stayed the same size and the input remained usable. Clicking Stop emitted QA marks `{type:"stop", cancelling:true}` then `{type:"stop", cancelling:false, ok:true}`, and the handler called the existing `/cancel` route. A synthetic busy state does not have a real run to cancel, so `/cancel` returned 200 and the QA sample was then advanced to `idle`; the Stop button disappeared and the ↵ hint returned.
- The bridge's `/cancel` path marks the current run cancelled, clears the queue, and calls `agent.cancel({ kind: 'user' })`. A long, actually-running turn was **not** cancelled through this new button in this pass; that end-to-end cancellation remains a gap below. Right-click Quit was not changed.

## 0a. v0.2.1 checks — reasoning off, visible sessions, fading replies

### Reasoning off

- To avoid altering the user's real conversation while checking the route, the bridge was pointed at an isolated test session. Prompt: "Reply with one short sentence: what is 17 + 25?"
- Session log: the `request/header` config was `{ provider: "deepseek-account", model: "deepseek-flash", reasoningEffort: "off", maxTokens: 256000 }`. The `assistant/message` content blocks were `['text']` only — no `reasoning` block. Reply: "17 + 25 is 42." First token arrived in 992 ms, total 1047 ms; earlier reasoning-on runs of this assistant typically took 3–4 s to first token.
- The user's real session was then restored and the bridge reloaded. Its log gained `model/selection { provider, model, reasoningEffort: "off" }`. No test message was sent into the user's session for this check; its history was not reset.
- Code path (v0.2.1): the bridge began forcing reasoning `off` instead of inheriting the profile's effort; `applySelection()` calls `agent.model.select(selection)` after create/resume, and the selection is passed in `agentOptions`. v0.3.0 keeps `off` as the default stored selection and adds the sheet/API overrides described above.

### Sessions visible in Harness

- Before: the user's real Assistant session existed in `~/.dsh/sessions/...` with generated titles, but had no workspace record. `~/.dsh/storages/workspace.json` listed only the default workspace, Assistant, and MEDORA.
- After reloading with the new bridge code, the Harness workspace registry listed a new workspace `'DeepDive'` at `/home/arpit/.local/share/deepdive/workspace` with the current Assistant session attached. The workspace create/attach calls used the same `workspaceRegistry` service the Web UI uses.
- Only that current session is attached; the earlier QA scratch sessions (including the temporary reasoning test session) were intentionally left unattached and are not shown in the DeepDive workspace. The old pre-preset session is likewise not attached.
- The actual sidebar was not visually clicked through in this check; the registry state the sidebar reads is the evidence. If the Harness sidebar was already open, a refresh or workspace switch may be needed to show the new DeepDive entry.

### Fading cloud replies

- On the isolated test session, a reply (first token 992 ms) created a cloud window: `xwininfo` reported `DeepDive Clouds` at height 137, `IsViewable`. After the reading window elapsed, the same window reported `IsUnMapped`. The 30 s expiry starts after completion and is cancelled by user messages, tokens/activity or a new turn.
- The cloud renderer no longer reads or writes localStorage. A stale overlay cache is ignored; restarting the overlay starts with no clouds. The history is the Harness session under the DeepDive workspace.
- The fade uses an `is-dismissing` root class (opacity + slight translate/scale over ~0.8 s) followed by clearing the conversation; under reduced motion the removal is immediate. A mid-fade screenshot was not captured; the before/after window state and the timer logic were verified.
- The temporary reasoning test session and its test turn were not added to the DeepDive workspace; the user's real session was left intact.

### Session continuity during testing

- The user's real session was never reset. Its last turn before these changes ended as `aborted / disposed` when the bridge was reloaded for the reasoning/session experiments; its history up to that point remains in the session log, and the next message can continue normally. This is a test-process side effect and the user should be told at handoff.

## 1. Bridge, preset and real tools

- The bridge bundle is installed from `packages/dsh-assistant` and enabled in the `desktop` profile. Toggling it off/on activates a new generation without restarting the Harness GUI.
- **First attempt, before mounting the preset:** the agent's request carried only 16 tools. The assistant correctly reported it had no `web_search` and no subagent helper. The session header said `agentPreset: "deepdive"`, but the preset's scoped plugins had not been composed; `setup` was only registering the persona and screen tools. This was a real bug in the first implementation.
- **Fix:** `setup` now calls `agentPresets.mount(agentCtx, AGENT_PRESET)` before installing the persona and screen tools. After reload the assistant listed: `annotate_screen`, `bash`, `create_worktree`, `edit`, `glob`, `grep`, `job_*`, `list_agents`, `list_mcp_resources`, `list_subagent_models`, `load_workspace_dependencies`, `look_at_screen`, `read`, `read_image`, `send_message`, `subagent`, `subagent_fork`, `team_*` (when available), `terminal_*`, `wait_agent`, `web_fetch`, `web_search`, `workflow`, `working_directory`, `write`. `ask_user_question`, plan mode, and presentation tools are absent by design.
- `web_search` test: "Use web_search to find one recent headline about rockets…" → tool executed and returned a short plain reply (first token ~2.6 s). `[qa]` activity marks showed `tool`/`web_search`.
- `web_fetch` test: `https://example.com` → "The page's main heading reads 'Example Domain'."; QA marks showed `fetch`/`web_fetch`.
- `subagent` test: "Use the subagent tool to ask one helper to compute 11 + 31…" → "The helper says 11 + 31 = 42."; QA marks showed `team` transitions from both the subagent tool and helper lifecycle events. The session log's tool call/result shapes (`name`, `callId`, `message.toolCallId`) were confirmed.

The session header for the fresh session includes `"agentPreset":"deepdive"`. The bridge stores it in `~/.config/deepdive/session.json`; a session without this preset is replaced by a fresh id (old context remains in Harness history). The pre-preset upgrade started a fresh context; the v0.2.1 change preserved the then-current user session and only added the workspace attachment and reasoning-off selection.

## 2. Screen capture

- A standalone helper test (`capture-screen.py /tmp/.../screen.png`) produced a 1920×1080 PNG in ~1.4 s. The compositor's direct `org.gnome.Shell.Screenshot` D-Bus method was denied (`Screenshot is not allowed`); `Screencast` on the same bus is allowed, which is why the helper uses it.
- **First look test, bug found:** `look_at_screen` returned a screenshot that still contained the cloud window and work bubble. The assistant even mentioned "recent DeepDive chat bubbles". The cause was a cloud `cloud:resize` message arriving after `capture_hide`; `placeCloud` saw the window hidden and called `showInactive()` to "restore" it. The capture is now clean.
- **Fix verified:** `placeCloud` no longer shows a hidden window while `captureHiddenState` is set. Second test log:
  `capture hide pet=true cloud=true ink=false` → … → `capture show pet=true cloud=true ink=false`, with the assistant's answer no longer mentioning overlay content. The DSH attachment for that turn (sha256 `d3623a…`) shows only the user's apps and no pet/cloud/ink pixels. The overlay is restored afterward.
- The capture helper records ~0.55 s of compositor output, stops it while its D-Bus connection is open, and extracts a frame. `ffprobe` reports 1920×1080. A full-screen capture taken **without** the hide handshake (QA helper direct) does include the overlay; this was used to verify the ink and layer ordering.
- The screenshot passed to the model lives in DSH's session attachment store as part of the tool result. The helper's temporary `.webm`/`.png` and temp directory are removed. There is no portal dialog on this GNOME desktop for the screencast; the helper uses no portal.
- Capture requires `python3` with Gio/GLib and `ffmpeg`/`ffprobe`; `DEEPDIVE_PYTHON` can override the Python path. No non-GNOME capture backend is included.

## 3. Guidance ink — real screens and real model calls

A controlled Chrome page (Starlight Notes QA, class `x11` for the pointer-hint test) contained three gold SVG stars, the word **LIGHTHOUSE**, an **Export card** button, **Share link**, and an **Export options** panel with PDF/PNG buttons. Unless noted, the user message was sent through the real overlay input (hover, focus, typing, Enter) and the assistant acted through its real tools.

| Request | What happened |
| --- | --- |
| "Circle the three gold stars on my screen." | `look_at_screen` → (in the final run the model also used `bash` + PIL to measure the screenshot) → one `annotate_screen` call with three circles at `(258.5, 328.5)`, `(448, 311.5)`, `(633.5, 333.5)`, radius 56. Screen capture showed three tight rings around the stars; reply "Circled all three gold stars for you." |
| "Find the word LIGHTHOUSE and mark it with a tight box around the word." (earlier test through the bridge client) | `annotate_screen` box at `(246, 490, 386×72)`; screen capture showed the box precisely around the word. |
| "What's this? Mark it." with pointer resting on the middle gold star (Chrome XWayland) | Pointer hint present: `Before moving to the whale to type, the user's pointer was last resting at screen pixel (450, 322)`. Assistant circled `(450, 316)` radius 54 and said "That's the middle gold star in the row of three above the featured note card." |
| Same request, earlier, with Chrome running native Wayland | Look result had **no** pointer hint; the assistant boxed the big white featured card instead, saying it was the LIGHTHOUSE card and inviting the user to point at a different element. |
| "How do I export the card? Show me step by step." | `annotate_screen` with two steps. First test labels covered controls; after adding target extents and outside-label placement, the final call used step 1 `(319, 670, 139×44, "Click Export card")` and step 2 `(1045, 526, 286×46, "Pick PDF or PNG")`. Badges pinned to the target corner; step text sat above the target; button labels stayed visible. Reply: a short numbered 1–2–3 list. |
| New message after marks | The existing circles/box disappeared when the next user message was sent (main's `clearInk()`), and the subsequent assistant mark call replaced the screen's guidance. |

Other ink observations:

- **Layer order:** a QA frame drew a large ring under the whale/cloud corner plus a label near the cloud. The whale painted over the ring (it did not cross the whale's body), the cloud painted over the ring's top, and the label showed in the transparent margin. `xwininfo` places the ink window at 0,0 1920×1080 and pet/cloud above; `moveTop()` on pet/cloud after showing ink keeps the reading layer on top. Electron logs an `_NET_RESTACK_WINDOW` atom-cache warning when `moveTop()` runs; it is non-fatal and the stacking was visually correct.
- The ink window is click-through (`setIgnoreMouseEvents(true)`), focusable false and skipped from the taskbar. It sits above ordinary apps because it is always-on-top. Clicking a button under ink was not separately tested, but no annotation layer accepts pointer events by construction and by Electron's click-through setting.
- `prefers-reduced-motion` skips the JS draw-in/pop animations; CSS handles the rest.
- The ink window is hidden during a screen capture and restored after; the capture did not contain marks in the verified runs.

## 4. Work animations — real events and visual samples

Real QA log extracts (pet/cloud marks):

- **Thinking / analysis / tool:** a look request produced `activity thinking` at turn start, `analysis` during reasoning, `tool` with `tool: "look_at_screen"`, then `analysis` after the tool result, and `idle` at the end. The same pattern appeared for annotate and web requests. The reasoning-driven `analysis` marks above were captured while reasoning was enabled; after the v0.2.1 default of `reasoningEffort: "off"` the reasoning stream is absent in default runs (v0.3.0 keeps that default but lets the user select another effort), while post-tool `analysis` still fires for tool results.
- **Web search:** `{"kind":"web_search","tool":"web_search"}` during the web_search test.
- **Fetch:** `{"kind":"fetch","tool":"web_fetch"}` during the web_fetch test.
- **Team:** `{"kind":"team"}` was emitted when the subagent tool ran and when helper lifecycle events fired; `wait_agent` also counts as team. The helper prompt produced repeated team/analysis transitions consistent with spawning, waiting and finishing a helper.
- **Idle:** every run ended with `{"kind":"idle"}` before the final `status idle`.

Visual checks:

- All six work bubbles were captured through the overlay's QA activity cycle (`SIGWINCH`): Thinking, Analyzing, Using a tool (bash), Searching the web, Fetching a page, Helpers on it (2 helpers). The sheet is [docs/media/activity-scenes.png](media/activity-scenes.png). The bubble grows the cloud window by about 58 px and is measured into the window height.
- The pet's team state shows two mini `<dd-whale>` helpers peeking from behind the main whale, plus a hover posture. The state clears when activity ends. Captured in [docs/media/overlay-dark.png](media/overlay-dark.png) (team sample staged by QA; window captures composited over a gradient).
- Real state transitions were also observed in screenshots: during the failed first final prompt, the cloud window showed the "Analyzing" bubble while the assistant was reading screenshot crops; that capture included the work bubble, cloud message and input cloud. The bubble disappeared once text arrived and reappeared during later tool steps in logs.
- **Not directly measured:** exact animation frame rate and CPU cost. The overlay runs with software rendering on this host; scenes use CSS transform/opacity animations and no SVG filters. Idle CPU was not benchmarked.

## 5. Overlay / input regression checks

- Hover → focus → type → Enter was exercised in the final real-input runs. QA marks showed `hover true`, `focusPet requested`, `input-focus true`, `focusPrompt active:true`; after the assistant's `look_at_screen`, `capture hide` / `capture show` and then hover/input focus were restored in the log. After capture, the input cloud may fold because the window loses focus; moving the pointer back wakes it.
- The previous v0 checks remain valid: fly-by hover does not grab focus because focus requires a real pointer move plus dwell; Escape folds the input and releases the window's keyboard focus; clicking the whale pokes it; the cloud window is click-through; a new session clears the in-memory clouds.
- Cloud history is now in-memory and ephemeral. Earlier in v0.2 a fresh demo (`Circle the three gold stars…`, then the step-by-step export prompt) was shown and then persisted in the cloud cache; that persistence was removed in v0.2.1. The durable copy of the conversation is the Harness session in the DeepDive workspace.

## 6. Known gaps / not verified here

- Native Wayland pointer hint (see above): the XWayland cursor position can be stale. The assistant falls back to the screenshot and may ask for clarification. The pointer hint is not a general global pointer API.
- Non-GNOME capture backends, portal fallback, multi-monitor/fractional scaling. Capture and ink assume the single primary display at scale 1; the current implementation captured the full desktop and mapped it onto the primary display bounds.
- Click-through under ink was not exercised with a real click on an underlying control; it follows from `setIgnoreMouseEvents(true)` on both cloud and ink windows.
- The custom preset has no compaction/context-management group. Long conversations with repeated screenshots may need a fresh session. No automated tests beyond syntax checks; bridge/QA checks are manual.
- No input control (mouse/keyboard injection), no continuous Skydive-style handover, no voice, no long-term memory store.
- Harness sidebar visibility was verified through the workspace registry (`workspace.json` / `workspaceRegistry`), not by clicking through the running client. A refresh or workspace switch may be needed for an already-open sidebar to show the new DeepDive workspace. Only the current bridge session is attached; old DeepDive QA sessions are not.
- Creating a fresh session and its workspace attachment was not exercised end-to-end in this round (the existing user session and the isolated reasoning test session covered resume/attach and request paths respectively). The create path calls the same `attachHarnessWorkspace` after `agents.create` and flushes the header first.
- The user's previous in-flight DeepDive turn ended `aborted / disposed` while the bridge was being reloaded; no final reply was saved for that turn. The rest of the user's session is intact. This is a test-process side effect, not a product behavior.
- **Model picker limits in v0.3.0.** The sheet offers every route the active Harness providers list (two providers and 32 models on this profile) and does not test-generate a model before offering it; a listed route that lacks usable credentials/credit can still fail at reply time. The native select has no search, so the 30-model opencode-go group is scrolled. Provider display names come from `llm.listProviders()`. Changing provider/model or effort while a live turn is running was not exercised through the UI; the bridge's 409 guard and the sheet's disabled state implement it.
- **Stop end-to-end.** The Stop button and `/cancel` request were exercised in a QA busy state, not against a long live generation. The cancellation semantics of `agent.cancel` are relied on from the bridge's existing cancel route; helper jobs already started may settle after the turn.
- **Sheet closing via Escape** was implemented but not exercised with injected input; the close × and window-blur paths were observed.
- The work bubble transition "hide on token, re-show on later activity" is implemented and logged; no standalone snapshot was taken of the exact token-boundary frame.
- Markdown softening is display-only and deliberately simple (paired `**`/`__`, inline backticks, `[label](http…)`). Unpaired markers may show during streaming or in unusual prose.
- GNOME 50 shows an "app is ready" system notification when the overlay is launched from a terminal without an activation token; it is a GNOME/Electron quirk, not generated by DeepDive, and was dismissed before the final demo captures.
- Hero composite `docs/media/overlay-dark.png` is staged window captures on a gradient wallpaper, not a live full-desktop screenshot; the guidance images are real desktops of the controlled test page. `guidance-stars.png` and `guidance-steps.png` use the synthetic Starlight Notes page; the step image is cropped to exclude the cloud text. `activity-scenes.png` uses QA-sampled work bubbles. No screenshots of the user's other apps are included in the repository.

## Reproduce the core checks

```sh
# From the repository root, with DSH running, the bundle enabled and the overlay launched:
pnpm test
pnpm smoke "Who are you?"

# With the overlay running under the QA environment:
DEEPDIVE_QA=1 DEEPDIVE_QA_DIR=/tmp/dd-qa pnpm overlay
# real pointer/keyboard flow through the virtual devices:
printf 'move 1726 932\nsleep 1.1\ntype Circle the three gold stars.\nsleep 0.2\nkey ENTER\nsleep 15\n' | python3 tools/qa-input.py
# QA-only signals (not available in a normal launch):
kill -USR1 "$main_pid"   # capture pet/cloud/ink window images to /tmp/dd-qa
kill -USR2 "$main_pid"   # cursor probe → cursor.json
kill -HUP  "$main_pid"   # draw a sample ink sheet
kill -WINCH "$main_pid"  # cycle the six activity samples
kill -URG  "$main_pid"   # clear ink
```

`tools/qa-input.py` creates and removes virtual input devices; it is a QA tool, not part of the overlay's runtime.
