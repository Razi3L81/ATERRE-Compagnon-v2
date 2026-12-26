# ATERRE Compagnon : prépare la signature des mises à jour (à faire UNE SEULE FOIS).
# Crée ta clé de signature et inscrit la clé PUBLIQUE dans src-tauri\tauri.conf.json.
# ATTENTION : la clé PRIVÉE (.key) ne doit jamais être partagée ni publiée. Sauvegarde-la (gestionnaire de mots de passe,
# clé USB) : si tu la perds, les applications déjà installées ne pourront plus accepter de mises à jour.
param([string]$KeyPath = "$HOME\.tauri\aterre-compagnon.key")
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

$dir = Split-Path $KeyPath
New-Item -ItemType Directory -Force $dir | Out-Null
if (Test-Path $KeyPath) {
  Write-Host "Clé déjà présente : $KeyPath (réutilisée)." -ForegroundColor Yellow
} else {
  Write-Host "Création de la clé (tu peux choisir un mot de passe, ou laisser vide)..." -ForegroundColor Cyan
  npx tauri signer generate -w $KeyPath
}
$pub = (Get-Content "$KeyPath.pub" -Raw).Trim()

$conf = 'src-tauri\tauri.conf.json'
$text = Get-Content $conf -Raw -Encoding UTF8
$new  = [regex]::Replace($text, '("pubkey"\s*:\s*")[^"]*(")', { param($m) $m.Groups[1].Value + $pub + $m.Groups[2].Value })
[IO.File]::WriteAllText((Resolve-Path $conf), $new, (New-Object Text.UTF8Encoding($false)))

Write-Host ""
Write-Host "OK : clé publique inscrite dans $conf." -ForegroundColor Green
Write-Host "Clé privée : $KeyPath  (à sauvegarder, à ne jamais partager)" -ForegroundColor Green
Write-Host "Ensuite : .\scripts\release.ps1 pour fabriquer une version et son latest.json."
