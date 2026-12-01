const fs = require("node:fs"),
  path = require("node:path"),
  Module = require("node:module"),
  ts = require("typescript");
const root = path.resolve(__dirname, "../.."),
  resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...args) {
  return resolve.call(
    this,
    request.startsWith("@/") ? path.join(root, "src", request.slice(2)) : request,
    parent,
    ...args,
  );
};
for (const ext of [".ts", ".tsx"])
  require.extensions[ext] = (module, file) =>
    module._compile(
      ts.transpileModule(fs.readFileSync(file, "utf8"), {
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.CommonJS,
          jsx: ts.JsxEmit.ReactJSX,
          esModuleInterop: true,
        },
      }).outputText,
      file,
    );
const React = require("react"),
  { renderToStaticMarkup } = require("react-dom/server"),
  { AgentCommandLifecycle } = require(path.join(root, "src/features/agents/components/agent-display-primitives.tsx")),
  { AgentCommandDetailWorkspace } = require(
    path.join(root, "src/features/agents/components/agent-command-detail-workspace.tsx"),
  );
const command = {
  id: "agent_command_synthetic_installation_preview_012345678901234567890123456789",
  agentId: "agent_fixture_not_enrolled",
  commandType: "refresh_policy",
  state: "completed",
  version: 6,
  reason: "Synthetic UI contract fixture; no command was issued or executed",
  createdAt: "2026-12-01T00:00:00.000Z",
  parameters: {},
  verificationHash: "e".repeat(64),
  verificationSummary: "Synthetic result display fixture.",
  auditReference: "fixture-only",
};
function workspace(canCreateCommand = false) {
  return renderToStaticMarkup(
    React.createElement(AgentCommandDetailWorkspace, {
      detail: {
        agent: { id: command.agentId, status: "offline" },
        commandEvents: Array.from({ length: 6 }, (_, index) => ({
          id: "fixture_event_" + index,
          commandId: command.id,
        })),
      },
      commands: [command],
      setCommands: () => {
        throw Error("MUTATION_FORBIDDEN_IN_RENDER_TEST");
      },
      canCreateCommand,
    }),
  );
}
module.exports = {
  lifecycle: (state) => renderToStaticMarkup(React.createElement(AgentCommandLifecycle, { state })),
  workspace,
  command,
};
