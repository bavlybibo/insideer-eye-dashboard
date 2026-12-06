"""Bounded local CPU inference for the owner's frozen endpoint model. No training or network."""
import argparse, hashlib, json, math, os, struct, sys
from pathlib import Path

MODEL_SHA = "5708b979154a3ad92570d073535411a53246d3391d0cfa74a1c8267fc099a708"
RUN_SHA = "254c4604e8e34f6862ad567da4aec810386468f7c2875924228a88411f3bab09"
SCHEMA_SHA = "a0fb9c6e152422e61138fd804485ea8b069fec16dce2a6077bbb4d0fd7c08c7c"
THRESHOLD = 0.9703136060237885
COLUMNS = [n+s for n in ("logon_events","file_events","device_events")
           for s in ("","_mean_prev30rows","_std_prev30rows","_z_prev30rows","_cold")] + ["day_of_week","weekend"]

def unique_pairs(pairs):
    result = {}
    for k,v in pairs:
        if k in result: raise ValueError("DUPLICATE_JSON_KEY")
        result[k] = v
    return result

def contract(directory):
    root = Path(directory)
    if not root.is_absolute() or root.is_symlink(): raise ValueError("MODEL_DIRECTORY_AUTHORITY")
    values = {}
    for name, digest in (("xgboost.json", MODEL_SHA),("run.json",RUN_SHA)):
        p = root/name
        if p.is_symlink() or not p.is_file() or p.stat().st_size > 2_000_000: raise ValueError("MODEL_FILE_AUTHORITY")
        raw = p.read_bytes()
        if hashlib.sha256(raw).hexdigest() != digest: raise ValueError("MODEL_HASH_MISMATCH")
        values[name] = json.loads(raw, object_pairs_hook=unique_pairs)
    run, model = values["run.json"], values["xgboost.json"]
    if run["columns"] != COLUMNS or model["learner"]["feature_names"] != COLUMNS: raise ValueError("FEATURE_ORDER")
    if hashlib.sha256(json.dumps(COLUMNS).encode()).hexdigest() != SCHEMA_SHA or run["schema_sha256"] != SCHEMA_SHA: raise ValueError("SCHEMA_HASH")
    if model["version"] != [2,1,4] or model["learner"]["objective"]["name"] != "binary:logistic": raise ValueError("MODEL_CONTRACT")
    if len(model["learner"]["gradient_booster"]["model"]["trees"]) != 200: raise ValueError("TREE_COUNT")
    if run["thresholds"]["xgboost"] != THRESHOLD or run["decision_unit"] != "end-of-day": raise ValueError("THRESHOLD_OR_DECISION_UNIT")
    return root, run

def validate_request(request):
    if not isinstance(request, dict): raise ValueError("REQUEST_FIELDS")
    if set(request) != {"schemaSha256","vectorSha256","features"}: raise ValueError("REQUEST_FIELDS")
    values = request["features"]
    if request["schemaSha256"] != SCHEMA_SHA or not isinstance(values,list) or len(values) != 17: raise ValueError("FEATURE_SCHEMA")
    if any(isinstance(v,bool) or not isinstance(v,(int,float)) or not math.isfinite(v) for v in values): raise ValueError("NONFINITE_FEATURE")
    raw = struct.pack("<17f", *values)
    if hashlib.sha256(raw).hexdigest() != request["vectorSha256"]: raise ValueError("VECTOR_HASH")
    for i in (0,5,10):
        if any(values[j] < 0 for j in (i,i+1,i+2)) or values[i+4] not in (0,1): raise ValueError("FEATURE_DOMAIN")
    if values[15] not in range(7) or values[16] != int(values[15] >= 5): raise ValueError("CALENDAR_FEATURES")
    return values

def predict(directory, request):
    if os.environ.get("INSIDEER_BEHAVIOR_INFERENCE_ENABLED") != "1": raise ValueError("INFERENCE_NOT_ENABLED")
    values = validate_request(request)
    root, _ = contract(directory)
    # Optional dependencies load only in the explicitly enabled inference path.
    import numpy as np
    import xgboost as xgb
    if xgb.__version__ != "2.1.4": raise ValueError("ENGINE_VERSION")
    vector = np.asarray(values, dtype=np.float32).reshape(1,17)
    if not np.isfinite(vector).all(): raise ValueError("FLOAT32_OVERFLOW")
    booster = xgb.Booster(params={"nthread":1,"device":"cpu"})
    booster.load_model(root/"xgboost.json")
    if booster.feature_names != COLUMNS or booster.num_features() != 17: raise ValueError("LOADED_SCHEMA")
    prediction = booster.predict(xgb.DMatrix(vector, feature_names=COLUMNS))
    if prediction.shape != (1,): raise ValueError("PREDICTION_SHAPE")
    score = float(prediction[0])
    if not math.isfinite(score) or not 0 <= score <= 1: raise ValueError("PREDICTION_RANGE")
    return {"contractVersion":"behavior-inference-v1","modelSha256":MODEL_SHA,"runSha256":RUN_SHA,
            "schemaSha256":SCHEMA_SHA,"vectorSha256":request["vectorSha256"],"engineVersion":xgb.__version__,
            "rawScore":score,"threshold":THRESHOLD,"alert":score >= THRESHOLD,
            "scoreMeaning":"raw_model_score_not_calibrated_probability","decisionUnit":"end_of_day"}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model-dir",required=True)
    mode=parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--inspect-contract",action="store_true")
    mode.add_argument("--predict-one",action="store_true")
    a=parser.parse_args()
    try:
        if a.inspect_contract:
            contract(a.model_dir)
            result={"status":"CONTRACT_VERIFIED_WITHOUT_INFERENCE","modelSha256":MODEL_SHA,"schemaSha256":SCHEMA_SHA,"columns":COLUMNS}
        else:
            raw=sys.stdin.buffer.read(65537)
            if len(raw)>65536: raise ValueError("REQUEST_TOO_LARGE")
            request=json.loads(raw,object_pairs_hook=unique_pairs)
            result=predict(a.model_dir,request)
        print(json.dumps(result,allow_nan=False,separators=(",",":")))
        return 0
    except Exception as error:
        # Neither request bodies, paths, local identities nor tracebacks belong in worker diagnostics.
        reason = str(error) if type(error) is ValueError and str(error).replace("_","").isalnum() else type(error).__name__
        print(json.dumps({"status":"INFERENCE_FAILED","reason":reason}),file=sys.stderr)
        return 1
if __name__ == "__main__": raise SystemExit(main())
