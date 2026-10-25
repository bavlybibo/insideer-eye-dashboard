import "server-only";

import type { Sql } from "postgres";

import type { RemediationProviderIdentity } from "@/types/remediation-provider";

export type RemediationProviderLeaseRow = {
  id: string;
  work_kind: "patch" | "privilege";
  resource_id: string;
  tenant_id: string;
  organization_id: string;
  environment_id: string;
  lease_token: string;
  claimed_at: string;
  lease_expires_at: string;
};

export class DbLeaseCoordinator {
  constructor(private readonly sql: Sql) {}

  async claimRemediationProvider(identity: RemediationProviderIdentity, limit: number, leaseMs: number) {
    const boundedLimit = Math.max(1, Math.min(Math.trunc(limit) || 25, 50));
    const boundedLeaseMs = Math.max(1_000, Math.min(Math.trunc(leaseMs) || 300_000, 30 * 60_000));
    return this.sql.begin(
      async (tx) => tx<RemediationProviderLeaseRow[]>`
      with due as (
        select id
        from remediation_provider_queue_index
        where available_at <= now()
          and (state='queued' or (state='claimed' and lease_expires_at <= now()))
          and tenant_id=${identity.tenantId}
          and (${identity.organizationId ?? null}::text is null or organization_id=${identity.organizationId ?? null})
          and (${identity.environmentId ?? null}::text is null or environment_id=${identity.environmentId ?? null})
          and ((work_kind='patch' and ${identity.capabilities.includes("patch")})
            or (work_kind='privilege' and ${identity.capabilities.includes("privilege")}))
        order by available_at asc, id asc
        limit ${boundedLimit}
        for update skip locked
      )
      update remediation_provider_queue_index q
      set state='claimed',
          lease_owner_id=${identity.providerId},
          lease_token=gen_random_uuid()::text,
          lease_expires_at=now() + (${boundedLeaseMs} * interval '1 millisecond'),
          updated_at=now()
      from due
      where q.id=due.id
      returning q.id,q.work_kind,q.resource_id,q.tenant_id,q.organization_id,q.environment_id,
        q.lease_token, now()::text as claimed_at, q.lease_expires_at::text
    `,
    );
  }

  async renewRemediationProvider(id: string, providerId: string, leaseToken: string, leaseMs: number) {
    const boundedLeaseMs = Math.max(1_000, Math.min(Math.trunc(leaseMs) || 300_000, 30 * 60_000));
    return this.sql`
      update remediation_provider_queue_index
      set lease_expires_at=now() + (${boundedLeaseMs} * interval '1 millisecond'), updated_at=now()
      where id=${id} and state='claimed' and lease_owner_id=${providerId} and lease_token=${leaseToken}
        and lease_expires_at > now()
      returning id,lease_expires_at::text
    `;
  }

  async deferRemediationProvider(id: string, providerId: string, leaseToken: string, retryMs: number) {
    const boundedRetryMs = Math.max(1_000, Math.min(Math.trunc(retryMs) || 300_000, 24 * 60 * 60_000));
    return this.sql`
      update remediation_provider_queue_index
      set state='queued', available_at=now() + (${boundedRetryMs} * interval '1 millisecond'),
          lease_owner_id=null, lease_token=null, lease_expires_at=null, updated_at=now()
      where id=${id} and state='claimed' and lease_owner_id=${providerId} and lease_token=${leaseToken} and lease_expires_at > now()
      returning id
    `;
  }

  async completeRemediationProvider(id: string, providerId: string, leaseToken: string) {
    return this.sql`
      update remediation_provider_queue_index
      set state='done', lease_owner_id=null, lease_token=null, lease_expires_at=null, updated_at=now()
      where id=${id} and state='claimed' and lease_owner_id=${providerId} and lease_token=${leaseToken} and lease_expires_at > now()
      returning id
    `;
  }
}
