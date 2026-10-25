"use client";

import { ArrowLeft, ArrowRight, Bot, Check, Clipboard, LockKeyhole, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createIamAdminServiceAccount } from "@/services/iam/iam-admin.client";
import { SERVICE_ACCOUNT_ALLOWED_PERMISSIONS } from "@/types/enterprise-security";
import type { IamAdminProvider, IamAdminServiceAccount, IamAdminSnapshot } from "@/types/iam-admin";
import { base, Empty, Missing, Pane, PaneHeader, stateTone, Table, when } from "./iam-admin-shared";

export function Providers({ snapshot, providerId }: { snapshot: IamAdminSnapshot; providerId?: string }) {
  const selected = providerId ? snapshot.providers.find((provider) => provider.id === providerId) : undefined;
  if (providerId && !selected) return <Missing label="identity provider" />;
  if (selected)
    return (
      <div className="mt-4 grid gap-4">
        <div>
          <Link className="inline-flex items-center gap-2 text-xs font-semibold text-primary" href={`${base}/identity-providers`}>
            <ArrowLeft className="size-4" />
            Identity providers
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-semibold">{selected.key}</h2>
            <StatusLabel tone={stateTone(selected.state)}>{selected.state}</StatusLabel>
          </div>
        </div>
        <Pane>
          <PaneHeader
            title="Provider diagnostics"
            detail="Configuration is diagnostic/read only in IAM-C. Secrets, private keys, raw JWKS and tokens are never exposed."
          />
          <dl className="grid gap-px bg-border/50 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Protocol", selected.kind],
              ["Ownership", selected.ownership],
              ["Issuer", selected.issuer ?? "Not applicable"],
              ["Verifier", selected.verifierStatus],
              ["Algorithms", selected.allowedAlgorithms.join(", ") || "Not applicable"],
              ["Identities", selected.identityCount],
              ["Mapped groups", selected.mappedGroupCount],
              ["Last record update", when(selected.updatedAt)],
            ].map(([label, value]) => (
              <div className="bg-background p-4" key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 break-all text-sm font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </Pane>
      </div>
    );
  return (
    <Pane className="mt-4">
      <PaneHeader
        title="Identity Providers"
        detail="Qualified provider facts and ownership boundaries. Broader configuration management remains outside IAM-C."
      />
      <Table<IamAdminProvider>
        columns={[
          {
            key: "provider",
            header: "Provider",
            priority: "primary",
            cell: (provider) => (
              <>
                <strong>{provider.key}</strong>
                <span className="block text-xs text-muted-foreground">{provider.ownership}</span>
              </>
            ),
          },
          { key: "protocol", header: "Protocol", cell: (provider) => provider.kind },
          {
            key: "issuer",
            header: "Issuer",
            cell: (provider) => <span className="block max-w-sm break-all text-xs">{provider.issuer ?? "Not applicable"}</span>,
          },
          {
            key: "state",
            header: "State",
            cell: (provider) => <StatusLabel tone={stateTone(provider.state)}>{provider.state}</StatusLabel>,
          },
          {
            key: "verifier",
            header: "Verifier",
            cell: (provider) => <StatusLabel tone={stateTone(provider.verifierStatus)}>{provider.verifierStatus}</StatusLabel>,
          },
          { key: "identities", header: "Identities", cell: (provider) => provider.identityCount },
          { key: "groups", header: "Groups", cell: (provider) => provider.mappedGroupCount },
          {
            key: "open",
            header: <span className="sr-only">Open</span>,
            cell: (provider) => (
              <Link
                aria-label={`Open ${provider.key}`}
                className="grid size-8 place-items-center hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70"
                href={`${base}/identity-providers/${encodeURIComponent(provider.id)}`}
              >
                <ArrowRight className="size-4" />
              </Link>
            ),
          },
        ]}
        empty="No target identity provider is recorded."
        getRowKey={(provider) => provider.id}
        label="Identity providers"
        rows={snapshot.providers}
      />
    </Pane>
  );
}

export function ServiceAccounts({ snapshot, canManage }: { snapshot: IamAdminSnapshot; canManage: boolean }) {
  return (
    <div className="mt-4 grid gap-4">
      <Pane>
        <PaneHeader
          title="Service Accounts"
          detail="Non-interactive identities only. Stored credential digests are never returned; active key metadata is safe operational context."
        />
        <Table<IamAdminServiceAccount>
          columns={[
            {
              key: "identity",
              header: "Identity",
              priority: "primary",
              cell: (account) => (
                <>
                  <strong>{account.name}</strong>
                  <span className="block text-xs text-muted-foreground">NON-INTERACTIVE · {account.id}</span>
                </>
              ),
            },
            {
              key: "owner",
              header: "Owner / purpose",
              cell: (account) => (
                <>
                  {account.ownerId}
                  <span className="block max-w-xs text-xs text-muted-foreground">{account.description || "No purpose recorded"}</span>
                </>
              ),
            },
            {
              key: "scope",
              header: "Scope",
              cell: () => (
                <>
                  {snapshot.scope.organizationId}
                  <span className="block text-xs text-muted-foreground">{snapshot.scope.environmentId}</span>
                </>
              ),
            },
            {
              key: "permissions",
              header: "Permissions",
              cell: (account) => (
                <>
                  {account.permissions.length}
                  <span className="block max-w-xs text-xs text-muted-foreground">
                    {account.permissions.slice(0, 4).join(", ")}
                    {account.permissions.length > 4 ? "…" : ""}
                  </span>
                </>
              ),
            },
            {
              key: "credential",
              header: "Credential",
              cell: (account) =>
                account.activeCredential ? (
                  <>
                    <span>{account.activeCredential.keyId}</span>
                    <span className="block text-xs text-muted-foreground">
                      Prefix {account.activeCredential.secretPrefix}… · expires {when(account.activeCredential.expiresAt)}
                    </span>
                  </>
                ) : (
                  "No active credential"
                ),
            },
            { key: "last-used", header: "Last used", cell: (account) => when(account.lastUsedAt) },
            {
              key: "state",
              header: "State",
              cell: (account) => <StatusLabel tone={stateTone(account.state)}>{account.state}</StatusLabel>,
            },
          ]}
          empty="No service account is present."
          getRowKey={(account) => account.id}
          label="Service accounts"
          rows={snapshot.serviceAccounts}
        />
      </Pane>
      <ServiceAccountCreate canManage={canManage} />
    </div>
  );
}

export function ServiceAccountCreate({ canManage }: { canManage: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [permission, setPermission] = useState<string>(SERVICE_ACCOUNT_ALLOWED_PERMISSIONS[0]);
  const [ttl, setTtl] = useState(30);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const result = await createIamAdminServiceAccount({ name, description, permission, ttlDays: ttl });
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setToken(result.data.token);
    router.refresh();
  }
  if (!canManage)
    return (
      <Pane>
        <PaneHeader title="Lifecycle boundary" />
        <p className="p-4 text-xs text-muted-foreground">`service_accounts.manage` is required for creation and credential rotation.</p>
      </Pane>
    );
  if (!open)
    return (
      <div>
        <Button onClick={() => setOpen(true)} variant="outline">
          <Plus />
          Create service account
        </Button>
      </div>
    );
  return (
    <Pane>
      <PaneHeader
        title="Create non-interactive identity"
        detail="The generated secret is returned once and is never recoverable from INSIDEER EYE."
        action={
          <Button
            aria-label="Close service account creation"
            onClick={() => {
              setOpen(false);
              setToken(null);
            }}
            size="icon-sm"
            variant="ghost"
          >
            <X />
          </Button>
        }
      />
      {token ? (
        <div className="border border-warning/30 bg-warning/[.05] p-4">
          <strong className="text-sm">One-time credential</strong>
          <p className="mt-1 text-xs text-muted-foreground">Store it in the approved secret manager now. It will not be shown again.</p>
          <code className="mt-3 block break-all border border-border bg-background p-3 text-xs">{token}</code>
          <div className="mt-3 flex gap-2">
            <Button onClick={() => void navigator.clipboard.writeText(token)} size="sm" variant="secondary">
              <Clipboard />
              Copy once
            </Button>
            <Button
              onClick={() => {
                setToken(null);
                setOpen(false);
              }}
              size="sm"
              variant="outline"
            >
              <Check />I stored it
            </Button>
          </div>
        </div>
      ) : (
        <form className="grid gap-3 p-4 md:grid-cols-2" onSubmit={submit}>
          <label className="grid gap-1 text-xs">
            <span>Name</span>
            <input
              className="h-10 border border-border bg-background px-3"
              minLength={3}
              onChange={(e) => setName(e.target.value)}
              required
              value={name}
            />
          </label>
          <label className="grid gap-1 text-xs">
            <span>Purpose</span>
            <input
              className="h-10 border border-border bg-background px-3"
              onChange={(e) => setDescription(e.target.value)}
              value={description}
            />
          </label>
          <label className="grid gap-1 text-xs">
            <span>Exact read-only permission</span>
            <select
              className="h-10 border border-border bg-background px-2"
              onChange={(e) => setPermission(e.target.value)}
              value={permission}
            >
              {SERVICE_ACCOUNT_ALLOWED_PERMISSIONS.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs">
            <span>Credential lifetime (days)</span>
            <input
              className="h-10 border border-border bg-background px-3"
              max={90}
              min={1}
              onChange={(e) => setTtl(Number(e.target.value))}
              type="number"
              value={ttl}
            />
          </label>
          <div className="md:col-span-2">
            <div className="mb-3 flex gap-2 border border-border p-3 text-xs">
              <LockKeyhole className="size-4 shrink-0 text-primary" />
              <p>
                This identity cannot open an interactive session and can receive only the server-maintained service-compatible permission
                allowlist.
              </p>
            </div>
            <Button disabled={busy} type="submit">
              <Bot />
              {busy ? "Creating" : "Create and issue once"}
            </Button>
            {message ? <p className="mt-2 text-xs text-danger">{message}</p> : null}
          </div>
        </form>
      )}
    </Pane>
  );
}
