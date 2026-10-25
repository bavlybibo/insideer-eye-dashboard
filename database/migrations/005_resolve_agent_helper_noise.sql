
-- Close historical incidents created from the Agent's own hidden helper processes.
-- Telemetry remains immutable and available for audit; only the incident disposition changes.
with helper_incidents as (
  select distinct i.tenant_id, i.id
  from insider_incidents i
  cross join lateral jsonb_array_elements_text(coalesce(i.record -> 'eventIds', '[]'::jsonb)) event_id
  join telemetry_events t on t.tenant_id = i.tenant_id and t.id = event_id.value
  where i.status <> 'resolved'
    and lower(coalesce(t.record #>> '{process,name}', '')) in ('powershell.exe','pwsh.exe','netstat.exe','cmd.exe')
    and lower(coalesce(t.record #>> '{process,parentName}', '')) like '%insideer-eye-agent%'
)
update insider_incidents i
set status = 'resolved',
    updated_at = now(),
    record = jsonb_set(
      jsonb_set(i.record, '{status}', '"resolved"'::jsonb, true),
      '{updatedAt}', to_jsonb(now()::text), true
    )
from helper_incidents h
where i.tenant_id = h.tenant_id and i.id = h.id;
