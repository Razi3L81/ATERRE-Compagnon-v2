import { invoke } from '@tauri-apps/api/core';
import { open as pickFolder } from '@tauri-apps/plugin-dialog';
import { TranslationSource, loadSources } from '../translations';
import { add, clear, extLink, fmtInt, h, lsGet, lsSet, toast } from '../util';

/* Traduction du jeu (global.ini communautaire) et vidage du cache. Tout est local et déclenché par un clic. */

interface Install { channel: string; path: string }
interface RemoteMeta { etag: string | null; last_modified: string | null; size: number | null }
interface Record_ { source_id: string; source_label: string; language: string; url: string; etag: string | null; size: number; installed_at: number }
interface LocStatus { language: string | null; audio: string | null; record: Record_ | null; running: boolean }
interface CacheEntry { name: string; size: number; is_dir: boolean }
interface CacheInfo { root: string; exists: boolean; entries: CacheEntry[]; running: boolean }

const GAME_KEY = 'aterre_game_dir';
const AUDIO_KEY = 'aterre_loc_audio_en';
const mb = (n: number) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(2)} Go` : `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} Mo`);
const fmtDate = (s: number) => new Date(s * 1000).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

let tab: 'loc' | 'cache' = 'loc';

export async function renderGameTools(container: HTMLElement) {
  clear(container);
  const page = h('div', { class: 'view' });
  const body = h('div', {});
  const tabs = h('nav', { class: 'subtabs' });
  const pathLine = h('p', { class: 'small muted' }, '');
  const select = h('select', { 'aria-label': 'Installation du jeu' });
  let installs: Install[] = [];
  let gameDir = lsGet<string>(GAME_KEY, '');

  const setGame = (p: string) => { gameDir = p; lsSet(GAME_KEY, p); pathLine.textContent = p ? `Dossier du jeu : ${p}` : 'Aucun dossier de jeu sélectionné.'; };

  const drawTabs = () => {
    clear(tabs);
    for (const [id, label] of [['loc', 'Traduction'], ['cache', 'Cache']] as const) {
      tabs.append(h('button', { class: `subtab${tab === id ? ' active' : ''}`, type: 'button', onclick: () => { tab = id; drawTabs(); void drawBody(); } }, label));
    }
  };

  const drawBody = async () => {
    clear(body);
    if (tab === 'loc') await locTab(body, () => gameDir);
    else await cacheTab(body);
  };

  const refreshSelect = () => {
    clear(select);
    select.append(h('option', { value: '' }, installs.length ? '— Choisir une installation —' : '— Aucune installation détectée —'));
    const known = new Set(installs.map((i) => i.path.toLowerCase()));
    if (gameDir && !known.has(gameDir.toLowerCase())) select.append(h('option', { value: gameDir, selected: true }, `Dossier choisi : ${gameDir}`));
    for (const i of installs) select.append(h('option', { value: i.path, selected: i.path.toLowerCase() === gameDir.toLowerCase() }, `${i.channel} — ${i.path}`));
  };

  select.addEventListener('change', () => { setGame(select.value); void drawBody(); });

  const browse = h('button', { class: 'btn small', type: 'button', onclick: async () => {
    try {
      const sel = await pickFolder({ directory: true, multiple: false, title: 'Choisis le dossier du canal (celui qui contient « Bin64 »), ex. …\\StarCitizen\\LIVE' });
      if (typeof sel !== 'string') return;
      const ok = await invoke<string>('game_validate', { path: sel });
      setGame(ok); refreshSelect(); void drawBody();
    } catch (e) { toast(String(e), 8000); }
  } }, 'Parcourir…');

  page.append(
    h('header', { class: 'view-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Outils du jeu'), h('h1', {}, 'Traduction & cache'),
      h('p', { class: 'muted' }, 'Installe une traduction communautaire du jeu en un clic, et vide le cache quand le jeu rame ou après un patch.'))),
    h('section', { class: 'panel' }, h('h4', {}, 'Installation de Star Citizen'), h('div', { class: 'toolbar' }, select, browse), pathLine),
    tabs, body,
  );
  container.append(page);
  drawTabs();
  setGame(gameDir);
  try {
    installs = await invoke<Install[]>('game_installs');
    if (!gameDir && installs.length) setGame((installs.find((i) => i.channel === 'LIVE') ?? installs[0]).path);
  } catch { /* détection impossible : le bouton Parcourir reste disponible */ }
  refreshSelect();
  await drawBody();
}

/* ============================ Traduction ============================ */

async function locTab(root: HTMLElement, getDir: () => string) {
  const dir = getDir();
  if (!dir) { root.append(h('p', { class: 'muted' }, 'Sélectionne d’abord ton installation de Star Citizen (ou clique sur « Parcourir… »).')); return; }

  const statusBox = h('section', { class: 'panel' });
  const audio = h('input', { type: 'checkbox', checked: lsGet<boolean>(AUDIO_KEY, true) });
  audio.addEventListener('change', () => lsSet(AUDIO_KEY, audio.checked));
  const list = h('div', { class: 'form-stack' });
  root.append(statusBox,
    h('label', { class: 'check' }, audio, ' Garder les voix du vaisseau en anglais (« g_languageAudio = english » : évite la disparition des voix avec une traduction)'),
    list,
    h('section', { class: 'panel' },
      h('h4', {}, 'À savoir'),
      h('p', { class: 'small muted' }, 'Ces traductions sont l’œuvre de bénévoles : le Compagnon les télécharge directement depuis leur dépôt officiel, sans les copier ni les modifier, et les installe dans « data\\Localization » + une ligne « g_language » dans user.cfg. CIG a indiqué accepter les fichiers de localisation communautaires. Respecte les licences indiquées (usage personnel, non commercial pour SCEFRA).'),
      h('p', { class: 'small muted' }, 'Tout est réversible : « Désinstaller » remet le jeu dans son état d’origine (une copie de user.cfg et de tout global.ini existant est conservée). Après une installation, relance le jeu. Un patch du jeu peut remplacer la traduction : reviens ici pour la remettre à jour.')));

  let status = null as LocStatus | null;
  let updateOf: Record<string, boolean | null> = {};

  const refresh = async () => {
    try { status = await invoke<LocStatus>('loc_status', { gameDir: dir }); } catch (e) { statusBox.replaceChildren(h('p', { class: 'error' }, String(e))); return; }
    drawStatus(); await drawSources();
  };

  const drawStatus = () => {
    clear(statusBox);
    if (!status) return;
    add(statusBox, h('h4', {}, 'État du jeu'),
      h('p', { class: 'small' }, `Langue du jeu (user.cfg) : `, h('b', {}, status.language ?? 'non définie (anglais par défaut)'), status.audio ? ` · voix : ${status.audio}` : ''),
      status.running ? h('p', { class: 'small warn-text' }, 'Star Citizen est lancé : redémarre le jeu pour appliquer les changements.') : null);
  };

  const checkUpdate = async (rec: Record_) => {
    try {
      const m = await invoke<RemoteMeta>('loc_check', { url: rec.url });
      updateOf[rec.source_id] = !!(m.etag && rec.etag && m.etag !== rec.etag);
      drawStatus(); await drawSources();
    } catch (e) { toast(`Vérification impossible : ${String(e)}`, 6000); }
  };

  const install = async (s: TranslationSource, btn: HTMLButtonElement) => {
    btn.disabled = true; const label = btn.textContent; btn.textContent = 'Téléchargement…';
    try {
      await invoke('loc_install', { gameDir: dir, language: s.language, sourceId: s.id, sourceLabel: s.label, url: s.url, audioEnglish: audio.checked });
      toast(`« ${s.label} » installée. Relance Star Citizen.`, 7000);
      updateOf = {};
      await refresh();
    } catch (e) { toast(String(e), 9000); btn.disabled = false; btn.textContent = label; }
  };

  const uninstall = async () => {
    if (!window.confirm('Désinstaller la traduction et remettre le jeu dans son état d’origine ?')) return;
    try { await invoke('loc_uninstall', { gameDir: dir }); toast('Traduction désinstallée.'); updateOf = {}; await refresh(); } catch (e) { toast(String(e), 8000); }
  };

  const activeCard = (rec: Record_, src?: TranslationSource) => {
    const upd = updateOf[rec.source_id];
    const reinstall = h('button', { class: `btn small${upd ? ' primary' : ''}`, type: 'button' }, upd ? 'Mettre à jour' : 'Réinstaller');
    if (src) reinstall.addEventListener('click', () => void install(src, reinstall)); else reinstall.disabled = true;
    return h('article', { class: 'active-translation' },
      h('div', { class: 'active-badge' }, '✔ TRADUCTION ACTIVE'),
      h('h3', {}, rec.source_label),
      h('div', { class: 'chips' }, h('span', { class: 'chip ok' }, rec.language), src ? h('span', { class: 'chip' }, `Licence : ${src.license}`) : null, src ? h('span', { class: 'chip' }, `Par ${src.credit}`) : null),
      h('p', { class: 'small muted' }, `Installée le ${fmtDate(rec.installed_at)} · ${mb(rec.size)}`),
      upd === true ? h('p', { class: 'small ok-text' }, '↑ Une version plus récente est disponible chez l’auteur.') : upd === false ? h('p', { class: 'small muted' }, 'À jour.') : null,
      h('div', { class: 'toolbar' }, reinstall,
        h('button', { class: 'btn small', type: 'button', onclick: () => void checkUpdate(rec) }, 'Vérifier les mises à jour'),
        h('button', { class: 'btn danger small', type: 'button', onclick: () => void uninstall() }, 'Désinstaller'),
        src ? extLink('Source ↗', src.homepage) : null));
  };

  const drawSources = async () => {
    clear(list);
    const sources = await loadSources();
    const rec = status?.record ?? null;
    if (rec) add(list, activeCard(rec, sources.find((s) => s.id === rec.source_id)));
    const groups = new Map<string, TranslationSource[]>();
    for (const s of sources) { if (s.id === rec?.source_id) continue; groups.set(s.lang_label, [...(groups.get(s.lang_label) ?? []), s]); }
    if (rec && groups.size) list.append(h('h4', {}, 'Autres traductions disponibles'));
    for (const [lang, items] of groups) {
      list.append(h('h4', {}, lang));
      for (const s of items) {
        const btn = h('button', { class: 'btn small primary', type: 'button' }, rec ? 'Remplacer par celle-ci' : 'Installer');
        btn.addEventListener('click', () => void install(s, btn));
        list.append(h('article', { class: 'trade-card' },
          h('div', { class: 'wk-top' }, h('h3', {}, s.label)),
          h('div', { class: 'chips' }, h('span', { class: 'chip' }, `Licence : ${s.license}`), h('span', { class: 'chip' }, `Par ${s.credit}`)),
          s.note ? h('p', { class: 'small muted' }, s.note) : null,
          h('div', { class: 'toolbar' }, btn, extLink('Source ↗', s.homepage))));
      }
    }
  };

  await refresh();
  const rec = status?.record;
  if (rec) void checkUpdate(rec);
}

/* ============================ Cache ============================ */

async function cacheTab(root: HTMLElement) {
  const box = h('section', { class: 'panel' }, h('p', { class: 'muted' }, 'Analyse du cache…'));
  root.append(box,
    h('section', { class: 'panel' }, h('h4', {}, 'À savoir'),
      h('p', { class: 'small muted' }, 'Le cache contient les shaders compilés du jeu (dossier « %LOCALAPPDATA%\\Star Citizen »). Le vider règle souvent des saccades, des textures cassées ou des plantages après un patch. Le jeu le reconstruit au prochain lancement : ce premier démarrage sera plus long. Tes réglages, tes touches et tes personnages ne sont pas touchés. Ferme le jeu avant.')));

  const draw = async () => {
    let info: CacheInfo;
    try { info = await invoke<CacheInfo>('cache_scan'); } catch (e) { box.replaceChildren(h('p', { class: 'error' }, String(e))); return; }
    clear(box);
    box.append(h('h4', {}, 'Cache de Star Citizen'), h('p', { class: 'small muted' }, info.root || 'Dossier introuvable'));
    if (!info.exists || !info.entries.length) { box.append(h('p', {}, 'Le cache est déjà vide.')); return; }
    const total = info.entries.reduce((a, e) => a + e.size, 0);
    const checks: [HTMLInputElement, CacheEntry][] = [];
    const rows = h('div', { class: 'loc-list' });
    for (const e of info.entries) {
      const c = h('input', { type: 'checkbox', checked: true });
      checks.push([c, e]);
      rows.append(h('label', { class: 'row-line' }, h('span', {}, c, ' ', h('b', {}, e.name), e.is_dir ? '' : ' (fichier)'), h('span', { class: 'muted' }, mb(e.size))));
    }
    const clearBtn = h('button', { class: 'btn danger', type: 'button' }, `Vider la sélection`);
    clearBtn.disabled = info.running;
    clearBtn.addEventListener('click', async () => {
      const names = checks.filter(([c]) => c.checked).map(([, e]) => e.name);
      if (!names.length) { toast('Rien de sélectionné.'); return; }
      if (!window.confirm(`Supprimer ${names.length} élément(s) du cache de Star Citizen ?`)) return;
      clearBtn.disabled = true;
      try {
        const r = await invoke<{ deleted: number; freed: number; failed: string[] }>('cache_clear', { names });
        toast(`${r.deleted} élément(s) supprimé(s) — ${mb(r.freed)} libérés.${r.failed.length ? ` Échecs : ${r.failed.join(', ')}` : ''}`, 8000);
      } catch (err) { toast(String(err), 9000); }
      await draw();
    });
    add(box,
      info.running ? h('p', { class: 'small warn-text' }, 'Star Citizen est lancé : ferme-le pour pouvoir vider le cache.') : null,
      h('p', { class: 'small' }, `${fmtInt(info.entries.length)} élément(s) — `, h('b', {}, mb(total))), rows,
      h('div', { class: 'toolbar' }, clearBtn, h('button', { class: 'btn small', type: 'button', onclick: () => void draw() }, 'Actualiser')));
  };
  await draw();
}
