# @local/deepdive-assistant

The Host half of **DeepDive**: a small loopback bridge, a `deepdive` agent preset, and two screen tools that connect the DeepDive desktop overlay to a persistent assistant agent inside DeepSeek Harness.

- `index.js` — Host plugin; creates/resumes the Assistant session, mounts the `deepdive` preset, manages the assistant's model/effort selection, registers the session with a **DeepDive** workspace in Harness, registers `look_at_screen` / `annotate_screen`, streams text and activity events, and serves `/events`, `/models`, `/selection`, `/message`, `/capture-ready`, `/cancel`, and `/health`.
- `capture-screen.py` — GNOME compositor screencast → PNG helper used by `look_at_screen` (requires PyGObject/Gio, ffmpeg/ffprobe).
- `cordis.patch.yml` — bundle patch declaring the bridge row and the `deepdive` agent preset.
- `docs/DETAIL.md` — plugin detail page shown in Plugin Manager.

The preset gives the assistant time context, `web_search`, `web_fetch`, bash/file/search tools, and helper agents (`subagent`, `subagent_fork`, `workflow`). It deliberately omits the standard coding persona, plan mode, ask-user and presentation tools. The overlay adds the screen tools. Approval policy is `never`; tools run without UI prompts.

The bridge mounts the preset in `setup` and applies `agent.model.select(selection)` after create/resume. On first run `selection` is the profile's current provider/model with reasoning forced to `off`, so the profile's default reasoning effort does not apply to this agent; an optional bundle config (`provider`, `model`, `reasoningEffort`) seeds those defaults. The overlay can then change the selection through `GET /models` (the live Harness catalog: providers → models → supported efforts) and `POST /selection` (validated, applied to the live agent, and persisted in `~/.config/deepdive/selection.json`). Selection changes are refused while a turn is running. This affects only the DeepDive agent; other Harness sessions keep their own route.

The bridge also calls `workspaceRegistry.create(cwd, 'DeepDive')` and attaches the current session id, which is what makes the conversation appear under the **DeepDive** workspace in the Harness session sidebar. New session ids are attached the same way; old QA scratch sessions are not backfilled.

See the repository root README for setup, screenshots, verification and known limits. Architecture notes are in `docs/`.
