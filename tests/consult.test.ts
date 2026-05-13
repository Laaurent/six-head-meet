/**
 * Tests d'intégration pour handleConsult — couvre les 5 cas E2E Phase 4 :
 *   A. Happy path (Request/Response valides)
 *   B. REQUEST_INVALID (payload mal formé)
 *   C. FM-2.3 (context_summary > 800 chars)
 *   D. AGENT_NOT_FOUND
 *   E. FM-1.5 DEPTH_EXCEEDED
 *
 * Stratégie : workspace + AGENTS_DIR temporaires, mock de `spawnClaude` pour
 * éviter de lancer un vrai sous-process `claude` (coût + non-déterminisme).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { _resetSchemaCache } from "../src/schema-loader.js";
import type { SpawnResult } from "../src/types.js";

// Mock spawn AVANT l'import du module sous test (hoisting vitest).
vi.mock("../src/spawn.js", () => ({
  spawnClaude: vi.fn(),
}));

import { spawnClaude } from "../src/spawn.js";
import { handleConsult } from "../src/tools/consult.js";

// ── Setup workspace ───────────────────────────────────────────────────────────

const HANDOFF_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "test/handoff.schema.json",
  $defs: {
    request: {
      type: "object",
      required: ["from_agent", "to_agent", "task"],
      additionalProperties: false,
      properties: {
        from_agent: { type: "string" },
        to_agent: { type: "string" },
        task: { type: "string", minLength: 5, maxLength: 500 },
        constraints: { type: "array", items: { type: "string" } },
        prior_state: {
          type: "object",
          additionalProperties: false,
          properties: {
            context_summary: { type: "string", maxLength: 800 },
            refs: { type: "array", items: { type: "string" } },
          },
        },
      },
    },
    response: {
      type: "object",
      required: ["result", "status"],
      additionalProperties: false,
      properties: {
        result: { type: "string" },
        status: {
          type: "string",
          enum: ["answered", "needs_info", "blocked", "escalate_to_user"],
        },
        next_agent: { type: "string" },
        tokens_used: { type: "number", minimum: 0 },
      },
    },
  },
  oneOf: [{ $ref: "#/$defs/request" }, { $ref: "#/$defs/response" }],
};

interface TestEnv {
  workspace: string;
  agentsDir: string;
  logDir: string;
}

function makeTestEnv(): TestEnv {
  const root = path.join(
    os.tmpdir(),
    `six-head-meet-e2e-${process.pid}-${crypto.randomBytes(4).toString("hex")}`
  );
  const agentsDir = path.join(root, ".claude", "agents");
  const formatDir = path.join(root, ".claude", "_format");
  const logDir = path.join(root, "_tmp", "agent-consult");
  fs.mkdirSync(agentsDir, { recursive: true });
  fs.mkdirSync(formatDir, { recursive: true });
  fs.mkdirSync(logDir, { recursive: true });

  fs.writeFileSync(
    path.join(formatDir, "handoff.schema.json"),
    JSON.stringify(HANDOFF_SCHEMA, null, 2),
    "utf-8"
  );

  // echo-tester minimal — frontmatter complet
  fs.writeFileSync(
    path.join(agentsDir, "echo-tester.md"),
    `---
name: echo-tester
description: Agent technique de test E2E — renvoie la task entre quotes.
model: claude-haiku-4-5-20251001
version: 2.0.0
tools: [Read]
trigger: à la demande
---

## Mission

Pour les tests E2E uniquement. Renvoyer la task entre quotes.
`,
    "utf-8"
  );

  return { workspace: root, agentsDir, logDir };
}

function cleanup(env: TestEnv): void {
  try {
    fs.rmSync(env.workspace, { recursive: true, force: true });
  } catch {
    /* best effort */
  }
}

function setEnv(env: TestEnv): void {
  process.env.AGENTS_DIR = env.agentsDir;
  process.env.WORKSPACE_ROOT = env.workspace;
  process.env.AGENT_CONSULT_LOG_DIR = env.logDir;
  process.env.AGENT_NAME = "matteo";
  delete process.env.AGENT_CONSULT_DEPTH;
  delete process.env.AGENT_CONSULT_MAX_DEPTH;
}

function readLogLines(env: TestEnv): Array<Record<string, unknown>> {
  const date = new Date().toISOString().slice(0, 10);
  const logFile = path.join(env.logDir, `log-${date}.jsonl`);
  if (!fs.existsSync(logFile)) return [];
  const raw = fs.readFileSync(logFile, "utf-8").trim();
  if (!raw) return [];
  return raw.split("\n").map((line) => JSON.parse(line));
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("handleConsult — E2E Phase 4", () => {
  let env: TestEnv;

  beforeEach(() => {
    _resetSchemaCache();
    env = makeTestEnv();
    setEnv(env);
    vi.mocked(spawnClaude).mockReset();
  });

  afterEach(() => {
    cleanup(env);
    _resetSchemaCache();
    delete process.env.AGENTS_DIR;
    delete process.env.WORKSPACE_ROOT;
    delete process.env.AGENT_CONSULT_LOG_DIR;
    delete process.env.AGENT_NAME;
    delete process.env.AGENT_CONSULT_DEPTH;
    delete process.env.AGENT_CONSULT_MAX_DEPTH;
  });

  // ── A. Happy path ──────────────────────────────────────────────────────────
  it("A. happy path — Request valide + spawn success → status answered, log validation_status:ok, mast_code:null", async () => {
    const spawnSuccess: SpawnResult = {
      status: "success",
      result: '"hello world"',
      tokensIn: 100,
      tokensOut: 50,
      durationMs: 1234,
    };
    vi.mocked(spawnClaude).mockResolvedValue(spawnSuccess);

    const result = await handleConsult({
      to_agent: "echo-tester",
      task: "Echo: hello world",
      constraints: ["≤ 1 ligne"],
    });

    expect(result.isError).toBe(false);
    expect(result.content[0].text).toBe('"hello world"');

    const logs = readLogLines(env);
    expect(logs).toHaveLength(1);
    expect(logs[0].status).toBe("answered");
    expect(logs[0].spawn_status).toBe("success");
    expect(logs[0].validation_status).toBe("ok");
    expect(logs[0].mast_code).toBeNull();
    expect(logs[0].tokens_used).toBe(150);
  });

  // ── B. REQUEST_INVALID — task trop court ───────────────────────────────────
  it("B. REQUEST_INVALID — task < 5 chars → erreur + log validation_status:request_invalid", async () => {
    const result = await handleConsult({
      to_agent: "echo-tester",
      task: "hi", // 2 chars < 5
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("REQUEST_INVALID");

    const logs = readLogLines(env);
    expect(logs).toHaveLength(1);
    expect(logs[0].validation_status).toBe("request_invalid");
    expect(logs[0].mast_code).toBeNull(); // task minLength n'est pas FM-2.3
    expect(spawnClaude).not.toHaveBeenCalled();
  });

  // ── C. FM-2.3 — context_summary > 800 chars ────────────────────────────────
  it("C. FM-2.3 — prior_state.context_summary > 800 chars → REQUEST_INVALID + mast_code:FM-2.3", async () => {
    const longSummary = "x".repeat(801);
    const result = await handleConsult({
      to_agent: "echo-tester",
      task: "Echo something",
      prior_state: { context_summary: longSummary },
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("REQUEST_INVALID");

    const logs = readLogLines(env);
    expect(logs).toHaveLength(1);
    expect(logs[0].validation_status).toBe("request_invalid");
    expect(logs[0].mast_code).toBe("FM-2.3");
    expect(spawnClaude).not.toHaveBeenCalled();
  });

  // ── D. AGENT_NOT_FOUND ─────────────────────────────────────────────────────
  it("D. AGENT_NOT_FOUND — agent inexistant → erreur + log standard, pas MAST", async () => {
    const result = await handleConsult({
      to_agent: "ghost-agent",
      task: "Echo something",
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("AGENT_NOT_FOUND");

    const logs = readLogLines(env);
    expect(logs).toHaveLength(1);
    expect(logs[0].validation_status).toBe("ok"); // Request était valide
    expect(logs[0].spawn_status).toBe("spawn_error"); // agent loader fail
    expect(logs[0].mast_code).toBeNull();
    expect(spawnClaude).not.toHaveBeenCalled();
  });

  // ── E. FM-1.5 — DEPTH_EXCEEDED ─────────────────────────────────────────────
  it("E. FM-1.5 — DEPTH_EXCEEDED quand depth >= max → status blocked + mast_code:FM-1.5", async () => {
    process.env.AGENT_CONSULT_DEPTH = "3";
    process.env.AGENT_CONSULT_MAX_DEPTH = "3";

    const result = await handleConsult({
      to_agent: "echo-tester",
      task: "Echo something",
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("DEPTH_EXCEEDED");

    const logs = readLogLines(env);
    expect(logs).toHaveLength(1);
    expect(logs[0].status).toBe("blocked");
    expect(logs[0].spawn_status).toBe("depth_exceeded");
    expect(logs[0].validation_status).toBe("ok"); // Request valide, c'est la depth qui pique
    expect(logs[0].mast_code).toBe("FM-1.5");
    expect(spawnClaude).not.toHaveBeenCalled();
  });

  // ── F. Bonus — FM-1.5 timeout (mock spawn timeout) ─────────────────────────
  it("F. FM-1.5 — spawn timeout → status blocked + mast_code:FM-1.5", async () => {
    vi.mocked(spawnClaude).mockResolvedValue({
      status: "timeout",
      errorCode: "SPAWN_TIMEOUT",
      errorMessage: "test timeout",
      durationMs: 120000,
    });

    const result = await handleConsult({
      to_agent: "echo-tester",
      task: "Echo something",
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("SPAWN_TIMEOUT");

    const logs = readLogLines(env);
    expect(logs).toHaveLength(1);
    expect(logs[0].status).toBe("blocked");
    expect(logs[0].spawn_status).toBe("timeout");
    expect(logs[0].mast_code).toBe("FM-1.5");
  });
});
