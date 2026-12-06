import "server-only";
import { spawn } from "node:child_process";
import path from "node:path";
import { behaviorModel } from "@/lib/behavior-intelligence/features";
export type InferenceRequest = { schemaSha256: string; vectorSha256: string; features: number[] };
export function predictBehavior(request: InferenceRequest): Promise<Record<string, unknown>> {
  if (process.env.BEHAVIOR_INFERENCE_ENABLED !== "1") throw new Error("BEHAVIOR_INFERENCE_DISABLED");
  const python = process.env.BEHAVIOR_PYTHON?.trim();
  const modelDir = process.env.BEHAVIOR_MODEL_DIR?.trim();
  if (!python || !modelDir || !path.isAbsolute(python) || !path.isAbsolute(modelDir))
    throw new Error("BEHAVIOR_INFERENCE_NOT_CONFIGURED");
  const worker = path.join(process.cwd(), "deployment/behavior-intelligence/inference_worker.py");
  const bytes = Buffer.from(JSON.stringify(request));
  if (bytes.length > 65536) throw new Error("BEHAVIOR_REQUEST_LIMIT");
  return new Promise((resolve, reject) => {
    const child = spawn(python, ["-I", "-B", worker, "--model-dir", modelDir, "--predict-one"], {
      shell: false,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        NODE_ENV: process.env.NODE_ENV,
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
        INSIDEER_BEHAVIOR_INFERENCE_ENABLED: "1",
        OMP_NUM_THREADS: "1",
        OPENBLAS_NUM_THREADS: "1",
        MKL_NUM_THREADS: "1",
      },
    });
    let stdout = "";
    let stderrBytes = 0;
    let settled = false;
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      done(new Error("BEHAVIOR_INFERENCE_TIMEOUT"));
    }, 15000);
    function done(error?: Error, value?: Record<string, unknown>) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(value ?? {});
    }
    child.on("error", () => done(new Error("BEHAVIOR_WORKER_START_FAILED")));
    child.stdin.on("error", () => {
      child.kill("SIGKILL");
      done(new Error("BEHAVIOR_WORKER_INPUT_FAILED"));
    });
    child.stdout.on("data", (data: Buffer) => {
      stdout += data.toString("utf8");
      if (Buffer.byteLength(stdout) > 65536) {
        child.kill("SIGKILL");
        done(new Error("BEHAVIOR_WORKER_OUTPUT_LIMIT"));
      }
    });
    child.stderr.on("data", (data: Buffer) => {
      stderrBytes += data.length;
      if (stderrBytes > 65536) {
        child.kill("SIGKILL");
        done(new Error("BEHAVIOR_WORKER_DIAGNOSTIC_LIMIT"));
      }
    });
    child.on("close", (code) => {
      if (settled) return;
      if (code !== 0) {
        done(new Error("BEHAVIOR_WORKER_FAILED"));
        return;
      }
      try {
        const v = JSON.parse(stdout) as Record<string, unknown>;
        const keys = [
          "contractVersion",
          "modelSha256",
          "runSha256",
          "schemaSha256",
          "vectorSha256",
          "engineVersion",
          "rawScore",
          "threshold",
          "alert",
          "scoreMeaning",
          "decisionUnit",
        ];
        if (!v || Array.isArray(v) || Object.keys(v).sort().join(",") !== keys.sort().join(",")) throw new Error();
        if (
          v.contractVersion !== "behavior-inference-v1" ||
          v.modelSha256 !== behaviorModel.modelSha256 ||
          v.runSha256 !== behaviorModel.runSha256 ||
          v.schemaSha256 !== behaviorModel.schemaSha256 ||
          v.vectorSha256 !== request.vectorSha256 ||
          v.engineVersion !== "2.1.4" ||
          typeof v.rawScore !== "number" ||
          !Number.isFinite(v.rawScore) ||
          v.rawScore < 0 ||
          v.rawScore > 1 ||
          v.threshold !== behaviorModel.threshold ||
          v.alert !== v.rawScore >= behaviorModel.threshold ||
          v.scoreMeaning !== "raw_model_score_not_calibrated_probability" ||
          v.decisionUnit !== "end_of_day"
        )
          throw new Error();
        done(undefined, v);
      } catch {
        done(new Error("BEHAVIOR_WORKER_RESPONSE_REJECTED"));
      }
    });
    child.stdin.end(bytes);
  });
}
