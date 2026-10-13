import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
} from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const dashboardRoot = process.cwd();
const agentRoot = process.argv[2];
if (!agentRoot) throw new Error("Agent root argument is required.");

const envPath = path.join(dashboardRoot, ".env.local");
const templatePath = path.join(agentRoot, "config", "agent-config.example.json");
const outputPath = path.join(agentRoot, "qualification", "a2d3", "agent-config.qualification.json");
let env = readFileSync(envPath, "utf8");

function getEnv(source, name) {
  const match = source.match(new RegExp(`^${name}=(.*)$`, "mu"));
  return match?.[1]?.trim() || null;
}

const existingKeyId = getEnv(env, "AGENT_COMMAND_SIGNING_KEY_ID");
const existingPrivateValue = getEnv(env, "AGENT_COMMAND_SIGNING_PRIVATE_KEY_PKCS8_BASE64");
const keyReused = Boolean(existingKeyId && existingPrivateValue);
const keyId = keyReused
  ? existingKeyId
  : `ie-a2d3-fox-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${randomBytes(4).toString("hex")}`;
const privateKey = keyReused
  ? createPrivateKey({ key: Buffer.from(existingPrivateValue, "base64"), format: "der", type: "pkcs8" })
  : generateKeyPairSync("ed25519").privateKey;
const publicKey = createPublicKey(privateKey);
const privateDer = privateKey.export({ format: "der", type: "pkcs8" });
const publicDer = publicKey.export({ format: "der", type: "spki" });
if (!Buffer.isBuffer(privateDer) || !Buffer.isBuffer(publicDer) || publicDer.length < 32) {
  throw new Error("Unexpected Ed25519 key export format.");
}

const rawPublic = publicDer.subarray(publicDer.length - 32);
const privateValue = privateDer.toString("base64");
const publicValue = rawPublic.toString("base64");
const publicSha256 = createHash("sha256").update(rawPublic).digest("hex");

function setEnv(source, name, value) {
  const line = `${name}=${value}`;
  const pattern = new RegExp(`^${name}=.*$`, "mu");
  if (pattern.test(source)) return source.replace(pattern, line);
  return `${source.trimEnd()}\n${line}\n`;
}

env = setEnv(env, "AGENT_COMMAND_SIGNING_KEY_ID", keyId);
env = setEnv(env, "AGENT_COMMAND_SIGNING_PRIVATE_KEY_PKCS8_BASE64", privateValue);
writeFileSync(envPath, env, { encoding: "utf8", mode: 0o600 });

const config = JSON.parse(readFileSync(templatePath, "utf8"));
config.configurationProfile = "development";
config.mode = "connected";
config.serverBaseUrl = "http://127.0.0.1:3112";
config.tenantId = "tenant_insideer_demo";
config.organizationId = "org_finco_demo";
config.environmentId = "env_production";
config.policyId = "policy_default";
config.policyVersion = "1";
config.ui.enabled = false;
config.ui.openOnStart = false;
config.ui.mainPlatformUrl = "http://127.0.0.1:3112/agents";
config.resilience.configLastKnownGood = false;
config.containment.allowUsbStorageRestriction = false;
config.containment.allowNetworkIsolation = false;
config.response.allowProcessTreeTermination = true;
config.response.allowQuarantineFile = true;
config.response.allowHashBlock = true;
config.response.allowSelectiveNetworkIsolation = true;
config.commandTrust.trustedKeys = [{
  keyId,
  ed25519PublicKeyBase64: publicValue,
  notBefore: null,
  notAfter: null,
  revoked: false,
}];
config.commandTrust.requireSignedCommands = true;
config.commandTrust.trustedKeyId = null;
config.commandTrust.ed25519PublicKeyBase64 = null;
writeFileSync(outputPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");

console.log(JSON.stringify({
  schemaVersion: "a2d3.1-command-trust-setup-v2",
  keyId,
  keyReused,
  publicKeySha256: publicSha256,
  dashboardEnvironment: envPath,
  agentQualificationConfig: outputPath,
  privateKeyPrinted: false,
}, null, 2));
