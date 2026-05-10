import {
  checkDepth,
  getCurrentDepth,
  validateAgentName,
  DepthExceededError,
  InvalidAgentNameError,
} from "../guards.js";
import { loadAgent } from "../agent-loader.js";
import { buildSubProcessMcpConfig, cleanupMcpConfigFile } from "../mcp-config.js";
import { spawnClaude } from "../spawn.js";
import { logConsultation, makeLogEntry } from "../logger.js";

const DEFAULT_TIMEOUT_MS = parseInt(
  process.env.AGENT_CONSULT_TIMEOUT_MS ?? "120000",
  10
);

const WORKSPACE_ROOT =
  process.env.WORKSPACE_ROOT ?? process.cwd();

const FROM_AGENT = process.env.AGENT_NAME ?? "unknown";

export interface ConsultInput {
  agent_name: string;
  question: string;
  timeout_ms?: number;
}

export type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  isError: boolean;
};

function errorResult(text: string): ToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

function successResult(text: string): ToolResult {
  return { content: [{ type: "text", text }], isError: false };
}

export async function handleConsult(input: ConsultInput): Promise<ToolResult> {
  const { agent_name, question, timeout_ms } = input;
  const timeoutMs = timeout_ms ?? DEFAULT_TIMEOUT_MS;
  const depth = getCurrentDepth();

  // 1. Validation du nom
  try {
    validateAgentName(agent_name);
  } catch (err) {
    if (err instanceof InvalidAgentNameError) {
      return errorResult(err.message);
    }
    return errorResult(`INVALID_AGENT_NAME: ${String(err)}`);
  }

  // 2. Garde-fou anti-récursion
  try {
    checkDepth();
  } catch (err) {
    if (err instanceof DepthExceededError) {
      return errorResult(err.message);
    }
    return errorResult(`DEPTH_EXCEEDED: ${String(err)}`);
  }

  // 3. Charger l'agent
  let systemPrompt: string;
  let mcpTools: string[];

  try {
    const loaded = loadAgent(agent_name);
    systemPrompt = loaded.systemPrompt;
    mcpTools = loaded.meta.mcp_tools;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return errorResult(msg);
  }

  // 4 + 5. Construire config MCP + spawner — cleanup garantie dans le finally
  let mcpConfigPath: string | undefined;
  let spawnResult: Awaited<ReturnType<typeof spawnClaude>> | undefined;
  try {
    try {
      mcpConfigPath = await buildSubProcessMcpConfig(mcpTools, WORKSPACE_ROOT);
    } catch {
      // Non-bloquant : spawn sans config MCP
      mcpConfigPath = undefined;
    }
    spawnResult = await spawnClaude(systemPrompt, question, mcpConfigPath, timeoutMs);
  } finally {
    cleanupMcpConfigFile(mcpConfigPath);
  }

  // spawnClaude ne throw jamais (Promise interne) — mais TS l'ignore sans assertion
  if (spawnResult === undefined) {
    return errorResult("SPAWN_ERROR: spawnClaude n'a pas retourné de résultat");
  }

  // 6. Logger — B2: décision LOG_BODIES déléguée entièrement à logger.ts
  const answerText =
    spawnResult.status === "success" ? spawnResult.result : "";
  const questionSummary =
    question.length > 120 ? question.slice(0, 120) + "..." : question;
  const answerSummary =
    answerText.length > 120 ? answerText.slice(0, 120) + "..." : answerText;

  logConsultation(
    makeLogEntry({
      from_agent: FROM_AGENT,
      to_agent: agent_name,
      question_summary: questionSummary,
      answer_summary: answerSummary,
      tokens_in:
        spawnResult.status === "success" ? spawnResult.tokensIn : 0,
      tokens_out:
        spawnResult.status === "success" ? spawnResult.tokensOut : 0,
      duration_ms: spawnResult.durationMs,
      depth,
      status: spawnResult.status,
      // Toujours passer question + answer : c'est logger.ts qui décide de les écrire
      question,
      answer: answerText,
    })
  );

  // 7. Retour
  if (spawnResult.status === "success") {
    return successResult(spawnResult.result);
  }

  return errorResult(
    `${spawnResult.errorCode}: ${spawnResult.errorMessage}`
  );
}
