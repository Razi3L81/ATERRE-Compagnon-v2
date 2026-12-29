#!/usr/bin/env python3
"""gen-voices-omnivoice.py — Génère le pack de voix du Compagnon ATERRE avec OmniVoice (local, GPU).

Produit le même format que le script Azure : aterre-voices-pack.json
→ à importer dans le Compagnon : Réglages → HUD → Alertes & voix → « Importer un pack de voix… ».

Utilisation (après scripts/setup-omnivoice.ps1, venv dans scripts/.venv-omnivoice) :
  python gen-voices-omnivoice.py                          # voix automatique du modèle
  python gen-voices-omnivoice.py --instruct "female, low pitch, calm"
  python gen-voices-omnivoice.py --ref-audio ma_voix.wav --ref-text "Transcription de l'audio."
      # clonage : l'app parle avec cette voix (3-10 s d'audio propre recommandé)

Sortie : aterre-voices-pack.json (WAV 24 kHz base64) — ~4-6 Mo.
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import sys
import time
from pathlib import Path

# transformers tente d'optimiser le modèle avec des « kernels » (liger) qui dépendent de triton,
# indisponible sous Windows : on désactive proprement (inutile, ça n'affecte pas la qualité).
os.environ.setdefault("USE_KERNELS", "0")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

LINES: dict[str, str] = {
    # Alertes prêtes (ids attendus par le Compagnon)
    "shields_25": "Boucliers à vingt-cinq pour cent.",
    "shields_0": "Boucliers à zéro.",
    "hull_25": "Coque endommagée.",
    "h2_25": "Carburant bas.",
    "qt_20": "Réserve quantique basse.",
    "missiles": "Alerte missiles.",
    "oxygen_30": "Oxygène bas.",
    # Atterrissage
    "land_100": "Cent mètres.",
    "land_75": "Soixante-quinze.",
    "land_50": "Cinquante.",
    "land_35": "Trente-cinq.",
    "land_25": "Vingt-cinq.",
    "land_20": "Vingt.",
    "land_15": "Quinze.",
    "land_10": "Dix.",
    "land_5": "Cinq.",
    "land_gear": "Vérifie le train d'atterrissage.",
    "land_fast": "Trop vite.",
    "land_done": "Posé. Bien joué.",
    # ATERRE — ambiance
    "welcome": "Bienvenue à bord, commandant. Tous les systèmes sont nominaux.",
    "qt_start": "Alignment confirmé. Saut quantique engagé.",
    "qt_done": "Sortie de quantum.",
    "vault_open": "La porte du Vault est ouverte. Entre maintenant.",
    "ocr_ok": "Oxycarburant reconstitué.",
    "diag_ok": "Diagnostic terminé. Aucune anomalie.",
}


def pick_device() -> str:
    try:
        import torch

        if torch.cuda.is_available():
            return "cuda:0"
        if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
            return "mps"
    except Exception:
        pass
    return "cpu"


def main() -> int:
    ap = argparse.ArgumentParser(description="Pack de voix ATERRE via OmniVoice (local).")
    ap.add_argument("--out", default="aterre-voices-pack.json")
    ap.add_argument("--ref-audio", default=None, help="WAV/MP3 de référence (3-10 s) pour cloner une voix")
    ap.add_argument("--ref-text", default=None, help="Transcription de l'audio de référence (optionnel : auto-transcrit)")
    ap.add_argument("--instruct", default=None, help='Design de voix, ex. "female, low pitch" (entraîné EN/ZH)')
    ap.add_argument("--speed", type=float, default=1.0)
    args = ap.parse_args()

    if args.instruct and args.ref_audio:
        print("⚠ --instruct et --ref-audio sont exclusifs : le clonage gagne. --instruct ignoré.", file=sys.stderr)
        args.instruct = None

    device = pick_device()
    print(f"Chargement d'OmniVoice (device : {device}) — premier lancement : téléchargement du modèle…")
    try:
        import torch
        from omnivoice import OmniVoice
    except ImportError:
        print("✖ OmniVoice ou torch manquant. Lance d'abord scripts\\setup-omnivoice.ps1", file=sys.stderr)
        return 1

    model = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map=device, dtype=torch.float16 if device != "cpu" else torch.float32, use_kernels=False)

    from omnivoice import VoiceClonePrompt

    prompt_file = Path(args.out).resolve().parent / "aterre-voice.pt"
    prompt = None
    if args.ref_audio:
        print(f"Clonage de la voix depuis {args.ref_audio}…")
        prompt = model.create_voice_clone_prompt(ref_audio=args.ref_audio, ref_text=args.ref_text)
        prompt.save(str(prompt_file))
        print(f"Voix de référence mémorisée : {prompt_file.name}")
    elif prompt_file.exists():
        prompt = VoiceClonePrompt.load(str(prompt_file))
        print(f"Voix existante reprise ({prompt_file.name}) — même voix que la dernière génération. "
              f"Supprime le fichier pour tirer une nouvelle voix.")
    else:
        # Mode « voix automatique » : le modèle tire une voix au hasard À CHAQUE génération.
        # On tire donc une voix graine UNE fois, puis on clone cette même voix pour toutes les répliques.
        seed_text = "Bienvenue à bord, commandant. Tous les systèmes sont nominaux."
        print("Tirage d'une voix graine (une seule fois)…")
        seed_audio = model.generate(text=seed_text)[0]
        seed_wav = Path(args.out).resolve().parent / "aterre-voice-seed.wav"
        import soundfile as sf
        sf.write(str(seed_wav), seed_audio, 24000)
        prompt = model.create_voice_clone_prompt(ref_audio=str(seed_wav), ref_text=seed_text)
        prompt.save(str(prompt_file))
        print(f"Voix tirée et mémorisée : {prompt_file.name} (extrait : {seed_wav.name}). "
              f"Elle sera réutilisée telle quelle aux prochaines générations ; supprime le fichier pour en tirer une autre.")

    lines: dict[str, str] = {}
    total = len(LINES)
    t0 = time.time()
    for i, (lid, text) in enumerate(LINES.items(), 1):
        kwargs: dict = {"speed": args.speed}
        if prompt is not None:
            kwargs["voice_clone_prompt"] = prompt
        elif args.instruct:
            kwargs["instruct"] = args.instruct
        try:
            audio = model.generate(text=text, **kwargs)[0]
        except Exception as e:  # noqa: BLE001
            print(f"✖ Échec « {lid} » : {e}", file=sys.stderr)
            continue
        buf = io.BytesIO()
        import soundfile as sf

        sf.write(buf, audio, 24000, format="WAV")
        lines[lid] = "data:audio/wav;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
        print(f"  [{i}/{total}] {lid} — {text}")
    elapsed = time.time() - t0

    if not lines:
        print("✖ Aucune réplique générée.", file=sys.stderr)
        return 1

    pack = {
        "app": "aterre-voice-pack",
        "name": f"ATERRE — OmniVoice ({device})",
        "voice": "omnivoice · " + (f"clone {Path(args.ref_audio).name}" if args.ref_audio else "voix graine (aterre-voice.pt)"),
        "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "lines": lines,
    }
    Path(args.out).write_text(json.dumps(pack, ensure_ascii=False), encoding="utf-8")
    size = Path(args.out).stat().st_size / 1e6
    print(f"\n✔ Pack écrit : {args.out} ({len(lines)} répliques, {size:.1f} Mo, {elapsed:.0f} s).")
    print("Importe-le dans le Compagnon : Réglages → HUD → Alertes & voix → « Importer un pack de voix… »")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
