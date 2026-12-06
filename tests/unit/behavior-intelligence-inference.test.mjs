import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import ts from "typescript";
import { behaviorModel } from "../../src/lib/behavior-intelligence/features.ts";
const require = createRequire(import.meta.url);
const source = readFileSync(new URL("../../src/services/behavior-intelligence/inference.ts", import.meta.url), "utf8");
function load(mode = "valid", enabled = true) {
  let observed,
    killed = 0;
  const child = new EventEmitter();
  child.stdin = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  const reply = {
    contractVersion: "behavior-inference-v1",
    modelSha256: behaviorModel.modelSha256,
    runSha256: behaviorModel.runSha256,
    schemaSha256: behaviorModel.schemaSha256,
    vectorSha256: "test-vector",
    engineVersion: "2.1.4",
    rawScore: 0.2,
    threshold: behaviorModel.threshold,
    alert: false,
    scoreMeaning: "raw_model_score_not_calibrated_probability",
    decisionUnit: "end_of_day",
  };
  child.kill = (signal) => {
    assert.equal(signal, "SIGKILL");
    killed++;
    return true;
  };
  child.stdin.end = () =>
    queueMicrotask(() => {
      if (mode === "input-error") child.stdin.emit("error", new Error("broken pipe"));
      else {
        if (mode === "wrong-threshold") reply.threshold = 0.5;
        if (mode === "wrong-model") reply.modelSha256 = "0".repeat(64);
        if (mode === "wrong-alert") reply.alert = true;
        child.stdout.emit(
          "data",
          Buffer.from(mode === "contaminated" ? "INFO\n" + JSON.stringify(reply) : JSON.stringify(reply)),
        );
        child.emit("close", mode === "nonzero" ? 7 : 0);
      }
    });
  const module = { exports: {} };
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const fakeRequire = (id) =>
    id === "server-only"
      ? {}
      : id === "@/lib/behavior-intelligence/features"
        ? { behaviorModel }
        : id === "node:child_process"
          ? {
              spawn: (...args) => {
                observed = args;
                return child;
              },
            }
          : require(id);
  const fakeProcess = {
    env: {
      BEHAVIOR_INFERENCE_ENABLED: enabled ? "1" : "0",
      BEHAVIOR_PYTHON: process.execPath,
      BEHAVIOR_MODEL_DIR: process.cwd(),
      DATABASE_RUNTIME_URL: "must-not-forward",
      API_TOKEN: "must-not-forward",
    },
    cwd: () => process.cwd(),
  };
  new Function("require", "module", "exports", "process", code)(fakeRequire, module, module.exports, fakeProcess);
  return { predict: module.exports.predictBehavior, observed: () => observed, killed: () => killed };
}
const request = { schemaSha256: behaviorModel.schemaSha256, vectorSha256: "test-vector", features: Array(17).fill(0) };
test("inference is disabled before process creation by default", () => {
  const w = load("valid", false);
  assert.throws(() => w.predict(request), /DISABLED/);
  assert.equal(w.observed(), undefined);
});
test("worker invocation is fixed, bounded and excludes application secrets (mock transport only)", async () => {
  const w = load();
  const result = await w.predict(request);
  assert.equal(result.rawScore, 0.2);
  const [executable, args, options] = w.observed();
  assert.equal(executable, process.execPath);
  assert.deepEqual(args.slice(0, 2), ["-I", "-B"]);
  assert.equal(args.at(-1), "--predict-one");
  assert.equal(options.shell, false);
  assert.equal(options.env.DATABASE_RUNTIME_URL, undefined);
  assert.equal(options.env.API_TOKEN, undefined);
  assert.equal(options.env.OMP_NUM_THREADS, "1");
});
test("mismatched model, threshold, alert, contaminated stdout and failed child are rejected", async () => {
  for (const mode of ["wrong-model", "wrong-threshold", "wrong-alert", "contaminated", "nonzero"]) {
    const w = load(mode);
    await assert.rejects(w.predict(request), /BEHAVIOR_WORKER_(RESPONSE_REJECTED|FAILED)/);
  }
});
test("a failed input pipe terminates the owned worker", async () => {
  const w = load("input-error");
  await assert.rejects(w.predict(request), /INPUT_FAILED/);
  assert.equal(w.killed(), 1);
});
