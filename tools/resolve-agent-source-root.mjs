import path from "node:path";

const variableName = "A2D3_AGENT_ROOT";

export function resolveAgentSourceRoot() {
  const configuredRoot = process.env[variableName]?.trim();
  if (!configuredRoot) {
    throw new Error(
      `${variableName} must point to the compatible Agent source checkout for cross-repository audits.`,
    );
  }

  return path.resolve(configuredRoot);
}
