# gen-voices-omnivoice.ps1 - Lance la generation du pack de voix dans l'environnement pret.
#   .\gen-voices-omnivoice.ps1                                              # voix automatique
#   .\gen-voices-omnivoice.ps1 -RefAudio "C:\chemin\ref.wav"                # clonage de voix
#   .\gen-voices-omnivoice.ps1 -RefAudio "...\ref.wav" -RefText "Sa transcription."
param(
  [string]$RefAudio,
  [string]$RefText,
  [string]$Instruct,
  [string]$Out = 'aterre-voices-pack.json'
)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Py = Join-Path $Root '.venv-omnivoice\Scripts\python.exe'
if (-not (Test-Path $Py)) { Write-Error "Environnement absent - lance d'abord .\setup-omnivoice.ps1"; exit 1 }

$pyArgs = @((Join-Path $Root 'gen-voices-omnivoice.py'), '--out', $Out)
if ($RefAudio) { $pyArgs += @('--ref-audio', $RefAudio); if ($RefText) { $pyArgs += @('--ref-text', $RefText) } }
if ($Instruct) { $pyArgs += @('--instruct', $Instruct) }

Set-Location $Root
& $Py @pyArgs
