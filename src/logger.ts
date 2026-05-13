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

  // Construire l'entrée — l'ordre des clés est stable pour faciliter la lecture
  // des logs JSONL (jq, grep), même si JSONL ne le garantit pas formellement.
  const record: Record<string, unknown> = {
    ts: entry.ts,
    from_agent: entry.from_agent,
    to_agent: entry.to_agent,
    question_summary: summarize(entry.question_summary),
    answer_summary: summarize(entry.answer_summary),
    tokens_in: entry.tokens_in,
    tokens_out: entry.tokens_out,
    tokens_used: entry.tokens_used,
    duration_ms: entry.duration_ms,
    depth: entry.depth,
    status: entry.status,                       // handoff status (answered | blocked | …)
    spawn_status: entry.spawn_status,           // statut interne du spawn
    validation_status: entry.validation_status, // ok | request_invalid | response_invalid
    mast_code: entry.mast_code,                 // null | "FM-1.5" | "FM-2.3"
  };

  // allowed_tools : auditabilité sécurité (pas conditionnée à LOG_BODIES)
  if (entry.allowed_tools !== undefined) {
    record.allowed_tools = entry.allowed_tools;
  }

  if (logBodies) {
    if (entry.question !== undefined) record.question = entry.question;
    if (entry.answer !== undefined) record.answer = entry.answer;
    if (entry.request !== undefined) record.request = entry.request;
    if (entry.response !== undefined) record.response = entry.response;
  }

  fs.appendFileSync(logFile, JSON.stringify(record) + "\n", "utf-8");
}

export function makeLogEntry(
  params: Omit<LogEntry, "ts">
): LogEntry {
  return { ts: new Date().toISOString(), ...params };
}
