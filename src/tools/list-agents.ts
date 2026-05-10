import { listAgents } from "../agent-loader.js";
import { ToolError } from "../errors.js";
import { errorResult, successResult, type ToolResult } from "./result.js";

export async function handleListAgents(): Promise<ToolResult> {
  try {
    const agents = listAgents();
    return successResult(JSON.stringify(agents));
  } catch (err) {
    if (err instanceof ToolError) {
      return errorResult(err.code, err.message);
    }
    throw err;
  }
}
