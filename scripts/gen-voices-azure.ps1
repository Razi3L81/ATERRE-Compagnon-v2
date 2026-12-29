# gen-voices-azure.ps1 — Génère le pack de voix du Compagnon ATERRE avec Azure Speech (TTS).
#
# 1. Crée une ressource « Speech » sur portal.azure.com (gratuit F0 : 500 000 caractères/mois).
# 2. Note la clé (KEY) et la région (REGION, ex. westeurope).
# 3. Lance :
#      .\gen-voices-azure.ps1 -Key "XXXX" -Region "westeurope"
#      .\gen-voices-azure.ps1 -Key "XXXX" -Region "westeurope" -Voice "fr-FR-HenriNeural"   (autre voix)
#    Voix FR neuronales : fr-FR-DeniseNeural, fr-FR-HenriNeural, fr-FR-CoralieNeural, fr-FR-EloiseNeural,
#                         fr-FR-RemyNeural, fr-FR-YvesNeural, fr-FR-VivienneMultilingualNeural…
# 4. Le script produit aterre-voices-pack.json : importe-le dans le Compagnon
#    (Réglages → HUD → Alertes & voix → « Importer un pack de voix… »).
#
# Toutes les répliques du pack sont jouées comme fichiers audio (qualité constante chez tous les
# membres) ; toute réplique manquante retombe automatiquement sur la voix système.

param(
  [Parameter(Mandatory = $true)][string]$Key,
  [Parameter(Mandatory = $true)][string]$Region,
  [string]$Voice = 'fr-FR-DeniseNeural',
  [string]$Out = 'aterre-voices-pack.json',
  [double]$Rate = 1.0
)

$ErrorActionPreference = 'Stop'

# id → phrase. Ces ids correspondent à ceux que le Compagnon attend (alertes prêtes + atterrissage).
$Lines = [ordered]@{
  # Alertes prêtes
  'shields_25' = 'Boucliers à vingt-cinq pour cent.'
  'shields_0'  = 'Boucliers au sol.'
  'hull_25'    = 'Coque endommagée.'
  'h2_25'      = 'Carburant bas.'
  'qt_20'      = 'Réserve quantique basse.'
  'missiles'   = 'Alerte missiles.'
  'oxygen_30'  = 'Oxygène bas.'
  # Atterrissage
  'land_100'   = 'Cent mètres.'
  'land_75'    = 'Soixante-quinze.'
  'land_50'    = 'Cinquante.'
  'land_35'    = 'Trente-cinq.'
  'land_25'    = 'Vingt-cinq.'
  'land_20'    = 'Vingt.'
  'land_15'    = 'Quinze.'
  'land_10'    = 'Dix.'
  'land_5'     = 'Cinq.'
  'land_gear'  = "Vérifie le train d'atterrissage."
  'land_fast'  = 'Trop vite.'
  'land_done'  = 'Posé. Bien joué.'
  # ATERRE — ambiance
  'welcome'    = "Bienvenue à bord, commandant. Tous les systèmes sont nominaux."
  'qt_start'   = 'Alignment confirmé. Saut quantique engagé.'
  'qt_done'    = 'Sortie de quantum.'
  'vault_open' = "La porte du Vault est ouverte. Entre maintenant."
  'ocr_ok'     = "Oxycarburant reconstitué."
  'diag_ok'    = "Diagnostic terminé. Aucune anomalie."
}

function ConvertTo-Base64SSML([string]$Text) {
  $ssml = "<speak version='1.0' xml:lang='fr-FR'><voice name='$Voice'>" +
          "<prosody rate='$Rate'>" + $Text + '</prosody></voice></speak>'
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($ssml)
  [Convert]::ToBase64String($bytes)
}

Write-Host "Génération du pack de voix ATERRE — voix : $Voice (région : $Region)"
$lines = @{}
$i = 0
$total = $Lines.Count
foreach ($id in $Lines.Keys) {
  $i++
  $text = $Lines[$id]
  $ssml64 = ConvertTo-Base64SSML $text
  $url = "https://$Region.tts.speech.microsoft.com/cognitiveservices/v1"
  try {
    $resp = Invoke-RestMethod -Method Post -Uri $url -Headers @{
      'Ocp-Apim-Subscription-Key' = $Key
      'Content-Type'              = 'application/ssml+xml'
      'X-Microsoft-OutputFormat'  = 'audio-24khz-48kbitrate-mono-mp3'
      'User-Agent'                = 'ATERRE-Compagnon-Voices/1.0'
    } -Body $ssml64
    $b64 = [Convert]::ToBase64String($resp)
    $lines[$id] = "data:audio/mpeg;base64,$b64"
    Write-Host ("  [{0}/{1}] {2} — {3} ({4} ko)" -f $i, $total, $id, $text, [math]::Round($b64.Length / 1.37 / 1kb, 1))
    Start-Sleep -Milliseconds 120
  }
  catch {
    Write-Warning "Échec pour « $id » : $($_.Exception.Message)"
  }
}

if ($lines.Count -eq 0) { Write-Error 'Aucune réplique générée : vérifie la clé et la région.'; exit 1 }

$pack = [ordered]@{
  app   = 'aterre-voice-pack'
  name  = "ATERRE $((Get-Culture).Name) — $Voice"
  voice = $Voice
  at    = (Get-Date).ToUniversalTime().ToString('o')
  lines = $lines
}
$json = $pack | ConvertTo-Json -Depth 4
[System.IO.File]::WriteAllText((Join-Path (Get-Location) $Out), $json, (New-Object System.Text.UTF8Encoding $false))
Write-Host "`n✔ Pack écrit : $Out ($($lines.Count) répliques)." -ForegroundColor Green
Write-Host "Importe-le dans le Compagnon : Réglages → HUD → Alertes & voix → « Importer un pack de voix… »"
