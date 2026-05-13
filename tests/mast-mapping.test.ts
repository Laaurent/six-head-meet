/**
 * Tests unitaires des helpers de mapping spawn → handoff status et MAST code.
 */
import { describe, it, expect } from "vitest";
import type { ErrorObject } from "ajv";
import {
  mapSpawnToHandoffStatus,
  mapSpawnToMast,
  detectMastFromRequestErrors,
} from "../src/mast-mapping.js";

describe("mapSpawnToHandoffStatus", () => {
  it("retourne 'answered' pour success", () => {
    expect(mapSpawnToHandoffStatus("success")).toBe("answered");
  });

  it("retourne 'blocked' pour timeout", () => {
    expect(mapSpawnToHandoffStatus("timeout")).toBe("blocked");
  });

  it("retourne 'blocked' pour depth_exceeded", () => {
    expect(mapSpawnToHandoffStatus("depth_exceeded")).toBe("blocked");
  });

  it("retourne 'blocked' pour spawn_error", () => {
    expect(mapSpawnToHandoffStatus("spawn_error")).toBe("blocked");
  });

  it("retourne 'blocked' pour parse_error", () => {
    expect(mapSpawnToHandoffStatus("parse_error")).toBe("blocked");
  });
});

describe("mapSpawnToMast", () => {
  it("retourne FM-1.5 pour timeout", () => {
    expect(mapSpawnToMast("timeout")).toBe("FM-1.5");
  });

  it("retourne FM-1.5 pour depth_exceeded", () => {
    expect(mapSpawnToMast("depth_exceeded")).toBe("FM-1.5");
  });

  it("retourne null pour success", () => {
    expect(mapSpawnToMast("success")).toBeNull();
  });

  it("retourne null pour spawn_error (infra, pas MAST)", () => {
    expect(mapSpawnToMast("spawn_error")).toBeNull();
  });

  it("retourne null pour parse_error (infra, pas MAST)", () => {
    expect(mapSpawnToMast("parse_error")).toBeNull();
  });
});

describe("detectMastFromRequestErrors", () => {
  it("retourne null pour undefined", () => {
    expect(detectMastFromRequestErrors(undefined)).toBeNull();
  });

  it("retourne null pour tableau vide", () => {
    expect(detectMastFromRequestErrors([])).toBeNull();
  });

  it("retourne FM-2.3 pour maxLength sur context_summary", () => {
    const errors: ErrorObject[] = [
      {
        keyword: "maxLength",
        instancePath: "/prior_state/context_summary",
        schemaPath: "#/properties/prior_state/properties/context_summary/maxLength",
        params: { limit: 800 },
        message: "must NOT have more than 800 characters",
      },
    ];
    expect(detectMastFromRequestErrors(errors)).toBe("FM-2.3");
  });

  it("retourne null pour maxLength sur task (pas FM-2.3, c'est un autre champ)", () => {
    const errors: ErrorObject[] = [
      {
        keyword: "maxLength",
        instancePath: "/task",
        schemaPath: "#/properties/task/maxLength",
        params: { limit: 500 },
        message: "must NOT have more than 500 characters",
      },
    ];
    expect(detectMastFromRequestErrors(errors)).toBeNull();
  });

  it("retourne null pour required manquant (pas un FM)", () => {
    const errors: ErrorObject[] = [
      {
        keyword: "required",
        instancePath: "",
        schemaPath: "#/required",
        params: { missingProperty: "task" },
        message: "must have required property 'task'",
      },
    ];
    expect(detectMastFromRequestErrors(errors)).toBeNull();
  });

  it("retourne FM-2.3 si présent au milieu d'autres erreurs", () => {
    const errors: ErrorObject[] = [
      {
        keyword: "required",
        instancePath: "",
        schemaPath: "#/required",
        params: { missingProperty: "task" },
        message: "must have required property 'task'",
      },
      {
        keyword: "maxLength",
        instancePath: "/prior_state/context_summary",
        schemaPath: "#/properties/prior_state/properties/context_summary/maxLength",
        params: { limit: 800 },
        message: "too long",
      },
    ];
    expect(detectMastFromRequestErrors(errors)).toBe("FM-2.3");
  });
});
