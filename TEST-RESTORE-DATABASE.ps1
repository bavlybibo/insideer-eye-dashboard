[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$BackupPath,
    [string]$ProjectRoot = (Get-Location).Path,
    [switch]$KeepTestDatabase,
    [switch]$AllowLegacyPlaintext
)
$ErrorActionPreference = 'Stop';Set-StrictMode -Version Latest
$Root=[IO.Path]::GetFullPath($ProjectRoot);$BackupPath=[IO.Path]::GetFullPath($BackupPath);if(-not (Test-Path $BackupPath -PathType Leaf)){throw"Backup not found: $BackupPath"}
$AppEnv=Join-Path $Root 'deployment\runtime.env';$BackupDir=Split-Path $BackupPath -Parent
function Invoke-Decrypt([string]$Input,[string]$Output){$mountRoot="type=bind,source=$Root,target=/workspace";$mountBackup="type=bind,source=$BackupDir,target=/backup";$result=& docker run --rm --mount $mountRoot --mount $mountBackup --env-file $AppEnv -w /workspace node:22.16.0-alpine@sha256:41e4389f3d988d2ed55392df4db1420ad048ae53324a8e2b7c6d19508288107e node tools/backup-crypto.mjs decrypt --input "/backup/$(Split-Path $Input -Leaf)" --output "/backup/$(Split-Path $Output -Leaf)";if($LASTEXITCODE-ne 0){throw'Encrypted backup decryption/authentication failed.'};return(($result-join"`n")|ConvertFrom-Json)}
Push-Location $Root
$PlainPath=$null
try{
    if(-not (Get-Command docker -ErrorAction SilentlyContinue)){throw'Docker CLI was not found.'};& docker info *> $null;if($LASTEXITCODE-ne 0){throw'Docker engine is not ready.'}
    $container=(& docker compose ps -q postgres|Select-Object -First 1).Trim();if(-not $container){throw'PostgreSQL container is not running.'}
    $artifactSha=(Get-FileHash $BackupPath -Algorithm SHA256).Hash.ToLowerInvariant();$expectedPath="$BackupPath.sha256";if(Test-Path  $expectedPath){$expected=((Get-Content $expectedPath -Raw).Trim().Split()[0]).ToLowerInvariant();if($expected -ne $artifactSha){throw'Backup artifact SHA-256 verification failed.'}}
    if($BackupPath.EndsWith('.enc',[StringComparison]::OrdinalIgnoreCase)){$PlainPath=Join-Path $BackupDir ("restore-plain-"+[guid]::NewGuid().ToString('N')+'.dump');$crypto=Invoke-Decrypt $BackupPath $PlainPath;Write-Host "[0.63 RESTORE TEST] Authenticated encrypted archive using key ID $($crypto.keyId)." -ForegroundColor Cyan}
    elseif($AllowLegacyPlaintext){$PlainPath=$BackupPath;Write-Warning'Using explicitly allowed legacy plaintext backup.'}else{throw'Enterprise restore requires an encrypted .enc backup. Use -AllowLegacyPlaintext only for controlled migration of historical archives.'}
    $stamp=Get-Date -Format'yyyyMMddHHmmss';$db="insideer_eye_restore_test_$stamp";$remote="/tmp/restore-$stamp.dump"
    & docker cp $PlainPath "${container}:$remote"|Out-Null;if($LASTEXITCODE-ne 0){throw'Unable to copy backup into PostgreSQL container.'}
    try{
      & docker compose exec -T postgres createdb -U insideer -T template0 $db;if($LASTEXITCODE-ne 0){throw'Unable to create restore-test database.'}
      & docker compose exec -T postgres pg_restore -U insideer -d $db --no-owner --no-privileges --exit-on-error $remote;if($LASTEXITCODE-ne 0){throw'pg_restore failed.'}
      $core=(& docker compose exec -T postgres psql -U insideer -d $db -Atc "select count(*) from information_schema.tables where table_schema='public' and table_name in ('schema_migrations','telemetry_events','managed_agents');"|Select-Object -First 1).Trim();if([int]$core -lt 3){throw'Restore verification did not find required baseline tables.'}
      $migration=(& docker compose exec -T postgres psql -U insideer -d $db -Atc "select coalesce(max(filename),'none') from schema_migrations;"|Select-Object -First 1).Trim();if($BackupPath.EndsWith('.enc',[StringComparison]::OrdinalIgnoreCase)){$closure=(& docker compose exec -T postgres psql -U insideer -d $db -Atc "select count(*) from schema_migrations where filename='020_enterprise_security_closure.sql';"|Select-Object -First 1).Trim();if([int]$closure -ne 1){throw'Encrypted Enterprise restore archive does not contain Migration 020 security-closure controls.'}};$id='rst_'+[guid]::NewGuid().ToString('N')
      & docker compose exec -T postgres psql -U insideer -d insideer_eye -v ON_ERROR_STOP=1 -c "insert into platform_restore_receipts(id,backup_sha256,target_database,mode,outcome,record) values('$id','$artifactSha','$db','test','passed',jsonb_build_object('highestMigration','$migration','encrypted',$($BackupPath.EndsWith('.enc').ToString().ToLowerInvariant())));"|Out-Null;if($LASTEXITCODE-ne 0){throw'Unable to record restore-test receipt.'}
      Write-Host "[0.63 RESTORE TEST] PASS: $db" -ForegroundColor Green;Write-Host "Highest restored migration: $migration"
    }finally{& docker compose exec -T postgres rm -f $remote|Out-Null;if(-not $KeepTestDatabase){& docker compose exec -T postgres dropdb -U insideer --if-exists $db|Out-Null}}
}finally{if($PlainPath -and $PlainPath -ne $BackupPath){Remove-Item $PlainPath -Force -ErrorAction SilentlyContinue};Pop-Location}
