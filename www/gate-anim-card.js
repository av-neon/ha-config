/*
 * gate-anim-card — анимированная карточка ворот для Home Assistant.
 *
 *   type: custom:gate-anim-card
 *   entity: cover.main_gate
 *   style: swing            # swing = распашные из двух створок, roller = рольставни
 *   name: Ворота            # необязательно
 *   tap_action: cycle       # нажатие на картинку: cycle (открыть → стоп → закрыть → стоп, по умолчанию),
 *                           # more-info или toggle
 *   press_entity: switch.x  # импульсная кнопка пульта: каждое нажатие на картинку = один импульс
 *   press_service: turn_on  # turn_on (по умолчанию) или toggle — чем дёргать press_entity
 *   buttons: true           # кнопки Открыть / Стоп / Закрыть (по умолчанию true)
 *   travel_time: 20         # секунд на полный ход ворот (по умолчанию 20)
 *   tap_lock: 4             # секунд блокировки между нажатиями на картинку (по умолчанию 4)
 *   quick_time: 3           # секунд анимации, если состояние сменилось сразу на open/closed
 */
const STATE_RU = {
  open: "Открыто",
  closed: "Закрыто",
  opening: "Открывается…",
  closing: "Закрывается…",
  stopped: "Остановлено",
  unavailable: "Недоступно",
  unknown: "Неизвестно",
};

const MEM_KEY = "gate-anim-card-v6";
function loadMem(id) {
  window.__gateAnimMem = window.__gateAnimMem || {};
  if (!window.__gateAnimMem[id]) {
    try { window.__gateAnimMem[id] = JSON.parse(localStorage.getItem(`${MEM_KEY}:${id}`)) || {}; }
    catch (e) { window.__gateAnimMem[id] = {}; }
  }
  return window.__gateAnimMem[id];
}
function saveMem(id, v) {
  window.__gateAnimMem = window.__gateAnimMem || {};
  window.__gateAnimMem[id] = v;
  try { localStorage.setItem(`${MEM_KEY}:${id}`, JSON.stringify(v)); } catch (e) { /* без памяти */ }
}

class GateAnimCard extends HTMLElement {
  setConfig(config) {
    if (!config.entity) throw new Error("Укажите entity");
    this._config = { style: "swing", tap_action: "cycle", travel_time: 20, quick_time: 3, tap_lock: 4, buttons: true, ...config };
    // Модель общая для всех копий карточки этой entity и переживает перезагрузку страницы.
    this._m = loadMem(this._config.entity); // { local: {state, t, p0}, dir, lastRaw }
    this._vis = null; // нарисованное положение 0..1
    this._built = false;
  }

  _save() {
    saveMem(this._config.entity, this._m);
  }

  getCardSize() {
    return 3;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._built) this._build();
    this._update();
  }

  _build() {
    const c = this._config;
    const root = this.shadowRoot || this.attachShadow({ mode: "open" });
    const scene =
      c.style === "roller"
        ? `<div class="roller">
             <div class="opening"><div class="inside"></div>
               <div class="shutter"><div class="bar"></div></div>
             </div>
             <div class="box"></div>
           </div>`
        : `<div class="swing">
             <div class="drive"></div>
             <div class="post l"></div><div class="post r"></div>
             <div class="leaves">
               <div class="leaf l"><div class="pickets"></div></div>
               <div class="leaf r"><div class="pickets"></div></div>
             </div>
             <div class="ground"></div>
           </div>`;
    root.innerHTML = `
      <style>
        :host { --metal: var(--primary-text-color, #444);
                --accent: var(--state-cover-open-color, var(--warning-color, #ff9800)); }
        ha-card { padding: 12px 14px 14px; overflow: hidden; }
        .stage { cursor: pointer; }
        .head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 10px; }
        .name { font-weight: 500; font-size: 15px; }
        .state { font-size: 13px; color: var(--secondary-text-color); }
        .moving .state, .open .state, .stopped .state { color: var(--accent); }
        .stage { position: relative; height: 110px; }

        /* ---------- распашные ворота ---------- */
        .swing { position: absolute; inset: 0; perspective: 260px; perspective-origin: 50% 95%; }
        .swing .ground { position: absolute; left: 0; right: 0; bottom: 0; height: 4px; border-radius: 2px;
                         background: var(--divider-color, #ccc); }
        .swing .post { position: absolute; bottom: 0; width: 8px; height: 96px; border-radius: 2px 2px 0 0;
                       background: var(--metal); opacity: .85; }
        .swing .post.l { left: 6%; } .swing .post.r { right: 6%; }
        .swing .leaves { position: absolute; left: calc(6% + 8px); right: calc(6% + 8px); bottom: 4px; height: 72px;
                         display: flex; transform-style: preserve-3d; }
        .swing .leaf { flex: 1; height: 100%; box-sizing: border-box; transform-style: preserve-3d;
                       border: 3px solid var(--metal); border-radius: 2px; }
        .swing .leaf.l { transform-origin: left center; border-right-width: 2px; }
        .swing .leaf.r { transform-origin: right center; border-left-width: 2px; }
        .swing .leaf.l::after, .swing .leaf.r::after { content: ""; position: absolute; top: 50%; width: 3px; height: 14px;
                       margin-top: -7px; background: var(--accent); border-radius: 2px; }
        .swing .leaf.l::after { right: 4px; } .swing .leaf.r::after { left: 4px; }
        .swing .pickets { position: absolute; inset: 6px 4px;
                          background: repeating-linear-gradient(90deg, var(--metal) 0 3px, transparent 3px 11px); opacity: .55; }
        .swing .drive { position: absolute; left: 50%; top: 2px; width: 10px; height: 10px; margin-left: -5px;
                        border-radius: 50%; background: var(--disabled-text-color, #bbb); }
        .moving .swing .drive { background: var(--accent); animation: blink .7s steps(2) infinite; }

        /* ---------- рольставни ---------- */
        .roller { position: absolute; inset: 0; display: flex; justify-content: center; }
        .roller .opening { position: absolute; left: 10%; right: 10%; top: 14px; bottom: 0; overflow: hidden;
                           border: 4px solid var(--metal); border-bottom: none; border-radius: 3px 3px 0 0; box-sizing: border-box; }
        .roller .inside { position: absolute; inset: 0;
                          background: linear-gradient(180deg, rgba(0,0,0,.55), rgba(0,0,0,.25)); }
        .roller .box { position: absolute; left: 7%; right: 7%; top: 0; height: 18px; border-radius: 4px;
                       background: var(--metal); }
        .roller .shutter { position: absolute; left: 0; right: 0; top: 0; height: 100%;
                           background: repeating-linear-gradient(180deg,
                             var(--card-background-color, #fff) 0 7px, var(--metal) 7px 8px);
                           box-shadow: inset 0 0 0 1px rgba(0,0,0,.08); }
        .roller .shutter .bar { position: absolute; left: 0; right: 0; bottom: 0; height: 5px; background: var(--metal); }
        .moving .roller .box { box-shadow: 0 0 0 2px var(--accent); animation: blink .7s steps(2) infinite; }

        .btns { display: flex; gap: 8px; margin-top: 12px; }
        .btns button { flex: 1; font: inherit; font-size: 13px; padding: 8px 0; border-radius: 8px; cursor: pointer;
                       border: 1px solid var(--divider-color, #ccc); background: none; color: var(--primary-text-color); }
        .btns button:active { background: var(--secondary-background-color, #eee); }
        .unavailable .stage { opacity: .35; filter: grayscale(1); }
        @keyframes blink { 50% { opacity: .35; } }
      </style>
      <ha-card>
        <div class="wrap">
          <div class="head"><span class="name"></span><span class="state"></span></div>
          <div class="stage">${scene}</div>
          ${c.buttons && !c.press_entity ? `<div class="btns"><button data-a="open_cover">Открыть</button>
            <button data-a="stop_cover">Стоп</button><button data-a="close_cover">Закрыть</button></div>` : ""}
        </div>
      </ha-card>`;
    root.querySelector(".stage").addEventListener("click", () => this._tap());
    root.querySelectorAll(".btns button").forEach((b) =>
      b.addEventListener("click", (ev) => { ev.stopPropagation(); this._action(b.dataset.a); }));
    this._wrap = root.querySelector(".wrap");
    this._built = true;
  }

  get _travelMs() {
    return Math.max(1, Number(this._config.travel_time) || 20) * 1000;
  }

  // Положение по модели: при движении считается от времени, при стопе — запомненное.
  _modelP(L, now = Date.now()) {
    if (!L) return null;
    const k = (now - L.t) / this._travelMs;
    if (L.state === "opening") return Math.min(1, L.p0 + k);
    if (L.state === "closing") return Math.max(0, L.p0 - k);
    if (L.state === "stopped") return L.p0;
    return L.state === "open" ? 1 : 0;
  }

  // Датчик сообщает только open/closed (и может врать) — ведём свою модель по нажатиям, как пульт.
  _effective(raw) {
    const m = this._m;
    const changed = m.lastRaw != null && raw !== m.lastRaw;
    if (raw !== m.lastRaw) { m.lastRaw = raw; this._save(); }
    let L = m.local || null;
    if (["opening", "closing", "stopped"].includes(raw)) { L = null; }
    else if (raw === "closed") {
      // Датчик «закрыто» — ворота закрыты, что бы ни говорила модель.
      // Исключение: только что нажали «открыть» и ждём, пока створка сойдёт с датчика (до 5 с).
      if (!(L && L.state === "opening" && L.wait && Date.now() - L.t < 5000)) L = null;
    }
    else if (L && changed) {
      if (L.state === "opening" && L.wait && raw === "open") {
        L = { state: "opening", t: Date.now(), p0: 0 }; // поехали: отсчёт хода с момента схода с датчика
      }
      // Открыто/закрыто — если датчик сам сменился (например, пульт), верим датчику.
      else if ((L.state === "open" || L.state === "closed") && raw === "open") L = null;
    }
    if (L && !L.wait && (L.state === "opening" || L.state === "closing")) {
      const p = this._modelP(L);
      if (L.state === "opening" && p >= 1) L = { state: "open", t: Date.now(), p0: 1 };
      else if (L.state === "closing" && p <= 0) L = { state: "closed", t: Date.now(), p0: 0 };
    }
    if (L !== (m.local || null)) { m.local = L; this._save(); }
    return L ? L.state : raw;
  }

  _update() {
    const st = this._hass.states[this._config.entity];
    const state = this._effective(st ? st.state : "unavailable");
    const name = this._config.name || (st && st.attributes.friendly_name) || this._config.entity;
    const pos = st && st.attributes.current_position;
    const moving = state === "opening" || state === "closing";
    this._wrap.className = `wrap ${state} ${moving ? "moving" : ""}`;
    this.shadowRoot.querySelector(".name").textContent = name;
    let label = STATE_RU[state] || state;
    if (state === "stopped" && this._m.local) label += ` ${Math.round(this._m.local.p0 * 100)}%`;
    this.shadowRoot.querySelector(".state").textContent = label;
    if (!this._raf) this._loop();
  }

  // Куда рисовать сейчас.
  _targetP() {
    const L = this._m.local;
    if (L && L.wait) return 0;
    if (L) return this._modelP(L);
    const st = this._hass && this._hass.states[this._config.entity];
    const pos = st && st.attributes.current_position;
    if (typeof pos === "number") return pos / 100;
    if (st && st.state === "open") return 1;
    if (st && st.state === "closed") return 0;
    return this._vis ?? 0;
  }

  _loop() {
    let prev = performance.now();
    const step = (now) => {
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      const L = this._m.local;
      const target = this._targetP();
      if (this._vis === null) this._vis = target;
      const moving = L && (L.state === "opening" || L.state === "closing");
      if (moving && !L.wait) this._vis = target; // при движении — точно по модели
      else if (!moving) {
        const q = dt / Math.max(0.3, Number(this._config.quick_time) || 3);
        const d = target - this._vis;
        this._vis = Math.abs(d) <= q ? target : this._vis + Math.sign(d) * q;
      }
      this._render();
      if (moving && this._hass) {
        // проверить окончание хода
        const before = L.state;
        this._effective(this._hass.states[this._config.entity]?.state ?? "unavailable");
        if ((this._m.local && this._m.local.state) !== before) this._update();
      }
      if (moving || this._vis !== this._targetP()) this._raf = requestAnimationFrame(step);
      else this._raf = null;
    };
    this._raf = requestAnimationFrame(step);
  }

  _render() {
    const p = this._vis ?? 0;
    const r = this.shadowRoot;
    r.querySelectorAll(".leaf.l").forEach((e) => (e.style.transform = `rotateY(${-62 * p}deg)`));
    r.querySelectorAll(".leaf.r").forEach((e) => (e.style.transform = `rotateY(${62 * p}deg)`));
    r.querySelectorAll(".shutter").forEach((e) => (e.style.height = `${100 - 94 * p}%`));
  }

  _action(a, press) {
    const now = Date.now();
    const m = this._m;
    const cur = this._effective(this._hass.states[this._config.entity]?.state);
    const p = m.local ? this._modelP(m.local, now) : (this._vis ?? this._targetP());
    const rawNow = this._hass.states[this._config.entity]?.state;
    if (a === "open_cover") { m.local = { state: "opening", t: now, p0: p, wait: rawNow === "closed" }; m.dir = "opening"; }
    else if (a === "close_cover") { m.local = { state: "closing", t: now, p0: p }; m.dir = "closing"; }
    else if (cur === "opening" || cur === "closing") { m.local = { state: "stopped", t: now, p0: p }; m.dir = cur; }
    this._vis = p;
    this._save();
    if (press) this._hass.callService("switch", this._config.press_service === "toggle" ? "toggle" : "turn_on",
      { entity_id: this._config.press_entity });
    else this._hass.callService("cover", a, { entity_id: this._config.entity });
    this._update();
  }

  _tap() {
    const id = this._config.entity;
    if (this._config.tap_action === "cycle") {
      const lock = Math.max(0, Number(this._config.tap_lock ?? 4)) * 1000;
      if (this._m.lastTap && Date.now() - this._m.lastTap < lock) return; // пауза между командами
      this._m.lastTap = Date.now();
      // Как пульт с одной кнопкой: открыть → стоп → закрыть → стоп → открыть…
      const cur = this._effective(this._hass.states[id]?.state);
      if (cur === "unavailable" || cur === "unknown") return;
      const press = !!this._config.press_entity;
      if (cur === "opening" || cur === "closing") this._action("stop_cover", press);
      else if (cur === "stopped") this._action(this._m.dir === "closing" ? "open_cover" : "close_cover", press);
      else if (cur === "open") this._action("close_cover", press);
      else this._action("open_cover", press);
    } else if (this._config.tap_action === "toggle") {
      this._hass.callService("cover", "toggle", { entity_id: id });
    } else {
      const ev = new Event("hass-more-info", { bubbles: true, composed: true });
      ev.detail = { entityId: id };
      this.dispatchEvent(ev);
    }
  }
}

if (!customElements.get("gate-anim-card")) customElements.define("gate-anim-card", GateAnimCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "gate-anim-card", name: "Gate animation card",
  description: "Распашные ворота и рольставни с анимацией по состоянию" });
