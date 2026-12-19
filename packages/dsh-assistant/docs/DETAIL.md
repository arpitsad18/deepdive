# DeepDive companion

This bundle runs a small authenticated loopback bridge inside the active DeepSeek Harness profile, declares a `deepdive` agent preset, and adds the screen-sighting tools the DeepDive desktop overlay needs. The overlay connects to it, sends chat messages, sees streamed replies and activity, and draws guidance over the user's apps.

## What it does

- Creates one persistent Assistant agent session under the `deepdive` preset and resumes it across Harness restarts. The preset scopes real `web_search`, `web_fetch`, bash/file/search and helper-agent tools to this assistant; plan mode, ask-user and presentation tools are omitted so nothing stalls without a UI.
- Starts the bridge's Assistant with **reasoning disabled** (`reasoningEffort: "off"`), independent of the profile's default reasoning effort, so the desktop companion replies quickly. The overlay's **Model & effort** sheet can then select any model/effort the live Harness catalog advertises; the choice is validated, applied to the assistant, persisted in `~/.config/deepdive/selection.json`, and applies to DeepDive only. Other Harness sessions keep their own model and reasoning settings. Changes are refused while a reply is running; use the overlay's Stop button first.
- Registers the Assistant session in Harness's **DeepDive** workspace (`~/.local/share/deepdive/workspace`) via the workspace registry, attaching the current session id so the conversation and its generated title appear in the Harness session sidebar. New sessions attach the same way; old scratch sessions are not backfilled.
- Adds `look_at_screen`, which hides the overlay for a clean compositor capture, returns the screenshot and its pixel dimensions, and includes an optional pointer-rest hint for "what's this?".
- Adds `annotate_screen`, which validates temporary circles, boxes, underlines, arrows, labels and numbered steps and broadcasts them to the overlay's ink layer. A fresh `look_at_screen` from the same user turn is required first.
- Streams the model's text deltas and attempt boundaries, plus normalized `activity` events (thinking, analysis, tool, web_search, fetch, team, idle) derived from real reasoning blocks, tool calls/results and helper-agent lifecycle.
- Keeps the bridge on `127.0.0.1` with a random per-launch bearer token and writes a `0600` descriptor at `~/.config/deepdive/bridge.json`.
- Stores the stable assistant session id and its preset at `~/.config/deepdive/session.json`. A session created without the preset cannot gain its scoped tools, so the bridge starts a fresh session (the old one remains in Harness history).

Raw conversation text is not written by this bridge; DeepSeek Harness owns the durable session log. Screenshots returned by `look_at_screen` are admitted through Harness's attachment service and become part of that session's tool-result history; the helper's temporary recording and PNG files are removed.

## Using it

1. Enable this bundle in the profile that is already signed in to DeepSeek. When updating from an earlier version, toggle the bundle off/on or restart Harness so the new preset and tools are mounted.
2. Start the DeepDive overlay from the repository root with `pnpm overlay`. Screen capture requires GNOME's compositor screencast interface, Python 3 with PyGObject/Gio, and ffmpeg/ffprobe on this desktop.
3. Hover the whale, type, and press Enter. Ask "circle the stars", "find the word…", "what's this?" or "how do I do this step by step?".

The bridge starts automatically when the bundle is enabled and the Harness profile loads. It does not require a separate server command.

## Notes and limits

- The overlay and the Harness profile must run as the same desktop user.
- Overlay cloud replies are transient: they are kept in memory only, fade after about 30 seconds, and are not restored after an overlay restart. The durable conversation is the Harness session in the DeepDive workspace. If the sidebar was already open when the workspace was created, refresh Harness or switch workspaces once.
- The bridge's `/cancel` endpoint (also used by the overlay's Stop button) cancels the active assistant turn and clears queued prompts. It is a stop control for the current reply, not a kill switch for helper jobs already running; right-click → Quit closes the overlay itself.
- The bridge keeps one persistent Assistant session at a time; there is no overlay session picker. To start a new session, stop Harness and delete `~/.config/deepdive/session.json`; the old session remains in the workspace history and the new one attaches automatically.
- The assistant's approval policy for this agent is `never`, so ordinary tool calls do not stall without a UI to answer them. This assistant has real web, file, shell, helper and screen-tool access; it is not a sandbox.
- Screen inspection is on demand and read-only; there are no pointer/keyboard control tools, no continuous screen stream, no voice, no long-term memory layer and no Skydive-style handover.
- The pointer-rest hint works over X11/XWayland targets; the X11 cursor position can be stale over native Wayland surfaces.
- Capture uses GNOME Shell's `Screencast` D-Bus interface; the helper has no portal or non-GNOME backend. The current mapping assumes one primary display at scale 1.
- Disabling the bundle closes the bridge and removes its descriptor. The overlay shows a quiet offline state until it can reconnect.
