export type ToolErrorCode =
  | "INVALID_AGENT_NAME"
  | "AGENT_NOT_FOUND"
  | "AGENT_PARSE_ERROR"
  | "AGENTS_DIR_NOT_FOUND"
  | "AGENTS_DIR_EMPTY"
  | "DEPTH_EXCEEDED"
  | "SPAWN_ERROR"
  | "SPAWN_TIMEOUT"
  | "SPAWN_PARSE_ERROR"
  | "PATH_ESCAPE"
  | "REQUEST_INVALID";

export class ToolError extends Error {
  constructor(public readonly code: ToolErrorCode, message: string) {
    super(message);
    this.name = code;
  }
}

// Une ligne d'action en langage naturel par code, lue par le LLM appelant
// pour décider entre retry / fix_input / abandon (cf. design Iris).
export const ACTION_HINTS: Record<ToolErrorCode, string> = {
  INVALID_AGENT_NAME:
    "corriger le nom (pattern ^[a-z][a-z0-9-]{0,31}$) puis relancer.",
  AGENT_NOT_FOUND:
    "appeler list_agents pour vérifier les noms disponibles, ou abandonner si l'agent attendu n'est pas listé.",
  AGENT_PARSE_ERROR:
    "abandonner — frontmatter de l'agent invalide côté serveur (non réparable côté appelant).",
  AGENTS_DIR_NOT_FOUND:
    "abandonner — configuration serveur invalide (AGENTS_DIR absent).",
  AGENTS_DIR_EMPTY:
    "abandonner — aucun agent disponible côté serveur.",
  DEPTH_EXCEEDED:
    "abandonner — limite structurelle de profondeur de consultation atteinte.",
  SPAWN_ERROR:
    "retry possible — erreur transitoire au lancement du sub-process.",
  SPAWN_TIMEOUT:
    "relancer avec un timeout_ms plus élevé, ou simplifier la question.",
  SPAWN_PARSE_ERROR:
    "retry possible — sortie inattendue du sub-process claude.",
  PATH_ESCAPE:
    "abandonner — nom d'agent invalide tentant une sortie du dossier AGENTS_DIR.",
  REQUEST_INVALID:
    "corriger le payload selon handoff.schema.json ($defs.request : task 5-500 chars, prior_state.context_summary ≤ 800 chars, etc.) puis relancer.",
};
