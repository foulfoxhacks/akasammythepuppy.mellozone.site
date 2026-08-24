param(
  [string]$RepoDir = "$env:LOCALAPPDATA\Temp\akasammythepuppy-v6-deploy",
  [string]$ZipPath = "$env:USERPROFILE\Downloads\sammy-creator-site-v11.zip"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $RepoDir)) { throw "Repo folder not found: $RepoDir" }
if (-not (Test-Path $ZipPath)) { throw "V11 ZIP not found: $ZipPath" }
if (-not (Test-Path (Join-Path $RepoDir '.git'))) { throw "RepoDir is not a Git repository: $RepoDir" }

$stage = Join-Path $env:TEMP "sammy-creator-v11-stage"
$preserve = Join-Path $env:TEMP "sammy-generated-content-preserve-v11"
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item $preserve -Recurse -Force -ErrorAction SilentlyContinue
New-Item $stage -ItemType Directory | Out-Null
New-Item $preserve -ItemType Directory | Out-Null

Expand-Archive -LiteralPath $ZipPath -DestinationPath $stage -Force
$src = Join-Path $stage 'sammy-big-picture-build-v11'

# Refuse to touch the repository unless the package is complete.
$required = @(
  'index.html',
  'about.html',
  'community.html',
  'work.html',
  'schedule.html',
  'connect.html',
  'sitemap.xml',
  'assets\css\site-v11.css',
  'assets\js\site-v11.js',
  'assets\data\mellozone-blog.json',
  'tools\poll-mellozone-blog.mjs',
  '.github\workflows\update-community-feed.yml',
  'assets\images\site-logo-96.webp'
)
foreach ($item in $required) {
  if (-not (Test-Path (Join-Path $src $item))) { throw "V11 package missing required file: $item" }
}
if (Test-Path (Join-Path $src 'story.html')) { throw "V11 package unexpectedly contains story.html. Aborting." }
if ((Get-Content (Join-Path $src 'sitemap.xml') -Raw) -match 'story\.html') { throw "V11 sitemap still references story.html. Aborting." }

Set-Location $RepoDir
git pull --ff-only
if ($LASTEXITCODE -ne 0) { throw "git pull failed." }

# Preserve generated caches and encrypted rotating-token state from the live repo.
if (Test-Path 'assets\data') { Copy-Item 'assets\data' $preserve -Recurse -Force }
if (Test-Path 'assets\social-cache') { Copy-Item 'assets\social-cache' $preserve -Recurse -Force }
if (Test-Path 'assets\community-cache') { Copy-Item 'assets\community-cache' $preserve -Recurse -Force }

# Replace tracked site files only after validation has passed.
git rm -r --ignore-unmatch .
git clean -fdx
Get-ChildItem -Force $src | Copy-Item -Destination $RepoDir -Recurse -Force

# Merge generated state back over packaged starter caches.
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

# Story is deliberately retired. Confirm the live worktree did not retain it.
if (Test-Path 'story.html') { throw "story.html survived replacement unexpectedly. Aborting before commit." }
if ((Get-Content 'sitemap.xml' -Raw) -match 'story\.html') { throw "sitemap.xml still contains story.html. Aborting before commit." }

python tools/audit.py
if ($LASTEXITCODE -ne 0) { throw "Static site audit failed." }

git add -A
git status --short

git diff --cached --quiet
if ($LASTEXITCODE -eq 0) {
  Write-Host "No V11 changes to commit."
  exit 0
}

git commit -m "Merge Story into About and retire Story route"
if ($LASTEXITCODE -ne 0) { throw "git commit failed." }
git push origin main
if ($LASTEXITCODE -ne 0) { throw "git push failed." }

Write-Host ""
Write-Host "V11 pushed successfully."
Write-Host "About is now the single canonical personal story page."
Write-Host "story.html was fully removed with no redirect."
Write-Host "Existing social, token, and community feed caches were preserved when present."
