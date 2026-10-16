import { createHash, randomBytes } from "node:crypto";

const supplied = process.argv[2]?.trim();
const token = supplied || randomBytes(32).toString("base64url");
const sha256 = createHash("sha256").update(token).digest("hex");
process.stdout.write(`${JSON.stringify({ token, sha256 }, null, 2)}\n`);
