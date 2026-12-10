const fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm"),
  ts = require("typescript");
module.exports = function loadTypescript(file, mocks = {}, cache = new Map()) {
  file = path.resolve(file);
  if (file.endsWith(".json")) return JSON.parse(fs.readFileSync(file, "utf8"));
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} };
  cache.set(file, module);
  const source = fs.readFileSync(file, "utf8");
  const code = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  function resolve(id) {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id === "server-only") return {};
    if (id.startsWith("@/") || id.startsWith(".")) {
      const base = id.startsWith("@/")
        ? path.resolve(__dirname, "../../src", id.slice(2))
        : path.resolve(path.dirname(file), id);
      for (const candidate of [base, base + ".ts", path.join(base, "index.ts")])
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return loadTypescript(candidate, mocks, cache);
      throw new Error("Unresolved test module: " + id);
    }
    return require(id);
  }
  vm.runInThisContext("(function(require,module,exports){" + code + "\n})", { filename: file })(
    resolve,
    module,
    module.exports,
  );
  return module.exports;
};
