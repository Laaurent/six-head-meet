import { checkDepth, getCurrentDepth, validateAgentName } from "../guards.js";
import { ToolError } from "../errors.js";
import { loadAgent } from "../agent-loader.js";
import { buildSubProcessMcpConfig, cleanupMcpConfigFile } from "../mcp-config.js";
import { spawnClaude } from "../spawn.js";
import { logConsultation, makeLogEntry } from "../logger.js";
import { getDefaultTimeoutMs, getFromAgent, getWorkspaceRoot } from "../config.js";
import { errorResult, successResult, type ToolResult } from "./result.js";
import { buildAllowedTools, buildDisallowedTools } from "../tools-policy.js";

export interface ConsultInput {
  agent_name: string;
  question: string;
  timeout_ms?: number;
}

function summarize(text: string, max = 120): string {
  return text.length > max ? text.slice(0, max) + "..." : text;
}

export async function handleConsult(input: ConsultInput): Promise<ToolResult> {
  const { agent_name, question, timeout_ms } = input;
  const timeoutMs = timeout_ms ?? getDefaultTimeoutMs();
  const depth = getCurrentDepth();

  // 1 + 2. Validation du nom + garde-fou anti-récursion + 3. chargement agent.
  // Toutes ces étapes throw `ToolError` (sous-classe ou directe) ; les autres
  // erreurs sont laissées remonter (vrai bug).
  let systemPrompt: string;
  let mcpTools: string[];
  let allowedTools: string[];
  const disallowedTools = buildDisallowedTools();
  try {
    validateAgentName(agent_name);
    checkDepth();
    const loaded = loadAgent(agent_name);
    systemPrompt = loaded.systemPrompt;
    mcpTools = loaded.meta.mcp_tools;
    allowedTools = buildAllowedTools(loaded.meta.tools);
  } catch (err) {
    if (err instanceof ToolError) {
      return errorResult(err.code, err.message);
    }
    throw err;
  }

  // 4 + 5. Construire config MCP + spawner — cleanup garantie dans le finally
  let mcpConfigPath: string | undefined;
  let spawnResult: Awaited<ReturnType<typeof spawnClaude>> | undefined;
  try {
    try {
      mcpConfigPath = await buildSubProcessMcpConfig(mcpTools, getWorkspaceRoot());
    } catch {
      // Non-bloquant : spawn sans config MCP
      mcpConfigPath = undefined;
    }
    spawnResult = await spawnClaude(
      agent_name,
      systemPrompt,
      question,
      mcpConfigPath,
      timeoutMs,
      allowedTools,
      disallowedTools
    );
  } finally {
    cleanupMcpConfigFile(mcpConfigPath);
  }

  // 6. Logger — B2: décision LOG_BODIES déléguée entièrement à logger.ts
  const answerText =
    spawnResult.status === "success" ? spawnResult.result : "";

  logConsultation(
    makeLogEntry({
      from_agent: getFromAgent(),
      to_agent: agent_name,
      question_summary: summarize(question),
      answer_summary: summarize(answerText),
      tokens_in: spawnResult.status === "success" ? spawnResult.tokensIn : 0,
      tokens_out: spawnResult.status === "success" ? spawnResult.tokensOut : 0,
      duration_ms: spawnResult.durationMs,
      depth,
      status: spawnResult.status,
      // Toujours passer question + answer : c'est logger.ts qui décide de les écrire
      question,
      answer: answerText,
      allowed_tools: allowedTools,
    })
  );

  // 7. Retour
  if (spawnResult.status === "success") {
    return successResult(spawnResult.result);
  }
  return errorResult(spawnResult.errorCode, spawnResult.errorMessage);
}
