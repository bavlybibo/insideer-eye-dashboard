[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Package = Get-Content (Join-Path $Root 'package.json') -Raw | ConvertFrom-Json
$ExpectedVersion = [string]$Package.version
$SetupMarker = Join-Path $Root 'deployment\.setup-complete'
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

$rows = @()
function Add-Check([string]$Name, [string]$Status, [string]$Detail) {
    $script:rows += [pscustomobject]@{ Check = $Name; Status = $Status; Detail = $Detail }
}

$dockerExists = [bool](Get-Command docker -ErrorAction SilentlyContinue)
Add-Check 'Docker CLI' $(if ($dockerExists) { 'OK' } else { 'FAIL' }) $(if ($dockerExists) { [string](& docker --version) } else { 'Not found' })
$engineReady = $false
if ($dockerExists) {
    try {
        $server = [string]((& docker version --format '{{.Server.Version}}' 2>$null) | Select-Object -First 1)
        $engineReady = ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace($server))
        Add-Check 'Docker engine' $(if ($engineReady) { 'OK' } else { 'FAIL' }) $server.Trim()
    } catch { Add-Check 'Docker engine' 'FAIL' $_.Exception.Message }
}

Add-Check 'Root environment' $(if (Test-Path '.\.env') { 'OK' } else { 'FAIL' }) '.env'
Add-Check 'Runtime environment' $(if (Test-Path '.\deployment\runtime.env') { 'OK' } else { 'FAIL' }) 'deployment/runtime.env'
Add-Check 'Migration environment' $(if (Test-Path '.\deployment\migration.env') { 'OK' } else { 'FAIL' }) 'deployment/migration.env'
$markerVersion = if (Test-Path $SetupMarker) { (Get-Content $SetupMarker -Raw).Trim() } else { '' }
Add-Check 'Verified release marker' $(if ($markerVersion -eq $ExpectedVersion) { 'OK' } else { 'FAIL' }) "expected=$ExpectedVersion actual=$markerVersion"

if ($engineReady -and (Test-Path '.\.env')) {
    foreach ($service in @('postgres', 'console')) {
        try {
            $id = [string]((& docker compose ps -q $service 2>$null) | Select-Object -First 1)
            $id = $id.Trim()
            $status = if ($id) { [string]((& docker inspect --format='{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' $id 2>$null) | Select-Object -First 1) } else { 'missing' }
            Add-Check "$service container" $(if ($status.Trim() -eq 'healthy') { 'OK' } else { 'FAIL' }) $status.Trim()
        } catch { Add-Check "$service container" 'FAIL' $_.Exception.Message }
    }

    try {
        $containerId = [string]((& docker compose ps -q console 2>$null) | Select-Object -First 1)
        $runtimeVersion = if ($containerId.Trim()) { Get-DockerConfigLabel -ObjectId $containerId.Trim() -Label 'org.opencontainers.image.version' } else { '' }
        Add-Check 'Running image version' $(if ($runtimeVersion.Trim() -eq $ExpectedVersion) { 'OK' } else { 'FAIL' }) $runtimeVersion.Trim()
    } catch { Add-Check 'Running image version' 'FAIL' $_.Exception.Message }
}

try {
    $health = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/api/health/ready' -TimeoutSec 8
    $ok = $health.status -eq 'ready' -and $health.version -eq $ExpectedVersion
    Add-Check 'Dashboard API health' $(if ($ok) { 'OK' } else { 'FAIL' }) ($health | ConvertTo-Json -Compress)
} catch { Add-Check 'Dashboard API health' 'FAIL' $_.Exception.Message }

$appEnvironment = Join-Path $Root 'deployment\runtime.env'
$configuredAgentVersion = ''
if (Test-Path -LiteralPath $appEnvironment -PathType Leaf) {
    $agentVersionLine = Get-Content -LiteralPath $appEnvironment | Where-Object { $_ -match '^AGENT_LATEST_VERSION=' } | Select-Object -First 1
    if ($agentVersionLine) { $configuredAgentVersion = ($agentVersionLine -split '=', 2)[1].Trim().Trim('\"') }
}
$agentStatus = if ($configuredAgentVersion -eq '0.20.0-beta.5') { 'OK' } else { 'PENDING' }
$agentDetail = if ($configuredAgentVersion) {
    "configured=$configuredAgentVersion; external Windows package"
} else {
    'Agent 0.20.0-beta.5 is a separate Windows product enrolled from Agent Fleet.'
}
Add-Check 'Current Agent generation' $agentStatus $agentDetail
$embeddedAgent = Test-Path -LiteralPath (Join-Path $Root 'native-agent')
Add-Check 'External Agent source boundary' $(if ($embeddedAgent) { 'FAIL' } else { 'OK' }) $(if ($embeddedAgent) { 'native-agent/ must not exist in the Dashboard release.' } else { 'Dashboard contains contracts/control plane only; endpoint implementation is external.' })

$rows | Format-Table -AutoSize
if ($rows.Status -contains 'FAIL') { throw 'One or more live checks failed.' }
