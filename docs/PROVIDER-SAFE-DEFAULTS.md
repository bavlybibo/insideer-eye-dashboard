# Provider-safe defaults

Optional external identity and device providers default to `disabled`. The only active external provider modes are `disabled` and `api`; the historical `mock` value is accepted only as an upgrade alias and resolves to `disabled`.

```env
INSIDEER_IDENTITY_PROVIDER="disabled"
INSIDEER_DEVICE_PROVIDER="disabled"
INSIDEER_AGENT_PROVIDER="postgres"
```

Network/security-provider data belongs to Open Data Fabric connectors rather than phantom global provider switches. Provider credentials remain server-side, outbound hosts are allow-listed in production, and unavailable providers must surface unavailable/not-configured truth rather than zero results.
