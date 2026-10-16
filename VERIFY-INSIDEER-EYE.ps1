[CmdletBinding()]
param([switch]$NoCache)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Diagnostics = Join-Path $Root '_diagnostics'
$Package = Get-Content (Join-Path $Root 'package.json') -Raw | ConvertFrom-Json
$ExpectedVersion = [string]$Package.version
$NodeBuilderImage = 'node:22.16.0-alpine@sha256:41e4389f3d988d2ed55392df4db1420ad048ae53324a8e2b7c6d19508288107e'
New-Item -ItemType Directory -Path $Diagnostics -Force | Out-Null
Set-Location $Root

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

function Test-DockerEngine {
    try {
        $server = [string]((& docker version --format '{{.Server.Version}}' 2>$null) | Select-Object -First 1)
        return ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace($server))
    } catch { return $false }
}

function Ensure-DockerEngine {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker Desktop is required.' }
    if (Test-DockerEngine) { return }
    $candidates = @()
    $programFiles = [Environment]::GetFolderPath('ProgramFiles')
    $programFilesX86 = [Environment]::GetFolderPath('ProgramFilesX86')
    if ($programFiles) { $candidates += (Join-Path $programFiles 'Docker\Docker\Docker Desktop.exe') }
    if ($programFilesX86) { $candidates += (Join-Path $programFilesX86 'Docker\Docker\Docker Desktop.exe') }
    $dockerDesktop = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $dockerDesktop) { throw 'Docker Engine is not running and Docker Desktop could not be located.' }
    Write-Host 'Starting Docker Desktop...' -ForegroundColor Cyan
    Start-Process $dockerDesktop | Out-Null
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Seconds 2
        if (Test-DockerEngine) { return }
    }
    throw 'Docker Linux engine did not become ready within three minutes.'
}

if ($Root.Length -gt 180) { throw 'Move the project to C:\IE\insideer-eye before verification.' }
Ensure-DockerEngine

$sourceMount = "type=bind,source=$Root,target=/workspace"
Write-Host 'Running the Enterprise GA hardening source gate...' -ForegroundColor Cyan
& docker run --rm --mount $sourceMount -w /workspace $NodeBuilderImage node tools/enterprise-ga-hardening-audit.mjs
if ($LASTEXITCODE -ne 0) { throw 'Enterprise GA hardening source gate failed.' }

Write-Host 'Running the Agent 0.19.1 Dashboard integration source gate...' -ForegroundColor Cyan
& docker run --rm --mount $sourceMount -w /workspace $NodeBuilderImage node tools/agent-0191-dashboard-integration-audit.mjs
if ($LASTEXITCODE -ne 0) { throw 'Agent 0.19.1 Dashboard integration source gate failed.' }

Write-Host 'Running the retained Enterprise Security Closure source gate before the dependency-backed build...' -ForegroundColor Cyan
& docker run --rm --mount $sourceMount -w /workspace $NodeBuilderImage node tools/enterprise-security-closure-audit.mjs
if ($LASTEXITCODE -ne 0) { throw 'Enterprise Security Closure source gate failed.' }

$lockFile = Join-Path $Root 'package-lock.json'
if (-not (Test-Path $lockFile)) {
    throw 'Committed package-lock.json is required. Run npm run lockfile:bootstrap on a registry-connected machine, review/commit it, then rerun verification.'
}

$previousPostgresPassword = $env:POSTGRES_PASSWORD
if ([string]::IsNullOrWhiteSpace($env:POSTGRES_PASSWORD)) { $env:POSTGRES_PASSWORD = 'verification-only-not-used' }
try {
    & docker compose config --quiet
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose configuration is invalid.' }

    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $log = Join-Path $Diagnostics "verification-$stamp.log"
    # --progress is a global Docker Compose option and must precede the build command.
    $args = @('compose', '--progress', 'plain', 'build')
    if ($NoCache) { $args += '--no-cache' }
    $args += 'console'

    Write-Host 'Running the TypeScript and Next.js production build inside Docker...' -ForegroundColor Cyan
    Write-Host "Log: $log" -ForegroundColor DarkGray
    $buildCommand = 'docker ' + (($args | ForEach-Object { if ($_ -match '[\s"]') { '"' + ($_ -replace '"', '\"') + '"' } else { $_ } }) -join ' ') + ' 2>&1'
    & $env:ComSpec /d /s /c $buildCommand | Tee-Object -FilePath $log
    $buildExitCode = $LASTEXITCODE
    if ($buildExitCode -ne 0) { throw "Release verification failed with exit code $buildExitCode. Review $log" }

    $imageId = [string]((& docker compose images -q console 2>$null) | Select-Object -First 1)
    $imageId = $imageId.Trim()
    $imageVersion = if ($imageId) {
        Get-DockerConfigLabel -ObjectId $imageId -Label 'org.opencontainers.image.version' -Image
    } else { '' }
    if ($imageVersion.Trim() -ne $ExpectedVersion) { throw 'The built image label does not match package.json.' }
} finally {
    if ($null -eq $previousPostgresPassword) { Remove-Item Env:POSTGRES_PASSWORD -ErrorAction SilentlyContinue }
    else { $env:POSTGRES_PASSWORD = $previousPostgresPassword }
}

Write-Host "Release $ExpectedVersion passed the dependency-backed runtime Docker build." -ForegroundColor Green
