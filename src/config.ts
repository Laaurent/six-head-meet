// Parsing centralisé des variables d'environnement.
// Lazy : chaque getter relit `process.env` à l'appel — pratique pour les tests
// et cohérent avec la lecture lazy déjà en place dans agent-loader/logger.

function safeParseInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function getDefaultTimeoutMs(): number {
  // Borné par le schéma Zod côté tool (5_000–600_000), mais on garde un
  // fallback explicite si la var d'env est absente ou non numérique.
  return safeParseInt(process.env.AGENT_CONSULT_TIMEOUT_MS, 120_000);
}

export function getWorkspaceRoot(): string {
  return process.env.WORKSPACE_ROOT ?? process.cwd();
}

export function getFromAgent(): string {
  return process.env.AGENT_NAME ?? "unknown";
}
