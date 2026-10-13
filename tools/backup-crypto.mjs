#!/usr/bin/env node
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream, promises as fs } from "node:fs";
import { pipeline } from "node:stream/promises";
import process from "node:process";

const MAGIC="INSIDEER-EYE-BACKUP-V1\n";
function fail(message){console.error(message);process.exit(1);}
function args(){const out={};for(let i=3;i<process.argv.length;i+=2)out[process.argv[i].replace(/^--/,"")]=process.argv[i+1];return out;}
function key(){const raw=process.env.BACKUP_DATA_KEY_BASE64?.trim();if(!raw)throw new Error("BACKUP_DATA_KEY_BASE64 is required.");const value=Buffer.from(raw,"base64");if(value.length!==32)throw new Error("BACKUP_DATA_KEY_BASE64 must decode to exactly 32 bytes.");return value;}
async function hashFile(path){return await new Promise((resolve,reject)=>{const h=createHash("sha256");const s=createReadStream(path);s.on("data",c=>h.update(c));s.on("error",reject);s.on("end",()=>resolve(h.digest("hex")));});}
async function encrypt(input,output){
  const keyId=process.env.BACKUP_KMS_KEY_ID?.trim();if(!keyId)throw new Error("BACKUP_KMS_KEY_ID is required.");
  const stat=await fs.stat(input);const plaintextSha256=await hashFile(input);const iv=randomBytes(12);
  const header={format:"insideer-eye-backup-v1",algorithm:"AES-256-GCM",keyId,iv:iv.toString("base64"),plaintextSha256,plaintextBytes:stat.size,createdAt:new Date().toISOString()};
  const aad=Buffer.from(MAGIC+JSON.stringify(header)+"\n","utf8");
  const cipher=createCipheriv("aes-256-gcm",key(),iv);cipher.setAAD(aad);
  try{
    await fs.writeFile(output,aad,{flag:"wx"});
    await pipeline(createReadStream(input),cipher,createWriteStream(output,{flags:"a"}));
    await fs.appendFile(output,cipher.getAuthTag());
    const ciphertextSha256=await hashFile(output);console.log(JSON.stringify({...header,ciphertextSha256,output},null,2));
  }catch(error){await fs.rm(output,{force:true});throw error;}
}
async function readHeader(path){const handle=await fs.open(path,"r");try{const buf=Buffer.alloc(65536);const {bytesRead}=await handle.read(buf,0,buf.length,0);const text=buf.subarray(0,bytesRead).toString("utf8");if(!text.startsWith(MAGIC))throw new Error("Encrypted backup magic header is invalid.");const second=text.indexOf("\n",MAGIC.length);if(second<0)throw new Error("Encrypted backup header is incomplete.");const header=JSON.parse(text.slice(MAGIC.length,second));return{header,headerBytes:second+1,aad:Buffer.from(text.slice(0,second+1),"utf8")};}finally{await handle.close();}}
async function decrypt(input,output){
  const stat=await fs.stat(input);const {header,headerBytes,aad}=await readHeader(input);if(header.algorithm!=="AES-256-GCM")throw new Error("Unsupported backup encryption algorithm.");
  const configuredKeyId=process.env.BACKUP_KMS_KEY_ID?.trim();if(configuredKeyId&&configuredKeyId!==header.keyId)throw new Error(`Backup key id ${header.keyId} does not match configured ${configuredKeyId}.`);
  if(stat.size<=headerBytes+16)throw new Error("Encrypted backup is truncated.");const handle=await fs.open(input,"r");const tag=Buffer.alloc(16);try{await handle.read(tag,0,16,stat.size-16);}finally{await handle.close();}
  const decipher=createDecipheriv("aes-256-gcm",key(),Buffer.from(header.iv,"base64"));decipher.setAAD(aad);decipher.setAuthTag(tag);
  try{
    await pipeline(createReadStream(input,{start:headerBytes,end:stat.size-17}),decipher,createWriteStream(output,{flags:"wx"}));
    const plaintextSha256=await hashFile(output);if(plaintextSha256!==header.plaintextSha256)throw new Error("Decrypted backup SHA-256 does not match authenticated header.");
    console.log(JSON.stringify({format:header.format,algorithm:header.algorithm,keyId:header.keyId,plaintextSha256,output},null,2));
  }catch(error){await fs.rm(output,{force:true});throw error;}
}
const command=process.argv[2];const a=args();if(!a.input||!a.output)fail("Usage: backup-crypto.mjs encrypt|decrypt --input FILE --output FILE");
try{if(command==="encrypt")await encrypt(a.input,a.output);else if(command==="decrypt")await decrypt(a.input,a.output);else throw new Error("Command must be encrypt or decrypt.");}catch(error){fail(error instanceof Error?error.message:String(error));}
