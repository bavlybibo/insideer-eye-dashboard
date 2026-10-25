import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { runInThisContext } from "node:vm";
import ts from "typescript";

// Execute actual source in deterministic tests while replacing only external
// boundaries. PostgreSQL is deliberately unavailable in this test harness.
export function sourceLoader(overrides = {}) {
  const root = process.cwd();
  const nativeRequire = createRequire(path.join(root, "package.json"));
  const cache = new Map();
  function load(file) {
    const absolute = path.resolve(root, file);
    if (!absolute.startsWith(root + path.sep)) throw new Error("Source path escapes test repository");
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const module = { exports: {} };
    cache.set(absolute, module);
    const source = ts.transpileModule(readFileSync(absolute, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
      fileName: absolute,
    }).outputText;
    function requireSource(specifier) {
      if (Object.hasOwn(overrides, specifier)) return overrides[specifier];
      if (specifier === "server-only") return {};
      if (specifier === "postgres") throw new Error("A live database is forbidden in this deterministic test");
      if (specifier.startsWith("@/") || specifier.startsWith(".")) {
        const base = specifier.startsWith("@/") ? path.join(root, "src", specifier.slice(2)) : path.resolve(path.dirname(absolute), specifier);
        for (const suffix of ["", ".ts", ".tsx", "/index.ts"]) {
          if (existsSync(base + suffix) && /\.[cm]?[jt]sx?$/.test(base + suffix)) return load(base + suffix);
        }
        throw new Error(`Unresolved test source import ${specifier}`);
      }
      return nativeRequire(specifier);
    }
    runInThisContext(`(function(require,module,exports){${source}\n})`, { filename: absolute })(requireSource, module, module.exports);
    return module.exports;
  }
  return load;
}
