# Visual QA fixtures

This standalone development tool writes bounded, labeled records through the configured PostgreSQL runtime role. It is never imported by application code.

Required guard:

```powershell
$env:VISUAL_QA_FIXTURES_ENABLED = "true"
npm run visual-qa:fixtures
```

The tool refuses `NODE_ENV=production`, refuses non-loopback databases, and always uses the exact local scope `tenant_insideer_demo / org_finco_demo / env_production`. Every owned row uses the `sd1_` prefix and/or the `SYNTHETIC DEVELOPMENT DATA` label. Cleanup deletes only those rows:

```powershell
npm run visual-qa:fixtures:cleanup
```

Use `npm run visual-qa:fixtures:status` to count the owned records.
