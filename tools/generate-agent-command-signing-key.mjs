import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const privateDer = privateKey.export({ format: "der", type: "pkcs8" });
const publicDer = publicKey.export({ format: "der", type: "spki" });
if (!Buffer.isBuffer(privateDer) || !Buffer.isBuffer(publicDer) || publicDer.length < 32) {
  throw new Error("Unexpected Ed25519 key export format.");
}
const rawPublic = publicDer.subarray(publicDer.length - 32);
const fingerprint = createHash("sha256").update(rawPublic).digest("hex");
const keyId = `ie-command-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${randomBytes(4).toString("hex")}`;

console.log(JSON.stringify({
  keyId,
  algorithm: "ed25519",
  privateKeyPkcs8Base64: privateDer.toString("base64"),
  publicKeyRawBase64: rawPublic.toString("base64"),
  publicKeySha256: fingerprint,
  trustRootProvisioning: "out_of_band_agent_config",
  note: "Keep privateKeyPkcs8Base64 only on the Dashboard server. Provision publicKeyRawBase64 to the Agent command-trust config out-of-band.",
}, null, 2));
