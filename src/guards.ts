import { ToolError } from "./errors.js";

const AGENT_NAME_RE = /^[a-z][a-z0-9-]{0,31}$/;

export class DepthExceededError extends ToolError {
  constructor(current: number, max: number) {
    super("DEPTH_EXCEEDED", `depth ${current} >= max ${max}`);
    this.name = "DepthExceededError";
  }
}

export class InvalidAgentNameError extends ToolError {
  constructor(name: string) {
    super(
      "INVALID_AGENT_NAME",
      `"${name}" ne correspond pas au pattern ^[a-z][a-z0-9-]{0,31}$`
    );
    this.name = "InvalidAgentNameError";
  }
}

export function validateAgentName(name: string): void {
  if (!AGENT_NAME_RE.test(name)) {
    throw new InvalidAgentNameError(name);
  }
}

function safeParseIntEnv(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function getCurrentDepth(): number {
  return safeParseIntEnv(process.env.AGENT_CONSULT_DEPTH, 0);
}

export function getMaxDepth(): number {
  const parsed = safeParseIntEnv(process.env.AGENT_CONSULT_MAX_DEPTH, 3);
  return Math.max(1, Math.min(parsed, 10));
}

export function checkDepth(): void {
  const current = getCurrentDepth();
  const max = getMaxDepth();
  if (current >= max) {
    throw new DepthExceededError(current, max);
  }
}
