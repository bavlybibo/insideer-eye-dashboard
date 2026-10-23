import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import path from "node:path";
const root=process.argv[2];
const read=p=>JSON.parse(readFileSync(path.join(root,p),"utf8"));
const sha=p=>createHash("sha256").update(readFileSync(path.join(root,p))).digest("hex");
const changed=["contracts/agent-policy-risk-controls.json","contracts/authority/connected-experience.json","contracts/authority/contract-authority.json","contracts/authority/manifest.json","contracts/dashboard-r7-compatibility.json","contracts/heartbeat-authority-receipt.response.json","contracts/heartbeat.semantic.request.json","contracts/support-delta.response.json","contracts/authority/session-presence-v1.json"];
for(const [file,baselineFile,paths] of [["architecture/phase-contract-change-allowlist.json","architecture/contract-baseline.json",changed],["architecture/phase-semantic-change-allowlist.json","architecture/semantic-baseline.json",["src/models/truth_contract.rs"]]]){
 const list=read(file), baseline=new Set(read(baselineFile).files.map(f=>f.path));
 for(const p of paths){
  const key=baseline.has(p)?"changes":"additions";list[key]??=[];
  const old=list[key].find(a=>a.path===p);
  const row={path:p,phase:"A2D6-L1A Authority 1.5",sha256:sha(p),reason:"Explicit user-approved Authority 1.5 session-provider revision; Windows session/runtime behavior unchanged."};
  if(old){row.previousSha256=old.sha256;Object.assign(old,row);}else list[key].push(row);
 }
 writeFileSync(path.join(root,file),JSON.stringify(list,null,2)+"\n");
}
