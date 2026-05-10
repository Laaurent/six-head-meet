import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import type { AgentMeta, LoadedAgent } from "./types.js";
import { validateAgentName } from "./guards.js";
import { ToolError } from "./errors.js";

function getAgentsDir(): string {
  return (
    process.env.AGENTS_DIR ??
    path.join(process.cwd(), ".claude", "agents")
  );
}

function parseMcpTools(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string");
}

function parseTools(raw: unknown): string[] {
  if (typeof raw === "string") {
    return raw.split(",").map((t) => t.trim()).filter((t) => t.length > 0);
  }
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === "string");
  }
  return [];
}

export function loadAgent(name: string): LoadedAgent {
  // B5: défense en profondeur — valide le nom même si l'appelant l'a déjà fait
  validateAgentName(name);

  const agentsDir = getAgentsDir();
  const filePath = path.join(agentsDir, `${name}.md`);

  // Défense en profondeur contre le path traversal : on vérifie que le chemin
  // résolu reste bien dans agentsDir, même après normalisation OS.
  const resolved = path.resolve(filePath);
  const baseResolved = path.resolve(agentsDir) + path.sep;
  if (!resolved.startsWith(baseResolved)) {
    throw new ToolError("PATH_ESCAPE", `PATH_ESCAPE: invalid agent name`);
  }

  if (!fs.existsSync(agentsDir)) {
    throw new ToolError(
      "AGENT_NOT_FOUND",
      `dossier AGENTS_DIR absent: ${agentsDir}`
    );
  }

  if (!fs.existsSync(filePath)) {
    throw new ToolError(
      "AGENT_NOT_FOUND",
      `aucun fichier '${name}.md' dans ${agentsDir}`
    );
  }

  const raw = fs.readFileSync(filePath, "utf-8");

  let parsed: ReturnType<typeof matter>;
  try {
    parsed = matter(raw);
  } catch {
    throw new ToolError(
      "AGENT_PARSE_ERROR",
      `frontmatter YAML malformé dans ${name}.md`
    );
  }

  const frontmatter = parsed.data as Record<string, unknown>;

  const meta: AgentMeta = {
    name,
    description:
      typeof frontmatter.description === "string" ? frontmatter.description : "",
    file: `${name}.md`,
    mcp_tools: parseMcpTools(frontmatter.mcp_tools),
    tools: parseTools(frontmatter.tools),
  };

  // Le body (hors frontmatter) sert de system prompt
  const systemPrompt = parsed.content.trim();

  return { systemPrompt, meta };
}

export function listAgents(): AgentMeta[] {
  const agentsDir = getAgentsDir();

  if (!fs.existsSync(agentsDir)) {
    throw new ToolError(
      "AGENTS_DIR_NOT_FOUND",
      `le dossier ${agentsDir} n'existe pas`
    );
  }

  const files = fs.readdirSync(agentsDir).filter((f) => f.endsWith(".md"));

  if (files.length === 0) {
    throw new ToolError(
      "AGENTS_DIR_EMPTY",
      `le dossier ${agentsDir} contient zéro fichier .md`
    );
  }

  const agents: AgentMeta[] = [];

  for (const file of files) {
    const name = file.replace(/\.md$/, "");
    try {
      const { meta } = loadAgent(name);
      agents.push(meta);
    } catch {
      // Frontmatter malformé : on liste quand même avec description vide
      agents.push({
        name,
        description: "",
        file,
        mcp_tools: [],
        tools: [],
      });
    }
  }

  return agents;
}
