import type {
  ActorReference,
  DecisionOutcomeState,
  EntityReference,
  Reversibility,
  ScopeReference,
} from "@/types/decision-control-plane/core";
import type { DecisionApproval } from "@/types/decision-control-plane/decision";

export type GovernedRequestState =
  | "draft"
  | "submitted"
  | "evidence_review"
  | "approval_required"
  | "approved"
  | "scheduled"
  | "executing"
  | "verification_required"
  | "verified"
  | "completed"
  | "rejected"
  | "cancelled"
  | "failed"
  | "rolled_back"
  | "expired"
  | "blocked";

export type GovernedRequestAuditEvent = {
  id: string;
  at: string;
  actor: ActorReference;
  event: string;
  detail: string;
  auditReference: string;
};

export type CreateGovernedRequestInput = {
  idempotencyKey: string;
  decisionId: string;
  decisionVersion: number;
  actionId: string;
  actionType: string;
  targetEntities: EntityReference[];
  scope: string;
  exclusions: string[];
  businessReason: string;
  owner: ActorReference;
  approvalChain: DecisionApproval[];
  executionProvider: string;
  scheduledWindow?: string;
  changeWindow?: string;
  dryRun: boolean;
  expectedImpact: string;
  reversibility: Reversibility;
  rollbackStrategy: string;
  verificationRule: string;
  evidenceIds: string[];
  relatedIncidentId?: string;
  ticketReference?: string;
  notes?: string;
};

export type UpdateGovernedRequestInput = Partial<
  Pick<
    CreateGovernedRequestInput,
    | "scope"
    | "exclusions"
    | "businessReason"
    | "owner"
    | "scheduledWindow"
    | "dryRun"
    | "ticketReference"
    | "notes"
  >
>;

export type GovernedRequestTransition = {
  to: GovernedRequestState;
  reason?: string;
  actor: ActorReference;
};

export type GovernedRequest = CreateGovernedRequestInput & {
  id: string;
  version: number;
  requestedBy: ActorReference;
  state: GovernedRequestState;
  approvalReferences: string[];
  executionJobReferences: string[];
  verificationState: DecisionOutcomeState;
  auditReference: string;
  auditEvents: GovernedRequestAuditEvent[];
  createdAt: string;
  updatedAt: string;
};

export type GovernedRequestQuery = {
  tenantId: string;
  environmentId: string;
  decisionId?: string;
  state?: GovernedRequestState[];
  page?: number;
  pageSize?: number;
};

export type PaginatedResult<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
};

export interface GovernedRequestRepository {
  create(input: CreateGovernedRequestInput, actor: ActorReference, scope: ScopeReference): Promise<GovernedRequest>;
  getById(requestId: string, scope: ScopeReference): Promise<GovernedRequest | null>;
  list(query: GovernedRequestQuery): Promise<PaginatedResult<GovernedRequest>>;
  update(requestId: string, input: UpdateGovernedRequestInput, version: number, scope: ScopeReference): Promise<GovernedRequest>;
  transition(requestId: string, transition: GovernedRequestTransition, version: number, scope: ScopeReference): Promise<GovernedRequest>;
}

export type IdempotencyRecord = {
  key: string;
  tenantId: string;
  userId: string;
  operationType: string;
  payloadHash: string;
  resultEntityId: string;
  createdAt: string;
  expiresAt: string;
};

