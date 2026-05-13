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

/** Statut interne du spawn (granulaire, audit serveur). */
export type SpawnStatus =
  | "success"
  | "timeout"
  | "spawn_error"
  | "parse_error"
  | "depth_exceeded";

/**
 * Statut Response aligné sur `.claude/_format/handoff.schema.json` $defs.response.
 * `needs_info` et `escalate_to_user` ne sont pas encore émis par v0.2.0 (réservés
 * pour évolution future — parsing de la réponse agent).
 */
export type HandoffStatus =
  | "answered"
  | "needs_info"
  | "blocked"
  | "escalate_to_user";

/** Statut validation Ajv pour observabilité dans le log. */
export type ValidationStatus = "ok" | "request_invalid" | "response_invalid";

/** Codes MAST surveillés côté MCP. Voir `.claude/_format/FAILURE_MODES.md`. */
export type MastCode = "FM-1.5" | "FM-2.3" | null;

/**
 * Request handoff conforme `$defs.request`. `from_agent` est rempli côté serveur
 * (anti-spoofing) avant validation Ajv ; l'agent appelant ne le passe pas.
 */
export interface HandoffRequest {
  from_agent: string;
  to_agent: string;
  task: string;
  constraints?: string[];
  prior_state?: {
    context_summary?: string;
    refs?: string[];
  };
}

/**
 * Response handoff conforme `$defs.response`. Construit côté MCP à partir du
 * résultat de spawn, mappée selon `SpawnStatus → HandoffStatus`.
 */
export interface HandoffResponse {
  result: string;
  status: HandoffStatus;
  next_agent?: string;
  tokens_used?: number;
}

export interface LogEntry {
  ts: string;
  from_agent: string;
  to_agent: string;
  question_summary: string;
  answer_summary: string;
  tokens_in: number;
  tokens_out: number;
  /** Somme `tokens_in + tokens_out`, alignée sur `tokens_used` du schéma Response. */
  tokens_used: number;
  duration_ms: number;
  depth: number;
  /** Statut handoff exposé à l'appelant (cf. HandoffStatus). */
  status: HandoffStatus;
  /** Statut interne du spawn (cf. SpawnStatus). */
  spawn_status: SpawnStatus;
  /** Statut de la validation Ajv (Request + Response). */
  validation_status: ValidationStatus;
  /** Code MAST surveillé. `null` si aucun n'applique. */
  mast_code: MastCode;
  /** Champs optionnels existants. */
  question?: string;
  answer?: string;
  allowed_tools?: string[];
  /** Payloads complets, gated par `AGENT_CONSULT_LOG_BODIES=true`. */
  request?: HandoffRequest;
  response?: HandoffResponse;
}
