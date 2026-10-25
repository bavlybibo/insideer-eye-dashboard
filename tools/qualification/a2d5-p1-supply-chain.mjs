import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const dashboardRoot = process.cwd();
const valueAfter = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
};
const agentRoot = path.resolve(
  valueAfter("--agent-root", path.join(dashboardRoot, "..", "insideer-eye-agent-a2d5-p0-2026-10-18")),
);
const evidenceRoot = path.resolve(
  valueAfter("--output", path.join(dashboardRoot, "qualification", "evidence", "a2d5-p1")),
);
const imageDigest = valueAfter("--image-digest", null);
const imageRevision = valueAfter("--image-revision", null);
const containerSbom = valueAfter("--container-sbom", null);
const containerVulnerabilities = valueAfter("--container-vulnerabilities", null);
const rustsecResult = valueAfter("--rustsec-result", null);
const agentPackage = valueAfter("--agent-package", null);
const agentBinary = valueAfter("--agent-binary", null);
const agentReleaseManifest = valueAfter("--agent-release-manifest", null);
const agentProvenance = valueAfter("--agent-provenance", null);
const agentPackageSbom = valueAfter("--agent-package-sbom", null);

const childProcessOptions = { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, windowsHide: true };
const run = (command, args, cwd) => execFileSync(command, args, { ...childProcessOptions, cwd }).trim();
const runNpm = (args, cwd, encoding = "utf8") => {
  if (process.platform === "win32") {
    return execFileSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `npm ${args.join(" ")}`], {
      cwd,
      encoding,
      maxBuffer: childProcessOptions.maxBuffer,
      windowsHide: true,
    });
  }
  return execFileSync("npm", args, { cwd, encoding, maxBuffer: childProcessOptions.maxBuffer, windowsHide: true });
};
const sha256Buffer = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");
const sha256File = (file) => sha256Buffer(fs.readFileSync(file));
const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
const git = (root, ...args) => run("git", args, root);
const fileIdentity = (root, relativePath) => {
  const file = path.join(root, relativePath);
  return { path: relativePath.replaceAll("\\", "/"), sha256: sha256File(file), bytes: fs.statSync(file).size };
};
const externalFileIdentity = (file) => {
  if (!file) return null;
  const resolved = path.resolve(file);
  return { file: path.basename(resolved), sha256: sha256File(resolved), bytes: fs.statSync(resolved).size };
};
const repositorySnapshot = (root) => {
  const manifest = git(root, "ls-tree", "-r", "--full-tree", "HEAD").split(/\r?\n/u).filter(Boolean).sort();
  const canonicalManifest = `${manifest.join("\n")}\n`;
  return {
    manifest: canonicalManifest,
    identity: {
      commit: git(root, "rev-parse", "HEAD"),
      tree: git(root, "rev-parse", "HEAD^{tree}"),
      trackedSourceFiles: manifest.length,
      trackedSourceManifestSha256: sha256Buffer(Buffer.from(canonicalManifest)),
      trackedSourceManifestDefinition: "SHA-256 of sorted git ls-tree -r --full-tree HEAD rows",
    },
  };
};

fs.mkdirSync(evidenceRoot, { recursive: true });
const dashboardRepository = repositorySnapshot(dashboardRoot);
const agentRepository = repositorySnapshot(agentRoot);
fs.writeFileSync(path.join(evidenceRoot, "dashboard-tracked-source-manifest.txt"), dashboardRepository.manifest);
fs.writeFileSync(path.join(evidenceRoot, "agent-tracked-source-manifest.txt"), agentRepository.manifest);
const dashboardSbomPath = path.join(evidenceRoot, "dashboard-sbom.spdx.json");
fs.writeFileSync(
  dashboardSbomPath,
  runNpm(["sbom", "--package-lock-only", "--sbom-format", "spdx"], dashboardRoot, null),
);

const cargoMetadata = JSON.parse(run("cargo", ["metadata", "--locked", "--format-version", "1"], agentRoot));
const agentPackages = cargoMetadata.packages
  .map((item) => ({
    name: item.name,
    version: item.version,
    license: item.license ?? "UNKNOWN",
    source: item.source ?? "workspace",
  }))
  .sort((left, right) => `${left.name}@${left.version}`.localeCompare(`${right.name}@${right.version}`));
const agentSbom = {
  spdxVersion: "SPDX-2.3",
  dataLicense: "CC0-1.0",
  SPDXID: "SPDXRef-DOCUMENT",
  name: "insideer-eye-agent-a2d5-p1",
  documentNamespace: `https://insideer.invalid/spdx/agent/${agentRepository.identity.commit}`,
  creationInfo: {
    created: git(agentRoot, "show", "-s", "--format=%cI", "HEAD"),
    creators: ["Tool: cargo-metadata-locked", "Organization: Insideer Eye"],
  },
  packages: agentPackages.map((item, index) => ({
    SPDXID: `SPDXRef-Package-${index + 1}`,
    name: item.name,
    versionInfo: item.version,
    downloadLocation: item.source === "workspace" ? "NOASSERTION" : item.source,
    filesAnalyzed: false,
    licenseConcluded: "NOASSERTION",
    licenseDeclared: item.license,
    copyrightText: "NOASSERTION",
  })),
};
const agentSbomPath = path.join(evidenceRoot, "agent-sbom.spdx.json");
writeJson(agentSbomPath, agentSbom);

const dashboardLock = JSON.parse(fs.readFileSync(path.join(dashboardRoot, "package-lock.json"), "utf8"));
const dashboardPackage = JSON.parse(fs.readFileSync(path.join(dashboardRoot, "package.json"), "utf8"));
const dashboardLicenses = Object.entries(dashboardLock.packages)
  .filter(([key]) => key.startsWith("node_modules/"))
  .map(([key, item]) => ({
    name: key.slice("node_modules/".length),
    version: item.version,
    license: item.license ?? "UNKNOWN",
    dev: item.dev === true,
  }))
  .sort((left, right) => `${left.name}@${left.version}`.localeCompare(`${right.name}@${right.version}`));
writeJson(path.join(evidenceRoot, "dashboard-license-inventory.json"), dashboardLicenses);
writeJson(path.join(evidenceRoot, "agent-license-inventory.json"), agentPackages);

const migrationFiles = fs
  .readdirSync(path.join(dashboardRoot, "database", "migrations"))
  .filter((file) => file.endsWith(".sql"))
  .sort();
const identity = {
  schemaVersion: "1.0",
  candidate: "A2D5-P1",
  startingSnapshot: "snapshot-a2d5-p0-2026-10-18",
  dashboard: { ...dashboardRepository.identity, runtimeImageSourceRevision: imageRevision },
  agent: agentRepository.identity,
  toolchain: {
    dashboardBuild: {
      node: dashboardPackage.engines.node,
      npm: dashboardPackage.engines.npm,
    },
    evidenceGenerator: {
      node: run("node", ["--version"], dashboardRoot),
      npm: runNpm(["--version"], dashboardRoot).trim(),
    },
    rustc: run("rustc", ["--version"], agentRoot),
    cargo: run("cargo", ["--version"], agentRoot),
  },
  authority: {
    dashboardLock: fileIdentity(dashboardRoot, "package-lock.json"),
    dashboardDockerfile: fileIdentity(dashboardRoot, "Dockerfile"),
    agentLock: fileIdentity(agentRoot, "Cargo.lock"),
    agentManifest: fileIdentity(agentRoot, "Cargo.toml"),
    migrationHead: migrationFiles.at(-1),
    migrationCount: migrationFiles.length,
  },
  artifact: {
    dashboardImageDigest: imageDigest,
    agentPackage: externalFileIdentity(agentPackage),
    agentBinary: externalFileIdentity(agentBinary),
    agentReleaseManifest: externalFileIdentity(agentReleaseManifest),
    agentProvenance: externalFileIdentity(agentProvenance),
    agentPackageSbom: externalFileIdentity(agentPackageSbom),
  },
};
writeJson(path.join(evidenceRoot, "candidate-identity.json"), identity);

const imported = [];
for (const [source, target] of [
  [containerSbom, "container-sbom.spdx.json"],
  [containerVulnerabilities, "container-vulnerabilities.json"],
  [rustsecResult, "agent-rustsec.json"],
  [agentPackageSbom, "agent-package-sbom.spdx.json"],
  [agentReleaseManifest, "agent-release-manifest.json"],
  [agentProvenance, "agent-release-provenance.json"],
]) {
  if (source) {
    const resolvedSource = path.resolve(source);
    const resolvedTarget = path.join(evidenceRoot, target);
    if (resolvedSource !== resolvedTarget) fs.copyFileSync(resolvedSource, resolvedTarget);
    imported.push(target);
  }
}

const listFiles = (directory, prefix = "") =>
  fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relativePath = path.posix.join(prefix, entry.name);
    return entry.isDirectory() ? listFiles(path.join(directory, entry.name), relativePath) : [relativePath];
  });
const evidenceFiles = listFiles(evidenceRoot)
  .filter((file) => file !== "SHA256SUMS.json")
  .sort();
const hashes = Object.fromEntries(evidenceFiles.map((file) => [file, sha256File(path.join(evidenceRoot, file))]));
writeJson(path.join(evidenceRoot, "SHA256SUMS.json"), hashes);
console.log(JSON.stringify({ evidenceRoot, imported, hashes }, null, 2));
