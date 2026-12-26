(function () {
  'use strict';


  var TIMER_STORAGE_KEY = 'aterre_timers_v1';
  var REFINERY_TIMER_ID = 'atsm:refinery';

  function loadSharedTimers() {
    try {
      var raw = JSON.parse(localStorage.getItem(TIMER_STORAGE_KEY)) || {};
      if (!raw.timers || typeof raw.timers !== 'object') raw.timers = {};
      return raw;
    } catch (e) {
      return { timers: {} };
    }
  }

  function saveSharedTimers(data) {
    try {
      localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(data));
      window.dispatchEvent(new StorageEvent('storage', { key: TIMER_STORAGE_KEY, newValue: JSON.stringify(data) }));
      window.dispatchEvent(new CustomEvent('atsm:refinery-timer-updated', { detail: data.timers[REFINERY_TIMER_ID] || null }));
    } catch (e) {}
  }

  function formatDurationMinSec(ms) {
    var s = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return (h ? h + ':' + p(m) : m) + ':' + p(sec);
  }

  function lower(v) { return (v || '').toLocaleLowerCase().trim(); }
  function esc(s) {
    var d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }
  function fmt(n) {
    n = Number(n) || 0;
    try { return Math.round(n).toLocaleString(); } catch (e) { return String(Math.round(n)); }
  }
  function fmtDec(n, dec) {
    n = Number(n) || 0;
    var p = Math.pow(10, dec || 2);
    return String(Math.round(n * p) / p);
  }

  function renderDetail(ore) {
    if (!ore) return '<p>Données introuvables.</p>';
    var html = '';
    html += '<div class="atsm-detail-head">';
    html += '<span class="atsm-cat">' + esc(ore.category || 'Ore');
    if (ore.is_volatile) html += ' · VOLATILE';
    html += '</span>';
    html += '<h2 id="atsm-modal-title">' + esc(ore.name) + '</h2>';
    if (ore.price_sell > 0) {
      html += '<p class="atsm-price">' + esc(fmt(ore.price_sell)) + ' aUEC / SCU <span class="atsm-muted">(moy. UEX)</span></p>';
    } else {
      html += '<p class="atsm-muted">Prix UEX non disponible</p>';
    }
    if (ore.code) html += '<p class="atsm-code">Code ' + esc(ore.code) + '</p>';
    html += '</div>';

    var locs = ore.locations || [];
    html += '<section class="atsm-detail-section">';
    html += '<h3>Tous les lieux (' + locs.length + ')</h3>';
    if (!locs.length) {
      html += '<p class="atsm-muted">UEX ne liste pas de lieux d’extraction pour ce minerai. Consulte scminer.rocks pour les hotspots community.</p>';
    } else {
      html += '<div class="atsm-detail-table-wrap"><table class="atsm-detail-table"><thead><tr>';
      html += '<th>Lieu</th><th>Système</th><th>Type</th><th>Parent</th>';
      html += '</tr></thead><tbody>';
      locs.forEach(function (loc) {
        html += '<tr>';
        html += '<td><strong>' + esc(loc.name) + '</strong></td>';
        html += '<td>' + esc(loc.system || '—') + '</td>';
        html += '<td>' + esc(loc.kind || '—') + '</td>';
        html += '<td>' + esc(loc.parent || '—') + '</td>';
        html += '</tr>';
      });
      html += '</tbody></table></div>';
    }
    html += '</section>';

    var sells = ore.sell_terminals || [];
    html += '<section class="atsm-detail-section">';
    html += '<h3>Meilleurs prix de vente UEX</h3>';
    if (!sells.length) {
      html += '<p class="atsm-muted">Aucun terminal de vente remonté pour ce nom.</p>';
    } else {
      html += '<div class="atsm-detail-table-wrap"><table class="atsm-detail-table"><thead><tr>';
      html += '<th>Prix</th><th>Terminal</th><th>Système</th>';
      html += '</tr></thead><tbody>';
      sells.forEach(function (s) {
        html += '<tr>';
        html += '<td><strong>' + esc(fmt(s.price)) + '</strong></td>';
        html += '<td>' + esc(s.terminal || s.station || '—') + '</td>';
        html += '<td>' + esc(s.system || '—') + '</td>';
        html += '</tr>';
      });
      html += '</tbody></table></div>';
    }
    html += '</section>';

    html += '<div class="atsm-detail-actions">';
    if (ore.wiki) {
      html += '<a class="atsm-btn-link" href="' + esc(ore.wiki) + '" target="_blank" rel="noopener">Wiki Star Citizen ↗</a>';
    }
    html += '<a class="atsm-btn-link" href="https://scminer.rocks/data/where-to-mine" target="_blank" rel="noopener">Voir sur scminer.rocks ↗</a>';
    html += '</div>';
    return html;
  }


  function formatMinutesHuman(totalMin) {
    var m = Math.max(0, Math.round(Number(totalMin) || 0));
    if (m === 0) return '0 min (Immédiat)';
    var h = Math.floor(m / 60);
    var rem = m % 60;
    if (h > 0) {
      return h + 'h ' + (rem < 10 ? '0' : '') + rem + 'min';
    }
    return m + ' min';
  }

  function initRefinerySimulator(root, ores, methods, stations) {
    var simOreSelect = root.querySelector('[data-atsm-sim-ore]');
    var simScuInput = root.querySelector('[data-atsm-sim-scu]');
    var simStationSelect = root.querySelector('[data-atsm-sim-station]');
    var simSortSelect = root.querySelector('[data-atsm-sim-sort]');
    var simSummaryEl = root.querySelector('[data-atsm-sim-summary]');
    var simTbody = root.querySelector('[data-atsm-sim-tbody]');

    if (!simOreSelect || !simTbody) return;

    var simOres = (ores || []).filter(function (o) { return o && o.name; });
    simOres.sort(function (a, b) { return (Number(b.price_sell) || 0) - (Number(a.price_sell) || 0); });

    simOreSelect.innerHTML = '';
    if (!simOres.length) {
      var emptyOpt = document.createElement('option');
      emptyOpt.value = '';
      emptyOpt.textContent = 'Aucun minerai (synchroniser UEX)';
      simOreSelect.appendChild(emptyOpt);
    } else {
      simOres.forEach(function (o, i) {
        var opt = document.createElement('option');
        opt.value = String(i);
        var p = Number(o.price_sell) || 0;
        opt.textContent = o.name + (p > 0 ? ' — ' + fmt(p) + ' aUEC / SCU' : ' — prix n/d');
        simOreSelect.appendChild(opt);
      });
    }

    function getSimOre() {
      var idx = parseInt(simOreSelect.value, 10);
      return (!isNaN(idx) && simOres[idx]) ? simOres[idx] : (simOres[0] || { name: 'Minerai', price_sell: 0 });
    }

    function getSimStation() {
      var id = simStationSelect ? simStationSelect.value : 'none';
      for (var i = 0; i < (stations || []).length; i++) {
        if (stations[i].id === id) return stations[i];
      }
      return (stations && stations[0]) || { id: 'none', name: 'Station neutre', bonus_pct: 0 };
    }

    function computeMethodRow(ore, rawScu, station, method) {
      var unitPrice = Math.max(0, Number(ore && ore.price_sell) || 0);
      var isRawSale = method.id === 'raw_sale';
      var baseYield = Number(method.yield) || 80;
      var bonusPct = isRawSale ? 0 : (Number(station && station.bonus_pct) || 0);
      var finalYieldPct = Math.min(100, Math.max(1, baseYield + bonusPct));
      var refinedScu = rawScu * (finalYieldPct / 100);

      var baseMin = Number(method.base_min) || 0;
      var perScuMin = Number(method.per_scu_min) || 0;
      var durationMin = isRawSale ? 0 : Math.max(1, Math.round(baseMin + (rawScu * perScuMin)));

      var flatFee = isRawSale ? 0 : (rawScu * (Number(method.cost_per_scu) || 0));
      var factorFee = isRawSale ? 0 : ((rawScu * unitPrice) * (Number(method.cost_factor) || 0));
      var totalCost = Math.round(flatFee + factorFee);

      var grossRefinedValue = refinedScu * unitPrice;
      var netProfit = isRawSale ? (rawScu * unitPrice * 0.5) : Math.max(0, grossRefinedValue - totalCost);

      return {
        method: method,
        finalYieldPct: finalYieldPct,
        refinedScu: refinedScu,
        durationMin: durationMin,
        totalCost: totalCost,
        grossRefinedValue: grossRefinedValue,
        netProfit: netProfit
      };
    }

    function renderSimulation() {
      var ore = getSimOre();
      var rawScu = Math.max(0.1, parseFloat(simScuInput && simScuInput.value) || 32);
      var station = getSimStation();
      var unitPrice = Math.max(0, Number(ore && ore.price_sell) || 0);

      if (simSummaryEl) {
        simSummaryEl.innerHTML =
          '<span><strong>Minerai :</strong> ' + esc(ore.name) + '</span>' +
          '<span><strong>Prix UEX :</strong> ' + (unitPrice > 0 ? esc(fmt(unitPrice)) + ' aUEC / SCU' : 'n/d') + '</span>' +
          '<span><strong>Lot brut :</strong> ' + esc(fmtDec(rawScu, 2)) + ' SCU</span>' +
          '<span><strong>Station :</strong> ' + esc(station.name) + (Number(station.bonus_pct) > 0 ? ' (+' + esc(station.bonus_pct) + ' %)' : '') + '</span>';
      }

      var rows = (methods || []).map(function (m) {
        return computeMethodRow(ore, rawScu, station, m);
      });

      var sortMode = simSortSelect ? simSortSelect.value : 'net_desc';
      rows.sort(function (a, b) {
        if (sortMode === 'time_asc') return a.durationMin - b.durationMin;
        if (sortMode === 'yield_desc') return b.refinedScu - a.refinedScu;
        if (sortMode === 'cost_asc') return a.totalCost - b.totalCost;
        return b.netProfit - a.netProfit;
      });

      var bestNet = -1;
      rows.forEach(function (r) {
        if (r.netProfit > bestNet) bestNet = r.netProfit;
      });

      simTbody.innerHTML = '';
      rows.forEach(function (r) {
        var isBest = bestNet > 0 && Math.abs(r.netProfit - bestNet) < 0.01;
        var tr = document.createElement('tr');
        if (isBest) tr.className = 'is-best-profit';

        tr.innerHTML =
          '<td><strong>' + esc(r.method.name) + '</strong><small>' + esc(r.method.tier || '') + '</small></td>' +
          '<td>' + esc(r.method.speed || '—') + '</td>' +
          '<td><strong>' + esc(formatMinutesHuman(r.durationMin)) + '</strong></td>' +
          '<td><strong>' + esc(fmtDec(r.refinedScu, 2)) + ' SCU</strong> <small>(' + esc(r.finalYieldPct) + ' %)</small></td>' +
          '<td>' + esc(fmt(r.totalCost)) + ' aUEC</td>' +
          '<td>' + esc(fmt(r.grossRefinedValue)) + ' aUEC</td>' +
          '<td><strong class="atsm-net-val">' + esc(fmt(r.netProfit)) + ' aUEC</strong>' + (isBest ? '<span class="atsm-best-tag">Meilleur gain</span>' : '') + '</td>';
        simTbody.appendChild(tr);
      });
    }

    [simOreSelect, simScuInput, simStationSelect, simSortSelect].forEach(function (el) {
      if (!el) return;
      el.addEventListener('change', renderSimulation);
      el.addEventListener('input', renderSimulation);
    });

    renderSimulation();
  }

  function initCalculator(root, ores, rigs, methods, stations) {
    var rigSelect = root.querySelector('[data-atsm-rig]');
    var bagProfileSelect = root.querySelector('[data-atsm-bag-profile]');
    var customScuWrap = root.querySelector('[data-atsm-custom-scu-wrap]');
    var customScuInput = root.querySelector('[data-atsm-custom-scu]');
    var fullOreSelect = root.querySelector('[data-atsm-fullcargo-ore]');
    var rigSpecsEl = root.querySelector('[data-atsm-rig-specs]');
    var rigScuEl = root.querySelector('[data-atsm-rig-scu]');
    var rigUnitEl = root.querySelector('[data-atsm-rig-unit]');
    var rigMaxEl = root.querySelector('[data-atsm-rig-max]');
    var fillFromRigBtn = root.querySelector('[data-atsm-fill-from-rig]');

    var batchOreSelect = root.querySelector('[data-atsm-batch-ore]');
    var batchQtyInput = root.querySelector('[data-atsm-batch-qty]');
    var addItemBtn = root.querySelector('[data-atsm-add-item]');
    var batchTbody = root.querySelector('[data-atsm-batch-tbody]');
    var methodSelect = root.querySelector('[data-atsm-refine-method]');
    var stationSelect = root.querySelector('[data-atsm-refine-station]');
    var methodNoteEl = root.querySelector('[data-atsm-method-note]');
    var yieldInput = root.querySelector('[data-atsm-refine-yield]');
    var crewInput = root.querySelector('[data-atsm-crew-count]');
    var orgCutInput = root.querySelector('[data-atsm-org-cut]');
    var batchScuEl = root.querySelector('[data-atsm-batch-scu]');
    var batchTotalEl = root.querySelector('[data-atsm-batch-total]');
    var batchPerCrewEl = root.querySelector('[data-atsm-batch-per-crew]');
    var copyDiscordBtn = root.querySelector('[data-atsm-copy-discord]');
    var clearBatchBtn = root.querySelector('[data-atsm-clear-batch]');
    var copyFeedbackEl = root.querySelector('[data-atsm-copy-feedback]');

    if (!rigSelect || !fullOreSelect || !batchOreSelect) return;

    var pricedOres = (ores || []).filter(function (o) { return o && o.name; });
    pricedOres.sort(function (a, b) { return (Number(b.price_sell) || 0) - (Number(a.price_sell) || 0); });

    function populateOreSelect(sel) {
      sel.innerHTML = '';
      if (!pricedOres.length) {
        var opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'Aucun minerai (synchroniser UEX)';
        sel.appendChild(opt);
        return;
      }
      pricedOres.forEach(function (o, i) {
        var opt = document.createElement('option');
        opt.value = String(i);
        var p = Number(o.price_sell) || 0;
        opt.textContent = o.name + (p > 0 ? ' — ' + fmt(p) + ' aUEC/SCU' : ' — prix n/d');
        sel.appendChild(opt);
      });
    }

    populateOreSelect(fullOreSelect);
    populateOreSelect(batchOreSelect);

    function findById(list, id) {
      for (var i = 0; i < (list || []).length; i++) {
        if (list[i].id === id) return list[i];
      }
      return (list && list[0]) || null;
    }

    function getSelectedRig() {
      return findById(rigs, rigSelect.value) || {
        name: 'MISC Prospector', type_label: 'Vaisseau de minage', scu: 32, alt_scu: 48,
        alt_label: 'Sacs ARGO (48 SCU)', crew: '1', bags: '4 × 8 SCU', lasers: '1 × S1', note: ''
      };
    }

    function getEffectiveRigScu() {
      var rig = getSelectedRig();
      var profile = bagProfileSelect ? bagProfileSelect.value : 'stock';
      if (profile === 'custom') {
        var c = parseFloat(customScuInput && customScuInput.value);
        return (!isNaN(c) && c > 0) ? c : (Number(rig.scu) || 0);
      }
      if (profile === 'alt') {
        return Number(rig.alt_scu || rig.scu) || 0;
      }
      return Number(rig.scu) || 0;
    }

    function getOreAt(idx) {
      var i = parseInt(idx, 10);
      return (!isNaN(i) && pricedOres[i]) ? pricedOres[i] : (pricedOres[0] || null);
    }

    function updateBagOptions() {
      if (!bagProfileSelect) return;
      var rig = getSelectedRig();
      var optStock = bagProfileSelect.querySelector('option[value="stock"]');
      var optAlt = bagProfileSelect.querySelector('option[value="alt"]');
      if (optStock) optStock.textContent = 'Standard (' + fmtDec(rig.scu, 2) + ' SCU)';
      if (optAlt) {
        if (Number(rig.alt_scu) && Number(rig.alt_scu) !== Number(rig.scu)) {
          optAlt.hidden = false;
          optAlt.textContent = rig.alt_label || ('Étendu (' + fmtDec(rig.alt_scu, 2) + ' SCU)');
        } else {
          optAlt.hidden = true;
          if (bagProfileSelect.value === 'alt') bagProfileSelect.value = 'stock';
        }
      }
      if (customScuWrap) {
        customScuWrap.hidden = bagProfileSelect.value !== 'custom';
      }
    }

    function updateRigSummary() {
      updateBagOptions();
      var rig = getSelectedRig();
      var ore = getOreAt(fullOreSelect.value);
      var scu = getEffectiveRigScu();
      var unitPrice = ore ? (Number(ore.price_sell) || 0) : 0;
      var maxGain = scu * unitPrice;

      if (rigScuEl) rigScuEl.textContent = fmtDec(scu, 2) + ' SCU';
      if (rigUnitEl) rigUnitEl.textContent = unitPrice > 0 ? fmt(unitPrice) + ' aUEC' : 'n/d';
      if (rigMaxEl) rigMaxEl.textContent = unitPrice > 0 ? fmt(maxGain) + ' aUEC' : 'n/d';

      if (rigSpecsEl) {
        rigSpecsEl.innerHTML =
          '<span><strong>Catégorie :</strong> ' + esc(rig.type_label || 'Engin') + '</span>' +
          '<span><strong>Équipage :</strong> ' + esc(rig.crew || '1') + '</span>' +
          '<span><strong>Soute / Sacs :</strong> ' + esc(rig.bags || (scu + ' SCU')) + '</span>' +
          '<span><strong>Équipement :</strong> ' + esc(rig.lasers || '—') + '</span>' +
          '<p>' + esc(rig.note || '') + '</p>';
      }
    }

    function applyRefineryPreset() {
      var method = findById(methods, methodSelect && methodSelect.value);
      var station = findById(stations, stationSelect && stationSelect.value);
      var baseYield = method ? (Number(method.yield) || 95) : 95;
      var bonus = (method && method.id === 'raw_sale') ? 0 : (station ? (Number(station.bonus_pct) || 0) : 0);
      var finalYield = Math.min(100, Math.max(1, baseYield + bonus));

      if (yieldInput) yieldInput.value = String(finalYield);
      if (methodNoteEl) {
        var bits = [];
        if (method) bits.push(method.note + ' (coût ~' + fmt(method.cost_per_scu) + ' aUEC/SCU)');
        if (station && station.id !== 'none') bits.push(station.ores);
        methodNoteEl.textContent = bits.join(' · ');
      }
    }

    var batchItems = [];
    if (pricedOres.length > 0) {
      batchItems.push({ oreIndex: 0, qty: 10 });
    }

    var lastSummaryText = '';

    function renderBatch() {
      if (!batchTbody) return;
      batchTbody.innerHTML = '';

      var totalScu = 0;
      var grossValue = 0;
      var linesText = [];

      batchItems.forEach(function (item, idx) {
        var ore = getOreAt(item.oreIndex);
        if (!ore) return;
        var qty = Math.max(0, Number(item.qty) || 0);
        var price = Number(ore.price_sell) || 0;
        var sub = qty * price;
        totalScu += qty;
        grossValue += sub;

        linesText.push('• ' + ore.name + ' : ' + fmtDec(qty, 2) + ' SCU × ' + fmt(price) + ' = ' + fmt(sub) + ' aUEC');

        var tr = document.createElement('tr');
        tr.innerHTML =
          '<td><strong>' + esc(ore.name) + '</strong></td>' +
          '<td>' + esc(fmtDec(qty, 2)) + ' SCU</td>' +
          '<td>' + esc(fmt(price)) + ' aUEC</td>' +
          '<td><strong>' + esc(fmt(sub)) + ' aUEC</strong></td>' +
          '<td><button type="button" class="atsm-btn-remove" data-remove-idx="' + idx + '" aria-label="Retirer">×</button></td>';
        batchTbody.appendChild(tr);
      });

      if (!batchItems.length) {
        var emptyTr = document.createElement('tr');
        emptyTr.innerHTML = '<td colspan="5" class="atsm-muted" style="text-align:center">Aucun minerai dans le lot. Ajoute une ligne ci-dessus.</td>';
        batchTbody.appendChild(emptyTr);
      }

      var method = findById(methods, methodSelect && methodSelect.value);
      var station = findById(stations, stationSelect && stationSelect.value);
      var yldPct = Math.max(1, Math.min(100, Number(yieldInput && yieldInput.value) || 95));
      var yld = yldPct / 100;
      var crew = Math.max(1, Math.floor(Number(crewInput && crewInput.value) || 1));
      var orgCutPct = Math.max(0, Math.min(90, Number(orgCutInput && orgCutInput.value) || 0));
      var orgCut = orgCutPct / 100;

      var refineFee = totalScu * (method ? (Number(method.cost_per_scu) || 0) : 0);
      var netValue = Math.max(0, (grossValue * yld) - refineFee);
      var crewPool = netValue * (1 - orgCut);
      var perCrew = crewPool / crew;

      if (batchScuEl) {
        batchScuEl.textContent = fmtDec(totalScu, 2) + ' SCU' + (refineFee > 0 ? ' (-' + fmt(refineFee) + ')' : '');
      }
      if (batchTotalEl) batchTotalEl.textContent = fmt(netValue) + ' aUEC';
      if (batchPerCrewEl) batchPerCrewEl.textContent = fmt(perCrew) + ' aUEC';

      var rig = getSelectedRig();
      lastSummaryText = [
        '**ATERRE SC MINER — Récapitulatif de session**',
        'Engin : ' + rig.name + ' (' + fmtDec(getEffectiveRigScu(), 2) + ' SCU)',
        'Raffinerie : ' + (method ? method.name : 'Standard') + ' (' + yldPct + ' %)' + (station && station.id !== 'none' ? ' @ ' + station.name : ''),
        linesText.length ? linesText.join('\n') : '• Aucun minerai',
        'Volume total : ' + fmtDec(totalScu, 2) + ' SCU | Frais raff. : ' + fmt(refineFee) + ' aUEC',
        'Gain net estimé : **' + fmt(netValue) + ' aUEC**',
        'Équipage : ' + crew + ' joueur(s) (Part Org ' + orgCutPct + ' %) → **' + fmt(perCrew) + ' aUEC / joueur**'
      ].join('\n');
    }

    rigSelect.addEventListener('change', function () {
      if (customScuInput) customScuInput.value = String(getSelectedRig().scu || 32);
      updateRigSummary();
      renderBatch();
    });
    if (bagProfileSelect) {
      bagProfileSelect.addEventListener('change', function () {
        updateRigSummary();
        renderBatch();
      });
    }
    if (customScuInput) {
      customScuInput.addEventListener('input', function () {
        updateRigSummary();
        renderBatch();
      });
    }
    fullOreSelect.addEventListener('change', updateRigSummary);

    if (fillFromRigBtn) {
      fillFromRigBtn.addEventListener('click', function () {
        var oreIdx = parseInt(fullOreSelect.value, 10) || 0;
        var scu = getEffectiveRigScu() || 1;
        batchItems = [{ oreIndex: oreIdx, qty: scu }];
        renderBatch();
      });
    }

    if (addItemBtn) {
      addItemBtn.addEventListener('click', function () {
        if (!pricedOres.length) return;
        var oreIdx = parseInt(batchOreSelect.value, 10) || 0;
        var qty = parseFloat(batchQtyInput && batchQtyInput.value);
        if (isNaN(qty) || qty <= 0) return;

        var merged = false;
        for (var i = 0; i < batchItems.length; i++) {
          if (batchItems[i].oreIndex === oreIdx) {
            batchItems[i].qty = Number(batchItems[i].qty) + qty;
            merged = true;
            break;
          }
        }
        if (!merged) {
          batchItems.push({ oreIndex: oreIdx, qty: qty });
        }
        renderBatch();
      });
    }

    if (batchTbody) {
      batchTbody.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-remove-idx]');
        if (!btn) return;
        var idx = parseInt(btn.getAttribute('data-remove-idx'), 10);
        if (!isNaN(idx) && batchItems[idx] !== undefined) {
          batchItems.splice(idx, 1);
          renderBatch();
        }
      });
    }

    if (methodSelect) {
      methodSelect.addEventListener('change', function () {
        applyRefineryPreset();
        renderBatch();
      });
    }
    if (stationSelect) {
      stationSelect.addEventListener('change', function () {
        applyRefineryPreset();
        renderBatch();
      });
    }

    [yieldInput, crewInput, orgCutInput].forEach(function (inp) {
      if (inp) inp.addEventListener('input', renderBatch);
    });

    if (clearBatchBtn) {
      clearBatchBtn.addEventListener('click', function () {
        batchItems = [];
        renderBatch();
      });
    }

    if (copyDiscordBtn) {
      copyDiscordBtn.addEventListener('click', function () {
        if (!lastSummaryText) return;
        function showCopied() {
          if (!copyFeedbackEl) return;
          copyFeedbackEl.hidden = false;
          setTimeout(function () { copyFeedbackEl.hidden = true; }, 2500);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(lastSummaryText).then(showCopied).catch(function () {});
        } else {
          var ta = document.createElement('textarea');
          ta.value = lastSummaryText;
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); showCopied(); } catch (e) {}
          document.body.removeChild(ta);
        }
      });
    }

    var refLabelInput = root.querySelector('[data-atsm-refinery-label]');
    var refMinInput = root.querySelector('[data-atsm-refinery-minutes]');
    var startRefBtn = root.querySelector('[data-atsm-start-refinery-timer]');
    var stopRefBtn = root.querySelector('[data-atsm-stop-refinery-timer]');
    var bridgeStatsEl = root.querySelector('[data-atsm-bridge-stats]');
    var bridgeLiveEl = root.querySelector('[data-atsm-bridge-live]');
    var bridgeStatusEl = root.querySelector('[data-atsm-bridge-status]');
    var manualMinOverride = false;

    function estimateRefineryMinutes(totalScu, method) {
      if (!method || method.id === 'raw_sale') return 0;
      var base = Number(method.base_min) || 60;
      var perScu = Number(method.per_scu_min) || 1;
      return Math.max(1, Math.round(base + (totalScu * perScu)));
    }

    var origApplyRefinery = applyRefineryPreset;
    applyRefineryPreset = function () {
      origApplyRefinery();
      manualMinOverride = false;
    };

    var origRenderBatch = renderBatch;
    renderBatch = function () {
      origRenderBatch();

      var totalScu = 0;
      var grossValue = 0;
      batchItems.forEach(function (item) {
        var ore = getOreAt(item.oreIndex);
        if (!ore) return;
        var qty = Math.max(0, Number(item.qty) || 0);
        var price = Number(ore.price_sell) || 0;
        totalScu += qty;
        grossValue += qty * price;
      });

      var method = findById(methods, methodSelect && methodSelect.value);
      var station = findById(stations, stationSelect && stationSelect.value);
      var yldPct = Math.max(1, Math.min(100, Number(yieldInput && yieldInput.value) || 95));
      var yld = yldPct / 100;
      var refinedScu = totalScu * yld;
      var refineFee = totalScu * (method ? (Number(method.cost_per_scu) || 0) : 0);
      var netValue = Math.max(0, (grossValue * yld) - refineFee);

      var estMin = estimateRefineryMinutes(totalScu, method);
      if (refMinInput && !manualMinOverride && estMin > 0) {
        refMinInput.value = String(estMin);
      }

      var rig = getSelectedRig();
      var rigScu = getEffectiveRigScu() || 1;
      var tripsNeeded = refinedScu > 0 ? Math.max(1, Math.ceil(refinedScu / rigScu)) : 0;

      if (bridgeStatsEl) {
        var stBonus = (method && method.id !== 'raw_sale' && station) ? (Number(station.bonus_pct) || 0) : 0;
        bridgeStatsEl.innerHTML =
          '<span><strong>Volume raffiné :</strong> ' + esc(fmtDec(refinedScu, 2)) + ' SCU (sur ' + esc(fmtDec(totalScu, 2)) + ' SCU brut)</span>' +
          '<span><strong>Frais raffinage :</strong> ' + esc(fmt(refineFee)) + ' aUEC</span>' +
          '<span><strong>Bonus station :</strong> +' + esc(stBonus) + ' %</span>' +
          '<span><strong>Trajets cargo (' + esc(rig.name) + ') :</strong> ' + esc(tripsNeeded > 0 ? tripsNeeded + ' trajet(s)' : '—') + '</span>';
      }

      refreshRefineryBridgeStatus();
    };

    function refreshRefineryBridgeStatus() {
      var shared = loadSharedTimers();
      var rt = shared.timers && shared.timers[REFINERY_TIMER_ID];
      if (!bridgeLiveEl || !bridgeStatusEl) return;
      if (!rt) {
        bridgeLiveEl.textContent = 'Aucun timer de raffinerie actif dans ATERRE Timers.';
        bridgeStatusEl.textContent = 'Prêt';
        bridgeStatusEl.className = 'atsm-bridge-badge';
        return;
      }
      var now = Date.now();
      var left = (Number(rt.end) || 0) - now;
      if (left > 0) {
        bridgeLiveEl.textContent = 'Actif : ' + rt.label + ' — fin dans ' + formatDurationMinSec(left) + ' (synchronisé avec le widget ATERRE Timers).';
        bridgeStatusEl.textContent = 'En cours';
        bridgeStatusEl.className = 'atsm-bridge-badge is-run';
      } else {
        bridgeLiveEl.textContent = 'Terminé : ' + rt.label + ' — commande raffinée prête à être récupérée !';
        bridgeStatusEl.textContent = 'Prêt à récupérer';
        bridgeStatusEl.className = 'atsm-bridge-badge is-ready';
      }
    }

    if (refMinInput) {
      refMinInput.addEventListener('input', function () {
        manualMinOverride = true;
      });
    }

    if (startRefBtn) {
      startRefBtn.addEventListener('click', function () {
        var mins = Math.max(1, Math.min(2880, parseInt(refMinInput && refMinInput.value, 10) || 60));
        var customName = (refLabelInput && refLabelInput.value.trim()) || '';
        var station = findById(stations, stationSelect && stationSelect.value);
        var method = findById(methods, methodSelect && methodSelect.value);
        var suffix = [];
        if (station && station.id !== 'none') suffix.push(station.name);
        if (method && method.id !== 'raw_sale') suffix.push(method.name);
        var label = customName || ('Raffinerie' + (suffix.length ? ' · ' + suffix.join(' / ') : ''));

        var now = Date.now();
        var shared = loadSharedTimers();
        shared.timers[REFINERY_TIMER_ID] = {
          kind: 'cd',
          label: label,
          dur: mins * 60000,
          end: now + (mins * 60000),
          notified: false,
          source: 'aterre-sc-miner'
        };
        saveSharedTimers(shared);
        refreshRefineryBridgeStatus();
      });
    }

    if (stopRefBtn) {
      stopRefBtn.addEventListener('click', function () {
        var shared = loadSharedTimers();
        if (shared.timers && shared.timers[REFINERY_TIMER_ID]) {
          delete shared.timers[REFINERY_TIMER_ID];
          saveSharedTimers(shared);
        }
        refreshRefineryBridgeStatus();
      });
    }

    window.addEventListener('storage', function (e) {
      if (e.key === TIMER_STORAGE_KEY) refreshRefineryBridgeStatus();
    });
    setInterval(refreshRefineryBridgeStatus, 1000);

    updateRigSummary();
    applyRefineryPreset();
    renderBatch();
  }

  function init(root) {
    if (!root || root.dataset.ready === '1') return;
    root.dataset.ready = '1';

    var tabs = root.querySelectorAll('[data-atsm-tab]');
    var panels = root.querySelectorAll('[data-atsm-panel]');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var name = tab.getAttribute('data-atsm-tab');
        tabs.forEach(function (t) { t.classList.toggle('is-active', t === tab); });
        panels.forEach(function (p) {
          p.classList.toggle('is-active', p.getAttribute('data-atsm-panel') === name);
        });
      });
    });

    var search = root.querySelector('[data-atsm-search]');
    var category = root.querySelector('[data-atsm-category]');
    var system = root.querySelector('[data-atsm-system]');
    var results = root.querySelector('[data-atsm-results]');
    var empty = root.querySelector('.atsm-no-results');

    function filter() {
      if (!results) return;
      var q = lower(search && search.value);
      var cat = lower(category && category.value);
      var sys = lower(system && system.value);
      var visible = 0;
      results.querySelectorAll('.atsm-card').forEach(function (card) {
        var text = lower(card.getAttribute('data-search'));
        var cardCat = lower(card.getAttribute('data-cat'));
        var systems = lower(card.getAttribute('data-systems'));
        var show = (!q || text.indexOf(q) !== -1)
          && (!cat || cardCat === cat)
          && (!sys || systems.split(',').indexOf(sys) !== -1 || systems.indexOf(sys) !== -1);
        card.hidden = !show;
        if (show) visible++;
      });
      if (empty) empty.hidden = visible !== 0;
    }

    if (search) search.addEventListener('input', filter);
    if (category) category.addEventListener('change', filter);
    if (system) system.addEventListener('change', filter);

    var data = window.ATSM_DATA || {};
    initRefinerySimulator(root, data.ores || [], data.methods || [], data.stations || []);
    initCalculator(root, data.ores || [], data.rigs || [], data.methods || [], data.stations || []);

    // Modal
    var modal = root.querySelector('[data-atsm-modal]');
    var modalBody = root.querySelector('[data-atsm-modal-body]');
    var ores = data.ores || [];

    function openDetail(index) {
      var ore = ores[index];
      if (!modal || !modalBody) return;
      modalBody.innerHTML = renderDetail(ore);
      modal.hidden = false;
      document.body.classList.add('atsm-modal-open');
    }

    function closeDetail() {
      if (!modal) return;
      modal.hidden = true;
      document.body.classList.remove('atsm-modal-open');
    }

    root.querySelectorAll('[data-atsm-close]').forEach(function (el) {
      el.addEventListener('click', closeDetail);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal && !modal.hidden) closeDetail();
    });

    if (results) {
      results.addEventListener('click', function (e) {
        var card = e.target.closest('.atsm-card');
        if (!card || !results.contains(card)) return;
        var idx = parseInt(card.getAttribute('data-ore-index'), 10);
        if (!isNaN(idx)) openDetail(idx);
      });
      results.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        var card = e.target.closest('.atsm-card');
        if (!card) return;
        e.preventDefault();
        var idx = parseInt(card.getAttribute('data-ore-index'), 10);
        if (!isNaN(idx)) openDetail(idx);
      });
    }
  }

  function start() {
    document.querySelectorAll('[data-atsm]').forEach(init);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
