param(
  [string]$RepoDir = "$env:LOCALAPPDATA\Temp\akasammythepuppy-v6-deploy",
  [string]$ZipPath = "$env:USERPROFILE\Downloads\sammy-creator-site-v10.zip"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $RepoDir)) { throw "Repo folder not found: $RepoDir" }
if (-not (Test-Path $ZipPath)) { throw "V9 ZIP not found: $ZipPath" }
if (-not (Test-Path (Join-Path $RepoDir '.git'))) { throw "RepoDir is not a Git repository: $RepoDir" }

$stage = Join-Path $env:TEMP "sammy-creator-v10-stage"
$preserve = Join-Path $env:TEMP "sammy-generated-content-preserve-v10"
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item $preserve -Recurse -Force -ErrorAction SilentlyContinue
New-Item $stage -ItemType Directory | Out-Null
New-Item $preserve -ItemType Directory | Out-Null

Expand-Archive -LiteralPath $ZipPath -DestinationPath $stage -Force
$src = Join-Path $stage 'sammy-big-picture-build-v10'

# Refuse to touch the repository unless the package is complete.
$required = @(
  'index.html',
  'about.html',
  'community.html',
  'work.html',
  'assets\css\site-v10.css',
  'assets\js\site-v10.js',
  'assets\data\mellozone-blog.json',
  'tools\poll-mellozone-blog.mjs',
  '.github\workflows\update-community-feed.yml',
  'assets\images\site-logo-96.webp'
)
foreach ($item in $required) {
  if (-not (Test-Path (Join-Path $src $item))) { throw "V10 package missing required file: $item" }
}

Set-Location $RepoDir
git pull --ff-only
if ($LASTEXITCODE -ne 0) { throw "git pull failed." }

# Preserve generated caches and encrypted rotating-token state from the live repo.
if (Test-Path 'assets\data') { Copy-Item 'assets\data' $preserve -Recurse -Force }
if (Test-Path 'assets\social-cache') { Copy-Item 'assets\social-cache' $preserve -Recurse -Force }
if (Test-Path 'assets\community-cache') { Copy-Item 'assets\community-cache' $preserve -Recurse -Force }

# Replace tracked site files only after all validation above has passed.
git rm -r --ignore-unmatch .
git clean -fdx
Get-ChildItem -Force $src | Copy-Item -Destination $RepoDir -Recurse -Force

# Merge generated state back over the packaged starter caches. This preserves
# live social/token data while still allowing V10 to introduce new cache files.
if (Test-Path (Join-Path $preserve 'data')) {
  New-Item 'assets\data' -ItemType Directory -Force | Out-Null
  Get-ChildItem -Force -Path (Join-Path $preserve 'data') | Copy-Item -Destination 'assets\data' -Recurse -Force
}
if (Test-Path (Join-Path $preserve 'social-cache')) {
  New-Item 'assets\social-cache' -ItemType Directory -Force | Out-Null
  Get-ChildItem -Force -Path (Join-Path $preserve 'social-cache') | Copy-Item -Destination 'assets\social-cache' -Recurse -Force
}
if (Test-Path (Join-Path $preserve 'community-cache')) {
  New-Item 'assets\community-cache' -ItemType Directory -Force | Out-Null
  Get-ChildItem -Force -Path (Join-Path $preserve 'community-cache') | Copy-Item -Destination 'assets\community-cache' -Recurse -Force
}

git add -A
git status --short

git diff --cached --quiet
if ($LASTEXITCODE -eq 0) {
  Write-Host "No V10 changes to commit."
  exit 0
}

git commit -m "Redesign community page and add live Discord presence"
if ($LASTEXITCODE -ne 0) { throw "git commit failed." }
git push origin main
if ($LASTEXITCODE -ne 0) { throw "git push failed." }

Write-Host ""
Write-Host "V10 pushed successfully."
Write-Host "Existing social, token, and community feed caches were preserved when present."
Write-Host ""
Write-Host 'Run the community feed now:'
Write-Host 'gh workflow run update-community-feed.yml --repo "foulfoxhacks/akasammythepuppy.mellozone.site"'
