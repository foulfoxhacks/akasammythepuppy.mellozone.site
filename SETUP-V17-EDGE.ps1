param(
  [string]$EdgeDir = "$PSScriptRoot\edge"
)
$ErrorActionPreference = "Stop"
if (-not (Test-Path (Join-Path $EdgeDir 'wrangler.toml'))) { throw "edge/wrangler.toml not found: $EdgeDir" }
Set-Location $EdgeDir
Write-Host "Installing/using Wrangler..."
npm.cmd install
if ($LASTEXITCODE -ne 0) { throw "npm install failed." }
Write-Host ""
Write-Host "If Wrangler asks you to authenticate, complete the Cloudflare login flow."
npx.cmd wrangler whoami
if ($LASTEXITCODE -ne 0) { npx.cmd wrangler login }
Write-Host ""
$secret = Read-Host "Paste Meta Conversions API access token" -AsSecureString
$cred = New-Object System.Management.Automation.PSCredential("meta", $secret)
$plain = $cred.GetNetworkCredential().Password
if ([string]::IsNullOrWhiteSpace($plain)) { throw "Meta CAPI token was empty." }
$plain | npx.cmd wrangler secret put META_CAPI_ACCESS_TOKEN
$plain = $null
Write-Host ""
Write-Host "Optional: set a Meta Test Events code before validation with:"
Write-Host '  "TEST123" | npx wrangler secret put META_TEST_EVENT_CODE'
Write-Host "Remove it after validation with: npx wrangler secret delete META_TEST_EVENT_CODE"
Write-Host ""
npx.cmd wrangler deploy
if ($LASTEXITCODE -ne 0) { throw "Worker deploy failed." }
Write-Host ""
Write-Host "V17 edge worker deployed."
Write-Host "The Meta token is stored as a Cloudflare Worker secret and is not in the site files."
