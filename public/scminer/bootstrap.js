/* Amorçage de SC Miner dans ATERRE Compagnon.
   Les données (minerais, catalogues) viennent du site : l'application les met en cache local
   (clé aterre_cache_miner) avant d'afficher cette page. Le JavaScript du plugin (frontend.js) est ensuite chargé tel quel. */
(function () {
  'use strict';
  var msg = document.getElementById('atsm-boot-msg');

  function readData() {
    try {
      var raw = JSON.parse(localStorage.getItem('aterre_cache_miner'));
      return raw && raw.d ? raw.d : null;
    } catch (e) { return null; }
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var nf = new Intl.NumberFormat('fr-FR');

  var data = readData();
  if (!data || !Array.isArray(data.ores)) {
    if (msg) msg.textContent = 'Données indisponibles : connecte-toi au site ATERRE (plugin ATERRE SC MINER actif et plugin App Bridge 1.7 ou plus) puis rouvre ce module.';
    return;
  }
  if (msg) msg.remove();
  window.ATSM_DATA = { ores: data.ores, rigs: data.rigs || [], methods: data.methods || [], stations: data.stations || [] };

  var ores = data.ores;
  var meta = data.meta || {};

  // Filtre « systèmes »
  var sysSelect = document.querySelector('[data-atsm-system]');
  if (sysSelect) {
    var systems = {};
    ores.forEach(function (o) { (o.systems || []).forEach(function (s) { if (s) systems[s] = true; }); });
    Object.keys(systems).sort().forEach(function (s) {
      var opt = document.createElement('option');
      opt.value = s; opt.textContent = s; sysSelect.appendChild(opt);
    });
  }

  // Bandeau d'état
  var status = document.querySelector('[data-atsm-status]');
  if (status) {
    if (ores.length) {
      var src = meta.source || 'UEX';
      var when = meta.synced_at || '—';
      if (meta.synced_ts) {
        var mins = Math.max(0, Math.round((Date.now() / 1000 - Number(meta.synced_ts)) / 60));
        when = mins < 60 ? 'il y a ' + mins + ' min' : mins < 2880 ? 'il y a ' + Math.round(mins / 60) + ' h' : 'il y a ' + Math.round(mins / 1440) + ' j';
      }
      status.textContent = (meta.ore_count || ores.length) + ' minerais · source ' + src + ' · données actualisées ' + when + ' · clique une carte pour le détail';
    } else {
      status.className = 'atsm-status atsm-status-warn';
      status.textContent = 'Base vide — lance une synchronisation dans Admin → ATERRE SC MINER sur le site.';
    }
  }

  // Cartes de minerais (même balisage que le plugin)
  var grid = document.querySelector('[data-atsm-results]');
  if (grid) {
    if (!ores.length) {
      grid.innerHTML = '<p class="atsm-empty">Aucun minerai chargé.</p>';
    } else {
      grid.innerHTML = ores.map(function (ore, idx) {
        var systemsArr = ore.systems || [];
        var search = (String(ore.name || '') + ' ' + String(ore.code || '') + ' ' + systemsArr.join(' ')).toLowerCase();
        var locsAll = ore.locations || [];
        var locs = locsAll.slice(0, 4);
        var extra = Math.max(0, (ore.location_count || 0) - locs.length);
        var price = Number(ore.price_sell || 0) > 0 ? nf.format(ore.price_sell) + ' aUEC / SCU' : 'Prix UEX n/d';
        var locHtml;
        if (!locs.length) {
          locHtml = '<p class="atsm-muted">Pas de lieux UEX — voir détail / scminer.rocks</p>';
        } else {
          locHtml = '<ul>' + locs.map(function (l) {
            var bits = [l.system, l.kind, l.parent].filter(Boolean).join(' · ');
            return '<li><span class="atsm-loc-name">' + esc(l.name) + '</span><span class="atsm-loc-meta">' + esc(bits) + '</span></li>';
          }).join('') + '</ul>' + (extra > 0 ? '<p class="atsm-more">+ ' + extra + ' autre(s) — cliquer pour tout voir</p>' : '');
        }
        return '<article class="atsm-card" data-ore-index="' + idx + '" data-search="' + esc(search) + '" data-cat="' + esc(ore.category || '') +
          '" data-systems="' + esc(systemsArr.join(',')) + '" role="button" tabindex="0">' +
          '<div class="atsm-card-head"><span class="atsm-cat">' + esc(ore.category || 'Ore') + (ore.is_volatile ? ' · VOLATILE' : '') + '</span>' +
          '<h3>' + esc(ore.name) + '</h3><p class="atsm-price">' + esc(price) + '</p></div>' +
          '<div class="atsm-locs"><strong>Lieux (' + (ore.location_count || 0) + ')</strong>' + locHtml + '</div>' +
          '<span class="atsm-open-detail">Voir le détail →</span></article>';
      }).join('');
    }
  }

  // Liens externes (target=_blank) : ouverts dans le navigateur par l'application
  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (a && /^https?:/i.test(a.href) && (a.target === '_blank' || a.origin !== location.origin)) {
      ev.preventDefault();
      parent.postMessage({ type: 'open-external', url: a.href }, location.origin);
    }
  }, true);

  // JavaScript d'origine du plugin : simulateur, calculateur, fiche détaillée
  var s = document.createElement('script');
  s.src = 'frontend.js';
  document.body.appendChild(s);
})();
