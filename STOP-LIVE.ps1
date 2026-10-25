[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root
& docker compose stop
if ($LASTEXITCODE -ne 0) { throw 'Failed to stop the live services.' }
Write-Host 'Dashboard and PostgreSQL stopped. Data was preserved.' -ForegroundColor Green
