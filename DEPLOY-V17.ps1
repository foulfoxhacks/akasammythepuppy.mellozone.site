param(
  [string]$RepoDir = "$env:LOCALAPPDATA\Temp\akasammythepuppy-v6-deploy",
  [string]$ZipPath = "$env:USERPROFILE\Downloads\sammy-creator-site-v17.zip"
)
$ErrorActionPreference = "Stop"
if (-not (Test-Path $RepoDir)) { throw "Repo folder not found: $RepoDir" }
if (-not (Test-Path $ZipPath)) { throw "V17 ZIP not found: $ZipPath" }
if (-not (Test-Path (Join-Path $RepoDir '.git'))) { throw "RepoDir is not a Git repository: $RepoDir" }
$stage = Join-Path $env:TEMP "sammy-creator-v17-stage"
$preserve = Join-Path $env:TEMP "sammy-generated-content-preserve-v17"
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item $preserve -Recurse -Force -ErrorAction SilentlyContinue
New-Item $stage -ItemType Directory | Out-Null
New-Item $preserve -ItemType Directory | Out-Null
Expand-Archive -LiteralPath $ZipPath -DestinationPath $stage -Force
$src = Join-Path $stage 'sammy-big-picture-build-v17'
$required = @(
  'index.html','about\index.html','work\index.html','community\index.html','schedule\index.html','connect\index.html','live\index.html',
  'about.html','work.html','community.html','schedule.html','connect.html','live.html','404.html',
  'index.md','about.md','work.md','community.md','schedule.md','connect.md','live.md','llms.txt','sitemap.xml','video-sitemap.xml','_redirects',
  'assets\css\site-v17.min.css','assets\js\site-v17.js','assets\data\mellozone-blog.json','assets\data\live-status.json',
  'tools\poll-mellozone-blog.mjs','tools\poll-social-feed.mjs','tools\audit.py','tools\submit-indexnow.mjs','tools\search-console-watch.mjs','tools\update-live-status.mjs',
  '.github\workflows\update-community-feed.yml','.github\workflows\indexnow.yml','.github\workflows\search-console-watch.yml','.github\workflows\update-live-status.yml',
  'edge\src\worker.js','edge\wrangler.toml','SETUP-V17-EDGE.ps1','META-CAPI-V17.md'
)
foreach ($item in $required) { if (-not (Test-Path (Join-Path $src $item))) { throw "V17 package missing required file: $item" } }
$homepageHtml = Get-Content (Join-Path $src 'index.html') -Raw
foreach ($marker in @('https://www.clarity.ms/tag/y7m4r2kc59','1366628518782776','META_CAPI_ENDPOINT','eventID')) { if ($homepageHtml -notmatch [regex]::Escape($marker)) { throw "Homepage missing V17 marker $marker" } }
if ($homepageHtml -match 'GTM-WTGQCKMT|googletagmanager\.com') { throw 'Obsolete Clarity-only GTM loader is still present' }
if ($homepageHtml -match 'META_CAPI_ACCESS_TOKEN') { throw 'Secret name should not appear in public homepage.' }
$sitemap=Get-Content (Join-Path $src 'sitemap.xml') -Raw
if ($sitemap -match '<loc>[^<]+\.html</loc>') { throw 'V17 sitemap still contains .html canonical URLs.' }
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
if ($LASTEXITCODE -ne 0) { throw "Static V17 audit failed." }
node --check assets/js/site-v17.js
node --check tools/poll-social-feed.mjs
node --check tools/poll-mellozone-blog.mjs
node --check tools/submit-indexnow.mjs
node --check tools/search-console-watch.mjs
node --check tools/update-live-status.mjs
node --check edge/src/worker.js
if ($LASTEXITCODE -ne 0) { throw "V17 JavaScript syntax check failed." }
git add -A
git status --short
git diff --cached --quiet
if ($LASTEXITCODE -eq 0) { Write-Host "No V17 changes to commit."; exit 0 }
git commit -m "Add Meta CAPI edge tracking and search discovery automation"
if ($LASTEXITCODE -ne 0) { throw "git commit failed." }
git push origin main
if ($LASTEXITCODE -ne 0) { throw "git push failed." }
Write-Host ""
Write-Host "V17 site files pushed successfully."
Write-Host "Next: run SETUP-V17-EDGE.ps1 to deploy the Cloudflare Worker and store the Meta CAPI token as a Worker secret."
