import { h } from '../util';
export interface CraftOption { name: string; quantity_scu: number; min_quality: number; unit: string }
export interface CraftEffect { stat: string; quality_min: number; quality_max: number; modifier_at_min: number; modifier_at_max: number; type: string }
export interface CraftSlot { name: string; options: CraftOption[]; effects: CraftEffect[] }
export interface CatalogItem { slug: string; name: string; category: string; tier: string; craft_time_sec: number; is_craftable: boolean; meta?: { sccraft_id?: number; component_size?: unknown; component_grade?: unknown; category_raw?: string; [k: string]: unknown } }
export interface CatalogRecipe { station_type: string; base_quality: number; ingredients: { slug: string; quantity_scu: number; min_quality: number }[]; structure: CraftSlot[] | null }
export interface CatalogData { patch: string; patch_build?: string; items: CatalogItem[]; recipes: Record<string, CatalogRecipe> }
export interface MiningSpot { name: string; system: string; type: string }
export interface MiningPlace { provider: string; spots: MiningSpot[]; rocks: { material: string; how: string; share: number }[] }
export interface MiningData { places: MiningPlace[]; lagrange: string[] }

const HOW_LABEL: Record<string, string> = { ship: 'vaisseau', vehicle: 'véhicule', hand: 'main' };

/** Comparaison tolérante : minuscules, sans ponctuation/guillemets, espaces normalisés.
    Le journal lit « Venture Legs “Rust Society” », le catalogue « Venture Legs "Rust Society" »… */
export function normalizeName(s: string): string {
  return s.toLowerCase().replace(/["'“”‘’.,:;!?()\[\]/\\-]/g, ' ').replace(/\s+/g, ' ').trim();
}


export const fmtScu = (v: number, unit: string) =>
  unit === 'unit' ? `${Number(v.toFixed(2))} u` : `${Number(v.toFixed(3))} SCU`;

const fmtQuality = (q: number) => String(Math.round(q));

/** Modificateur d'un effet de qualité pour une qualité donnée (interpolation linéaire,
   identique au plugin WordPress). */
function slotModifier(eff: CraftEffect, q: number): number {
  const qmin = Number(eff.quality_min) || 0;
  const qmax = Number(eff.quality_max) || 0;
  const amin = Number(eff.modifier_at_min) || 0;
  const amax = Number(eff.modifier_at_max) || 0;
  if (qmax <= qmin) return amax;
  const qc = Math.min(qmax, Math.max(qmin, Number(q) || 0));
  return amin + (amax - amin) * (qc - qmin) / (qmax - qmin);
}

function pctText(mod: number): string {
  const pct = Math.round((mod - 1) * 1000) / 10;
  return (pct > 0 ? '+' : '') + String(pct).replace('.', ',') + ' %';
}

/** Lieux de minage d'un matériau, indexés par nom (minuscule). */
export function miningIndexFor(mining: MiningData): Map<string, { place: MiningPlace; material: string; how: string; share: number }[]> {
  const idx = new Map<string, { place: MiningPlace; material: string; how: string; share: number }[]>();
  const push = (mat: string, entry: { place: MiningPlace; material: string; how: string; share: number }) => {
    const key = mat.toLowerCase();
    if (!idx.has(key)) idx.set(key, []);
    idx.get(key)!.push(entry);
  };
  for (const place of mining.places) {
    for (const rock of place.rocks) push(rock.material, { place, material: rock.material, how: rock.how, share: rock.share });
  }
  return idx;
}

export function miningSection(materials: string[], idx: Map<string, { place: MiningPlace; material: string; how: string; share: number }[]>, lagrange: Set<string>): HTMLElement | null {
  const seen = new Map<string, HTMLElement>();
  const used = new Set<string>();
  const rowFor = (hit: { place: MiningPlace; material: string; how: string; share: number }) => {
    const spot = hit.place.spots[0];
    const where = spot ? `${spot.name}${spot.system && spot.system !== spot.name ? ` (${spot.system})` : ''}` : hit.place.provider;
    return h('div', { class: 'lb-mine-row' },
      h('span', { class: 'lb-mine-where' }, where),
      h('span', { class: 'small muted' }, HOW_LABEL[hit.how] ?? hit.how),
      h('span', { class: 'lb-mine-share' }, `${hit.share.toFixed(1)} %`),
    );
  };
  for (const mat of materials) {
    const key = mat.toLowerCase();
    if (used.has(key)) continue;
    used.add(key);
    const hits = idx.get(key) ?? [];
    // Les meilleurs gisements d'abord ; « +N autres » est cliquable et déplie la liste entière.
    hits.sort((a, b) => b.share - a.share);
    const shown = hits.slice(0, 8);
    const rest = hits.slice(8);
    const rows = shown.map(rowFor);
    if (lagrange.has(key)) {
      rows.push(h('div', { class: 'lb-mine-row' },
        h('span', { class: 'lb-mine-where' }, 'Ceintures de lagrange'),
        h('span', { class: 'small muted' }, 'vaisseau'),
        h('span', { class: 'lb-mine-share muted' }, 'variable'),
      ));
    }
    if (!rows.length) continue;
    const block = h('div', { class: 'lb-mine-block' },
      h('div', { class: 'lb-mine-mat' }, mat),
      ...rows,
    );
    if (rest.length) {
      const hiddenRows = rest.map(rowFor);
      const more = h('p', {
        class: 'small muted lb-mine-more',
        style: 'cursor:pointer;text-decoration:underline dotted',
      }, `+ ${rest.length} autres gisement${rest.length > 1 ? 's' : ''} ▾`);
      more.addEventListener('click', (ev) => {
        ev.stopPropagation();
        for (const r of hiddenRows) block.append(r);
        more.remove();
      });
      block.append(more);
    }
    seen.set(key, block);
  }
  if (!seen.size) return null;
  const sec = h('div', { class: 'lb-detail-sec' }, h('h5', {}, 'Lieux de minage'));
  for (const block of seen.values()) sec.append(block);
  return sec;
}

export function recipeDetail(slug: string, item: CatalogItem, cat: CatalogData, mining: MiningData | null): HTMLElement {
  const recipe = cat.recipes?.[slug];
  const box = h('div', { class: 'lb-bp-detail' });

  const bits: string[] = [];
  const size = item.meta?.component_size;
  const grade = item.meta?.component_grade;
  if (size != null && size !== '') bits.push(`taille ${size}`);
  if (grade != null && grade !== '') bits.push(`grade ${grade}`);
  if (item.craft_time_sec > 0) bits.push(`${Math.round(item.craft_time_sec / 60) || '<1'} min de craft`);
  const cp = catParts(item);
  if (cp.main) bits.push([cp.main, cp.sub].filter(Boolean).join(' · '));
  if (bits.length) box.append(h('p', { class: 'small muted' }, bits.join(' · ')));

  if (!recipe) {
    box.append(h('p', { class: 'small muted' }, 'Pas de recette craftable pour cet objet.'));
    return box;
  }

  /* matériaux, emplacement par emplacement — avec qualité réglable (comme le plugin WP) */
  const slots: CraftSlot[] = Array.isArray(recipe.structure) ? recipe.structure : [];
  if (slots.length) {
    const sec = h('div', { class: 'lb-detail-sec' }, h('h5', {}, 'Recette'));
    const baseQ = recipe.base_quality && recipe.base_quality > 0 ? recipe.base_quality : 500;
    const qualities = slots.map(() => baseQ);
    const chipRows: { row: HTMLElement; slot: CraftSlot; i: number }[] = [];
    const statsBox = h('div', { class: 'lb-detail-stats' });
    const rangeEls: HTMLInputElement[] = [];
    const refreshStats = () => {
      const totals = new Map<string, number>();
      slots.forEach((slot, i) => {
        for (const eff of slot.effects ?? []) {
          if (!eff.stat) continue;
          const mod = slotModifier(eff, qualities[i]);
          totals.set(eff.stat, (totals.get(eff.stat) ?? 1) * mod);
        }
      });
      statsBox.replaceChildren();
      for (const [stat, mod] of [...totals.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        statsBox.append(h('span', { class: `chip lb-eff-chip ${mod >= 1 ? 'ok' : 'bad'}` }, `${stat} ${pctText(mod)}`));
      }
      if (!totals.size) statsBox.append(h('span', { class: 'small muted' }, 'Aucun effet de qualité sur cette recette.'));
    };
    for (const [i, slot] of slots.entries()) {
      const slotBox = h('div', { class: 'lb-slot' });
      slotBox.append(h('div', { class: 'lb-slot-name' },
        slot.name || 'Emplacement',
        slot.options.length > 1 ? h('span', { class: 'small muted' }, ` — 1 parmi ${slot.options.length}`) : '',
      ));
      for (const opt of slot.options) {
        const qual = opt.min_quality > 0 ? ` — qualité min ${fmtQuality(opt.min_quality)}` : '';
        slotBox.append(h('div', { class: 'lb-opt' },
          h('span', {}, opt.name),
          h('span', { class: 'small muted' }, `${fmtScu(opt.quantity_scu, opt.unit)}${qual}`),
        ));
      }
      /* Réglage de la qualité des matériaux de cet emplacement. */
      if ((slot.effects ?? []).some((e) => e.stat)) {
        const chips = h('div', { class: 'lb-slot-chips' });
        chipRows.push({ row: chips, slot, i });
        const val = h('span', { class: 'small muted' }, String(baseQ));
        const range = h('input', { type: 'range', min: '0', max: '1000', step: '10', value: String(baseQ) }) as HTMLInputElement;
        range.addEventListener('input', () => {
          qualities[i] = Number(range.value);
          val.textContent = range.value;
          refreshStats();
        });
        rangeEls.push(range);
        slotBox.append(h('div', { class: 'lb-slot-quality' },
          h('span', { class: 'small muted' }, 'QUALITÉ'),
          range, val,
        ));
        slotBox.append(chips);
      }
      sec.append(slotBox);
    }
    box.append(sec);
    if (slots.some((s) => (s.effects ?? []).some((e) => e.stat))) {
      /* Qualité globale : ajuste tous les curseurs d'un coup (comme le plugin WP). */
      const gVal = h('span', { class: 'small muted' }, String(baseQ));
      const gRange = h('input', { type: 'range', min: '0', max: '1000', step: '10', value: String(baseQ) }) as HTMLInputElement;
      gRange.addEventListener('input', () => {
        gVal.textContent = gRange.value;
        for (const r of rangeEls) { r.value = gRange.value; r.dispatchEvent(new Event('input', { bubbles: true })); }
      });
      const gSec = h('div', { class: 'lb-detail-sec' }, h('h5', {}, 'Qualité globale des matériaux'),
        h('div', { class: 'lb-slot-quality' }, h('span', { class: 'small muted' }, 'QUALITÉ'), gRange, gVal),
        statsBox);

      /* Chips recalculées par emplacement (une fois le DOM prêt). */
      const applyChips = () => {
        for (const { row, slot, i } of chipRows) {
          row.replaceChildren();
          for (const eff of slot.effects ?? []) {
            if (!eff.stat) continue;
            row.append(h('span', { class: `chip lb-eff-chip ${slotModifier(eff, qualities[i] ?? 0) >= 1 ? 'ok' : 'bad'}` },
              `${eff.stat} ${pctText(slotModifier(eff, qualities[i] ?? 0))}`));
          }
        }
        refreshStats();
      };
      for (const inp of sec.querySelectorAll('input[type="range"]')) inp.addEventListener('input', applyChips);
      queueMicrotask(applyChips);
      box.append(gSec);
    }
  }

  /* lieux de minage des matériaux */
  if (mining) {
    const mats = slots.flatMap((s) => s.options.map((o) => o.name));
    const sec = miningSection(mats, miningIndexFor(mining), new Set(mining.lagrange.map((l) => l.toLowerCase())));
    if (sec) box.append(sec);
  }

  return box;
}


/* Libellés français des types de blueprint (données brutes en anglais). */
const CAT_MAIN_LABELS: Record<string, string> = {
  armour: 'Armure', ammo: 'Munitions', weapons: 'Armes', weapon: 'Arme', attachments: 'Accessoires',
  powerplant: 'Réacteur', cooler: 'Refroidisseur', shield: 'Bouclier', radar: 'Radar',
  quantumdrive: 'Propulseur quantique', dockingcollar: 'Amarrage', tractorbeam: 'Rayon tracteur',
  utility: 'Utilitaire', container: 'Conteneur', salvagehead: 'Récupération',
  salvagemodifier: 'Mod. récupération', miningmodifier: 'Mod. minage', miningarm: 'Bras minier',
  vehiclegear: 'Véhicule', misc: 'Divers',
};
const CAT_WORD_LABELS: Record<string, string> = {
  combat: 'Combat', heavy: 'lourd', medium: 'moyen', light: 'léger', engineer: 'Ingénieur',
  hunter: 'Chasseur', stealth: 'Furtif', explorer: 'Explorateur', cosmonaut: 'Cosmonaute',
  environment: 'Environnement', miner: 'Mineur', medic: 'Médic', racer: 'Course',
  salvager: 'Récupérateur', radiation: 'Radiation', undersuit: 'Combinaison', flightsuit: 'Vol',
  rifle: 'Fusil', pistol: 'Pistolet', sniper: 'Sniper', smg: 'Mitraillette', lmg: 'Mitrailleuse',
  shotgun: 'Fusil à pompe', melee: 'Mêlée', launcher: 'Lanceur', gun: 'Canon',
  ballistic: 'Balistique', laser: 'Laser', electron: 'Électronique', plasma: 'Plasma',
  optics: 'Optique', barrel: 'Canon', underbarrel: 'Sous-canon', mining: 'Minage',
};

const catWord = (w: string) => {
  const key = String(w).toLowerCase().replace(/[^a-z]/g, '');
  return CAT_WORD_LABELS[key] || CAT_MAIN_LABELS[key] || String(w);
};

/** 'Armour / Combat / Heavy' → { main: 'Armure', sub: 'Combat · lourd' }. */
export function catParts(item: CatalogItem): { main: string; sub: string } {
  const raw = String(item.meta?.category_raw || item.category || 'Divers').trim();
  const parts = raw.split('/').map((p) => p.trim()).filter(Boolean);
  const mainKey = (parts[0] || 'misc').toLowerCase().replace(/[^a-z]/g, '') || 'misc';
  const main = CAT_MAIN_LABELS[mainKey] || (parts[0] || 'Divers');
  const subRaw = parts.slice(1).join(' / ');
  const sub = subRaw ? subRaw.split('/').map((p) => catWord(p.trim())).filter(Boolean).join(' · ') : '';
  return { main, sub };
}
