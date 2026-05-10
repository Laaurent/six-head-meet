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

server.tool(
  "list_agents",
  "Liste les agents six-head disponibles avec leur rôle et leurs capacités. Appeler avant `consult` si le nom de l'agent ou son périmètre est incertain.",
  {},
  () => handleListAgents()
);

server.tool(
  "consult",
  "Consulte un agent six-head (expert spécialisé) et retourne sa réponse texte. Latence 30-120s. La réponse est du texte uniquement — l'agent ne peut pas exécuter de tools côté appelant. À utiliser quand la question demande l'expertise d'un rôle (archi, stratégie, review) ; pour de la recherche factuelle ou du code direct, répondre sans consult. Identifier l'agent par le nom retourné par `list_agents`.",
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
