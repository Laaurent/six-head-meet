/**
 * Charge `handoff.schema.json` depuis le repo appelant (workspace) au boot,
 * compile les validators Ajv pour `$defs/request` et `$defs/response`.
 *
 * Si le schéma est absent ou mal formé, on bascule en **mode dégradé** :
 * `validateRequest`/`validateResponse` renvoient toujours `{valid: true}`.
 * Cela permet à un setup six-head-meet sans handoff schema (cas externe au
 * vault Karpathy) de continuer à tourner sans ajv strict.
 *
 * Chemin de recherche : `<WORKSPACE_ROOT>/.claude/_format/handoff.schema.json`.
 */
import fs from "node:fs";
import path from "node:path";
// On utilise Ajv2020 explicitement parce que handoff.schema.json déclare
// `$schema: "https://json-schema.org/draft/2020-12/schema"`. Le Ajv default est
// draft-07, qui matche la majorité des $schema mais pas le nôtre.
import Ajv2020Import from "ajv/dist/2020.js";
import type { ValidateFunction, ErrorObject } from "ajv";
import addFormatsImport from "ajv-formats";

const Ajv2020 = (
  (Ajv2020Import as unknown as { default?: typeof Ajv2020Import }).default ??
  Ajv2020Import
) as unknown as typeof import("ajv/dist/2020.js").default;

const addFormats = (
  (addFormatsImport as unknown as { default?: (ajv: unknown) => void }).default ??
  (addFormatsImport as unknown as (ajv: unknown) => void)
);

export interface ValidationResult {
  valid: boolean;
  errors?: ErrorObject[];
  /** Message d'erreur condensé, prêt à logger / renvoyer au caller. */
  summary?: string;
}

interface CompiledValidators {
  request: ValidateFunction;
  response: ValidateFunction;
}

let cached: CompiledValidators | null | undefined;

function warn(msg: string): void {
  process.stderr.write(`[six-head-meet] WARN: ${msg}\n`);
}

function resolveSchemaPath(workspaceRoot: string): string {
  return path.join(workspaceRoot, ".claude", "_format", "handoff.schema.json");
}

/**
 * Tente de charger + compiler les validators. Idempotent (cache module-scope).
 * Si déjà tenté et failed, on garde `null` et on renvoie `null` aux appels suivants.
 */
function loadValidators(workspaceRoot: string): CompiledValidators | null {
  if (cached !== undefined) {
    return cached;
  }

  const schemaPath = resolveSchemaPath(workspaceRoot);

  if (!fs.existsSync(schemaPath)) {
    warn(
      `handoff.schema.json absent (${schemaPath}) — validation Ajv désactivée (mode dégradé).`
    );
    cached = null;
    return null;
  }

  let schema: unknown;
  try {
    schema = JSON.parse(fs.readFileSync(schemaPath, "utf-8"));
  } catch (err) {
    warn(`handoff.schema.json invalide (parse error) — mode dégradé. ${String(err)}`);
    cached = null;
    return null;
  }

  // Le schéma top-level utilise oneOf [request, response] sémantiquement.
  // On compile chaque $defs séparément pour des validators ciblés.
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);

  try {
    // Enregistrer le schéma complet pour permettre la résolution interne des $ref si besoin.
    ajv.addSchema(schema as object, "handoff");

    const requestSchema = (schema as { $defs?: { request?: unknown } })?.$defs?.request as object | undefined;
    const responseSchema = (schema as { $defs?: { response?: unknown } })?.$defs?.response as object | undefined;

    if (!requestSchema || !responseSchema) {
      warn(
        `handoff.schema.json : $defs.request ou $defs.response manquant — mode dégradé.`
      );
      cached = null;
      return null;
    }

    const request = ajv.compile(requestSchema);
    const response = ajv.compile(responseSchema);
    cached = { request, response };
    return cached;
  } catch (err) {
    warn(`handoff.schema.json compile error — mode dégradé. ${String(err)}`);
    cached = null;
    return null;
  }
}

function summarizeErrors(errors: ErrorObject[] | null | undefined): string {
  if (!errors || errors.length === 0) return "schema validation failed";
  return errors
    .map((e) => {
      const where = e.instancePath || e.schemaPath || "?";
      return `${where} ${e.message ?? "invalid"}`;
    })
    .slice(0, 5)
    .join("; ");
}

/**
 * Valide un payload Request contre `$defs.request`. En mode dégradé : toujours valid.
 */
export function validateRequest(
  payload: unknown,
  workspaceRoot: string
): ValidationResult {
  const v = loadValidators(workspaceRoot);
  if (!v) return { valid: true };
  const ok = v.request(payload);
  if (ok) return { valid: true };
  return {
    valid: false,
    errors: v.request.errors ?? undefined,
    summary: summarizeErrors(v.request.errors),
  };
}

/**
 * Valide un payload Response contre `$defs.response`. En mode dégradé : toujours valid.
 */
export function validateResponse(
  payload: unknown,
  workspaceRoot: string
): ValidationResult {
  const v = loadValidators(workspaceRoot);
  if (!v) return { valid: true };
  const ok = v.response(payload);
  if (ok) return { valid: true };
  return {
    valid: false,
    errors: v.response.errors ?? undefined,
    summary: summarizeErrors(v.response.errors),
  };
}

/**
 * Réinitialise le cache des validators. Utilisé par les tests pour rechargement.
 */
export function _resetSchemaCache(): void {
  cached = undefined;
}
