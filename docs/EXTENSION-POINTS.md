# Extension points

Supported extension boundaries are deliberately narrow: Data Fabric source adapters/mappings, governed egress connectors, Agent capability contracts, endpoint-remediation providers, and product workspace tabs backed by maintained domains.

Do not add a generic plugin route that can execute arbitrary server/endpoint code. New integrations must keep authentication, scope, provenance, bounded payloads and provider truth explicit. New endpoint actions must use typed capabilities and the governed command/approval path.
