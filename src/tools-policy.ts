/**
 * Politique de filtrage des tools passés au sub-process claude.
 *
 * Objectif : fermer le trou de bypass du recursion guard.
 * Un agent dont le frontmatter déclare `Bash` ou `PowerShell` pourrait spawn
 * `claude -p` et ainsi échapper au compteur de profondeur AGENT_CONSULT_DEPTH.
 *
 * Stratégie : utiliser `--disallowed-tools` avec les patterns couvrant tous les
 * chemins d'accès connus au binaire claude. Le CLI supporte la syntaxe glob
 * `Bash(pattern *)` (espace comme séparateur dans le pattern).
 */

/**
 * Patterns passés à `--disallowed-tools` pour bloquer l'invocation de claude
 * depuis un sub-process. Syntaxe : `Tool(prefix *)` (glob CLI Claude Code).
 */
export const FORBIDDEN_TOOL_PATTERNS: string[] = [
  "Bash(claude *)",
  "Bash(claude.exe *)",
  "Bash(claude.cmd *)",
  "Bash(npx claude *)",
  "Bash(npx.cmd claude *)",
  "PowerShell(claude *)",
  "PowerShell(claude.exe *)",
];

/**
 * Liste de fallback si le frontmatter ne déclare aucun tool.
 * On ne laisse pas un agent tourner avec tous les tools par défaut —
 * on restreint au minimum utile pour de la consultation.
 */
export const DEFAULT_FALLBACK_TOOLS: string[] = [
  "Read",
  "Write",
  "Edit",
  "Glob",
  "Grep",
];

/**
 * Retourne la liste `--allowed-tools` à passer au sub-process.
 * Si le frontmatter est vide → fallback minimal.
 * Les patterns FORBIDDEN ne sont jamais dans allowed-tools (ils sont bloqués
 * via --disallowed-tools de toute façon, mais on nettoie par cohérence).
 *
 * Note : pour `Bash` et `PowerShell` déclarés sans pattern (wildcards bruts),
 * on les laisse passer — le blocage des sous-chemins claude se fait via
 * --disallowed-tools. Retirer `Bash` entier serait trop restrictif pour des
 * agents légitimes (ex: Zoe qui utilise git, npm, etc.).
 */
export function buildAllowedTools(frontmatterTools: string[]): string[] {
  const source =
    frontmatterTools.length > 0 ? frontmatterTools : DEFAULT_FALLBACK_TOOLS;

  // On retire les patterns FORBIDDEN de la liste allowed par cohérence,
  // même si --disallowed-tools les bloquera de toute façon.
  return source.filter((t) => !FORBIDDEN_TOOL_PATTERNS.includes(t));
}

/**
 * Retourne la liste `--disallowed-tools` : toujours les FORBIDDEN_TOOL_PATTERNS.
 * Ce flag est systématiquement appliqué, quelle que soit la whitelist.
 */
export function buildDisallowedTools(): string[] {
  return [...FORBIDDEN_TOOL_PATTERNS];
}
