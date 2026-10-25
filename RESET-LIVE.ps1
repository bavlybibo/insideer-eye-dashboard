[CmdletBinding()]
param([switch]$Force)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ComposeFile = Join-Path $Root 'docker-compose.yml'
$ComposeNameMatch = [regex]::Match((Get-Content $ComposeFile -Raw), '(?m)^name:\s*([^\s#]+)')
if (-not $ComposeNameMatch.Success) { throw 'docker-compose.yml must declare an explicit project name.' }
$ComposeProjectName = $ComposeNameMatch.Groups[1].Value
$LiveDataVolumeName = "${ComposeProjectName}_insideer_eye_live_data"

if (-not $Force) {
    $confirmation = Read-Host 'This deletes the local PostgreSQL database, enrollments, events, commands, and configuration. Type RESET'
    if ($confirmation -cne 'RESET') { throw 'Reset cancelled.' }
}
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker CLI is required to remove the local deployment safely.' }
try { $server = [string]((& docker version --format '{{.Server.Version}}' 2>$null) | Select-Object -First 1) } catch { $server = '' }
if ([string]::IsNullOrWhiteSpace($server)) { throw 'Start Docker Desktop before resetting the deployment.' }

Set-Location $Root
$previousPostgresPassword = $env:POSTGRES_PASSWORD
if ([string]::IsNullOrWhiteSpace($env:POSTGRES_PASSWORD)) { $env:POSTGRES_PASSWORD = 'reset-only-not-used' }
try {
    & docker compose down -v --remove-orphans
    if ($LASTEXITCODE -ne 0) { Write-Warning 'Docker Compose cleanup returned an error; label-based cleanup will continue.' }

    $containers = @(& docker ps -aq --filter "label=com.docker.compose.project=$ComposeProjectName")
    if ($containers.Count -gt 0) { & docker rm -f $containers | Out-Null }

    & docker volume inspect $LiveDataVolumeName *> $null
    if ($LASTEXITCODE -eq 0) { & docker volume rm -f $LiveDataVolumeName | Out-Null }
} finally {
    if ($null -eq $previousPostgresPassword) { Remove-Item Env:POSTGRES_PASSWORD -ErrorAction SilentlyContinue }
    else { $env:POSTGRES_PASSWORD = $previousPostgresPassword }
}

Remove-Item (Join-Path $Root '.env') -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $Root 'deployment\runtime.env') -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $Root 'deployment\migration.env') -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $Root 'deployment\app.env') -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $Root 'deployment\.setup-complete') -Force -ErrorAction SilentlyContinue
Write-Host 'Live deployment, credentials, and PostgreSQL data were removed.' -ForegroundColor Green
