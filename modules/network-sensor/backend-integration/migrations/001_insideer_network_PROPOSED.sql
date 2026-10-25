-- PROPOSED forward-only migration, extending the review draft in
-- starter-code/backend-reference/001_insideer_network_PROPOSED_DO_NOT_RUN.sql.
--
-- STILL PROPOSED: the owning backend team must allocate the real migration
-- number (next free slot after 045), reconcile names with the production
-- repository, obtain Contract Authority / IAM / persistence-owner approval,
-- and run repository migration tests before this touches any real database.
-- This file is NEVER executed by the sensor or the test pipeline against a
-- production instance; integration tests run it against a disposable
-- PostgreSQL 15+ instance only.
--
-- Requirements implemented (handoff §16, §19):
-- - tables: sensor, sensor_credential, observation (flows/dns/tls/assets/
--   detections/health/correlation via record_type + jsonb payload),
--   asset_identifier (separate claims), asset_observation,
--   endpoint_correlation, ingestion_batch.
-- - every customer-data table carries tenant/org/environment, composite
--   scope indexes, ENABLE + FORCE RLS, and insideer_scope_matches policies
--   (same predicate as migration 013; no IAM/weakening change).
-- - observed_at (source event time) and ingested_at (sensor ingest time)
--   are separate, never merged.
-- - no payload retention: payloads hold metadata only; a CHECK forbids
--   oversized rows, and the sensor never emits packet payloads at all.
-- - retention classes with aggregate/expiry behavior declaratively
--   (retention_class per row; actual deletion jobs are backend-owned,
--   proposed default: raw observations 90d, detections 400d, assets
--   latest-state).
-- - idempotent re-ingest: observation uniqueness per exact scope + sensor +
--   source identity; ingestion batches record per-item disposition.

CREATE SCHEMA IF NOT EXISTS insideer_network;

-- ---------------------------------------------------------------------------
-- Sensors (registration binds ONE exact scope; handoff §19)
-- ---------------------------------------------------------------------------
CREATE TABLE insideer_network.sensor (
    sensor_id text PRIMARY KEY,
    tenant_id text NOT NULL,
    organization_id text NOT NULL,
    environment_id text NOT NULL,
    site_id text,
    zone text,
    provider_id text NOT NULL,
    provider_state text NOT NULL CHECK (provider_state IN
        ('starting','active','degraded','error','disabled','offline')),
    runtime_state text NOT NULL DEFAULT 'starting' CHECK (runtime_state IN
        ('starting','active','degraded','error','disabled','not_configured',
         'authentication_failed','permission_missing','rate_limited','offline')),
    capabilities jsonb NOT NULL DEFAULT '[]'::jsonb,
    quality jsonb NOT NULL,
    zeek_version text,
    sensor_version text,
    registered_at timestamptz NOT NULL DEFAULT now(),
    last_observed_at timestamptz NOT NULL DEFAULT now(),
    last_heartbeat_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((site_id IS NULL) OR length(site_id) <= 160)
);

CREATE INDEX sensor_scope_idx
    ON insideer_network.sensor
    (tenant_id, organization_id, environment_id, provider_state);

-- ---------------------------------------------------------------------------
-- Sensor credentials: service principals, expiring + revocable (handoff §22)
-- Hashes only; plaintext secrets never stored or logged.
-- ---------------------------------------------------------------------------
CREATE TABLE insideer_network.sensor_credential (
    credential_id text PRIMARY KEY,
    sensor_id text NOT NULL REFERENCES insideer_network.sensor(sensor_id) ON DELETE CASCADE,
    tenant_id text NOT NULL,
    organization_id text NOT NULL,
    environment_id text NOT NULL,
    secret_sha256 text NOT NULL,
    state text NOT NULL CHECK (state IN ('active','expired','revoked')),
    issued_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    last_used_at timestamptz,
    CHECK (expires_at > issued_at)
);

CREATE INDEX sensor_credential_scope_idx
    ON insideer_network.sensor_credential
    (tenant_id, organization_id, environment_id, sensor_id, state);

-- ---------------------------------------------------------------------------
-- Canonical observations (flows, dns, tls, assets, detections, health,
-- correlation). Identity: deterministic SHA-256 observation_id unique inside
-- the exact scope. Duplicate replays hit the unique constraint and are
-- classified as 'duplicate' dispositions, never double counted.
-- ---------------------------------------------------------------------------
CREATE TABLE insideer_network.observation (
    observation_id text NOT NULL,
    tenant_id text NOT NULL,
    organization_id text NOT NULL,
    environment_id text NOT NULL,
    site_id text,
    sensor_id text NOT NULL REFERENCES insideer_network.sensor(sensor_id),
    record_type text NOT NULL CHECK (record_type IN
        ('flow','dns','tls','asset','detection','sensor_health','correlation')),
    schema_version text NOT NULL,
    source_type text NOT NULL CHECK (source_type IN
        ('zeek','ipfix','pcap_replay','synthetic')),
    source_record_id text NOT NULL,
    flow_id text,
    observed_at timestamptz NOT NULL,
    ingested_at timestamptz NOT NULL,
    truth_state text NOT NULL CHECK (truth_state IN
        ('provider_observed','simulated','delayed','partial')),
    provenance text NOT NULL CHECK (provenance IN
        ('network_observed','endpoint_observed','correlated',
         'provider_verified','inferred','unknown')),
    quality jsonb NOT NULL,
    payload jsonb NOT NULL,
    retention_class text NOT NULL DEFAULT 'observation_90d' CHECK (retention_class IN
        ('observation_90d','detection_400d','asset_state','metadata')),
    batch_id text,
    ingested_by_credential text,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (observation_id, tenant_id, organization_id, environment_id),
    UNIQUE (tenant_id, organization_id, environment_id, sensor_id,
            source_type, source_record_id),
    CHECK (octet_length(payload::text) <= 65536)
);

CREATE INDEX observation_scope_time_idx
    ON insideer_network.observation
    (tenant_id, organization_id, environment_id, record_type, observed_at DESC);

CREATE INDEX observation_sensor_time_idx
    ON insideer_network.observation
    (tenant_id, organization_id, environment_id, sensor_id, ingested_at DESC);

CREATE INDEX observation_flow_idx
    ON insideer_network.observation (tenant_id, organization_id, environment_id, flow_id)
    WHERE flow_id IS NOT NULL;

-- DNS query-name lookup (domains view). Only the name, never a payload.
CREATE INDEX observation_dns_name_idx
    ON insideer_network.observation
    ((payload->>'queryName'), observed_at DESC)
    WHERE record_type = 'dns';

-- Detection lookups by rule + severity.
CREATE INDEX observation_detection_idx
    ON insideer_network.observation
    (tenant_id, organization_id, environment_id,
     (payload->>'ruleId'), (payload->>'severity'), observed_at DESC)
    WHERE record_type = 'detection';

-- ---------------------------------------------------------------------------
-- Asset identity claims: IP / MAC / hostname / endpoint deviceId / user are
-- SEPARATE claims (handoff §13). No cross-claim merge here; conservative
-- merging happens in the asset view/service with rank
-- verified > stable_observed > provisional > ambiguous.
-- ---------------------------------------------------------------------------
CREATE TABLE insideer_network.asset_identifier (
    asset_id text NOT NULL,
    tenant_id text NOT NULL,
    organization_id text NOT NULL,
    environment_id text NOT NULL,
    claim_kind text NOT NULL CHECK (claim_kind IN
        ('ip','mac','hostname','endpoint_device','user')),
    claim_value text NOT NULL,
    identity_state text NOT NULL CHECK (identity_state IN
        ('verified','stable_observed','provisional','ambiguous')),
    first_seen_at timestamptz NOT NULL,
    last_seen_at timestamptz NOT NULL,
    lease_expires_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (asset_id, claim_kind, claim_value,
                 tenant_id, organization_id, environment_id)
);

CREATE INDEX asset_identifier_scope_idx
    ON insideer_network.asset_identifier
    (tenant_id, organization_id, environment_id, claim_kind, claim_value);

-- Point-in-time asset observations (first/last seen preserved; history never
-- rewritten silently — each observation row appends).
CREATE TABLE insideer_network.asset_observation (
    asset_observation_id text NOT NULL,
    tenant_id text NOT NULL,
    organization_id text NOT NULL,
    environment_id text NOT NULL,
    asset_id text NOT NULL,
    sensor_id text NOT NULL,
    identity_state text NOT NULL CHECK (identity_state IN
        ('verified','stable_observed','provisional','ambiguous')),
    classification text NOT NULL CHECK (classification IN
        ('workstation','server','gateway','printer','unknown')),
    classification_confidence integer NOT NULL
        CHECK (classification_confidence BETWEEN 0 AND 100),
    ip_addresses jsonb NOT NULL DEFAULT '[]'::jsonb,
    mac_addresses jsonb NOT NULL DEFAULT '[]'::jsonb,
    hostnames jsonb NOT NULL DEFAULT '[]'::jsonb,
    observed_services jsonb NOT NULL DEFAULT '[]'::jsonb,
    protocols jsonb NOT NULL DEFAULT '[]'::jsonb,
    first_seen_at timestamptz NOT NULL,
    last_seen_at timestamptz NOT NULL,
    observed_at timestamptz NOT NULL,
    ingested_at timestamptz NOT NULL,
    PRIMARY KEY (asset_observation_id, tenant_id, organization_id, environment_id)
);

CREATE INDEX asset_observation_scope_idx
    ON insideer_network.asset_observation
    (tenant_id, organization_id, environment_id, asset_id, last_seen_at DESC);

-- ---------------------------------------------------------------------------
-- Optional endpoint correlation links. A network record is valid without
-- any row here. method/window/confidence/state always explicit; correlation
-- is never causal certainty.
-- ---------------------------------------------------------------------------
CREATE TABLE insideer_network.endpoint_correlation (
    correlation_id text NOT NULL,
    tenant_id text NOT NULL,
    organization_id text NOT NULL,
    environment_id text NOT NULL,
    network_observation_id text NOT NULL,
    endpoint_id text,
    device_id text,
    user_id text,
    process_instance_key text,
    correlation_state text NOT NULL CHECK (correlation_state IN
        ('correlated','provider_verified','inferred','unknown')),
    method text NOT NULL CHECK (method IN
        ('exact_five_tuple_and_time','ip_and_time','asset_link','manual','none')),
    confidence integer NOT NULL CHECK (confidence BETWEEN 0 AND 100),
    evidence_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    window_start timestamptz NOT NULL,
    window_end timestamptz NOT NULL,
    CHECK (window_end >= window_start),
    PRIMARY KEY (correlation_id, tenant_id, organization_id, environment_id)
);

CREATE INDEX endpoint_correlation_scope_idx
    ON insideer_network.endpoint_correlation
    (tenant_id, organization_id, environment_id, network_observation_id);

-- ---------------------------------------------------------------------------
-- Ingestion batches with per-item disposition accounting.
-- ---------------------------------------------------------------------------
CREATE TABLE insideer_network.ingestion_batch (
    batch_id text NOT NULL,
    tenant_id text NOT NULL,
    organization_id text NOT NULL,
    environment_id text NOT NULL,
    sensor_id text NOT NULL REFERENCES insideer_network.sensor(sensor_id),
    generated_at timestamptz NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    accepted integer NOT NULL DEFAULT 0 CHECK (accepted >= 0),
    duplicates integer NOT NULL DEFAULT 0 CHECK (duplicates >= 0),
    retryable_failures integer NOT NULL DEFAULT 0 CHECK (retryable_failures >= 0),
    permanent_rejections integer NOT NULL DEFAULT 0 CHECK (permanent_rejections >= 0),
    PRIMARY KEY (batch_id, tenant_id, organization_id, environment_id)
);

CREATE INDEX ingestion_batch_scope_idx
    ON insideer_network.ingestion_batch
    (tenant_id, organization_id, environment_id, sensor_id, received_at DESC);

-- ---------------------------------------------------------------------------
-- Row Level Security: ENABLE + FORCE on every customer-data table, policies
-- reuse the existing insideer_scope_matches predicate from migration 013
-- unchanged (fail-closed tenant/org/environment).
-- ---------------------------------------------------------------------------
ALTER TABLE insideer_network.sensor ENABLE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.sensor FORCE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.sensor_credential ENABLE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.sensor_credential FORCE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.observation ENABLE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.observation FORCE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.asset_identifier ENABLE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.asset_identifier FORCE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.asset_observation ENABLE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.asset_observation FORCE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.endpoint_correlation ENABLE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.endpoint_correlation FORCE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.ingestion_batch ENABLE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.ingestion_batch FORCE ROW LEVEL SECURITY;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'sensor','sensor_credential','observation','asset_identifier',
    'asset_observation','endpoint_correlation','ingestion_batch'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS insideer_network_scope_policy ON insideer_network.%I', t);
    EXECUTE format($f$
      CREATE POLICY insideer_network_scope_policy ON insideer_network.%I
      USING (public.insideer_scope_matches(tenant_id, organization_id, environment_id))
      WITH CHECK (public.insideer_scope_matches(tenant_id, organization_id, environment_id))
    $f$, t);
  END LOOP;
END $$;

COMMENT ON SCHEMA insideer_network IS
  'PROPOSED independent network sensor domain (v0.1). Not production authority until Contract Authority approval.';
COMMENT ON TABLE insideer_network.observation IS
  'Canonical network observations; metadata only — no packet payloads, decrypted TLS, or credentials. observed_at is source time, ingested_at is sensor ingest time.';
COMMENT ON TABLE insideer_network.asset_identifier IS
  'Separate identity claims per asset. IP-only identity is provisional and time-bounded; IP coincidence never promotes to verified device identity.';
COMMENT ON TABLE insideer_network.endpoint_correlation IS
  'Optional endpoint enrichment links. Method, window, confidence, and state are always explicit; absence of a row is normal.';
