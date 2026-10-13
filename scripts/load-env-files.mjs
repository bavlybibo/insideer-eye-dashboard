import fs from "node:fs";
import path from "node:path";

function unquote(value) {
  const trimmed = value.trim();
  if (trimmed.length < 2) return trimmed;
  const quote = trimmed[0];
  if ((quote !== '"' && quote !== "'") || trimmed.at(-1) !== quote) return trimmed;
  const inner = trimmed.slice(1, -1);
  if (quote === "'") return inner;
  return inner
    .replaceAll("\\n", "\n")
    .replaceAll("\\r", "\r")
    .replaceAll("\\t", "\t")
    .replaceAll('\\"', '"')
    .replaceAll("\\\\", "\\");
}

function parseEnv(contents) {
  const parsed = new Map();
  for (const rawLine of contents.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const normalized = line.startsWith("export ") ? line.slice(7).trim() : line;
    const separator = normalized.indexOf("=");
    if (separator <= 0) continue;
    const key = normalized.slice(0, separator).trim();
    if (!/^[A-Z_][A-Z0-9_]*$/iu.test(key)) continue;
    parsed.set(key, unquote(normalized.slice(separator + 1)));
  }
  return parsed;
}

export function loadEnvironmentFiles({ production = false, directory = process.cwd() } = {}) {
  const originalKeys = new Set(Object.keys(process.env));
  const mode = production ? "production" : "development";
  const candidates = [
    ".env",
    `.env.${mode}`,
    ".env.local",
    `.env.${mode}.local`,
  ];
  const loaded = [];

  for (const filename of candidates) {
    const filepath = path.join(directory, filename);
    if (!fs.existsSync(filepath)) continue;
    const values = parseEnv(fs.readFileSync(filepath, "utf8"));
    for (const [key, value] of values) {
      if (!originalKeys.has(key)) process.env[key] = value;
    }
    loaded.push(filename);
  }

  return loaded;
}
