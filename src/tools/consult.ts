import { checkDepth, getCurrentDepth, validateAgentName } from "../guards.js";
import { ToolError } from "../errors.js";
import { loadAgent } from "../agent-loader.js";
import { buildSubProcessMcpConfig, cleanupMcpConfigFile } from "../mcp-config.js";
import { spawnClaude } from "../spawn.js";
import { logConsultation, makeLogEntry } from "../logger.js";
import { getDefaultTimeoutMs, getFromAgent, getWorkspaceRoot } from "../config.js";
import { errorResult, successResult, type ToolResult } from "./result.js";
import { buildAllowedTools, buildDisallowedTools } from "../tools-policy.js";
import { validateRequest, validateResponse } from "../schema-loader.js";
import {
  detectMastFromRequestErrors,
  mapSpawnToHandoffStatus,
  mapSpawnToMast,
} from "../mast-mapping.js";
import type {
  HandoffRequest,
  HandoffResponse,
  MastCode,
  SpawnResult,
  SpawnStatus,
  ValidationStatus,
} from "../types.js";

/**
 * Input du tool `consult` v0.2.0 — aligné sur `$defs.request` du handoff schema.
 * `from_agent` est volontairement absent : rempli côté serveur depuis
 * `process.env.AGENT_NAME` (anti-spoofing).
 */
export interface ConsultInput {
  to_agent: string;
  task: string;
  constraints?: string[];
  prior_state?: {
    context_summary?: string;
    refs?: string[];
  };
  timeout_ms?: number;
}

function summarize(text: string, max = 120): string {
  return text.length > max ? text.slice(0, max) + "..." : text;
}

/** Lit `AGENT_CONSULT_LOG_BODIES=true` pour conditionner la log de payloads. */
function shouldLogBodies(): boolean {
  return process.env.AGENT_CONSULT_LOG_BODIES === "true";
}

export async function handleConsult(input: ConsultInput): Promise<ToolResult> {
  const { to_agent, task, constraints, prior_state, timeout_ms } = input;
  const timeoutMs = timeout_ms ?? getDefaultTimeoutMs();
  const depth = getCurrentDepth();
  const fromAgent = getFromAgent();
  const workspaceRoot = getWorkspaceRoot();

  // 1. Assembler la Request canonique (from_agent injecté serveur, anti-spoofing).
  const request: HandoffRequest = {
    from_agent: fromAgent,
    to_agent,
    task,
    ...(constraints !== undefined && { constraints }),
    ...(prior_state !== undefined && { prior_state }),
  };

  // 2. Valider contre handoff.schema.json $defs.request.
  const validation = validateRequest(request, workspaceRoot);
  if (!validation.valid) {
    const mastCode = detectMastFromRequestErrors(validation.errors);
    const detail = validation.summary ?? "schema validation failed";

    logConsultation(
      makeLogEntry({
        from_agent: fromAgent,
        to_agent,
        question_summary: summarize(task),
        answer_summary: "",
        tokens_in: 0,
        tokens_out: 0,
        tokens_used: 0,
        duration_ms: 0,
        depth,
        status: "blocked",
        spawn_status: "spawn_error",
        validation_status: "request_invalid",
        mast_code: mastCode,
        question: task,
        answer: "",
        ...(shouldLogBodies() && { request }),
      })
    );

    return errorResult("REQUEST_INVALID", detail);
  }

  // 3. Validation nom + garde-fou anti-récursion + 4. chargement agent.
  // Toutes ces étapes throw `ToolError` ; on convertit en errorResult avec log.
  let systemPrompt: string;
  let mcpTools: string[];
  let allowedTools: string[];
  const disallowedTools = buildDisallowedTools();
  try {
    validateAgentName(to_agent);
    checkDepth();
    const loaded = loadAgent(to_agent);
    systemPrompt = loaded.systemPrompt;
    mcpTools = loaded.meta.mcp_tools;
    allowedTools = buildAllowedTools(loaded.meta.tools);
  } catch (err) {
    if (err instanceof ToolError) {
      // Mapper certains codes en MAST FM-1.5 (DEPTH_EXCEEDED uniquement).
      const mastCode: MastCode = err.code === "DEPTH_EXCEEDED" ? "FM-1.5" : null;
      const spawnStatus: SpawnStatus =
        err.code === "DEPTH_EXCEEDED" ? "depth_exceeded" : "spawn_error";

      logConsultation(
        makeLogEntry({
          from_agent: fromAgent,
          to_agent,
          question_summary: summarize(task),
          answer_summary: "",
          tokens_in: 0,
          tokens_out: 0,
          tokens_used: 0,
          duration_ms: 0,
          depth,
          status: "blocked",
          spawn_status: spawnStatus,
          validation_status: "ok",
          mast_code: mastCode,
          question: task,
          answer: "",
          ...(shouldLogBodies() && { request }),
        })
      );

      return errorResult(err.code, err.message);
    }
    throw err;
  }

  // 5 + 6. Construire config MCP + spawner — cleanup garantie dans le finally.
  let mcpConfigPath: string | undefined;
  let spawnResult: SpawnResult | undefined;
  try {
    try {
      mcpConfigPath = await buildSubProcessMcpConfig(mcpTools, workspaceRoot);
    } catch {
      mcpConfigPath = undefined;
    }
    spawnResult = await spawnClaude(
      to_agent,
      systemPrompt,
      task,
      mcpConfigPath,
      timeoutMs,
      allowedTools,
      disallowedTools
    );
  } finally {
    cleanupMcpConfigFile(mcpConfigPath);
  }

  // 7. Construire Response handoff (mapping spawn → response).
  const spawnStatus = spawnResult.status;
  const handoffStatus = mapSpawnToHandoffStatus(spawnStatus);
  const mastCode = mapSpawnToMast(spawnStatus);
  const answerText = spawnResult.status === "success" ? spawnResult.result : "";
  const tokensIn = spawnResult.status === "success" ? spawnResult.tokensIn : 0;
  const tokensOut = spawnResult.status === "success" ? spawnResult.tokensOut : 0;

  const response: HandoffResponse = {
    result: answerText,
    status: handoffStatus,
    tokens_used: tokensIn + tokensOut,
  };

  // 8. Valider Response (défense — devrait toujours passer).
  const respValidation = validateResponse(response, workspaceRoot);
  const validationStatus: ValidationStatus = respValidation.valid
    ? "ok"
    : "response_invalid";

  // 9. Logger entrée enrichie.
  logConsultation(
    makeLogEntry({
      from_agent: fromAgent,
      to_agent,
      question_summary: summarize(task),
      answer_summary: summarize(answerText),
      tokens_in: tokensIn,
      tokens_out: tokensOut,
      tokens_used: tokensIn + tokensOut,
      duration_ms: spawnResult.durationMs,
      depth,
      status: handoffStatus,
      spawn_status: spawnStatus,
      validation_status: validationStatus,
      mast_code: mastCode,
      question: task,
      answer: answerText,
      allowed_tools: allowedTools,
      ...(shouldLogBodies() && { request, response }),
    })
  );

  // 10. Retour.
  if (spawnResult.status === "success") {
    return successResult(spawnResult.result);
  }
  return errorResult(spawnResult.errorCode, spawnResult.errorMessage);
}
