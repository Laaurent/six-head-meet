/**
 * Mapping spawn statut + erreurs schéma vers codes MAST surveillés.
 * Voir `.claude/_format/FAILURE_MODES.md`.
 */
import type { ErrorObject } from "ajv";
import type { HandoffStatus, MastCode, SpawnStatus } from "./types.js";

/**
 * spawn status → handoff status (cf. $defs.response.status).
 * - success → answered
 * - * → blocked
 *
 * `needs_info` et `escalate_to_user` ne sont pas émis par v0.2.0.
 */
export function mapSpawnToHandoffStatus(spawnStatus: SpawnStatus): HandoffStatus {
  return spawnStatus === "success" ? "answered" : "blocked";
}

/**
 * spawn status → code MAST.
 * - timeout, depth_exceeded → FM-1.5 (termination issue)
 * - spawn_error, parse_error, success → null (pas un failure mode MAST)
 */
export function mapSpawnToMast(spawnStatus: SpawnStatus): MastCode {
  if (spawnStatus === "timeout" || spawnStatus === "depth_exceeded") {
    return "FM-1.5";
  }
  return null;
}

/**
 * Détecte les violations de schéma Request correspondant à un code MAST.
 * Aujourd'hui surveillé :
 * - `prior_state.context_summary` > 800 chars → FM-2.3 (information leakage).
 *
 * Retourne `null` si aucune correspondance.
 */
export function detectMastFromRequestErrors(
  errors: ErrorObject[] | undefined
): MastCode {
  if (!errors) return null;
  const fm23 = errors.some(
    (e) =>
      e.keyword === "maxLength" &&
      typeof e.instancePath === "string" &&
      e.instancePath.includes("context_summary")
  );
  return fm23 ? "FM-2.3" : null;
}
