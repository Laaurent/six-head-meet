import { listAgents } from "../agent-loader.js";

export type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  isError: boolean;
};

export async function handleListAgents(): Promise<ToolResult> {
  try {
    const agents = listAgents();
    return {
      content: [{ type: "text", text: JSON.stringify(agents) }],
      isError: false,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      content: [{ type: "text", text: msg }],
      isError: true,
    };
  }
}
