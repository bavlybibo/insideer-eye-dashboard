const EXPECTED = "22.16.0";
if (process.versions.node !== EXPECTED) {
  console.error("");
  console.error(`[Insideer Eye] Unsupported Node.js runtime: v${process.versions.node}`);
  console.error(`[Insideer Eye] Required runtime: Node.js ${EXPECTED} exactly.`);
  console.error("");
  console.error("Install the pinned Node.js release, reopen the shell, and retry.");
  process.exit(1);
}
console.log(`[Insideer Eye] Runtime check passed: Node.js v${process.versions.node}`);
