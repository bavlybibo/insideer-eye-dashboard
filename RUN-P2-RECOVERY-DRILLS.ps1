[CmdletBinding()]
param(
    [ValidateSet('console_restart','database_reconnect','agent_reconnect','queue_backlog','all')]
    [string]$Drill = 'all',
    [ValidateRange(10, 120)][int]$OutageSeconds = 20,
    [string]$AgentProjectRoot = '',
    [string]$AgentId = '',
    [string]$HarnessToken = '',
    [string]$BaseUrl = 'http://127.0.0.1:3000',
    [string]$TenantId = 'tenant_insideer_demo',
    [string]$OrganizationId = 'org_finco_demo',
    [string]$EnvironmentId = 'env_production'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$DiagnosticsRoot = Join-Path $Root '_diagnostics'
New-Item -ItemType Directory -Path $DiagnosticsRoot -Force | Out-Null

function Assert-DockerReady {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker CLI was not found.' }
    & docker info *> $null
    if ($LASTEXITCODE -ne 0) { throw 'Docker engine is not ready.' }
}

function Invoke-External([string]$Name, [string[]]$Arguments) {
    & $Name @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Command failed: $Name $($Arguments -join ' ')" }
}

function Wait-DashboardHealth([int]$Attempts = 90) {
    for ($i = 0; $i -lt $Attempts; $i++) {
        try {
            $health = Invoke-RestMethod -Uri "$BaseUrl/api/health/ready" -Method Get -TimeoutSec 4
            if ($health.status -eq 'ok' -and $health.database -eq 'ok') { return }
        } catch {}
        Start-Sleep -Seconds 2
    }
    throw 'Dashboard health did not recover within the drill window.'
}

function Read-Scalar([string]$Sql) {
    $value = (& docker compose exec -T postgres psql -U insideer -d insideer_eye -Atc $Sql) | Select-Object -First 1
    if ($LASTEXITCODE -ne 0) { throw "PostgreSQL verification failed: $Sql" }
    return ([string]$value).Trim()
}

function Read-AppEnvValue([string]$Name) {
    $path = Join-Path $Root 'deployment\runtime.env'
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { return '' }
    $line = Get-Content -LiteralPath $path | Where-Object { $_ -match ('^' + [regex]::Escape($Name) + '=') } | Select-Object -Last 1
    if (-not $line) { return '' }
    return ($line -replace ('^' + [regex]::Escape($Name) + '='), '').Trim()
}

function Resolve-AgentId {
    if (-not [string]::IsNullOrWhiteSpace($AgentId)) { return $AgentId }
    $count = [int](Read-Scalar "select count(*) from managed_agents where tenant_id='$TenantId' and organization_id='$OrganizationId' and environment_id='$EnvironmentId';")
    if ($count -ne 1) { throw 'AgentId is required for agent/backlog drills when the scope contains zero or multiple Agents.' }
    return Read-Scalar "select id from managed_agents where tenant_id='$TenantId' and organization_id='$OrganizationId' and environment_id='$EnvironmentId' limit 1;"
}

function Resolve-HarnessToken {
    if (-not [string]::IsNullOrWhiteSpace($HarnessToken)) { return $HarnessToken }
    return Read-AppEnvValue 'GA_HARNESS_TOKEN'
}

function Save-And-PostDrill([string]$Type, [string]$State, [datetime]$Started, [hashtable]$Evidence) {
    $finished = Get-Date
    $record = @{
        drillType = $Type
        state = $State
        startedAt = $Started.ToUniversalTime().ToString('o')
        finishedAt = $finished.ToUniversalTime().ToString('o')
        evidence = $Evidence
    }
    $stamp = $finished.ToString('yyyyMMdd-HHmmss')
    $path = Join-Path $DiagnosticsRoot "p2-drill-$Type-$stamp.json"
    $record | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $path -Encoding UTF8

    $token = Resolve-HarnessToken
    if ($token.Length -ge 24) {
        $body = @{
            kind = 'drill'
            scope = @{ tenantId = $TenantId; organizationId = $OrganizationId; environmentId = $EnvironmentId }
            actorId = 'ga-recovery-harness'
            drillType = $Type
            state = $State
            startedAt = $record.startedAt
            finishedAt = $record.finishedAt
            evidence = $Evidence
        } | ConvertTo-Json -Depth 7
        Invoke-RestMethod -Uri "$BaseUrl/api/internal/ga/evidence" -Method Post -Headers @{ Authorization = "Bearer $token" } -ContentType 'application/json' -Body $body -TimeoutSec 15 | Out-Null
        Write-Host "[P2 DRILL] Evidence stored: $Type / $State" -ForegroundColor Green
    } else {
        Write-Host "[P2 DRILL] Local evidence retained only: $path" -ForegroundColor Yellow
    }
    return $path
}

function Get-AgentProcess([string]$ProjectRoot) {
    $prefix = [IO.Path]::GetFullPath($ProjectRoot).TrimEnd('\') + '\'
    return @(Get-Process insideer-eye-agent -ErrorAction SilentlyContinue | Where-Object {
        try { $_.Path -and $_.Path.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) } catch { $false }
    })
}

function Invoke-ConsoleRestartDrill {
    $started = Get-Date
    Write-Host '[P2 DRILL] console_restart: restarting console only; PostgreSQL volume is untouched.' -ForegroundColor Cyan
    Invoke-External 'docker' @('compose','restart','console')
    Wait-DashboardHealth
    Save-And-PostDrill 'console_restart' 'passed' $started @{ recovered = $true; volumeDeleted = $false } | Out-Null
}

function Invoke-DatabaseReconnectDrill {
    $started = Get-Date
    Write-Host '[P2 DRILL] database_reconnect: restarting PostgreSQL container without deleting its named volume.' -ForegroundColor Cyan
    Invoke-External 'docker' @('compose','restart','postgres')
    Wait-DashboardHealth
    Save-And-PostDrill 'database_reconnect' 'passed' $started @{ recovered = $true; volumeDeleted = $false } | Out-Null
}

function Invoke-AgentReconnectDrill {
    if ([string]::IsNullOrWhiteSpace($AgentProjectRoot)) { throw 'AgentProjectRoot is required for agent_reconnect.' }
    $project = [IO.Path]::GetFullPath($AgentProjectRoot)
    $exe = Join-Path $project 'target\release\insideer-eye-agent.exe'
    $config = Join-Path $project 'agent-config.json'
    if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw "Agent release binary was not found: $exe" }
    if (-not (Test-Path -LiteralPath $config -PathType Leaf)) { throw "Existing Agent config was not found: $config" }
    $resolvedAgent = Resolve-AgentId
    $before = Read-Scalar "select coalesce(last_heartbeat_at::text,'') from managed_agents where tenant_id='$TenantId' and id='$resolvedAgent';"
    $processes = Get-AgentProcess $project
    if ($processes.Count -eq 0) { throw 'The project Agent is not currently running; reconnect drill refuses to invent a prior connection.' }

    $started = Get-Date
    $processes | Stop-Process -Force
    Start-Sleep -Seconds 3
    $startedProcess = Start-Process -FilePath $exe -ArgumentList @('--config', $config, 'run') -WorkingDirectory $project -PassThru
    $changed = $false
    for ($i = 0; $i -lt 45; $i++) {
        Start-Sleep -Seconds 2
        if ($startedProcess.HasExited) { throw "Agent exited during reconnect drill with code $($startedProcess.ExitCode)." }
        $after = Read-Scalar "select coalesce(last_heartbeat_at::text,'') from managed_agents where tenant_id='$TenantId' and id='$resolvedAgent';"
        if ($after -and $after -ne $before) { $changed = $true; break }
    }
    if (-not $changed) { throw 'Agent heartbeat did not advance after restart.' }
    Save-And-PostDrill 'agent_reconnect' 'passed' $started @{ agentId = $resolvedAgent; heartbeatAdvanced = $true; reenrolled = $false } | Out-Null
}

function Invoke-QueueBacklogDrill {
    if ([string]::IsNullOrWhiteSpace($AgentProjectRoot)) { throw 'AgentProjectRoot is required for queue_backlog.' }
    $project = [IO.Path]::GetFullPath($AgentProjectRoot)
    if ((Get-AgentProcess $project).Count -eq 0) { throw 'The project Agent must be running before the backlog drill.' }
    $resolvedAgent = Resolve-AgentId
    $baseline = [int](Read-Scalar "select queued_telemetry_events from managed_agents where tenant_id='$TenantId' and id='$resolvedAgent';")
    $started = Get-Date
    Write-Host "[P2 DRILL] queue_backlog: stopping console for $OutageSeconds seconds; database volume and Agent identity are untouched." -ForegroundColor Cyan
    Invoke-External 'docker' @('compose','stop','console')
    try { Start-Sleep -Seconds $OutageSeconds }
    finally { Invoke-External 'docker' @('compose','start','console') }
    Wait-DashboardHealth

    $peak = $baseline
    $final = $baseline
    $observedBacklog = $false
    $drained = $false
    for ($i = 0; $i -lt 60; $i++) {
        Start-Sleep -Seconds 2
        $current = [int](Read-Scalar "select queued_telemetry_events from managed_agents where tenant_id='$TenantId' and id='$resolvedAgent';")
        if ($current -gt $peak) { $peak = $current }
        if ($current -gt $baseline) { $observedBacklog = $true }
        $final = $current
        if ($observedBacklog -and $current -le $baseline) { $drained = $true; break }
    }
    if ($observedBacklog -and $drained) {
        Save-And-PostDrill 'queue_backlog' 'passed' $started @{ agentId=$resolvedAgent; baselineQueue=$baseline; peakQueue=$peak; finalQueue=$final; backlogObserved=$true; drained=$true } | Out-Null
    } else {
        Save-And-PostDrill 'queue_backlog' 'aborted' $started @{ agentId=$resolvedAgent; baselineQueue=$baseline; peakQueue=$peak; finalQueue=$final; backlogObserved=$observedBacklog; drained=$drained; reason='No measurable backlog/drain cycle was observed during the bounded outage.' } | Out-Null
        Write-Host '[P2 DRILL] queue_backlog was INCONCLUSIVE, not falsely marked passed.' -ForegroundColor Yellow
    }
}

Push-Location $Root
try {
    Assert-DockerReady
    Wait-DashboardHealth
    $requested = if ($Drill -eq 'all') { @('console_restart','database_reconnect','agent_reconnect','queue_backlog') } else { @($Drill) }
    foreach ($item in $requested) {
        switch ($item) {
            'console_restart' { Invoke-ConsoleRestartDrill }
            'database_reconnect' { Invoke-DatabaseReconnectDrill }
            'agent_reconnect' { Invoke-AgentReconnectDrill }
            'queue_backlog' { Invoke-QueueBacklogDrill }
        }
    }
    Write-Host '[P2 DRILL] Requested recovery drills completed. No docker volume deletion or re-enrollment was performed.' -ForegroundColor Green
}
finally {
    Pop-Location
}
