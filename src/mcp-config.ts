import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

interface WorkspaceMcpConfig {
  mcpServers: Record<string, unknown>;
}

function warn(msg: string): void {
  process.stderr.write(`[six-head-meet] WARN: ${msg}\n`);
}

export async function buildSubProcessMcpConfig(
  mcpTools: string[],
  workspaceRoot: string
): Promise<string | undefined> {
  if (!mcpTools || mcpTools.length === 0) {
    return undefined;
  }

  const workspaceMcpPath = path.join(workspaceRoot, ".mcp.json");

  if (!fs.existsSync(workspaceMcpPath)) {
    warn(`.mcp.json absent dans ${workspaceRoot} — spawn sans --mcp-config`);
    return undefined;
  }

  let workspaceConfig: WorkspaceMcpConfig;
  try {
    const raw = fs.readFileSync(workspaceMcpPath, "utf-8");
    workspaceConfig = JSON.parse(raw) as WorkspaceMcpConfig;
  } catch {
    warn(`Impossible de parser .mcp.json dans ${workspaceRoot} — spawn sans --mcp-config`);
    return undefined;
  }

  const filtered: WorkspaceMcpConfig = { mcpServers: {} };

  for (const toolName of mcpTools) {
    if (workspaceConfig.mcpServers?.[toolName] !== undefined) {
      filtered.mcpServers[toolName] = workspaceConfig.mcpServers[toolName];
    } else {
      warn(`mcp_tools référence '${toolName}' absent de .mcp.json — ignoré`);
    }
  }

  if (Object.keys(filtered.mcpServers).length === 0) {
    return undefined;
  }

  const suffix = `${process.pid}-${crypto.randomBytes(4).toString("hex")}`;
  const tmpFile = path.join(os.tmpdir(), `six-head-meet-mcp-${suffix}.json`);
  fs.writeFileSync(tmpFile, JSON.stringify(filtered, null, 2), "utf-8");

  return tmpFile;
}

export function cleanupMcpConfigFile(tmpFile: string | undefined): void {
  if (!tmpFile) return;
  try {
    fs.unlinkSync(tmpFile);
  } catch {
    // Déjà supprimé ou inaccessible — pas d'erreur
  }
}
