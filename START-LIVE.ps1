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
$Diagnostics = Join-Path $Root '_diagnostics'
$Package = Get-Content (Join-Path $Root 'package.json') -Raw | ConvertFrom-Json
$ExpectedVersion = [string]$Package.version
New-Item -ItemType Directory -Path $Diagnostics -Force | Out-Null

function Test-DockerEngine {
    try {
        $version = [string]((& docker version --format '{{.Server.Version}}' 2>$null) | Select-Object -First 1)
        return ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace($version))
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
    Start-Process $dockerDesktop -WindowStyle Hidden | Out-Null
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Seconds 2
        if (Test-DockerEngine) { return }
    }
    throw 'Docker Linux engine did not become ready within three minutes.'
}

function Get-ServiceHealth([string]$Service) {
    try {
        $id = [string]((& docker compose ps -q $Service 2>$null) | Select-Object -First 1)
        $id = $id.Trim()
        if (-not $id) { return '' }
        $state = [string]((& docker inspect --format='{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' $id 2>$null) | Select-Object -First 1)
        return $state.Trim()
    } catch { return '' }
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

function Get-ImageVersion([string]$ImageId) {
    return (Get-DockerConfigLabel -ObjectId $ImageId -Label 'org.opencontainers.image.version' -Image).Trim()
}

function Wait-DashboardHealth {
    $health = ''
    for ($i = 0; $i -lt 180; $i++) {
        $health = Get-ServiceHealth 'console'
        if ($health -eq 'healthy') { break }
        if ($health -in @('exited', 'dead')) {
            & docker compose logs --no-color --tail 220 postgres console
            throw "Dashboard container stopped during startup: $health"
        }
        Start-Sleep -Seconds 2
    }
    if ($health -ne 'healthy') {
        & docker compose ps
        & docker compose logs --no-color --tail 220 postgres console
        throw 'The dashboard did not become healthy within six minutes.'
    }

    for ($i = 0; $i -lt 30; $i++) {
        try {
            $response = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/api/health/ready' -TimeoutSec 5
            if ($response.status -eq 'ready' -and $response.version -eq $ExpectedVersion) { return }
        } catch { }
        Start-Sleep -Seconds 2
    }
    throw 'The container is healthy, but the dashboard health endpoint is not reachable from Windows.'
}

if ($Root.Length -gt 180) { throw 'Move the project to a short path such as C:\IE\insideer-eye before starting it.' }
if (-not (Test-Path $RootEnvironment) -or -not (Test-Path $RuntimeEnvironment) -or -not (Test-Path $MigrationEnvironment)) {
    throw 'Deployment configuration is missing. Run .\START-INSIDEER-EYE.ps1 to configure it.'
}
$ConfiguredVersion = if (Test-Path $SetupMarker) { (Get-Content $SetupMarker -Raw).Trim() } else { '' }
if ($ConfiguredVersion -ne $ExpectedVersion) {
    throw 'This release has not completed its verified build. Run .\START-INSIDEER-EYE.ps1 to resume setup.'
}

Ensure-DockerEngine
Set-Location $Root

$imageId = [string]((& docker compose images -q console 2>$null) | Select-Object -First 1)
$imageId = $imageId.Trim()
$imageVersion = Get-ImageVersion $imageId
if ($Rebuild -or -not $imageId -or $imageVersion -ne $ExpectedVersion) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $buildLog = Join-Path $Diagnostics "rebuild-$stamp.log"
    Write-Host 'Rebuilding through the TypeScript and Next.js production gates...' -ForegroundColor Cyan
    $buildCommand = 'docker compose --progress plain build console migrate 2>&1'
    & $env:ComSpec /d /s /c $buildCommand | Tee-Object -FilePath $buildLog
    $buildExitCode = $LASTEXITCODE
    if ($buildExitCode -ne 0) { throw "Rebuild failed with exit code $buildExitCode. Log: $buildLog" }
}

& docker compose up -d --no-build
if ($LASTEXITCODE -ne 0) { throw 'Failed to start the live services.' }
Wait-DashboardHealth

$containerId = [string]((& docker compose ps -q console 2>$null) | Select-Object -First 1)
$containerId = $containerId.Trim()
$runningVersion = if ($containerId) {
    Get-DockerConfigLabel -ObjectId $containerId -Label 'org.opencontainers.image.version'
} else { '' }
if ($runningVersion.Trim() -ne $ExpectedVersion) {
    throw "The running image is not release $ExpectedVersion. Run .\START-INSIDEER-EYE.ps1 -Rebuild."
}

Write-Host "INSIDEER EYE $ExpectedVersion is live at http://127.0.0.1:3000" -ForegroundColor Green
if (-not $NoOpen) { Start-Process 'http://127.0.0.1:3000' }
