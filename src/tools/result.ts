import { ACTION_HINTS, type ToolErrorCode } from "../errors.js";

export type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  isError: boolean;
};

export function successResult(text: string): ToolResult {
  return {
    content: [{ type: "text", text }],
    isError: false,
  };
}

export function errorResult(code: ToolErrorCode, detail: string): ToolResult {
  // Si `detail` commence déjà par "CODE:", on évite la double préfixation
  // (les erreurs typées portent souvent leur code dans le message).
  const prefix = `${code}:`;
  const cleaned = detail.startsWith(prefix)
    ? detail.slice(prefix.length).trimStart()
    : detail;

  const action = ACTION_HINTS[code];
  return {
    content: [
      {
        type: "text",
        text: `${code}: ${cleaned}\nAction: ${action}`,
      },
    ],
    isError: true,
  };
}
