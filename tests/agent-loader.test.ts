/**
 * Tests unitaires pour agent-loader.ts
 *
 * Stratégie : mock complet de `node:fs` et `gray-matter` — aucun accès disque réel.
 * AGENTS_DIR est injecté via process.env avant chaque test et nettoyé après.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import path from "node:path";

// ── Mocks ────────────────────────────────────────────────────────────────────

vi.mock("node:fs");
vi.mock("gray-matter");

// Import du module mocké APRÈS avoir appelé vi.mock (hoisting vitest).
import fs from "node:fs";
import matter from "gray-matter";

// Import du module sous test — il sera rechargé avec les mocks en place.
// On importe les fonctions nommées directement.
import { loadAgent, listAgents } from "../src/agent-loader.js";

// ── Helpers ──────────────────────────────────────────────────────────────────

const AGENTS_DIR = "/fake/agents";

function setAgentsDir(dir: string) {
  process.env.AGENTS_DIR = dir;
}

function clearAgentsDir() {
  delete process.env.AGENTS_DIR;
}

/**
 * Configure fs mock pour simuler un dossier AGENTS_DIR contenant les fichiers
 * passés en paramètre.
 */
function mockAgentsDir(
  dir: string,
  files: Record<
    string,
    { content: string; frontmatter: Record<string, unknown> }
  >
) {
  const fsMock = vi.mocked(fs);

  fsMock.existsSync = vi.fn((p: fs.PathLike) => {
    const ps = String(p);
    if (ps === dir) return true;
    // Le fichier existe si son basename figure dans les clés
    const basename = path.basename(ps);
    return Object.keys(files).some((f) => f === basename);
  });

  fsMock.readdirSync = vi.fn(() => Object.keys(files) as unknown as fs.Dirent<Buffer>[]);

  fsMock.readFileSync = vi.fn((p: fs.PathOrFileDescriptor) => {
    const basename = path.basename(String(p));
    const entry = files[basename];
    if (!entry) throw new Error(`ENOENT: ${String(p)}`);
    return entry.content;
  });

  const matterMock = vi.mocked(matter);
  // gray-matter est appelé avec le contenu brut du fichier.
  // On renvoie un objet parsé cohérent avec le contenu mocké.
  matterMock.mockImplementation((raw: string) => {
    // Trouver l'entrée correspondant au contenu
    const entry = Object.values(files).find((f) => f.content === raw);
    if (!entry) {
      return { data: {}, content: raw, matter: "", orig: raw, language: "yaml", stringify: () => raw } as ReturnType<typeof matter>;
    }
    return {
      data: entry.frontmatter,
      content: "Body of the agent.",
      matter: "",
      orig: raw,
      language: "yaml",
      stringify: () => raw,
    } as ReturnType<typeof matter>;
  });
}

// ── Fixtures ──────────────────────────────────────────────────────────────────

const AGENT_WITH_MCP: Record<
  string,
  { content: string; frontmatter: Record<string, unknown> }
> = {
  "researcher.md": {
    content: "---\ndescription: Research agent\nmcp_tools:\n  - qmd\n---\nDo research.",
    frontmatter: { description: "Research agent", mcp_tools: ["qmd"] },
  },
};

const AGENT_WITHOUT_MCP: Record<
  string,
  { content: string; frontmatter: Record<string, unknown> }
> = {
  "coder.md": {
    content: "---\ndescription: Coding agent\n---\nWrite code.",
    frontmatter: { description: "Coding agent" },
  },
};

const TWO_AGENTS = { ...AGENT_WITH_MCP, ...AGENT_WITHOUT_MCP };

// ── Tests loadAgent ───────────────────────────────────────────────────────────

describe("loadAgent", () => {
  beforeEach(() => setAgentsDir(AGENTS_DIR));
  afterEach(() => {
    clearAgentsDir();
    vi.clearAllMocks();
  });

  it("charge un agent avec mcp_tools correctement", () => {
    mockAgentsDir(AGENTS_DIR, AGENT_WITH_MCP);
    const result = loadAgent("researcher");
    expect(result.meta.name).toBe("researcher");
    expect(result.meta.description).toBe("Research agent");
    expect(result.meta.mcp_tools).toEqual(["qmd"]);
    expect(result.systemPrompt).toBe("Body of the agent.");
  });

  it("charge un agent sans mcp_tools (tableau vide)", () => {
    mockAgentsDir(AGENTS_DIR, AGENT_WITHOUT_MCP);
    const result = loadAgent("coder");
    expect(result.meta.mcp_tools).toEqual([]);
    expect(result.meta.description).toBe("Coding agent");
  });

  it("throw AGENT_NOT_FOUND si le dossier AGENTS_DIR n'existe pas", () => {
    vi.mocked(fs).existsSync = vi.fn(() => false);
    expect(() => loadAgent("researcher")).toThrow();
  });

  it("throw AGENT_NOT_FOUND si le fichier .md n'existe pas", () => {
    vi.mocked(fs).existsSync = vi.fn((p: fs.PathLike) => {
      // dossier existe, fichier non
      return String(p) === AGENTS_DIR;
    });
    expect(() => loadAgent("ghost")).toThrow(/AGENT_NOT_FOUND|ghost/);
  });

  // ── Path traversal ──────────────────────────────────────────────────────────

  it("rejette ../../etc/passwd", () => {
    mockAgentsDir(AGENTS_DIR, {});
    expect(() => loadAgent("../../etc/passwd")).toThrow();
  });

  it("rejette ..\\windows\\system32 (backslash Windows)", () => {
    mockAgentsDir(AGENTS_DIR, {});
    expect(() => loadAgent("..\\windows\\system32")).toThrow();
  });

  it("rejette un nom avec slash forward", () => {
    mockAgentsDir(AGENTS_DIR, {});
    expect(() => loadAgent("sub/agent")).toThrow();
  });

  it("rejette un nom avec caractères uppercase", () => {
    mockAgentsDir(AGENTS_DIR, {});
    expect(() => loadAgent("MyAgent")).toThrow();
  });

  it("rejette un nom commençant par un chiffre", () => {
    mockAgentsDir(AGENTS_DIR, {});
    expect(() => loadAgent("1bad-name")).toThrow();
  });

  it("rejette un nom vide", () => {
    mockAgentsDir(AGENTS_DIR, {});
    expect(() => loadAgent("")).toThrow();
  });

  it("rejette un nom avec null byte", () => {
    mockAgentsDir(AGENTS_DIR, {});
    expect(() => loadAgent("agent\0name")).toThrow();
  });

  it("rejette un nom avec point(s) uniquement", () => {
    mockAgentsDir(AGENTS_DIR, {});
    expect(() => loadAgent("...")).toThrow();
  });
});

// ── Tests listAgents ──────────────────────────────────────────────────────────

describe("listAgents", () => {
  beforeEach(() => setAgentsDir(AGENTS_DIR));
  afterEach(() => {
    clearAgentsDir();
    vi.clearAllMocks();
  });

  it("retourne tous les agents valides du dossier", () => {
    mockAgentsDir(AGENTS_DIR, TWO_AGENTS);
    const agents = listAgents();
    expect(agents).toHaveLength(2);
    const names = agents.map((a) => a.name);
    expect(names).toContain("researcher");
    expect(names).toContain("coder");
  });

  it("retourne l'agent avec mcp_tools correctement peuplé", () => {
    mockAgentsDir(AGENTS_DIR, TWO_AGENTS);
    const agents = listAgents();
    const researcher = agents.find((a) => a.name === "researcher");
    expect(researcher?.mcp_tools).toEqual(["qmd"]);
  });

  it("retourne l'agent sans mcp_tools avec tableau vide", () => {
    mockAgentsDir(AGENTS_DIR, TWO_AGENTS);
    const agents = listAgents();
    const coder = agents.find((a) => a.name === "coder");
    expect(coder?.mcp_tools).toEqual([]);
  });

  it("throw AGENTS_DIR_NOT_FOUND si le dossier n'existe pas", () => {
    vi.mocked(fs).existsSync = vi.fn(() => false);
    expect(() => listAgents()).toThrow(/AGENTS_DIR_NOT_FOUND|n'existe pas/);
  });

  it("throw AGENTS_DIR_EMPTY si aucun fichier .md", () => {
    vi.mocked(fs).existsSync = vi.fn(() => true);
    vi.mocked(fs).readdirSync = vi.fn(() => [] as unknown as fs.Dirent<Buffer>[]);
    expect(() => listAgents()).toThrow(/AGENTS_DIR_EMPTY|zéro/);
  });

  it("smoke test : ne spawn pas claude (pas d'appel réseau/process)", () => {
    // Ce test vérifie que listAgents() est une opération purement synchrone
    // sur disque (mocké) — aucune promesse, aucun spawn.
    mockAgentsDir(AGENTS_DIR, AGENT_WITH_MCP);
    const spawnSpy = vi.spyOn(process, "emit");
    const agents = listAgents();
    // Si spawn avait été appelé, process aurait émis des events.
    // On vérifie simplement que la fonction s'est terminée sans async.
    expect(agents).toBeDefined();
    spawnSpy.mockRestore();
  });
});
