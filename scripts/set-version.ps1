# Change le numéro de version partout (package.json, Cargo.toml, tauri.conf.json).  Exemple : .\scripts\set-version.ps1 1.6.0
param([Parameter(Mandatory = $true)][string]$Version)
$ErrorActionPreference = 'Stop'
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Version invalide : utilise le format 1.2.3" }
Set-Location (Join-Path $PSScriptRoot '..')
function Patch($file, $pattern, $replacement) {
  $t = Get-Content $file -Raw -Encoding UTF8
  $n = ([regex]::new($pattern, 'Singleline')).Replace($t, $replacement, 1)   # première occurrence seulement
  [IO.File]::WriteAllText((Resolve-Path $file), $n, (New-Object Text.UTF8Encoding($false)))
}
Patch 'package.json'               '("version"\s*:\s*")[^"]*(")'  ('${1}' + $Version + '${2}')
Patch 'src-tauri\tauri.conf.json'  '("version"\s*:\s*")[^"]*(")'  ('${1}' + $Version + '${2}')
Patch 'src-tauri\Cargo.toml'       '(\[package\].*?\nversion\s*=\s*")[^"]*(")' ('${1}' + $Version + '${2}')
Write-Host "Version $Version appliquée (package.json, tauri.conf.json, Cargo.toml)." -ForegroundColor Green
