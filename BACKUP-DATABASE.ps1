[CmdletBinding()]
param(
  [string]$ProjectRoot = (Get-Location).Path,
  [string]$BackupDirectory = '',
  [ValidateRange(1,3650)][int]$RetentionDays = 30
)
$ErrorActionPreference = 'Stop'; Set-StrictMode -Version Latest
$Root=[IO.Path]::GetFullPath($ProjectRoot); if(-not $BackupDirectory){$BackupDirectory=Join-Path $Root 'backups'}; $BackupDirectory=[IO.Path]::GetFullPath($BackupDirectory)
if(Test-Path $BackupDirectory -PathType Leaf){throw 'BackupDirectory must be a directory path.'}
$AppEnv=Join-Path $Root 'deployment\runtime.env'; if(-not (Test-Path $AppEnv)){throw 'deployment/runtime.env is required for encrypted backup key material.'}
New-Item -ItemType Directory -Path $BackupDirectory -Force|Out-Null
function Get-EnvValue([string]$Name){$line=Get-Content $AppEnv|Where-Object{$_ -like "$Name=*"}|Select-Object -First 1;if(-not $line){return''};return $line.Substring($Name.Length+1)}
function Invoke-BackupCrypto([string]$Mode,[string]$SourcePath,[string]$DestinationPath){
  $mountRoot="type=bind,source=$Root,target=/workspace";$mountBackup="type=bind,source=$BackupDirectory,target=/backup";$inName=Split-Path $SourcePath -Leaf;$outName=Split-Path $DestinationPath -Leaf
  $result=& docker run --rm --mount $mountRoot --mount $mountBackup --env-file $AppEnv -w /workspace node:22.16.0-alpine@sha256:41e4389f3d988d2ed55392df4db1420ad048ae53324a8e2b7c6d19508288107e node tools/backup-crypto.mjs $Mode --input "/backup/$inName" --output "/backup/$outName"
  if($LASTEXITCODE-ne 0){throw "Backup $Mode failed."}; return(($result-join"`n")|ConvertFrom-Json)
}
Push-Location $Root
try{
  if(-not (Get-Command docker -ErrorAction SilentlyContinue)){throw'Docker CLI was not found.'};& docker info *> $null;if($LASTEXITCODE-ne 0){throw'Docker engine is not ready.'}
  $container=(& docker compose ps -q postgres|Select-Object -First 1).Trim();if(-not $container){throw'PostgreSQL container is not running.'}
  if((Get-EnvValue 'BACKUP_ENCRYPTION_REQUIRED')-ne 'true'){throw'0.63 Enterprise backup requires BACKUP_ENCRYPTION_REQUIRED=true.'}
  if([string]::IsNullOrWhiteSpace((Get-EnvValue 'BACKUP_KMS_KEY_ID'))){throw'BACKUP_KMS_KEY_ID is required.'}
  $stamp=Get-Date -Format 'yyyyMMdd-HHmmss';$base="insideer-eye-$stamp";$remote="/tmp/$base.dump";$plain=Join-Path $BackupDirectory "$base.dump";$encrypted=Join-Path $BackupDirectory "$base.dump.enc"
  Write-Host '[0.63 BACKUP] Creating PostgreSQL custom-format archive...' -ForegroundColor Cyan
  & docker compose exec -T postgres pg_dump -U insideer -d insideer_eye -Fc --no-owner --no-privileges --exclude-table-data=remote_support_live_frames -f $remote;if($LASTEXITCODE-ne 0){throw'pg_dump failed.'}
  & docker compose exec -T postgres pg_restore --list $remote *> $null;if($LASTEXITCODE-ne 0){throw'pg_dump produced an unreadable custom-format archive.'}
  & docker cp "${container}:$remote" $plain;if($LASTEXITCODE-ne 0){throw'docker cp failed.'};& docker compose exec -T postgres rm -f $remote|Out-Null
  try{$crypto=Invoke-BackupCrypto 'encrypt' $plain $encrypted}finally{Remove-Item -LiteralPath $plain -Force -ErrorAction SilentlyContinue}
  $cipherHash=(Get-FileHash $encrypted -Algorithm SHA256).Hash.ToLowerInvariant();$size=(Get-Item $encrypted).Length;$created=(Get-Date).ToUniversalTime().ToString('o');$keyId=[string]$crypto.keyId;$plainHash=[string]$crypto.plaintextSha256
  $immutableUri=[string](Get-EnvValue 'BACKUP_IMMUTABLE_TARGET_URI');$retentionUntil=(Get-Date).ToUniversalTime().AddDays($RetentionDays).ToString('o')
  $manifest=[ordered]@{format='insideer-eye-backup-v1';database='insideer_eye';createdAt=$created;encrypted=$true;algorithm='AES-256-GCM';keyId=$keyId;plaintextSha256=$plainHash;ciphertextSha256=$cipherHash;sizeBytes=$size;file=(Split-Path $encrypted -Leaf);retentionDays=$RetentionDays;retentionUntil=$retentionUntil;immutableTargetUri=$(if($immutableUri){$immutableUri}else{$null})}
  $manifest|ConvertTo-Json -Depth 5|Set-Content "$encrypted.manifest.json" -Encoding UTF8;"$cipherHash  $(Split-Path $encrypted -Leaf)"|Set-Content "$encrypted.sha256" -Encoding ASCII
  $id='bkp_'+[guid]::NewGuid().ToString('N');$file=(Split-Path $encrypted -Leaf).Replace("'","''");$imm=$immutableUri.Replace("'","''");$key=$keyId.Replace("'","''")
  $sql="insert into platform_backup_receipts(id,backup_file,sha256,database_name,size_bytes,verified_at,encrypted,encryption_algorithm,encryption_key_id,ciphertext_sha256,immutable_target_uri,retention_until,record) values('$id','$file','$plainHash','insideer_eye',$size,now(),true,'AES-256-GCM','$key','$cipherHash',"+$(if($imm){"'$imm'"}else{'null'})+",'$retentionUntil',jsonb_build_object('format','insideer-eye-backup-v1'));"
  & docker compose exec -T postgres psql -U insideer -d insideer_eye -v ON_ERROR_STOP=1 -c $sql|Out-Null;if($LASTEXITCODE-ne 0){throw'Unable to record encrypted backup receipt.'}
  Get-ChildItem $BackupDirectory -Filter'insideer-eye-*.dump.enc' -File|Where-Object LastWriteTime -lt(Get-Date).AddDays(-$RetentionDays)|ForEach-Object{Remove-Item $_.FullName -Force;Remove-Item "$($_.FullName).sha256","$($_.FullName).manifest.json" -Force -ErrorAction SilentlyContinue}
  Write-Host "[0.63 BACKUP] PASS (AES-256-GCM): $encrypted" -ForegroundColor Green;Write-Host "Ciphertext SHA-256: $cipherHash";Write-Host "Key ID: $keyId"
}finally{Pop-Location}
