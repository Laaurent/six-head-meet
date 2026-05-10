export interface AgentMeta {
  name: string;
  description: string;
  file: string;
  mcp_tools: string[];
  tools: string[];
}

export interface LoadedAgent {
  systemPrompt: string;
  meta: AgentMeta;
}

export interface SpawnSuccess {
  status: "success";
  result: string;
  tokensIn: number;
  tokensOut: number;
  durationMs: number;
}

export interface SpawnFailure {
  status: "timeout" | "spawn_error" | "parse_error" | "depth_exceeded";
  errorCode: "SPAWN_ERROR" | "SPAWN_TIMEOUT" | "SPAWN_PARSE_ERROR";
  errorMessage: string;
  durationMs: number;
}

export type SpawnResult = SpawnSuccess | SpawnFailure;

export type LogStatus =
  | "success"
  | "timeout"
  | "spawn_error"
  | "parse_error"
  | "depth_exceeded";

export interface LogEntry {
  ts: string;
  from_agent: string;
  to_agent: string;
  question_summary: string;
  answer_summary: string;
  tokens_in: number;
  tokens_out: number;
  duration_ms: number;
  depth: number;
  status: LogStatus;
  question?: string;
  answer?: string;
  allowed_tools?: string[];
}
