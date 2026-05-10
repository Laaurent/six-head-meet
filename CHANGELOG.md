# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
