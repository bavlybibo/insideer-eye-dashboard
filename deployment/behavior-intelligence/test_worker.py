"""Pure contract tests: no model loading, prediction, training, database or network."""
import hashlib, importlib.util, json, math, os, struct, unittest
from pathlib import Path
from unittest.mock import patch
spec = importlib.util.spec_from_file_location("behavior_worker", Path(__file__).with_name("inference_worker.py"))
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)

def request(values=None):
    values = values if values is not None else [1,0,0,0,1]*3+[6,1]
    return {"schemaSha256":worker.SCHEMA_SHA,"vectorSha256":hashlib.sha256(struct.pack("<17f",*values)).hexdigest(),"features":values}

class WorkerContractTests(unittest.TestCase):
    def test_exact_schema_and_float32_hash(self):
        self.assertEqual(len(worker.COLUMNS),17)
        self.assertEqual(hashlib.sha256(json.dumps(worker.COLUMNS).encode()).hexdigest(),worker.SCHEMA_SHA)
        self.assertEqual(worker.validate_request(request()),request()["features"])
    def test_duplicates_fields_schema_and_digest(self):
        with self.assertRaises(ValueError): worker.unique_pairs([("a",1),("a",2)])
        for body in ([],{},dict(request(),extra=True),dict(request(),schemaSha256="0"*64),dict(request(),vectorSha256="0"*64)):
            with self.assertRaises(ValueError): worker.validate_request(body)
    def test_invalid_numeric_and_calendar_domains(self):
        for index,value in ((0,-1),(1,-1),(2,-1),(4,2),(15,7),(16,0),(0,True),(0,math.nan)):
            vector=request()["features"].copy();vector[index]=value
            body=request(vector)
            with self.assertRaises(ValueError): worker.validate_request(body)
    def test_explicit_activation_required_before_any_model_access(self):
        with patch.dict(os.environ,{"INSIDEER_BEHAVIOR_INFERENCE_ENABLED":"0"}):
            with self.assertRaisesRegex(ValueError,"INFERENCE_NOT_ENABLED"): worker.predict("/not-a-model",request())

if __name__ == "__main__": unittest.main()
