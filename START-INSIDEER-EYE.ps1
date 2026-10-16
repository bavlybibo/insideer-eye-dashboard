[CmdletBinding()]
param(
    [switch]$NoOpen,
    [switch]$Rebuild
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootEnvironment = Join-Path $Root '.env'
$RuntimeEnvironment = Join-Path $Root 'deployment\runtime.env'
$MigrationEnvironment = Join-Path $Root 'deployment\migration.env'
$SetupMarker = Join-Path $Root 'deployment\.setup-complete'
$Package = Get-Content (Join-Path $Root 'package.json') -Raw | ConvertFrom-Json
$ExpectedVersion = [string]$Package.version
$ConfiguredVersion = if (Test-Path $SetupMarker) { (Get-Content $SetupMarker -Raw).Trim() } else { '' }

if (-not (Test-Path $RootEnvironment) -or -not (Test-Path $RuntimeEnvironment) -or -not (Test-Path $MigrationEnvironment)) {
    Write-Host 'First run detected. Starting live setup...' -ForegroundColor Cyan
    & (Join-Path $Root 'SETUP-LIVE.ps1') -NoOpen:$NoOpen
    return
}

if ($ConfiguredVersion -ne $ExpectedVersion) {
    Write-Host "Configuration found, but release $ExpectedVersion still needs a verified build. Resuming setup..." -ForegroundColor Cyan
    & (Join-Path $Root 'SETUP-LIVE.ps1') -Resume -NoOpen:$NoOpen
    return
}

& (Join-Path $Root 'START-LIVE.ps1') -NoOpen:$NoOpen -Rebuild:$Rebuild
