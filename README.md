# six-head-meet

MCP server permettant à un agent Claude Code d'en consulter un autre de façon synchrone, au milieu d'une session active.

## Specs

Source de vérité dans le vault six-head : `notes/Spaces/projects/six-head-meet/`

- `specs/README.md` — vue d'ensemble + architecture
- `specs/tools-api.md` — schémas JSON-RPC des tools (`consult`, `list_agents`)
- `specs/mcp-config-passing.md` — passage de la config MCP au sub-process
- `specs/recursion-guard.md` — garde-fou de récursion (`AGENT_CONSULT_DEPTH`)
- `specs/logging.md` — schéma JSONL, rotation
- `specs/installation.md` — setup dans `.mcp.json`

## Build

```bash
npm install
npm run build
```

## Run (stdio)

```bash
node dist/index.js
```

Le serveur démarre sur stdio, prêt à recevoir un handshake MCP. Voir `specs/installation.md` pour l'enregistrement dans `.mcp.json`.

## Variables d'environnement

| Variable | Défaut |
|---|---|
| `AGENTS_DIR` | `{cwd}/.claude/agents` |
| `WORKSPACE_ROOT` | `{cwd}` |
| `AGENT_CONSULT_TIMEOUT_MS` | `120000` |
| `AGENT_CONSULT_MAX_DEPTH` | `3` |
| `AGENT_CONSULT_LOG_DIR` | `{WORKSPACE_ROOT}/_tmp/agent-consult` |
| `AGENT_CONSULT_LOG_BODIES` | `false` |
