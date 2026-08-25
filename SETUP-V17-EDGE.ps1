param(
  [string]$RepoRoot = $PSScriptRoot
)

$ErrorActionPreference = "Stop"
$ExpectedWorkerName = "akasammythepuppy-mellozone-site"
$ConfigPath = Join-Path $RepoRoot "wrangler.jsonc"

if (-not (Test-Path -LiteralPath $ConfigPath)) {
  throw "Production Wrangler config not found: $ConfigPath"
}

$config = Get-Content -LiteralPath $ConfigPath -Raw | ConvertFrom-Json
if ($config.name -ne $ExpectedWorkerName) {
  throw "Refusing to continue: expected Worker '$ExpectedWorkerName', found '$($config.name)'."
}
if ($config.workers_dev -ne $false) {
  throw "Refusing to continue: workers_dev must remain false for the production Worker."
}
if ($config.assets.binding -ne "ASSETS") {
  throw "Refusing to continue: the production ASSETS binding is missing."
}
if (Test-Path -LiteralPath (Join-Path $RepoRoot "edge\wrangler.toml")) {
  throw "Refusing to continue while a second edge/wrangler.toml config exists."
}

Set-Location $RepoRoot
Write-Host "If Wrangler asks you to authenticate, complete the Cloudflare login flow."
npx.cmd wrangler whoami
if ($LASTEXITCODE -ne 0) { npx.cmd wrangler login }

Write-Host "Setting META_CAPI_ACCESS_TOKEN on $ExpectedWorkerName. Wrangler will prompt without echoing the token."
npx.cmd wrangler secret put META_CAPI_ACCESS_TOKEN --config $ConfigPath
if ($LASTEXITCODE -ne 0) { throw "Secret update failed." }

Write-Host "Running a production-config dry run before deployment."
npx.cmd wrangler deploy --dry-run --config $ConfigPath
if ($LASTEXITCODE -ne 0) { throw "Worker dry run failed." }

Write-Host "Deploying the existing production Worker $ExpectedWorkerName."
npx.cmd wrangler deploy --config $ConfigPath
if ($LASTEXITCODE -ne 0) { throw "Worker deploy failed." }

Write-Host "Production Worker deployed. The Meta token remains a Worker secret."
