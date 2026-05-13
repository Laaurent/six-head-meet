# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.0] - 2026-05-13

### Breaking changes

- **`consult` tool signature** : renamed `agent_name` → `to_agent` and `question` → `task` to align with `handoff.schema.json` (`$defs.request`).
  Migration : callers must update their MCP tool invocations. `from_agent` is **not** an input — it is filled server-side from `process.env.AGENT_NAME` (anti-spoofing).
- **`task` length contract** : 5 ≤ length ≤ 500 (was: ≤ 32 000). Closed questions only.

### Added

- **Handoff schema validation** : the server now loads
  `<WORKSPACE_ROOT>/.claude/_format/handoff.schema.json` at first call and
  validates each Request against `$defs.request` via Ajv. If the schema is absent
  or malformed, the server runs in **degraded mode** (no Ajv) — the previous
  Zod-level checks still apply.
- **Structured Response** : the tool now builds a handoff Response
  (`{ result, status, tokens_used }`) aligned with `$defs.response`. Status is
  `answered` (success) or `blocked` (any spawn/depth/timeout/parse failure).
  Reserved for future use: `needs_info`, `escalate_to_user`.
- **`constraints` and `prior_state` input fields** : optional, passed through to
  the Request payload (and validated against schema bounds, notably
  `prior_state.context_summary` ≤ 800 chars).
- **MAST failure code tagging in logs** :
  - `timeout` or `depth_exceeded` spawn outcomes → `mast_code: "FM-1.5"`.
  - `prior_state.context_summary` > 800 chars (rejected by schema) →
    `mast_code: "FM-2.3"`.
- **New log fields** : `tokens_used` (sum of in+out), `spawn_status` (internal,
  granular), `validation_status` (`ok` | `request_invalid` | `response_invalid`),
  `mast_code` (nullable). Existing `status` now carries the **handoff** status
  (enum) instead of the internal spawn status.
- **`AGENT_CONSULT_LOG_BODIES=true`** now also logs the full `request` and
  `response` payloads (alongside the existing `question` / `answer` raw strings).
- **`REQUEST_INVALID` error code** added to `ToolErrorCode` + `ACTION_HINTS`,
  returned when the assembled Request fails Ajv validation.
- `src/schema-loader.ts` : new module, loads + compiles `handoff.schema.json`,
  exposes `validateRequest` / `validateResponse`. Module-scope cache.
- New `dependencies` : `ajv` ^8, `ajv-formats` ^3.

### Changed

- `src/index.ts` : tool description updated with handoff schema reference and
  explicit note that `from_agent` must not be passed.
- `src/tools/consult.ts` : full rewrite of the pipeline to accommodate validation
  and structured response. Spawn calls and error semantics are unchanged.
- `src/logger.ts` : extended `LogEntry` schema. Backward-compatible at runtime
  for log consumers that ignore unknown fields.

### Notes

- No change to `agent-loader.ts`, `guards.ts`, `spawn.ts`, `mcp-config.ts`,
  `tools-policy.ts`, `tools/list-agents.ts`, `tools/result.ts`, `config.ts`.
- The `from_agent` field is required by the schema but is filled by the server,
  not the caller — this is documented in the tool description and rejected at
  schema-validation time if absent (server-injected, so this should never happen
  in practice).

## [0.1.0] - 2026-05-10

### Added

- `LICENSE` — MIT license (copyright 2026 Laurent Quenel).
- `CHANGELOG.md` — this file.
- Test suite with [Vitest](https://vitest.dev/): `npm test` runs 18 unit tests
  covering `loadAgent` and `listAgents` with fully mocked `fs` and `gray-matter`.
  Tests include path traversal vectors (`../../etc/passwd`, backslash traversal,
  slash injection, uppercase, null byte, leading digit, empty name).
- `tsconfig.test.json` — TypeScript config extending the main one, adding `tests/`
  to the include set (build output unaffected).
- `vitest.config.ts` — Vitest configuration (node environment, `tests/**/*.test.ts`).
- `examples/agents/researcher.md` — example agent without `mcp_tools`.
- `examples/agents/coder.md` — example agent with `mcp_tools`.
- `examples/.mcp.json` — minimal MCP registration example.
- Startup warnings in `src/index.ts`: stderr messages when `AGENTS_DIR` or
  `WORKSPACE_ROOT` are missing or point to a non-existent path.
- Path traversal defense in `src/agent-loader.ts`: `path.resolve` check ensures
  the resolved file path stays inside `AGENTS_DIR` (defense in depth on top of
  the existing regex guard).
- `PATH_ESCAPE` error code added to `ToolErrorCode` union and `ACTION_HINTS` map
  in `src/errors.ts`.

### Changed

- `README.md` fully rewritten for external users: Quick Start, Agent Format,
  Environment Variables, MCP Configuration, Tools reference, Windows notes,
  recursion guard documentation. All references to the six-head vault, Laurent,
  and Evolucare removed.
- `src/index.ts`: tool descriptions (`list_agents`, `consult`) rewritten in
  neutral English, removing all mentions of "six-head".
- `package.json`: `description` field updated to neutral wording.
  `name`, `bin`, and `private: true` are unchanged.
- `package.json`: added `"test": "vitest run"` script.
- `package.json`: added `vitest` as devDependency.

[0.1.0]: https://github.com/Laaurent/six-head-meet/releases/tag/v0.1.0
