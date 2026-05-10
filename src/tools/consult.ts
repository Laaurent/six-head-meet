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

  // 4. Construire la config MCP du sub-process
  let mcpConfigPath: string | undefined;
  try {
    mcpConfigPath = await buildSubProcessMcpConfig(mcpTools, WORKSPACE_ROOT);
  } catch {
    mcpConfigPath = undefined;
  }

  // 5. Spawner claude -p
  let spawnResult: Awaited<ReturnType<typeof spawnClaude>>;
  try {
    spawnResult = await spawnClaude(systemPrompt, question, mcpConfigPath, timeoutMs);
  } catch (err) {
    cleanupMcpConfigFile(mcpConfigPath);
    return errorResult(`SPAWN_ERROR: exception inattendue — ${String(err)}`);
  }
  cleanupMcpConfigFile(mcpConfigPath);

  // 6. Logger
  logConsultation(
    makeLogEntry({
      from_agent: FROM_AGENT,
      to_agent: agent_name,
      question_summary: question,
      answer_summary:
        spawnResult.status === "success" ? spawnResult.result : "",
      tokens_in:
        spawnResult.status === "success" ? spawnResult.tokensIn : 0,
      tokens_out:
        spawnResult.status === "success" ? spawnResult.tokensOut : 0,
      duration_ms: spawnResult.durationMs,
      depth,
      status: spawnResult.status,
      ...(process.env.AGENT_CONSULT_LOG_BODIES === "true"
        ? {
            question,
            answer:
              spawnResult.status === "success" ? spawnResult.result : "",
          }
        : {}),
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
