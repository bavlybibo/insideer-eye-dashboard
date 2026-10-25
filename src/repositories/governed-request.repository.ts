import "server-only";

import { createHash } from "node:crypto";
import path from "node:path";

import { JsonFileStore } from "@/repositories/json-file-store";
import { RepositoryError } from "@/repositories/repository-error";
import type {
  ActorReference,
  CreateGovernedRequestInput,
  GovernedRequest,
  GovernedRequestQuery,
  GovernedRequestRepository,
  GovernedRequestState,
  GovernedRequestTransition,
  IdempotencyRecord,
  PaginatedResult,
  ScopeReference,
  UpdateGovernedRequestInput,
} from "@/types/decision-control-plane";

type StoredRequest = GovernedRequest & {
  tenantId: string;
  organizationId: string;
  environmentId: string;
};

type GovernedRequestStore = {
  requests: StoredRequest[];
  idempotencyRecords: IdempotencyRecord[];
};

const lifecycle: Record<GovernedRequestState, readonly GovernedRequestState[]> = {
  draft: ["submitted", "cancelled"],
  submitted: ["evidence_review", "approval_required", "approved", "rejected", "cancelled", "blocked"],
  evidence_review: ["approval_required", "approved", "rejected", "cancelled", "blocked"],
  approval_required: ["approved", "rejected", "expired", "cancelled", "blocked"],
  approved: ["scheduled", "executing", "cancelled"],
  scheduled: ["executing", "cancelled", "expired"],
  executing: ["verification_required", "failed", "rolled_back"],
  verification_required: ["verified", "failed", "rolled_back"],
  verified: ["completed", "rolled_back"],
  completed: [],
  rejected: [],
  cancelled: [],
  failed: ["rolled_back", "scheduled"],
  rolled_back: [],
  expired: [],
  blocked: ["evidence_review", "approval_required", "cancelled"],
};

function canonicalize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalize(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function hashGovernedRequestPayload(input: CreateGovernedRequestInput) {
  return createHash("sha256").update(canonicalize(input)).digest("hex");
}

function nextRequestId(requests: readonly StoredRequest[]) {
  const maximum = requests.reduce((current, request) => {
    const numeric = Number(request.id.replace(/^REQ-/, ""));
    return Number.isFinite(numeric) ? Math.max(current, numeric) : current;
  }, 1041);
  return `REQ-${maximum + 1}`;
}

export class FileGovernedRequestRepository implements GovernedRequestRepository {
  private readonly store: JsonFileStore<GovernedRequestStore>;

  constructor(filePath = path.join(process.env.INSIDEER_EYE_DATA_DIR ?? process.cwd(), ".insideer-eye-data", "governed-requests.json")) {
    this.store = new JsonFileStore(filePath, () => ({ requests: [], idempotencyRecords: [] }));
  }

  async create(input: CreateGovernedRequestInput, actor: ActorReference, scope: ScopeReference): Promise<GovernedRequest> {
    const payloadHash = hashGovernedRequestPayload(input);
    let created!: GovernedRequest;
    await this.store.update((current) => {
      const now = new Date().toISOString();
      const activeRecords = current.idempotencyRecords.filter((record) => record.expiresAt > now);
      const existingRecord = activeRecords.find(
        (record) => record.key === input.idempotencyKey && record.tenantId === scope.tenantId && record.userId === actor.id,
      );
      if (existingRecord) {
        if (existingRecord.payloadHash !== payloadHash) {
          throw new RepositoryError(
            "IDEMPOTENCY_CONFLICT",
            "This idempotency key was already used with a different governed-request payload.",
            { resultEntityId: existingRecord.resultEntityId },
          );
        }
        const existingRequest = current.requests.find((request) => request.id === existingRecord.resultEntityId);
        if (!existingRequest) {
          throw new RepositoryError("PROVIDER_UNAVAILABLE", "The idempotency record points to a missing request entity.");
        }
        created = existingRequest;
        return { ...current, idempotencyRecords: activeRecords };
      }

      const id = nextRequestId(current.requests);
      const state: GovernedRequestState = input.approvalChain.some((approval) => approval.state === "pending")
        ? "approval_required"
        : "submitted";
      const auditReference = `AUD-${id}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const request: StoredRequest = {
        ...input,
        id,
        version: 1,
        requestedBy: actor,
        state,
        approvalReferences: input.approvalChain.map((approval) => approval.id),
        executionJobReferences: [],
        verificationState: "not_measured",
        auditReference,
        auditEvents: [{
          id: crypto.randomUUID(),
          at: now,
          actor,
          event: "Governed request created",
          detail: `Request created from decision ${input.decisionId} version ${input.decisionVersion}.`,
          auditReference,
        }],
        createdAt: now,
        updatedAt: now,
        tenantId: scope.tenantId,
        organizationId: scope.organizationId,
        environmentId: scope.environmentId,
      };
      created = request;
      return {
        requests: [...current.requests, request],
        idempotencyRecords: [
          ...activeRecords,
          {
            key: input.idempotencyKey,
            tenantId: scope.tenantId,
            userId: actor.id,
            operationType: "governed_request.create",
            payloadHash,
            resultEntityId: id,
            createdAt: now,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          },
        ],
      };
    });
    return created;
  }

  async getById(requestId: string, scope: ScopeReference): Promise<GovernedRequest | null> {
    const data = await this.store.read();
    return data.requests.find((request) => request.id === requestId && this.inScope(request, scope)) ?? null;
  }

  async list(query: GovernedRequestQuery): Promise<PaginatedResult<GovernedRequest>> {
    const data = await this.store.read();
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    const filtered = data.requests
      .filter((request) => request.tenantId === query.tenantId && request.environmentId === query.environmentId)
      .filter((request) => !query.decisionId || request.decisionId === query.decisionId)
      .filter((request) => !query.state?.length || query.state.includes(request.state))
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    return {
      items: filtered.slice((page - 1) * pageSize, page * pageSize),
      page,
      pageSize,
      total: filtered.length,
    };
  }

  async update(
    requestId: string,
    input: UpdateGovernedRequestInput,
    version: number,
    scope: ScopeReference,
  ): Promise<GovernedRequest> {
    let updated!: GovernedRequest;
    await this.store.update((current) => {
      const index = current.requests.findIndex((request) => request.id === requestId && this.inScope(request, scope));
      if (index < 0) throw new RepositoryError("VALIDATION_ERROR", "Governed request not found.");
      const existing = current.requests[index];
      if (!existing) throw new RepositoryError("VALIDATION_ERROR", "Governed request not found.");
      if (existing.version !== version) {
        throw new RepositoryError("VERSION_CONFLICT", "The governed request changed while it was being reviewed.", {
          submittedVersion: version,
          latestVersion: existing.version,
          latest: existing,
        });
      }
      const now = new Date().toISOString();
      const next: StoredRequest = { ...existing, ...input, version: existing.version + 1, updatedAt: now };
      const requests = [...current.requests];
      requests[index] = next;
      updated = next;
      return { ...current, requests };
    });
    return updated;
  }

  async transition(
    requestId: string,
    transition: GovernedRequestTransition,
    version: number,
    scope: ScopeReference,
  ): Promise<GovernedRequest> {
    let updated!: GovernedRequest;
    await this.store.update((current) => {
      const index = current.requests.findIndex((request) => request.id === requestId && this.inScope(request, scope));
      if (index < 0) throw new RepositoryError("VALIDATION_ERROR", "Governed request not found.");
      const existing = current.requests[index];
      if (!existing) throw new RepositoryError("VALIDATION_ERROR", "Governed request not found.");
      if (existing.version !== version) {
        throw new RepositoryError("VERSION_CONFLICT", "The governed request changed while it was being reviewed.", {
          submittedVersion: version,
          latestVersion: existing.version,
          latest: existing,
        });
      }
      if (!lifecycle[existing.state].includes(transition.to)) {
        throw new RepositoryError(
          "VALIDATION_ERROR",
          `Transition from ${existing.state} to ${transition.to} is not allowed.`,
        );
      }
      const now = new Date().toISOString();
      const auditReference = `AUD-${requestId}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const next: StoredRequest = {
        ...existing,
        state: transition.to,
        version: existing.version + 1,
        updatedAt: now,
        auditEvents: [
          ...existing.auditEvents,
          {
            id: crypto.randomUUID(),
            at: now,
            actor: transition.actor,
            event: `Request transitioned to ${transition.to}`,
            detail: transition.reason ?? "Lifecycle transition recorded.",
            auditReference,
          },
        ],
      };
      const requests = [...current.requests];
      requests[index] = next;
      updated = next;
      return { ...current, requests };
    });
    return updated;
  }

  private inScope(request: StoredRequest, scope: ScopeReference) {
    return request.tenantId === scope.tenantId
      && request.organizationId === scope.organizationId
      && request.environmentId === scope.environmentId;
  }
}

export const governedRequestRepository = new FileGovernedRequestRepository();
