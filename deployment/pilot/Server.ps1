#requires -Version 7.4
[CmdletBinding()]
param([Parameter(Mandatory)][ValidateSet('Build','Check','Migrate','Web','Scheduler','Status')][string]$Action,
      [string]$Settings)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
Push-Location $PSScriptRoot
try {
    if ($Action -eq 'Status') {
        $health=Invoke-RestMethod -Uri 'http://127.0.0.1:3162/api/health/ready' -TimeoutSec 10
        if ($health.status -ne 'ready') {throw 'Console is not ready.'}
        "Console ready. Confirm scheduler freshness under Platform health."
        return
    }
    if ($Action -eq 'Build') {
        if ((& node --version) -ne 'v22.16.0' -or (& npm.cmd --version) -ne '10.9.2') {throw 'Use Node 22.16.0 with npm 10.9.2.'}
        if ((Test-Path -LiteralPath .next) -or (Test-Path -LiteralPath node_modules) -or $env:NEXT_DIST_DIR -or $Settings) { throw 'Build only in a fresh release directory without site settings.' }
        if (Get-ChildItem -Path . -Filter '.env*' -Force) { throw 'Unexpected environment file at build time.' }
        if ($env:DATABASE_URL -or $env:DATABASE_RUNTIME_URL -or $env:AUTH_SECRET -or $env:TRUST_PROXY_SHARED_SECRET) { throw 'Build in a clean terminal without runtime secrets.' }
        & npm.cmd ci --include=dev --no-audit --no-fund
        if ($LASTEXITCODE) { throw 'Locked dependency install failed.' }
        & node --env-file=deployment/pilot/build.env node_modules/next/dist/bin/next build --webpack
        if ($LASTEXITCODE -or !(Test-Path '.next/BUILD_ID')) { throw 'Application build failed.' }
        return
    }
    if (!$Settings) {throw 'Supply -Settings pointing to a protected server configuration outside the deployment folder.'}
    $settingsFile=(Resolve-Path -LiteralPath $Settings).Path
    if ($settingsFile.StartsWith($PSScriptRoot.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)) {throw 'Keep live secrets outside the package.'}
    if ((Get-Content -Raw -LiteralPath $settingsFile) -match 'REPLACE_|\.invalid\b') {throw 'Complete the site-specific settings before use.'}
    if ((& node --version) -ne 'v22.16.0') {throw 'This build targets Node 22.16.0.'}
    if (Get-ChildItem -Force -Path . -Filter '.env*') {throw 'Unexpected implicit env file in application directory.'}
    function Invoke-NodeStep([string[]]$Arguments) {
        & node "--env-file=$settingsFile" @Arguments
        if ($LASTEXITCODE) {throw "Step failed: $($Arguments[0])"}
    }
    if ($Action -eq 'Migrate') {
        Invoke-NodeStep @('scripts/check-production-config.mjs','--migration')
        Invoke-NodeStep @('scripts/bootstrap-database-roles.mjs','create')
        Invoke-NodeStep @('scripts/migrate-database.mjs')
        Invoke-NodeStep @('scripts/bootstrap-database-roles.mjs','grant')
        return
    }
    if ($Action -eq 'Scheduler') {
        Invoke-NodeStep @('--experimental-strip-types','deployment/pilot/pilot-guard.mjs','scheduler')
        Invoke-NodeStep @('runtime/scheduled-hunt-runner.mjs')
        return
    }
    Invoke-NodeStep @('--experimental-strip-types','deployment/pilot/pilot-guard.mjs','console')
    Invoke-NodeStep @('scripts/check-production-config.mjs','--production')
    if ($Action -eq 'Web') {
        Invoke-NodeStep @('node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','3162')
    }
} finally { Pop-Location }
