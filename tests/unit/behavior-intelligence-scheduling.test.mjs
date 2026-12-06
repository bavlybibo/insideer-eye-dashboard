import assert from "node:assert/strict";import test from "node:test";import ts from "typescript";import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../../src/services/behavior-intelligence.service.ts",import.meta.url),"utf8");
function service(env,due=[]) {
 const calls=[];const module={exports:{}};const repository={eligibleBehaviorUserDays:async(scope)=>{calls.push(scope);return due;}};
 const scopes=[{tenantId:"a",organizationId:"o",environmentId:"e"},{tenantId:"b",organizationId:"o",environmentId:"e"}];
 const require=id=>id==="@/lib/auth/tenant-context"?{getTenantAuthRegistry:()=>scopes}:id==="@/repositories/behavior-intelligence.repository"?repository:{};
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports","process",code)(require,module,module.exports,{env});return {run:module.exports.prepareScheduledBehaviorDays,calls};
}
test("automatic preparation requires both explicit switches and performs no discovery when disabled",async()=>{
 for(const env of [{},{BEHAVIOR_AUTO_PREPARE_ENABLED:"1"},{BEHAVIOR_ANALYSIS_ENABLED:"1"}]){const s=service(env);assert.equal((await s.run()).status,"disabled");assert.equal(s.calls.length,0);}
});
test("automatic preparation inspects exactly one authorized scope per call and fabricates no uncovered user-day",async()=>{
 const s=service({BEHAVIOR_ANALYSIS_ENABLED:"1",BEHAVIOR_AUTO_PREPARE_ENABLED:"1"});assert.deepEqual(await s.run(),{status:"observed",prepared:0});assert.equal(s.calls.length,1);assert.ok(["a","b"].includes(s.calls[0].tenantId));
});
