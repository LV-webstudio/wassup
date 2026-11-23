# Events of each session · format v1 (Wassup Timing)

Note: field names, `tipo` values, file names and folder names (`eventos`, `latidos`, `titulos`, `latido-hook.mjs`...) stay in Spanish on purpose, because they are the format itself and the hook and the view read them as written.

To animate the Wassup Timing view, each session leaves, besides the heartbeat, a record of **what kind of thing is happening** (a tool, an edit, a subagent...) and **never what it is about**. `latido-hook.mjs` writes it from the Claude Code hooks; the view reads it.

## Where
`<shared-folder>/timing/eventos/<sesion>.jsonl`, a sibling folder of `latidos/` and `titulos/`.

One file per session, **lines are only appended**. The only exception: the lines of the current second can be rewritten to group them (see "Grouping"); nothing earlier is touched.

## Rotation
- When the file exceeds ~1 MB (1,048,576 bytes) or belongs to another day (UTC), it is renamed to `<sesion>-YYYY-MM-DD.jsonl` (the file's day; if it already exists, `<sesion>-YYYY-MM-DD-1.jsonl`, `-2`...) and a new one is started.
- On rotation, that session's rotated files older than 7 days are deleted.

## Line (JSON, one per line)
```json
{"hora":"2026-10-14T10:00:01.000Z","sesion":"sesion-a","tipo":"herramienta","n":2,"nombre":"Edit"}
```
**Field whitelist: `hora`, `sesion`, `tipo`, `n`, `nombre`, `ext`, `sub`, `a`, `op`.** An extra field is discarded; so is a value that does not fit the pattern.

| Field | What it is |
|---|---|
| `hora` | ISO 8601 in UTC, with the Z |
| `sesion` | letters, numbers or hyphen, as in the heartbeat: the name the hook receives with `--sesion` when installed |
| `tipo` | one from the next table |
| `n` | optional: number of identical events grouped in that second (1 if missing). In `tokens`, the number of tokens |
| `nombre` | optional, depending on the type; only `[A-Za-z0-9_:.-]`, max. 40 |
| `ext` | optional, only in `edicion`: lowercase extension, without the dot, `[a-z0-9]{1,8}` |
| `sub` | optional: if the event happens INSIDE a subagent (the hook carries `agent_id`), the first 6 hex characters of the SHA-256 of that `agent_id`, `[0-9a-f]{6}`. Never the whole id. Used to count live subagents |
| `a` | optional, only in `mensaje_sesion`: the receiving session, ONLY if it is a known session (it has a heartbeat in `latidos/` or is listed in `timing/alias.json`); `[A-Za-z0-9-]{1,64}`, lowercase. An unknown recipient leaves no field. Never the message text |
| `op` | required and only in `compartida`: `lee` (reads) or `escribe` (writes). Never the path |

## Types
| `tipo` | When | Extra fields |
|---|---|---|
| `herramienta` (tool) | PostToolUse | `nombre` = `tool_name` (Bash, Edit, Write, Read, Grep, Glob, WebSearch, WebFetch, Agent, SendMessage...). `mcp__*` tools go as `MCP:<server>`. An odd name goes as `otra` |
| `edicion` (edit) | PostToolUse of Edit, Write, NotebookEdit (and MultiEdit) | `ext` (if the file has no extension, no field). Never the path or the name |
| `subagente_inicio` / `subagente_fin` (subagent start / end) | SubagentStart / SubagentStop | `nombre` = agent type, if the hook carries it; otherwise no name |
| `consulta_web` (web query) | PostToolUse of WebSearch or WebFetch (in addition to the `herramienta` event) | none. No URL, no search text |
| `mensaje_sesion` (session message) | PostToolUse of SendMessage (in addition to `herramienta`) | `a`, only if the recipient is a known session (a trailing "[ref]" is removed). No text |
| `compartida` (shared folder) | PostToolUse of Read, Grep or Glob (`op`=`lee`) or of Edit, Write, NotebookEdit or MultiEdit (`op`=`escribe`) on an absolute path INSIDE the shared folder | `op`. Never the path; Bash does not count; without `--root`, nothing is written |
| `tokens` | PostToolUse, Stop, SubagentStop, if there is a transcript | `n` = input_tokens + output_tokens of the last `usage` block at the end of the transcript (last ~64 KB). Approximate; omitted if it cannot be known, and not repeated if the figure has not changed |
| `espera_titular` (waiting for the person in charge) | Stop or Notification: the session is waiting for the person in charge of the project | none |

### `alias.json` (optional)
`<shared-folder>/timing/alias.json`: a list of session names (`["sesion-a","sesion-b"]`) or an object `{ "alias": "sesion" }`. It lets a recipient with another name count as a known session. Anything that does not fit `[A-Za-z0-9-]{1,64}` is ignored.

## FORBIDDEN
No content at all: no texts, paths, URLs, commands, file names (only the extension), recipients other than a known session, or results. From each hook input only these are read: `hook_event_name`, `tool_name`, the extension of `tool_input.file_path` (or `notebook_path`), the recipient `tool_input.to` (only to compare it with the known sessions), whether `file_path`, `notebook_path` or `path` falls inside the shared folder (only compared), the agent type, the `agent_id` (only for its short hash) and `transcript_path` (from which only two numbers come out). Everything else is ignored.

## Grouping
If in the same second there is already a line with the same `tipo`, `nombre`, `ext`, `sub`, `a` and `op`, `n` is added up instead of appending another line (at most the end of the file that falls in that second is rewritten).

## Who reads it
Tolerate cut or invalid lines (skipped), unknown fields (ignored) and a missing `n` (counts as 1). The `*.tokens.estado` files in the folder belong to the hook (so it does not repeat tokens): ignore them; only the `.jsonl` files count.

### Live subagents (how the view counts them)
- With `sub`: a subagent appears with the first event of that `sub` and leaves with its `subagente_fin` or after 90 s without any event with that `sub`.
- Without `sub`: it starts with a `subagente_inicio` or with a `herramienta` named `Agent` with no `subagente_fin` in the previous 5 s (a synchronous Agent gives its PostToolUse after its SubagentStop); it leaves with a `subagente_fin` or 5 min after its start.

## Example (simulated)
```jsonl
{"hora":"2026-10-14T10:00:01.000Z","sesion":"sesion-a","tipo":"herramienta","n":2,"nombre":"Edit"}
{"hora":"2026-10-14T10:00:01.000Z","sesion":"sesion-a","tipo":"edicion","n":2,"ext":"ts"}
{"hora":"2026-10-14T10:00:03.000Z","sesion":"sesion-a","tipo":"consulta_web"}
{"hora":"2026-10-14T10:00:04.000Z","sesion":"sesion-a","tipo":"subagente_inicio","nombre":"Explore","sub":"3fa9c1"}
{"hora":"2026-10-14T10:00:04.000Z","sesion":"sesion-a","tipo":"herramienta","nombre":"Read","sub":"3fa9c1"}
{"hora":"2026-10-14T10:00:05.000Z","sesion":"sesion-a","tipo":"espera_titular"}
```

## Install
`instalar-hooks.mjs` registers `latido-hook.mjs` on the 8 events (SessionStart, UserPromptSubmit, PostToolUse, Stop, Notification, SessionEnd, SubagentStart and SubagentStop), after backing up the configuration; `--quitar` (remove) removes only its own entries (anything you changed afterwards is kept). Off by default: it is only installed if the user runs the installer, and `--root` (or `WASSUP_ROOT`) is required; the hook writes nothing without a shared folder. It is optional: Wassup works the same without it.
