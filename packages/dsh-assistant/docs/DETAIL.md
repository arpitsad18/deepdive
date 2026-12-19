# DeepDive companion

This bundle runs a small authenticated loopback bridge inside the active DeepSeek Harness profile. The DeepDive desktop overlay connects to it, sends chat messages, and receives the assistant's live text deltas as they are generated.

## What it does

- Creates one persistent Assistant agent session and resumes it across Harness restarts.
- Appends short companion instructions to that agent's system prompt.
- Streams the model's text deltas, along with attempt boundaries so retried attempts do not leave duplicate text in the bubble.
- Keeps the bridge on `127.0.0.1` with a random per-launch bearer token and writes a `0600` descriptor at `~/.config/deepdive/bridge.json`.
- Stores the stable assistant session id at `~/.config/deepdive/session.json`.

Raw conversation text is not written by this bridge; DeepSeek Harness owns the durable session log.

## Using it

1. Enable this bundle in the profile that is already signed in to DeepSeek.
2. Start the DeepDive overlay from the repository root with `pnpm overlay`.
3. Hover the whale and type. Press Enter to send.

The bridge starts automatically when the bundle is enabled and the Harness profile loads. It does not require a separate server command.

## Notes and limits

- The overlay and the Harness profile must run as the same desktop user.
- The assistant approval policy for this agent is set to `never`, so ordinary tool calls do not stall without a UI to answer them. The companion instructions ask the model to use tools only when the request needs them.
- Disabling the bundle closes the bridge and removes its descriptor. The overlay shows a quiet offline state until it can reconnect.
- This bundle does not provide screen capture, voice, or a Skydive-style live handover. It is the chat spine for the desktop companion.
