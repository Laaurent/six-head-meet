import fs from "node:fs";
import path from "node:path";
import type { LogEntry } from "./types.js";

function getLogDir(): string {
  return (
    process.env.AGENT_CONSULT_LOG_DIR ??
    path.join(process.cwd(), "_tmp", "agent-consult")
  );
}

function shouldLogBodies(): boolean {
  return process.env.AGENT_CONSULT_LOG_BODIES === "true";
}

function summarize(text: string, max = 120): string {
  if (text.length <= max) return text;
  return text.slice(0, max) + "...";
}

export function logConsultation(entry: LogEntry): void {
  const logDir = getLogDir();
  fs.mkdirSync(logDir, { recursive: true });

  const date = new Date().toISOString().slice(0, 10); // "YYYY-MM-DD"
  const logFile = path.join(logDir, `log-${date}.jsonl`);

  const logBodies = shouldLogBodies();

  // Construire l'entrée — les champs question/answer sont optionnels
  const record: Record<string, unknown> = {
    ts: entry.ts,
    from_agent: entry.from_agent,
    to_agent: entry.to_agent,
    question_summary: summarize(entry.question_summary),
    answer_summary: summarize(entry.answer_summary),
    tokens_in: entry.tokens_in,
    tokens_out: entry.tokens_out,
    duration_ms: entry.duration_ms,
    depth: entry.depth,
    status: entry.status,
  };

  // allowed_tools est toujours loggé (auditabilité sécurité, pas conditionné à LOG_BODIES)
  if (entry.allowed_tools !== undefined) {
    record.allowed_tools = entry.allowed_tools;
  }

  if (logBodies) {
    if (entry.question !== undefined) record.question = entry.question;
    if (entry.answer !== undefined) record.answer = entry.answer;
  }

  fs.appendFileSync(logFile, JSON.stringify(record) + "\n", "utf-8");
}

export function makeLogEntry(
  params: Omit<LogEntry, "ts">
): LogEntry {
  return { ts: new Date().toISOString(), ...params };
}
