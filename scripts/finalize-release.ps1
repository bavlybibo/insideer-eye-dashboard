[CmdletBinding()]
param([string]$Destination)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$Package = Get-Content (Join-Path $ProjectRoot 'package.json') -Raw | ConvertFrom-Json
$Version = [string]$Package.version
if (-not $Destination) { $Destination = Join-Path (Split-Path $ProjectRoot -Parent) "insideer-eye-$Version.zip" }

& (Join-Path $ProjectRoot 'VERIFY-INSIDEER-EYE.ps1') -NoCache

$stageRoot = Join-Path $env:TEMP ("insideer-eye-release-" + [guid]::NewGuid().ToString('N'))
$stageProject = Join-Path $stageRoot 'insideer-eye'
New-Item -ItemType Directory -Path $stageProject -Force | Out-Null
try {
    $excludeDirs = @('.git', '.github', '.next', 'node_modules', 'coverage', 'test-results', 'playwright-report', '_diagnostics', '_verification', 'target')
    $excludeFiles = @('.env', 'app.env', 'runtime.env', 'migration.env', '.setup-complete')
    $sourceRoot = (Resolve-Path $ProjectRoot).Path
    Get-ChildItem $ProjectRoot -Recurse -Force | ForEach-Object {
        $relative = $_.FullName.Substring($sourceRoot.Length).TrimStart('\\')
        if (-not $relative) { return }
        $parts = $relative -split '[\\/]'
        if ($parts | Where-Object { $excludeDirs -contains $_ }) { return }
        if ($excludeFiles -contains $_.Name -or $_.Extension -in @('.log', '.zip', '.tsbuildinfo')) { return }
        $target = Join-Path $stageProject $relative
        if ($_.PSIsContainer) { New-Item -ItemType Directory -Path $target -Force | Out-Null }
        else {
            New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
            Copy-Item $_.FullName $target -Force
        }
    }
    Remove-Item $Destination -Force -ErrorAction SilentlyContinue
    Compress-Archive -Path $stageProject -DestinationPath $Destination -CompressionLevel Optimal
} finally {
    Remove-Item $stageRoot -Recurse -Force -ErrorAction SilentlyContinue
}
if (-not (Test-Path $Destination)) { throw 'Release archive creation failed.' }
Write-Host "Verified release created: $Destination" -ForegroundColor Green
