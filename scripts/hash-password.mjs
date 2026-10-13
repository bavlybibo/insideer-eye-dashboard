import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { stdin } from "node:process";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

async function readStdin() {
  const chunks = [];
  for await (const chunk of stdin) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8").replace(/[\r\n]+$/u, "");
}

const password = process.argv.includes("--stdin") ? await readStdin() : process.argv[2];
if (!password || password.length < 12) {
  console.error("Usage: node scripts/hash-password.mjs '<password with at least 12 characters>'");
  console.error("   or: <password> | node scripts/hash-password.mjs --stdin");
  process.exit(1);
}
const salt = randomBytes(16).toString("hex");
const key = await scrypt(password, salt, 64);
console.log(`scrypt:${salt}:${Buffer.from(key).toString("hex")}`);
