"use strict";
(() => {
  // scripts/deck-debug/stub-telemetry.ts
  var FIELDS = [
    { id: "hull", label: "Coque", long_label: "Int\xE9grit\xE9 de la coque", kind: "ratio", unit: "%" },
    { id: "h2_fuel", label: "H2", long_label: "Hydrog\xE8ne", kind: "ratio", unit: "%" },
    { id: "qt_fuel", label: "QT", long_label: "Carburant quantum", kind: "ratio", unit: "%" },
    { id: "speed", label: "Vitesse", long_label: "Vitesse", kind: "scalar", unit: "m/s" },
    { id: "qt_eta", label: "ETA", long_label: "Arriv\xE9e quantum", kind: "scalar", unit: "s" },
    { id: "qt_state", label: "QT \xE9tat", long_label: "\xC9tat du quantum", kind: "enum", unit: null },
    { id: "qt_dest", label: "Destination", long_label: "Destination quantum", kind: "enum", unit: null },
    { id: "wpn_ready_count", label: "Armes pr\xEAtes", long_label: "Armes pr\xEAtes au tir", kind: "count", unit: null },
    { id: "wpn_total_count", label: "Armes totales", long_label: "Armes install\xE9es", kind: "count", unit: null },
    { id: "wpn_decoys", label: "Leurres", long_label: "Leurres restants", kind: "count", unit: null },
    { id: "shield_level", label: "Boucliers", long_label: "Niveau de bouclier", kind: "ratio", unit: "%" }
  ];
  var ACTIONS = [
    { name: "v_power_set_shields_on", category: "SPACESHIP_POWER" },
    { name: "v_power_set_shields_off", category: "SPACESHIP_POWER" },
    { name: "v_power_toggle_shields", category: "SPACESHIP_POWER" },
    { name: "v_lights", category: "LIGHTS_CONTROLLER" },
    { name: "v_eject", category: "PLAYER" },
    { name: "v_flightready", category: "PLAYER" }
  ];
  var snap = { values: {
    hull: { frac: 0.8, num: 80, text: "80 %" },
    h2_fuel: { frac: 0.64, num: 64, text: "64 %" },
    qt_fuel: { frac: 0.41, num: 41, text: "41 %" },
    speed: { num: 215, text: "215" },
    qt_eta: { num: 102, text: "1:42" },
    qt_state: { num: 0, text: "idle" },
    qt_dest: { num: 0, text: "Area18" },
    wpn_ready_count: { num: 3, text: "3" },
    wpn_total_count: { num: 5, text: "5" },
    wpn_decoys: { num: 8, text: "8" },
    shield_level: { frac: 0.5, num: 50, text: "50 %" }
  } };
  var lastTelemetry = () => snap;
  var Tel = {
    catalog: async () => FIELDS,
    actions: async () => ACTIONS,
    trigger: async (a) => {
      window.__triggers = window.__triggers || [];
      window.__triggers.push(a);
      return "ok";
    }
  };
  setInterval(() => {
    const s = (Math.random() - 0.5) * 6;
    snap.values.speed = { num: Math.max(0, 215 + s), text: String(Math.round(215 + s)) };
    window.dispatchEvent(new CustomEvent("aterre-telemetry"));
  }, 250);

  // node_modules/@tauri-apps/api/external/tslib/tslib.es6.js
  function __classPrivateFieldGet(receiver, state, kind, f) {
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a getter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot read private member from an object whose class did not declare it");
    return kind === "m" ? f : kind === "a" ? f.call(receiver) : f ? f.value : state.get(receiver);
  }
  function __classPrivateFieldSet(receiver, state, value, kind, f) {
    if (kind === "m") throw new TypeError("Private method is not writable");
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a setter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot write private member to an object whose class did not declare it");
    return kind === "a" ? f.call(receiver, value) : f ? f.value = value : state.set(receiver, value), value;
  }

  // node_modules/@tauri-apps/api/core.js
  var _Channel_instances;
  var _Channel_onmessage;
  var _Channel_nextMessageIndex;
  var _Channel_pendingMessages;
  var _Channel_messageEndIndex;
  var _Channel_deliver;
  var _Resource_rid;
  var SERIALIZE_TO_IPC_FN = "__TAURI_TO_IPC_KEY__";
  function transformCallback(callback, once = false) {
    return window.__TAURI_INTERNALS__.transformCallback(callback, once);
  }
  var Channel = class {
    constructor(onmessage) {
      _Channel_instances.add(this);
      _Channel_onmessage.set(this, void 0);
      _Channel_nextMessageIndex.set(this, 0);
      _Channel_pendingMessages.set(this, []);
      _Channel_messageEndIndex.set(this, void 0);
      __classPrivateFieldSet(this, _Channel_onmessage, onmessage || (() => {
      }), "f");
      this.id = transformCallback((rawMessage) => {
        const index = rawMessage.index;
        if ("end" in rawMessage) {
          if (index == __classPrivateFieldGet(this, _Channel_nextMessageIndex, "f")) {
            this.cleanupCallback();
          } else {
            __classPrivateFieldSet(this, _Channel_messageEndIndex, index, "f");
          }
          return;
        }
        const message = rawMessage.message;
        if (index == __classPrivateFieldGet(this, _Channel_nextMessageIndex, "f")) {
          __classPrivateFieldGet(this, _Channel_instances, "m", _Channel_deliver).call(this, message);
          __classPrivateFieldSet(this, _Channel_nextMessageIndex, __classPrivateFieldGet(this, _Channel_nextMessageIndex, "f") + 1, "f");
          while (__classPrivateFieldGet(this, _Channel_nextMessageIndex, "f") in __classPrivateFieldGet(this, _Channel_pendingMessages, "f")) {
            const message2 = __classPrivateFieldGet(this, _Channel_pendingMessages, "f")[__classPrivateFieldGet(this, _Channel_nextMessageIndex, "f")];
            __classPrivateFieldGet(this, _Channel_instances, "m", _Channel_deliver).call(this, message2);
            delete __classPrivateFieldGet(this, _Channel_pendingMessages, "f")[__classPrivateFieldGet(this, _Channel_nextMessageIndex, "f")];
            __classPrivateFieldSet(this, _Channel_nextMessageIndex, __classPrivateFieldGet(this, _Channel_nextMessageIndex, "f") + 1, "f");
          }
          if (__classPrivateFieldGet(this, _Channel_nextMessageIndex, "f") === __classPrivateFieldGet(this, _Channel_messageEndIndex, "f")) {
            this.cleanupCallback();
          }
        } else {
          __classPrivateFieldGet(this, _Channel_pendingMessages, "f")[index] = message;
        }
      });
    }
    cleanupCallback() {
      window.__TAURI_INTERNALS__.unregisterCallback(this.id);
    }
    /**
     * The handler called for every message sent by the Rust side of this channel.
     *
     * Assigning a new handler replaces the previous one; messages that arrived
     * before a handler was set are not replayed, so set it (or pass it to the
     * constructor) before sending the channel to the backend.
     */
    set onmessage(handler) {
      __classPrivateFieldSet(this, _Channel_onmessage, handler, "f");
    }
    get onmessage() {
      return __classPrivateFieldGet(this, _Channel_onmessage, "f");
    }
    [(_Channel_onmessage = /* @__PURE__ */ new WeakMap(), _Channel_nextMessageIndex = /* @__PURE__ */ new WeakMap(), _Channel_pendingMessages = /* @__PURE__ */ new WeakMap(), _Channel_messageEndIndex = /* @__PURE__ */ new WeakMap(), _Channel_instances = /* @__PURE__ */ new WeakSet(), _Channel_deliver = function _Channel_deliver2(message) {
      try {
        __classPrivateFieldGet(this, _Channel_onmessage, "f").call(this, message);
      } catch (error) {
        queueMicrotask(() => {
          throw error;
        });
      }
    }, SERIALIZE_TO_IPC_FN)]() {
      return `__CHANNEL__:${this.id}`;
    }
    toJSON() {
      return this[SERIALIZE_TO_IPC_FN]();
    }
  };
  async function invoke(cmd, args = {}, options) {
    return window.__TAURI_INTERNALS__.invoke(cmd, args, options);
  }
  var Resource = class {
    get rid() {
      return __classPrivateFieldGet(this, _Resource_rid, "f");
    }
    constructor(rid) {
      _Resource_rid.set(this, void 0);
      __classPrivateFieldSet(this, _Resource_rid, rid, "f");
    }
    /**
     * Destroys and cleans up this resource from memory.
     * **You should not call any method on this object anymore and should drop any reference to it.**
     *
     * @remarks Uses the `core:resources:allow-close` permission, which is part of
     * the `core:resources:default` permission set enabled by default.
     */
    async close() {
      return invoke("plugin:resources|close", {
        rid: this.rid
      });
    }
    async [(_Resource_rid = /* @__PURE__ */ new WeakMap(), Symbol.asyncDispose)]() {
      await this.close();
    }
  };

  // src/util.ts
  function h(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === void 0 || v === null || v === false) continue;
      if (typeof v === "function" && k.startsWith("on")) node.addEventListener(k.slice(2), v);
      else if (k === "class") node.className = String(v);
      else if (v === true) node.setAttribute(k, "");
      else node.setAttribute(k, String(v));
    }
    for (const c of children) {
      if (c === null || c === void 0 || c === false) continue;
      node.append(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
    }
    return node;
  }
  function clear(node) {
    node.replaceChildren();
  }
  var nav = new EventTarget();

  // scripts/deck-debug/stub-hub.ts
  var loadHubLayout = () => {
    try {
      return JSON.parse(localStorage.getItem("aterre_hub_layout") || "null");
    } catch {
      return null;
    }
  };
  var saveHubLayout = (layout2) => {
    localStorage.setItem("aterre_hub_layout", JSON.stringify(layout2));
  };

  // src/deckeditor.ts
  var GAP = 8;
  var ROW_H = 96;
  var NCOLS = 3;
  var DEVICE_PRESETS = [
    { name: "iPhone (390\xD7844)", w: 390, h: 844 },
    { name: "iPhone Pro Max (430\xD7932)", w: 430, h: 932 },
    { name: "Android classique (360\xD7800)", w: 360, h: 800 },
    { name: "Android grand (412\xD7915)", w: 412, h: 915 },
    { name: "iPad (820\xD71180)", w: 820, h: 1180 },
    { name: "iPad Pro (1024\xD71366)", w: 1024, h: 1366 }
  ];
  var DEVICE_W = 390;
  var wSize = (w) => Math.min(NCOLS, Math.max(1, w.size || 1));
  var wRows = (w) => Math.min(3, Math.max(1, w.h || (w.t === "route" ? 3 : w.t === "gauge" || w.t === "ship" || w.t === "graph" || w.t === "ring" ? 2 : 1)));
  var WIDGET_TYPES = [
    { t: "gauge", label: "\u{1F3AF} Jauge" },
    { t: "bar", label: "\u25AC Barre" },
    { t: "value", label: "123 Valeur" },
    { t: "pip", label: "\u283F Pips" },
    { t: "lamp", label: "\u{1F4A1} Lampe" },
    { t: "graph", label: "\u{1F4C8} Graphe" },
    { t: "ship", label: "\u{1F680} Vaisseau (boucliers)" },
    { t: "ring", label: "\u25CC Anneau boucliers" },
    { t: "toggle", label: "\u23FB Toggle (ON/OFF)" },
    { t: "button", label: "\u{1F518} Bouton" },
    { t: "route", label: "\u2611 Trajet (PC \u2192 mobile)" },
    { t: "spacer", label: "\u2423 Tuile vide (calage)" }
  ];
  var DEFAULT_LAYOUT = { pages: [
    { name: "Vol", widgets: [
      { t: "ring", label: "Boucliers", size: 2 },
      { t: "gauge", field: "hull" },
      { t: "gauge", field: "h2_fuel" },
      { t: "gauge", field: "qt_fuel" },
      { t: "value", field: "speed", size: 1 },
      { t: "value", field: "qt_eta" },
      { t: "graph", field: "speed", size: 3 },
      { t: "button", action: "v_toggle_landing_system", label: "Train" },
      { t: "button", action: "v_lights", label: "Lumi\xE8res" },
      { t: "button", action: "v_toggle_all_doors", label: "Portes" },
      { t: "button", action: "v_flightready", action2: "v_power_toggle", label: "Pr\xEAt au vol" }
    ] },
    { name: "Trajet", widgets: [
      { t: "route", size: 3, h: 3 }
    ] },
    { name: "Puissance", widgets: [
      { t: "pip", field: "pwr_weapons" },
      { t: "pip", field: "pwr_shields" },
      { t: "pip", field: "pwr_engines" },
      { t: "value", field: "pwr_all" },
      { t: "lamp", field: "ann_shld" },
      { t: "lamp", field: "ann_misl" },
      { t: "lamp", field: "ann_pwr" },
      { t: "lamp", field: "ann_cool" },
      { t: "graph", field: "main_ms", size: 3 }
    ] },
    { name: "Armes", widgets: [
      { t: "value", field: "wpn_ready_count" },
      { t: "value", field: "wpn_total_count" },
      { t: "value", field: "wpn_decoys" },
      { t: "gauge", field: "hull" },
      { t: "value", field: "qt_state" },
      { t: "value", field: "qt_dest", size: 2 },
      { t: "value", field: "qt_dist" },
      { t: "value", field: "qt_eta" },
      { t: "toggle", action: "v_power_toggle_shields", label: "Boucliers" }
    ] }
  ] };
  var norm = (l) => {
    const j = l;
    const out = j?.pages?.length ? { device: j.device, pages: j.pages.map((p) => ({ name: p.name || "Page", widgets: (p.widgets || []).map((w) => {
      const { x: _x, y: _y, ...rest } = w;
      void _x;
      void _y;
      return migrateWidget(rest);
    }) })) } : JSON.parse(JSON.stringify(DEFAULT_LAYOUT));
    if (!out.device || !out.device.w || !out.device.h) out.device = { w: 390, h: 844 };
    return out;
  };
  function migrateWidget(w) {
    if (w.t === "toggle") {
      if (w.action === "v_power_set_shields_on" || w.action === "v_power_set_shields_off") w.action = "v_power_toggle_shields";
      if (!w.action && w.action2) w.action = w.action2;
      delete w.action2;
    }
    if (w.t === "button" && w.action === "v_flightready" && !w.action2) w.action2 = "v_power_toggle";
    return w;
  }
  async function fireWidgetAction(w, el) {
    const flash = (ok) => {
      el.classList.add(ok ? "flash-ok" : "flash-err");
      window.setTimeout(() => el.classList.remove("flash-ok", "flash-err"), ok ? 900 : 1500);
    };
    let act;
    if (w.t === "toggle") {
      act = w.action || w.action2;
      if (el._setToggle) el._setToggle(!(el._getToggle ? el._getToggle() : false));
    } else if (w.t === "button") {
      const st = !!el._bstate;
      act = w.action2 ? st ? w.action2 : w.action : w.action;
      el._bstate = !st;
    } else act = w.action;
    if (!act) return;
    try {
      await Tel.trigger(act);
      flash(true);
    } catch {
      if (w.t === "button") el._bstate = !el._bstate;
      else if (w.t === "toggle" && el._setToggle && el._getToggle) el._setToggle(!el._getToggle());
      flash(false);
    }
  }
  function injectStyles() {
    if (document.getElementById("deckcss")) return;
    const st = document.createElement("style");
    st.id = "deckcss";
    st.textContent = `
#deck { position: fixed; inset: 0; background: #060708; color: #e8e4da; z-index: 90; display: flex; flex-direction: column;
  font: 500 14px/1.45 system-ui, 'Segoe UI', sans-serif; }
#deck .bar { display: flex; align-items: center; gap: 8px; padding: 10px 14px; background: #130505; border-bottom: 1px solid #2b2727; }
#deck .bar h2 { margin: 0; font-size: 14px; letter-spacing: .1em; text-transform: uppercase; }
#deck .bar h2 .gridv { color: #ef4048; font-size: 11px; text-transform: none; letter-spacing: 0; }
#deck .bar .sp { flex: 1; }
#deck .btn2 { background: #1f0708; border: 1px solid #2b2727; color: #e8e4da; border-radius: 8px; padding: 6px 12px; font-size: 13px; font-weight: 600; cursor: pointer; }
#deck .btn2:hover { border-color: #ef4048; }
#deck .btn2.on { border-color: #ef4048; color: #ef4048; background: rgba(209,35,42,.12); }
#deck .body { flex: 1; display: flex; min-height: 0; }
#deck .left { width: 240px; overflow: auto; background: #0a0303; border-right: 1px solid #2b2727; padding: 10px; }
#deck .main { flex: 1; overflow: hidden; display: flex; flex-direction: column; padding: 14px; }
#deck .right { width: 280px; overflow: auto; background: #0a0303; border-left: 1px solid #2b2727; padding: 10px; }
#deck .preview-hint { color: #96958c; font-size: 12px; margin: 0 0 10px; }
#deck .pages-list button { display: block; width: 100%; text-align: left; background: none; border: 1px solid transparent;
  color: #e8e4da; padding: 7px 10px; border-radius: 8px; cursor: pointer; font-size: 13px; }
#deck .pages-list button.on { background: #1f0708; border-color: #2b2727; }
#deck .pal button { display: block; width: 100%; margin-bottom: 6px; text-align: left; background: #1f0708;
  border: 1px solid #2b2727; color: #e8e4da; padding: 9px 12px; border-radius: 10px; cursor: pointer; font-size: 13px; font-weight: 600; }
#deck .pal button:hover { border-color: #ef4048; }

/* cadre appareil : proportions de l'\xE9cran, mis \xE0 l'\xE9chelle sans scroll ni d\xE9formation */
#deck .devbar { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; flex-wrap: wrap; }
#deck .devbar select, #deck .devbar input { background: #060708; color: #e8e4da; border: 1px solid #2b2727; border-radius: 8px; padding: 6px 8px; font-size: 12px; }
#deck .devbar input { width: 64px; }
#deck .devbar .dim { color: #96958c; font-size: 12px; }
#deck .devwrap { }
#deck .device { background: #06080b; border: 2px solid #2b2727; border-radius: 18px; padding: 10px; transform-origin: top left;
  font-family: Electrolize, Bahnschrift, 'Segoe UI', sans-serif; }
#deck .dscreen { overflow: hidden; border-radius: 10px; background: radial-gradient(120% 100% at 50% 0%, #1a0e10 0%, #060708 70%); padding: 8px; }
#deck .dscreen::-webkit-scrollbar { width: 8px; }
#deck .dscreen::-webkit-scrollbar-thumb { background: #2b2727; border-radius: 4px; }

/* la grille : S\xC9QUENCE auto-tass\xE9e (aucune coordonn\xE9e) */
#deck .grid { display: grid; grid-template-columns: repeat(3, 1fr); grid-auto-rows: ${ROW_H}px; gap: ${GAP}px; align-content: start; }
#deck .w { background: #130505; border: 1px solid #2b2727; border-radius: 12px; padding: 10px 12px; position: relative;
  min-height: 0; min-width: 0; user-select: none; overflow: hidden; display: flex; flex-direction: column; }
#deck .w .lbl { color: #96958c; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
#deck .w .val { font-size: 20px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
#deck .w .hbar { height: 5px; border-radius: 3px; background: #2b2727; margin-top: 7px; overflow: hidden; }
#deck .w .hbar i { display: block; height: 100%; width: 0; background: #34d399; border-radius: 3px; }
#deck .w svg { flex: 1; min-height: 0; width: 100%; }
#deck canvas { width: 100%; height: 100%; display: block; flex: 1; min-height: 0; }
#deck .w.sel { box-shadow: 0 0 0 1px #ef4048; }
#deck .w.editing { border-style: dashed; border-color: rgba(239,64,72,.45); cursor: move; }
#deck .w.dragging { opacity: .85; box-shadow: 0 10px 30px rgba(0,0,0,.55); z-index: 10; }
#deck .w.inserts::before { content: ''; position: absolute; inset: -8px 0 auto 0; height: 0; border-top: 3px solid #ef4048; z-index: 8; margin-top: -3px; }
#deck .delx { position: absolute; top: 5px; right: 5px; width: 22px; height: 22px; display: none; z-index: 6;
  background: rgba(239,64,72,.18); border: 1px solid rgba(239,64,72,.55); color: #ff7b81; border-radius: 6px;
  font-size: 11px; cursor: pointer; align-items: center; justify-content: center; }
#deck .w.editing .delx { display: flex; }
#deck .w.flash-ok { border-color: #34d399 !important; box-shadow: 0 0 10px rgba(51,209,122,.35); }
#deck .w.flash-err { border-color: #ef4048 !important; box-shadow: 0 0 10px rgba(239,64,72,.35); }
#deck .act-badge { position: absolute; bottom: 5px; right: 8px; top: auto; left: auto; color: #ef4048; font-size: 11px; z-index: 3; opacity: .9; }
/* Interrupteur \xE0 bascule Citizen Telemetry : slide chanfrein\xE9 + \xE9tat (rendu identique au mobile) */
#deck .w.toggle { position: relative; }
#deck .toggle .tstate { font: 400 14px/1.2 Electrolize, Bahnschrift, 'Segoe UI', sans-serif; color: #96958c;
  letter-spacing: .03em; margin-top: 3px; text-transform: uppercase; }
#deck .toggle.light-on .tstate { color: #ff7b81; }
#deck .toggle .slide { position: absolute; right: 10px; bottom: 10px; width: 40px; height: 18px;
  border: 1px solid rgba(150,149,140,.55); background: #0a0303; border-radius: 6px 0; }
#deck .toggle .slide span { position: absolute; top: 2px; bottom: 2px; left: 2px; width: 46%;
  background: #96958c; opacity: .55; border-radius: 5px 0; transition: left .15s, right .15s, background .15s, opacity .15s; }
#deck .toggle.light-on .slide { border-color: #ff7b81; background: #200c0e; }
#deck .toggle.light-on .slide span { left: auto; right: 2px; background: #e8e4da; opacity: 1; box-shadow: 0 0 9px #ff7b81; }
/* Anneau boucliers Citizen Telemetry : g\xE9om\xE9trie exacte de ShieldDiagram (220\xD7190) */
#deck .ring svg { flex: 1; min-height: 0; display: block; overflow: visible; }
#deck .ring circle { fill: none; stroke-width: 9; stroke-linecap: butt; transition: stroke .3s ease; }
#deck .ring .arc-track { stroke: #2b2727; }
#deck .ring .arcv { stroke: #ef4048; }
#deck .ring .arcv.tone-good, #deck .ring .fval.tone-good, #deck .ring .gval.tone-good { stroke: #34d399; fill: #34d399; }
#deck .ring .arcv.tone-caution, #deck .ring .fval.tone-caution, #deck .ring .gval.tone-caution { stroke: #fbbf24; fill: #fbbf24; }
#deck .ring .arcv.tone-danger, #deck .ring .fval.tone-danger, #deck .ring .gval.tone-danger { stroke: #ef4048; fill: #ef4048; }
#deck .ring .fval, #deck .ring .gval { stroke: none; }
#deck .ring text { font-family: Electrolize, Bahnschrift, 'Segoe UI', sans-serif; text-anchor: middle; }
#deck .ring .fnum, #deck .ring .glbl { fill: #96958c; font-size: 8px; font-weight: 600; letter-spacing: .08em; }
#deck .ring .fval { font-size: 12px; font-weight: 700; }
#deck .ring .fval.tone-none { fill: #96958c; }
#deck .ring .gval { font-size: 15px; font-weight: 700; fill: #ff7b81; }
#deck .ring .ship { fill: #320d0f; stroke: #ef4048; stroke-width: 1.5; stroke-linejoin: round; }
#deck .ring .ship.tone-caution { stroke: #fbbf24; fill: #33151a; }
#deck .ring .ship.tone-danger { stroke: #ef4048; fill: #33151a; }
#deck .w.spacer { background: repeating-linear-gradient(135deg, #0f0708 0 10px, #1a0d0e 10px 20px); }
#deck .w.spacer .slbl { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  color: #4a3a3c; font-size: 11px; text-transform: uppercase; letter-spacing: .1em; }
#deck .ghost { position: fixed; z-index: 99; pointer-events: none; background: #130505; border: 1px solid #ef4048;
  border-radius: 10px; opacity: .92; box-shadow: 0 10px 28px rgba(0,0,0,.55); padding: 6px 12px; color: #e8e4da; font-size: 12px; font-weight: 600; }

#deck .prop { margin-bottom: 10px; }
#deck .prop label { display: block; color: #96958c; font-size: 11px; text-transform: uppercase; margin-bottom: 4px; }
#deck .prop select, #deck .prop input { width: 100%; background: #060708; color: #e8e4da; border: 1px solid #2b2727; border-radius: 8px; padding: 8px; font-size: 13px; }
#deck .acur { background: #1f0708; border: 1px solid #2b2727; border-left: 3px solid #ef4048; border-radius: 8px; padding: 7px 10px; font-size: 12px; color: #96958c; margin-bottom: 6px; }
#deck .acur b { color: #ef4048; font-family: ui-monospace, monospace; }
#deck .apick input { width: 100%; background: #060708; color: #e8e4da; border: 1px solid #2b2727; border-radius: 8px; padding: 8px; font-size: 13px; margin-bottom: 6px; }
#deck .alist { max-height: 300px; overflow: auto; border: 1px solid #2b2727; border-radius: 8px; }
#deck .alist button { display: block; width: 100%; text-align: left; background: none; border: 0; border-bottom: 1px solid #221f1f; color: #e8e4da; padding: 7px 10px; font-size: 12px; cursor: pointer; }
#deck .alist button:hover { background: #1f0708; }
#deck .alist button.on { color: #ef4048; background: #1f0708; }
#deck .acat { padding: 5px 10px 3px; font-size: 10px; text-transform: uppercase; letter-spacing: .08em; color: #96958c; background: #0a0303; position: sticky; top: 0; }
body.deck-noselect { user-select: none; }
`;
    document.head.append(st);
  }
  function buildWidget(w) {
    const d = h("div", { class: "w" });
    const vals = (snap2) => snap2?.values || {};
    const mk = (cls, txt) => {
      const e = h("div", { class: cls });
      e.textContent = txt;
      return e;
    };
    let update = () => void 0;
    switch (w.t) {
      case "gauge": {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 100 62");
        const p = (stroke) => {
          const e = document.createElementNS("http://www.w3.org/2000/svg", "path");
          e.setAttribute("d", "M 14 54 A 40 40 0 1 1 86 54");
          e.setAttribute("fill", "none");
          e.setAttribute("stroke-width", "9");
          e.setAttribute("stroke-linecap", "round");
          e.setAttribute("pathLength", "100");
          e.setAttribute("stroke", stroke);
          return e;
        };
        svg.append(p("#2b2727"));
        const arc = p("#34d399");
        arc.setAttribute("stroke-dasharray", "0 100");
        svg.append(arc);
        const gv = mk("val", "\u2014");
        gv.style.fontSize = "16px";
        d.append(mk("lbl", w.label || fieldLabel(w.field)), svg, gv);
        update = (snap2) => {
          const f = w.field ? vals(snap2)[w.field] : void 0;
          const frac = f?.frac != null ? Math.max(0, Math.min(1, f.frac)) : null;
          arc.setAttribute("stroke-dasharray", (frac == null ? 0 : Math.round(frac * 100)) + " 100");
          arc.setAttribute("stroke", frac == null ? "#96958c" : frac < 0.15 ? "#ef4048" : frac < 0.35 ? "#fbbf24" : "#34d399");
          gv.textContent = f ? f.text || "\u2014" : "\u2014";
        };
        break;
      }
      case "bar": {
        const b = h("div", { class: "hbar" });
        b.append(h("i"));
        d.append(mk("lbl", w.label || fieldLabel(w.field)), mk("val", "\u2014"), b);
        const val = d.querySelector(".val"), fill = d.querySelector(".hbar i");
        update = (snap2) => {
          const f = w.field ? vals(snap2)[w.field] : void 0;
          const frac = f?.frac != null ? Math.max(0, Math.min(1, f.frac)) : null;
          fill.style.width = (frac == null ? 0 : Math.round(frac * 100)) + "%";
          val.textContent = f ? f.text || "\u2014" : "\u2014";
        };
        break;
      }
      case "value": {
        d.append(mk("lbl", w.label || fieldLabel(w.field)), mk("val", "\u2014"));
        const val = d.querySelector(".val");
        update = (snap2) => {
          const f = w.field ? vals(snap2)[w.field] : void 0;
          val.textContent = f ? f.text ?? String(f.num ?? "\u2014") : "\u2014";
        };
        break;
      }
      case "pip": {
        const box = h("div", { style: "display:flex;gap:3px;margin-top:8px;flex:1;align-items:stretch" });
        d.append(mk("lbl", w.label || fieldLabel(w.field)), box);
        update = (snap2) => {
          const f = w.field ? vals(snap2)[w.field] : void 0;
          const n = f?.num != null ? Math.round(f.num) : null, max = f?.max != null ? Math.round(f.max) : null;
          clear(box);
          if (max) for (let i = 0; i < max; i++) box.append(h("i", { style: `flex:1;border-radius:2px;background:${i < (n || 0) ? "#ef4048" : "#2b2727"}` }));
          else box.textContent = "\u2014";
        };
        break;
      }
      case "lamp": {
        d.append(mk("lbl", w.label || fieldLabel(w.field)), h(
          "div",
          { style: "flex:1;display:flex;align-items:center" },
          h("span", { class: "lampdot", style: "display:inline-block;width:18px;height:18px;border-radius:50%;background:#2b2727" })
        ), mk("val", "\u2014"));
        const dot = d.querySelector(".lampdot"), val = d.querySelector(".val");
        val.style.fontSize = "13px";
        update = (snap2) => {
          const f = w.field ? vals(snap2)[w.field] : void 0;
          const on = stateOn(f);
          dot.style.background = on ? "#ef4048" : "#2b2727";
          dot.style.boxShadow = on ? "0 0 8px #ef4048" : "none";
          val.textContent = f ? f.text || (on ? "alerte" : "nominal") : "\u2014";
          val.style.color = on ? "#ef4048" : "#96958c";
        };
        break;
      }
      case "graph": {
        d.append(mk("lbl", w.label || fieldLabel(w.field)));
        const cv = document.createElement("canvas");
        d.append(cv);
        update = () => drawGraph(cv, w.field && graphSamples.get(w.field) || []);
        break;
      }
      case "ring": {
        const CX = 110, CY = 95, R = 58, LR = 82, SEG = 90, GAP2 = 8, SPAN = SEG - GAP2;
        const KEYS = ["shield_front", "shield_right", "shield_back", "shield_left"];
        d.classList.add("ring");
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 220 190");
        const mkEl = (tag, cls) => {
          const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
          if (cls) e.setAttribute("class", cls);
          return e;
        };
        const arcs = [], fvals = [];
        for (let i = 0; i < 4; i++) {
          const mid = i * SEG;
          const track = mkEl("circle", "arc-track");
          track.setAttribute("cx", String(CX));
          track.setAttribute("cy", String(CY));
          track.setAttribute("r", String(R));
          track.setAttribute("pathLength", "360");
          track.setAttribute("stroke-dasharray", SPAN + " 360");
          track.setAttribute("transform", "rotate(" + (mid - SPAN / 2 - 90) + " " + CX + " " + CY + ")");
          svg.append(track);
          const arc = mkEl("circle", "arcv");
          arc.setAttribute("cx", String(CX));
          arc.setAttribute("cy", String(CY));
          arc.setAttribute("r", String(R));
          arc.setAttribute("pathLength", "360");
          arc.setAttribute("stroke-dasharray", "0 360");
          svg.append(arc);
          arcs.push(arc);
          const rad = (mid - 90) * Math.PI / 180;
          const px = CX + LR * Math.cos(rad), py = CY + LR * Math.sin(rad);
          const num = mkEl("text", "fnum");
          num.setAttribute("x", px.toFixed(1));
          num.setAttribute("y", (py - 5).toFixed(1));
          num.textContent = String(i + 1);
          const val = mkEl("text", "fval tone-none");
          val.setAttribute("x", px.toFixed(1));
          val.setAttribute("y", (py + 8).toFixed(1));
          val.textContent = "\u2014";
          svg.append(num, val);
          fvals.push(val);
        }
        const shipPath = mkEl("path", "ship");
        shipPath.setAttribute("d", "M110 58 117 74 128 80 124 96 110 91 96 96 92 80 103 74Z");
        const gval = mkEl("text", "gval tone-none");
        gval.setAttribute("x", "110");
        gval.setAttribute("y", "125");
        gval.textContent = "\u2014";
        const glbl = mkEl("text", "glbl");
        glbl.setAttribute("x", "110");
        glbl.setAttribute("y", "136");
        glbl.textContent = "GLOBAL";
        svg.append(shipPath, gval, glbl);
        d.append(mk("lbl", w.label || "Boucliers"), svg);
        update = (snap2) => {
          const v = vals(snap2);
          let sum = 0, n = 0;
          const pcOf = (f) => f?.frac != null ? Math.round(Math.max(0, Math.min(1, f.frac)) * 100) : null;
          for (let i = 0; i < 4; i++) {
            const pc = pcOf(v[KEYS[i]]);
            const mid = i * SEG;
            const span = pc == null ? 0 : SPAN * pc / 100;
            const tone = pc == null ? "none" : pc >= 60 ? "good" : pc >= 30 ? "caution" : "danger";
            arcs[i].setAttribute("stroke-dasharray", span + " 360");
            arcs[i].setAttribute("transform", "rotate(" + (mid - span / 2 - 90) + " " + CX + " " + CY + ")");
            arcs[i].setAttribute("class", "arcv tone-" + tone);
            fvals[i].textContent = pc == null ? "\u2014" : pc + "%";
            fvals[i].setAttribute("class", "fval tone-" + tone);
            if (pc != null) {
              sum += pc;
              n++;
            }
          }
          gval.textContent = n ? Math.round(sum / n) + "%" : "\u2014";
          gval.setAttribute("class", "gval " + (n ? sum / n >= 60 ? "tone-good" : sum / n >= 30 ? "tone-caution" : "tone-danger" : "tone-none"));
          const hull = v.hull?.frac != null ? v.hull.frac * 100 : null;
          shipPath.setAttribute("class", "ship" + (hull == null ? "" : hull >= 60 ? "" : hull >= 30 ? " tone-caution" : " tone-danger"));
        };
        break;
      }
      case "ship": {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 120 70");
        svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
        const rect = (x, y, w2, h2) => {
          const r = document.createElementNS("http://www.w3.org/2000/svg", "rect");
          r.setAttribute("x", String(x));
          r.setAttribute("y", String(y));
          r.setAttribute("width", String(w2));
          r.setAttribute("height", String(h2));
          r.setAttribute("rx", "4");
          r.setAttribute("fill", "#2b2727");
          svg.append(r);
          return r;
        };
        const hull = rect(30, 10, 60, 50);
        hull.setAttribute("stroke", "#1f0708");
        const fl = rect(20, 10, 9, 50), fr = rect(91, 10, 9, 50), ff = rect(30, 2, 60, 7), fb = rect(30, 61, 60, 7);
        d.append(mk("lbl", w.label || "Boucliers"), svg);
        update = (snap2) => {
          const v = vals(snap2);
          for (const [el, f] of [[fl, v.shield_left], [fr, v.shield_right], [ff, v.shield_front], [fb, v.shield_back]]) {
            const frac = f?.frac;
            el.setAttribute("fill", frac == null ? "#2b2727" : frac < 0.15 ? "#ef4048" : frac < 0.35 ? "#fbbf24" : "#34d399");
          }
        };
        break;
      }
      case "toggle": {
        d.classList.add("toggle");
        const chip = h("span", { class: "tstate" }, "OFF");
        d.append(mk("lbl", w.label || "Toggle"), chip, h("span", { class: "slide" }, h("span")));
        let st = false;
        d._getToggle = () => st;
        d._setToggle = (v) => {
          st = !!v;
          chip.textContent = st ? "ON" : "OFF";
          d.classList.toggle("light-on", st);
        };
        d._setToggle(false);
        update = (snap2) => {
          const f = w.field ? vals(snap2)[w.field] : void 0;
          if (f) d._setToggle(stateOn(f));
          else d._setToggle(st);
        };
        break;
      }
      case "route": {
        d.classList.add("route");
        d.append(
          mk("lbl", w.label || "Trajet"),
          h(
            "div",
            { class: "rph", style: "flex:1;display:flex;align-items:center;justify-content:center;text-align:center;color:#96958c;font-size:12px;padding:8px" },
            "Route en cours + courses du jour \u2014 donn\xE9es pouss\xE9es par l\u2019onglet Trajet du PC (rafra\xEEchi toutes les 8 s sur le mobile)."
          )
        );
        break;
      }
      case "spacer": {
        d.classList.add("spacer");
        break;
      }
      case "button": {
        d.style.padding = "0";
        d.style.border = "0";
        d.style.background = "none";
        d.append(h("button", { class: "btn2", style: "width:100%;height:100%;min-height:52px;" }, w.label || w.action || "?"));
        break;
      }
    }
    return { el: d, update };
  }
  function stateOn(f) {
    if (!f) return false;
    if (f.on === true) return true;
    if (f.on === false) return false;
    const t = String(f.text || "").trim().toUpperCase();
    if (t === "ON" || t === "TRUE" || t === "OUI") return true;
    if (t === "OFF" || t === "FALSE" || t === "NON") return false;
    if (typeof f.num === "number") return f.num > 0;
    return false;
  }
  var FIELDS_CACHE = [];
  var ACTIONS_CACHE = [];
  var graphSamples = /* @__PURE__ */ new Map();
  function sampleGraphs(snap2) {
    const v = snap2?.values || {};
    for (const w of layout.pages[curPage]?.widgets || []) {
      if (w.t !== "graph" || !w.field) continue;
      const f = v[w.field];
      if (f?.num != null) {
        const arr = graphSamples.get(w.field) || [];
        arr.push(f.num);
        if (arr.length > 90) arr.shift();
        graphSamples.set(w.field, arr);
      }
    }
  }
  function drawGraph(cv, samples) {
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const W = cv.clientWidth || 300, H = cv.clientHeight || 60;
    cv.width = W * devicePixelRatio;
    cv.height = H * devicePixelRatio;
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (samples.length < 2) return;
    const min = Math.min(...samples), max = Math.max(...samples), rng = max - min || 1;
    ctx.strokeStyle = "#2b2727";
    ctx.beginPath();
    ctx.moveTo(0, H / 2);
    ctx.lineTo(W, H / 2);
    ctx.stroke();
    ctx.strokeStyle = "#ef4048";
    ctx.lineWidth = 2;
    ctx.beginPath();
    samples.forEach((s, i) => {
      const x = i / (samples.length - 1) * (W - 4) + 2;
      const y = H - 6 - (s - min) / rng * (H - 12);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.stroke();
    ctx.lineWidth = 1;
  }
  function fieldLabel(id) {
    if (!id) return "\u2014";
    const meta = FIELDS_CACHE.find((f) => f.id === id);
    return meta ? meta.long_label || meta.label : id || "\u2014";
  }
  function buildActionPicker(onPick, current, withNone = false) {
    const wrap = h("div", { class: "apick" });
    let cur = current;
    const banner = h("div", { class: "acur" });
    const paintBanner = () => {
      clear(banner);
      if (cur) banner.append("\u26A1 Action courante : ", h("b", {}, cur));
      else banner.append(withNone ? "Aucune action" : "Action non d\xE9finie");
    };
    paintBanner();
    const input = h("input", { type: "search", placeholder: "\u{1F50D} Rechercher une action\u2026" });
    const list = h("div", { class: "alist" });
    const markSel = (name) => {
      for (const b of [...list.querySelectorAll("button")]) b.classList.toggle("on", b.dataset.aname === name);
    };
    const renderList = () => {
      clear(list);
      const q = input.value.trim().toLowerCase();
      const cats = /* @__PURE__ */ new Map();
      for (const a of ACTIONS_CACHE) {
        if (q && !a.name.toLowerCase().includes(q) && !a.category.toLowerCase().includes(q)) continue;
        if (!cats.has(a.category)) cats.set(a.category, []);
        cats.get(a.category).push(a);
      }
      for (const [cat, items] of [...cats.entries()].sort()) {
        list.append(h("div", { class: "acat" }, cat));
        for (const a of items) {
          const b = h("button", { type: "button", class: cur === a.name ? "on" : "", "data-aname": a.name }, a.name);
          b.addEventListener("click", () => {
            cur = a.name;
            onPick(a.name);
            markSel(a.name);
            paintBanner();
          });
          list.append(b);
        }
      }
      if (!list.children.length) list.append(h("p", { class: "preview-hint", style: "padding:8px" }, "Aucune action trouv\xE9e."));
    };
    input.addEventListener("input", renderList);
    renderList();
    wrap.append(banner, input, list);
    return wrap;
  }
  function buildFieldPicker(onPick, current, withNone = false) {
    const wrap = h("div", { class: "apick" });
    let cur = current;
    const banner = h("div", { class: "acur" });
    const paintBanner = () => {
      clear(banner);
      if (cur) banner.append("Champ reli\xE9 : ", h("b", {}, fieldLabel(cur)), " ", h("span", { style: "opacity:.7" }, "(" + cur + ")"));
      else banner.append("Aucun champ");
    };
    paintBanner();
    const input = h("input", { type: "search", placeholder: "\u{1F50D} Rechercher un champ\u2026" });
    const list = h("div", { class: "alist" });
    const renderList = () => {
      clear(list);
      const q = input.value.trim().toLowerCase();
      const cats = /* @__PURE__ */ new Map();
      for (const f of FIELDS_CACHE) {
        if (q && !f.id.toLowerCase().includes(q) && !(f.long_label || f.label || "").toLowerCase().includes(q) && !f.kind.toLowerCase().includes(q)) continue;
        if (!cats.has(f.kind)) cats.set(f.kind, []);
        cats.get(f.kind).push(f);
      }
      for (const [kind, items] of [...cats.entries()].sort()) {
        list.append(h("div", { class: "acat" }, kind));
        for (const f of items) {
          const b = h(
            "button",
            { type: "button", class: cur === f.id ? "on" : "", "data-fid": f.id },
            (f.long_label || f.label) + (f.unit ? " (" + f.unit + ")" : "")
          );
          b.addEventListener("click", () => {
            cur = f.id;
            onPick(f.id);
            renderList();
            paintBanner();
          });
          list.append(b);
        }
      }
      if (!list.children.length) list.append(h("p", { class: "preview-hint", style: "padding:8px" }, "Aucun champ trouv\xE9."));
    };
    input.addEventListener("input", renderList);
    renderList();
    wrap.append(banner, input, list);
    return wrap;
  }
  var layout = norm(loadHubLayout());
  var curPage = 0;
  var selected = null;
  var editMode = false;
  var dragJustNow = false;
  var cleanupFns = [];
  function openDeckEditor() {
    injectStyles();
    const root = document.createElement("div");
    root.id = "deck";
    document.body.append(root);
    document.body.style.overflow = "hidden";
    let built = [];
    const close = () => {
      root.remove();
      document.body.style.overflow = "";
      cleanupFns.forEach((f) => f());
      cleanupFns = [];
      saveHubLayout(layout);
    };
    const onTel = (e) => {
      if (!root.isConnected) return;
      const snap2 = e.detail;
      sampleGraphs(snap2);
      for (const b of built) b.update(snap2);
    };
    window.addEventListener("aterre-telemetry", onTel);
    cleanupFns.push(() => window.removeEventListener("aterre-telemetry", onTel));
    void Tel.catalog().then((f) => {
      FIELDS_CACHE.length = 0;
      FIELDS_CACHE.push(...f);
      paintPreview();
      paintProps();
    });
    void Tel.actions().then((a) => {
      ACTIONS_CACHE.length = 0;
      ACTIONS_CACHE.push(...a);
      paintProps();
    });
    const savedMsg = h("span", { style: "color:#34d399;font-size:12px;display:none" }, "\u2713 pouss\xE9 au hub");
    const editBtn = h("button", { class: "btn2", type: "button", title: "Mode \xE9dition : d\xE9placer (glisser), largeur/hauteur (r\xE9glages \xE0 droite), supprimer" }, "\u270F\uFE0F \xC9dition");
    editBtn.addEventListener("click", () => {
      editMode = !editMode;
      editBtn.classList.toggle("on", editMode);
      editBtn.textContent = editMode ? "\u2713 Quitter l\u2019\xE9dition" : "\u270F\uFE0F \xC9dition";
      paintPreview();
      if (editMode) paintProps();
    });
    const bar = h(
      "div",
      { class: "bar" },
      h("h2", {}, "\u2708 \xC9diteur du tableau de bord mobile ", h("span", { class: "gridv" }, "\xB7 v4 s\xE9quence")),
      editBtn,
      savedMsg,
      h("span", { class: "sp" }),
      h("button", { class: "btn2", type: "button", onclick: () => {
        layout = norm(loadHubLayout());
        paintAll();
      } }, "\u21BA Recharger"),
      h("button", { class: "btn2", type: "button", onclick: () => {
        saveHubLayout(layout);
        savedMsg.style.display = "inline";
        window.setTimeout(() => {
          savedMsg.style.display = "none";
        }, 1500);
      } }, "\u{1F4BE} Enregistrer & pousser"),
      h("button", { class: "btn2", type: "button", onclick: () => {
        saveHubLayout(layout);
        close();
      } }, "\u2715 Fermer")
    );
    const pagesList = h("div", { class: "pages-list" });
    const left = h(
      "div",
      { class: "left" },
      h("p", { class: "preview-hint" }, "Pages"),
      pagesList,
      h(
        "div",
        { style: "margin-top:8px;display:flex;gap:6px;flex-wrap:wrap" },
        h("button", { class: "btn2", type: "button", onclick: () => {
          const name = window.prompt("Nom de la page :", "Page " + (layout.pages.length + 1));
          if (!name) return;
          layout.pages.push({ name, widgets: [] });
          curPage = layout.pages.length - 1;
          selected = null;
          paintAll();
        } }, "+ Page"),
        h("button", { class: "btn2", type: "button", onclick: () => {
          const name = window.prompt("Nouveau nom :", layout.pages[curPage]?.name || "");
          if (!name) return;
          layout.pages[curPage].name = name;
          paintPages();
        } }, "\u270E"),
        h("button", { class: "btn2", type: "button", onclick: () => {
          if (layout.pages.length <= 1) {
            window.alert("Il faut au moins une page.");
            return;
          }
          if (!window.confirm("Supprimer \xAB " + layout.pages[curPage].name + " \xBB ?")) return;
          layout.pages.splice(curPage, 1);
          curPage = 0;
          selected = null;
          paintAll();
        } }, "\u{1F5D1}")
      ),
      h("p", { class: "preview-hint", style: "margin-top:16px" }, "Widgets \u2014 clic pour ajouter (en fin de page)"),
      (() => {
        const pal = h("div", { class: "pal" });
        for (const p of WIDGET_TYPES) {
          pal.append(h("button", { type: "button", onclick: () => {
            const w = p.t === "button" ? { t: "button", action: "v_lights", label: "Lumi\xE8res" } : p.t === "toggle" ? { t: "toggle", action: "v_power_toggle_shields", label: "Boucliers" } : p.t === "route" ? { t: "route", size: 3, h: 3 } : p.t === "spacer" ? { t: "spacer" } : { t: p.t, field: defaultFieldFor(p.t) };
            if (p.t === "ship" || p.t === "graph") {
              w.size = 2;
              w.h = 2;
            }
            layout.pages[curPage].widgets.push(w);
            selected = layout.pages[curPage].widgets.length - 1;
            paintAll();
          } }, p.label));
        }
        return pal;
      })()
    );
    function defaultFieldFor(t) {
      if (t === "pip") return "pwr_weapons";
      if (t === "lamp") return "ann_shld";
      if (t === "graph") return "speed";
      if (t === "toggle" || t === "ship") return "hull";
      return "hull";
    }
    const grid = h("div", { class: "grid" });
    const screen = h("div", { class: "dscreen" }, grid);
    const device = h("div", { class: "device" }, screen);
    const deviceWrap = h("div", { style: "flex:0 0 auto;overflow:hidden" }, device);
    let deviceScale = 1;
    function fitDevice() {
      const dw = layout.device?.w || 390, dh = layout.device?.h || 844;
      const availW = Math.max(240, main.clientWidth - 46);
      const availH = Math.max(240, main.clientHeight - 118);
      deviceScale = Math.min(availW / (dw + 24), availH / (dh + 24), 1.6);
      device.style.transform = "scale(" + deviceScale + ")";
      deviceWrap.style.width = (dw + 24) * deviceScale + "px";
      deviceWrap.style.height = (dh + 24) * deviceScale + "px";
      deviceWrap.style.marginLeft = Math.max(0, (availW - (dw + 24) * deviceScale) / 2) + "px";
    }
    const devSel = h("select");
    const devW = h("input", { type: "number", min: "240", max: "1600", title: "Largeur logique en px" });
    const devH = h("input", { type: "number", min: "320", max: "2160", title: "Hauteur logique en px" });
    const applyDevice = (w, hh) => {
      layout.device = { w, h: hh };
      DEVICE_W = w;
      screen.style.width = w + "px";
      screen.style.height = hh + "px";
      devW.value = String(w);
      devH.value = String(hh);
      fitDevice();
      paintPreview();
    };
    devSel.append(h("option", { value: "" }, "\u{1F4F1} Appareil\u2026"));
    for (const p of DEVICE_PRESETS) {
      const o = h("option", { value: p.w + "x" + p.h }, p.name);
      if (layout.device?.w === p.w && layout.device?.h === p.h) o.selected = true;
      devSel.append(o);
    }
    devSel.addEventListener("change", () => {
      const [w, hh] = (devSel.value || "").split("x").map(Number);
      if (w && hh) applyDevice(w, hh);
    });
    for (const inp of [devW, devH]) inp.addEventListener("change", () => {
      const w = Math.max(240, Math.min(1600, Number(devW.value) || 390));
      const hh = Math.max(320, Math.min(2160, Number(devH.value) || 844));
      applyDevice(w, hh);
      devSel.value = "";
    });
    const ro = new ResizeObserver(() => fitDevice());
    ro.observe(document.body);
    cleanupFns.push(() => ro.disconnect());
    const devbar = h(
      "div",
      { class: "devbar" },
      h("span", { class: "dim" }, "\u{1F4F1} Proportions de ton \xE9cran :"),
      devSel,
      devW,
      h("span", { class: "dim" }, "\xD7"),
      devH,
      h("span", { class: "dim" }, "px (logique)")
    );
    const main = h(
      "div",
      { class: "main" },
      h("p", { class: "preview-hint" }, "Les tuiles remplissent la grille dans l\u2019ordre \u2014 jamais de trou, jamais de chevauchement. \u270F\uFE0F \xC9dition : glisse une tuile DEVANT une autre pour la placer, \u2715 pour supprimer. Hors \xE9dition, un clic ouvre les r\xE9glages."),
      devbar,
      deviceWrap
    );
    const props = h("div", { class: "right" });
    root.append(bar, h("div", { class: "body" }, left, main, props));
    function paintAll() {
      paintPages();
      paintPreview();
      paintProps();
      saveHubLayout(layout);
    }
    function paintPages() {
      clear(pagesList);
      layout.pages.forEach((p, i) => {
        pagesList.append(h("button", { class: i === curPage ? "on" : "", type: "button", onclick: () => {
          curPage = i;
          selected = null;
          paintAll();
        } }, p.name + " (" + p.widgets.length + ")"));
      });
    }
    function startDrag(e, d, fromIdx) {
      e.preventDefault();
      const startX = e.clientX, startY = e.clientY;
      let moved = false;
      let insertAt = fromIdx;
      const ghost = h("div", { class: "ghost" }, "\u283F " + (d.querySelector(".lbl")?.textContent || "tuile"));
      root.append(ghost);
      const moveGhost = (x, y) => {
        ghost.style.left = x + 12 + "px";
        ghost.style.top = y - 12 + "px";
      };
      moveGhost(e.clientX, e.clientY);
      const move = (ev) => {
        if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 8) return;
        moved = true;
        document.body.classList.add("deck-noselect");
        d.classList.add("dragging");
        moveGhost(ev.clientX, ev.clientY);
        const tiles = [...grid.children];
        let target = null;
        for (const sib of tiles) {
          if (sib === d) continue;
          const r = sib.getBoundingClientRect();
          if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top - 6 && ev.clientY <= r.bottom + 6) target = sib;
        }
        for (const sib of tiles) sib.classList.toggle("inserts", !!(sib === target && sib !== d));
        insertAt = target ? Number(target.dataset.idx) : fromIdx;
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        ghost.remove();
        document.body.classList.remove("deck-noselect");
        d.classList.remove("dragging");
        for (const sib of grid.children) sib.classList.remove("inserts");
        if (moved && insertAt !== fromIdx) {
          const ws = layout.pages[curPage].widgets;
          const [moved2] = ws.splice(fromIdx, 1);
          ws.splice(insertAt, 0, moved2);
          selected = insertAt;
          dragJustNow = true;
          window.setTimeout(() => {
            dragJustNow = false;
          }, 350);
          paintAll();
        } else if (!moved) {
          selected = fromIdx;
          paintPreview();
          paintProps();
        }
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    }
    function paintPreview() {
      clear(grid);
      built = [];
      const snap2 = lastTelemetry();
      const page = layout.pages[curPage];
      if (!page) return;
      page.widgets.forEach((w, i) => {
        const bw = buildWidget(w);
        const d = bw.el;
        d.style.gridColumn = "span " + wSize(w);
        d.style.gridRow = "span " + wRows(w);
        if (i === selected) d.classList.add("sel");
        if (editMode) d.classList.add("editing");
        d.dataset.idx = String(i);
        if ((w.action || w.action2) && w.t !== "button") {
          d.classList.add("act");
          const title = w.t === "toggle" ? "Toggle : " + (w.action || "?") : "Action au clic : " + (w.action || "?");
          d.append(h("span", { class: "act-badge", title }, "\u26A1"));
        }
        if (editMode && w.t === "spacer") {
          d.append(h("span", { class: "slbl" }, "vide"));
        }
        if (editMode) {
          const delx = h("button", { class: "delx", type: "button", title: "Supprimer cette tuile" }, "\u2715");
          delx.addEventListener("click", (e) => {
            e.stopPropagation();
            page.widgets.splice(i, 1);
            selected = null;
            paintAll();
          });
          d.append(delx);
        }
        d.addEventListener("pointerdown", (e) => {
          if (!editMode || e.button !== 0) return;
          if (e.target.closest(".delx")) return;
          startDrag(e, d, i);
        });
        d.addEventListener("click", (e) => {
          if (dragJustNow) return;
          if (e.target.closest(".delx")) return;
          const fire = !editMode && !!(w.action || w.action2) && w.t !== "spacer";
          selected = i;
          paintPreview();
          paintProps();
          if (fire) {
            const nd = grid.children[i];
            if (nd) void fireWidgetAction(w, nd);
          }
        });
        grid.append(d);
        built.push(bw);
      });
      for (const b of built) b.update(snap2);
      if (!page.widgets.length) grid.append(h("p", { class: "preview-hint" }, "Page vide : ajoute des widgets depuis la palette \xE0 gauche."));
    }
    function paintProps() {
      clear(props);
      const w = selected != null ? layout.pages[curPage].widgets[selected] : null;
      if (!w) {
        props.append(h("p", { class: "preview-hint" }, "S\xE9lectionne une tuile pour \xE9diter ses r\xE9glages."));
        return;
      }
      props.append(h(
        "p",
        { class: "preview-hint" },
        "Tuile \xAB " + (w.label || w.t) + " \xBB",
        editMode ? null : h("span", { style: "opacity:.7" }, " \u2014 passe en \u270F\uFE0F \xC9dition pour la d\xE9placer/supprimer")
      ));
      if (w.t === "spacer") {
        props.append(h("p", { class: "preview-hint" }, "Tuile vide : elle ne fait que caler les tuiles suivantes (r\xE9glez sa largeur et sa hauteur ci-dessous)."));
      } else if (w.t === "button") {
        props.append(h(
          "div",
          { class: "prop" },
          h("label", {}, "Action du jeu (recherche)"),
          buildActionPicker((name) => {
            w.action = name;
            paintPreview();
            saveHubLayout(layout);
          }, w.action)
        ));
        props.append(h(
          "div",
          { class: "prop" },
          h("label", {}, "\u26A1 2\u1D49 appui (optionnel \u2014 ex : \xE9teindre)"),
          buildActionPicker((name) => {
            w.action2 = name || void 0;
            paintPreview();
            saveHubLayout(layout);
          }, w.action2, true)
        ));
      } else if (w.t === "toggle") {
        props.append(h(
          "div",
          { class: "prop" },
          h("label", {}, "\u26A1 Action (\xE0 chaque appui \u2014 le jeu bascule l\u2019\xE9tat)"),
          buildActionPicker((name) => {
            w.action = name;
            paintPreview();
            saveHubLayout(layout);
          }, w.action)
        ));
        props.append(h(
          "div",
          { class: "prop" },
          h("label", {}, "Source de l\u2019\xE9tat ON/OFF (optionnel, pour l\u2019affichage)"),
          buildFieldPicker((id) => {
            w.field = id;
            paintPreview();
            saveHubLayout(layout);
          }, w.field)
        ));
      } else if (w.t !== "ship" && w.t !== "ring" && w.t !== "route" && w.t !== "spacer") {
        props.append(h(
          "div",
          { class: "prop" },
          h("label", {}, "Champ de t\xE9l\xE9m\xE9trie (recherche)"),
          buildFieldPicker((id) => {
            w.field = id;
            paintPreview();
            saveHubLayout(layout);
          }, w.field)
        ));
        if (w.t !== "gauge") {
          props.append(h(
            "div",
            { class: "prop" },
            h("label", {}, "\u26A1 Action au clic (optionnel)"),
            buildActionPicker((name) => {
              w.action = name;
              paintPreview();
              saveHubLayout(layout);
            }, w.action, true)
          ));
        }
      }
      const lab = h("input", { type: "text", placeholder: "Libell\xE9 personnalis\xE9 (optionnel)", value: w.label || "", style: w.t === "spacer" ? "display:none" : "" });
      lab.addEventListener("change", () => {
        w.label = lab.value || void 0;
        paintPreview();
        saveHubLayout(layout);
      });
      if (w.t !== "spacer") props.append(h("div", { class: "prop" }, h("label", {}, "Libell\xE9"), lab));
      const sizeSel = h("select");
      for (const s of [1, 2, 3]) sizeSel.append(h(
        "option",
        { value: String(s), selected: wSize(w) === s },
        s === 1 ? "Petite \u2014 1 colonne" : s === 2 ? "Large \u2014 2 colonnes" : "Pleine largeur \u2014 3 colonnes"
      ));
      sizeSel.addEventListener("change", () => {
        w.size = Number(sizeSel.value);
        paintPreview();
        saveHubLayout(layout);
      });
      props.append(h("div", { class: "prop" }, h("label", {}, "Largeur"), sizeSel));
      const hSel = h("select");
      for (const r of [1, 2, 3]) hSel.append(h(
        "option",
        { value: String(r), selected: wRows(w) === r },
        r === 1 ? "Basse \u2014 1 ligne" : r === 2 ? "Normale \u2014 2 lignes" : "Haute \u2014 3 lignes"
      ));
      hSel.addEventListener("change", () => {
        w.h = Number(hSel.value);
        paintPreview();
        saveHubLayout(layout);
      });
      props.append(h("div", { class: "prop" }, h("label", {}, "Hauteur"), hSel));
      if (selected != null) {
        const ws = layout.pages[curPage].widgets;
        props.append(h(
          "div",
          { class: "prop" },
          h("label", {}, "Position dans la s\xE9quence"),
          h(
            "div",
            { style: "display:flex;gap:6px" },
            h("button", { class: "btn2", type: "button", style: "flex:1", disabled: selected === 0 ? true : null, onclick: () => {
              if (selected > 0) {
                const [m] = ws.splice(selected, 1);
                ws.splice(selected - 1, 0, m);
                selected = selected - 1;
                paintAll();
              }
            } }, "\u25C0 Reculer"),
            h("button", { class: "btn2", type: "button", style: "flex:1", disabled: selected >= ws.length - 1 ? true : null, onclick: () => {
              if (selected < ws.length - 1) {
                const [m] = ws.splice(selected, 1);
                ws.splice(selected + 1, 0, m);
                selected = selected + 1;
                paintAll();
              }
            } }, "Avancer \u25B6")
          )
        ));
        props.append(h("button", { class: "btn2", type: "button", style: "width:100%;color:#ff7b81;border-color:rgba(239,64,72,.5)", onclick: () => {
          ws.splice(selected, 1);
          selected = null;
          paintAll();
        } }, "\u{1F5D1} Supprimer cette tuile"));
      }
    }
    applyDevice(layout.device?.w || 390, layout.device?.h || 844);
    paintAll();
  }

  // scripts/deck-debug/entry.ts
  window.addEventListener("DOMContentLoaded", () => openDeckEditor());
})();
