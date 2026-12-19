# @local/deepdive-assistant

The Host half of **DeepDive**: a small loopback bridge that connects the DeepDive desktop overlay to a persistent assistant agent inside DeepSeek Harness.

- `index.js` — Host plugin; creates/resumes the Assistant session, streams `agent/assistant-stream` text deltas, and serves `/events`, `/message`, `/cancel`, and `/health`.
- `cordis.patch.yml` — bundle row.
- `docs/DETAIL.md` — plugin detail page shown in Plugin Manager.

See the repository root README for setup and the architecture notes in `docs/`.
