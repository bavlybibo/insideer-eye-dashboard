$ErrorActionPreference = "Stop"

if (-not (Test-Path "package-lock.json")) {
  throw "package-lock.json is required for R10 reproducible installs. Run 'npm run lockfile:bootstrap' once from a trusted registry-connected environment, review it, and commit it."
}

$nodeVersion = (& node --version).Trim()
$npmVersion = (& npm --version).Trim()
if ($nodeVersion -ne "v22.16.0" -or $npmVersion -ne "10.9.2") {
  throw "Expected Node v22.16.0 + npm 10.9.2; found $nodeVersion + $npmVersion."
}

npm ci --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run lockfile:check
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if (-not (Test-Path ".env.local")) {
  Copy-Item ".env.example" ".env.local"
  Write-Host "Created .env.local from .env.example"
}

npm run ci:source
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run dev
