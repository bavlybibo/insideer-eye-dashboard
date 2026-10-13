[CmdletBinding()]
param(
    [ValidateRange(1, 10080)][int]$DurationMinutes = 60,
    [ValidateRange(10, 300)][int]$IntervalSeconds = 30,
    [string]$BaseUrl = 'http://127.0.0.1:3000',
    [string]$HarnessToken = '',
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

function Get-P95([double[]]$Values) {
    if ($Values.Count -eq 0) { return 0 }
    $ordered = @($Values | Sort-Object)
    $index = [Math]::Max(0, [Math]::Ceiling($ordered.Count * 0.95) - 1)
    return [int][Math]::Round($ordered[[int]$index])
}

function Record-GaEvidence([hashtable]$Report) {
    $token = $HarnessToken
    if ([string]::IsNullOrWhiteSpace($token)) { $token = Read-AppEnvValue 'GA_HARNESS_TOKEN' }
    if ($token.Length -lt 24) {
        Write-Host '[P2 SCALE] GA_HARNESS_TOKEN is not configured; local evidence was retained but not posted.' -ForegroundColor Yellow
        return
    }
    $body = @{
        kind = 'scale'
        scope = @{ tenantId = $TenantId; organizationId = $OrganizationId; environmentId = $EnvironmentId }
        actorId = 'ga-scale-harness'
        state = $Report.state
        durationSeconds = $Report.durationSeconds
        sampleCount = $Report.sampleCount
        failureCount = $Report.failureCount
        p95HealthMs = $Report.p95HealthMs
        maxQueueDepth = $Report.maxQueueDepth
        startedAt = $Report.startedAt
        finishedAt = $Report.finishedAt
        evidence = @{
            baseUrl = $BaseUrl
            intervalSeconds = $IntervalSeconds
            healthFailures = $Report.failureCount
            release = '0.51.0-soc-ux-consolidation'
        }
    } | ConvertTo-Json -Depth 6
    Invoke-RestMethod -Uri "$BaseUrl/api/internal/ga/evidence" -Method Post -Headers @{ Authorization = "Bearer $token" } -ContentType 'application/json' -Body $body -TimeoutSec 15 | Out-Null
    Write-Host '[P2 SCALE] Evidence receipt stored in the Dashboard.' -ForegroundColor Green
}

Push-Location $Root
try {
    Assert-DockerReady
    $started = Get-Date
    $deadline = $started.AddMinutes($DurationMinutes)
    $latencies = New-Object System.Collections.Generic.List[double]
    $failureCount = 0
    $maxQueueDepth = 0
    $sampleCount = 0

    Write-Host "[P2 SCALE] Safe read-only soak started for $DurationMinutes minute(s); interval $IntervalSeconds second(s)." -ForegroundColor Cyan
    while ((Get-Date) -lt $deadline) {
        $sampleCount++
        $watch = [Diagnostics.Stopwatch]::StartNew()
        try {
            $health = Invoke-RestMethod -Uri "$BaseUrl/api/health/ready" -Method Get -TimeoutSec 10
            $watch.Stop()
            if ($health.status -ne 'ok' -or $health.database -ne 'ok') { throw 'Health endpoint reported degraded state.' }
            $latencies.Add($watch.Elapsed.TotalMilliseconds)
        } catch {
            $watch.Stop()
            $failureCount++
            Write-Host "[P2 SCALE] sample $sampleCount health failure: $($_.Exception.Message)" -ForegroundColor Yellow
        }

        try {
            $queue = [int](Read-Scalar 'select coalesce(max(queued_telemetry_events),0) from managed_agents;')
            if ($queue -gt $maxQueueDepth) { $maxQueueDepth = $queue }
        } catch {
            $failureCount++
            Write-Host "[P2 SCALE] sample $sampleCount queue read failure: $($_.Exception.Message)" -ForegroundColor Yellow
        }
        if ((Get-Date).AddSeconds($IntervalSeconds) -lt $deadline) { Start-Sleep -Seconds $IntervalSeconds }
    }

    $finished = Get-Date
    $report = @{
        state = $(if ($failureCount -eq 0) { 'passed' } else { 'failed' })
        durationSeconds = [int][Math]::Round(($finished - $started).TotalSeconds)
        sampleCount = $sampleCount
        failureCount = $failureCount
        p95HealthMs = Get-P95 @($latencies)
        maxQueueDepth = $maxQueueDepth
        startedAt = $started.ToUniversalTime().ToString('o')
        finishedAt = $finished.ToUniversalTime().ToString('o')
    }
    $stamp = $finished.ToString('yyyyMMdd-HHmmss')
    $path = Join-Path $DiagnosticsRoot "p2-scale-soak-$stamp.json"
    $report | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $path -Encoding UTF8
    Record-GaEvidence $report

    Write-Host "[P2 SCALE] Report: $path" -ForegroundColor Green
    Write-Host "[P2 SCALE] state=$($report.state) samples=$sampleCount failures=$failureCount p95=$($report.p95HealthMs)ms maxQueue=$maxQueueDepth"
    if ($failureCount -gt 0) { throw "P2 scale/soak completed with $failureCount failure(s)." }
}
finally {
    Pop-Location
}
