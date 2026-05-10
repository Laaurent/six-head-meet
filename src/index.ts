#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { handleConsult } from "./tools/consult.js";
import { handleListAgents } from "./tools/list-agents.js";

const server = new McpServer({
  name: "six-head-meet",
  version: "0.1.0",
});

// Tool: list_agents — pas de paramètres
server.tool(
  "list_agents",
  "Liste les agents disponibles dans AGENTS_DIR. Retourne nom, description, mcp_tools déclarés et chemin du fichier .md. Utiliser avant consult() pour vérifier qu'un agent existe et connaître ses capacités MCP.",
  {},
  () => handleListAgents()
);

// Tool: consult
server.tool(
  "consult",
  "Consulte un agent six-head et retourne sa réponse. Synchrone et bloquant. L'agent est identifié par son nom de fichier dans AGENTS_DIR (sans extension). Exemple : 'hugo', 'frank'. Utiliser list_agents() pour découvrir les agents disponibles.",
  {
    agent_name: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,31}$/)
      .describe(
        "Nom de l'agent à consulter (nom de fichier sans extension dans AGENTS_DIR)."
      ),
    question: z
      .string()
      .max(32000)
      .describe(
        "Question ou tâche à soumettre à l'agent. Contexte inclus ici — l'agent n'a pas accès à la session courante."
      ),
    timeout_ms: z
      .number()
      .int()
      .min(5000)
      .max(600000)
      .optional()
      .describe("Timeout en ms (défaut : 120 000)."),
  },
  (input) => handleConsult(input)
);

await server.connect(new StdioServerTransport());
