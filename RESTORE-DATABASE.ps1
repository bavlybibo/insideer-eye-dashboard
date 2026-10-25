[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$BackupPath,
    [Parameter(Mandatory=$true)][string]$AuthorizationId,
    [string]$ProjectRoot=(Get-Location).Path,
    [string]$BaseUrl='http://127.0.0.1:3000',
    [switch]$ConfirmDataReplacement,
    [switch]$AllowLegacyPlaintext
)
$ErrorActionPreference = 'Stop';Set-StrictMode -Version Latest
if(-not $ConfirmDataReplacement){throw'Restore changes the active database. Re-run with -ConfirmDataReplacement after an approved dual-control restore authorization and restore test.'}
$Root=[IO.Path]::GetFullPath($ProjectRoot);$BackupPath=[IO.Path]::GetFullPath($BackupPath);if(-not (Test-Path $BackupPath -PathType Leaf)){throw"Backup not found: $BackupPath"};$BackupDir=Split-Path $BackupPath -Parent;$AppEnv=Join-Path $Root 'deployment\runtime.env'
function Invoke-Decrypt([string]$SourcePath,[string]$DestinationPath){$mountRoot="type=bind,source=$Root,target=/workspace";$mountBackup="type=bind,source=$BackupDir,target=/backup";& docker run --rm --mount $mountRoot --mount $mountBackup --env-file $AppEnv -w /workspace node:22.16.0-alpine@sha256:41e4389f3d988d2ed55392df4db1420ad048ae53324a8e2b7c6d19508288107e node tools/backup-crypto.mjs decrypt --input "/backup/$(Split-Path $SourcePath -Leaf)" --output "/backup/$(Split-Path $DestinationPath -Leaf)" *> $null;if($LASTEXITCODE-ne 0){throw'Encrypted backup decryption/authentication failed.'}}
function SqlEscape([string]$Value){return $Value.Replace("'","''")}
$PlainPath=$null
Push-Location $Root
try{
  $artifactSha=(Get-FileHash $BackupPath -Algorithm SHA256).Hash.ToLowerInvariant();$authId=SqlEscape $AuthorizationId
  $authLine=(& docker compose exec -T postgres psql -U insideer -d insideer_eye -At -F '|' -c "select tenant_id,organization_id,environment_id,backup_sha256,target_database,state,requested_by,coalesce(approved_by,''),expires_at::text,encode(convert_to(request_reason,'UTF8'),'base64'),encode(convert_to(coalesce(approval_reason,''),'UTF8'),'base64') from platform_restore_authorizations where id='$authId' limit 1;"|Select-Object -First 1)
  if(-not $authLine){throw'Restore authorization not found.'};$parts=$authLine.Split('|');if($parts.Count -lt 11){throw'Restore authorization record is malformed.'}
  $tenant=$parts[0];$org=$parts[1];$env=$parts[2];$boundSha=$parts[3].ToLowerInvariant();$target=$parts[4];$state=$parts[5];$requester=$parts[6];$approver=$parts[7];$expires=$parts[8];$requestReason=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($parts[9]));$approvalReason=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($parts[10]))
  if($state -ne 'approved'){throw"Restore authorization must be approved; current state is $state."};if($requester -eq $approver){throw'Restore authorization violates dual control: requester and approver are identical.'};if($boundSha -ne $artifactSha){throw'Restore authorization is bound to a different backup SHA-256.'};if($target -ne 'insideer_eye'){throw'Restore authorization target database mismatch.'};if([DateTimeOffset]::Parse($expires) -le [DateTimeOffset]::UtcNow){throw'Restore authorization has expired.'}
  Write-Host "[0.63 RESTORE] Dual-control authorization verified: requester=$requester approver=$approver" -ForegroundColor Cyan
  & (Join-Path $Root 'TEST-RESTORE-DATABASE.ps1') -BackupPath $BackupPath -ProjectRoot $Root -SkipSourceParity -AllowLegacyPlaintext:$AllowLegacyPlaintext
  & (Join-Path $Root 'BACKUP-DATABASE.ps1') -ProjectRoot $Root
  $container=(& docker compose ps -q postgres|Select-Object -First 1).Trim();if(-not $container){throw'PostgreSQL container is not running.'}
  if($BackupPath.EndsWith('.enc',[StringComparison]::OrdinalIgnoreCase)){$PlainPath=Join-Path $BackupDir ("promote-plain-"+[guid]::NewGuid().ToString('N')+'.dump');Invoke-Decrypt $BackupPath $PlainPath}elseif($AllowLegacyPlaintext){$PlainPath=$BackupPath}else{throw'Enterprise restore requires encrypted backup.'}
  $stamp=Get-Date -Format 'yyyyMMddHHmmss';$stage="insideer_eye_restore_stage_$stamp";$old="insideer_eye_pre_restore_$stamp";$remote="/tmp/promote-$stamp.dump";$promoted=$false
  & docker cp $PlainPath "${container}:$remote"|Out-Null;if($LASTEXITCODE -ne 0){throw'Unable to stage backup archive.'};& docker compose exec -T postgres createdb -U insideer -T template0 $stage;if($LASTEXITCODE -ne 0){throw'Unable to create restore stage database.'};& docker compose exec -T postgres pg_restore -U insideer -d $stage --no-owner --no-privileges --exit-on-error $remote;if($LASTEXITCODE -ne 0){throw'Stage restore failed.'}
  & docker compose stop console scheduler|Out-Null
  try{
    $promoteSql="select pg_terminate_backend(pid) from pg_stat_activity where datname in ('insideer_eye','$stage') and pid<>pg_backend_pid(); alter database insideer_eye rename to $old; alter database $stage rename to insideer_eye;";& docker compose exec -T postgres psql -U insideer -d postgres -v ON_ERROR_STOP=1 -c $promoteSql;if($LASTEXITCODE -ne 0){throw'Database promotion failed.'};$promoted=$true
    # Carry the post-backup authorization evidence forward into the restored database, then consume it once.
    $now=(Get-Date).ToUniversalTime().ToString('o');$req=SqlEscape $requestReason;$apr=SqlEscape $approvalReason;$tenantE=SqlEscape $tenant;$orgE=SqlEscape $org;$envE=SqlEscape $env;$requesterE=SqlEscape $requester;$approverE=SqlEscape $approver
    $carry="insert into platform_restore_authorizations(id,tenant_id,organization_id,environment_id,backup_sha256,target_database,state,requested_by,request_reason,requested_at,approved_by,approval_reason,approved_at,expires_at,used_at,record) values('$authId','$tenantE','$orgE','$envE','$artifactSha','insideer_eye','used','$requesterE','$req',now(),'$approverE','$apr',now(),'$expires','$now',jsonb_build_object('carriedAcrossRestore',true)) on conflict(id) do update set state='used',used_at='$now';";& docker compose exec -T postgres psql -U insideer -d insideer_eye -v ON_ERROR_STOP=1 -c $carry|Out-Null;if($LASTEXITCODE -ne 0){throw'Unable to carry/consume restore authorization in promoted database.'}
    & docker compose start console scheduler|Out-Null;$healthy=$false;for($i=0;$i -lt 90;$i++){try{$health=Invoke-RestMethod "$BaseUrl/api/health/ready" -TimeoutSec 4;if($health.status -eq 'ready'){$healthy=$true;break}}catch{};Start-Sleep 2};if(-not $healthy){throw'Console did not recover after restore promotion.'}
    $id='rst_'+[guid]::NewGuid().ToString('N');& docker compose exec -T postgres psql -U insideer -d insideer_eye -v ON_ERROR_STOP=1 -c "insert into platform_restore_receipts(id,backup_sha256,target_database,mode,outcome,authorization_id,record) values('$id','$artifactSha','insideer_eye','promote','passed','$authId',jsonb_build_object('rollbackDatabase','$old','dualControl',true));"|Out-Null;if($LASTEXITCODE -ne 0){throw'Unable to record restore promotion receipt.'}
    Write-Host "[0.63 RESTORE] PASS. Authorization consumed. Rollback database retained as: $old" -ForegroundColor Green
  }catch{if($promoted){Write-Warning'Restore promotion failed after database swap. Attempting automatic rollback.';& docker compose stop console scheduler|Out-Null;$rollbackSql="select pg_terminate_backend(pid) from pg_stat_activity where datname in ('insideer_eye','$old') and pid<>pg_backend_pid(); alter database insideer_eye rename to ${stage}_failed; alter database $old rename to insideer_eye;";& docker compose exec -T postgres psql -U insideer -d postgres -v ON_ERROR_STOP=1 -c $rollbackSql|Out-Null;if($LASTEXITCODE -ne 0){Write-Error'Automatic database rollback failed. Manual DBA intervention is required.'}};& docker compose start console scheduler|Out-Null;throw}finally{& docker compose exec -T postgres rm -f $remote|Out-Null}
}finally{if($PlainPath -and $PlainPath -ne $BackupPath){Remove-Item $PlainPath -Force -ErrorAction SilentlyContinue};Pop-Location}
