param(
  [string]$RepoDir = "$env:LOCALAPPDATA\Temp\akasammythepuppy-v6-deploy",
  [string]$ZipPath = "$env:USERPROFILE\Downloads\sammy-creator-site-v18.zip"
)

$ErrorActionPreference = "Stop"
$stage = Join-Path $env:TEMP "sammy-v18-stage"

if (-not (Test-Path $RepoDir)) { throw "Repo folder not found: $RepoDir" }
if (-not (Test-Path (Join-Path $RepoDir ".git"))) { throw "RepoDir is not a Git repository: $RepoDir" }
if (-not (Test-Path $ZipPath)) { throw "V18 ZIP not found: $ZipPath" }

Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
Expand-Archive -LiteralPath $ZipPath -DestinationPath $stage -Force
$src = Join-Path $stage "sammy-big-picture-build-v18"

foreach ($required in @(
  "index.html","connect\index.html","assets\css\site-v18.min.css","assets\js\site-v18.js",
  "tools\audit.py","lighthouserc.json","V18-REGRESSION-REPORT.md"
)) {
  if (-not (Test-Path (Join-Path $src $required))) { throw "V18 package missing: $required" }
}

Set-Location $RepoDir
git pull --ff-only
if ($LASTEXITCODE -ne 0) { throw "git pull failed." }

$preserve = Join-Path $env:TEMP "sammy-v18-preserve"
Remove-Item $preserve -Recurse -Force -ErrorAction SilentlyContinue
New-Item $preserve -ItemType Directory | Out-Null

foreach ($dir in @("assets\data","assets\social-cache","assets\community-cache")) {
  if (Test-Path $dir) {
    $target = Join-Path $preserve (($dir -replace '\\','-'))
    Copy-Item $dir $target -Recurse -Force
  }
}

git rm -r --ignore-unmatch .
git clean -fdx
Get-ChildItem -Force $src | Copy-Item -Destination $RepoDir -Recurse -Force

foreach ($dir in @("assets\data","assets\social-cache","assets\community-cache")) {
  $saved = Join-Path $preserve (($dir -replace '\\','-'))
  if (Test-Path $saved) {
    New-Item $dir -ItemType Directory -Force | Out-Null
    Get-ChildItem -Force $saved | Copy-Item -Destination $dir -Recurse -Force
  }
}

python tools/audit.py
if ($LASTEXITCODE -ne 0) { throw "V18 static regression audit failed." }

node --check assets/js/site-v18.js
node --check edge/src/worker.js
node --check tools/submit-indexnow.mjs
if ($LASTEXITCODE -ne 0) { throw "V18 JavaScript validation failed." }

git add -A
git diff --cached --quiet
if ($LASTEXITCODE -eq 0) { Write-Host "No V18 changes to commit."; exit 0 }

git commit -m "Remove inline styles and strengthen professional identity SEO"
if ($LASTEXITCODE -ne 0) { throw "git commit failed." }

git push origin main
if ($LASTEXITCODE -ne 0) { throw "git push failed." }

Write-Host ""
Write-Host "V18 pushed successfully."
Write-Host "Run PageSpeed mobile/desktop again and target:"
Write-Host "Mobile: 98/100/100/100 + Agentic 3/3"
Write-Host "Desktop: 100/100/100/100 + Agentic 3/3"
