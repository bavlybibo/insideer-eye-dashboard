import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync } from "node:fs";
import path from "node:path";
if(process.argv.length!==5) throw new Error("Require Dashboard, Windows and Linux roots");
const [dashboard,windows,linux]=process.argv.slice(2).map(p=>path.resolve(p));
const sha=b=>createHash("sha256").update(b).digest("hex");
const authority=path.join(windows,"contracts/authority");
const json=p=>JSON.parse(readFileSync(p,"utf8"));
const put=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+"\n");
const oldHash="5283a1c00f40d549602d1de391e71cff1312b3091373f1717e660c9fe1e40f8c";
const manifest=json(path.join(authority,"manifest.json"));
for(const name of ["contract-authority.json","connected-experience.json"]){
 const p=path.join(authority,name),v=json(p);v.authorityVersion="1.5";
 if(name==="contract-authority.json"){
  v.snapshotId="insideer-eye-contract-authority-2026-10-a2d6-l1a";
  if(!v.artifacts.includes("session-presence-v1.json"))v.artifacts.push("session-presence-v1.json");
  const rule="Authority 1.5 adds strict linux_logind/observed SessionPresenceV1; windows_scm_wts is unchanged.";
  if(!v.compatibilityRules.includes(rule))v.compatibilityRules.push(rule);
 }put(p,v);
}
manifest.snapshotId="insideer-eye-contract-authority-2026-10-a2d6-l1a";manifest.authorityVersion="1.5";
if(!manifest.artifacts.some(a=>a.path==="session-presence-v1.json"))manifest.artifacts.push({path:"session-presence-v1.json"});
for(const a of manifest.artifacts)a.sha256=sha(readFileSync(path.join(authority,a.path)));
manifest.bundleSha256=sha(manifest.artifacts.map(a=>`${a.path}:${a.sha256}`).join("\n"));
put(path.join(authority,"manifest.json"),manifest);
for(const dest of [path.join(dashboard,"contracts/agent/authority"),path.join(linux,"contracts-used/authoritative/agent/authority")]){
 mkdirSync(dest,{recursive:true});for(const name of readdirSync(authority))copyFileSync(path.join(authority,name),path.join(dest,name));
}
for(const [root,dirs] of [[windows,["src","contracts","tools"]],[dashboard,["src","contracts","tools","tests"]],[linux,["source","contracts-used","qualification","tests"]]]){
 for(const dir of dirs){
  const walk=base=>{for(const e of readdirSync(base,{withFileTypes:true})){
   const p=path.join(base,e.name);
   if(e.isDirectory()){if(!["history","results","a2d6-l1a"].includes(e.name))walk(p);continue;}
   if(!/\.(rs|ts|mjs|json|py)$/.test(e.name)||p.startsWith(authority+path.sep))continue;
   const before=readFileSync(p,"utf8");
   const after=before.replaceAll(oldHash,manifest.bundleSha256).replaceAll('"1.4"','"1.5"').replaceAll("'1.4'","'1.5'")
    .replaceAll("Authority 1.4","Authority 1.5").replaceAll("Authority v1.4","Authority v1.5").replaceAll("current v1.4","current v1.5")
    .replaceAll("pinned to v1.4","pinned to v1.5").replaceAll("mirrors v1.4","mirrors v1.5").replaceAll("advances to v1.4","advances to v1.5");
   if(after!==before)writeFileSync(p,after);
  }};walk(path.join(root,dir));
 }
}
console.log(JSON.stringify({authorityVersion:manifest.authorityVersion,bundleSha256:manifest.bundleSha256,artifacts:manifest.artifacts.length}));
