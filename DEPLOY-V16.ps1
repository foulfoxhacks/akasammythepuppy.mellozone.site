param(
  [string]$RepoDir = "$env:LOCALAPPDATA\Temp\akasammythepuppy-v6-deploy",
  [string]$ZipPath = "$env:USERPROFILE\Downloads\sammy-creator-site-v16.zip"
)
$ErrorActionPreference = "Stop"
if (-not (Test-Path $RepoDir)) { throw "Repo folder not found: $RepoDir" }
if (-not (Test-Path $ZipPath)) { throw "V16 ZIP not found: $ZipPath" }
if (-not (Test-Path (Join-Path $RepoDir '.git'))) { throw "RepoDir is not a Git repository: $RepoDir" }
$stage = Join-Path $env:TEMP "sammy-creator-v16-stage"
$preserve = Join-Path $env:TEMP "sammy-generated-content-preserve-v16"
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item $preserve -Recurse -Force -ErrorAction SilentlyContinue
New-Item $stage -ItemType Directory | Out-Null
New-Item $preserve -ItemType Directory | Out-Null
Expand-Archive -LiteralPath $ZipPath -DestinationPath $stage -Force
$src = Join-Path $stage 'sammy-big-picture-build-v16'
$required = @(
  'index.html','about\index.html','work\index.html','community\index.html','schedule\index.html','connect\index.html',
  'about.html','work.html','community.html','schedule.html','connect.html','404.html',
  'index.md','about.md','work.md','community.md','schedule.md','connect.md','llms.txt','sitemap.xml','_redirects',
  'assets\css\site-v16.min.css','assets\js\site-v16.js','assets\data\mellozone-blog.json',
  'tools\poll-mellozone-blog.mjs','tools\poll-social-feed.mjs','tools\audit.py',
  '.github\workflows\update-community-feed.yml','assets\images\site-logo-96.webp'
)
foreach ($item in $required) { if (-not (Test-Path (Join-Path $src $item))) { throw "V16 package missing required file: $item" } }
$home = Get-Content (Join-Path $src 'index.html') -Raw
foreach ($marker in @('GTM-WTGQCKMT','y7m4r2kc59','1366628518782776')) { if ($home -notmatch [regex]::Escape($marker)) { throw "Homepage missing analytics marker $marker" } }
foreach ($bad in @('href="about.html','href="work.html','href="community.html','href="schedule.html','href="connect.html','site-v15.min.css','site-v15.js')) { if ($home -match [regex]::Escape($bad)) { throw "V16 homepage contains stale reference: $bad" } }
$sitemap=Get-Content (Join-Path $src 'sitemap.xml') -Raw
if ($sitemap -match '<loc>[^<]+\.html</loc>') { throw 'V16 sitemap still contains .html canonical URLs.' }
Set-Location $RepoDir
git pull --ff-only
if ($LASTEXITCODE -ne 0) { throw "git pull failed." }
if (Test-Path 'assets\data') { Copy-Item 'assets\data' $preserve -Recurse -Force }
if (Test-Path 'assets\social-cache') { Copy-Item 'assets\social-cache' $preserve -Recurse -Force }
if (Test-Path 'assets\community-cache') { Copy-Item 'assets\community-cache' $preserve -Recurse -Force }
git rm -r --ignore-unmatch .
git clean -fdx
Get-ChildItem -Force $src | Copy-Item -Destination $RepoDir -Recurse -Force
if (Test-Path (Join-Path $preserve 'data')) { New-Item 'assets\data' -ItemType Directory -Force | Out-Null; Get-ChildItem -Force (Join-Path $preserve 'data') | Copy-Item -Destination 'assets\data' -Recurse -Force }
if (Test-Path (Join-Path $preserve 'social-cache')) { New-Item 'assets\social-cache' -ItemType Directory -Force | Out-Null; Get-ChildItem -Force (Join-Path $preserve 'social-cache') | Copy-Item -Destination 'assets\social-cache' -Recurse -Force }
if (Test-Path (Join-Path $preserve 'community-cache')) { New-Item 'assets\community-cache' -ItemType Directory -Force | Out-Null; Get-ChildItem -Force (Join-Path $preserve 'community-cache') | Copy-Item -Destination 'assets\community-cache' -Recurse -Force }
python tools/audit.py
if ($LASTEXITCODE -ne 0) { throw "Static V16 audit failed." }
node --check assets/js/site-v16.js
if ($LASTEXITCODE -ne 0) { throw "site-v16.js syntax check failed." }
node --check tools/poll-social-feed.mjs
if ($LASTEXITCODE -ne 0) { throw "social poller syntax check failed." }
node --check tools/poll-mellozone-blog.mjs
if ($LASTEXITCODE -ne 0) { throw "community poller syntax check failed." }
git add -A
git status --short
git diff --cached --quiet
if ($LASTEXITCODE -eq 0) { Write-Host "No V16 changes to commit."; exit 0 }
git commit -m "Migrate creator site to clean URLs and install analytics"
if ($LASTEXITCODE -ne 0) { throw "git commit failed." }
git push origin main
if ($LASTEXITCODE -ne 0) { throw "git push failed." }
Write-Host ""
Write-Host "V16 pushed successfully."
Write-Host "Clean routes, homepage content/keyword alignment, image alts, GTM, Clarity, Meta Pixel, and V15 performance work are live."
Write-Host "Existing social/token/community feed caches were preserved when present."
