[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$BackupPath,
    [string]$ProjectRoot = (Get-Location).Path,
    [switch]$KeepTestDatabase,
    [switch]$SkipSourceParity,
    [switch]$AllowLegacyPlaintext
)
$ErrorActionPreference = 'Stop';Set-StrictMode -Version Latest
$Root=[IO.Path]::GetFullPath($ProjectRoot);$BackupPath=[IO.Path]::GetFullPath($BackupPath);if(-not (Test-Path $BackupPath -PathType Leaf)){throw"Backup not found: $BackupPath"}
$SchemaHead=Get-Content (Join-Path $Root 'database\schema-head.json') -Raw|ConvertFrom-Json
$ExpectedMigration=[string]$SchemaHead.latestMigration;$ExpectedMigrationCount=[int]$SchemaHead.migrationCount
$AppEnv=Join-Path $Root 'deployment\runtime.env';$BackupDir=Split-Path $BackupPath -Parent
function Invoke-Decrypt([string]$SourcePath,[string]$DestinationPath){$mountRoot="type=bind,source=$Root,target=/workspace";$mountBackup="type=bind,source=$BackupDir,target=/backup";$result=& docker run --rm --mount $mountRoot --mount $mountBackup --env-file $AppEnv -w /workspace node:22.16.0-alpine@sha256:41e4389f3d988d2ed55392df4db1420ad048ae53324a8e2b7c6d19508288107e node tools/backup-crypto.mjs decrypt --input "/backup/$(Split-Path $SourcePath -Leaf)" --output "/backup/$(Split-Path $DestinationPath -Leaf)";if($LASTEXITCODE-ne 0){throw'Encrypted backup decryption/authentication failed.'};return(($result-join"`n")|ConvertFrom-Json)}
Push-Location $Root
$PlainPath=$null
try{
    if(-not (Get-Command docker -ErrorAction SilentlyContinue)){throw'Docker CLI was not found.'};& docker info *> $null;if($LASTEXITCODE-ne 0){throw'Docker engine is not ready.'}
    $container=(& docker compose ps -q postgres|Select-Object -First 1).Trim();if(-not $container){throw'PostgreSQL container is not running.'}
    $artifactSha=(Get-FileHash $BackupPath -Algorithm SHA256).Hash.ToLowerInvariant();$expectedPath="$BackupPath.sha256";$manifestPath="$BackupPath.manifest.json"
    if($BackupPath.EndsWith('.enc',[StringComparison]::OrdinalIgnoreCase)){
      if(-not(Test-Path $expectedPath -PathType Leaf)-or-not(Test-Path $manifestPath -PathType Leaf)){throw'Encrypted restore requires its SHA-256 and manifest sidecars.'}
      $expected=((Get-Content $expectedPath -Raw).Trim().Split()[0]).ToLowerInvariant();if($expected -ne $artifactSha){throw'Backup artifact SHA-256 verification failed.'}
      $manifest=Get-Content $manifestPath -Raw|ConvertFrom-Json
      if($manifest.format-ne'insideer-eye-backup-v1'-or$manifest.encrypted-ne$true-or$manifest.algorithm-ne'AES-256-GCM'){throw'Backup manifest does not declare the supported encrypted format.'}
      if(([string]$manifest.ciphertextSha256).ToLowerInvariant()-ne$artifactSha-or$manifest.file-ne(Split-Path $BackupPath -Leaf)){throw'Backup manifest does not match the selected artifact.'}
      $PlainPath=Join-Path $BackupDir ("restore-plain-"+[guid]::NewGuid().ToString('N')+'.dump');$crypto=Invoke-Decrypt $BackupPath $PlainPath
      if([string]$crypto.keyId-ne[string]$manifest.keyId-or[string]$crypto.plaintextSha256-ne[string]$manifest.plaintextSha256){throw'Decrypted archive identity does not match the authenticated manifest.'}
      Write-Host "[0.63 RESTORE TEST] Authenticated encrypted archive using key ID $($crypto.keyId)." -ForegroundColor Cyan
    }
    elseif($AllowLegacyPlaintext){$PlainPath=$BackupPath;Write-Warning'Using explicitly allowed legacy plaintext backup.'}else{throw'Enterprise restore requires an encrypted .enc backup. Use -AllowLegacyPlaintext only for controlled migration of historical archives.'}
    $stamp=Get-Date -Format 'yyyyMMddHHmmss';$db="insideer_eye_restore_test_$stamp";$remote="/tmp/restore-$stamp.dump"
    & docker cp $PlainPath "${container}:$remote"|Out-Null;if($LASTEXITCODE-ne 0){throw'Unable to copy backup into PostgreSQL container.'}
    try{
      & docker compose exec -T postgres createdb -U insideer -T template0 $db;if($LASTEXITCODE-ne 0){throw'Unable to create restore-test database.'}
      & docker compose exec -T postgres pg_restore -U insideer -d $db --no-owner --no-privileges --exit-on-error $remote;if($LASTEXITCODE-ne 0){throw'pg_restore failed.'}
      $core=(& docker compose exec -T postgres psql -U insideer -d $db -Atc "select count(*) from information_schema.tables where table_schema='public' and table_name in ('schema_migrations','telemetry_events','managed_agents','agent_commands','insider_incidents','security_audit_events','platform_table_classification');"|Select-Object -First 1).Trim();if([int]$core -ne 7){throw'Restore verification did not find every required baseline table.'}
      $migrationCount=(& docker compose exec -T postgres psql -U insideer -d $db -Atc "select count(*) from schema_migrations;"|Select-Object -First 1).Trim();if([int]$migrationCount-ne$ExpectedMigrationCount){throw"Restored migration count $migrationCount does not match schema head $ExpectedMigrationCount."}
      $migration=(& docker compose exec -T postgres psql -U insideer -d $db -Atc "select filename from schema_migrations where filename='$ExpectedMigration';"|Select-Object -First 1).Trim();if($migration-ne$ExpectedMigration){throw"Restored database does not contain schema head $ExpectedMigration."}
      $countSql="select concat_ws('|',(select count(*) from telemetry_events),(select count(*) from managed_agents),(select count(*) from agent_commands),(select count(*) from insider_incidents),(select count(*) from security_audit_events));"
      $sourceCounts=(& docker compose exec -T postgres psql -U insideer -d insideer_eye -Atc $countSql|Select-Object -First 1).Trim();$restoredCounts=(& docker compose exec -T postgres psql -U insideer -d $db -Atc $countSql|Select-Object -First 1).Trim();if(-not $SkipSourceParity -and $sourceCounts-ne$restoredCounts){throw "Critical table row parity failed (source=$sourceCounts restored=$restoredCounts)."}
      $rls=(& docker compose exec -T postgres psql -U insideer -d $db -Atc "select concat_ws('|',count(*),count(*) filter(where c.relrowsecurity and c.relforcerowsecurity),count(*) filter(where exists(select 1 from pg_policies p where p.schemaname=n.nspname and p.tablename=c.relname))) from platform_table_classification pc join pg_class c on c.relname=pc.table_name join pg_namespace n on n.oid=c.relnamespace and n.nspname=current_schema() where pc.scope_class in ('tenant','organization','environment');"|Select-Object -First 1).Trim().Split('|');if([int]$rls[0]-lt 1-or$rls[0]-ne$rls[1]-or$rls[0]-ne$rls[2]){throw"Restored tenant RLS coverage is incomplete ($($rls-join'/'))."}
      $orphans=(& docker compose exec -T postgres psql -U insideer -d $db -Atc "select (select count(*) from agent_commands c left join managed_agents a on a.tenant_id=c.tenant_id and a.id=c.agent_id where a.id is null)+(select count(*) from incident_evidence e left join insider_incidents i on i.tenant_id=e.tenant_id and i.id=e.incident_id where i.id is null);"|Select-Object -First 1).Trim();if([int]$orphans-ne 0){throw"Restored relationship integrity check found $orphans orphaned row(s)."}
      $id='rst_'+[guid]::NewGuid().ToString('N')
      & docker compose exec -T postgres psql -U insideer -d insideer_eye -v ON_ERROR_STOP=1 -c "insert into platform_restore_receipts(id,backup_sha256,target_database,mode,outcome,record) values('$id','$artifactSha','$db','test','passed',jsonb_build_object('highestMigration','$migration','encrypted',$($BackupPath.EndsWith('.enc').ToString().ToLowerInvariant())));"|Out-Null;if($LASTEXITCODE-ne 0){throw'Unable to record restore-test receipt.'}
      Write-Host "[0.63 RESTORE TEST] PASS: $db" -ForegroundColor Green;Write-Host "Schema head restored: $migration ($migrationCount migrations)";Write-Host "Critical row counts: $restoredCounts";Write-Host "Scoped RLS coverage: $($rls-join'/')"
    }finally{& docker compose exec -T postgres rm -f $remote|Out-Null;if(-not $KeepTestDatabase){& docker compose exec -T postgres dropdb -U insideer --if-exists $db|Out-Null}}
}finally{if($PlainPath -and $PlainPath -ne $BackupPath){Remove-Item $PlainPath -Force -ErrorAction SilentlyContinue};Pop-Location}
