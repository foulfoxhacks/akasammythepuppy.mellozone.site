param(
  [string]$RepoDir = "$env:LOCALAPPDATA\Temp\akasammythepuppy-v6-deploy",
  [string]$ZipPath = "$env:USERPROFILE\Downloads\sammy-creator-site-v8.zip"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $RepoDir)) { throw "Repo folder not found: $RepoDir" }
if (-not (Test-Path $ZipPath)) { throw "V8 ZIP not found: $ZipPath" }
if (-not (Test-Path (Join-Path $RepoDir '.git'))) { throw "RepoDir is not a Git repository: $RepoDir" }

$stage = Join-Path $env:TEMP "sammy-creator-v8-stage"
$preserve = Join-Path $env:TEMP "sammy-social-feed-preserve-v8"
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item $preserve -Recurse -Force -ErrorAction SilentlyContinue
New-Item $stage -ItemType Directory | Out-Null
New-Item $preserve -ItemType Directory | Out-Null

Expand-Archive -LiteralPath $ZipPath -DestinationPath $stage -Force
$src = Join-Path $stage 'sammy-big-picture-build-v8'

# Refuse to touch the repository unless the package is complete.
$required = @(
  'index.html',
  'about.html',
  'work.html',
  'assets\css\site-v8.css',
  'assets\js\site-v8.js',
  'assets\images\site-logo-96.webp',
  'assets\images\site-logo-512.webp',
  'assets\images\social-card-v8.jpg'
)
foreach ($item in $required) {
  if (-not (Test-Path (Join-Path $src $item))) { throw "V8 package missing required file: $item" }
}

Set-Location $RepoDir
git pull --ff-only

# Preserve generated social content and encrypted rotating-token state.
if (Test-Path 'assets\data') { Copy-Item 'assets\data' $preserve -Recurse -Force }
if (Test-Path 'assets\social-cache') { Copy-Item 'assets\social-cache' $preserve -Recurse -Force }

# Replace tracked site files only after all validation above has passed.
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

if (git diff --cached --quiet) {
  Write-Host "No V8 changes to commit."
  exit 0
}

git commit -m "Expand About story and refresh site-wide creator identity"
git push origin main

Write-Host ""
Write-Host "V8 pushed successfully."
Write-Host "The existing generated social feed and encrypted token state were preserved."
Write-Host ""
Write-Host 'Optional feed refresh:'
Write-Host 'gh workflow run update-social-feed.yml --repo "foulfoxhacks/akasammythepuppy.mellozone.site"'
