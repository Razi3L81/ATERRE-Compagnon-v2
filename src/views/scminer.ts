import { cached, getJson } from '../api';
import { clear, h } from '../util';

/* SC Miner natif : le JavaScript du plugin ATERRE SC MINER tourne dans l'application (page embarquée /scminer),
   avec les minerais et catalogues lus en direct sur le site. Utilisable hors-ligne avec la dernière copie. */

let frame: HTMLElement | null = null;

export async function renderScMiner(container: HTMLElement) {
  clear(container);
  const note = h('p', { class: 'muted small', style: 'padding:6px 14px;margin:0' }, '');
  container.append(note);
  try {
    const r = await cached('miner', 30 * 60_000, () => getJson('/aterre/v1/miner/data'));
    note.textContent = r.stale ? 'Données hors-ligne (dernière copie).' : '';
  } catch (e) {
    // pas de copie : la page affichera son message d'indisponibilité
    note.textContent = `Données du site indisponibles (${e instanceof Error ? e.message : String(e)}).`;
  }
  if (!frame) frame = h('div', { class: 'frame-wrap' }, h('iframe', { src: '/scminer/index.html', title: 'SC Miner', class: 'frame' }));
  else (frame.querySelector('iframe') as HTMLIFrameElement).src = '/scminer/index.html'; // recharge avec les données à jour
  container.append(frame);
}
