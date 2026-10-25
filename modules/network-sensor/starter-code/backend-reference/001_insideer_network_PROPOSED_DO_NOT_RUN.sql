-- PROPOSED REFERENCE ONLY. DO NOT RUN AGAINST ANY INSIDEER EYE DATABASE.
-- The owning backend team must allocate the migration number, reconcile names,
-- obtain Contract Authority approval, and execute the repository migration tests.

CREATE SCHEMA IF NOT EXISTS insideer_network;

CREATE TABLE insideer_network.sensor (
    sensor_id text PRIMARY KEY,
    tenant_id text NOT NULL,
    organization_id text NOT NULL,
    environment_id text NOT NULL,
    site_id text,
    provider_id text NOT NULL,
    provider_state text NOT NULL,
    capabilities jsonb NOT NULL DEFAULT '[]'::jsonb,
    quality jsonb NOT NULL,
    last_observed_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE insideer_network.observation (
    observation_id text PRIMARY KEY,
    tenant_id text NOT NULL,
    organization_id text NOT NULL,
    environment_id text NOT NULL,
    sensor_id text NOT NULL REFERENCES insideer_network.sensor(sensor_id),
    record_type text NOT NULL,
    source_type text NOT NULL,
    source_record_id text NOT NULL,
    observed_at timestamptz NOT NULL,
    ingested_at timestamptz NOT NULL,
    truth_state text NOT NULL,
    provenance text NOT NULL,
    quality jsonb NOT NULL,
    payload jsonb NOT NULL,
    UNIQUE (tenant_id, organization_id, environment_id, sensor_id, source_type, source_record_id)
);

CREATE INDEX observation_scope_time_idx
    ON insideer_network.observation
    (tenant_id, organization_id, environment_id, observed_at DESC);

CREATE TABLE insideer_network.endpoint_correlation (
    correlation_id text PRIMARY KEY,
    tenant_id text NOT NULL,
    organization_id text NOT NULL,
    environment_id text NOT NULL,
    network_observation_id text NOT NULL REFERENCES insideer_network.observation(observation_id),
    endpoint_id text,
    device_id text,
    user_id text,
    process_instance_key text,
    correlation_state text NOT NULL,
    method text NOT NULL,
    confidence integer NOT NULL CHECK (confidence BETWEEN 0 AND 100),
    evidence_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    window_start timestamptz NOT NULL,
    window_end timestamptz NOT NULL,
    CHECK (window_end >= window_start)
);

ALTER TABLE insideer_network.sensor ENABLE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.sensor FORCE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.observation ENABLE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.observation FORCE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.endpoint_correlation ENABLE ROW LEVEL SECURITY;
ALTER TABLE insideer_network.endpoint_correlation FORCE ROW LEVEL SECURITY;

-- Adapt to the exact signature of public.insideer_scope_matches in the target
-- repository. The call below mirrors the inspected tenant/org/environment model.
CREATE POLICY network_sensor_scope ON insideer_network.sensor
    USING (public.insideer_scope_matches(tenant_id, organization_id, environment_id))
    WITH CHECK (public.insideer_scope_matches(tenant_id, organization_id, environment_id));

CREATE POLICY network_observation_scope ON insideer_network.observation
    USING (public.insideer_scope_matches(tenant_id, organization_id, environment_id))
    WITH CHECK (public.insideer_scope_matches(tenant_id, organization_id, environment_id));

CREATE POLICY network_correlation_scope ON insideer_network.endpoint_correlation
    USING (public.insideer_scope_matches(tenant_id, organization_id, environment_id))
    WITH CHECK (public.insideer_scope_matches(tenant_id, organization_id, environment_id));
