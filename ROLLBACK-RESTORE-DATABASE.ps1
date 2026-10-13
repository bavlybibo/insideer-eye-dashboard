[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][ValidatePattern('^insideer_eye_pre_restore_[0-9]{14}$')][string]$RollbackDatabase,
    [string]$ProjectRoot = (Get-Location).Path,
    [switch]$ConfirmRollback
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (-not $ConfirmRollback) {
    throw 'Rollback replaces the active database name. Re-run with -ConfirmRollback after verifying the retained rollback database.'
}

$Root = [IO.Path]::GetFullPath($ProjectRoot)
Push-Location $Root
try {
    $exists = (& docker compose exec -T postgres psql -U insideer -d postgres -Atc "select count(*) from pg_database where datname='$RollbackDatabase';" | Select-Object -First 1).Trim()
    if ([int]$exists -ne 1) { throw "Rollback database was not found: $RollbackDatabase" }

    $failed = 'insideer_eye_failed_' + (Get-Date -Format 'yyyyMMddHHmmss')
    & docker compose stop console scheduler | Out-Null
    try {
        $sql = "select pg_terminate_backend(pid) from pg_stat_activity where datname in ('insideer_eye','$RollbackDatabase') and pid<>pg_backend_pid(); alter database insideer_eye rename to $failed; alter database $RollbackDatabase rename to insideer_eye;"
        & docker compose exec -T postgres psql -U insideer -d postgres -v ON_ERROR_STOP=1 -c $sql
        if ($LASTEXITCODE -ne 0) { throw 'Rollback database promotion failed.' }
    }
    finally {
        & docker compose start console scheduler | Out-Null
    }

    Write-Host "[0.55 RESTORE ROLLBACK] PASS. Previous failed active database retained as: $failed" -ForegroundColor Green
}
finally {
    Pop-Location
}
