import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import './hud2.css';
import { loadKeys } from '../prefs';
import { startTelemetryPolling, lastTelemetry, type TelSnapshot } from '../telemetry';
import { clear, h } from '../util';
import { currentProfile, type Hud2, type Profile, type WidgetInst, loadHud2, loadHud2For, saveHud2, uid, posOf, dupKey } from './model';
import { WIDGETS, PRESETS, type WidgetCtx } from './widgets';
import { computeRegions } from './clusters';
import { loadRep } from '../reputation';

/* Runtime du HUD 2.0 : une fenêtre overlay plein écran où chaque widget est positionné en pourcentage.
   Le HUD se cache quand le jeu n'est pas lancé (option), et un mode édition permet de tout placer à la souris. */

const MONITOR_SNAKE = 8; // aimantation : distance en px

export function startOverlay2(root: HTMLElement) {
  document.body.classList.add('is-overlay');
  const demo = /demo(\.html)?|[?&#]demo/.test(location.pathname + location.search);

  let cfg: Hud2 = loadHud2For(demo);
  let editing = false;
  let selected: string | null = null;
  let lastTel: TelSnapshot | null = null;
  let lastTelAt = 0;
  let gameOn = !cfg.onlyWhenGame; // en attente de la première vérification
  let mouseMode = false;
  let propsCollapsed = false;
  let paletteCollapsed = false;
  /** Mode prévisualisé en édition : « all » montre tout ; un mode précis montre sa disposition
      (les autres widgets restent visibles, estompés) et le glisser y enregistre la position. */
  let editSel: Profile | 'all' = 'all';
  const EDIT_MODES: { id: Profile | 'all'; label: string }[] = [
    { id: 'all', label: 'Tous' },
    { id: 'foot', label: 'À pied' },
    { id: 'eva', label: 'EVA' },
    { id: 'seat', label: 'Vaisseau' },
  ];

  const root2 = h('div', { class: 'hud2-root', 'data-theme': cfg.theme });
  const editbar = h('div', { class: 'hud2-editbar' });
  const palette = h('div', { class: 'hud2-palette' });
  const props = h('div', { class: 'hud2-props' });
  // Cachés par défaut : ils ne doivent apparaître qu'en édition (sinon deux colonnes
  // noires vides s'affichent au premier affichage du HUD).
  palette.hidden = true;
  props.hidden = true;
  root2.append(editbar, palette, props);
  root.append(root2);

  /* ---------- application des réglages ---------- */
  const applyChrome = () => {
    root2.dataset.theme = cfg.theme;
    root2.style.opacity = String(cfg.opacity);
    root2.classList.toggle('editing', editing);
    // Les clics ne traversent que si l'option l'exige ET qu'on n'est pas en édition/souris.
    const windowPassThrough = !(editing || mouseMode) && cfg.clickThrough;
    root2.classList.toggle('clicks', !windowPassThrough);
    void invoke('set_overlay_click_through', { enabled: windowPassThrough }).catch(() => undefined);
  };

  const applyBounds = async () => {
    try { await invoke('set_overlay_bounds', { monitor: cfg.monitor }); } catch { /* navigateur ou fenêtre manquante : on ignore */ }
  };

  /* ---------- mode « clics sur les widgets » ----------
     WebView2 ne sait pas laisser passer les clics par pixel (limitation Microsoft) : on découpe donc
     les widgets en groupes voisins, et chaque groupe devient une petite fenêtre indépendante.
     Entre les fenêtres, il n'y a rien : Star Citizen reçoit tous les clics. */
  let mons: { index: number; x: number; y: number; width: number; height: number; scale: number; primary: boolean }[] | null = null;
  let regionsActive = false;
  const monitorRect = () => {
    const list = mons ?? [];
    return list.find((m) => (cfg.monitor === -1 ? m.primary : m.index === cfg.monitor)) ?? list[0] ?? { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight, scale: 1, primary: true, index: -1 };
  };
  const fullBounds = async () => {
    if (regionsActive) {
      regionsActive = false;
      try { await invoke('hud_stop_regions'); } catch { /* ignore */ }
    }
    // L'état Rust des clics traversants suit la configuration (hors édition/souris :
    // l'éditeur et la barre doivent rester cliquables). Sans cela, l'overlay plein écran
    // pouvait rester bloquant alors que « clics traversants » était coché.
    if (!editing && !mouseMode) {
      void invoke('set_overlay_click_through', { enabled: cfg.clickThrough }).catch(() => undefined);
    }
    await applyBounds();
  };
  const regionMode = () => !editing && !mouseMode && !cfg.clickThrough && gameOn;
  const syncRegions = async () => {
    if (demo) return;
    const M = monitorRect();
    const profile = currentProfile(lastTel);
    const regions = computeRegions(cfg, profile, M.width / M.scale, M.height / M.scale);
    const payload = {
      monitor_x: M.x,
      monitor_y: M.y,
      regions: regions.map((r) => ({
        index: r.index,
        x: Math.round(r.x * M.scale),
        y: Math.round(r.y * M.scale),
        width: Math.round(r.width * M.scale),
        height: Math.round(r.height * M.scale),
        ids: r.ids,
      })),
    };
    regionsActive = true;
    try { await invoke('hud_sync_regions', { payload }); } catch { /* navigateur : ignore */ }
  };
  /** Applique la bonne géométrie : plein écran (édition, clics traversants), sinon fenêtres par widgets. */
  const layoutNow = async () => {
    if (regionMode()) {
      await syncRegions();
      return;
    }
    await fullBounds();
    // Au retour en plein écran, la fenêtre peut avoir été très ralentie (occluse par le jeu) :
    // on relance le sondage télémétrie pour retrouver des valeurs fraîches tout de suite.
    if (!demo) startTelemetryPolling(250);
    paint();
  };

  /* ---------- visibilité selon le jeu ---------- */
  const checkGame = async () => {
    if (demo) { gameOn = true; return; }
    let on = true;
    try {
      on = !cfg.onlyWhenGame || (await invoke<boolean>('game_running_cmd'));
    } catch { on = true; }
    if (on !== gameOn) { gameOn = on; void layoutNow(); }
    root2.classList.toggle('hidden', !gameOn);
  };
  window.setInterval(() => void checkGame(), 5000);
  void checkGame();

  const save = () => { if (!demo) saveHud2(cfg); };

  /* ---------- rendu des widgets (différentiel : ne redessine que ce qui change) ---------- */
  const nodes = new Map<string, HTMLElement>();
  const painted = new Map<string, string>();
  let visLast = '';
  const ctx = (): WidgetCtx => ({
    tel: demo ? null : lastTel,
    demo,
    now: Date.now(),
    vaultKey: loadKeys().vault,
    routeKey: loadKeys().route,
  });

  let lastRunProfile: Profile | null | undefined;
  const paint = () => {
    if (root2.classList.contains('hidden')) return; // HUD caché : zéro travail de rendu
    // Valeurs figées (connecté mais plus de trame depuis 4 s) : on grise au lieu d'afficher du faux temps réel
    root2.classList.toggle('tel-stale', !demo && !!lastTel && lastTel.status === 'connected' && lastTelAt > 0 && Date.now() - lastTelAt > 4000);
    const c = ctx();
    const runProfile: Profile | null = demo ? 'seat' : currentProfile(lastTel);
    // Changement de situation (à pied / EVA / vaisseau) : les positions propres à chaque mode
    // changent, le découpage en fenêtres doit être recalculé.
    if (runProfile !== lastRunProfile) {
      lastRunProfile = runProfile;
      if (regionMode()) void syncRegions();
    }
    // En édition, on prévisualise le mode choisi (« Tous » = tout afficher pour tout placer).
    const profile: Profile | null = editing ? (editSel === 'all' ? null : editSel) : runProfile;
    for (const w of cfg.widgets) {
      const def = WIDGETS[w.type];
      if (!def) continue;
      let show = profile === null || w.profiles.length === 0 || w.profiles.includes(profile);
      let dim = false;
      if (editing) {
        // Tout voir, pour pouvoir tout placer ; estompé si absent du mode prévisualisé.
        show = true;
        dim = editSel !== 'all' && w.profiles.length > 0 && !w.profiles.includes(editSel);
      }
      const p = posOf(w, profile);
      let wrap = nodes.get(w.id);
      if (!wrap) {
        wrap = h('div', { class: 'hw-pos', 'data-wid': w.id });
        nodes.set(w.id, wrap);
      }
      wrap.style.position = 'absolute';
      wrap.style.left = `${p.x}%`;
      wrap.style.top = `${p.y}%`;
      const on = editing && selected === w.id;
      wrap.classList.toggle('hud2-selected', on);
      wrap.style.outline = on ? '2px solid #2ecc71' : '';
      wrap.hidden = !show;
      wrap.style.opacity = dim ? '0.25' : '';
      if (wrap.parentElement !== root2) root2.append(wrap);
      // Un widget dont le rendu échoue ne doit jamais casser la boucle : les autres restent affichés.
      try {
        // On ne touche au DOM que si le rendu du widget a réellement changé.
        const html = def.render(w, c);
        if (painted.get(w.id) !== html) {
          painted.set(w.id, html);
          wrap.innerHTML = html;
          const inner = wrap.firstElementChild as HTMLElement | null;
          if (inner) inner.style.transform = `scale(${w.scale})`;
        } else {
          const inner = wrap.firstElementChild as HTMLElement | null;
          if (inner && inner.style.transform !== `scale(${w.scale})`) inner.style.transform = `scale(${w.scale})`;
        }
      } catch { /* le widget retentera au prochain cycle */ }
    }
    // Supprime uniquement les widgets absents de la configuration — jamais sur la foi d'un rendu,
    // pour qu'un widget en erreur ne fasse pas disparaître les autres.
    for (const [id, el] of nodes) {
      if (!cfg.widgets.some((w) => w.id === id)) {
        el.remove();
        nodes.delete(id);
        painted.delete(id);
      }
    }
    // En mode « clics sur les widgets », chaque groupe de widgets vit dans sa fenêtre : si la
    // liste des widgets change, on recalcule les fenêtres.
    const visSig = cfg.widgets.map((w) => w.id).sort().join();
    if (visSig !== visLast) {
      visLast = visSig;
      if (regionMode()) void syncRegions();
    }
  };

  /* ---------- souris temporaire (raccourci « clics traversants ») ---------- */
  const setMouse = (on: boolean) => {
    mouseMode = on;
    root2.classList.toggle('mousemode', on);
    void layoutNow();
    void invoke('set_overlay_click_through', { enabled: !(editing || mouseMode) }).catch(() => undefined);
  };
  void listen('hud-clickthrough', (e) => {
    // quand l'utilisateur rend les clics traversants, on sort du mode souris
    if ((e as unknown as { payload: boolean }).payload) setMouse(false);
  });
  void listen('hud-move-toggle', () => setMouse(!mouseMode));

  /* ---------- actions des widgets (boutons Vault / route / cockpit) ---------- */
  root2.addEventListener('click', (e) => {
    const ck = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-cockpit]');
    if (ck) {
      e.stopPropagation();
      const action = ck.dataset.cockpit!;
      if (ck.classList.contains('busy')) return;
      ck.classList.add('busy');
      import('../cockpit').then(({ cockpitPress }) => cockpitPress(action))
        .then((lbl) => {
          ck.classList.remove('busy');
          const old = ck.querySelector('span')?.textContent ?? '';
          const span = ck.querySelector('span');
          if (span) span.textContent = `▶ ${lbl}`;
          ck.classList.add('ok');
          window.setTimeout(() => { ck.classList.remove('ok'); if (span) span.textContent = old; }, 1200);
        })
        .catch((err) => {
          ck.classList.remove('busy');
          ck.classList.add('err');
          ck.title = String(err);
          window.setTimeout(() => ck.classList.remove('err'), 1500);
        });
      return;
    }
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-act]');
    if (!btn) return;
    e.stopPropagation();
    import('../timers/engine').then(({ startVault }) => { startVault(); paint(); }).catch(() => undefined);
    import('../route').then(({ loadRoute, nextStep, saveRoute }) => {
      if (btn.dataset.act === 'route-next') { const p = loadRoute(); if (p) saveRoute(nextStep(p)); paint(); }
    }).catch(() => undefined);
  });

  /* ---------- édition : barre, palette, propriétés, glisser-déposer ---------- */
  const guides: { v: HTMLElement; hz: HTMLElement } = {
    v: h('div', { class: 'hud2-guide v', hidden: true }),
    hz: h('div', { class: 'hud2-guide hz', hidden: true }),
  };
  root2.append(guides.v, guides.hz);

  // Cockpit cliquable : charge les binds puis repeint le HUD pour afficher les touches sur les boutons.
  void import('../cockpit').then(({ cockpitInit }) => cockpitInit()).then((ok) => { if (ok) paint(); });

  const byId = (id: string | null) => cfg.widgets.find((w) => w.id === id);

  const editbarBase = () => {
    clear(editbar);
    editbar.append(
      h('b', {}, 'HUD 2.0 — ÉDITION'),
      h('button', { class: 'hud2-ebtn primary', type: 'button', onclick: () => stopEdit() }, '✔ Terminer'),
      h('button', { class: 'hud2-ebtn', type: 'button', onclick: () => { paletteCollapsed = !paletteCollapsed; palette.hidden = paletteCollapsed; } }, `${paletteCollapsed ? '▶' : '◀'} Ajouter des widgets`),
      h('button', { class: 'hud2-ebtn', type: 'button', onclick: () => { propsCollapsed = !propsCollapsed; if (propsCollapsed) { props.hidden = true; } else { drawProps(); } } }, `${propsCollapsed ? '◀' : '▶'} Propriétés`),
      h('span', { class: 'spacer' }),
      ...EDIT_MODES.map((m) => h('button', {
        class: `hud2-ebtn${editSel === m.id ? ' primary' : ''}`,
        type: 'button',
        title: m.id === 'all' ? 'Voir et placer tous les widgets (position de base)' : `Prévisualiser « ${m.label} » : le glisser ajuste la position de ce mode`,
        onclick: () => { editSel = m.id; editbarBase(); paint(); drawProps(); },
      }, m.label)),
      h('button', { class: 'hud2-ebtn', type: 'button', onclick: () => { if (window.confirm('Rétablir la disposition par défaut ?')) { cfg = loadHud2For(demo); cfg.widgets = loadHud2For(demo).widgets; save(); paint(); drawProps(); } } }, 'Réinitialiser'),
    );
  };

  const drawPalette = () => {
    clear(palette);
    palette.append(h('button', { class: 'hud2-panel-close', type: 'button', title: 'Réduire la palette', onclick: () => { paletteCollapsed = true; palette.hidden = true; } }, '×'));
    const cats = new Map<string, HTMLDivElement>();
    const CATS: [string, string][] = [['personnage', 'Personnage'], ['vaisseau', 'Vaisseau'], ['systemes', 'Systèmes'], ['armes', 'Armes'], ['aterre', 'ATERRE']];
    for (const [cat, label] of CATS) {
      const box = h('div', {});
      box.append(h('h5', {}, label));
      cats.set(cat, box);
      palette.append(box);
    }
    for (const p of PRESETS) {
      const btn = h('button', { class: 'hud2-pal-item', type: 'button' }, p.label);
      btn.addEventListener('click', () => {
        // Pas deux fois le même widget dans un même mode : la disposition individuel par mode
        // se fait en ajustant la visibilité et la position du widget existant.
        const probe: WidgetInst = { id: '', type: p.type, x: 0, y: 0, scale: 1, variant: p.variant ?? '', profiles: [], opts: p.opts ?? {} };
        const clash = cfg.widgets.find((o) => dupKey(o) === dupKey(probe) && o.profiles.some((pp) => p.profiles.includes(pp)));
        if (clash) {
          window.alert('Ce widget est déjà affiché dans au moins un des modes de ce preset (à pied, EVA, vaisseau) : on ne peut pas l\'ajouter deux fois.\n\nAstuce : vous pouvez néanmoins le placer individuellement dans chaque mode — sélectionnez-le dans le HUD, choisissez le mode dans la barre d\'édition (« À pied », « EVA » ou « Vaisseau ») puis déplacez-le à la position voulue.');
          return;
        }
        const w: WidgetInst = { id: uid(), type: p.type, x: 30, y: 30, scale: 1, variant: p.variant ?? '', profiles: [...p.profiles], opts: { ...(p.opts ?? {}) } };
        cfg.widgets.push(w);
        selected = w.id;
        paint();
        // Anti-superposition : si l'emplacement par défaut est déjà occupé, on décale le nouveau widget.
        resolveWidgetPos(w, editSel === 'all' ? null : editSel);
        paint();
        drawProps();
      });
      cats.get(p.category)?.append(btn);
    }
  };

  const drawProps = () => {
    clear(props);
    const w = byId(selected);
    props.hidden = !w || propsCollapsed;
    if (!w || propsCollapsed) return;
    const def = WIDGETS[w.type];
    props.append(h('button', { class: 'hud2-panel-close', type: 'button', title: 'Réduire le panneau', onclick: () => { propsCollapsed = true; drawProps(); } }, '▶'));
    props.append(h('h5', { style: 'margin:0 8px 8px 0;color:var(--accent);letter-spacing:.1em;text-transform:uppercase;font-size:11px' }, def?.label ?? w.type));

    // Rappel : un widget se place individuellement dans chaque mode.
    const posModes = Object.entries(w.pos ?? {}).filter(([, v]) => !!v)
      .map(([k]) => ({ foot: 'à pied', eva: 'EVA', seat: 'vaisseau' }[k as Profile] ?? k));
    props.append(h('p', { class: 'hud2-note' },
      `Un même widget peut être déplacé individuellement dans chaque mode : choisissez le mode dans la barre d'édition (À pied / EVA / Vaisseau), puis déplacez-le. « Tous » définit la position de base, commune aux modes non ajustés${posModes.length ? ` — position déjà ajustée pour le${posModes.length > 1 ? 's modes' : ' mode'} ${posModes.join(', ')}` : ''}.`));

    // profil de visibilité
    const checks = h('div', { class: 'checks' });
    for (const p of [['foot', 'À pied'], ['eva', 'EVA'], ['seat', 'Vaisseau']] as const) {
      const cb = h('input', { type: 'checkbox', checked: w.profiles.includes(p[0]) });
      cb.addEventListener('change', () => {
        w.profiles = cb.checked ? [...w.profiles, p[0]] : w.profiles.filter((x) => x !== p[0]);
        save(); paint();
      });
      checks.append(h('label', {}, cb, ` ${p[1]}`));
    }
    props.append(h('div', { class: 'field' }, h('span', {}, 'Visible'), checks));

    // variante
    if (def?.variants?.length) {
      const sel = h('select', {}, ...def.variants.map((v) => h('option', { value: v.id, selected: w.variant === v.id }, v.label)));
      sel.addEventListener('change', () => { w.variant = sel.value; save(); paint(); });
      props.append(h('div', { class: 'field' }, h('span', {}, 'Variante'), sel));
    }

    // champ principal (catalogue officiel)
    if (def?.fieldOpt) {
      const input = h('input', { type: 'text', value: w.opts.field ?? '', placeholder: 'ex. health, speed, qt_fuel…' });
      input.addEventListener('change', () => { w.opts.field = input.value.trim(); save(); paint(); });
      props.append(h('div', { class: 'field' }, h('span', {}, 'Champ (identifiant du catalogue)'), input));
      void fillFieldChoices(input);
    }

    // fournisseur de contrat suivi (widget réputation)
    if (w.type === 'reputation') {
      const fs = loadRep();
      const sel = h('select', {}, ...fs.map((f) => h('option', { value: f.id, selected: (w.opts.faction || fs[0]?.id) === f.id }, f.name)));
      sel.addEventListener('change', () => { w.opts.faction = sel.value; save(); paint(); });
      props.append(h('div', { class: 'field' }, h('span', {}, 'Fournisseur de contrat'), sel));
    }

    // échelle
    const scale = h('input', { type: 'range', min: '0.5', max: '2.5', step: '0.05', value: String(w.scale) });
    scale.addEventListener('input', () => { w.scale = Number(scale.value); save(); paint(); });
    scale.addEventListener('change', () => {
      // Anti-superposition : après un agrandissement, on décale si ça chevauche un autre widget.
      resolveWidgetPos(w, editSel === 'all' ? null : editSel);
      paint();
    });
    props.append(h('div', { class: 'field' }, h('span', {}, `Échelle ×${w.scale.toFixed(2)}`), scale));

    // titre personnalisé (widgets à témoin)
    if (w.type === 'lamps') {
      const title = h('input', { type: 'text', value: w.opts.title ?? '' });
      title.addEventListener('change', () => { w.opts.title = title.value; save(); paint(); });
      const fields = h('input', { type: 'text', value: w.opts.fields ?? '', placeholder: 'ids séparés par des virgules' });
      fields.addEventListener('change', () => { w.opts.fields = fields.value; save(); paint(); });
      props.append(h('div', { class: 'field' }, h('span', {}, 'Titre'), title), h('div', { class: 'field' }, h('span', {}, 'Champs des témoins'), fields));
    }

    props.append(h('button', { class: 'hud2-ebtn danger', type: 'button', style: 'width:100%', onclick: () => {
      cfg.widgets = cfg.widgets.filter((x) => x.id !== w.id);
      selected = null;
      save();
      paint();
      drawProps();
    } }, 'Supprimer ce widget'));
  };

  /** Menu de choix de champ : le catalogue officiel du jeu, chargé une fois. */
  let catalogCache: { id: string; label: string; kind: string }[] | null = null;
  const fillFieldChoices = async (input: HTMLInputElement) => {
    try {
      catalogCache ??= await (demo ? Promise.resolve([]) : import('../telemetry').then((m) => m.Tel.catalog()));
      const cat = catalogCache;
      if (!cat || !cat.length) return;
      const list = h('datalist', { id: `fields-${input.id || uid()}` }, ...cat.map((f) => h('option', { value: f.id }, `${f.label} (${f.kind})`)));
      input.setAttribute('list', list.id);
      props.append(list);
    } catch { /* pas grave : saisie manuelle possible */ }
  };

  /* Marque visuelle du widget sélectionné (contour vert) en mode édition.
     Deux marqueurs : la classe sur le wrapper ET sur le contenu (.hw) — le contour suit
     ainsi la taille réelle du widget, échelle comprise. */
  const markSelected = () => {
    for (const [id, el] of nodes) {
      const on = id === selected;
      el.classList.toggle('hud2-selected', on);
      // Style inline sur le WRAPPER : un contour posé sur le contenu (transformé par scale)
      // ne se peint pas de façon fiable dans WebView2.
      el.style.outline = on ? '2px solid #2ecc71' : '';
    }
  };

  /* ---------- anti-superposition ----------
     L'échelle est un transform CSS sur l'élément interne : elle n'affecte PAS la taille de
     disposition du wrapper. On mesure donc les deux : la boîte de disposition (pour positionner)
     et la boîte visuelle transformée (pour détecter les chevauchements réels à l'écran). */
  const nodeRects = (id: string): { lay: { w: number; h: number }; vis: { w: number; h: number } } => {
    const el = nodes.get(id);
    if (!el) return { lay: { w: 0, h: 0 }, vis: { w: 0, h: 0 } };
    const l = el.getBoundingClientRect();
    const inner = el.firstElementChild as HTMLElement | null;
    const v = inner ? inner.getBoundingClientRect() : l;
    return { lay: { w: l.width, h: l.height }, vis: { w: v.width, h: v.height } };
  };
  const collides = (w: WidgetInst, xPx: number, yPx: number, ep: Profile | null): boolean => {
    const rr = root2.getBoundingClientRect();
    const m = 4; // marge minimale entre widgets
    const A = nodeRects(w.id);
    // Le contenu scaled est centré dans sa boîte de disposition (transform-origin par défaut).
    const ax = xPx + (A.lay.w - A.vis.w) / 2;
    const ay = yPx + (A.lay.h - A.vis.h) / 2;
    for (const o of cfg.widgets) {
      if (o.id === w.id) continue;
      const B = nodeRects(o.id);
      if (!B.vis.w || !B.vis.h) continue;
      const p = posOf(o, ep);
      const bx = (p.x / 100) * rr.width + (B.lay.w - B.vis.w) / 2;
      const by = (p.y / 100) * rr.height + (B.lay.h - B.vis.h) / 2;
      if (ax - m < bx + B.vis.w && ax + A.vis.w + m > bx && ay - m < by + B.vis.h && ay + A.vis.h + m > by) return true;
    }
    return false;
  };
  const freeSpot = (w: WidgetInst, xPx: number, yPx: number, ep: Profile | null): { x: number; y: number } => {
    if (!collides(w, xPx, yPx, ep)) return { x: xPx, y: yPx };
    const rr = root2.getBoundingClientRect();
    const size = nodeRects(w.id).lay;
    for (let r = 24; r <= 1200; r += 24) {
      for (let a = 0; a < 16; a++) {
        const ang = (Math.PI * 2 * a) / 16;
        const x = Math.max(0, Math.min(rr.width - size.w, xPx + Math.cos(ang) * r));
        const y = Math.max(0, Math.min(rr.height - size.h, yPx + Math.sin(ang) * r));
        if (!collides(w, x, y, ep)) return { x, y };
      }
    }
    return { x: xPx, y: yPx };
  };
  /** Ramène le widget sur une place libre si sa position cible est occupée (et sauvegarde). */
  const resolveWidgetPos = (w: WidgetInst, ep: Profile | null) => {
    const rect2 = root2.getBoundingClientRect();
    const t = ep ? (w.pos ??= {})[ep] ?? (w.pos[ep] = { x: w.x, y: w.y }) : w;
    const spot = freeSpot(w, (t.x / 100) * rect2.width, (t.y / 100) * rect2.height, ep);
    t.x = Math.max(0, Math.min(100, (spot.x / rect2.width) * 100));
    t.y = Math.max(0, Math.min(100, (spot.y / rect2.height) * 100));
    save();
  };

  /* Glisser un widget : position en %, aimanté aux bords, centres et voisins. */
  root2.addEventListener('pointerdown', (e) => {
    if (!editing) return;
    const t = e.target as HTMLElement;
    // Les panneaux (palette, propriétés, barre) restent pleinement cliquables : ils ne désélectionnent rien.
    if (t.closest('.hud2-editbar, .hud2-palette, .hud2-props')) return;
    const pos = t.closest<HTMLElement>('.hw-pos');
    if (!pos) { selected = null; markSelected(); drawProps(); return; }
    const w = byId(pos.dataset.wid ?? null);
    if (!w) return;
    if ((e.target as HTMLElement).closest('button')) return; // laisse passer les clics de boutons
    selected = w.id;
    markSelected();
    e.preventDefault();
    // On déplace la position du mode prévisualisé (« Tous » = position de base, partagée
    // par les modes sans ajustement propre).
    const ep: Profile | null = editSel === 'all' ? null : editSel;
    const tgt: { x: number; y: number } = ep ? (w.pos ??= {})[ep] ?? (w.pos[ep] = { x: w.x, y: w.y }) : w;
    const rect = root2.getBoundingClientRect();
    const offX = e.clientX - (rect.left + (tgt.x / 100) * rect.width);
    const offY = e.clientY - (rect.top + (tgt.y / 100) * rect.height);
    const others = cfg.widgets.filter((o) => o.id !== w.id).map((o) => posOf(o, ep));
    const snapTargetsX = [0, 50, 100, ...others.map((o) => o.x)];
    const snapTargetsY = [0, 50, 100, ...others.map((o) => o.y)];
    const snap = (valPx: number, targets: number[], totalPx: number): { v: number; guide: number | null } => {
      for (const t of targets) {
        const tPx = (t / 100) * totalPx;
        if (Math.abs(valPx - tPx) <= MONITOR_SNAKE) return { v: t, guide: tPx };
      }
      return { v: (valPx / totalPx) * 100, guide: null };
    };
    const move = (ev: PointerEvent) => {
      const px = ev.clientX - rect.left - offX;
      const py = ev.clientY - rect.top - offY;
      const sx = snap(px, snapTargetsX, rect.width);
      const sy = snap(py, snapTargetsY, rect.height);
      tgt.x = Math.max(0, Math.min(100, sx.v));
      tgt.y = Math.max(0, Math.min(100, sy.v));
      pos.style.left = `${tgt.x}%`;
      pos.style.top = `${tgt.y}%`;
      guides.v.hidden = sx.guide === null;
      guides.hz.hidden = sy.guide === null;
      if (sx.guide !== null) guides.v.style.left = `${sx.guide}px`;
      if (sy.guide !== null) guides.hz.style.top = `${sy.guide}px`;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      guides.v.hidden = true;
      guides.hz.hidden = true;
      // Anti-superposition : si on relâche sur un autre widget, on est repoussé vers la place libre la plus proche.
      resolveWidgetPos(w, ep);
      pos.style.left = `${tgt.x}%`;
      pos.style.top = `${tgt.y}%`;
      save();
      drawProps();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });

  const startEdit = () => {
    editing = true;
    editSel = 'all';
    palette.hidden = paletteCollapsed;
    // En édition, l'overlay doit pouvoir prendre le focus (champs de saisie, Échap).
    void invoke('set_overlay_focusable', { enabled: true }).catch(() => undefined);
    applyChrome();
    void layoutNow();
    editbarBase();
    drawPalette();
    drawProps();
  };
  const stopEdit = () => {
    editing = false;
    palette.hidden = true;
    props.hidden = true;
    selected = null;
    save();
    // Hors édition, l'overlay redevient inactivable : il ne vole ni Alt+Espace ni le focus du jeu.
    void invoke('set_overlay_focusable', { enabled: false }).catch(() => undefined);
    applyChrome();
    void layoutNow();
    clear(editbar);
  };
  void listen('hud2-edit', () => { editing ? stopEdit() : startEdit(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && editing) { selected = null; markSelected(); drawProps(); } });
  void listen('hud-vault-start', () => { import('../timers/engine').then(({ startVault }) => { startVault(); paint(); }).catch(() => undefined); });
  void listen('hud-route-next', () => {
    import('../route').then(({ loadRoute, nextStep, saveRoute }) => {
      const p = loadRoute();
      if (p) saveRoute(nextStep(p));
      paint();
    }).catch(() => undefined);
  });

  // La fenêtre principale peut appliquer de nouveaux réglages (thème, opacité, écran…).
  // Le sondage 2 s sert de secours : le chemin rapide est l'événement `hud2-cfg-changed`, émis par
  // les Réglages à chaque changement — il n'est jamais ralenti, même fenêtre occluse par le jeu.
  const reloadCfg = () => {
    if (editing || demo) return;
    const fresh = loadHud2();
    if (JSON.stringify(fresh) !== JSON.stringify(cfg)) { cfg = fresh; applyChrome(); void layoutNow(); }
  };
  window.setInterval(reloadCfg, 2000);
  void listen('hud2-cfg-changed', () => reloadCfg());

  /* ---------- démarrage ---------- */
  void invoke<{ index: number; x: number; y: number; width: number; height: number; scale: number; primary: boolean }[]>('list_monitors').then((m) => { mons = m; }).catch(() => undefined);
  applyChrome();
  void layoutNow();
  if (demo) {
    startEdit();
  } else {
    // Sondage rapide : les valeurs du jeu doivent suivre en temps réel (le v1 était à 1 s).
    startTelemetryPolling(250);
    window.addEventListener('aterre-telemetry', () => { lastTel = lastTelemetry(); lastTelAt = Date.now(); paint(); });
    lastTel = lastTelemetry();
  }
  paint();
  // Les widgets ATERRE (hangar, Vault, timers) défilent à leur rythme ; le rendu différentiel ne touche
  // le DOM que des widgets dont la valeur a changé, donc ce cycle reste très léger.
  window.setInterval(paint, 500);
  window.setTimeout(applyChrome, 400);
}
