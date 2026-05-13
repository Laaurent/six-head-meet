/**
 * Tests unitaires de schema-loader : validation Request/Response contre
 * `handoff.schema.json`, mode dégradé si schéma absent.
 *
 * Stratégie : on crée un workspace temporaire avec le schéma (recopié du repo
 * parent ou un schéma minimal de test). Pas de mocks fs, c'est plus fiable.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {
  validateRequest,
  validateResponse,
  _resetSchemaCache,
} from "../src/schema-loader.js";

// Schéma minimal aligné sur .claude/_format/handoff.schema.json v2.0.1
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

function makeTmpWorkspace(withSchema: boolean): string {
  const tmpRoot = path.join(
    os.tmpdir(),
    `six-head-meet-test-${process.pid}-${crypto.randomBytes(4).toString("hex")}`
  );
  fs.mkdirSync(path.join(tmpRoot, ".claude", "_format"), { recursive: true });
  if (withSchema) {
    fs.writeFileSync(
      path.join(tmpRoot, ".claude", "_format", "handoff.schema.json"),
      JSON.stringify(HANDOFF_SCHEMA, null, 2),
      "utf-8"
    );
  }
  return tmpRoot;
}

function cleanup(workspace: string): void {
  try {
    fs.rmSync(workspace, { recursive: true, force: true });
  } catch {
    /* best effort */
  }
}

describe("schema-loader — Request validation", () => {
  let workspace: string;

  beforeEach(() => {
    _resetSchemaCache();
    workspace = makeTmpWorkspace(true);
  });

  afterEach(() => {
    cleanup(workspace);
    _resetSchemaCache();
  });

  it("accepte une Request minimale valide", () => {
    const req = {
      from_agent: "matteo",
      to_agent: "iris",
      task: "Valide cette page Wiki avant publication.",
    };
    const result = validateRequest(req, workspace);
    expect(result.valid).toBe(true);
  });

  it("accepte une Request complète avec constraints et prior_state", () => {
    const req = {
      from_agent: "matteo",
      to_agent: "iris",
      task: "Valide cette page Wiki avant publication.",
      constraints: ["réponse ≤ 3 lignes", "OK/KO + raison"],
      prior_state: {
        context_summary: "Page distillée depuis 3 sources sur ADK.",
        refs: ["notes/Wiki/concepts/x.md", "notes/Sources/y.md"],
      },
    };
    const result = validateRequest(req, workspace);
    expect(result.valid).toBe(true);
  });

  it("rejette une Request sans `task`", () => {
    const req = { from_agent: "matteo", to_agent: "iris" };
    const result = validateRequest(req, workspace);
    expect(result.valid).toBe(false);
    expect(result.errors).toBeDefined();
  });

  it("rejette une Request avec `task` trop court (< 5 chars)", () => {
    const req = { from_agent: "matteo", to_agent: "iris", task: "hi" };
    const result = validateRequest(req, workspace);
    expect(result.valid).toBe(false);
    expect(result.errors?.some((e) => e.keyword === "minLength")).toBe(true);
  });

  it("rejette une Request avec `task` trop long (> 500 chars)", () => {
    const longTask = "x".repeat(501);
    const req = { from_agent: "matteo", to_agent: "iris", task: longTask };
    const result = validateRequest(req, workspace);
    expect(result.valid).toBe(false);
    expect(result.errors?.some((e) => e.keyword === "maxLength")).toBe(true);
  });

  it("rejette une Request avec context_summary > 800 chars", () => {
    const longSummary = "x".repeat(801);
    const req = {
      from_agent: "matteo",
      to_agent: "iris",
      task: "Valide cette page.",
      prior_state: { context_summary: longSummary },
    };
    const result = validateRequest(req, workspace);
    expect(result.valid).toBe(false);
    const err = result.errors?.find(
      (e) =>
        e.keyword === "maxLength" &&
        e.instancePath.includes("context_summary")
    );
    expect(err).toBeDefined();
  });

  it("rejette une propriété additionnelle", () => {
    const req = {
      from_agent: "matteo",
      to_agent: "iris",
      task: "Valide cette page.",
      unexpected: "field",
    };
    const result = validateRequest(req, workspace);
    expect(result.valid).toBe(false);
  });
});

describe("schema-loader — Response validation", () => {
  let workspace: string;

  beforeEach(() => {
    _resetSchemaCache();
    workspace = makeTmpWorkspace(true);
  });

  afterEach(() => {
    cleanup(workspace);
    _resetSchemaCache();
  });

  it("accepte une Response valide (answered)", () => {
    const resp = { result: "OK, cohérent.", status: "answered", tokens_used: 320 };
    const result = validateResponse(resp, workspace);
    expect(result.valid).toBe(true);
  });

  it("accepte une Response blocked", () => {
    const resp = { result: "timeout", status: "blocked" };
    const result = validateResponse(resp, workspace);
    expect(result.valid).toBe(true);
  });

  it("rejette une Response avec status invalide", () => {
    const resp = { result: "ok", status: "unknown" };
    const result = validateResponse(resp, workspace);
    expect(result.valid).toBe(false);
    expect(result.errors?.some((e) => e.keyword === "enum")).toBe(true);
  });

  it("rejette une Response sans `result`", () => {
    const resp = { status: "answered" };
    const result = validateResponse(resp, workspace);
    expect(result.valid).toBe(false);
  });

  it("rejette une Response sans `status`", () => {
    const resp = { result: "ok" };
    const result = validateResponse(resp, workspace);
    expect(result.valid).toBe(false);
  });
});

describe("schema-loader — mode dégradé", () => {
  let workspace: string;

  beforeEach(() => {
    _resetSchemaCache();
    workspace = makeTmpWorkspace(false); // schéma absent
  });

  afterEach(() => {
    cleanup(workspace);
    _resetSchemaCache();
  });

  it("validateRequest retourne valid:true quand le schéma est absent", () => {
    const req = { anything: "goes" };
    const result = validateRequest(req, workspace);
    expect(result.valid).toBe(true);
  });

  it("validateResponse retourne valid:true quand le schéma est absent", () => {
    const resp = { random: "stuff" };
    const result = validateResponse(resp, workspace);
    expect(result.valid).toBe(true);
  });
});
