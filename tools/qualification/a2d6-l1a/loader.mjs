import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
const root = fileURLToPath(new URL("../../../", import.meta.url));
export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const base=path.join(root,"src",specifier.slice(2));
    for(const suffix of [".ts",".tsx","/index.ts"]) if(existsSync(base+suffix)) return {url:pathToFileURL(base+suffix).href,shortCircuit:true};
  }
  return nextResolve(specifier,context);
}
