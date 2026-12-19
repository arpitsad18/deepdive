# @local/deepdive-assistant

The Host half of **DeepDive**: a small loopback bridge, a `deepdive` agent preset, and two screen tools that connect the DeepDive desktop overlay to a persistent assistant agent inside DeepSeek Harness.

- `index.js` — Host plugin; creates/resumes the Assistant session, mounts the `deepdive` preset, forces reasoning off for that agent, registers the session with a **DeepDive** workspace in Harness, registers `look_at_screen` / `annotate_screen`, streams text and activity events, and serves `/events`, `/message`, `/capture-ready`, `/cancel`, and `/health`.
- `capture-screen.py` — GNOME compositor screencast → PNG helper used by `look_at_screen` (requires PyGObject/Gio, ffmpeg/ffprobe).
- `cordis.patch.yml` — bundle patch declaring the bridge row and the `deepdive` agent preset.
- `docs/DETAIL.md` — plugin detail page shown in Plugin Manager.

The preset gives the assistant time context, `web_search`, `web_fetch`, bash/file/search tools, and helper agents (`subagent`, `subagent_fork`, `workflow`). It deliberately omits the standard coding persona, plan mode, ask-user and presentation tools. The overlay adds the screen tools. Approval policy is `never`; tools run without UI prompts.

The bridge mounts the preset in `setup` and applies `agent.model.select({ provider, model, reasoningEffort: 'off' })` after create/resume, so the profile's default reasoning effort does not apply to this agent. An optional bundle config `reasoningEffort` can override the default. It also calls `workspaceRegistry.create(cwd, 'DeepDive')` and attaches the current session id, which is what makes the conversation appear under the **DeepDive** workspace in the Harness session sidebar. New session ids are attached the same way; old QA scratch sessions are not backfilled.

See the repository root README for setup, screenshots, verification and known limits. Architecture notes are in `docs/`.
