import { spawn } from "node:child_process";
import { getCurrentDepth, getMaxDepth } from "./guards.js";
import type { SpawnResult } from "./types.js";

interface ClaudeJsonOutput {
  type: string;
  subtype?: string;
  result?: string;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
}

export async function spawnClaude(
  agentName: string,
  systemPrompt: string,
  question: string,
  mcpConfigPath: string | undefined,
  timeoutMs: number,
  allowedTools: string[],
  disallowedTools: string[]
): Promise<SpawnResult> {
  const startTime = Date.now();

  const args: string[] = [
    "--output-format", "json",
    "--append-system-prompt", systemPrompt,
  ];

  if (mcpConfigPath) {
    args.push("--mcp-config", mcpConfigPath);
  }

  if (allowedTools.length > 0) {
    args.push("--allowed-tools", ...allowedTools);
  }

  if (disallowedTools.length > 0) {
    args.push("--disallowed-tools", ...disallowedTools);
  }

  args.push("-p", question);

  // Les vars de garde-fou sont propagées via l'env du child process,
  // pas via un flag CLI (claude -p n'a pas de --env). Elles sont héritées
  // par les MCP servers du sub-process via l'inheritance standard de stdio.
  // AGENT_NAME identifie le sub-process comme étant l'agent cible : si cet
  // agent appelle à son tour `consult`, le log B → C portera from_agent=B.
  const childEnv = {
    ...process.env,
    AGENT_NAME: agentName,
    AGENT_CONSULT_DEPTH: String(getCurrentDepth() + 1),
    AGENT_CONSULT_MAX_DEPTH: String(getMaxDepth()),
  };

  return new Promise<SpawnResult>((resolve) => {
    let child: ReturnType<typeof spawn>;

    try {
      child = spawn("claude", args, {
        stdio: ["ignore", "pipe", "pipe"],
        env: childEnv,
      });
    } catch (err) {
      resolve({
        status: "spawn_error",
        errorCode: "SPAWN_ERROR",
        errorMessage: `Impossible de démarrer claude: ${String(err)}`,
        durationMs: Date.now() - startTime,
      });
      return;
    }

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    child.stdout?.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf-8");
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf-8");
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      // SIGKILL en backup après 5s
      setTimeout(() => {
        try { child.kill("SIGKILL"); } catch { /* déjà mort */ }
      }, 5000);
    }, timeoutMs);

    child.on("close", (code) => {
      clearTimeout(timer);
      const durationMs = Date.now() - startTime;

      if (timedOut) {
        resolve({
          status: "timeout",
          errorCode: "SPAWN_TIMEOUT",
          errorMessage: `Le sub-process claude a dépassé le timeout de ${timeoutMs}ms`,
          durationMs,
        });
        return;
      }

      // Exit code 124 = timeout POSIX (ex: claude CLI qui gère son propre timeout)
      if (code === 124) {
        resolve({
          status: "timeout",
          errorCode: "SPAWN_TIMEOUT",
          errorMessage: `claude exit 124 (timeout interne)`,
          durationMs,
        });
        return;
      }

      if (code !== 0) {
        resolve({
          status: "spawn_error",
          errorCode: "SPAWN_ERROR",
          errorMessage: `claude a retourné exit code ${code}. stderr: ${stderr.slice(0, 500)}`,
          durationMs,
        });
        return;
      }

      let parsed: ClaudeJsonOutput;
      try {
        parsed = JSON.parse(stdout.trim()) as ClaudeJsonOutput;
      } catch {
        resolve({
          status: "parse_error",
          errorCode: "SPAWN_PARSE_ERROR",
          errorMessage: `Impossible de parser la sortie JSON de claude. stdout: ${stdout.slice(0, 500)}`,
          durationMs,
        });
        return;
      }

      if (parsed.type !== "result" || typeof parsed.result !== "string") {
        resolve({
          status: "parse_error",
          errorCode: "SPAWN_PARSE_ERROR",
          errorMessage: `Structure JSON inattendue (type="${parsed.type}", subtype="${parsed.subtype ?? "?"}"). stdout: ${stdout.slice(0, 300)}`,
          durationMs,
        });
        return;
      }

      resolve({
        status: "success",
        result: parsed.result,
        tokensIn: parsed.usage?.input_tokens ?? 0,
        tokensOut: parsed.usage?.output_tokens ?? 0,
        durationMs,
      });
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({
        status: "spawn_error",
        errorCode: "SPAWN_ERROR",
        errorMessage: `Erreur process: ${err.message}`,
        durationMs: Date.now() - startTime,
      });
    });
  });
}
