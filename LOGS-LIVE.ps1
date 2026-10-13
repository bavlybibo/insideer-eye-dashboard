[CmdletBinding()]
param(
    [ValidateSet('All', 'Dashboard', 'Database')]
    [string]$Service = 'All',
    [int]$Tail = 200,
    [switch]$Follow
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker CLI is required.' }
$services = switch ($Service) {
    'Dashboard' { @('console') }
    'Database' { @('postgres') }
    default { @('postgres', 'console') }
}
$arguments = @('compose', 'logs', '--no-color', '--tail', [string]$Tail)
if ($Follow) { $arguments += '--follow' }
$arguments += $services
& docker @arguments
