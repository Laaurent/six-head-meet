#!/usr/bin/env node
import fs from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { handleConsult } from "./tools/consult.js";
import { handleListAgents } from "./tools/list-agents.js";

// ── Startup environment checks (stderr only — no crash) ───────────────────────

if (!process.env.AGENTS_DIR) {
  console.error("[six-head-meet] WARN: AGENTS_DIR not set, falling back to cwd. See README.");
} else if (!fs.existsSync(process.env.AGENTS_DIR)) {
  console.error(`[six-head-meet] ERROR: AGENTS_DIR=${process.env.AGENTS_DIR} does not exist.`);
}

if (!process.env.WORKSPACE_ROOT) {
  console.error("[six-head-meet] WARN: WORKSPACE_ROOT not set, falling back to cwd. Agents with mcp_tools will not inherit MCP servers. See README.");
} else if (!fs.existsSync(process.env.WORKSPACE_ROOT)) {
  console.error(`[six-head-meet] ERROR: WORKSPACE_ROOT=${process.env.WORKSPACE_ROOT} does not exist.`);
}

// ── MCP server ────────────────────────────────────────────────────────────────

const server = new McpServer({
  name: "six-head-meet",
  version: "0.2.0",
});

server.tool(
  "list_agents",
  "List available agents defined in AGENTS_DIR, with their name, description, and declared mcp_tools. Call this before `consult` when the agent name or scope is uncertain.",
  {},
  () => handleListAgents()
);

server.tool(
  "consult",
  [
    "Consult an agent defined in AGENTS_DIR and return its text response.",
    "Spawns a claude sub-process. Latency: 30-120s.",
    "Input MUST follow the handoff Request schema (see .claude/_format/handoff.schema.json, $defs.request).",
    "DO NOT pass `from_agent` — it is injected server-side from the calling sub-process env (anti-spoofing).",
    "Fields: `to_agent` (required, agent name), `task` (required, 5-500 chars, closed question or instruction), `constraints` (optional, format/length expectations), `prior_state` (optional, `context_summary` ≤ 800 chars + `refs` array).",
    "Use when the question requires the expertise of a specific role; for factual lookups or direct code, answer without consulting. Identify the agent by the name returned by `list_agents`.",
  ].join(" "),
  {
    to_agent: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,31}$/)
      .describe(
        "Agent name to consult (filename without extension in AGENTS_DIR). Matches $defs.request.to_agent."
      ),
    task: z
      .string()
      .min(5)
      .max(500)
      .describe(
        "Closed question or precise task (5-500 chars). Matches $defs.request.task. Pas de prose ouverte."
      ),
    constraints: z
      .array(z.string())
      .optional()
      .describe(
        "Optional format/length constraints (ex: 'réponse ≤ 3 lignes', 'OK/KO + raison')."
      ),
    prior_state: z
      .object({
        context_summary: z
          .string()
          .max(800)
          .optional()
          .describe(
            "Concise context summary (≤ 800 chars). Pas de dump d'historique."
          ),
        refs: z
          .array(z.string())
          .optional()
          .describe(
            "File paths or URLs the consulted agent should read lazily — not their content."
          ),
      })
      .optional(),
    timeout_ms: z
      .number()
      .int()
      .min(5000)
      .max(600000)
      .optional()
      .describe("Timeout in ms (default: 120 000)."),
  },
  (input) => handleConsult(input)
);

await server.connect(new StdioServerTransport());
