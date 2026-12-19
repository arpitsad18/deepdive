# Verification notes — personal-assistant slice

Verified on 2026-12-19 on the target desktop:

| Fact | Value |
| --- | --- |
| OS / session | Linux, GNOME 50.1, Wayland session with XWayland |
| Display | 1920×1080, scale factor 1.0 |
| DeepSeek Harness | Desktop `0.2.2-rc.2`, active `desktop` profile, default model `deepseek-flash` |
| Overlay runtime | Electron 45.8.2, launched on `--ozone-platform=x11` with `--no-sandbox --disable-gpu` |
| Mascot | `<dd-whale>` from `apps/overlay/src/mascot/whale.js`; state sheet and close-ups in `apps/overlay/src/mascot/shots/` |

## 1. Bridge and real token stream

- Installed the bundle into the signed-in `desktop` profile with the plugin manager; the bridge descriptor (`~/.config/deepdive/bridge.json`) appeared with mode `0600` and a loopback port.
- `node tools/bridge-smoke.mjs "Hey! Who are you? Answer in one short sentence."` returned:
  - `[hello] session=… model=deepseek-flash status=idle`
  - `I'm DeepDive, your desktop companion — the little DeepSeek whale keeping you company, Arpit.`
  - `[done] error=false cancelled=false chars=92 firstToken=811ms total=978ms`
- The Assistant agent's approval policy for this session is set to `never`; no approval UI was needed.
- A follow-up question after several turns ("What was the first thing I asked you?") was answered from the persisted Harness session, returning the text of an earlier turn. That confirms session identity and history survive overlay/Harness turn boundaries.

## 2. Real hover → focus → type → Enter

`xdotool` pointer motion is not trustworthy for XWayland windows on this GNOME Wayland session: `xdotool getmouselocation` kept reporting the X root even after moving onto an X11 window. Real input was therefore injected at the kernel input layer with `tools/qa-input.py` (a temporary virtual absolute pointer + keyboard via `/dev/uinput`; the physical pointer is not involved).

Sequence and observed QA marks from the overlay log:

1. Move pointer to the whale (screen 1726, 932).
   - `{"type":"hover","value":true}`
   - `focusPet requested` → `{"type":"input-focus","value":true,"documentFocused":true}` → `{"type":"focusPrompt","active":true,"documentFocused":true}`
2. Type `Say hello in five words.` and press Enter.
   - The user note appeared in the cloud window; a thinking cloud with three pulsing dots appeared; the final text streamed in: `Hello there, Arpit — it's DeepDive!`
3. `Tell me one short fun fact about whales.` was sent the same way.
   - Mid-stream capture (`/tmp/dd-qa` during QA) showed the thinking state first, then the finished cloud: "Whales sing, butthey don't have vocal cords — their songs come from their throat and nasal passages."
   - The missing space in "butthey" is present in the model's own committed session message (verified by decompressing the session transcript), not in the overlay's token assembly.
4. A restart of the overlay restored the last two turns from its local cache. The following prompt was typed through the same hover flow and answered from the persistent session.

Additional focus checks:

- With the pointer resting over the whale's window at launch, no `hover` or `input-focus` QA mark fired until real pointer motion occurred. The input no longer grabs the keyboard merely because the window appeared under a stationary cursor.
- Pressing Escape while the input was focused produced `{"type":"input-focus","value":false,"documentFocused":true}` followed by `{"type":"window-blur","inputVisible":false,"inputFocused":false}`. This confirms the input folds away **and** releases the pet window's keyboard focus (a bug fixed during QA by capturing the focus flag before calling `blur()`).
- A real click on the whale poked it (state held for 900 ms) and focused the input; the mascot's own click handler is disabled with `no-poke` so the host's poke timing is the only driver.

## 3. Visual verification

- **Mascot:** state sheet on dark/light backdrops and hero close-ups in `apps/overlay/src/mascot/shots/` were inspected. All nine states differ; the happy close-up shows the closed-eye smile, hop/tail flick and sparkles; the thinking state shows the thought-bubble trail; the error state desaturates and droops. The overlay's own captures of hover/listening, thinking, happy and idle match the state sheet.
- **Clouds:** window captures showed one-line and wrapped clouds, the thinking dots, the streaming/final text, the user note, the three-bubble thought trail and the cloud-window resize to 172/309/407 px for different conversations. The two newest turns are shown; the older cloud is slightly quieter.
- **Composites:** `docs/media/overlay-dark.png` and `docs/media/overlay-light.png` are actual window captures (`SIGUSR1` QA capture of the Electron renderer surfaces) composited over sample gradient desktop wallpapers. The window frames are transparent in the captures; only content pixels and shadows were composited. They are not full-desktop screenshots.
- **Window facts:** `xwininfo` reported the pet at 1544,744 (360×320, `IsViewable`) and the cloud window bottom-anchored at 1468,335 (430×407, `IsViewable`) once two turns were present; the cloud window map state was `IsUnMapped` with no turns. `_NET_WM_STATE` on the pet included `_NET_WM_STATE_ABOVE` and the pet/cloud windows are created `alwaysOnTop`, `skipTaskbar`, transparent, frameless and skip focus for the cloud window.
- **Click-through:** the cloud window is created `focusable:false` and `setIgnoreMouseEvents(true)` is set at creation and after load. A physical click-through test on the desktop was not performed because the only pointer injection available was the temporary virtual device; this remains a manual check.
- **Performance:** not separately benchmarked. The mascot uses one shared rAF ticker and no SVG filters; the overlay renders with software GPU disabled on this host. Idle CPU and frame timing should be measured in the next pass.

## 4. What is not verified here

- Native Wayland overlay path (the app is intentionally XWayland on GNOME).
- Windows/macOS packaging or input.
- A user-selected `deepseek-flash` alt route or other models.
- Longest-path visuals: a 45-second sleepy transition, error state from a real provider failure, and the `POST /cancel` endpoint (wired, no visible control yet).
- `alwaysOnTop` stacking over native Wayland fullscreen apps. The pet window is mapped above ordinary X11 surfaces in X11 coordinates; native Wayland stacking could not be captured on this host without a desktop screenshot service.
- Automatic start at login or a packaged `.deb`/AppImage. The overlay was launched from the repository with `pnpm overlay`.

## Reproduce the core checks

```sh
# From the repository root, with DSH running and the bundle enabled:
pnpm install
pnpm test
pnpm smoke "Who are you?"

# In another shell, with the overlay running (see README):
printf 'move 1726 932\nsleep 1.1\n' | python3 tools/qa-input.py
# ...then type through the same helper:
printf 'type Hello there.\nsleep 0.2\nkey ENTER\nsleep 3\n' | python3 tools/qa-input.py
```

Use of `tools/qa-input.py` creates and removes virtual input devices; it is a QA tool, not part of the overlay's runtime.
