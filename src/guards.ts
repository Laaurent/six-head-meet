const AGENT_NAME_RE = /^[a-z][a-z0-9-]{0,31}$/;

export class DepthExceededError extends Error {
  constructor(current: number, max: number) {
    super(`DEPTH_EXCEEDED: depth ${current} >= max ${max}`);
    this.name = "DepthExceededError";
  }
}

export class InvalidAgentNameError extends Error {
  constructor(name: string) {
    super(`INVALID_AGENT_NAME: "${name}" ne correspond pas au pattern ^[a-z][a-z0-9-]{0,31}$`);
    this.name = "InvalidAgentNameError";
  }
}

export function validateAgentName(name: string): void {
  if (!AGENT_NAME_RE.test(name)) {
    throw new InvalidAgentNameError(name);
  }
}

export function getCurrentDepth(): number {
  const raw = process.env.AGENT_CONSULT_DEPTH;
  if (!raw) return 0;
  const parsed = parseInt(raw, 10);
  return isNaN(parsed) ? 0 : parsed;
}

export function getMaxDepth(): number {
  const raw = process.env.AGENT_CONSULT_MAX_DEPTH;
  if (!raw) return 3;
  const parsed = parseInt(raw, 10);
  return isNaN(parsed) ? 3 : Math.max(1, Math.min(parsed, 10));
}

export function checkDepth(): void {
  const current = getCurrentDepth();
  const max = getMaxDepth();
  if (current >= max) {
    throw new DepthExceededError(current, max);
  }
}
