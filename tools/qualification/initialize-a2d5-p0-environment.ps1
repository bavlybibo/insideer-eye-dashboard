[CmdletBinding()]
param(
    [string]$ProjectRoot = (Get-Location).Path,
    [int]$PublishedPort = 3125,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$Root = [IO.Path]::GetFullPath($ProjectRoot)
$RuntimePath = Join-Path $Root 'deployment\runtime.env'
$MigrationPath = Join-Path $Root 'deployment\migration.env'
$RootEnvironmentPath = Join-Path $Root '.env'

if (-not $Force -and ((Test-Path $RuntimePath) -or (Test-Path $MigrationPath) -or (Test-Path $RootEnvironmentPath))) {
    throw 'Qualification environment files already exist. Refusing to replace credentials without -Force.'
}

function New-RandomHex([int]$Bytes) {
    $buffer = New-Object byte[] $Bytes
    [Security.Cryptography.RandomNumberGenerator]::Fill($buffer)
    return [Convert]::ToHexString($buffer).ToLowerInvariant()
}

function New-RandomBase64([int]$Bytes) {
    $buffer = New-Object byte[] $Bytes
    [Security.Cryptography.RandomNumberGenerator]::Fill($buffer)
    return [Convert]::ToBase64String($buffer)
}

function Set-TemplateValue([System.Collections.Generic.List[string]]$Lines, [string]$Name, [string]$EncodedValue) {
    $prefix = "$Name="
    for ($index = 0; $index -lt $Lines.Count; $index++) {
        if ($Lines[$index].StartsWith($prefix, [StringComparison]::Ordinal)) {
            $Lines[$index] = "$prefix$EncodedValue"
            return
        }
    }
    $Lines.Add("$prefix$EncodedValue")
}

function Write-Utf8NoBom([string]$Path, [string[]]$Lines) {
    [IO.File]::WriteAllLines($Path, $Lines, [Text.UTF8Encoding]::new($false))
}

$databasePassword = New-RandomHex 24
$runtimePassword = New-RandomHex 24
$schedulerPassword = New-RandomHex 24
$localPassword = New-RandomHex 24
$passwordOutput = @($localPassword | & node (Join-Path $Root 'scripts\hash-password.mjs') --stdin)
$passwordHash = [string]($passwordOutput | Select-Object -Last 1)
if ($LASTEXITCODE -ne 0 -or -not $passwordHash.StartsWith('scrypt:')) { throw 'Unable to create the disposable qualification account hash.' }
$localPassword = $null

$accountObject = @{
    user = @{
        id = 'usr_a2d5_qualification'; name = 'A2D5 Qualification'; email = 'a2d5-qualification@insideer.local'
        role = 'super_admin'; roleLabel = 'Super Administrator'; initials = 'AQ'
        department = 'Qualification'; tenantId = 'tenant_insideer_demo'
        organizationId = 'org_finco_demo'; environmentId = 'env_qualification'
        timeZone = 'UTC'; locale = 'en'
    }
    passwordHash = $passwordHash
    disabled = $false
}
$account = ConvertTo-Json -InputObject @($accountObject) -Depth 12 -Compress
$tenantRegistryObject = @{
    key = 'qualification'; displayName = 'Insideer Eye Qualification'
    hostnames = @('127.0.0.1', 'localhost'); publicOrigin = 'http://127.0.0.1:' + $PublishedPort
    tenantId = 'tenant_insideer_demo'; organizationId = 'org_finco_demo'; environmentId = 'env_qualification'
    oidcConnectionKey = 'qualification'; registrationAllowedEmailDomains = @('insideer.local')
}
$tenantRegistry = ConvertTo-Json -InputObject @($tenantRegistryObject) -Depth 12 -Compress

$runtime = [Collections.Generic.List[string]]::new()
$runtime.AddRange([string[]](Get-Content (Join-Path $Root 'deployment\runtime.env.example')))
$values = [ordered]@{
    NODE_ENV = 'production'
    INSIDEER_ENVIRONMENT = 'qualification'; NEXT_PUBLIC_APP_ENV = 'qualification'
    APP_ORIGIN = 'http://127.0.0.1:' + $PublishedPort; INTERNAL_API_ORIGIN = 'http://127.0.0.1:' + $PublishedPort
    TRUST_PROXY = 'false'; TRUST_PROXY_NETWORK_BOUNDARY = ''; TRUST_PROXY_SHARED_SECRET = ''
    AUTH_SECRET = New-RandomHex 32; SESSION_COOKIE_SECURE = 'false'
    LOCAL_AUTH_BREAK_GLASS_ENABLED = 'true'; LOCAL_AUTH_ACCOUNTS_JSON = $account
    AUTH_TENANT_REGISTRY_JSON = $tenantRegistry; AUTH_DEFAULT_TENANT_KEY = 'qualification'; OIDC_PROVIDER_ALLOWED_HOSTS = ''
    OIDC_FINCO_PROVIDER_ALLOWED_HOSTS = ''; OIDC_FINCO_ISSUER_URL = ''; OIDC_FINCO_CLIENT_ID = ''; OIDC_FINCO_CLIENT_SECRET = ''
    DATABASE_RUNTIME_URL = 'postgres://insideer_runtime:' + $runtimePassword + '@postgres:5432/insideer_eye'
    DATABASE_SCHEDULER_URL = 'postgres://insideer_scheduler:' + $schedulerPassword + '@postgres:5432/insideer_eye'
    DATABASE_PROVIDER_ADMIN_URL = ''; DATABASE_SSL = 'disable'
    BACKUP_KEY_PROVIDER = 'environment-dev'; BACKUP_KMS_KEY_ID = 'a2d5-p0-disposable-key'
    BACKUP_DATA_KEY_BASE64 = New-RandomBase64 32
    DATA_AT_REST_PROVIDER = 'disposable-docker-volume'; DATA_AT_REST_REFERENCE = 'A2D5 P0 isolated qualification only'
    INSIDEER_EYE_PUBLIC_BASE_URL = 'http://127.0.0.1:' + $PublishedPort
    PLATFORM_SCHEDULER_TOKEN = New-RandomHex 32; GA_HARNESS_TOKEN = New-RandomHex 32
    AGENT_COMMAND_SIGNING_PRIVATE_KEY_PKCS8_BASE64 = ''; DETECTION_EFFICACY_HARNESS_TOKEN = ''
}
foreach ($entry in $values.GetEnumerator()) { Set-TemplateValue $runtime $entry.Key ([string]$entry.Value) }
for ($index = 0; $index -lt $runtime.Count; $index++) {
    $separator = $runtime[$index].IndexOf('=')
    if ($separator -lt 1) { continue }
    $value = $runtime[$index].Substring($separator + 1)
    if ($value.Length -ge 2 -and (($value[0] -eq '"' -and $value[-1] -eq '"') -or ($value[0] -eq "'" -and $value[-1] -eq "'"))) {
        $runtime[$index] = $runtime[$index].Substring(0, $separator + 1) + $value.Substring(1, $value.Length - 2)
    }
}

$migration = @(
    'NODE_ENV=production', 'INSIDEER_ENVIRONMENT=qualification',
    "DATABASE_URL=postgres://insideer:$databasePassword@postgres:5432/insideer_eye",
    'DATABASE_SSL=disable', "DATABASE_RUNTIME_PASSWORD=$runtimePassword", "DATABASE_SCHEDULER_PASSWORD=$schedulerPassword"
)
Write-Utf8NoBom $RootEnvironmentPath @("POSTGRES_PASSWORD=$databasePassword", "DASHBOARD_PUBLISHED_PORT=$PublishedPort")
Write-Utf8NoBom $MigrationPath $migration
Write-Utf8NoBom $RuntimePath $runtime
Write-Host 'A2D5 P0 disposable qualification environment created. Secret values were not printed.' -ForegroundColor Green
