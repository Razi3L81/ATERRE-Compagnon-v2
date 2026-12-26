import { posOf, type Hud2, type Profile, type WidgetInst } from './model';

/* Découpe les widgets en groupes voisins : chaque groupe devient une petite fenêtre
   quand les clics sont activés sur les widgets. Entre les fenêtres, les clics passent
   toujours vers Star Citizen (limitation WebView2 : pas de transparence cliquable par pixel). */

/** Tailles estimées en CSS px (échelle 1) — suffisant pour regrouper ; la fenêtre s'ajuste après mesure. */
const EST: Record<string, [number, number]> = {
  gauge: [160, 130], readout: [175, 85], lamps: [200, 140], power: [200, 140], alerts: [200, 160],
  shields: [150, 195], quantum: [230, 195], weapons: [200, 125], perf: [170, 125], status: [200, 125],
  place: [250, 150], hangar: [230, 190], vault: [230, 135], timers: [230, 155], route: [250, 175],
};

export function estSize(w: WidgetInst): { w: number; h: number } {
  const e = EST[w.type] ?? [200, 130];
  return { w: e[0] * (w.scale || 1), h: e[1] * (w.scale || 1) };
}

export interface HudRegionDef {
  index: number;
  /** Position/taille en CSS px relatives à l'écran du HUD. */
  x: number;
  y: number;
  width: number;
  height: number;
  ids: string[];
}

/** Regroupe les widgets visibles dans ce mode (positions propres au mode prises en compte),
    dont les rectangles sont proches (écart < gap px). */
export function computeRegions(
  cfg: Hud2,
  profile: Profile | null,
  monW: number,
  monH: number,
  gap = 40,
): HudRegionDef[] {
  type Box = { x0: number; y0: number; x1: number; y1: number; ids: string[] };
  const boxes: Box[] = [];
  for (const w of cfg.widgets) {
    if (profile !== null && w.profiles.length > 0 && !w.profiles.includes(profile)) continue;
    const { w: ew, h: eh } = estSize(w);
    const p = posOf(w, profile);
    boxes.push({
      x0: (p.x / 100) * monW,
      y0: (p.y / 100) * monH,
      x1: (p.x / 100) * monW + ew,
      y1: (p.y / 100) * monH + eh,
      ids: [w.id],
    });
  }
  // fusion itérative des boîtes qui se touchent (à `gap` près)
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (a.x0 - gap < b.x1 && b.x0 - gap < a.x1 && a.y0 - gap < b.y1 && b.y0 - gap < a.y1) {
          boxes[i] = {
            x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0),
            x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1),
            ids: [...a.ids, ...b.ids],
          };
          boxes.splice(j, 1);
          merged = true;
          break outer;
        }
      }
    }
  }
  const pad = 16;
  return boxes
    .map((b) => ({
      index: 0,
      x: Math.max(0, Math.floor(b.x0 - pad)),
      y: Math.max(0, Math.floor(b.y0 - pad)),
      width: Math.ceil(b.x1 - b.x0 + pad * 2),
      height: Math.ceil(b.y1 - b.y0 + pad * 2),
      ids: b.ids,
    }))
    .map((r, i) => ({
      ...r,
      index: i,
      width: Math.min(r.width, monW - r.x),
      height: Math.min(r.height, monH - r.y),
    }));
}
