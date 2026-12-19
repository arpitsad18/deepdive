# DeepDive

**A personal desktop companion for DeepSeek Harness, starring a living DeepSeek whale.**

DeepDive is a small, always-on overlay that sits in the corner of your desktop. The whale idles there, wakes when you hover, opens a cloud-shaped input, and answers in cloud boxes that stream in token by token. It can also look at your screen, draw guidance onto your apps, and show what it is doing while it works.

Replies are **transient**: a finished cloud exchange fades away after about 30 seconds. The durable conversation — and any session created with DeepDive — appears in DeepSeek Harness under the **DeepDive** workspace. The desktop Assistant starts with **reasoning disabled** so it answers quickly; the sliders in the input cloud let you change the model and reasoning effort, and a Stop button cancels a reply in progress.

## Companion controls

Right-click the whale to open the companion menu. Update both the overlay and the Harness plugin, then restart Harness. Configure [DeepSeek Official](https://api-docs.deepseek.com/quick_start/pricing) and [OpenCode Go](https://opencode.ai/docs/console/go/) in Harness. The model picker keeps the current provider first and prioritizes those two when Harness lists them. Keys stay in Harness.

- **Explain my screen** and **Guide me step by step** prepare editable requests. Press Enter to send. The assistant can inspect the primary display on demand.
- **Use local OCR** works with text-only models such as DeepSeek V4 Pro. Install Tesseract on the Harness host. Set `DEEPDIVE_OCR_LANG` there for languages other than English. For new turns the screen tool returns up to 300 recognized words and their pixel centers instead of attaching a screenshot. Visible text may include private information and goes to the provider. Earlier images remain in session history. OCR can miss icons and small text.
- **Move pointer to first highlight** moves to a box, circle, arrow tip or step from the latest annotation batch within 30 seconds. Requires Linux X11, xdotool and the primary display at the desktop origin. Check the location and click yourself.
- **Save a preference** stores up to 600 characters in the overlay user data directory in plaintext. Every new prompt includes it. **Forget preference** stops future inclusion and leaves previous messages in Harness history.
- **Dictate a message** records eight seconds locally with ALSA `arecord`. Install whisper.cpp with `whisper-cli` on PATH and set `DEEPDIVE_WHISPER_MODEL` to the model file before starting the overlay. Review the transcript before sending. **Read last reply aloud** uses `espeak-ng`. Reopen the menu to cancel recording or speech.
- **Drop a text file** onto the whale to review it in the draft. TXT, Markdown, CSV, JSON and log files are supported. The total prompt including preferences must fit 8,000 characters.

![Conversation preview](docs/media/compact-chat.png)

![Compact whale expressions](docs/media/compact-whale.png)

The whale now uses a 120 × 120 desktop area. From left to right, the rows show idle, hover and listening, then sleepy, happy and thinking, then replying, error and poked. Open [the interactive preview](apps/overlay/src/mascot/preview.html) locally to see the motion.

Earlier overlay captures on [dark](docs/media/overlay-dark.png) and [light](docs/media/overlay-light.png) desktops show the previous, larger design.

## What works now

- **Always-on animated whale** — an original 2.5D DeepSeek whale that floats, blinks, tracks your cursor, and has distinct `idle`, `sleepy`, `hover`, `listening`, `thinking`, `replying`, `happy`, `error`, and `poked` states.
- **Hover → type → Enter** — move the pointer onto the whale; a cloud input opens above it and takes the caret after a short dwell. Type and press **Enter**. A fly-by hover does not steal the keyboard, and a window that appears under a resting pointer does not grab focus.
- **Streamed cloud replies** — answers arrive as soft cloud boxes using real token deltas from DeepSeek Harness, not a post-hoc typing effect.
- **Replies fade away** — completed clouds stay readable for 30 seconds, then fade in sequence over 1.25 seconds and the cloud window hides. New assistant activity cancels the timer; only the newest two exchanges are ever shown. The overlay keeps nothing in localStorage and does not restore old clouds after a restart.
- **Sessions in Harness** — the bridge registers a **DeepDive** workspace in Harness and attaches its Assistant session, so the current conversation appears in the Harness session sidebar under its generated title. New sessions are attached when created. The overlay keeps one persistent Assistant session at a time; the workspace is the place to browse the durable history.
- **Model & effort, in your hand** — click the sliders beside the input to open a compact **Model & effort** sheet. It lists every model Harness currently offers (grouped by provider) and only the reasoning efforts that model supports. Choose a model, then Off / Low / High / Max or that provider's own options. The choice applies to DeepDive only, takes effect on the next reply, and is remembered across overlay and Harness restarts. The starting default is the profile's route with reasoning `off`; the sheet can change it.
- **Stop when you want** — while the Assistant is thinking or streaming, the ↵ hint in the input cloud becomes a rose Stop button. Click it to cancel the current turn and clear any queued prompts. The stopped turn is marked aborted in the session; the overlay and conversation stay open, and you can send your next message right away. Right-click → **Quit DeepDive** still closes the overlay itself.
- **It can see your screen** — ask "What's this?", "Find the word…", "Circle the stars", or "How do I do this?" and the assistant calls `look_at_screen`. DeepDive hides itself for the instant of capture, takes a clean screenshot, and hands it to the assistant. Nothing is clicked or typed in your apps.
- **It can draw on your screen** — `annotate_screen` places tight circles, boxes, underlines, arrows, labels, and numbered step badges directly over your apps. Marks last until you send a new message, replace them, or ask for a clear. Step labels move outside the target control so buttons stay readable.
- **"What's this?" points at what you were on** — before you move to the whale, DeepDive remembers where your pointer was resting and passes that position to `look_at_screen` as a hint. It works when the pointer rested over an X11/XWayland window (verified); over native Wayland windows Electron's X11 cursor position can be stale, so the assistant falls back to the screenshot and may ask what you meant.
- **Six distinct work animations** — while the assistant works, a compact animated work bubble appears under the latest cloud, above the thought trail. **Thinking**, **analyzing**, **tool call**, **web search**, **page fetch**, and **helpers on it** each have their own moving scene, label, and live sub-label. When helpers are involved, two mini whales peek out from behind the main whale. When reasoning is off, the analyzing state mainly marks the assistant reading returned tool results; with reasoning enabled it also follows the reasoning stream. It still has its own scene.
- **It has real tools** — a bundled `deepdive` agent preset gives this assistant `web_search`, `web_fetch`, file and shell tools, and helper agents (`subagent`, `subagent_fork`, `workflow`). The assistant is not a mock, and it does not pretend to browse or delegate when it has not.
- **Quiet by design** — reply clouds and the ink layer are click-through; only the small whale/input window accepts pointer input. Voice runs only when requested.

![Guidance on a demo page](docs/media/guidance-stars.png)

<sub>Real overlay capture during the demo: three tight circles drawn by the assistant, with the user note and reply in the cloud window.</sub>

More examples: [step-by-step guidance](docs/media/guidance-steps.png) · [the six work bubbles](docs/media/activity-scenes.png).

## Run it

Prerequisites: Linux with GNOME (XWayland on a Wayland session is expected), Node.js 22.12+, pnpm, and a running, signed-in DeepSeek Harness desktop app. For screen capture on GNOME you also need the compositor's `org.gnome.Shell.Screencast` D-Bus interface (present on this desktop), Python 3 with PyGObject/Gio, and `ffmpeg`/`ffprobe`. The overlay itself is not packaged or auto-started yet.

1. **Install or update the bridge bundle** in the Harness profile that is signed in:

   ```sh
   dsh plugin --profile desktop add "$PWD/packages/dsh-assistant"
   ```

   (Or use **Plugins → Add plugin** in DeepSeek Harness and point it at `packages/dsh-assistant`; if an older copy is already installed, toggle it off and on or restart Harness.) The bundle's `cordis.patch.yml` inserts the Host bridge and declares the `deepdive` agent preset. If you are upgrading from the first pre-preset build, the bridge starts a fresh Assistant session once because the old session had no preset; that old session remains in Harness history. Later updates keep your session. The bridge also creates a **DeepDive** workspace in Harness and attaches the current session to it so the conversation is visible in the session sidebar. If the sidebar was already open, refresh Harness once or switch away and back.

2. **Install overlay dependencies and launch:**

   ```sh
   pnpm install
   pnpm overlay
   ```

   The overlay connects to the bridge through `~/.config/deepdive/bridge.json` and reconnects on its own if Harness restarts. The start script runs Electron on XWayland with software rendering; those flags are intentional on this desktop class (see [Architecture](docs/ARCHITECTURE.md) for why). On some GNOME launches you may see a system "app is ready" notification; dismiss it with its × — it is not part of DeepDive.

3. **Use it:**

   - Hover the whale, pause for a beat, type, and hit **Enter**.
   - **Shift+Enter** inserts a newline; **Esc** folds the input away and returns the keyboard.
   - Click the **sliders** beside the input to open **Model & effort**. Pick a model and an effort; changes apply to DeepDive only and take effect on the next reply. **Esc** or the small × closes the sheet.
   - While the Assistant is working, the ↵ hint changes to the rose **Stop** button. Click it to end the current reply and drop queued messages. The cloud shows a stopped note, then fades as usual.
   - Click the whale for a little squish; right-click it for **Quit DeepDive**.
   - Ask screen questions naturally:
     - "Circle the three gold stars on my screen."
     - "Find the word LIGHTHOUSE and box it."
     - "What's this?" (while your pointer was resting on the thing)
     - "How do I export this card? Show me step by step."
   - Old marks clear when you send a new message. To clear them without sending, ask "clear the marks"; the assistant calls `annotate_screen` in clear mode.
   - Finished cloud replies fade after roughly 30 seconds. To revisit them, open the **DeepDive** workspace in Harness and select the conversation; its full history lives there.

To check the bridge without the UI:

```sh
pnpm smoke "Who are you?"
```

This opens the event stream, sends one prompt, prints token deltas as they arrive, and exits non-zero if no reply is produced.

## How it is put together

```text
DeepSeek Harness Host
  @local/deepdive-assistant  (Host plugin, packages/dsh-assistant)
    ├─ persistent Assistant session, deepdive agent preset, reasoning off
    │    web_search · web_fetch · file/shell tools · helper agents
    │    + scoped look_at_screen / annotate_screen tools
    ├─ DeepDive workspace registration → session visible in Harness sidebar
    ├─ clean screen capture helper (GNOME compositor screencast → PNG)
    └─ authenticated loopback SSE + POST  (127.0.0.1, per-launch token)
                 │
                 ▼
Electron overlay (XWayland, software-rendered)
  ├─ pet window   360×216, interactive: whale + hover input + mini helpers
  ├─ cloud window 430×auto, click-through: ephemeral replies + work bubble
  ├─ ink window   full primary display, click-through: white-halo blue marks
```

The screen pipeline is on-demand and read-only: `look_at_screen` asks the overlay to hide its three windows, waits for an acknowledgement, takes one clean compositor frame, restores the overlay, and returns the screenshot as a tool result with pixel dimensions. In image mode the image is attached to the Assistant session (DeepSeek Harness owns that attachment store); the temporary recording and PNG files are removed. The pointer hint is read from the overlay's cursor polling and included only as a hint in the tool result. The full protocol, lifecycle, focus choreography, window layering and capture handshake are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The mascot's API and art notes are in [apps/overlay/src/mascot/README.md](apps/overlay/src/mascot/README.md).

Repository layout:

```text
apps/overlay/                 Electron overlay
  main.mjs                    windows, ink + capture choreography, focus, cursor relay
  preload.cjs                 narrow contextBridge API
  src/pet/                    hover input + whale state machine + helper whales
  src/clouds/                 ephemeral cloud replies + work bubble scenes
  src/ink/                    on-screen annotation ink renderer
  src/mascot/                 <dd-whale> SVG mascot + animation rig
  assets/fonts/               DM Sans (OFL), bundled locally
packages/dsh-assistant/       DeepSeek Harness Host bundle (bridge, preset, screen tools)
  index.js                    bridge + tools + activity tracking
  capture-screen.py           GNOME compositor capture helper (PyGObject + ffmpeg)
  cordis.patch.yml            bridge row + deepdive agent preset
tools/bridge-smoke.mjs        bridge smoke test
tools/qa-input.py             dev-only Linux uinput helper used for real-input checks
docs/                         architecture, verification notes, media
```

### Configuration and local files

| Path | Purpose |
| --- | --- |
| `~/.config/deepdive/bridge.json` | Bridge port, bearer token, pid, session id. Created `0600`; removed when the plugin unloads. |
| `~/.config/deepdive/session.json` | Stable Assistant session id **and its agent preset** (`deepdive`). A missing or older preset starts a fresh session next launch; the new session is attached to the DeepDive workspace. |
| `~/.config/deepdive/selection.json` | DeepDive's chosen provider, model, and reasoning effort, written `0600` by the **Model & effort** sheet. Takes precedence over the default profile route; removing it returns to the default route with reasoning `off` next launch. |
| `~/.config/deepdive/overlay/` | Electron `userData` (window/renderer state). Cloud history is in memory only and is not restored after a restart. |
| `~/.local/share/deepdive/workspace/` | Working directory recorded on the Assistant session; the preset's file/shell tools run here. It is registered in Harness as the **DeepDive** workspace. |
| DeepSeek Harness session store | The durable conversation log, generated session titles, workspace membership, and any screenshots the assistant inspected. DeepDive does not duplicate them. |

Environment overrides used by both halves for tests: `DEEPDIVE_CONFIG_DIR`, `DEEPDIVE_DATA_DIR`. `DEEPDIVE_QA=1` (plus `DEEPDIVE_QA_DIR`) arms the overlay's dev-only signals: `SIGUSR1` window captures, `SIGUSR2` cursor probe, `SIGHUP` sample ink, `SIGWINCH` activity samples, `SIGURG` clear ink. `DEEPDIVE_PYTHON` overrides the Python executable used by the capture helper.

## Verified

End-to-end checks on the target desktop (Ubuntu, GNOME 50, Wayland + XWayland, 1920×1080) confirmed:

- Real hover → focus → typing → Enter; streamed replies; and a persisted Assistant session that remembers earlier turns.
- **Reasoning is off by default for the bridge agent.** On an isolated test session the model request carried `reasoningEffort: "off"` (the profile default is `max`), the assistant message contained only a `text` block, and the first token arrived in about 1 s (earlier reasoning-on runs took roughly 3–4 s for this assistant). After reloading, the user's resumed session recorded `model/selection` with `reasoningEffort: "off"`. That remains the default; the **Model & effort** sheet can override it per DeepDive.
- **Sessions are visible in Harness.** The Harness workspace registry (the source of the session sidebar) now contains a **DeepDive** workspace at `~/.local/share/deepdive/workspace` with the current live Assistant session attached. Before this change there was no workspace record for that path, which is why DeepDive conversations were missing from Harness. New sessions are attached in the same way when created.
- **Model and effort are selectable and persisted.** The bridge builds its choices from the live Harness catalog (`llm.listProviders()` / `listModels()` / `resolveModelInfo()`), so the sheet shows the providers and per-model effort sets Harness actually advertises. The **Model & effort** sheet rendered in the pet window, opened from the sliders button, and showed the current selection. Changing the model through the sheet wrote `~/.config/deepdive/selection.json`, updated the bridge's `/health`, and appended a `model/selection` event to the session; changing the effort row between High and Max did the same. A direct call with an invalid effort (`banana`) was refused with a clear error. The sheet disables its controls while a reply is in progress.
- **Stop is wired to the bridge cancel path.** With the pet in a QA busy state, the input-cloud ↵ hint was replaced by the rose Stop button; clicking it produced the QA `stop` marks (cancelling, then `ok: true`) and called the existing `/cancel` endpoint. The bridge's cancel path marks the current run cancelled, clears queued prompts, and calls `agent.cancel({ kind: 'user' })`. A long, currently-running turn was not separately cancelled through the new button in this pass; that live path is noted under gaps.
- **Replies fade.** A finished cloud exchange stayed visible for the 30 s reading window, then the cloud window went to `IsUnMapped`; it is not restored from an old overlay session. The generated cloud cache key is no longer read or written.
- `look_at_screen` hides the overlay, captures the real app cleanly (the overlay and its input cloud are not in the screenshot), and restores the windows afterward. A race where the cloud window re-showed during capture on an activity resize was found and fixed.
- The assistant circled all three gold stars on a controlled screen, drew a tight box around the word **LIGHTHOUSE**, and placed numbered step badges on **Export card** and the export format row with labels outside the buttons. It annotated only after reading the actual screenshot.
- The "What's this?" hint: with the pointer resting on the middle gold star of an XWayland Chrome window, the tool result carried `pointer (450, 322)` and the assistant circled that star. The same hint was absent when the target window was native Wayland — that limitation is documented above.
- The six work states were verified both visually (QA samples) and from real tool events: `web_search`, `web_fetch`, `subagent`, and `workflow` map to their specific scenes; post-tool reading maps to analyzing; the run start maps to thinking. Reasoning-block analysis still works when reasoning is enabled, but the desktop Assistant now runs with reasoning off. The work bubble disappears as soon as reply text arrives and returns when a later tool step starts.
- The ink layer sits **below** the whale and clouds and **above** normal apps; it is click-through, and a new user message clears it. Step labels sit outside their target controls; badges pin to the target corner.
- `pnpm test` passes (syntax checks for all renderer/main modules and both Python helpers).

Details and the exact checks are in [docs/VERIFICATION.md](docs/VERIFICATION.md). The Windows/macOS path, native Wayland overlays, and an auto-start installer are not verified here.

## Not in this slice

- **Pointer movement only.** The handover menu leaves clicks, typing, scrolling and dragging to you.
- **No continuous screen streaming or Skydive handover.** Inspection happens only when the assistant calls `look_at_screen`; there is no live loop.
- **No overlay session picker or reset button yet.** DeepDive keeps one persistent Assistant session; to start a fresh one, stop Harness and delete `~/.config/deepdive/session.json` (the old session stays in Harness history). New sessions attach to the DeepDive workspace automatically.
- **No fade-timing control.** The cloud fade window is a fixed 30 s after a finished reply; the sheet controls the model and reasoning effort, not how long replies stay. There is also no settings file for the fade.
- **Model choices are whatever the active Harness providers advertise.** The sheet never invents a route and does not test-generate a model before offering it; a provider or model that is listed but not usable (for example, missing credentials or credit) will fail at reply time like any Harness call. The sheet skips providers that cannot list models. If a saved model disappears, opening the sheet falls back to a listed model/effort and saves that fallback.
- **No pointer hint over native Wayland apps.** It works over XWayland windows, as described above.
- **No GNOME-portal fallback for screen capture yet.** The helper uses GNOME Shell's compositor screencast interface; other desktops or portals would need a different backend.
- **No automatic start at login or packaging.** Launch with `pnpm overlay`; Harness must be running with the bundle enabled.
- **No approval prompts for tool calls.** The assistant's approval policy is `never`; it can use its web, file, shell, helper, and screen tools as needed for your request. It is a personal assistant with real access, not a sandboxed toy.
- **No Markdown renderer.** The persona asks for plain text; display-side softening removes `**bold**`/backtick markers and turns Markdown links into plain `label (url)` for readability, but the cloud is still plain text.

## Credits, license, and disclaimer

DeepDive is independent, fan-made work, **not affiliated with or endorsed by DeepSeek**. DeepSeek and the whale mark belong to their respective owners. The whale mascot is an original illustration that echoes the mark's curled silhouette, lifted fluke, white belly crescent, and brand blue. See [NOTICE.md](NOTICE.md). The project is MIT-licensed; DM Sans is bundled under the SIL Open Font License (`apps/overlay/assets/fonts/OFL.txt`).
