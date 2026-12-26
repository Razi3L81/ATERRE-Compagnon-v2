# ATERRE Compagnon : fabrique une version signée et, avec -Publish, la publie sur ton GitLab.
#   .\scripts\release.ps1 -Notes "Ce qui change…"            -> compile + prépare le dossier release\
#   .\scripts\release.ps1 -Notes "Ce qui change…" -Publish   -> compile + publie (installeur + latest.json)
# Pour -Publish : un jeton d'accès GitLab (droit « api », rôle Developer ou plus) dans $env:GITLAB_TOKEN, ou saisi à l'invite.
param(
  [string]$KeyPath   = "$HOME\.tauri\aterre-compagnon.key",
  [string]$GitLabUrl = "https://gitlab.razi3l.appboxes.co",
  [int]$ProjectId    = 2,
  [string]$ProjectPath = "creaziapp/aterre-compagnon-updates",
  [string]$Branch    = "main",
  [string]$Notes     = "",
  [switch]$Publish,
  [switch]$SkipBuild
)
$ErrorActionPreference = 'Stop'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }
Set-Location (Join-Path $PSScriptRoot '..')

$conf    = Get-Content 'src-tauri\tauri.conf.json' -Raw -Encoding UTF8 | ConvertFrom-Json
$version = $conf.version
if (-not (Test-Path $KeyPath)) { throw "Clé privée introuvable : $KeyPath. Lance d'abord .\scripts\setup-updater.ps1" }

$env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content $KeyPath -Raw)
if ($null -eq $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD) {
  $sec = Read-Host "Mot de passe de la clé de signature (laisse vide s'il n'y en a pas)" -AsSecureString
  $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
}

New-Item -ItemType Directory -Force release | Out-Null
if (-not $SkipBuild) {
  '{"bundle":{"createUpdaterArtifacts":true}}' | Set-Content release\updater.conf.json -Encoding ASCII
  npm install
  npm run tauri build -- --config release\updater.conf.json
}

$setup = Get-ChildItem 'src-tauri\target\release\bundle\nsis' -Filter "*_${version}_x64-setup.exe" | Select-Object -First 1
if (-not $setup) { throw "Installeur de la version $version introuvable (version du build différente de $version ?)." }
$sigFile = "$($setup.FullName).sig"
if (-not (Test-Path $sigFile)) { throw "Fichier de signature absent : $sigFile (la clé privée a-t-elle été lue ?)." }
$signature = (Get-Content $sigFile -Raw).Trim()

$publicName = "ATERRE-Compagnon_${version}_x64-setup.exe"      # nom sans espaces
Copy-Item $setup.FullName "release\$publicName" -Force
$api         = "$GitLabUrl/api/v4/projects/$ProjectId"
$downloadUrl = "$api/packages/generic/aterre-compagnon/$version/$publicName"
$latestUrl   = "$GitLabUrl/$ProjectPath/-/raw/$Branch/latest.json"

function Write-Latest([string]$url) {
  $latest = [ordered]@{
    version = $version; notes = $Notes
    pub_date = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    platforms = [ordered]@{ "windows-x86_64" = [ordered]@{ signature = $signature; url = $url } }
  }
  [IO.File]::WriteAllText((Join-Path (Get-Location) 'release\latest.json'), ($latest | ConvertTo-Json -Depth 6), (New-Object Text.UTF8Encoding($false)))
}
Write-Latest $downloadUrl

function Test-Anonymous([string]$url) {
  try { $r = Invoke-WebRequest -Uri $url -Method Head -UseBasicParsing -TimeoutSec 60; return ($r.StatusCode -eq 200) } catch { return $false }
}
function Put-File([string]$path, [string]$text, [string]$encoding, [hashtable]$headers) {
  # Crée ou met à jour un fichier du dépôt (API « Repository files »)
  $enc = [uri]::EscapeDataString($path)
  $body = [Text.Encoding]::UTF8.GetBytes((@{ branch = $Branch; content = $text; encoding = $encoding; commit_message = "Version $version" } | ConvertTo-Json -Compress))
  try   { Invoke-RestMethod -Method Put  -Uri "$api/repository/files/$enc" -Headers $headers -Body $body -ContentType 'application/json; charset=utf-8' | Out-Null }
  catch { Invoke-RestMethod -Method Post -Uri "$api/repository/files/$enc" -Headers $headers -Body $body -ContentType 'application/json; charset=utf-8' | Out-Null }
}

if ($Publish) {
  $token = $env:GITLAB_TOKEN
  if (-not $token) {
    $sec2 = Read-Host "Jeton d'accès GitLab (droit api)" -AsSecureString
    $token = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec2))
  }
  $headers = @{ 'PRIVATE-TOKEN' = $token }

  Write-Host "1/3 Envoi de l'installeur ($publicName)…" -ForegroundColor Cyan
  Invoke-RestMethod -Method Put -Uri $downloadUrl -Headers $headers -InFile "release\$publicName" -ContentType 'application/octet-stream' | Out-Null
  if (-not (Test-Anonymous $downloadUrl)) {
    Write-Host "   Le registre de paquets n'est pas lisible sans compte : repli sur un fichier du dépôt." -ForegroundColor Yellow
    $repoPath = "releases/$publicName"
    $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path "release\$publicName")))
    Put-File $repoPath $b64 'base64' $headers
    $downloadUrl = "$GitLabUrl/$ProjectPath/-/raw/$Branch/$repoPath"
    Write-Latest $downloadUrl
    if (-not (Test-Anonymous $downloadUrl)) { throw "L'installeur n'est pas téléchargeable sans compte : le projet '$ProjectPath' est-il bien Public ?" }
  }

  Write-Host "2/3 Publication de latest.json…" -ForegroundColor Cyan
  Put-File 'latest.json' ([IO.File]::ReadAllText((Resolve-Path 'release\latest.json'))) 'text' $headers

  Write-Host "3/3 Vérification (sans identifiant, comme le fera l'application)…" -ForegroundColor Cyan
  $check = Invoke-RestMethod -Uri $latestUrl -UseBasicParsing
  if ($check.version -ne $version) { throw "latest.json en ligne annonce la version '$($check.version)' au lieu de '$version'." }
  Write-Host ""
  Write-Host "Version $version publiée." -ForegroundColor Green
  Write-Host "  latest.json : $latestUrl"
  Write-Host "  installeur  : $downloadUrl"
} else {
  Write-Host ""
  Write-Host "Version $version prête dans release\ (rien n'a été envoyé). Pour publier : relance avec -Publish." -ForegroundColor Green
  Get-ChildItem release | Select-Object Name, Length | Format-Table -AutoSize
}
