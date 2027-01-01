#!/usr/bin/env node
/**
 * Packaging MSIX pour le Microsoft Store (ATERRE Compagnon).
 *
 * Prérequis (une fois) :
 *   - Rust + MSVC + WebView2 (déjà en place pour `npm run tauri build`)
 *   - winapp CLI : winget install Microsoft.winappcli
 *
 * Identité Store : msix/Package.appxmanifest (réservée sur le Partner Center).
 * Certificat : devcert.pfx auto-signé, aligné sur l'éditeur du manifeste.
 *   - générer : winapp cert generate --manifest msix/Package.appxmanifest
 *   - tester en local (admin) : winapp cert install devcert.pfx puis Add-AppxPackage <fichier>.msix
 *
 * Usage : npm run pack:msix
 * Sortie : 9265Creazi3L.ATERRECompagnon_<version>_x64.msix + .msixupload (upload Partner Center)
 */
import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const run = (c) => { console.log(`> ${c}`); execSync(c, { stdio: 'inherit' }); };

run('npm run tauri build');
mkdirSync('msix', { recursive: true });
copyFileSync('src-tauri/target/release/aterre-compagnon.exe', 'msix/aterre-compagnon.exe');

// Le manifeste msix/Package.appxmanifest porte l'identité du produit réservée sur le
// Partner Center : ne pas le regénérer (sinon l'identité Store serait écrasée).
run('winapp package msix --cert devcert.pfx');

// Le Partner Center attend un fichier .msixupload : simple archive zip contenant le .msix.
// Version lue dans le manifeste — on ne doit JAMAIS zipper un vieux .msix d'une session précédente.
const ver = readFileSync('msix/Package.appxmanifest', 'utf8').match(/Version="([^"]+)"/)?.[1]
  ?? (() => { throw new Error('Version introuvable dans msix/Package.appxmanifest'); })();
const msix = readdirSync('.').find((f) => f.endsWith(`_${ver}_x64.msix`));
if (!msix) throw new Error(`.msix de la version ${ver} introuvable après packaging`);
const zip = msix.replace(/\.msix$/, '.zip');
run(`powershell -NoProfile -Command "Compress-Archive -Force -Path '${msix}' -DestinationPath '${zip}'"`);
execSync(`move /Y "${zip}" "${msix.replace(/\.msix$/, '.msixupload')}"`, { stdio: 'inherit' });
console.log(`\n✅ ${msix.replace(/\.msix$/, '.msixupload')} prêt pour l'upload sur le Partner Center.`);
