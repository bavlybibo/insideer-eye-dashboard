import assert from "node:assert/strict";import test from "node:test";
import {agentStateTone,endpointActionSupportedOnPlatform} from "../../src/lib/agents/platform-actions.ts";
test("Windows-only maintenance is rejected for Linux and unknown platforms",()=>{
 for(const action of ["restart_spooler","restart_windows_audio","restart_explorer"]){
  assert.equal(endpointActionSupportedOnPlatform("windows",action),true);
  assert.equal(endpointActionSupportedOnPlatform("linux",action),false);
 }
 assert.equal(endpointActionSupportedOnPlatform("linux","refresh_policy"),true);
 assert.equal(endpointActionSupportedOnPlatform(undefined,"refresh_policy"),false);
});
test("negative authorization and activity states never appear green",()=>{
 for(const state of ["unauthorized","not_authorized","inactive","unverified","unsupported","device_not_ready","authorization_required"])
  assert.notEqual(agentStateTone(state),"success");
 assert.equal(agentStateTone("authorized"),"success");assert.equal(agentStateTone("healthy"),"success");
});
