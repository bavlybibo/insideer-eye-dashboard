[CmdletBinding()]
param(
    [string]$AdminEmail = 'admin@insideer.local',
    [string]$AdminName = 'INSIDEER Administrator',
    [switch]$Resume,
    [switch]$NoOpen
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootEnvironment = Join-Path $Root '.env'
$RuntimeEnvironment = Join-Path $Root 'deployment\runtime.env'
$MigrationEnvironment = Join-Path $Root 'deployment\migration.env'
$LegacyAppEnvironment = Join-Path $Root 'deployment\app.env'
$SetupMarker = Join-Path $Root 'deployment\.setup-complete'
$Diagnostics = Join-Path $Root '_diagnostics'
$Package = Get-Content (Join-Path $Root 'package.json') -Raw | ConvertFrom-Json
$ReleaseVersion = [string]$Package.version
$NodeBuilderImage = 'node:22.16.0-alpine@sha256:41e4389f3d988d2ed55392df4db1420ad048ae53324a8e2b7c6d19508288107e'
$ComposeFile = Join-Path $Root 'docker-compose.yml'
$ComposeNameMatch = [regex]::Match((Get-Content $ComposeFile -Raw), '(?m)^name:\s*([^\s#]+)')
if (-not $ComposeNameMatch.Success) { throw 'docker-compose.yml must declare an explicit project name.' }
$ComposeProjectName = $ComposeNameMatch.Groups[1].Value
$LiveDataVolumeName = "${ComposeProjectName}_insideer_eye_live_data"
New-Item -ItemType Directory -Path $Diagnostics -Force | Out-Null
New-Item -ItemType Directory -Path (Split-Path -Parent $RuntimeEnvironment) -Force | Out-Null

function Write-Utf8NoBom([string]$Path, [string]$Value) {
    $encoding = New-Object System.Text.UTF8Encoding -ArgumentList $false
    [IO.File]::WriteAllText($Path, $Value, $encoding)
}


function Get-EnvironmentValue([string]$Path, [string]$Name) {
    if (-not (Test-Path $Path)) { return '' }
    $line = Get-Content $Path | Where-Object { $_ -like "$Name=*" } | Select-Object -First 1
    if (-not $line) { return '' }
    return [string]$line.Substring($Name.Length + 1)
}

function Set-EnvironmentValue([string]$Path, [string]$Name, [string]$Value) {
    $lines = if (Test-Path $Path) { @(Get-Content $Path) } else { @() }
    $updated = $false
    $output = @(foreach ($line in $lines) {
        if (-not $updated -and $line -like "$Name=*") {
            $updated = $true
            "$Name=$Value"
        } else { $line }
    })
    if (-not $updated) { $output += "$Name=$Value" }
    Write-Utf8NoBom $Path (($output -join "`n") + "`n")
}

function Assert-EnvironmentPair {
    $rootPassword = Get-EnvironmentValue $RootEnvironment 'POSTGRES_PASSWORD'
    $databaseUrl = Get-EnvironmentValue $MigrationEnvironment 'DATABASE_URL'
    if ([string]::IsNullOrWhiteSpace($rootPassword)) { throw '.env does not define POSTGRES_PASSWORD.' }
    if ($databaseUrl -notmatch '^postgres://insideer:([^@]+)@postgres:5432/insideer_eye$') {
        throw 'deployment/migration.env contains an invalid local DATABASE_URL.'
    }
    if ($rootPassword -cne $Matches[1]) {
        throw 'POSTGRES_PASSWORD and DATABASE_URL do not match. Restore the matching environment files before continuing.'
    }
}

function Wait-PostgresReady {
    for ($i = 0; $i -lt 60; $i++) {
        $health = Get-ServiceHealth 'postgres'
        if ($health -eq 'healthy') { return }
        if ($health -in @('exited', 'dead')) { throw "PostgreSQL stopped during startup: $health" }
        Start-Sleep -Seconds 2
    }
    throw 'PostgreSQL did not become healthy in time.'
}

function Ensure-LocalRuntimeRole {
    $runtimePassword = Get-EnvironmentValue $MigrationEnvironment 'DATABASE_RUNTIME_PASSWORD'
    if ([string]::IsNullOrWhiteSpace($runtimePassword)) { throw 'DATABASE_RUNTIME_PASSWORD is missing.' }
    if ($runtimePassword -notmatch '^[0-9a-f]{48,128}$') { throw 'DATABASE_RUNTIME_PASSWORD has an unexpected format.' }
    $schedulerPassword = Get-EnvironmentValue $MigrationEnvironment 'DATABASE_SCHEDULER_PASSWORD'
    if ([string]::IsNullOrWhiteSpace($schedulerPassword)) { throw 'DATABASE_SCHEDULER_PASSWORD is missing.' }
    if ($schedulerPassword -notmatch '^[0-9a-f]{48,128}$') { throw 'DATABASE_SCHEDULER_PASSWORD has an unexpected format.' }

    $roleSql = @"
DO `$`$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='insideer_runtime') THEN
    CREATE ROLE insideer_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT NOREPLICATION NOBYPASSRLS PASSWORD '$runtimePassword';
  ELSE
    ALTER ROLE insideer_runtime WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT NOREPLICATION NOBYPASSRLS PASSWORD '$runtimePassword';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='insideer_scheduler') THEN
    CREATE ROLE insideer_scheduler LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION BYPASSRLS PASSWORD '$schedulerPassword';
  ELSE
    ALTER ROLE insideer_scheduler WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION BYPASSRLS PASSWORD '$schedulerPassword';
  END IF;
END
`$`$;
"@
    $roleSql | & docker compose exec -T postgres psql -U insideer -d postgres -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw 'Unable to create/update the least-privilege runtime database role.' }

    Get-Content (Join-Path $Root 'database\runtime-role-grants.sql') -Raw |
        & docker compose exec -T postgres psql -U insideer -d insideer_eye -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw 'Unable to apply runtime database grants.' }
    Get-Content (Join-Path $Root 'database\scheduler-role-grants.sql') -Raw |
        & docker compose exec -T postgres psql -U insideer -d insideer_eye -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw 'Unable to apply scheduler routing-role grants.' }

    $flags = (& docker compose exec -T postgres psql -U insideer -d postgres -Atc "select rolsuper::int||':'||rolbypassrls::int from pg_roles where rolname='insideer_runtime';" | Select-Object -First 1).Trim()
    if ($flags -ne '0:0') { throw "insideer_runtime is not least-privilege (flags=$flags)." }
    $schedulerFlags = (& docker compose exec -T postgres psql -U insideer -d postgres -Atc "select rolsuper::int||':'||rolbypassrls::int from pg_roles where rolname='insideer_scheduler';" | Select-Object -First 1).Trim()
    if ($schedulerFlags -ne '0:1') { throw "insideer_scheduler must be NOSUPERUSER / BYPASSRLS routing-only (flags=$schedulerFlags)." }
    $schedulerUnexpected = (& docker compose exec -T postgres psql -U insideer -d insideer_eye -Atc "select count(*) from information_schema.role_table_grants where grantee='insideer_scheduler' and table_name not in ('detection_rule_schedule_index','remediation_provider_queue_index','integration_schedule_index','hunting_schedule_index','telemetry_processing_recovery_index','remediation_provider_identities','remediation_provider_identity_events');" | Select-Object -First 1).Trim()
    if ($schedulerUnexpected -ne '0') { throw "insideer_scheduler has unexpected table privileges ($schedulerUnexpected)." }
    $schedulerOverprivileged = (& docker compose exec -T postgres psql -U insideer -d insideer_eye -Atc "select count(*) from information_schema.role_table_grants where grantee='insideer_scheduler' and table_name in ('detection_rule_schedule_index','remediation_provider_queue_index','integration_schedule_index','hunting_schedule_index','telemetry_processing_recovery_index') and privilege_type not in ('SELECT','UPDATE');" | Select-Object -First 1).Trim()
    if ($schedulerOverprivileged -ne '0') { throw "insideer_scheduler has routing privileges beyond SELECT/UPDATE ($schedulerOverprivileged)." }
    Write-Host 'Database roles are ready: runtime=NOBYPASSRLS; scheduler=BYPASSRLS routing-only.' -ForegroundColor Green
}

function Assert-ProductionEnvironment {
    Write-Host 'Validating migration and runtime environment boundaries before build...' -ForegroundColor Cyan
    $mount = "type=bind,source=$Root,target=/workspace"
    & docker run --rm --mount $mount --env-file $MigrationEnvironment -w /workspace $NodeBuilderImage `
        node scripts/check-production-config.mjs --migration
    if ($LASTEXITCODE -ne 0) { throw 'Migration environment validation failed.' }
    & docker run --rm --mount $mount --env-file $RuntimeEnvironment -w /workspace $NodeBuilderImage `
        node scripts/check-production-config.mjs --production
    if ($LASTEXITCODE -ne 0) { throw 'Runtime environment validation failed.' }
}


function Test-DockerEngine {
    try {
        $serverVersion = & docker version --format '{{.Server.Version}}' 2>$null
        return ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace($serverVersion))
    } catch { return $false }
}

function Ensure-DockerEngine {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw 'Docker Desktop is required, but the Docker CLI was not found.'
    }
    if (Test-DockerEngine) { return }

    $dockerCandidates = @()
    $programFiles = [Environment]::GetFolderPath('ProgramFiles')
    $programFilesX86 = [Environment]::GetFolderPath('ProgramFilesX86')
    if ($programFiles) { $dockerCandidates += (Join-Path $programFiles 'Docker\Docker\Docker Desktop.exe') }
    if ($programFilesX86) { $dockerCandidates += (Join-Path $programFilesX86 'Docker\Docker\Docker Desktop.exe') }
    $dockerDesktop = $dockerCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1

    if ($dockerDesktop) {
        Write-Host 'Starting Docker Desktop...' -ForegroundColor Cyan
        Start-Process $dockerDesktop | Out-Null
    } else {
        throw 'Docker Engine is not running and Docker Desktop could not be located.'
    }

    Write-Host 'Waiting for the Docker Linux engine...' -ForegroundColor Cyan
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Seconds 2
        if (Test-DockerEngine) { return }
    }
    throw 'Docker Desktop opened, but its Linux engine did not become ready within three minutes.'
}

function New-RandomHex([int]$Bytes) {
    $buffer = New-Object byte[] $Bytes
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($buffer) } finally { $rng.Dispose() }
    return (($buffer | ForEach-Object { $_.ToString('x2') }) -join '')
}

function Get-ServiceHealth([string]$Service) {
    try {
        $containerId = [string]((& docker compose ps -q $Service 2>$null) | Select-Object -First 1)
        $containerId = $containerId.Trim()
        if (-not $containerId) { return '' }
        return (& docker inspect --format='{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' $containerId 2>$null).Trim()
    } catch { return '' }
}

function Ensure-PackageLock {
    $lockFile = Join-Path $Root 'package-lock.json'
    if (Test-Path $lockFile) { return }
    throw 'Committed package-lock.json is required before setup. On a registry-connected machine run npm run lockfile:bootstrap, review/commit it, then rerun SETUP-LIVE.ps1.'
}


function Test-LiveDataVolume {
    try {
        & docker volume inspect $LiveDataVolumeName *> $null
        return ($LASTEXITCODE -eq 0)
    } catch { return $false }
}

function Get-DockerConfigLabel([string]$ObjectId, [string]$Label, [switch]$Image) {
    if ([string]::IsNullOrWhiteSpace($ObjectId)) { return '' }
    try {
        $json = if ($Image) {
            (& docker image inspect $ObjectId 2>$null) -join "`n"
        } else {
            (& docker inspect $ObjectId 2>$null) -join "`n"
        }
        if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($json)) { return '' }
        $items = @($json | ConvertFrom-Json)
        if ($items.Count -lt 1 -or $null -eq $items[0].Config -or $null -eq $items[0].Config.Labels) { return '' }
        $property = $items[0].Config.Labels.PSObject.Properties[$Label]
        if ($null -eq $property) { return '' }
        return [string]$property.Value
    } catch { return '' }
}

function Assert-VerifiedRuntimeImage {
    $containerId = [string]((& docker compose ps -q console 2>$null) | Select-Object -First 1)
    $containerId = $containerId.Trim()
    if (-not $containerId) { throw 'The dashboard container was not created.' }
    $imageVersion = (Get-DockerConfigLabel -ObjectId $containerId -Label 'org.opencontainers.image.version').Trim()
    if ($imageVersion -ne $ReleaseVersion) {
        throw "Dashboard image version mismatch. Expected $ReleaseVersion, received '$imageVersion'."
    }
}

function Assert-DashboardApiHealth {
    for ($i = 0; $i -lt 30; $i++) {
        try {
            $response = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/api/health/ready' -TimeoutSec 5
            if ($response.status -eq 'ready') { return }
        } catch { }
        Start-Sleep -Seconds 2
    }
    throw 'The container is healthy, but the Windows host could not validate http://127.0.0.1:3000/api/health/ready.'
}

function Assert-ShortProjectPath {
    if ($Root.Length -gt 180) {
        throw "The project path is too long for reliable Windows extraction/build tooling ($($Root.Length) characters). Move the folder to C:\IE and run again."
    }
    if ($Root.Length -gt 120) {
        Write-Warning "The project path is long ($($Root.Length) characters). C:\IE is recommended."
    }
}

function Assert-PortAvailable {
    $listener = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $listener) { return }

    # A clean first run does not have .env + split deployment environments yet. docker compose
    # interpolates POSTGRES_PASSWORD before `ps`, so do not invoke compose until
    # the local deployment environment has been bootstrapped.
    if (-not (Test-Path $RootEnvironment) -or -not (Test-Path $RuntimeEnvironment) -or -not (Test-Path $MigrationEnvironment)) {
        throw "Port 3000 is already in use by process ID $($listener.OwningProcess). Stop that application before continuing with first-run setup."
    }

    $ownContainer = [string]((& docker compose ps -q console 2>$null) | Select-Object -First 1)
    $ownContainer = $ownContainer.Trim()
    if ($ownContainer) {
        $published = (& docker port $ownContainer 3000/tcp 2>$null) -join "`n"
        if ($published -match ':3000$') { return }
    }
    throw "Port 3000 is already in use by process ID $($listener.OwningProcess). Stop that application before continuing."
}

function Invoke-VerifiedImageBuild {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $buildLog = Join-Path $Diagnostics "build-$stamp.log"
    Write-Host 'Running the TypeScript and Next.js production build gates...' -ForegroundColor Cyan
    Write-Host "Build log: $buildLog" -ForegroundColor DarkGray

    # Windows PowerShell 5.1 converts redirected native stderr into noisy NativeCommandError records.
    # Merge Docker output inside cmd.exe so the console stays readable while preserving Docker's exit code.
    $buildCommand = 'docker compose --progress plain build console migrate 2>&1'
    & $env:ComSpec /d /s /c $buildCommand | Tee-Object -FilePath $buildLog
    $exitCode = $LASTEXITCODE
    if ($exitCode -ne 0) {
        throw "Verified Docker build failed with exit code $exitCode. All compiler output is saved in $buildLog"
    }
}

function Wait-LiveHealth {
    Write-Host 'Waiting for PostgreSQL migrations and dashboard health...' -ForegroundColor Cyan
    $health = ''
    for ($i = 0; $i -lt 180; $i++) {
        $health = Get-ServiceHealth 'console'
        if ($health -eq 'healthy') { return }
        if ($health -in @('exited', 'dead')) {
            & docker compose logs --no-color --tail 220 postgres migrate console
            throw "Dashboard container stopped during startup: $health"
        }
        Start-Sleep -Seconds 2
    }
    & docker compose ps
    & docker compose logs --no-color --tail 220 postgres migrate console
    throw 'The dashboard did not become healthy within six minutes.'
}

Assert-ShortProjectPath
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker Desktop is required.' }
Ensure-DockerEngine
Set-Location $Root
Ensure-PackageLock
Assert-PortAvailable

# Upgrade legacy R11 app.env into R12 split boundaries without rotating credentials.
if ((Test-Path $LegacyAppEnvironment) -and (-not (Test-Path $RuntimeEnvironment)) -and (-not (Test-Path $MigrationEnvironment))) {
    $legacyLines = @(Get-Content $LegacyAppEnvironment)
    $ownerUrl = Get-EnvironmentValue $LegacyAppEnvironment 'DATABASE_URL'
    $runtimePassword = Get-EnvironmentValue $LegacyAppEnvironment 'DATABASE_RUNTIME_PASSWORD'
    $schedulerPassword = Get-EnvironmentValue $LegacyAppEnvironment 'DATABASE_SCHEDULER_PASSWORD'
    $sslMode = Get-EnvironmentValue $LegacyAppEnvironment 'DATABASE_SSL'
    $runtimeLines = @($legacyLines | Where-Object { $_ -notlike 'DATABASE_URL=*' -and $_ -notlike 'DATABASE_RUNTIME_PASSWORD=*' -and $_ -notlike 'DATABASE_SCHEDULER_PASSWORD=*' })
    Write-Utf8NoBom $RuntimeEnvironment (($runtimeLines -join "`n") + "`n")
    Write-Utf8NoBom $MigrationEnvironment ((@(
        'NODE_ENV=production',
        "DATABASE_URL=$ownerUrl",
        "DATABASE_SSL=$(if ([string]::IsNullOrWhiteSpace($sslMode)) { 'disable' } else { $sslMode })",
        "DATABASE_RUNTIME_PASSWORD=$runtimePassword",
        "DATABASE_SCHEDULER_PASSWORD=$schedulerPassword"
    ) -join "`n") + "`n")
    Move-Item $LegacyAppEnvironment "$LegacyAppEnvironment.r11-migrated" -Force
    Write-Host 'Migrated legacy deployment/app.env to R12 migration.env + runtime.env boundaries.' -ForegroundColor Yellow
}

$hasRootEnvironment = Test-Path $RootEnvironment
$hasRuntimeEnvironment = Test-Path $RuntimeEnvironment
$hasMigrationEnvironment = Test-Path $MigrationEnvironment
$splitCount = @(@($hasRootEnvironment,$hasRuntimeEnvironment,$hasMigrationEnvironment) | Where-Object { $_ }).Count
if ($splitCount -gt 0 -and $splitCount -lt 3) {
    throw 'The deployment configuration is incomplete. Keep .env, deployment/runtime.env, and deployment/migration.env together, or remove all three to create a new local deployment.'
}

if (-not $hasRootEnvironment -and -not $hasRuntimeEnvironment -and -not $hasMigrationEnvironment) {
    if (Test-LiveDataVolume) {
        throw "The PostgreSQL volume '$LiveDataVolumeName' exists, but its matching credential files are missing. Restore the three R12 environment files, or run .\RESET-LIVE.ps1 -Force to intentionally delete the orphaned local database."
    }
    try { $null = [System.Net.Mail.MailAddress]$AdminEmail } catch { throw 'AdminEmail must be a valid email address.' }

    $DbPassword = New-RandomHex 24
    $RuntimeDbPassword = New-RandomHex 24
    $SchedulerDbPassword = New-RandomHex 24
    $AuthSecret = New-RandomHex 48
    $PlatformSchedulerToken = New-RandomHex 32
    $GaHarnessToken = New-RandomHex 32
    $Password = Read-Host 'Create the dashboard administrator password (12+ characters)' -AsSecureString
    $Pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Password)
    try {
        $PlainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($Pointer)
        if ($PlainPassword.Length -lt 12) { throw 'Administrator password must be at least 12 characters.' }
        $mount = "type=bind,source=$Root,target=/workspace"
        $hashOutput = @($PlainPassword | & docker run --rm -i --mount $mount -w /workspace $NodeBuilderImage node scripts/hash-password.mjs --stdin)
        $PasswordHash = [string]($hashOutput | Select-Object -Last 1)
        $PasswordHash = $PasswordHash.Trim()
        if ($LASTEXITCODE -ne 0 -or -not $PasswordHash.StartsWith('scrypt:')) { throw 'Failed to generate the administrator password hash.' }
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($Pointer)
        $PlainPassword = $null
    }

    $AccountObject = @{
        user = @{
            id = 'usr_local_super_admin'; name = $AdminName; email = $AdminEmail.ToLowerInvariant()
            role = 'super_admin'; roleLabel = 'Super Administrator'; initials = 'IA'
            department = 'Security Operations'; tenantId = 'tenant_insideer_demo'
            organizationId = 'org_finco_demo'; environmentId = 'env_production'
            timeZone = 'Africa/Cairo'; locale = 'en'
        }
        passwordHash = $PasswordHash
        disabled = $false
    }
    $LocalAccount = ConvertTo-Json -InputObject @($AccountObject) -Depth 12 -Compress

    $RootContents = "POSTGRES_PASSWORD=$DbPassword`n"
    $MigrationContents = @(
        'NODE_ENV=production'
        'INSIDEER_ENVIRONMENT=qualification'
        "DATABASE_URL=postgres://insideer:$DbPassword@postgres:5432/insideer_eye"
        'DATABASE_SSL=disable'
        "DATABASE_RUNTIME_PASSWORD=$RuntimeDbPassword"
        "DATABASE_SCHEDULER_PASSWORD=$SchedulerDbPassword"
    ) -join "`n"
    $RuntimeContents = @(
        'NODE_ENV=production'
        'INSIDEER_ENVIRONMENT=qualification'
        'NEXT_PUBLIC_APP_NAME=Insideer Eye'
        'NEXT_PUBLIC_APP_ENV=qualification'
        "NEXT_PUBLIC_APP_VERSION=$ReleaseVersion"
        'APP_ORIGIN=http://127.0.0.1:3000'
        'INTERNAL_API_ORIGIN=http://127.0.0.1:3000'
        'NEXT_PUBLIC_API_BASE_URL='
        'INSIDEER_ALLOWED_ORIGINS='
        'INSIDEER_PROVIDER_ALLOWED_HOSTS='
        'TRUST_PROXY=false'
        'TRUST_PROXY_SHARED_SECRET='
        "AUTH_SECRET=$AuthSecret"
        'SESSION_COOKIE_SECURE=false'
        'LOCAL_AUTH_BREAK_GLASS_ENABLED=true'
        "LOCAL_AUTH_ACCOUNTS_JSON=$LocalAccount"
        'OIDC_PROVIDER_LABEL=Enterprise SSO'
        'OIDC_PROVIDER_ALLOWED_HOSTS='
        'OIDC_SIGNING_ALGORITHMS=RS256,PS256,ES256'
        'OIDC_ISSUER_URL='
        'OIDC_CLIENT_ID='
        'OIDC_CLIENT_SECRET='
        'OIDC_CLIENT_AUTH_METHOD=client_secret_basic'
        'OIDC_SCOPES=openid profile email groups'
        'OIDC_GROUPS_CLAIM=groups'
        'OIDC_DEFAULT_ROLE=employee'
        'OIDC_ROLE_SYNC_MODE=login'
        'OIDC_ROLE_MAP_JSON={}'
        'OIDC_ALLOWED_EMAIL_DOMAINS='
        'OIDC_REQUIRE_EMAIL_VERIFIED=true'
        'SCIM_TOKENS_JSON=[]'
        'PERSISTENCE_MODE=postgres'
        "DATABASE_RUNTIME_URL=postgres://insideer_runtime:$RuntimeDbPassword@postgres:5432/insideer_eye"
        "DATABASE_SCHEDULER_URL=postgres://insideer_scheduler:$SchedulerDbPassword@postgres:5432/insideer_eye"
        'DATABASE_RLS_MODE=enforced-all'
        'DATABASE_SSL=disable'
        'DATABASE_POOL_MAX=10'
        'DATABASE_POOL_BUDGET=40'
        'DATABASE_STATEMENT_TIMEOUT_MS=15000'
        'DATABASE_LOCK_TIMEOUT_MS=5000'
        'DATABASE_IDLE_TRANSACTION_TIMEOUT_MS=15000'
        'DATABASE_CONNECT_TIMEOUT_SECONDS=10'
        'DATABASE_IDLE_CONNECTION_TIMEOUT_SECONDS=20'
        'DATABASE_CONNECTION_LIFETIME_SECONDS=1800'
        'DEPLOYMENT_TOPOLOGY=single-node'
        'PLATFORM_INSTANCE_COUNT=1'
        'PLATFORM_INSTANCE_ID=dashboard-a'
        'PLATFORM_INSTANCE_HEARTBEAT_TTL_SECONDS=90'
        'PLATFORM_SCHEDULER_HEARTBEAT_URL=http://console:3000/api/internal/platform/runtime-heartbeat'
        'TELEMETRY_RECOVERY_BACKLOG_DEGRADED=1000'
        'PLATFORM_HA_REFERENCE='
        'DATABASE_READ_URL='
        'DATABASE_HA_EXPECT_REPLICA=false'
        'BACKUP_RETENTION_DAYS=30'
        'BACKUP_ENCRYPTION_REQUIRED=true'
        'BACKUP_KEY_PROVIDER=environment-dev'
        'BACKUP_KMS_KEY_ID=local-dev-backup-key-v1'
        'BACKUP_DATA_KEY_BASE64='
        'BACKUP_IMMUTABLE_TARGET_URI='
        'DATA_AT_REST_PROVIDER=docker-host-storage'
        'DATA_AT_REST_REFERENCE=Bundled local deployment; configure encrypted host/volume storage for production.'
        'BREAK_GLASS_REQUIRE_REASON=true'
        'BREAK_GLASS_MAX_SESSION_MINUTES=30'
        'SECRET_ROTATION_POLICY_DAYS=90'
        'RETENTION_DESTRUCTIVE_EXECUTION_ENABLED=false'
        'AUDIT_IMMUTABLE_TARGET_URI='
        'AUDIT_IMMUTABLE_EXPORT_TOKEN='
        'INSIDEER_IDENTITY_PROVIDER=disabled'
        'INSIDEER_IDENTITY_API_URL='
        'INSIDEER_IDENTITY_API_TOKEN='
        'INSIDEER_DEVICE_PROVIDER=disabled'
        'INSIDEER_DEVICE_API_URL='
        'INSIDEER_DEVICE_API_TOKEN='
        'INSIDEER_AGENT_PROVIDER=postgres'
        'AGENT_CONTROL_PLANE_MODE=postgres'
        'ALLOW_DEVELOPMENT_COLLECTOR=false'
        'COLLECTOR_REGISTRATIONS_JSON='
        'AGENT_HEARTBEAT_HEALTHY_SECONDS=45'
        'AGENT_HEARTBEAT_OFFLINE_SECONDS=120'
        'AGENT_HEARTBEAT_INTERVAL_SECONDS=15'
        'AGENT_CREDENTIAL_TTL_DAYS=30'
        'AGENT_ENROLLMENT_DEFAULT_TTL_MINUTES=30'
        'AGENT_EVENT_BATCH_MAXIMUM=100'
        'AGENT_EVENT_BATCH_MAXIMUM_BYTES=1000000'
        'AGENT_COMMAND_POLL_INTERVAL_SECONDS=10'
        'AGENT_COMMAND_DELIVERY_LEASE_SECONDS=60'
        'AGENT_POLICY_VERSION=1'
        'AGENT_LATEST_VERSION=0.20.0-beta.5'
        'EXPOSURE_PROVIDER_MODE=disabled'
        'NVD_API_BASE_URL=https://services.nvd.nist.gov/rest/json/cves/2.0'
        'CISA_KEV_JSON_URL=https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json'
        'NVD_API_KEY='
        'EXPOSURE_CPE_MAP_JSON='
        'EXPOSURE_MAX_CPE_PER_SNAPSHOT=12'
        'INSIDEER_EYE_PUBLIC_BASE_URL=http://127.0.0.1:3000'
        "PLATFORM_SCHEDULER_TOKEN=$PlatformSchedulerToken"
        "GA_HARNESS_TOKEN=$GaHarnessToken"
        'OTEL_SERVICE_NAME=insideer-eye-console'
        'OTEL_EXPORTER_OTLP_ENDPOINT='
        'OTEL_TRACES_EXPORTER=otlp'
        'OTEL_METRICS_EXPORTER=otlp'
        'OTEL_LOGS_EXPORTER=none'
        'OTEL_SDK_DISABLED=false'
    ) -join "`n"

    Write-Utf8NoBom $RootEnvironment $RootContents
    Write-Utf8NoBom $MigrationEnvironment "$MigrationContents`n"
    Write-Utf8NoBom $RuntimeEnvironment "$RuntimeContents`n"
    Write-Host 'Local credentials and split deployment settings were created.' -ForegroundColor Green
} else {
    Assert-EnvironmentPair
    Set-EnvironmentValue $RuntimeEnvironment 'NEXT_PUBLIC_APP_VERSION' $ReleaseVersion
    Write-Host 'Existing split deployment settings found and upgraded without replacing credentials or data.' -ForegroundColor Yellow
}

# The bundled loopback stack is an isolated qualification runtime, never a production identity.
Set-EnvironmentValue $MigrationEnvironment 'NODE_ENV' 'production'
Set-EnvironmentValue $MigrationEnvironment 'INSIDEER_ENVIRONMENT' 'qualification'
Set-EnvironmentValue $MigrationEnvironment 'DATABASE_SSL' 'disable'
Set-EnvironmentValue $RuntimeEnvironment 'NODE_ENV' 'production'
Set-EnvironmentValue $RuntimeEnvironment 'INSIDEER_ENVIRONMENT' 'qualification'
Set-EnvironmentValue $RuntimeEnvironment 'NEXT_PUBLIC_APP_ENV' 'qualification'
Set-EnvironmentValue $RuntimeEnvironment 'DATABASE_SSL' 'disable'
Set-EnvironmentValue $RuntimeEnvironment 'PLATFORM_SCHEDULER_HEARTBEAT_URL' 'http://console:3000/api/internal/platform/runtime-heartbeat'
Set-EnvironmentValue $RuntimeEnvironment 'TELEMETRY_RECOVERY_BACKLOG_DEGRADED' '1000'
Set-EnvironmentValue $RuntimeEnvironment 'AGENT_LATEST_VERSION' '0.20.0-beta.5'

# R12 keeps the owner/migration connection in a one-shot env boundary separate from the non-superuser application runtime role.
if ([string]::IsNullOrWhiteSpace((Get-EnvironmentValue $MigrationEnvironment 'DATABASE_RUNTIME_PASSWORD'))) {
    Set-EnvironmentValue $MigrationEnvironment 'DATABASE_RUNTIME_PASSWORD' (New-RandomHex 24)
}
$RuntimePassword = Get-EnvironmentValue $MigrationEnvironment 'DATABASE_RUNTIME_PASSWORD'
Set-EnvironmentValue $RuntimeEnvironment 'DATABASE_RUNTIME_URL' "postgres://insideer_runtime:$RuntimePassword@postgres:5432/insideer_eye"
if ([string]::IsNullOrWhiteSpace((Get-EnvironmentValue $MigrationEnvironment 'DATABASE_SCHEDULER_PASSWORD'))) {
    Set-EnvironmentValue $MigrationEnvironment 'DATABASE_SCHEDULER_PASSWORD' (New-RandomHex 24)
}
$SchedulerPassword = Get-EnvironmentValue $MigrationEnvironment 'DATABASE_SCHEDULER_PASSWORD'
Set-EnvironmentValue $RuntimeEnvironment 'DATABASE_SCHEDULER_URL' "postgres://insideer_scheduler:$SchedulerPassword@postgres:5432/insideer_eye"
Set-EnvironmentValue $RuntimeEnvironment 'DATABASE_RLS_MODE' 'enforced-all'
foreach ($pair in @(
    @('PLATFORM_INSTANCE_ID','dashboard-a'),
    @('PLATFORM_INSTANCE_HEARTBEAT_TTL_SECONDS','90'),
    @('DATABASE_POOL_BUDGET','40'),
    @('DATABASE_STATEMENT_TIMEOUT_MS','15000'),
    @('DATABASE_LOCK_TIMEOUT_MS','5000'),
    @('DATABASE_IDLE_TRANSACTION_TIMEOUT_MS','15000'),
    @('DATABASE_CONNECT_TIMEOUT_SECONDS','10'),
    @('DATABASE_IDLE_CONNECTION_TIMEOUT_SECONDS','20'),
    @('DATABASE_CONNECTION_LIFETIME_SECONDS','1800'),
    @('OIDC_SIGNING_ALGORITHMS','RS256,PS256,ES256'),
    @('TRUST_PROXY_SHARED_SECRET','')
)) {
    if ([string]::IsNullOrWhiteSpace((Get-EnvironmentValue $RuntimeEnvironment $pair[0]))) { Set-EnvironmentValue $RuntimeEnvironment $pair[0] $pair[1] }
}
if ([string]::IsNullOrWhiteSpace((Get-EnvironmentValue $RuntimeEnvironment 'LOCAL_AUTH_BREAK_GLASS_ENABLED'))) {
    $HasOidc = -not [string]::IsNullOrWhiteSpace((Get-EnvironmentValue $RuntimeEnvironment 'OIDC_ISSUER_URL'))
    $HasLocal = -not [string]::IsNullOrWhiteSpace((Get-EnvironmentValue $RuntimeEnvironment 'LOCAL_AUTH_ACCOUNTS_JSON'))
    Set-EnvironmentValue $RuntimeEnvironment 'LOCAL_AUTH_BREAK_GLASS_ENABLED' ($(if (-not $HasOidc -and $HasLocal) { 'true' } else { 'false' }))
}
foreach ($pair in @(
    @('OIDC_CLIENT_AUTH_METHOD','client_secret_basic'),
    @('OIDC_DEFAULT_ROLE','employee'),
    @('OIDC_ROLE_SYNC_MODE','login'),
    @('OIDC_ROLE_MAP_JSON','{}'),
    @('SCIM_TOKENS_JSON','[]'),
    @('DATABASE_HA_EXPECT_REPLICA','false'),
    @('BACKUP_RETENTION_DAYS','30'),
    @('DEPLOYMENT_TOPOLOGY','single-node'),
    @('PLATFORM_INSTANCE_COUNT','1'),
    @('BACKUP_ENCRYPTION_REQUIRED','true'),
    @('BACKUP_KEY_PROVIDER','environment-dev'),
    @('BACKUP_KMS_KEY_ID','local-dev-backup-key-v1'),
    @('DATA_AT_REST_PROVIDER','docker-host-storage'),
    @('BREAK_GLASS_REQUIRE_REASON','true'),
    @('BREAK_GLASS_MAX_SESSION_MINUTES','30'),
    @('SECRET_ROTATION_POLICY_DAYS','90'),
    @('RETENTION_DESTRUCTIVE_EXECUTION_ENABLED','false'),
    @('AUDIT_IMMUTABLE_EXPORT_TOKEN','')
)) {
    if ([string]::IsNullOrWhiteSpace((Get-EnvironmentValue $RuntimeEnvironment $pair[0]))) { Set-EnvironmentValue $RuntimeEnvironment $pair[0] $pair[1] }
}

if ([string]::IsNullOrWhiteSpace((Get-EnvironmentValue $RuntimeEnvironment 'BACKUP_DATA_KEY_BASE64'))) {
    $keyBytes = New-Object byte[] 32
    $keyRng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $keyRng.GetBytes($keyBytes) } finally { $keyRng.Dispose() }
    Set-EnvironmentValue $RuntimeEnvironment 'BACKUP_DATA_KEY_BASE64' ([Convert]::ToBase64String($keyBytes))
}

if ([string]::IsNullOrWhiteSpace((Get-EnvironmentValue $RuntimeEnvironment 'GA_HARNESS_TOKEN'))) {
    Set-EnvironmentValue $RuntimeEnvironment 'GA_HARNESS_TOKEN' (New-RandomHex 32)
}
if ([string]::IsNullOrWhiteSpace((Get-EnvironmentValue $RuntimeEnvironment 'PLATFORM_SCHEDULER_TOKEN'))) {
    $LegacySchedulerToken = Get-EnvironmentValue $RuntimeEnvironment 'HUNT_SCHEDULER_TOKEN'
    Set-EnvironmentValue $RuntimeEnvironment 'PLATFORM_SCHEDULER_TOKEN' ($(if ([string]::IsNullOrWhiteSpace($LegacySchedulerToken)) { New-RandomHex 32 } else { $LegacySchedulerToken }))
}
foreach ($providerName in @('INSIDEER_IDENTITY_PROVIDER','INSIDEER_DEVICE_PROVIDER')) {
    if ((Get-EnvironmentValue $RuntimeEnvironment $providerName) -eq 'mock') {
        Set-EnvironmentValue $RuntimeEnvironment $providerName 'disabled'
    }
}
foreach ($pair in @(
    @('OTEL_SERVICE_NAME','insideer-eye-console'),
    @('OTEL_TRACES_EXPORTER','otlp'),
    @('OTEL_METRICS_EXPORTER','otlp'),
    @('OTEL_LOGS_EXPORTER','none'),
    @('OTEL_SDK_DISABLED','false')
)) {
    if ([string]::IsNullOrWhiteSpace((Get-EnvironmentValue $RuntimeEnvironment $pair[0]))) { Set-EnvironmentValue $RuntimeEnvironment $pair[0] $pair[1] }
}

# Bundled local runtime keeps external API adapters disabled until their URLs are configured.
Assert-EnvironmentPair
Assert-ProductionEnvironment

$ServicesStarted = $false
try {
    Remove-Item $SetupMarker -Force -ErrorAction SilentlyContinue
    Write-Host 'Validating Docker Compose configuration...' -ForegroundColor Cyan
    & docker compose config --quiet
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose configuration is invalid.' }

    Invoke-VerifiedImageBuild

    Write-Host 'Starting PostgreSQL...' -ForegroundColor Cyan
    & docker compose up -d --no-build postgres
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose failed to start PostgreSQL.' }
    Wait-PostgresReady

    Write-Host 'Applying owner-level database migrations before enabling the runtime role...' -ForegroundColor Cyan
    & docker compose run --rm migrate
    if ($LASTEXITCODE -ne 0) { throw 'Database migration failed.' }
    Ensure-LocalRuntimeRole

    Write-Host 'Starting the verified dashboard and scheduler with the least-privilege runtime connection...' -ForegroundColor Cyan
    & docker compose up -d --no-build console scheduler
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose failed to start the verified services.' }
    $ServicesStarted = $true

    Wait-LiveHealth
    Assert-VerifiedRuntimeImage
    Assert-DashboardApiHealth
    Write-Utf8NoBom $SetupMarker "$ReleaseVersion`n"
} catch {
    $originalError = $_
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $failureLog = Join-Path $Diagnostics "setup-failure-$stamp.log"
    try {
        "[$(Get-Date -Format o)] $($originalError.Exception.Message)" | Set-Content -Path $failureLog -Encoding utf8
        if (Test-DockerEngine) {
            & docker compose ps *>> $failureLog
            & docker compose logs --no-color --tail 260 postgres migrate console *>> $failureLog
            if ($ServicesStarted) { & docker compose down --remove-orphans 2>$null | Out-Null }
        }
    } catch { }
    Remove-Item $SetupMarker -Force -ErrorAction SilentlyContinue
    Write-Host ''
    Write-Host 'Setup stopped safely. Credentials and PostgreSQL data were preserved for the next retry.' -ForegroundColor Yellow
    Write-Host "Diagnostic log: $failureLog" -ForegroundColor Yellow
    throw $originalError
}

Write-Host ''
Write-Host 'Setup and all release gates completed successfully.' -ForegroundColor Green
Write-Host 'Dashboard: http://127.0.0.1:3000' -ForegroundColor Green
Write-Host "Administrator: $AdminEmail" -ForegroundColor Green
Write-Host 'Open Agent Fleet, create a one-time enrollment, then run the generated Connected-mode command from the external Agent 0.20.0-beta.5 folder.' -ForegroundColor Green
if (-not $NoOpen) { Start-Process 'http://127.0.0.1:3000' }
