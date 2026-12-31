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
  var SCREEN_PAD = 16;
  var DEVICE_W = 390;
  var cellWc = () => (DEVICE_W - SCREEN_PAD - (NCOLS - 1) * GAP) / NCOLS;
  var WIDGET_TYPES = [
    { t: "gauge", label: "\u{1F3AF} Jauge" },
    { t: "bar", label: "\u25AC Barre" },
    { t: "value", label: "123 Valeur" },
    { t: "pip", label: "\u283F Pips" },
    { t: "lamp", label: "\u{1F4A1} Lampe" },
    { t: "graph", label: "\u{1F4C8} Graphe" },
    { t: "ship", label: "\u{1F680} Vaisseau (boucliers)" },
    { t: "toggle", label: "\u23FB Toggle (ON/OFF)" },
    { t: "button", label: "\u{1F518} Bouton" }
  ];
  var DEFAULT_LAYOUT = { pages: [
    { name: "Vol", widgets: [
      { t: "ship", size: 2, label: "Boucliers" },
      { t: "gauge", field: "hull" },
      { t: "gauge", field: "h2_fuel" },
      { t: "gauge", field: "qt_fuel" },
      { t: "value", field: "speed" },
      { t: "value", field: "qt_eta" },
      { t: "graph", field: "speed", size: 3 },
      { t: "button", action: "v_toggle_landing_system", label: "Train" },
      { t: "button", action: "v_lights", label: "Lumi\xE8res" },
      { t: "button", action: "v_toggle_all_doors", label: "Portes" },
      { t: "button", action: "v_toggle_all_doorlocks", label: "Verrouiller" },
      { t: "button", action: "v_flightready", label: "Pr\xEAt au vol" },
      { t: "button", action: "v_light_amplification_toggle", label: "Ampli. lum." }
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
      { t: "button", action: "v_eject", label: "\xC9jecter" }
    ] }
  ] };
  var norm = (l) => {
    const j = l;
    const out = j?.pages?.length ? { pages: j.pages.map((p) => ({ name: p.name || "Page", widgets: p.widgets || [] })), device: j.device } : JSON.parse(JSON.stringify(DEFAULT_LAYOUT));
    if (!out.device || !out.device.w || !out.device.h) out.device = { w: 390, h: 844 };
    for (const p of out.pages) if (p.widgets.some((w) => w.x == null || w.y == null)) reflowPage(p);
    return out;
  };
  var wSize = (w) => w.size || 1;
  var wRows = (w) => w.h || (w.t === "gauge" || w.t === "ship" || w.t === "graph" ? 2 : 1);
  function findFreeCell(widgets, size, rows, from = null) {
    for (let y = 1; y < 200; y++) {
      for (let x = 1; x <= 4 - size; x++) {
        if (!widgets.some((o) => o !== from && (o.y ?? 1) < y + rows && (o.y ?? 1) + wRows(o) > y && (o.x ?? 1) < x + size && (o.x ?? 1) + wSize(o) > x)) return { x, y };
      }
    }
    return { x: 1, y: 200 };
  }
  function reflowPage(p) {
    const placed = [];
    for (const w of p.widgets) {
      const cell = findFreeCell(placed, wSize(w), wRows(w));
      w.x = cell.x;
      w.y = cell.y;
      placed.push(w);
    }
  }
  function injectStyles() {
    if (document.getElementById("deckcss")) return;
    const st = document.createElement("style");
    st.id = "deckcss";
    st.textContent = `
#deck { position: fixed; inset: 0; background: #0b0e13; color: #d9e0e8; z-index: 90; display: flex; flex-direction: column;
  font: 500 14px/1.45 system-ui, 'Segoe UI', sans-serif; }
#deck .bar { display: flex; align-items: center; gap: 8px; padding: 10px 14px; background: #12161e; border-bottom: 1px solid #232a36; }
#deck .bar h2 { margin: 0; font-size: 14px; letter-spacing: .1em; text-transform: uppercase; }
#deck .bar .sp { flex: 1; }
#deck .btn2 { background: #181d27; border: 1px solid #232a36; color: #d9e0e8; border-radius: 8px; padding: 6px 12px; font-size: 13px; font-weight: 600; cursor: pointer; }
#deck .btn2:hover { border-color: #d1232a; }
#deck .btn2.on { border-color: #d1232a; color: #35b9c6; background: rgba(209,35,42,.12); }
#deck .body { flex: 1; display: flex; min-height: 0; }
#deck .left { width: 240px; overflow: auto; background: #0e1218; border-right: 1px solid #232a36; padding: 10px; }
#deck .main { flex: 1; overflow: auto; padding: 14px; }
#deck .right { width: 260px; overflow: auto; background: #0e1218; border-left: 1px solid #232a36; padding: 10px; }
#deck .pages-list button { display: block; width: 100%; text-align: left; background: none; border: 1px solid transparent;
  color: #d9e0e8; padding: 7px 10px; border-radius: 8px; cursor: pointer; font-size: 13px; }
#deck .pages-list button.on { background: #181d27; border-color: #232a36; }
#deck .pal button { display: block; width: 100%; margin-bottom: 6px; text-align: left; background: #181d27;
  border: 1px solid #232a36; color: #d9e0e8; padding: 9px 12px; border-radius: 10px; cursor: pointer; font-size: 13px; font-weight: 600; }
#deck .pal button:hover { border-color: #d1232a; }
#deck .grid { position: relative; display: block; width: 100%; min-height: 400px; }
/* Placement libre : le widget garde SA position (colonne + ligne + hauteur via --x/--y/--sy). Pas de flux qui tasse. */
#deck .w { position: absolute; display: flex; flex-direction: column; }
#deck .w { background: #12161e; border: 1px solid #232a36; border-radius: 12px; padding: 10px 12px; position: relative; min-height: 70px; user-select: none; }
#deck .w.sel { border-color: #d1232a; }
#deck .w .lbl { color: #7d8a9b; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
#deck .w .val { font-size: 20px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
#deck .w .hbar { height: 5px; border-radius: 3px; background: #232a36; margin-top: 7px; overflow: hidden; }
#deck .w .hbar i { display: block; height: 100%; width: 0; background: #33d17a; border-radius: 3px; }
#deck .w.editing { border-style: dashed; border-color: rgba(53,185,198,.45); cursor: move; }
#deck .w.sel { box-shadow: 0 0 0 1px #d1232a; }
#deck .w.dragging { opacity: .85; box-shadow: 0 10px 30px rgba(0,0,0,.55); z-index: 10; }
#deck .delx { position: absolute; top: 5px; right: 5px; width: 22px; height: 22px; display: none; z-index: 6;
  background: rgba(224,52,58,.18); border: 1px solid rgba(224,52,58,.55); color: #ff9b9e; border-radius: 6px;
  font-size: 11px; cursor: pointer; align-items: center; justify-content: center; }
#deck .w.editing .delx { display: flex; }
#deck .rsz { position: absolute; right: 0; bottom: 0; width: 18px; height: 18px; display: none; z-index: 6; cursor: nwse-resize;
  background: linear-gradient(135deg, transparent 45%, rgba(53,185,198,.85) 45% 52%, transparent 52% 62%, rgba(53,185,198,.85) 62% 69%, transparent 69%); }
#deck .w.editing .rsz { display: block; }
#deck .ph { position: absolute; border: 2px dashed #35b9c6; border-radius: 12px; background: rgba(53,185,198,.07); }
#deck .ghost { position: fixed; z-index: 99; pointer-events: none; background: #12161e; border: 1px solid #d1232a;
  border-radius: 12px; opacity: .9; box-shadow: 0 10px 28px rgba(0,0,0,.55); display: flex; align-items: center;
  justify-content: center; color: #7d8a9b; font-size: 13px; font-weight: 600; }
#deck .w.act { cursor: pointer; }
#deck .act-badge { position: absolute; top: -10px; left: 10px; background: #181d27; border: 1px solid #232a36;
  color: #35b9c6; border-radius: 8px; padding: 1px 6px; font-size: 11px; z-index: 3; }
#deck .w.flash-ok { border-color: #33d17a !important; box-shadow: 0 0 10px rgba(51,209,122,.35); }
#deck .w.flash-err { border-color: #e0343a !important; box-shadow: 0 0 10px rgba(224,52,58,.35); }
#deck .preview-hint { color: #7d8a9b; font-size: 12px; margin: 0 0 10px; }
#deck .devbar { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; flex-wrap: wrap; }
#deck .devbar select, #deck .devbar input { background: #0b0e13; color: #d9e0e8; border: 1px solid #232a36; border-radius: 8px; padding: 6px 8px; font-size: 12px; }
#deck .devbar input { width: 64px; }
#deck .devbar .dim { color: #7d8a9b; font-size: 12px; }
#deck .devwrap { width: fit-content; height: fit-content; }
#deck .device { background: #06080b; border: 2px solid #232a36; border-radius: 18px; padding: 10px; transform-origin: top left; }
#deck .device .dscreen { overflow: hidden; border: 0; border-radius: 10px; background: #0b0e13; padding: 8px; }
#deck .device .dscreen .grid { width: 100%; grid-template-columns: repeat(3, 1fr); }
#deck .device .dscreen::-webkit-scrollbar { width: 8px; }
#deck .device .dscreen::-webkit-scrollbar-thumb { background: #232a36; border-radius: 4px; }
#deck canvas { width: 100%; height: 100%; display: block; flex: 1; min-height: 0; }
#deck .w svg { flex: 1; min-height: 0; width: 100%; }
#deck .prop { margin-bottom: 10px; }
#deck .prop label { display: block; color: #7d8a9b; font-size: 11px; text-transform: uppercase; margin-bottom: 4px; }
#deck .prop select, #deck .prop input { width: 100%; background: #0b0e13; color: #d9e0e8; border: 1px solid #232a36; border-radius: 8px; padding: 8px; font-size: 13px; }
body.deck-noselect { user-select: none; }
#deck .acur { background: #181d27; border: 1px solid #232a36; border-left: 3px solid #35b9c6; border-radius: 8px; padding: 7px 10px; font-size: 12px; color: #7d8a9b; margin-bottom: 6px; }
#deck .acur b { color: #35b9c6; font-family: ui-monospace, monospace; }
#deck .apick input { width: 100%; background: #0b0e13; color: #d9e0e8; border: 1px solid #232a36; border-radius: 8px; padding: 8px; font-size: 13px; margin-bottom: 6px; }
#deck .alist { max-height: 340px; overflow: auto; border: 1px solid #232a36; border-radius: 8px; }
#deck .alist button { display: block; width: 100%; text-align: left; background: none; border: 0; border-bottom: 1px solid #1a2029; color: #d9e0e8; padding: 7px 10px; font-size: 12px; cursor: pointer; }
#deck .alist button:hover { background: #181d27; }
#deck .alist button.on { color: #35b9c6; background: #181d27; }
#deck .acat { padding: 5px 10px 3px; font-size: 10px; text-transform: uppercase; letter-spacing: .08em; color: #7d8a9b; background: #0e1218; position: sticky; top: 0; }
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
        d.classList.add("gauge");
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 100 62");
        const mkPath = (cls, stroke) => {
          const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
          p.setAttribute("d", "M 14 54 A 40 40 0 1 1 86 54");
          p.setAttribute("fill", "none");
          p.setAttribute("stroke-width", "9");
          p.setAttribute("stroke-linecap", "round");
          p.setAttribute("pathLength", "100");
          p.setAttribute("stroke", stroke);
          if (cls) p.setAttribute("class", cls);
          return p;
        };
        svg.append(mkPath("", "#232a36"));
        const arc = mkPath("arc", "#33d17a");
        arc.setAttribute("stroke-dasharray", "0 100");
        svg.append(arc);
        const lbl = mk("lbl", w.label || fieldLabel(w.field));
        const val = mk("val", "\u2014");
        d.append(svg, lbl, val);
        update = (snap2) => {
          const f = w.field ? vals(snap2)[w.field] : void 0;
          const frac = f?.frac != null ? Math.max(0, Math.min(1, f.frac)) : null;
          arc.setAttribute("stroke-dasharray", (frac == null ? 0 : Math.round(frac * 100)) + " 100");
          arc.setAttribute("stroke", frac == null ? "#7d8a9b" : frac < 0.15 ? "#e0343a" : frac < 0.35 ? "#e3a72f" : "#33d17a");
          val.textContent = f ? f.text || "\u2014" : "\u2014";
        };
        break;
      }
      case "bar": {
        d.append(mk("lbl", w.label || fieldLabel(w.field)), mk("val", "\u2014"), (() => {
          const b = h("div", { class: "hbar" });
          b.append(h("i"));
          return b;
        })());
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
        d.append(mk("lbl", w.label || fieldLabel(w.field)));
        const box = h("div", { style: "display:flex;gap:3px;margin-top:6px" });
        d.append(box);
        update = (snap2) => {
          const f = w.field ? vals(snap2)[w.field] : void 0;
          const n = f?.num != null ? Math.round(f.num) : null, max = f?.max != null ? Math.round(f.max) : null;
          clear(box);
          if (max) for (let i = 0; i < max; i++) box.append(h("i", { style: `flex:1;height:14px;border-radius:2px;background:${i < (n || 0) ? "#35b9c6" : "#232a36"}` }));
          else box.textContent = "\u2014";
        };
        break;
      }
      case "lamp": {
        d.append(
          mk("lbl", w.label || fieldLabel(w.field)),
          h("div", { style: "margin-top:8px" }, h("span", { class: "lampdot", style: "display:inline-block;width:18px;height:18px;border-radius:50%;background:#232a36" })),
          mk("val", "\u2014")
        );
        const dot = d.querySelector(".lampdot"), val = d.querySelector(".val");
        update = (snap2) => {
          const f = w.field ? vals(snap2)[w.field] : void 0;
          const on = f?.on === true;
          dot.style.background = on ? "#e0343a" : "#232a36";
          dot.style.boxShadow = on ? "0 0 8px #e0343a" : "none";
          val.textContent = f ? f.text || (on ? "alerte" : "nominal") : "\u2014";
          val.style.fontSize = "13px";
          val.style.color = on ? "#e0343a" : "#7d8a9b";
        };
        break;
      }
      case "graph": {
        d.append(mk("lbl", w.label || fieldLabel(w.field)));
        const cv = document.createElement("canvas");
        cv.height = 70;
        d.append(cv);
        update = () => drawGraph(cv, w.field && graphSamples.get(w.field) || []);
        break;
      }
      case "ship": {
        d.append(mk("lbl", w.label || "Boucliers"));
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 120 70");
        svg.style.width = "100%";
        const rect = (x, y, w2, h2, fill) => {
          const r = document.createElementNS("http://www.w3.org/2000/svg", "rect");
          r.setAttribute("x", String(x));
          r.setAttribute("y", String(y));
          r.setAttribute("width", String(w2));
          r.setAttribute("height", String(h2));
          r.setAttribute("rx", "3");
          r.setAttribute("fill", fill);
          svg.append(r);
          return r;
        };
        rect(30, 10, 60, 50, "#181d27");
        const hull = svg.lastChild;
        hull.setAttribute("rx", "6");
        hull.setAttribute("stroke", "#232a36");
        const fl = rect(20, 10, 9, 50, "#232a36"), fr = rect(91, 10, 9, 50, "#232a36");
        const ff = rect(30, 2, 60, 7, "#232a36"), fb = rect(30, 61, 60, 7, "#232a36");
        d.append(svg);
        update = (snap2) => {
          const v = vals(snap2);
          for (const [el, f] of [[fl, v.shield_left], [fr, v.shield_right], [ff, v.shield_front], [fb, v.shield_back]]) {
            const frac = f?.frac;
            el.setAttribute("fill", frac == null ? "#232a36" : frac < 0.15 ? "#e0343a" : frac < 0.35 ? "#e3a72f" : "#33d17a");
          }
        };
        break;
      }
      case "toggle": {
        d.classList.add("toggle");
        d.append(mk("lbl", w.label || "Toggle"), mk("val", "\u2014"));
        const val = d.querySelector(".val");
        val.style.fontSize = "26px";
        let st = false;
        d._getToggle = () => st;
        d._setToggle = (v) => {
          st = v;
        };
        update = (snap2) => {
          const f = w.field ? vals(snap2)[w.field] : void 0;
          if (f) st = stateOn(f);
          val.textContent = st ? "ON" : "OFF";
          val.style.color = st ? "#33d17a" : "#e0343a";
        };
        break;
      }
      case "button": {
        d.style.padding = "0";
        d.style.border = "0";
        d.style.background = "none";
        const b = h("button", { class: "btn2", style: "width:100%;height:100%;min-height:52px" }, w.label || w.action || "?");
        d.append(b);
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
  function fieldLabel(id) {
    if (!id) return "\u2014";
    const meta = FIELDS_CACHE.find((f) => f.id === id);
    return meta ? meta.long_label || meta.label : id || "\u2014";
  }
  var graphSamples = /* @__PURE__ */ new Map();
  function sampleGraphs(snap2) {
    const v = snap2?.values || {};
    for (const w of layout.pages[curPage]?.widgets || []) {
      if (w.t !== "graph" || !w.field) continue;
      const f = w.field ? v[w.field] : void 0;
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
    const W = cv.clientWidth || 300, H = cv.clientHeight || 70;
    cv.width = W * devicePixelRatio;
    cv.height = H * devicePixelRatio;
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (samples.length < 2) return;
    const min = Math.min(...samples), max = Math.max(...samples), rng = max - min || 1;
    ctx.strokeStyle = "#232a36";
    ctx.beginPath();
    ctx.moveTo(0, H / 2);
    ctx.lineTo(W, H / 2);
    ctx.stroke();
    ctx.strokeStyle = "#35b9c6";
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
  function buildActionPicker(onPick, current) {
    const wrap = h("div", { class: "apick" });
    const cur = h("div", { class: "acur" });
    const paintCur = () => {
      clear(cur);
      if (current) cur.append("\u26A1 Action actuelle : ", h("b", {}, current));
      else cur.append("Aucune action \u2014 widget indicatif");
    };
    paintCur();
    const input = h("input", { type: "search", placeholder: "\u{1F50D} Rechercher une action\u2026" });
    const list = h("div", { class: "alist" });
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
          const b = h("button", { type: "button", class: current === a.name ? "on" : "" }, a.name);
          b.addEventListener("click", () => {
            current = a.name;
            onPick(a.name);
            markSel(a.name);
            paintCur();
          });
          list.append(b);
        }
      }
      if (!list.children.length) list.append(h("p", { class: "preview-hint" }, "Aucune action trouv\xE9e."));
    };
    const markSel = (name) => {
      for (const b of [...list.querySelectorAll("button")]) b.classList.toggle("on", b.textContent === name);
    };
    input.addEventListener("input", renderList);
    renderList();
    wrap.append(cur, input, list);
    return wrap;
  }
  function buildFieldPicker(onPick, current, withNone = false) {
    const wrap = h("div", { class: "apick" });
    const cur = h("div", { class: "acur" });
    const paintCur = () => {
      clear(cur);
      if (current) cur.append("Reli\xE9 \xE0 : ", h("b", {}, fieldLabel(current)), " ", h("span", { style: "opacity:.7" }, "(" + current + ")"));
      else cur.append("Aucun champ \u2014 \xE9tat interne / valeur \xAB \u2014 \xBB");
    };
    paintCur();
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
          const b = h("button", { type: "button", class: current === f.id ? "on" : "", "data-fid": f.id }, (f.long_label || f.label) + (f.unit ? " (" + f.unit + ")" : ""));
          b.addEventListener("click", () => {
            current = f.id;
            onPick(f.id);
            markSel(f.id);
            paintCur();
          });
          list.append(b);
        }
      }
      if (!list.children.length) list.append(h("p", { class: "preview-hint" }, "Aucun champ trouv\xE9."));
    };
    const markSel = (id) => {
      for (const b of [...list.querySelectorAll("button")]) b.classList.toggle("on", b.dataset.fid === id);
    };
    input.addEventListener("input", renderList);
    renderList();
    wrap.append(cur, input, list);
    return wrap;
  }
  var layout = norm(loadHubLayout());
  var curPage = 0;
  var selected = null;
  var editMode = false;
  var FIELDS_CACHE = [];
  var ACTIONS_CACHE = [];
  var cleanupFns = [];
  var DEVICE_PRESETS = [
    { name: "iPhone (390\xD7844)", w: 390, h: 844 },
    { name: "iPhone Pro Max (430\xD7932)", w: 430, h: 932 },
    { name: "Android classique (360\xD7800)", w: 360, h: 800 },
    { name: "Android grand (412\xD7915)", w: 412, h: 915 },
    { name: "iPad (820\xD71180)", w: 820, h: 1180 },
    { name: "iPad Pro (1024\xD71366)", w: 1024, h: 1366 }
  ];
  function openDeckEditor() {
    injectStyles();
    const root = document.createElement("div");
    root.id = "deck";
    document.body.append(root);
    document.body.style.overflow = "hidden";
    let built = [];
    let dragJustNow = false;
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
      FIELDS_CACHE = f;
      paintPreview();
      paintProps();
    });
    void Tel.actions().then((a) => {
      ACTIONS_CACHE = a;
      paintProps();
    });
    const savedMsg = h("span", { style: "color:#33d17a;font-size:12px;display:none" }, "\u2713 pouss\xE9 au hub");
    const editBtn = h("button", { class: "btn2", type: "button", title: "Mode \xE9dition : d\xE9placer, redimensionner, supprimer les tuiles" }, "\u270F\uFE0F \xC9dition");
    const tidyBtn = h("button", { class: "btn2", type: "button", title: "Ranger toutes les tuiles proprement (comble les trous)" }, "\u{1F9F9} Ranger");
    tidyBtn.addEventListener("click", () => {
      reflowPage(layout.pages[curPage]);
      paintAll();
    });
    editBtn.addEventListener("click", () => {
      editMode = !editMode;
      editBtn.classList.toggle("on", editMode);
      editBtn.textContent = editMode ? "\u2713 Quitter l\u2019\xE9dition" : "\u270F\uFE0F \xC9dition";
      paintPreview();
    });
    const bar = h(
      "div",
      { class: "bar" },
      h("h2", {}, "\u2708 \xC9diteur du tableau de bord mobile", h("span", { style: "color:#35b9c6;font-size:11px" }, " \xB7 v3 grid")),
      editBtn,
      tidyBtn,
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
          paintAll();
        } }, "+ Page"),
        h("button", { class: "btn2", type: "button", onclick: () => {
          const name = window.prompt("Nouveau nom :", layout.pages[curPage]?.name || "");
          if (!name) return;
          layout.pages[curPage].name = name;
          paintAll();
        } }, "\u270E"),
        h("button", { class: "btn2", type: "button", onclick: () => {
          if (layout.pages.length <= 1) {
            window.alert("Il faut au moins une page.");
            return;
          }
          if (!window.confirm("Supprimer \xAB " + layout.pages[curPage].name + " \xBB ?")) return;
          layout.pages.splice(curPage, 1);
          curPage = 0;
          paintAll();
        } }, "\u{1F5D1}")
      ),
      h("p", { class: "preview-hint", style: "margin-top:16px" }, "Widgets \u2014 clic pour ajouter"),
      (() => {
        const pal = h("div", { class: "pal" });
        for (const p of WIDGET_TYPES) {
          pal.append(h("button", { type: "button", onclick: () => {
            const w = p.t === "button" ? { t: "button", action: "v_lights", label: "Lumi\xE8res" } : p.t === "toggle" ? { t: p.t, action: "v_power_set_shields_on", action2: "v_power_set_shields_off", label: "Toggle" } : { t: p.t, field: defaultFieldFor(p.t), size: 1 };
            if (p.t === "ship" || p.t === "graph") w.size = 2;
            const cell = findFreeCell(layout.pages[curPage].widgets, wSize(w), wRows(w));
            w.x = cell.x;
            w.y = cell.y;
            layout.pages[curPage].widgets.push(w);
            selected = layout.pages[curPage].widgets.length - 1;
            paintAll();
          } }, p.label));
        }
        return pal;
      })()
    );
    const grid = h("div", { class: "grid" });
    const screen = h("div", { class: "dscreen" }, grid);
    const device = h("div", { class: "device" }, screen);
    const deviceWrap = h("div", { class: "devwrap" }, device);
    let deviceScale = 1;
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
    function fitDevice() {
      const w = layout.device?.w || 390, hh = layout.device?.h || 844;
      const availW = Math.max(200, main.clientWidth - 40);
      const availH = Math.max(200, main.clientHeight - 90);
      deviceScale = Math.min(availW / (w + 24), availH / (hh + 24), 1.6);
      device.style.transform = "scale(" + deviceScale + ")";
      deviceWrap.style.width = (w + 24) * deviceScale + "px";
      deviceWrap.style.height = (hh + 24) * deviceScale + "px";
      deviceWrap.style.marginLeft = Math.max(0, (availW - (w + 24) * deviceScale) / 2) + "px";
    }
    const ro = new ResizeObserver(() => {
      fitDevice();
      paintPreview();
    });
    ro.observe(document.body);
    cleanupFns.push(() => ro.disconnect());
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
      h("p", { class: "preview-hint" }, "Aper\xE7u en direct aux proportions de ton appareil. Mode \u270F\uFE0F \xC9dition : glisse une tuile pour la d\xE9placer (les autres ne bougent pas), coin \u21F2 pour la redimensionner, \u2715 pour supprimer. Hors \xE9dition, un clic sur une tuile ouvre ses r\xE9glages."),
      devbar,
      deviceWrap
    );
    const props = h("div", { class: "right" });
    root.append(bar, h("div", { class: "body" }, left, main, props));
    function defaultFieldFor(t) {
      if (t === "pip") return "pwr_weapons";
      if (t === "lamp") return "ann_shld";
      return "hull";
    }
    function positionWidget(d, w) {
      const cellW = cellWc();
      const size = wSize(w), sy = wRows(w);
      d.style.left = ((w.x ?? 1) - 1) * (cellW + GAP) + "px";
      d.style.top = ((w.y ?? 1) - 1) * (ROW_H + GAP) + "px";
      d.style.width = size * cellW + (size - 1) * GAP + "px";
      d.style.height = sy * ROW_H + (sy - 1) * GAP + "px";
    }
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
    function startMove(e, d, idx) {
      e.preventDefault();
      const startX = e.clientX, startY = e.clientY;
      const w0 = layout.pages[curPage].widgets[idx];
      let moved = false;
      let nx = w0.x ?? 1, ny = w0.y ?? 1;
      d.classList.add("dragging");
      const move = (ev) => {
        if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) / (deviceScale || 1) < 6) return;
        moved = true;
        const sr = screen.getBoundingClientRect();
        if (ev.clientY > sr.bottom - 48) screen.scrollTop += 10;
        else if (ev.clientY < sr.top + 48) screen.scrollTop -= 10;
        const gr = grid.getBoundingClientRect();
        const k = deviceScale || 1;
        const cellW = cellWc();
        const lx = (ev.clientX - gr.left) / k;
        const ly = (ev.clientY - gr.top) / k + screen.scrollTop;
        nx = Math.min(NCOLS - wSize(w0) + 1, Math.max(1, Math.round((lx - cellW / 2) / (cellW + GAP)) + 1));
        ny = Math.max(1, Math.floor((ly - 20) / (ROW_H + GAP)) + 1);
        positionWidget(d, { ...w0, x: nx, y: ny });
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        d.classList.remove("dragging");
        if (moved) {
          if (nx !== w0.x || ny !== w0.y) {
            w0.x = nx;
            w0.y = ny;
            dragJustNow = true;
            window.setTimeout(() => {
              dragJustNow = false;
            }, 350);
          }
          paintAll();
        } else {
          positionWidget(d, w0);
        }
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    }
    function startResize(e, d, w) {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX, startY = e.clientY;
      const k = deviceScale || 1;
      const baseW = d.offsetWidth, baseH = d.offsetHeight;
      let moved = false;
      d.classList.add("dragging");
      const move = (ev) => {
        const dx = (ev.clientX - startX) / k, dy = (ev.clientY - startY) / k;
        if (!moved && Math.abs(dx) + Math.abs(dy) < 6) return;
        moved = true;
        const cellW = cellWc();
        w.size = Math.min(NCOLS, Math.max(1, Math.round((baseW + dx + GAP) / (cellW + GAP))));
        w.h = Math.min(6, Math.max(1, Math.round((baseH + dy + GAP) / (ROW_H + GAP))));
        positionWidget(d, w);
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        d.classList.remove("dragging");
        if (moved) {
          dragJustNow = true;
          window.setTimeout(() => {
            dragJustNow = false;
          }, 350);
        }
        paintAll();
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
      screen.style.overflowY = editMode ? "auto" : "hidden";
      let maxRow = 1;
      for (const w of page.widgets) maxRow = Math.max(maxRow, (w.y ?? 1) + wRows(w) - 1);
      grid.style.minHeight = Math.max(maxRow, 9) * (ROW_H + GAP) + "px";
      const cellW = cellWc();
      grid.style.backgroundImage = editMode ? "repeating-linear-gradient(to right, rgba(53,185,198,.14) 0 1px, transparent 1px " + (cellW + GAP) + "px),repeating-linear-gradient(to bottom, rgba(53,185,198,.14) 0 1px, transparent 1px " + (ROW_H + GAP) + "px)" : "none";
      page.widgets.forEach((w, i) => {
        const bw = buildWidget(w);
        const d = bw.el;
        if (i === selected) d.classList.add("sel");
        if (editMode) d.classList.add("editing");
        d.dataset.idx = String(i);
        positionWidget(d, w);
        if (w.action || w.action2) {
          if (w.t !== "button") {
            d.classList.add("act");
            const title = w.t === "toggle" ? "Toggle : " + (w.action || "?") + " / " + (w.action2 || "?") : "Action au clic : " + (w.action || "?");
            d.append(h("span", { class: "act-badge", title }, "\u26A1"));
          }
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
          const rsz = h("div", { class: "rsz", title: "Glisser pour redimensionner" });
          rsz.addEventListener("pointerdown", (e) => startResize(e, d, w));
          d.append(rsz);
        }
        d.addEventListener("pointerdown", (e) => {
          if (!editMode || e.button !== 0) return;
          if (e.target.closest(".delx, .rsz")) return;
          startMove(e, d, i);
        });
        d.addEventListener("click", (e) => {
          if (dragJustNow) return;
          if (e.target.closest(".delx, .rsz")) return;
          selected = i;
          paintPreview();
          paintProps();
        });
        grid.append(d);
        built.push({ ...bw, w });
      });
      for (const b of built) b.update(snap2);
      if (!page.widgets.length) grid.append(h("p", { class: "preview-hint" }, "Page vide : ajoute des widgets depuis la palette \xE0 gauche."));
    }
    function paintProps() {
      clear(props);
      const w = selected != null ? layout.pages[curPage].widgets[selected] : null;
      if (!w) {
        props.append(h("p", { class: "preview-hint" }, "S\xE9lectionne un widget pour \xE9diter ses propri\xE9t\xE9s."));
        return;
      }
      props.append(h("p", { class: "preview-hint" }, "Widget \xAB " + w.t + " \xBB"));
      if (w.t === "button") {
        const picker = buildActionPicker((name) => {
          w.action = name;
          paintPreview();
          saveHubLayout(layout);
        }, w.action);
        props.append(h("div", { class: "prop" }, h("label", {}, "Action du jeu (recherche)"), picker));
      } else if (w.t !== "ship") {
        if (w.t === "toggle") {
          const none = h(
            "button",
            { class: "btn2", type: "button", style: "margin-bottom:6px" },
            w.field ? "Revenir \xE0 l\u2019\xE9tat interne (retirer " + w.field + ")" : "\xC9tat interne (aucun champ)"
          );
          none.addEventListener("click", () => {
            w.field = void 0;
            paintPreview();
            paintProps();
            saveHubLayout(layout);
          });
          props.append(h("div", { class: "prop" }, h("label", {}, "Source de l\u2019\xE9tat ON/OFF"), none));
        }
        const fpick = buildFieldPicker((id) => {
          w.field = id;
          paintPreview();
          saveHubLayout(layout);
        }, w.field);
        props.append(h("div", { class: "prop" }, h("label", {}, "Champ de t\xE9l\xE9m\xE9trie (recherche)"), fpick));
      }
      const lab = h("input", { type: "text", placeholder: "Libell\xE9 personnalis\xE9 (optionnel)", value: w.label || "" });
      lab.addEventListener("change", () => {
        w.label = lab.value || void 0;
        paintPreview();
        saveHubLayout(layout);
      });
      props.append(h("div", { class: "prop" }, h("label", {}, "Libell\xE9"), lab));
      const sizeSel = h("select");
      for (const s of [1, 2, 3]) sizeSel.append(h("option", { value: String(s), selected: (w.size || 1) === s }, s === 1 ? "1 colonne" : s === 2 ? "2 colonnes" : "3 colonnes (pleine largeur)"));
      sizeSel.addEventListener("change", () => {
        w.size = Number(sizeSel.value);
        paintPreview();
        saveHubLayout(layout);
      });
      props.append(h("div", { class: "prop" }, h("label", {}, "Taille"), sizeSel));
      if (w.t === "toggle") {
        const noneOn = h(
          "button",
          { class: "btn2", type: "button", style: "margin-bottom:6px" },
          w.action ? "Retirer (" + w.action + ")" : "Aucune action ON"
        );
        noneOn.addEventListener("click", () => {
          w.action = void 0;
          paintPreview();
          paintProps();
          saveHubLayout(layout);
        });
        const pickOn = buildActionPicker((name) => {
          w.action = name;
          paintPreview();
          saveHubLayout(layout);
        }, w.action);
        props.append(h("div", { class: "prop" }, h("label", {}, "\u26A1 Action ON (activation)"), noneOn, pickOn));
        const noneOff = h(
          "button",
          { class: "btn2", type: "button", style: "margin-bottom:6px" },
          w.action2 ? "Retirer (" + w.action2 + ")" : "Aucune action OFF"
        );
        noneOff.addEventListener("click", () => {
          w.action2 = void 0;
          paintPreview();
          paintProps();
          saveHubLayout(layout);
        });
        const pickOff = buildActionPicker((name) => {
          w.action2 = name;
          paintPreview();
          saveHubLayout(layout);
        }, w.action2);
        props.append(h("div", { class: "prop" }, h("label", {}, "\u26A1 Action OFF (d\xE9sactivation)"), noneOff, pickOff));
      } else if (w.t !== "button") {
        const none = h(
          "button",
          { class: "btn2", type: "button", style: "margin-bottom:6px" },
          w.action ? "Retirer l\u2019action (" + w.action + ")" : "Aucune action (widget indicatif)"
        );
        none.addEventListener("click", () => {
          w.action = void 0;
          paintPreview();
          paintProps();
          saveHubLayout(layout);
        });
        const picker = buildActionPicker((name) => {
          w.action = name;
          paintPreview();
          saveHubLayout(layout);
        }, w.action);
        props.append(h("div", { class: "prop" }, h("label", {}, "\u26A1 Action au clic (optionnel)"), none, picker));
      }
    }
    applyDevice(layout.device?.w || 390, layout.device?.h || 844);
    paintAll();
  }

  // scripts/deck-debug/entry.ts
  window.addEventListener("DOMContentLoaded", () => openDeckEditor());
})();
