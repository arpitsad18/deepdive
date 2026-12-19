# DeepDive

**A personal desktop companion for DeepSeek Harness, starring a living DeepSeek whale.**

DeepDive is a small, always-on overlay that sits in the corner of your desktop. The whale idles there, wakes when you hover, opens a cloud-shaped input, and answers in cloud boxes that stream in token by token. It can also look at your screen, draw guidance onto your apps, and show what it is doing while it works.

Replies are **transient**: a finished cloud exchange fades away after about 30 seconds. The durable conversation — and any session created with DeepDive — appears in DeepSeek Harness under the **DeepDive** workspace. The desktop Assistant runs with **reasoning disabled** so it answers quickly.

This is the **personal-assistant slice with eyes and hands-free guidance**: the mascot, the hover input, streamed replies, on-screen inspection and annotation, and six distinct work animations. Screen *control* (moving your mouse and typing for you) and the Skydive-style live handover are deliberately parked for later.

![DeepDive overlay windows with helpers at work, composited over a dark gradient desktop](docs/media/overlay-dark.png)

<sub>Actual overlay window captures composited over a sample gradient desktop; the team state was staged through the overlay's QA hook. See also the [light version](docs/media/overlay-light.png) and the [mascot state sheet](apps/overlay/src/mascot/shots/state-sheet-dark.png).</sub>

## What works now

- **Always-on animated whale** — an original 2.5D DeepSeek whale that floats, blinks, tracks your cursor, and has distinct `idle`, `sleepy`, `hover`, `listening`, `thinking`, `replying`, `happy`, `error`, and `poked` states.
- **Hover → type → Enter** — move the pointer onto the whale; a cloud input opens above it and takes the caret after a short dwell. Type and press **Enter**. A fly-by hover does not steal the keyboard, and a window that appears under a resting pointer does not grab focus.
- **Streamed cloud replies** — answers arrive as soft cloud boxes using real token deltas from DeepSeek Harness, not a post-hoc typing effect.
- **Replies fade away** — completed clouds stay readable for 30 seconds, then dissolve over about a second and the cloud window hides. New assistant activity cancels the timer; only the newest two exchanges are ever shown. The overlay keeps nothing in localStorage and does not restore old clouds after a restart.
- **Sessions in Harness** — the bridge registers a **DeepDive** workspace in Harness and attaches its Assistant session, so the current conversation appears in the Harness session sidebar under its generated title. New sessions are attached when created. The overlay keeps one persistent Assistant session at a time; the workspace is the place to browse the durable history.
- **Quick replies, no reasoning pass** — the bridge overrides the profile's reasoning effort for this agent with `off`. The Assistant answers without a hidden reasoning stream; tool calls and their work animations are unchanged. Other Harness sessions keep their own reasoning settings.
- **It can see your screen** — ask "What's this?", "Find the word…", "Circle the stars", or "How do I do this?" and the assistant calls `look_at_screen`. DeepDive hides itself for the instant of capture, takes a clean screenshot, and hands it to the assistant. Nothing is clicked or typed in your apps.
- **It can draw on your screen** — `annotate_screen` places tight circles, boxes, underlines, arrows, labels, and numbered step badges directly over your apps. Marks last until you send a new message, replace them, or ask for a clear. Step labels move outside the target control so buttons stay readable.
- **"What's this?" points at what you were on** — before you move to the whale, DeepDive remembers where your pointer was resting and passes that position to `look_at_screen` as a hint. It works when the pointer rested over an X11/XWayland window (verified); over native Wayland windows Electron's X11 cursor position can be stale, so the assistant falls back to the screenshot and may ask what you meant.
- **Six distinct work animations** — while the assistant works, a compact animated work bubble appears under the latest cloud, above the thought trail. **Thinking**, **analyzing**, **tool call**, **web search**, **page fetch**, and **helpers on it** each have their own moving scene, label, and live sub-label. When helpers are involved, two mini whales peek out from behind the main whale. With reasoning off, the analyzing state mainly marks the assistant reading returned tool results; it still has its own scene.
- **It has real tools** — a bundled `deepdive` agent preset gives this assistant `web_search`, `web_fetch`, file and shell tools, and helper agents (`subagent`, `subagent_fork`, `workflow`). The assistant is not a mock, and it does not pretend to browse or delegate when it has not.
- **Quiet by design** — reply clouds and the ink layer are click-through; only the small whale/input window accepts pointer input. No TTS, no audio, no telemetry.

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
  ├─ pet window   360×320, interactive: whale + hover input + mini helpers
  ├─ cloud window 430×auto, click-through: ephemeral replies + work bubble
  ├─ ink window   full primary display, click-through: white-halo blue marks
```

The screen pipeline is on-demand and read-only: `look_at_screen` asks the overlay to hide its three windows, waits for an acknowledgement, takes one clean compositor frame, restores the overlay, and returns the screenshot as a tool result with pixel dimensions. The image is attached to the Assistant session (DeepSeek Harness owns that attachment store); the temporary recording and PNG files are removed. The pointer hint is read from the overlay's cursor polling and included only as a hint in the tool result. The full protocol, lifecycle, focus choreography, window layering and capture handshake are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The mascot's API and art notes are in [apps/overlay/src/mascot/README.md](apps/overlay/src/mascot/README.md).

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
| `~/.config/deepdive/overlay/` | Electron `userData` (window/renderer state). Cloud history is in memory only and is not restored after a restart. |
| `~/.local/share/deepdive/workspace/` | Working directory recorded on the Assistant session; the preset's file/shell tools run here. It is registered in Harness as the **DeepDive** workspace. |
| DeepSeek Harness session store | The durable conversation log, generated session titles, workspace membership, and any screenshots the assistant inspected. DeepDive does not duplicate them. |

Environment overrides used by both halves for tests: `DEEPDIVE_CONFIG_DIR`, `DEEPDIVE_DATA_DIR`. `DEEPDIVE_QA=1` (plus `DEEPDIVE_QA_DIR`) arms the overlay's dev-only signals: `SIGUSR1` window captures, `SIGUSR2` cursor probe, `SIGHUP` sample ink, `SIGWINCH` activity samples, `SIGURG` clear ink. `DEEPDIVE_PYTHON` overrides the Python executable used by the capture helper.

## Verified

End-to-end checks on the target desktop (Ubuntu, GNOME 50, Wayland + XWayland, 1920×1080) confirmed:

- Real hover → focus → typing → Enter; streamed replies; and a persisted Assistant session that remembers earlier turns.
- **Reasoning is off for the bridge agent.** On an isolated test session the model request carried `reasoningEffort: "off"` (the profile default is `max`), the assistant message contained only a `text` block, and the first token arrived in about 1 s (earlier reasoning-on runs took roughly 3–4 s for this assistant). After reloading, the user's resumed session recorded `model/selection` with `reasoningEffort: "off"`.
- **Sessions are visible in Harness.** The Harness workspace registry (the source of the session sidebar) now contains a **DeepDive** workspace at `~/.local/share/deepdive/workspace` with the current live Assistant session attached. Before this change there was no workspace record for that path, which is why DeepDive conversations were missing from Harness. New sessions are attached in the same way when created.
- **Replies fade.** A finished cloud exchange stayed visible for the 30 s reading window, then the cloud window went to `IsUnMapped`; it is not restored from an old overlay session. The generated cloud cache key is no longer read or written.
- `look_at_screen` hides the overlay, captures the real app cleanly (the overlay and its input cloud are not in the screenshot), and restores the windows afterward. A race where the cloud window re-showed during capture on an activity resize was found and fixed.
- The assistant circled all three gold stars on a controlled screen, drew a tight box around the word **LIGHTHOUSE**, and placed numbered step badges on **Export card** and the export format row with labels outside the buttons. It annotated only after reading the actual screenshot.
- The "What's this?" hint: with the pointer resting on the middle gold star of an XWayland Chrome window, the tool result carried `pointer (450, 322)` and the assistant circled that star. The same hint was absent when the target window was native Wayland — that limitation is documented above.
- The six work states were verified both visually (QA samples) and from real tool events: `web_search`, `web_fetch`, `subagent`, and `workflow` map to their specific scenes; post-tool reading maps to analyzing; the run start maps to thinking. Reasoning-block analysis still works when reasoning is enabled, but the desktop Assistant now runs with reasoning off. The work bubble disappears as soon as reply text arrives and returns when a later tool step starts.
- The ink layer sits **below** the whale and clouds and **above** normal apps; it is click-through, and a new user message clears it. Step labels sit outside their target controls; badges pin to the target corner.
- `pnpm test` passes (syntax checks for all renderer/main modules and both Python helpers).

Details and the exact checks are in [docs/VERIFICATION.md](docs/VERIFICATION.md). The Windows/macOS path, native Wayland overlays, and an auto-start installer are not verified here.

## Not in this slice

- **No screen control.** DeepDive never clicks, types, scrolls, or drags in your apps. Guidance is visual only.
- **No continuous screen streaming or Skydive handover.** Inspection happens only when the assistant calls `look_at_screen`; there is no live loop.
- **No long-term memory layer yet.** The DSH session persists and is visible in Harness, but there is no profile/facts store or recall injection.
- **No overlay session picker or reset button yet.** DeepDive keeps one persistent Assistant session; to start a fresh one, stop Harness and delete `~/.config/deepdive/session.json` (the old session stays in Harness history). New sessions attach to the DeepDive workspace automatically.
- **No UI controls for reasoning or fade timing.** Reasoning is off for this agent by default (the bridge accepts an optional `reasoningEffort` plugin config if you deliberately want it back), and the fade window is a fixed 30 s. The overlay does not offer settings for either.
- **No voice.** No local STT or TTS; the input is typed.
- **No pointer hint over native Wayland apps.** It works over XWayland windows, as described above.
- **No GNOME-portal fallback for screen capture yet.** The helper uses GNOME Shell's compositor screencast interface; other desktops or portals would need a different backend.
- **No automatic start at login or packaging.** Launch with `pnpm overlay`; Harness must be running with the bundle enabled.
- **No approval prompts for tool calls.** The assistant's approval policy is `never`; it can use its web, file, shell, helper, and screen tools as needed for your request. It is a personal assistant with real access, not a sandboxed toy.
- **No Markdown renderer.** The persona asks for plain text; display-side softening removes `**bold**`/backtick markers and turns Markdown links into plain `label (url)` for readability, but the cloud is still plain text.

## Credits, license, and disclaimer

DeepDive is independent, fan-made work, **not affiliated with or endorsed by DeepSeek**. DeepSeek and the whale mark belong to their respective owners. The whale mascot is an original illustration that echoes the mark's curled silhouette, lifted fluke, white belly crescent, and brand blue. See [NOTICE.md](NOTICE.md). The project is MIT-licensed; DM Sans is bundled under the SIL Open Font License (`apps/overlay/assets/fonts/OFL.txt`).
