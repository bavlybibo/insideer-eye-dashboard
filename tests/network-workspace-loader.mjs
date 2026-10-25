import { readFileSync } from "node:fs";
import { sourceLoader } from "./load-source-module.mjs";
import { createElement } from "react";

export function networkWorkspaceLoader(extra = {}) {
  const pure = sourceLoader();
  const boundary = () => { throw new Error("Database/runtime access forbidden in deterministic N2 tests"); };
  const overrides = {
    "../../modules/network-sensor/contracts/proposed/network-common-v1.schema.json": JSON.parse(readFileSync("modules/network-sensor/contracts/proposed/network-common-v1.schema.json", "utf8")),
    "@/repositories/agent-control-plane.repository.factory": { getAgentControlPlaneRepository: boundary },
    "@/repositories/postgres-insider-risk.repository": { getPostgresClient: boundary },
    "@/repositories/postgres-insider-risk/rls": { withRlsScope: boundary },
    "@/services/operational-alert.service": { listOperationalAlerts: boundary },
    "@/services/endpoint-intelligence.shared": { ...pure("src/services/endpoint-intelligence/risk.ts"), ...pure("src/services/endpoint-intelligence/presentation.ts"), getEndpointSnapshot: boundary },
    "@/lib/api/auth": { authorizeApi: async () => ({ ok: false }) },
    "next/link": { __esModule: true, default: ({ children, prefetch: _prefetch, ...props }) => createElement("a", props, children) },
    ...extra,
  };
  for (const name of ["network-flow-v1", "dns-observation-v1", "tls-observation-v1"]) overrides[`../../modules/network-sensor/fixtures/${name}.json`] = JSON.parse(readFileSync(`modules/network-sensor/fixtures/${name}.json`, "utf8"));
  return sourceLoader(overrides);
}
