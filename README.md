# DeepDive

**A personal desktop companion for DeepSeek Harness, starring a living DeepSeek whale.**

DeepDive is a small, always-on overlay that sits in the corner of your desktop. The whale idles there, wakes when you hover, opens a tiny cloud-shaped input, and answers in cloud boxes that stream in token by token. The brain is your existing, signed-in DeepSeek Harness session — same model, same account, same durable conversation log.

This is the **personal-assistant slice**: the mascot, the hover input, and real streamed replies. The Skydive-style screen awareness and continuous handover mode are intentionally parked for a later pass.

![DeepDive overlay windows composited over a dark gradient desktop](docs/media/overlay-dark.png)

<sub>Overlay window captures composited over a sample gradient desktop. See also the [light version](docs/media/overlay-light.png) and the mascot [state sheet](apps/overlay/src/mascot/shots/state-sheet-dark.png).</sub>

## What works now

- **Always-on animated whale** — an original 2.5D DeepSeek whale that floats, blinks, tracks your cursor, and has distinct `idle`, `sleepy`, `hover`, `listening`, `thinking`, `replying`, `happy`, `error`, and `poked` states. See [the mascot notes](apps/overlay/src/mascot/README.md) for the full state table and motion details.
- **Hover → type → Enter** — move the pointer onto the whale; a cloud input opens above it and takes the caret after a short dwell. Type and press **Enter**. A single fly-by hover does not steal the keyboard, and a window that appears under a resting pointer does not grab focus.
- **Cloud replies with streamed tokens** — assistant answers arrive as soft cloud boxes above the whale, using actual token deltas streamed from DeepSeek Harness (not a post-hoc typing effect). The newest reply gets a blinking caret; a retried or abandoned model attempt is removed rather than shown twice.
- **Real, persistent assistant session** — the bridge creates one Assistant session inside your Harness profile and resumes it across Harness restarts. Conversation context survives; the last two exchanges are restored in the cloud window after an overlay restart.
- **Quiet by design** — reply clouds are transparent and click-through. Only the small whale/input window accepts pointer input. No TTS, no cloud audio, no telemetry.

## Run it

Prerequisites: Linux with GNOME (XWayland on a Wayland session is expected), Node.js 22.12+, pnpm, and a running DeepSeek Harness desktop app signed in to an account that can use the default model (`deepseek-flash`). DeepSeek Harness is not bundled.

1. **Install the bridge bundle** into the Harness profile that is signed in:

   ```sh
   dsh plugin --profile desktop add "$PWD/packages/dsh-assistant"
   ```

   (Or use **Plugins → Add plugin** in DeepSeek Harness and point it at `packages/dsh-assistant`.) The bundle's `cordis.patch.yml` inserts one Host row. It starts automatically when the profile loads.

2. **Install overlay dependencies and launch:**

   ```sh
   pnpm install
   pnpm overlay
   ```

   The overlay connects to the bridge through `~/.config/deepdive/bridge.json`. If Harness isn't running yet, it waits and reconnects on its own. The start script runs Electron on XWayland with software rendering; those flags are intentional on this desktop class (see [Architecture](docs/ARCHITECTURE.md) for why).

3. **Use it:**

   - Hover the whale, pause for a beat, type, and hit **Enter**.
   - **Shift+Enter** inserts a newline; **Esc** folds the input away and returns the keyboard.
   - Click the whale for a little squish; right-click it for **Quit DeepDive**.
   - The input stays open while the pointer remains over the whale. Move away with a draft and it folds; hover again to restore the draft.

To check the bridge without the UI:

```sh
pnpm smoke "Who are you?"
```

This opens the event stream, sends one prompt, prints token deltas as they arrive, and exits non-zero if no reply is produced.

## How it is put together

```text
DeepSeek Harness Host
  @local/deepdive-assistant  ── persistent Assistant session (deepseek-flash)
        │
        │  authenticated loopback SSE + POST  (127.0.0.1, per-launch token)
        ▼
Electron overlay
  ├─ pet window   360×320, interactive, whale + hover input, on XWayland
  └─ cloud window 430×auto, click-through, streamed cloud replies
```

The full protocol, lifecycle, focus choreography, rendering details and design limits are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The mascot's API and art notes are in [apps/overlay/src/mascot/README.md](apps/overlay/src/mascot/README.md).

Repository layout:

```text
apps/overlay/                 Electron overlay
  main.mjs                    windows, bridge client, focus, cursor relay
  preload.cjs                 narrow contextBridge API
  src/pet/                    hover input + whale state machine
  src/clouds/                 streamed cloud replies
  src/mascot/                 <dd-whale> SVG mascot + animation rig
  assets/fonts/               DM Sans (OFL), bundled locally
packages/dsh-assistant/       DeepSeek Harness Host bundle (bridge plugin)
tools/bridge-smoke.mjs        bridge smoke test
tools/qa-input.py             dev-only Linux uinput helper used for real-input checks
docs/                         architecture, verification notes, media
```

### Configuration and local files

| Path | Purpose |
| --- | --- |
| `~/.config/deepdive/bridge.json` | Bridge port, bearer token, pid, session id. Created `0600`; removed when the plugin unloads. |
| `~/.config/deepdive/session.json` | Stable Assistant session id. Delete it while Harness is stopped to start a fresh conversation next launch. |
| `~/.config/deepdive/overlay/` | Electron `userData`, including the local conversation cache used to restore clouds. |
| `~/.local/share/deepdive/workspace/` | Working directory recorded on the Assistant session. |
| DeepSeek Harness session store | The durable conversation log; DeepDive does not duplicate it. |

Environment overrides used by both halves for tests: `DEEPDIVE_CONFIG_DIR`, `DEEPDIVE_DATA_DIR`. `DEEPDIVE_QA=1` (plus `DEEPDIVE_QA_DIR`) arms the overlay's dev-only `SIGUSR1` window captures and `SIGUSR2` cursor probe.

## Verified

End-to-end checks on the target desktop (Ubuntu, GNOME 50, Wayland + XWayland, 1920×1080) confirmed:

- The bridge resumes/creates a real DeepSeek Harness assistant session and streams its reply token by token; a first token arrived in ~0.8s for a short prompt.
- A real uinput pointer hover over the whale opened the input cloud and focused it; **Enter** sent the prompt and the reply streamed into the cloud window.
- After killing and relaunching the overlay, the last two turns were restored from its local cache, and a follow-up question was answered from the persisted Harness session context.
- Hovering required actual pointer movement (a stationary pointer over the window did not steal focus); moving away folded the input; a click produced the poked state.
- The whale's hover/listening, thinking, happy and idle states rendered in the real overlay, including a thought bubble while the model was thinking.

Details and the exact checks are in [docs/VERIFICATION.md](docs/VERIFICATION.md). The Windows/macOS path, native Wayland overlays, and an auto-start installer are not verified here.

## Not in this slice

- **No long-term memory layer yet.** The DSH session persists, but there is no profile/facts store, memory panel, or recall injection.
- **No voice.** No local STT or TTS; the input is typed.
- **No screen awareness or control.** No screenshots, clicks, or Skydive handover/live loop.
- **No visible Stop control.** The bridge supports `POST /cancel`, but only the wiring exists; the next pass adds the control.
- **No automatic start at login or packaging.** For now launch with `pnpm overlay`; DSH must be running with the bundle enabled.
- **No Markdown rendering.** The persona asks for concise plain text; replies are rendered with `textContent` and short paragraphs.

## Credits, license, and disclaimer

DeepDive is independent, fan-made work, **not affiliated with or endorsed by DeepSeek**. DeepSeek and the whale mark belong to their respective owners. The whale mascot is an original illustration that echoes the mark's curled silhouette, lifted fluke, white belly crescent and brand blue. See [NOTICE.md](NOTICE.md). The project is MIT-licensed; DM Sans is bundled under the SIL Open Font License (`apps/overlay/assets/fonts/OFL.txt`).
