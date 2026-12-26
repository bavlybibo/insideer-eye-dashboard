[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$GuestAddress,
    [Parameter(Mandatory)][ValidatePattern('^[a-z_][a-z0-9_-]*$')][string]$GuestUser,
    [Parameter(Mandatory)][string]$KnownHostsFile,
    [Parameter(Mandatory)][ValidatePattern('^SHA256:[A-Za-z0-9+/]{43}$')][string]$ExpectedHostKeyFingerprint,
    [Parameter(Mandatory)][string]$PublicIdentityFile,
    [Parameter(Mandatory)][string]$IdentityAgent,
    [ValidateRange(1024,65535)][int]$BackendPort = 3162,
    [ValidateRange(1024,65535)][int]$GuestLoopbackPort = 3162,
    [string]$SshExecutable = 'ssh.exe',
    [switch]$ValidateOnly
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$address = [Net.IPAddress]::Parse($GuestAddress)
$bytes = $address.GetAddressBytes()
if ($address.ToString() -cne $GuestAddress -or $bytes.Length -ne 4 -or -not ($bytes[0] -eq 10 -or ($bytes[0] -eq 172 -and $bytes[1] -ge 16 -and $bytes[1] -le 31) -or ($bytes[0] -eq 192 -and $bytes[1] -eq 168))) {
    throw 'This development channel requires an explicit private IPv4 guest address.'
}
$ssh = (Get-Command $SshExecutable -CommandType Application -ErrorAction Stop).Source
$keygen = Join-Path (Split-Path -Parent $ssh) 'ssh-keygen.exe'
foreach ($file in @($KnownHostsFile, $PublicIdentityFile, $keygen)) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Required public input/tool is missing: $file" }
}
if ([IO.Path]::GetExtension($PublicIdentityFile) -cne '.pub') { throw 'Select an agent-loaded identity through its public .pub file; no private key is read.' }
$publicKey = [IO.File]::ReadAllText($PublicIdentityFile).Trim()
if ($publicKey -cnotmatch '^(ssh-ed25519|ecdsa-sha2-nistp256|ssh-rsa) [A-Za-z0-9+/]+={0,2}(?: [^\r\n]*)?$') { throw 'A single public SSH identity is required; private keys and multiple records are rejected.' }
& $keygen -lf $PublicIdentityFile -E sha256 *> $null
if ($LASTEXITCODE -ne 0) { throw 'Public SSH identity is malformed.' }
foreach ($value in @($KnownHostsFile, $IdentityAgent)) {
    if ($value.Contains('"') -or $value.Contains("`n") -or $value.Contains("`r")) { throw 'SSH option paths cannot contain quotes or line breaks.' }
}
$knownHostsOption = 'UserKnownHostsFile="' + ([IO.Path]::GetFullPath($KnownHostsFile).Replace('\','/')) + '"'
$identityAgentOption = 'IdentityAgent="' + $IdentityAgent.Replace('\','/') + '"'
$records = @([IO.File]::ReadAllLines($KnownHostsFile) | Where-Object { $_.Trim() -and -not $_.TrimStart().StartsWith('#') })
if ($records.Count -ne 1 -or $records[0] -cnotmatch '^\S+ ssh-ed25519 [A-Za-z0-9+/]+={0,2}(?: .*)?$') { throw 'A dedicated single ED25519 host-key record is required.' }
$found = @(& $keygen -F $GuestAddress -f $KnownHostsFile 2>$null)
if ($LASTEXITCODE -ne 0 -or -not @($found | Where-Object { $_ -and -not $_.StartsWith('#') }).Count) { throw 'Pinned host record does not match the guest address.' }
$fingerprint = @(& $keygen -lf $KnownHostsFile -E sha256 2>$null)
if ($LASTEXITCODE -ne 0 -or $fingerprint.Count -ne 1 -or ($fingerprint[0] -split '\s+')[1] -cne $ExpectedHostKeyFingerprint) { throw 'Independent SSH host fingerprint mismatch.' }
if ($GuestLoopbackPort -ne $BackendPort) { throw 'Use the same loopback port on both endpoints to preserve the signed enrollment/control-plane origin.' }
$forward = "127.0.0.1:${GuestLoopbackPort}:127.0.0.1:${BackendPort}"
$arguments = @('-F','none','-4','-N','-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes',
    '-o',$knownHostsOption,'-o','GlobalKnownHostsFile=none','-o','HostKeyAlgorithms=ssh-ed25519',
    '-o','IdentitiesOnly=yes','-i',$PublicIdentityFile,'-o',$identityAgentOption,'-o','ForwardAgent=no',
    '-o','ForwardX11=no','-o','ExitOnForwardFailure=yes','-o','ConnectTimeout=10','-o','ServerAliveInterval=15',
    '-o','ServerAliveCountMax=2','-R',$forward,"${GuestUser}@${GuestAddress}")
if ($ValidateOnly) {
    [pscustomobject]@{ operation='OpenSSH remote loopback channel'; guest=$GuestAddress; forwarding=$forward; hostKeyVerified=$true; activation=$false; privateKeyRead=$false }
    return
}
Write-Host "Opening authenticated development channel: guest loopback $GuestLoopbackPort to host loopback $BackendPort. Ctrl+C closes it."
& $ssh @arguments
$code = $LASTEXITCODE
if ($code -ne 0) { throw "OpenSSH channel ended with native exit code $code. No reconnect was attempted." }
