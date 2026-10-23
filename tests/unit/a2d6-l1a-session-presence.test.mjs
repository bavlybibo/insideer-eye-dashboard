import assert from "node:assert/strict";
import test from "node:test";
import { endpointSessionPresenceSchema } from "../../src/schemas/agent-session-presence.schema.ts";

const common={schemaVersion:"1.0",sessionId:1,connectionState:"active",lockState:"unknown",lastTransitionAt:"2026-10-23T12:00:00.000Z",observedAt:"2026-10-23T12:00:00.000Z"};
const windows={...common,provider:"windows_scm_wts",providerState:"reconciled",sessionType:"console"};
const linux={...common,provider:"linux_logind",providerState:"observed",sessionType:"other"};

test("Authority 1.5 preserves the complete historical Windows enum combinations",()=>{
 for(const providerState of ["reconciled","native_event_reconciled"])
  for(const sessionType of ["console","rdp","other"])
   for(const connectionState of ["active","connected","connect_query","shadow","disconnected","idle","reset","down","init","unknown"])
    for(const lockState of ["locked","unlocked","unknown"])
     assert.equal(endpointSessionPresenceSchema.safeParse({...windows,providerState,sessionType,connectionState,lockState}).success,true);
});
test("Linux observed console and other are accepted without coercion",()=>{
 for(const sessionType of ["console","other"]){const value={...linux,sessionType};assert.deepEqual(endpointSessionPresenceSchema.parse(value),value);}
});
test("Provider branches reject cross-provider state and type semantics",()=>{
 for(const value of [
  {...windows,providerState:"observed"},{...windows,sessionType:"tty"},
  {...linux,providerState:"reconciled"},{...linux,providerState:"native_event_reconciled"},
  {...linux,sessionType:"rdp"},{...linux,sessionType:"tty"},
  {...linux,provider:"unknown"},{...linux,sessionType:"unknown"},{...linux,providerState:"unknown"},
 ])assert.equal(endpointSessionPresenceSchema.safeParse(value).success,false);
});
test("Shared session strictness, timestamp and identity bounds remain enforced",()=>{
 for(const source of [windows,linux]) for(const patch of [
  {extra:true},{sessionId:-1},{sessionId:1000001},{schemaVersion:"2.0"},
  {observedAt:"not-a-date"},{lockState:"active"},{userSidHash:"not-a-hash"},
 ])assert.equal(endpointSessionPresenceSchema.safeParse({...source,...patch}).success,false);
});
