import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import './hud2.css';
import { loadKeys } from '../prefs';
import { lastTelemetry, startTelemetryPolling, type TelSnapshot } from '../telemetry';
import { h } from '../util';
import { currentProfile, loadHud2, type Hud2, type Profile, type WidgetInst, posOf } from './model';
import { computeRegions } from './clusters';
import { WIDGETS, type WidgetCtx } from './widgets';

/* Une fenêtre = un groupe de widgets voisins (mode « clics sur les widgets »).
   La fenêtre est exactement à la taille de son groupe : le reste de l'écran
   n'a aucune fenêtre, donc les clics vont toujours à Star Citizen. */

export function isRegionLabel(label: string): boolean {
  return label.startsWith('hudr-');
}

export function startRegionWindow(root: HTMLElement) {
  document.body.classList.add('is-overlay');
  const label = getCurrentWindow().label;
  const index = Number(label.slice(5)) || 0;

  let cfg: Hud2 = loadHud2();
  let lastTel: TelSnapshot | null = null;
  let lastTelAt = 0;
  let gameOn = true;
  let profile: Profile | null = null;

  const root2 = h('div', { class: 'hud2-root', 'data-theme': cfg.theme });
  root.append(root2);

  interface Mon { x: number; y: number; width: number; height: number; scale: number }
  let mon: Mon = { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight, scale: 1 };

  const loadMonitor = async () => {
    try {
      const list = await invoke<{ index: number; x: number; y: number; width: number; height: number; scale: number; primary: boolean }[]>('list_monitors');
      const m = list.find((m) => (cfg.monitor === -1 ? m.primary : m.index === cfg.monitor)) ?? list[0];
      if (m) mon = { x: m.x, y: m.y, width: m.width, height: m.height, scale: m.scale };
    } catch { /* navigateur : valeurs par défaut */ }
  };

  const ctx = (): WidgetCtx => ({ tel: lastTel, demo: false, now: Date.now(), vaultKey: loadKeys().vault, routeKey: loadKeys().route });

  /** Rectangle CSS px de l'écran, origine fenêtre. */
  const monCssW = () => mon.width / mon.scale;
  const monCssH = () => mon.height / mon.scale;

  const applyChrome = () => {
    root2.dataset.theme = cfg.theme;
    root2.style.opacity = String(cfg.opacity);
  };

  /** Découpage calculé par la fenêtre principale et transmis via Rust : chaque fenêtre
      rend EXACTEMENT les ids de son groupe, avec l'origine du groupe en coordonnées
      locales (sinon le contenu était peint aux coordonnées écran et débordait de la
      fenêtre, d'où les widgets « disparus »). */
  interface RegionOut { index: number; x: number; y: number; width: number; height: number; ids: string[] }
  interface RegionsPayload { monitor_x: number; monitor_y: number; regions: RegionOut[] }
  let regionGeo: { x: number; y: number } | null = null;
  const tryPayload = (p: RegionsPayload | null): boolean => {
    if (!p) return false;
    const mine = p.regions[index];
    regionIds = new Set(mine?.ids ?? []);
    regionGeo = mine ? { x: mine.x / mon.scale, y: mine.y / mon.scale } : null;
    return true;
  };

  const painted = new Map<string, string>();
  const paint = () => {
    if (root2.classList.contains('hidden')) return;
    // Valeurs figées : connecté mais plus de trame depuis 4 s → on grise au lieu d'afficher du faux temps réel
    root2.classList.toggle('tel-stale', !!lastTel && lastTel.status === 'connected' && lastTelAt > 0 && Date.now() - lastTelAt > 4000);
    const c = ctx();
    profile = currentProfile(lastTel);
    const ox = regionGeo ? regionGeo.x : 0;
    const oy = regionGeo ? regionGeo.y : 0;
    for (const w of cfg.widgets) {
      if (!regionIds.has(w.id)) continue;
      const def = WIDGETS[w.type];
      if (!def) continue;
      const show = profile === null || w.profiles.length === 0 || w.profiles.includes(profile);
      let wrap = nodes.get(w.id);
      if (!wrap) {
        wrap = h('div', { class: 'hw-pos' });
        wrap.style.position = 'absolute';
        nodes.set(w.id, wrap);
        root2.append(wrap);
      }
      wrap.hidden = !show;
      const pp = posOf(w, profile);
      wrap.style.left = `${(((pp.x / 100) * monCssW()) - ox).toFixed(0)}px`;
      wrap.style.top = `${(((pp.y / 100) * monCssH()) - oy).toFixed(0)}px`;
      // Un widget en erreur ne doit jamais casser la boucle de rendu des autres.
      try {
        const html = def.render(w, c);
        if (painted.get(w.id) !== html) {
          painted.set(w.id, html);
          wrap.innerHTML = html;
          const inner = wrap.firstElementChild as HTMLElement | null;
          if (inner) inner.style.transform = `scale(${w.scale})`;
        }
      } catch { /* on retente au prochain cycle */ }
    }
  };

  const nodes = new Map<string, HTMLElement>();
  let regionIds = new Set<string>();

  /** Mesure le contenu réel et agrandit la fenêtre si l'estimation était trop courte. */
  const fitRegion = async () => {
    let x1 = 0, y1 = 0;
    for (const [, el] of nodes) {
      if (el.hidden) continue;
      const inner = el.firstElementChild as HTMLElement | null;
      if (!inner) continue;
      x1 = Math.max(x1, el.offsetLeft + inner.offsetWidth * (parseFloat(inner.style.transform.replace(/[^0-9.]/g, '')) || 1));
      y1 = Math.max(y1, el.offsetTop + inner.offsetHeight * (parseFloat(inner.style.transform.replace(/[^0-9.]/g, '')) || 1));
    }
    const wPx = Math.ceil((x1 + 10) * mon.scale);
    const hPx = Math.ceil((y1 + 10) * mon.scale);
    try {
      const cur = getCurrentWindow();
      const size = await cur.outerSize();
      if (wPx > size.width || hPx > size.height) {
        await invoke('hud_resize_region', { label, width: Math.max(wPx, 1), height: Math.max(hPx, 1) });
      }
    } catch { /* pas grave */ }
  };

  /** Recalcule le groupe qui nous concerne ; cache la fenêtre s'il n'existe plus, est vide,
      ou si les clics traversants sont activés (la fenêtre principale reprend la main).
      On lit d'abord le découpage transmis par la fenêtre principale ; le calcul local n'est
      qu'un repli (dev / navigateur, sans Rust). */
  const recluster = async () => {
    if (cfg.clickThrough) { await getCurrentWindow().hide(); return; }
    let known = false;
    try { known = tryPayload(await invoke<RegionsPayload | null>('hud_regions_get')); } catch { known = false; }
    if (!known) {
      const regions = computeRegions(cfg, currentProfile(lastTel), monCssW(), monCssH());
      const mine = regions[index];
      if (!mine) { await getCurrentWindow().hide(); return; }
      regionIds = new Set(mine.ids);
      regionGeo = { x: mine.x, y: mine.y };
    }
    if (regionIds.size === 0) { await getCurrentWindow().hide(); return; }
    await getCurrentWindow().show();
    paint();
    void fitRegion();
  };

  /** La fenêtre ne reste visible que si le jeu tourne et que les clics ne traversent pas. */
  const syncVisibility = async () => {
    await getCurrentWindow()[gameOn && !cfg.clickThrough ? 'show' : 'hide']();
  };

  root2.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-act]');
    if (!btn) return;
    e.stopPropagation();
    void import('../timers/engine').then(({ startVault }) => { startVault(); paint(); });
    void import('../route').then(({ loadRoute, nextStep, saveRoute }) => {
      if (btn.dataset.act === 'route-next') { const p = loadRoute(); if (p) saveRoute(nextStep(p)); paint(); }
    });
  });

  void listen('hud-vault-start', () => { void import('../timers/engine').then(({ startVault }) => { startVault(); paint(); }); });
  void listen('hud-route-next', () => {
    void import('../route').then(({ loadRoute, nextStep, saveRoute }) => {
      const p = loadRoute();
      if (p) saveRoute(nextStep(p));
      paint();
    });
  });
  void listen('hud-clickthrough', (e) => {
    // Le HUD redevient traversant (raccourci ou réglage) : cette fenêtre doit laisser la place
    // à la fenêtre principale — et l'intervalle de visibilité ne la rallumera pas.
    if ((e as unknown as { payload: boolean }).payload) void getCurrentWindow().hide();
  });

  // Nouveau découpage envoyé par la fenêtre principale (changement de disposition, de
  // profil détecté…) : on applique aussitôt les ids et la géométrie de NOTRE groupe.
  void listen<RegionsPayload>('hud-regions', (e) => {
    tryPayload((e as unknown as { payload: RegionsPayload }).payload);
    if (cfg.clickThrough || regionIds.size === 0) { void getCurrentWindow().hide(); return; }
    void getCurrentWindow().show();
    paint();
    void fitRegion();
  });

  // Jeu lancé ou pas : on se cache si le HUD doit disparaître. L'intervalle est un filet de
  // sécurité : il ne rallume JAMAIS une fenêtre cachée par les clics traversants (sinon des
  // fenêtres fantômes restaient affichées au-dessus du jeu).
  window.setInterval(async () => {
    try {
      gameOn = !cfg.onlyWhenGame || (await invoke<boolean>('game_running_cmd'));
    } catch { gameOn = true; }
    root2.classList.toggle('hidden', !gameOn);
    await syncVisibility();
  }, 5000);

  // Nouveaux réglages (thème, opacité, disposition, clics traversants…)
  const reloadCfg = async () => {
    const fresh = loadHud2();
    if (JSON.stringify(fresh) === JSON.stringify(cfg)) return;
    cfg = fresh;
    applyChrome();
    await loadMonitor();
    await recluster();
  };
  window.setInterval(() => void reloadCfg(), 2000);
  // Chemin rapide : les Réglages diffusent un événement à chaque changement (jamais ralenti,
  // même quand la fenêtre est occluse par le jeu plein écran).
  void listen('hud2-cfg-changed', () => void reloadCfg());

  // NB : ces fenêtres ne touchent JAMAIS à l'état des clics traversants (set_overlay_click_through
  // agit sur la fenêtre principale et sur l'état global Rust) — c'est la fenêtre principale qui décide.

  applyChrome();
  // Sondage télémétrie démarré systématiquement — PAS dans le .then : si la chaîne
  // d'initialisation échouait, les widgets restaient à tirets pour toujours.
  startTelemetryPolling(250);
  window.addEventListener('aterre-telemetry', () => { lastTel = lastTelemetry(); lastTelAt = Date.now(); paint(); void fitRegion(); });
  lastTel = lastTelemetry();
  paint();
  void loadMonitor().then(() => void recluster());
  window.setInterval(paint, 500);
  window.setTimeout(applyChrome, 400);
}
