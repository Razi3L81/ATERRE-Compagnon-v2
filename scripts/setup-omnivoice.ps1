# setup-omnivoice.ps1 - Prepare l'environnement OmniVoice pour generer le pack de voix ATERRE.
#
#   .\setup-omnivoice.ps1            # installe uv, un Python 3.13 isole, torch (CUDA) et OmniVoice
#   .\gen-voices-omnivoice.ps1       # ensuite, pour generer le pack
#
# Tout est isole dans .venv-omnivoice : ton Python systeme (3.15) n'est jamais touche.

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Venv = Join-Path $Root '.venv-omnivoice'

# 1. uv (installateur Python ultra-rapide)
$uv = Get-Command uv -ErrorAction SilentlyContinue
if (-not $uv) {
  Write-Host 'Installation de uv...'
  Invoke-RestMethod https://astral.sh/uv/install.ps1 | Invoke-Expression
  $env:Path = "$env:USERPROFILE\.local\bin;$env:Path"
}

# 2. Environnement virtuel Python 3.13 (PyTorch ne couvre pas encore Python 3.15)
Write-Host "Creation de l'environnement ($Venv)..."
uv venv $Venv --python 3.13

# 3. PyTorch CUDA 12.8 (RTX 5060 = Blackwell, necessite les wheels cu128) puis OmniVoice
Write-Host 'Installation de PyTorch (CUDA) - telechargement ~2-3 Go, une seule fois...'
uv pip install --python "$Venv\Scripts\python.exe" torch --index-url https://download.pytorch.org/whl/cu128
Write-Host "Installation d'OmniVoice..."
uv pip install --python "$Venv\Scripts\python.exe" omnivoice soundfile

Write-Host ''
Write-Host '[OK] Environnement pret.' -ForegroundColor Green
Write-Host 'Pour generer le pack de voix :'
Write-Host "  cd $Root"
Write-Host "  .\gen-voices-omnivoice.ps1"
Write-Host 'Options utiles :'
Write-Host '  .\gen-voices-omnivoice.ps1 -RefAudio mavue.wav -RefText "Transcription."   (voix clonee)'
Write-Host '  .\gen-voices-omnivoice.ps1 -Instruct "female, low pitch"                   (design de voix, EN/ZH)'
