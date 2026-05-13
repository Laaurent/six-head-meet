# six-head-meet

MCP server that lets a Claude Code agent synchronously consult another agent,
defined as a Markdown file, in the middle of an active session.

Two tools are exposed: `consult` and `list_agents`.

---

## Quick Start

```bash
git clone https://github.com/Laaurent/six-head-meet.git
cd six-head-meet
npm ci
npm run build
```

Register the server in your `.mcp.json` (see [MCP server configuration](#mcp-configuration)):

```json
{
  "mcpServers": {
    "six-head-meet": {
      "command": "node",
      "args": ["/absolute/path/to/six-head-meet/dist/index.js"],
      "env": {
        "AGENTS_DIR": "/absolute/path/to/your/agents",
        "WORKSPACE_ROOT": "/absolute/path/to/your/workspace"
      }
    }
  }
}
```

See `examples/.mcp.json` for a working minimal example.

---

## Agent Format

Each agent is a single Markdown file placed in `AGENTS_DIR`.

**Filename** must match `^[a-z][a-z0-9-]{0,31}$` (lowercase, hyphens allowed, max 32 chars).

**Structure:**

```markdown
---
description: One-line description shown by list_agents.
mcp_tools:           # optional — list of MCP server keys the agent needs
  - server-key-1
  - server-key-2
---

The body of the file is the system prompt injected into the sub-process.
Write it as plain instructions for the agent.
```

- `description` — shown by `list_agents`. Keep it short (one sentence).
- `mcp_tools` — optional array of MCP server keys (must exist in `WORKSPACE_ROOT/.mcp.json`).
  If omitted or empty, the sub-process spawns without any MCP tools.
- Body (everything after the `---` closing delimiter) — injected as `--append-system-prompt`.

See `examples/agents/` for concrete examples.

---

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `AGENTS_DIR` | **quasi-required** | `{cwd}/.claude/agents` | Absolute path to the folder containing agent `.md` files. Without this, the server falls back to cwd which is almost always wrong. |
| `WORKSPACE_ROOT` | **quasi-required** | `{cwd}` | Absolute path to the workspace root. Used to locate `.mcp.json` when an agent declares `mcp_tools`. Without this, agents with `mcp_tools` cannot inherit MCP servers. |
| `AGENT_NAME` | optional | `"unknown"` | Name used in logs to identify the calling agent. Set this if you run multiple instances. |
| `AGENT_CONSULT_TIMEOUT_MS` | optional | `120000` | Default timeout (ms) for a single `consult` call. The caller can override per-call via `timeout_ms`. |
| `AGENT_CONSULT_MAX_DEPTH` | optional | `3` | Max recursion depth for nested consultations. **Do not set to a large value** — a misconfigured agent loop will exhaust this limit. Values above 10 are clamped to 10. |
| `AGENT_CONSULT_LOG_DIR` | optional | `{WORKSPACE_ROOT}/_tmp/agent-consult` | Directory where JSONL consultation logs are written (one file per day). |
| `AGENT_CONSULT_LOG_BODIES` | optional | `false` | Set to `"true"` to log full question and answer text. Increases log size significantly. |

### Startup warnings

If `AGENTS_DIR` is not set, the server logs a warning to stderr and falls back
to `{cwd}/.claude/agents`. If `AGENTS_DIR` is set but the directory does not
exist, the server logs an error to stderr. Neither case is fatal at startup —
the error surfaces when a tool is called.

---

## MCP Configuration

The server communicates over stdio. Register it in your `.mcp.json`:

```json
{
  "mcpServers": {
    "six-head-meet": {
      "command": "node",
      "args": ["/absolute/path/to/six-head-meet/dist/index.js"],
      "env": {
        "AGENTS_DIR": "/absolute/path/to/agents",
        "WORKSPACE_ROOT": "/absolute/path/to/workspace",
        "AGENT_CONSULT_MAX_DEPTH": "3"
      }
    }
  }
}
```

The `WORKSPACE_ROOT/.mcp.json` is read at call time to filter MCP servers for
agents that declare `mcp_tools`. The server key in `mcp_tools` must exactly
match a key in that file.

---

## Tools

### `list_agents`

Returns a JSON array of all agents found in `AGENTS_DIR`, with their name,
description, file name, and declared `mcp_tools`.

No parameters.

### `consult`

Consults an agent and returns its text response. Spawns a `claude` sub-process.

Input follows the **handoff Request schema** — if `<WORKSPACE_ROOT>/.claude/_format/handoff.schema.json` is present, the assembled Request is validated via Ajv (draft 2020-12). If the schema is absent, the server runs in degraded mode (Zod-level checks only).

| Parameter | Type | Required | Description |
|---|---|---|---|
| `to_agent` | string | yes | Agent filename without `.md`. Must match `^[a-z][a-z0-9-]{0,31}$`. |
| `task` | string | yes | Closed question or precise task. 5–500 chars. |
| `constraints` | string[] | no | Optional format/length expectations (e.g. `["≤ 3 lignes", "OK/KO + raison"]`). |
| `prior_state.context_summary` | string | no | Concise context summary, ≤ 800 chars. **Not a history dump.** |
| `prior_state.refs` | string[] | no | File paths or URLs the consulted agent should read lazily. |
| `timeout_ms` | number | no | Timeout in ms. Range: 5 000–600 000. Defaults to `AGENT_CONSULT_TIMEOUT_MS`. |

> **Do not pass `from_agent`.** It is required by the schema but filled server-side from the calling sub-process env (`AGENT_NAME`) for anti-spoofing.

Return value : the consulted agent's text response (mapped from the spawn `success`/`failure` to a handoff Response `{ result, status, tokens_used }`). On any failure (timeout, depth, schema, spawn), the tool returns an error result with one of `REQUEST_INVALID`, `AGENT_NOT_FOUND`, `DEPTH_EXCEEDED`, `SPAWN_TIMEOUT`, `SPAWN_ERROR`, `SPAWN_PARSE_ERROR`, `INVALID_AGENT_NAME`, `PATH_ESCAPE`, `AGENT_PARSE_ERROR`.

Latency: 30–120 s per call depending on the model and question complexity.

### MAST failure-mode tagging in logs

Each JSONL log entry includes a `mast_code` field (nullable). Currently surveyed:

- `FM-1.5` Termination issues — emitted on `timeout` or `depth_exceeded`.
- `FM-2.3` Information leakage — emitted when `prior_state.context_summary` > 800 chars.

See `.claude/_format/FAILURE_MODES.md` (caller's workspace) for the broader MAST taxonomy.

---

## Notes for Windows

- `SIGKILL` is not supported on Windows. The server sends `SIGTERM` then retries
  with `SIGKILL` after 5 s as a best-effort fallback; the process is killed by
  the OS via `SIGTERM` on Windows anyway.
- Use forward slashes or escaped backslashes in `AGENTS_DIR` and `WORKSPACE_ROOT`
  inside JSON (`.mcp.json`): `"C:/Users/you/agents"` or `"C:\\Users\\you\\agents"`.
- All absolute paths in env vars must be absolute (drive letter included).

---

## Recursion guard

Nested consultations are tracked via `AGENT_CONSULT_DEPTH` / `AGENT_CONSULT_MAX_DEPTH`
environment variables. Each sub-process inherits an incremented depth. When
`AGENT_CONSULT_DEPTH >= AGENT_CONSULT_MAX_DEPTH`, `consult` returns a
`DEPTH_EXCEEDED` error instead of spawning.

Default max depth is 3. Do not raise it above 5 unless you have a specific
use case and understand the exponential blast radius.

---

## Distribution

`private: true` — this package is not published to npm. Clone and build locally.

```bash
git clone <repo-url>
cd six-head-meet
npm ci && npm run build
```

To update: `git pull && npm ci && npm run build`.

---

## License

MIT — see `LICENSE`.
