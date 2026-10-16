[CmdletBinding()]
param(
    [int]$LogTail = 400
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Diagnostics = Join-Path $Root '_diagnostics'
$stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
$runId = "dashboard-diag-$stamp-$([guid]::NewGuid().ToString('N').Substring(0,8))"
$stage = Join-Path $env:TEMP $runId
$archive = Join-Path $Root "$runId.zip"
$Utf8NoBom=New-Object System.Text.UTF8Encoding($false)

function Redact([string]$Text) {
    if($null -eq $Text){ return '' }
    $Text=[regex]::Replace($Text,'(?is)-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----.*?-----END [A-Z0-9 ]*PRIVATE KEY-----','<redacted-private-key>')
    $Text=[regex]::Replace($Text,'(?im)(Authorization\s*:\s*Bearer\s+)[^\s]+','$1<redacted>')
    $Text=[regex]::Replace($Text,'(?im)(["'']?(?:secret|token|password|passwd|clientSecret|apiKey|cookie|sessionSecret|privateKey|databaseUrl|connectionString)["'']?\s*[:=]\s*)(?:"[^"]*"|''[^'']*''|[^\s,}]+)','$1<redacted>')
    $Text=[regex]::Replace($Text,'(?i)(postgres(?:ql)?|mysql|redis|https?)://([^/@:\s]+):([^/@\s]+)@','$1://<redacted>:<redacted>@')
    $Text=[regex]::Replace($Text,'(?im)^([A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|PRIVATE_KEY|DATABASE_URL|RUNTIME_URL|COOKIE)[A-Z0-9_]*\s*=).*$','$1<redacted>')
    $Text=[regex]::Replace($Text,'(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}(?![A-Za-z0-9_-])','<redacted-jwt>')
    return $Text
}
function WriteSafeText([string]$Text,[string]$Path){ [IO.File]::WriteAllText($Path,(Redact $Text),$Utf8NoBom) }
function AssertSafe([string]$Directory){
    $patterns=@('(?is)-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----','(?im)Authorization\s*:\s*Bearer\s+(?!<redacted>)[^\s]+','(?im)["'']?(secret|token|password|passwd|clientSecret|apiKey|cookie|sessionSecret|privateKey|databaseUrl|connectionString)["'']?\s*[:=]\s*(?!<redacted>)[^\s,}]{8,}','(?i)(postgres(?:ql)?|mysql|redis)://[^/@:\s]+:[^/@\s]+@','(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}(?![A-Za-z0-9_-])')
    foreach($file in Get-ChildItem -LiteralPath $Directory -File -Recurse){
        if($file.Extension -notin @('.txt','.log','.json','.md')){continue}
        $text=[IO.File]::ReadAllText($file.FullName)
        foreach($p in $patterns){if($text -match $p){throw "Diagnostics secret scan rejected $($file.FullName)"}}
    }
}
New-Item -ItemType Directory -Path $stage -Force | Out-Null
New-Item -ItemType Directory -Path $Diagnostics -Force | Out-Null
try {
    $pkg=Get-Content (Join-Path $Root 'package.json') -Raw | ConvertFrom-Json
    @{schemaVersion='insideer-eye-dashboard-diagnostics-v2';runId=$runId;generatedAt=(Get-Date).ToUniversalTime().ToString('o');appVersion=$pkg.version;privacyBoundary=@{environmentValues=$false;credentials=$false;privateKeys=$false;requestBodies=$false}} | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $stage 'summary.json') -Encoding utf8
    Get-ComputerInfo -Property WindowsProductName,WindowsVersion,OsBuildNumber,OsArchitecture -ErrorAction SilentlyContinue | Format-List | Out-String | ForEach-Object { WriteSafeText $_ (Join-Path $stage 'windows.txt') }
    if(Get-Command node -ErrorAction SilentlyContinue){ WriteSafeText ((& node --version 2>&1 | Out-String)) (Join-Path $stage 'node-version.txt') }
    if(Get-Command npm -ErrorAction SilentlyContinue){ WriteSafeText ((& npm --version 2>&1 | Out-String)) (Join-Path $stage 'npm-version.txt') }
    if(Get-Command docker -ErrorAction SilentlyContinue){
        WriteSafeText ((& docker version 2>&1 | Out-String)) (Join-Path $stage 'docker-version.txt')
        try {
            Push-Location $Root
            WriteSafeText ((& docker compose ps 2>&1 | Out-String)) (Join-Path $stage 'compose-ps.txt')
            WriteSafeText ((& docker compose logs --no-color --tail $LogTail postgres console 2>&1 | Out-String)) (Join-Path $stage 'compose-logs-redacted.txt')
        } catch { WriteSafeText $_.Exception.Message (Join-Path $stage 'docker-error.txt') } finally { Pop-Location }
    }
    $envFiles=@('.env','deployment\runtime.env','deployment\migration.env')
    $states=@()
    foreach($rel in $envFiles){
        $p=Join-Path $Root $rel; $keys=@()
        if(Test-Path -LiteralPath $p){
            foreach($line in Get-Content -LiteralPath $p -ErrorAction SilentlyContinue){ if($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*='){ $keys += $Matches[1] } }
        }
        $states += [ordered]@{path=$rel;present=(Test-Path -LiteralPath $p);definedKeys=@($keys|Sort-Object -Unique)}
    }
    $states | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $stage 'configuration-presence.json') -Encoding utf8
    if(Test-Path $Diagnostics){ foreach($log in Get-ChildItem $Diagnostics -Filter '*.log' -File -ErrorAction SilentlyContinue){ WriteSafeText ([IO.File]::ReadAllText($log.FullName)) (Join-Path $stage $log.Name) } }
    AssertSafe $stage
    $manifest=@(); foreach($file in Get-ChildItem $stage -File -Recurse | Sort-Object FullName){$manifest += [ordered]@{path=$file.FullName.Substring($stage.Length+1).Replace('\\','/');size=$file.Length;sha256=(Get-FileHash $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()}}
    @{schemaVersion='insideer-eye-dashboard-diagnostics-manifest-v1';runId=$runId;files=$manifest}|ConvertTo-Json -Depth 16|Set-Content (Join-Path $stage 'MANIFEST.json') -Encoding utf8
    AssertSafe $stage
    Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $archive -Force
    $hash=(Get-FileHash $archive -Algorithm SHA256).Hash.ToLowerInvariant(); "$hash  $([IO.Path]::GetFileName($archive))" | Set-Content "$archive.sha256" -Encoding ascii
} finally { Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue }
Write-Host "Redacted diagnostics created: $archive" -ForegroundColor Green
