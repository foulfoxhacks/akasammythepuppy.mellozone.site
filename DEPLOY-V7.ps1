param(
  [string]$RepoDir = "$env:LOCALAPPDATA\Temp\akasammythepuppy-v6-deploy",
  [string]$ZipPath = "$env:USERPROFILE\Downloads\sammy-creator-site-v7.zip"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $RepoDir)) { throw "Repo folder not found: $RepoDir" }
if (-not (Test-Path $ZipPath)) { throw "V7 ZIP not found: $ZipPath" }
if (-not (Test-Path (Join-Path $RepoDir '.git'))) { throw "RepoDir is not a Git repository: $RepoDir" }

$stage = Join-Path $env:TEMP "sammy-creator-v7-stage"
$preserve = Join-Path $env:TEMP "sammy-social-feed-preserve"
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item $preserve -Recurse -Force -ErrorAction SilentlyContinue
New-Item $stage -ItemType Directory | Out-Null
New-Item $preserve -ItemType Directory | Out-Null
Expand-Archive -LiteralPath $ZipPath -DestinationPath $stage -Force
$src = Join-Path $stage 'sammy-big-picture-build-v7'
if (-not (Test-Path (Join-Path $src 'index.html'))) { throw "index.html missing from V7 package" }
if (-not (Test-Path (Join-Path $src 'assets\css\site-v7.css'))) { throw "site-v7.css missing from V7 package" }
if (-not (Test-Path (Join-Path $src 'assets\js\site-v7.js'))) { throw "site-v7.js missing from V7 package" }

Set-Location $RepoDir
git pull --ff-only

# Preserve generated feed/cache and encrypted rotating-token state before replacing the site.
if (Test-Path 'assets\data') { Copy-Item 'assets\data' $preserve -Recurse -Force }
if (Test-Path 'assets\social-cache') { Copy-Item 'assets\social-cache' $preserve -Recurse -Force }

git rm -r --ignore-unmatch .
git clean -fdx
Get-ChildItem -Force $src | Copy-Item -Destination $RepoDir -Recurse -Force

if (Test-Path (Join-Path $preserve 'data')) {
  Remove-Item 'assets\data' -Recurse -Force -ErrorAction SilentlyContinue
  Copy-Item (Join-Path $preserve 'data') 'assets\data' -Recurse -Force
}
if (Test-Path (Join-Path $preserve 'social-cache')) {
  Remove-Item 'assets\social-cache' -Recurse -Force -ErrorAction SilentlyContinue
  Copy-Item (Join-Path $preserve 'social-cache') 'assets\social-cache' -Recurse -Force
}

git add -A
git status --short
git commit -m "Expand creator portfolio, streaming and development sections"
git push origin main

Write-Host ""
Write-Host "V7 pushed. Run the social feed workflow once after GitHub Pages deploys:"
Write-Host 'gh workflow run update-social-feed.yml --repo "foulfoxhacks/akasammythepuppy.mellozone.site"'
