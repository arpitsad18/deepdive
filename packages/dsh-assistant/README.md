# @local/deepdive-assistant

The Host half of **DeepDive**: a small loopback bridge, a `deepdive` agent preset, and two screen tools that connect the DeepDive desktop overlay to a persistent assistant agent inside DeepSeek Harness.

- `index.js` — Host plugin; creates/resumes the Assistant session, mounts the `deepdive` preset, registers `look_at_screen` / `annotate_screen`, streams text and activity events, and serves `/events`, `/message`, `/capture-ready`, `/cancel`, and `/health`.
- `capture-screen.py` — GNOME compositor screencast → PNG helper used by `look_at_screen` (requires PyGObject/Gio, ffmpeg/ffprobe).
- `cordis.patch.yml` — bundle patch declaring the bridge row and the `deepdive` agent preset.
- `docs/DETAIL.md` — plugin detail page shown in Plugin Manager.

The preset gives the assistant time context, `web_search`, `web_fetch`, bash/file/search tools, and helper agents (`subagent`, `subagent_fork`, `workflow`). It deliberately omits the standard coding persona, plan mode, ask-user and presentation tools. The overlay adds the screen tools. Approval policy is `never`; tools run without UI prompts.

See the repository root README for setup, screenshots, verification and known limits. Architecture notes are in `docs/`.
