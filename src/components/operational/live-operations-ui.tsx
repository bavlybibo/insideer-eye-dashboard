
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { PageContainer } from "@/components/layout/page-container";
import { LiveTableClient } from "@/components/operational/live-table-client";
import { StatusLabel } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function LivePage({
  eyebrow,
  title,
  description,
  observedAt,
  children,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  observedAt: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <PageContainer className="pb-16">
      <header className="rounded-2xl border border-primary/20 bg-card/75 p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.15em] text-primary">
              {eyebrow}
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-[-0.035em]">{title}</h1>
            <p className="mt-2 max-w-4xl text-sm leading-6 text-muted-foreground">
              {description}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <StatusLabel tone="success">Provider-backed</StatusLabel>
              <span>PostgreSQL + Native Agent</span>
              <span>Observed {new Date(observedAt).toLocaleString()}</span>
            </div>
          </div>
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </div>
      </header>
      <div className="mt-5">{children}</div>
    </PageContainer>
  );
}

export function MetricGrid({
  items,
}: {
  items: Array<{
    label: string;
    value: string | number;
    detail: string;
    icon: LucideIcon;
    tone?: "success" | "warning" | "danger" | "info";
  }>;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {items.map(({ label, value, detail, icon: Icon, tone = "info" }) => (
        <Card key={label}>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
                <Icon className="size-4" />
              </span>
              <StatusLabel tone={tone}>{label}</StatusLabel>
            </div>
            <strong className="mt-4 block text-2xl">{value}</strong>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function LiveTable({
  headers,
  rows,
  empty,
}: {
  headers: string[];
  rows: ReactNode[][];
  empty: string;
}) {
  return (
    <Card className="mt-5 overflow-hidden">
      <CardHeader>
        <div>
          <CardTitle>Provider-observed records</CardTitle>
          <CardDescription>
            Live retained data only. No synthetic rows are merged into this view.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <LiveTableClient empty={empty} headers={headers} rows={rows} />
      </CardContent>
    </Card>
  );
}

export function NotConfigured({
  title,
  detail,
  requirements,
}: {
  title: string;
  detail: string;
  requirements: string[];
}) {
  return (
    <PageContainer>
      <Card className="mx-auto max-w-3xl">
        <CardHeader>
          <div>
            <StatusLabel tone="warning">Provider not configured</StatusLabel>
            <CardTitle className="mt-3 text-xl">{title}</CardTitle>
            <CardDescription className="mt-2">{detail}</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm font-semibold">Required connection</p>
          <ul className="mt-3 grid gap-2 text-sm text-muted-foreground">
            {requirements.map((item) => (
              <li className="rounded-xl border border-border/70 bg-background/40 px-3 py-2" key={item}>
                {item}
              </li>
            ))}
          </ul>
          <p className="mt-5 text-xs leading-5 text-muted-foreground">
            This page intentionally shows no simulated identities, devices, vulnerabilities or actions.
          </p>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
