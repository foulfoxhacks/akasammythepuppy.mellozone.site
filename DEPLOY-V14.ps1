param(
  [string]$RepoDir = "$env:LOCALAPPDATA\Temp\akasammythepuppy-v6-deploy",
  [string]$ZipPath = "$env:USERPROFILE\Downloads\sammy-creator-site-v14.zip"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $RepoDir)) { throw "Repo folder not found: $RepoDir" }
if (-not (Test-Path $ZipPath)) { throw "V14 ZIP not found: $ZipPath" }
if (-not (Test-Path (Join-Path $RepoDir '.git'))) { throw "RepoDir is not a Git repository: $RepoDir" }

$stage = Join-Path $env:TEMP "sammy-creator-v14-stage"
$preserve = Join-Path $env:TEMP "sammy-generated-content-preserve-v14"
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item $preserve -Recurse -Force -ErrorAction SilentlyContinue
New-Item $stage -ItemType Directory | Out-Null
New-Item $preserve -ItemType Directory | Out-Null

Expand-Archive -LiteralPath $ZipPath -DestinationPath $stage -Force
$src = Join-Path $stage 'sammy-big-picture-build-v14'

$required = @(
  'index.html', 'about.html', 'community.html', 'work.html', 'schedule.html', 'connect.html',
  'index.md', 'about.md', 'community.md', 'work.md', 'schedule.md', 'connect.md', 'llms.txt',
  'sitemap.xml', 'assets\css\site-v14.css', 'assets\js\site-v14.js',
  'assets\data\mellozone-blog.json', 'tools\poll-mellozone-blog.mjs',
  '.github\workflows\update-community-feed.yml', 'assets\images\site-logo-96.webp'
)
foreach ($item in $required) {
  if (-not (Test-Path (Join-Path $src $item))) { throw "V14 package missing required file: $item" }
}
if (Test-Path (Join-Path $src 'story.html')) { throw "V14 package unexpectedly contains story.html. Aborting." }

$legacyPattern = 'linktr\.ee|beacons\.ai|xitscutiesammyx|site-v1[23]\.(?:css|js)'
$legacyHits = Get-ChildItem $src -Recurse -File | Where-Object {
  $_.Extension -in '.html','.txt','.md','.json','.xml','.js','.mjs','.css','.yml','.yaml'
} | Select-String -Pattern $legacyPattern
if ($legacyHits) {
  $legacyHits | Format-Table Path,LineNumber,Line -AutoSize
  throw "V14 contains retired creator-link or stale asset references. Aborting."
}

# Lightweight preflight checks for the exact V14 discovery contract.
$llms = Get-Content (Join-Path $src 'llms.txt') -Raw
if ($llms -notmatch '(?m)^#\s+Sammy') { throw 'llms.txt is missing the required H1.' }
if ($llms -notmatch '(?m)^>\s+') { throw 'llms.txt is missing the summary blockquote.' }
if ($llms -notmatch '\[About Sammy\]\(https://akasammythepuppy\.mellozone\.site/about\.md\)') { throw 'llms.txt is missing the About Markdown link.' }

$sitemap = Get-Content (Join-Path $src 'sitemap.xml') -Raw
foreach ($tag in @('<lastmod>','<changefreq>','<priority>')) {
  if ($sitemap -notmatch [regex]::Escape($tag)) { throw "sitemap.xml is missing $tag metadata." }
}

Set-Location $RepoDir
git pull --ff-only
if ($LASTEXITCODE -ne 0) { throw "git pull failed." }

if (Test-Path 'assets\data') { Copy-Item 'assets\data' $preserve -Recurse -Force }
if (Test-Path 'assets\social-cache') { Copy-Item 'assets\social-cache' $preserve -Recurse -Force }
if (Test-Path 'assets\community-cache') { Copy-Item 'assets\community-cache' $preserve -Recurse -Force }

git rm -r --ignore-unmatch .
git clean -fdx
Get-ChildItem -Force $src | Copy-Item -Destination $RepoDir -Recurse -Force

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

if (Test-Path 'story.html') { throw "story.html survived replacement unexpectedly. Aborting before commit." }

$liveLegacyHits = Get-ChildItem . -Recurse -File | Where-Object {
  $_.FullName -notmatch '\\.git\\' -and $_.Extension -in '.html','.txt','.md','.json','.xml','.js','.mjs','.css','.yml','.yaml'
} | Select-String -Pattern $legacyPattern
if ($liveLegacyHits) {
  $liveLegacyHits | Format-Table Path,LineNumber,Line -AutoSize
  throw "Retired creator links or stale asset references survived replacement. Aborting before commit."
}

python tools/audit.py
if ($LASTEXITCODE -ne 0) { throw "Static site audit failed." }

node --check assets/js/site-v14.js
if ($LASTEXITCODE -ne 0) { throw "site-v14.js syntax check failed." }
node --check tools/poll-social-feed.mjs
if ($LASTEXITCODE -ne 0) { throw "social poller syntax check failed." }
node --check tools/poll-mellozone-blog.mjs
if ($LASTEXITCODE -ne 0) { throw "community poller syntax check failed." }

git add -A
git status --short

git diff --cached --quiet
if ($LASTEXITCODE -eq 0) {
  Write-Host "No V14 changes to commit."
  exit 0
}

git commit -m "Standardize discovery metadata and shared site layout"
if ($LASTEXITCODE -ne 0) { throw "git commit failed." }
git push origin main
if ($LASTEXITCODE -ne 0) { throw "git push failed." }

Write-Host ""
Write-Host "V14 pushed successfully."
Write-Host "llms.txt, Markdown alternates, sitemap metadata, footer consistency, and layout polish are live."
Write-Host "Existing social, token, and community feed caches were preserved when present."
