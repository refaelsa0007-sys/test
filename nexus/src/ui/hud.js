// In-game HUD: resources, clock, messages, minimap, selection panel with 3D portrait,
// command card + tooltips, control groups, tech tree, pause/settings/save, end screen.
import { RES_ICON, icon, upgradeIcon } from './icons.js';
import { RANK_NAMES, weaponsOf, speedOf } from '../sim/units.js';
import { upgradeCost } from '../data/index.js';
import { saveGame } from '../save.js';
import { MODES, CAMPAIGN } from '../sim/modes.js';
import { CHARACTERS } from '../data/story.js';

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const fmtT = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const RES_COL = { m: '#6cc8ff', p: '#5dff6a', e: '#d58aff' };
const costShort = c => ['m', 'p', 'e'].filter(k => c && c[k]).map(k => `<i style="color:${RES_COL[k]}">${c[k]}</i>`).join('<i style="opacity:.5">·</i>');
const costHtml = c => {
  if (!c) return '';
  const p = [];
  if (c.m) p.push(`${RES_ICON.m.replace('class="ic"', 'class="ic" width="13" height="13"')} ${c.m}`);
  if (c.p) p.push(`${RES_ICON.p.replace('class="ic"', 'class="ic" width="13" height="13"')} ${c.p}`);
  if (c.e) p.push(`${RES_ICON.e.replace('class="ic"', 'class="ic" width="13" height="13"')} ${c.e}`);
  if (c.en) p.push(`<span style="color:#e08aff">⚡ ${c.en} energy</span>`);
  return p.join('&nbsp;&nbsp;');
};

export class HUD {
  constructor(game) { this.g = game; this.root = null; this.overUI = false; this.msgs = []; this.pings = []; this.t = 0; }

  mount() {
    const ui = document.getElementById('ui');
    this.unmount();
    const g = this.g, w = g.world;
    const R = this.root = h('div'); R.id = 'hud';
    R.innerHTML = `
      <div class="topleft pe"><div class="panel clock" id="h-clock">0:00</div><div class="panel speed pe" id="h-speed" title="Game speed (+/-)">x1</div>
        <button class="btn small pe" id="h-menu">Menu (F10)</button><button class="btn small pe" id="h-tech">Tech (F3)</button><button class="btn small pe" id="h-help">Help (F9)</button>
        <button class="btn small pe" id="h-follow" title="Camera follows the selected units (F)">⌖ Follow</button><button class="btn small pe" id="h-home" title="Jump to your main base (Backspace)">⌂ Base</button></div>
      <div class="topbar pe">
        <div class="panel res" id="r-m">${RES_ICON.m}<span>0</span></div>
        <div class="panel res" id="r-p">${RES_ICON.p}<span>0</span></div>
        <div class="panel res" id="r-e">${RES_ICON.e}<span>0</span></div>
        <div class="panel res" id="r-s">${RES_ICON.s}<span>0/0</span></div>
      </div>
      <div class="msgs" id="h-msgs"></div>
      <div class="comms pe" id="h-comms" style="display:none"></div>
      <div class="actlog" id="h-log"></div>
      <div class="panel prod pe" id="h-prod" style="display:none"></div>
      <div class="respop" id="h-respop"></div>
      <div class="alertflash" id="h-flash"></div>
      <div class="selbox" id="h-box" style="display:none"></div>
      <div class="panel idle-btn pe" id="h-idle" style="display:none"></div>
      <div class="groups pe" id="h-groups"></div>
      <div class="bottom">
        <div class="panel cut mm-wrap"><canvas id="h-mm" width="220" height="220"></canvas></div>
        <div class="panel sel-panel" id="h-sel"></div>
        <div class="panel cut cmd" id="h-cmd"></div>
      </div>
      <div class="panel tooltip" id="h-tip" style="display:none"></div>`;
    ui.appendChild(R);
    this.$ = id => R.querySelector('#' + id);
    this.mm = this.$('h-mm'); this.mmx = this.mm.getContext('2d');
    this.buildMinimapBase();
    this.cmdEls = [];
    const cmd = this.$('h-cmd');
    for (let i = 0; i < 15; i++) {
      const b = h('button', 'cb'); b.dataset.i = i; cmd.appendChild(b); this.cmdEls.push(b);
      b.addEventListener('click', () => { const s = this.card?.[i]; if (s) g.pressButton(s); });
      b.addEventListener('mouseenter', () => { this.tipI = i; this.g.audio.ui('hover'); });
      b.addEventListener('mouseleave', () => { if (this.tipI === i) this.tipI = -1; });
    }
    this.tipI = -1;
    // UI hover tracking (no world picking under panels)
    R.querySelectorAll('.pe, .bottom > *').forEach(el => { el.addEventListener('mouseenter', () => this.overUI = true); el.addEventListener('mouseleave', () => this.overUI = false); });
    this.$('h-menu').onclick = () => this.togglePause();
    this.$('h-tech').onclick = () => this.toggleTech();
    this.$('h-help').onclick = () => this.toggleHelp();
    this.$('h-speed').onclick = () => { const s = [0.5, 1, 1.5, 2]; g.speed = s[(s.indexOf(g.speed) + 1) % s.length] || 1; };
    this.$('h-idle').onclick = () => g.selectIdleWorker();
    this.$('h-follow').onclick = () => g.toggleFollow();
    this.$('h-home').onclick = () => g.jumpHome();
    this.$('h-comms').onclick = () => this.skipComms();
    this.logs = []; this.comms = []; this.commCur = null;
    // minimap input
    const mmPos = e => { const r = this.mm.getBoundingClientRect(); const S = w.map.w; return { x: (e.clientX - r.left) / r.width * S, z: (e.clientY - r.top) / r.height * S }; };
    this.mm.addEventListener('contextmenu', e => e.preventDefault());
    this.mm.addEventListener('mousedown', e => {
      const p = mmPos(e);
      if (e.button === 0) {
        if (g.mode && g.mode.type === 'target') { const sp = g.r.project(p.x, g.world.map.heightAt(p.x, p.z), p.z); g.applyMode(sp.x, sp.y, e.shiftKey); return; }
        g.centerOn(p.x, p.z); this.mmDrag = true;
      } else if (e.button === 2) { g.smart(p.x, p.z, null, e.shiftKey); }
    });
    window.addEventListener('mousemove', this._mmMove = e => { if (this.mmDrag && g.world) { const p = mmPos(e); g.centerOn(p.x, p.z); } });
    window.addEventListener('mouseup', this._mmUp = () => { this.mmDrag = false; });
    // portrait host (WebGL scissor render)
    this.selKey = '';
    if (w.survival) { const wv = h('div', 'panel wave pe'); wv.id = 'h-wave'; R.appendChild(wv); }
    if (w.sandbox) this.buildSandbox();
  }
  unmount() {
    if (this.root) { this.root.remove(); this.root = null; }
    if (this._mmMove) { window.removeEventListener('mousemove', this._mmMove); window.removeEventListener('mouseup', this._mmUp); }
    if (this._sbKey) { window.removeEventListener('keydown', this._sbKey); this._sbKey = null; }
    this.pauseEl = this.endEl = this.helpEl = this.techEl = this.subEl = null; this.techOpen = false;
    this.overUI = false; this.msgs = []; this.pings = []; this.logs = []; this.comms = []; this.commCur = null;
    this.g.r.renderPortrait(null);
  }

  // ------------------------------------------------------------ per-frame
  update(dt) {
    if (!this.root) return;
    const g = this.g, w = g.world, P = g.P;
    this.t += dt;
    // resources
    const set = (id, v, warn) => { const el = this.$(id); const s = el.lastChild; if (s.textContent !== v) s.textContent = v; el.classList.toggle('warn', !!warn); };
    set('r-m', String(Math.floor(P.res.m))); set('r-p', String(Math.floor(P.res.p))); set('r-e', String(Math.floor(P.res.e)));
    set('r-s', `${Math.ceil(P.supply)}/${P.cap}`, P.supply >= P.cap && P.cap < 200);
    this.$('h-clock').textContent = fmtT(w.time) + (g.paused ? ' (paused)' : '');
    this.$('h-speed').textContent = 'x' + g.speed;
    const wv = this.$('h-wave'); if (wv && w.survival) { const S = w.survival; wv.innerHTML = S.wave >= S.total ? `Final wave! Destroy remaining attackers` : `Wave <b>${S.wave}</b> / ${S.total} — next in <b>${Math.max(0, Math.ceil(S.next - w.time))}s</b>`; }
    // messages
    const mEl = this.$('h-msgs');
    this.msgs = this.msgs.filter(m => m.end > this.t);
    const html = this.msgs.slice(-5).map(m => `<div class="msg ${m.kind}">${m.text}</div>`).join('');
    if (html !== this.msgHtml) { mEl.innerHTML = html; this.msgHtml = html; }
    // throttled panels
    this.slow = (this.slow || 0) + dt;
    if (this.slow > 0.1) {
      this.slow = 0;
      this.updateCard(); this.updateSel(); this.updateGroups(); this.updateIdle(); this.updateProd(); this.renderLog();
      this.$('h-follow').classList.toggle('primary', !!g.follow);
      if (this.techOpen) this.renderTech();
    }
    this.updateTip();
    this.updateComms(dt);
    this.drawMinimap(dt);
    // portrait
    const pr = this.portraitEl;
    if (pr && pr.isConnected) { const r = pr.getBoundingClientRect(); this.pFrame = (this.pFrame || 0) + 1; if (this.pFrame % 2 === 0) g.r.renderPortrait(this.portraitDef, this.portraitTeam, { host: pr, w: r.width - 2, h: r.height - 2 }); }
    else g.r.renderPortrait(null);
    const fl = this.$('h-flash'); fl.style.opacity = this.flashT > this.t ? 0.8 : 0;
  }

  message(text, kind = 'info', dur = 3.5) {
    const last = this.msgs[this.msgs.length - 1];
    if (last && last.text === text) { last.end = this.t + dur; return; }
    this.msgs.push({ text, kind, end: this.t + dur });
    if (kind === 'alert') this.flashT = this.t + 0.4;
  }
  ping(x, z, col = '#ff3020') { this.pings.push({ x, z, t: 0, col }); }

  // ------------------------------------------------------------ action feedback
  // Activity log: every purchase / completion appears here with its icon.
  log(text, kind = 'buy', img = null) {
    this.logs.push({ text, kind, img, t: this.t });
    if (this.logs.length > 7) this.logs.shift();
    this.logDirty = true;
  }
  renderLog() {
    const el = this.$('h-log'); if (!el) return;
    const before = this.logs.length;
    this.logs = this.logs.filter(l => this.t - l.t < 9);
    if (!this.logDirty && before === this.logs.length) { for (const d of el.children) d.style.opacity = Math.max(0, Math.min(1, (9 - (this.t - +d.dataset.t)) / 2)); return; }
    this.logDirty = false;
    el.innerHTML = this.logs.map(l => `<div class="lg ${l.kind}" data-t="${l.t}">${l.img ? (l.img.startsWith('<svg') ? l.img.replace('<svg', '<svg width="22" height="22"') : `<img src="${l.img}">`) : ''}<span>${l.text}</span></div>`).join('');
  }
  // Floating +/- numbers under the resource bar.
  resPop(res, amount) {
    const box = this.$('h-respop'), src = this.$('r-' + res); if (!box || !src || !amount) return;
    const r = src.getBoundingClientRect();
    const d = h('div', 'rp ' + (amount < 0 ? 'neg' : 'pos'), (amount > 0 ? '+' : '−') + Math.abs(Math.round(amount)));
    d.style.left = (r.left + r.width / 2) + 'px'; d.style.top = (r.bottom + 2) + 'px'; d.style.color = amount < 0 ? '#ff8a70' : RES_COL[res];
    box.appendChild(d); setTimeout(() => d.remove(), 1600);
    src.classList.remove('flash-neg', 'flash-pos'); void src.offsetWidth; src.classList.add(amount < 0 ? 'flash-neg' : 'flash-pos');
  }
  spend(cost) { for (const k of ['m', 'p', 'e']) if (cost && cost[k]) this.resPop(k, -cost[k]); }
  // Global production overview: everything being built, trained or researched.
  updateProd() {
    const g = this.g, w = g.world, P = g.P, el = this.$('h-prod'); if (!el) return;
    const rows = [];
    for (const b of w.ents) {
      if (b.dead || b.owner !== g.pid || b.cat !== 'building') continue;
      if (!b.built) { rows.push({ id: b.id, img: g.r.icon(b.defId, P.color.hex), name: b.def.name, f: b.progress, left: (1 - b.progress) * b.def.time, kind: 'bld' }); continue; }
      if (b.queue) b.queue.forEach((q, i) => {
        const u = q.kind === 'unit' ? P.F.units[q.key] : null;
        const up = q.kind === 'research' ? P.F.upgrades[q.key] : null;
        rows.push({ id: b.id, img: u ? g.r.icon(u.id, P.color.hex) : null, svg: up ? upgradeIcon(q.key) : q.kind === 'nuke' ? icon('nukearm') : null, name: u ? u.name : up ? up.name + (up.levels > 1 ? ' ' + q.level : '') : 'Nuke', f: i === 0 ? q.t / q.total : 0, left: i === 0 ? q.total - q.t : q.total, kind: q.kind, wait: i > 0 });
      });
    }
    for (const e of w.ents) if (!e.dead && e.owner === g.pid && e.cocoon && e.cocoon.into) { const d = w.players[g.pid].F.units[e.cocoon.into.split('.')[1]]; if (d) rows.push({ id: e.id, img: g.r.icon(d.id, P.color.hex), name: d.name, f: e.cocoon.t / e.cocoon.total, left: e.cocoon.total - e.cocoon.t, kind: 'unit' }); }
    if (!rows.length) { if (el.style.display !== 'none') el.style.display = 'none'; return; }
    el.style.display = 'block';
    const show = rows.slice(0, 12);
    const key = show.map(r => r.id + r.name + r.wait).join('|');
    if (el.dataset.k !== key) {
      el.dataset.k = key;
      el.innerHTML = `<div class="ph">IN PRODUCTION <b>${rows.length}</b></div>` + show.map((r, i) => `<div class="pr ${r.kind}${r.wait ? ' wait' : ''}" data-id="${r.id}" data-i="${i}">${r.img ? `<img src="${r.img}">` : (r.svg || '').replace('<svg', '<svg width="26" height="26"')}<div class="pm"><div class="pn">${r.name}</div><div class="pb"><i></i></div></div><div class="pt"></div></div>`).join('');
      el.querySelectorAll('.pr').forEach(d => d.onclick = () => { const e = w.get(+d.dataset.id); if (e) { g.select([e]); g.centerOn(e.x, e.z); } });
    }
    el.querySelectorAll('.pr').forEach(d => { const r = show[+d.dataset.i]; if (!r) return; d.querySelector('.pb i').style.width = Math.round(100 * Math.min(1, r.f)) + '%'; d.querySelector('.pt').textContent = r.wait ? 'queued' : Math.ceil(r.left) + 's'; });
  }

  // ------------------------------------------------------------ story comms
  comm(who, text) {
    const C = CHARACTERS[who]; if (!C) return;
    this.comms.push({ C, text });
  }
  skipComms() { if (this.commCur) this.commCur.end = 0; }
  updateComms(dt) {
    const el = this.$('h-comms'); if (!el) return;
    let c = this.commCur;
    if (c && this.t > c.end) { c = this.commCur = null; }
    if (!c && this.comms.length) {
      const n = this.comms.shift();
      c = this.commCur = { ...n, start: this.t, end: this.t + 3.2 + n.text.length * 0.05 };
      const team = n.C.faction === 'neutral' ? 0xd58cff : n.C.faction === this.g.P.faction ? this.g.P.color.hex : 0xff6040;
      el.innerHTML = `<div class="cp"><img src="${this.g.r.icon(n.C.portrait, team)}"></div><div class="cx2"><div class="cn" style="color:${n.C.color}">${n.C.name}</div><div class="ct">${n.C.title}</div><div class="ctx"></div></div>`;
      el.style.display = 'flex'; el.classList.remove('out'); this.g.audio.ui('ready');
    }
    if (!c) { if (el.style.display !== 'none' && !el.classList.contains('out')) { el.classList.add('out'); setTimeout(() => { if (!this.commCur) el.style.display = 'none'; }, 400); } return; }
    const n = Math.min(c.text.length, Math.floor((this.t - c.start) * 55));
    const tx = el.querySelector('.ctx'); if (tx && tx.dataset.n !== String(n)) { tx.dataset.n = n; tx.textContent = c.text.slice(0, n); }
  }
  selBox(d) {
    const el = this.$('h-box'); if (!el) return;
    if (!d) { el.style.display = 'none'; return; }
    const x = Math.min(d.x0, d.x1), y = Math.min(d.y0, d.y1), wd = Math.abs(d.x1 - d.x0), ht = Math.abs(d.y1 - d.y0);
    if (wd < 4 && ht < 4) { el.style.display = 'none'; return; }
    Object.assign(el.style, { display: 'block', left: x + 'px', top: y + 'px', width: wd + 'px', height: ht + 'px' });
  }

  // ------------------------------------------------------------ command card
  updateCard() {
    const card = this.card = this.g.commandCard();
    for (let i = 0; i < 15; i++) {
      const s = card[i], b = this.cmdEls[i];
      if (!s) { if (b.dataset.k !== '-') { b.innerHTML = ''; b.dataset.k = '-'; b.classList.add('empty'); b.classList.remove('dis', 'active'); } continue; }
      b.classList.remove('empty');
      const key = s.name + '|' + (s.img ? 'i' : 's') + '|' + s.hk + '|' + (s.count ?? '') + '|' + (s.cost ? JSON.stringify(s.cost) : '');
      if (b.dataset.k !== key) {
        b.dataset.k = key;
        b.innerHTML = (s.img ? `<img src="${s.img}" draggable="false">` : s.svg || icon('generic')) + (s.hk && s.hk !== 'Escape' ? `<span class="hk">${s.hk}</span>` : s.hk === 'Escape' ? '<span class="hk">Esc</span>' : '') + (s.count !== null && s.count !== undefined ? `<span class="cnt">${s.count}</span>` : '') + (s.cost && (s.cost.m || s.cost.p || s.cost.e) ? `<span class="cc">${costShort(s.cost)}</span>` : '') + '<div class="cdv" style="transform:scaleY(0)"></div>';
      }
      b.classList.toggle('dis', !!s.dis);
      b.classList.toggle('active', !!s.active || (this.g.mode && this.g.mode.kind && s.name.toLowerCase().startsWith(this.g.mode.kind)));
      const cdv = b.querySelector('.cdv'); if (cdv) cdv.style.transform = `scaleY(${s.cd || 0})`;
    }
  }
  updateTip() {
    const tip = this.$('h-tip');
    const s = this.tipI >= 0 && this.card ? this.card[this.tipI] : null;
    if (!s) { tip.style.display = 'none'; return; }
    const key = this.tipI + s.name + s.req + s.dis;
    if (tip.dataset.k !== key) {
      tip.dataset.k = key;
      tip.innerHTML = `<div class="tn">${s.name}${s.hk ? ` <span style="color:var(--acc2);font-size:12px">[${s.hk === 'Escape' ? 'Esc' : s.hk}]</span>` : ''}</div>` +
        (s.cost ? `<div class="tc">${costHtml(s.cost)}${s.supply ? `&nbsp;&nbsp;${RES_ICON.s.replace('class="ic"', 'class="ic" width="13" height="13"')} ${s.supply}` : ''}${s.time ? `&nbsp;&nbsp;⏱ ${Math.round(s.time)}s` : ''}</div>` : '') +
        (s.req ? `<div class="tr">${s.req}</div>` : '') + (s.desc ? `<div class="td">${s.desc}</div>` : '');
    }
    tip.style.display = 'block';
  }

  // ------------------------------------------------------------ selection panel
  updateSel() {
    const g = this.g, w = g.world, P = g.P;
    const el = this.$('h-sel');
    const sel = g.sel.map(id => w.get(id)).filter(Boolean);
    if (!sel.length) {
      const k = 'none';
      if (this.selKey !== k) {
        this.selKey = k; this.portraitEl = null;
        const sat = this.economySummary();
        el.innerHTML = `<div class="info"><div class="nm">${P.F.name}</div><div class="rl">${MODES[w.mode]?.name || 'Skirmish'} — ${w.map.name}</div>
          <div class="stats" style="margin-top:12px">${sat}</div>
          <div style="margin-top:12px;color:var(--dim);font-size:12px">${g.settings.easy !== false ? 'Easy controls: left-click ground to move, click an enemy to attack · drag to select · Esc deselects' : 'Left-click / drag to select · Right-click to command'} · right-drag pans · F1 idle worker · F2 army</div></div>`;
      } else { const s = el.querySelector('.stats'); if (s) s.innerHTML = this.economySummary(); }
      return;
    }
    if (sel.length === 1) return this.single(el, sel[0]);
    // multi-select grid
    const act = g.activeType();
    const key = 'multi' + sel.map(e => e.id).join(',') + act;
    if (this.selKey !== key) {
      this.selKey = key; this.portraitEl = null;
      el.innerHTML = '<div class="multi"></div>';
      const box = el.firstChild;
      for (const e of sel.slice(0, 96)) {
        const d = h('div', 'mu' + (e.defId === act ? ' act' : ''));
        d.innerHTML = `<img src="${g.r.icon(e.defId, w.players[e.owner]?.color.hex ?? 0x888888)}" draggable="false">${e.maxSh ? '<div class="ms"><i></i></div>' : ''}<div class="mh"><i></i></div>`;
        d.dataset.id = e.id;
        d.onclick = ev => {
          if (ev.shiftKey) g.sel = g.sel.filter(id => id !== e.id);
          else if (ev.ctrlKey) g.sel = g.sel.filter(id => w.get(id)?.defId === e.defId);
          else g.select([e]);
        };
        d.title = e.def.name;
        box.appendChild(d);
      }
    }
    for (const d of el.querySelectorAll('.mu')) {
      const e = w.get(+d.dataset.id); if (!e) continue;
      d.querySelector('.mh i').style.width = (100 * e.hp / e.maxHp) + '%';
      const s = d.querySelector('.ms i'); if (s) s.style.width = (100 * e.sh / e.maxSh) + '%';
    }
  }
  economySummary() {
    const w = this.g.world, pid = this.g.pid;
    const my = w.ents.filter(e => e.owner === pid);
    const workers = my.filter(e => e.def.worker).length, army = my.filter(e => e.cat === 'unit' && !e.def.worker && e.key !== 'vesicle').length, bld = my.filter(e => e.cat === 'building').length;
    const st = w.players[pid].stats;
    const P = w.players[pid], F = P.F;
    const mech = F.salvage ? `<div><span>Salvaged</span> ${st.salvaged || 0}</div>` : F.plunder ? `<div><span>Plundered</span> ${st.plundered || 0}</div>` : F.income ? `<div><span>Grown</span> ${Math.floor(st.grown || 0)}</div>` : '';
    return `<div style="grid-column:1/-1;color:var(--acc)"><span>Racial trait</span> ${F.mechanic || ''}</div>${mech}<div><span>Workers</span> ${workers}</div><div><span>Army</span> ${army}</div><div><span>Structures</span> ${bld}</div><div><span>Kills</span> ${st.killed}</div><div><span>Losses</span> ${st.lost}</div><div><span>Mined</span> ${Math.round(st.gathered.m + st.gathered.p + st.gathered.e)}</div>`;
  }
  single(el, e) {
    const g = this.g, w = g.world, def = e.def;
    const own = e.owner === g.pid;
    const team = w.players[e.owner]?.color.hex ?? 0x888888;
    const key = 'one' + e.id + (e.built ? 'b' : '') + (e.queue ? e.queue.map(q => q.key).join() : '') + e.defId;
    if (this.selKey !== key) {
      this.selKey = key;
      const owner = e.owner >= 0 ? w.players[e.owner] : null;
      el.innerHTML = `<div class="portrait"><div class="pn">${owner ? owner.name : 'Neutral'}</div></div><div class="info"><div class="nm"></div><div class="rl"></div><div class="bars"></div><div class="stats"></div><div class="queue"></div></div>`;
      this.portraitEl = el.querySelector('.portrait');
      this.portraitDef = e.defId; this.portraitTeam = team;
      el.querySelector('.nm').textContent = def.name || (e.key === 'mineral' ? 'Mineral Field' : e.key === 'geyser' ? 'Plasma Vent' : 'Exotic Crystal');
      el.querySelector('.rl').textContent = e.cat === 'resource' ? 'Resource' : (def.role || (e.cat === 'building' ? 'Structure' : '')) + (owner && !own ? ` — ${owner.F.short}` : '');
    }
    const bars = el.querySelector('.bars');
    if (e.cat === 'resource') {
      bars.innerHTML = '';
      el.querySelector('.stats').innerHTML = `<div><span>Remaining</span> ${Math.floor(e.amount)}</div><div><span>Type</span> ${e.key === 'mineral' ? 'Minerals' : e.key === 'geyser' ? 'Plasma' : 'Exotic'}</div>`;
      el.querySelector('.queue').innerHTML = '';
      return;
    }
    let bh = '';
    if (e.maxSh) bh += `<div class="bar sh"><i style="width:${100 * e.sh / e.maxSh}%"></i><b>${Math.ceil(e.sh)} / ${e.maxSh}</b></div>`;
    bh += `<div class="bar hp"><i style="width:${100 * e.hp / e.maxHp}%"></i><b>${Math.ceil(e.hp)} / ${Math.round(e.maxHp)}</b></div>`;
    if (e.maxEn && own) bh += `<div class="bar en"><i style="width:${100 * e.en / e.maxEn}%"></i><b>${Math.floor(e.en)} / ${e.maxEn}</b></div>`;
    if (e.cat === 'building' && !e.built) bh += `<div class="bar pr"><i style="width:${100 * e.progress}%"></i><b>Constructing ${Math.floor(e.progress * 100)}%</b></div>`;
    if (e.cocoon) bh += `<div class="bar pr"><i style="width:${100 * e.cocoon.t / e.cocoon.total}%"></i><b>Morphing ${Math.floor(100 * e.cocoon.t / e.cocoon.total)}%</b></div>`;
    bars.innerHTML = bh;
    const P = w.players[e.owner];
    let st = '';
    const armor = (def.armor || 0) + (P && def.upg?.a ? (P.upgrades[def.upg.a] || 0) : 0);
    st += `<div><span>Armor</span> ${armor}</div>`;
    const W = e.cat === 'unit' ? weaponsOf(e) : def.weapons || [];
    for (const wp of W.slice(0, 2)) {
      const up = P && def.upg?.w ? (P.upgrades[def.upg.w] || 0) : 0;
      st += `<div><span>${wp.n || 'Weapon'}</span> ${wp.d + up * (wp.ud || 1)}${wp.multi ? '×' + wp.multi : ''}${wp.b ? ` (+${Object.entries(wp.b).map(([k, v]) => v + ' ' + k).join(', ')})` : ''} · R${wp.rng} · ${wp.tg === 'ga' ? 'G+A' : wp.tg === 'a' ? 'Air' : 'Ground'}</div>`;
    }
    if (e.cat === 'unit') {
      st += `<div><span>Speed</span> ${speedOf(w, e).toFixed(1)}</div>`;
      if (!def.worker && e.key !== 'vesicle') st += `<div><span>Rank</span> ${RANK_NAMES[e.rank]} (${e.kills} kills)</div>`;
      if (def.attrs) st += `<div><span>Type</span> ${def.attrs.join(', ')}</div>`;
      if (e.carry) st += `<div><span>Carrying</span> ${e.carry}</div>`;
    } else if (e.cat === 'building') {
      if (def.provides) st += `<div><span>Supply</span> +${def.provides}</div>`;
      if (def.larva) st += `<div><span>Larva</span> ${e.larva} / 3</div>`;
      if (def.extractor && e.built) { const gz = w.get(e.geyser); st += `<div><span>Plasma left</span> ${gz ? Math.floor(gz.amount) : 0}</div>`; }
      if (def.needsPower && e.unpowered) st += `<div style="color:var(--bad)">UNPOWERED</div>`;
      if (def.detector) st += `<div><span>Detector</span> yes</div>`;
    }
    el.querySelector('.stats').innerHTML = st;
    // production queue
    const qel = el.querySelector('.queue');
    if (own && e.queue && e.built) {
      let qh = '';
      for (let i = 0; i < 5; i++) {
        const q = e.queue[i];
        if (!q) { qh += '<div class="qi empty"></div>'; continue; }
        const img = q.kind === 'research' ? upgradeIcon(q.key) : q.kind === 'nuke' ? icon('nukearm') : `<img src="${g.r.icon(P.F.units[q.key].id, P.color.hex)}" draggable="false">`;
        qh += `<div class="qi" data-i="${i}" title="Click to cancel">${img}<div class="qp" style="width:${i === 0 ? 100 * q.t / q.total : 0}%"></div></div>`;
      }
      if (qel.dataset.n !== String(e.queue.length) || qel.dataset.id !== String(e.id)) {
        qel.innerHTML = qh; qel.dataset.n = e.queue.length; qel.dataset.id = e.id;
        qel.querySelectorAll('.qi[data-i]').forEach(d => d.onclick = () => { g.cmd({ type: 'cancel', ids: [e.id], index: +d.dataset.i }); g.audio.ui('click'); });
      } else { const p = qel.querySelector('.qp'); if (p && e.queue[0]) p.style.width = (100 * e.queue[0].t / e.queue[0].total) + '%'; }
    } else if (qel.innerHTML) { qel.innerHTML = ''; qel.dataset.n = ''; }
  }

  updateGroups() {
    const g = this.g, w = g.world;
    let html = '';
    for (let n = 1; n <= 10; n++) {
      const k = n % 10; const grp = g.groups[k].filter(id => w.get(id));
      if (grp.length) html += `<div class="panel grp" data-k="${k}"><b>${k}</b>${grp.length}</div>`;
    }
    const el = this.$('h-groups');
    if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; el.querySelectorAll('.grp').forEach(d => d.onclick = () => { const k = +d.dataset.k; g.select(g.groups[k].map(id => w.get(id)).filter(Boolean)); }); }
  }
  updateIdle() {
    const n = this.g.idleWorkers().length, el = this.$('h-idle');
    el.style.display = n ? 'block' : 'none';
    el.innerHTML = `Idle workers: <b>${n}</b> (F1)`;
  }

  // ------------------------------------------------------------ minimap
  buildMinimapBase() {
    const w = this.g.world, m = w.map, S = m.w;
    const c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'); const img = x.createImageData(S, S);
    for (let z = 0; z < S; z++) for (let xx = 0; xx < S; xx++) {
      const i = z * S + xx, o = i * 4;
      let r, gg, b;
      const lvl = m.level[i], bio = m.biome[i];
      if (m.mountain[i] || !m.walk[i]) { r = 52; gg = 48; b = 52; }
      else if (lvl === 2) { r = 96; gg = 92; b = 82; }
      else if (lvl === 1) { r = 70; gg = 74; b = 66; }
      else { r = 44; gg = 52; b = 50; }
      if (bio === 1) { r *= 0.8; gg *= 1.1; b *= 0.9; } else if (bio === 2) { r *= 1.05; gg *= 0.95; b *= 0.85; } else if (bio === 3) { r *= 0.95; gg *= 0.9; b *= 1.2; }
      if (m.ramp[i]) { r += 20; gg += 18; b += 12; }
      img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    this.mmBase = c;
    this.fogC = document.createElement('canvas'); this.fogC.width = this.fogC.height = S;
    this.fogImg = this.fogC.getContext('2d').createImageData(S, S);
    this.mmFogVer = -1;
  }
  drawMinimap(dt) {
    const g = this.g, w = g.world, x = this.mmx, S = w.map.w, k = 220 / S;
    this.mmT = (this.mmT || 0) + dt;
    if (this.mmT < 0.1) { this.drawMMView(); return; }
    this.mmT = 0;
    x.imageSmoothingEnabled = true;
    x.drawImage(this.mmBase, 0, 0, 220, 220);
    // fog
    const fog = w.fog[g.P.team];
    if (fog && w.fogEnabled && !g.spectating) {
      if (fog.version !== this.mmFogVer) {
        this.mmFogVer = fog.version;
        const d = this.fogImg.data, v = fog.vis;
        for (let i = 0; i < v.length; i++) { d[i * 4 + 3] = v[i] === 2 ? 0 : v[i] === 1 ? 120 : 235; }
        this.fogC.getContext('2d').putImageData(this.fogImg, 0, 0);
      }
      x.drawImage(this.fogC, 0, 0, 220, 220);
    }
    // creep
    // entities
    for (const e of w.ents) {
      if (e.dead || e.hidden) continue;
      if (e.cat === 'resource') {
        if (!fog || fog.explored(e.x, e.z) || g.spectating) { x.fillStyle = e.key === 'mineral' ? '#6cc8ff' : e.key === 'geyser' ? '#5dff6a' : '#d58aff'; x.fillRect(e.x * k - 1, e.z * k - 1, 2.5, 2.5); }
        continue;
      }
      if (!(e.owner === g.pid || g.spectating || w.visibleTo(g.P.team, e))) {
        if (e.cat === 'building' && g.r.objs.get(e.id)?.seen) { x.fillStyle = w.players[e.owner].color.css; x.globalAlpha = 0.5; x.fillRect((e.x - e.size / 2) * k, (e.z - e.size / 2) * k, e.size * k, e.size * k); x.globalAlpha = 1; }
        continue;
      }
      const col = w.players[e.owner]?.color.css || '#aaa';
      x.fillStyle = g.sel.includes(e.id) ? '#ffffff' : col;
      if (e.cat === 'building') { x.fillRect((e.x - e.size / 2) * k, (e.z - e.size / 2) * k, e.size * k, e.size * k); x.strokeStyle = 'rgba(0,0,0,.6)'; x.strokeRect((e.x - e.size / 2) * k, (e.z - e.size / 2) * k, e.size * k, e.size * k); }
      else { const s = e.r > 0.8 ? 3.5 : 2.5; x.fillRect(e.x * k - s / 2, e.z * k - s / 2, s, s); }
    }
    // pings
    this.pings = this.pings.filter(p => (p.t += 0.1) < 3);
    for (const p of this.pings) { x.strokeStyle = p.col; x.lineWidth = 2; x.globalAlpha = 1 - p.t / 3; x.beginPath(); x.arc(p.x * k, p.z * k, 4 + (p.t % 1) * 14, 0, 7); x.stroke(); x.globalAlpha = 1; }
    this.mmSnap = x.getImageData(0, 0, 220, 220);
    this.drawMMView(true);
  }
  drawMMView(fresh) {
    const x = this.mmx, g = this.g, S = g.world.map.w, k = 220 / S;
    if (!fresh && this.mmSnap) x.putImageData(this.mmSnap, 0, 0);
    const q = g.r.viewQuad();
    x.strokeStyle = '#ffffff'; x.lineWidth = 1.2; x.beginPath();
    q.forEach((p, i) => { const px = Math.max(-2, Math.min(222, p.x * k)), pz = Math.max(-2, Math.min(222, p.z * k)); i ? x.lineTo(px, pz) : x.moveTo(px, pz); });
    x.closePath(); x.stroke();
  }

  // ------------------------------------------------------------ overlays
  modalOpen() { return !!(this.pauseEl || this.endEl); }
  closeOverlays() {
    if (this.subEl) { this.subEl.remove(); this.subEl = null; return true; }
    if (this.techOpen) { this.toggleTech(); return true; }
    if (this.helpEl) { this.toggleHelp(); return true; }
    if (this.pauseEl) { this.togglePause(); return true; }
    return false;
  }
  togglePause() {
    const g = this.g;
    if (this.endEl) return;
    if (this.pauseEl) { this.pauseEl.remove(); this.pauseEl = null; g.paused = false; return; }
    g.paused = true;
    const m = this.pauseEl = h('div', 'modal');
    m.innerHTML = `<div class="panel cut"><h2>PAUSED</h2>
      <button class="btn" data-a="resume">Resume</button>
      <button class="btn" data-a="save">Save Game</button>
      <button class="btn" data-a="settings">Settings</button>
      <button class="btn" data-a="help">Controls</button>
      <button class="btn" data-a="surrender">Surrender</button>
      <button class="btn" data-a="quit">Quit to Main Menu</button></div>`;
    this.root.appendChild(m);
    m.querySelectorAll('button').forEach(b => b.onclick = () => {
      g.audio.ui('click');
      const a = b.dataset.a;
      if (a === 'resume') this.togglePause();
      if (a === 'save') {
        const name = 'Save ' + new Date().toLocaleString();
        const ok = saveGame(g.world, { desc: `${g.P.F.name} — ${g.world.map.name} — ${fmtT(g.world.time)}`, cfg: g.cfg, groups: g.groups, cam: { x: g.r.cam.x, z: g.r.cam.z } }, name);
        this.message(ok ? 'Game saved' : 'Save failed (storage full?)', ok ? 'good' : 'warn');
        this.togglePause();
      }
      if (a === 'settings') { this.subEl = g.app.menu.settingsPanel(() => { this.subEl?.remove(); this.subEl = null; }); this.root.appendChild(this.subEl); }
      if (a === 'help') { this.togglePause(); this.toggleHelp(); }
      if (a === 'surrender') { this.togglePause(); g.P.alive = false; for (const e of g.world.ents) if (e.owner === g.pid && !e.dead) { e.hp = 0; g.world.kill(e, null); } g.onEnd(false); }
      if (a === 'quit') { this.togglePause(); g.app.toMenu(); }
    });
  }
  showEnd(win) {
    const g = this.g, w = g.world;
    if (this.endEl || !this.root) return;
    if (this.pauseEl) { this.pauseEl.remove(); this.pauseEl = null; }
    const m = this.endEl = h('div', 'modal endscreen');
    const rows = w.players.filter(p => !p.horde || true).map(p => `<tr><td style="color:${p.color.css}">${p.name} (${p.F.short})</td><td>${p.stats.produced}</td><td>${p.stats.killed}</td><td>${p.stats.lost}</td><td>${Math.round(p.stats.gathered.m)}</td><td>${Math.round(p.stats.gathered.p)}</td><td>${Math.round(p.stats.gathered.e)}</td><td>${p.stats.built}</td></tr>`).join('');
    const ci = g.cfg.campaign, M = ci !== undefined ? CAMPAIGN[ci] : null;
    const nextMission = win && M && ci < CAMPAIGN.length - 1;
    const story = M ? (win ? M.outro : [{ who: Object.keys(CHARACTERS).find(k => CHARACTERS[k].faction === M.faction) || 'varro', text: 'We have been beaten back... Regroup, Commander. Kharos is not lost yet. Try again.' }]) : null;
    const storyHtml = story ? `<div class="outro">${story.map(l => { const C = CHARACTERS[l.who]; return `<div class="ol"><img src="${g.r.icon(C.portrait, C.faction === M.faction ? g.P.color.hex : 0xff6040)}"><div><b style="color:${C.color}">${C.name}</b><p>${l.text}</p></div></div>`; }).join('')}${win && ci === CAMPAIGN.length - 1 ? '<div class="theend">— THE END —<br><span>Thank you for playing NEXUS: Galactic Ascension</span></div>' : ''}</div>` : '';
    m.innerHTML = `<div class="panel cut" style="min-width:720px;max-width:900px"><h1 class="${win ? 'win' : 'lose'}">${win ? 'VICTORY' : 'DEFEAT'}</h1>${M ? `<div style="text-align:center;color:var(--acc);letter-spacing:3px">${M.chapter.toUpperCase()} · ${M.title.toUpperCase()}</div>` : ''}${storyHtml}
      <div style="text-align:center;color:var(--dim)">Game time ${fmtT(w.time)}${w.survival ? ` · Waves survived: ${win ? w.survival.total : Math.max(0, w.survival.wave - 1)}` : ''}</div>
      <table class="st"><tr><th>Player</th><th>Units</th><th>Kills</th><th>Losses</th><th>Minerals</th><th>Plasma</th><th>Exotic</th><th>Structures</th></tr>${rows}</table>
      <div class="row" style="justify-content:center">${nextMission ? '<button class="btn primary" data-a="next">Next Chapter ▸</button>' : ''}${M && !win ? '<button class="btn primary" data-a="retry">Retry Mission</button>' : ''}<button class="btn" data-a="watch">${win ? 'Continue' : 'Watch'}</button><button class="btn" data-a="menu">Main Menu</button></div></div>`;
    this.root.appendChild(m);
    m.querySelector('[data-a=menu]').onclick = () => g.app.toMenu();
    m.querySelector('[data-a=watch]').onclick = () => { m.remove(); this.endEl = null; if (!win) g.spectate(); };
    const nx = m.querySelector('[data-a=next]'); if (nx) nx.onclick = () => g.app.menu.briefing(g.cfg.campaign + 1);
    const rt = m.querySelector('[data-a=retry]'); if (rt) rt.onclick = () => g.app.startCampaign(g.cfg.campaign);
  }
  toggleHelp() {
    if (this.helpEl) { this.helpEl.remove(); this.helpEl = null; return; }
    const d = this.helpEl = h('div', 'panel help pe');
    d.innerHTML = `<h2 style="margin-top:0">Controls</h2><table>
      <tr><td><kbd>Left-drag</kbd></td><td>Box-select units. Click a unit to select it. <kbd>Shift</kbd> adds, <kbd>Ctrl</kbd>/double-click selects all of that type.</td></tr>
      <tr><td><kbd>Left-click</kbd> ground / enemy</td><td><b>Easy controls</b> (on by default, see Settings): with units selected, click the ground to move there, or click an enemy to attack it. <kbd>Esc</kbd> deselects.</td></tr>
      <tr><td><kbd>Right-click</kbd></td><td>Smart command: move, attack, gather, repair, set rally. <kbd>Shift</kbd> queues waypoints. <b>Right-drag</b> pans the camera.</td></tr>
      <tr><td><kbd>F</kbd> / ⌖ Follow</td><td>Camera follows the selected units. <kbd>Backspace</kbd> / ⌂ Base jumps home.</td></tr>
      <tr><td><kbd>A</kbd> <kbd>M</kbd> <kbd>P</kbd> <kbd>S</kbd> <kbd>H</kbd></td><td>Attack(-move), Move, Patrol, Stop, Hold position</td></tr>
      <tr><td>Command card</td><td>Every button shows its hotkey in the corner (B = build menu for workers).</td></tr>
      <tr><td><kbd>Ctrl</kbd>+<kbd>1-9</kbd></td><td>Assign control group; <kbd>1-9</kbd> recall (double-tap centers); <kbd>Shift</kbd>+<kbd>1-9</kbd> add</td></tr>
      <tr><td><kbd>Tab</kbd></td><td>Cycle active unit type in mixed selections</td></tr>
      <tr><td><kbd>F1</kbd> <kbd>F2</kbd> <kbd>F3</kbd></td><td>Idle worker · Select army · Tech tree</td></tr>
      <tr><td><kbd>Space</kbd> / <kbd>Backspace</kbd></td><td>Jump to last alert · Cycle bases</td></tr>
      <tr><td>Arrows / screen edge / right- or middle-drag</td><td>Scroll camera; the mouse wheel zooms toward the cursor</td></tr>
      <tr><td><kbd>+</kbd> <kbd>-</kbd></td><td>Game speed</td></tr>
      <tr><td><kbd>Esc</kbd> / <kbd>F10</kbd></td><td>Cancel / back / pause menu</td></tr></table>
      <h3>Tips</h3><p>Workers gather minerals automatically from the start. Build an extractor on a green plasma vent to harvest plasma; violet exotic crystals fuel elite units. Supply structures raise your army cap (max 200). Veyr structures need biomass; Astral structures need a Conduit power field. Synthara units self-repair and refund salvage; Ashen kills pay plunder; Verdant Grove Trees grow minerals and groves heal nearby units. The production panel (top-right) and the icons over your buildings show everything you are buying. Units gain veterancy ranks from kills (+10% damage and health per rank).</p>
      <button class="btn small" id="help-x">Close</button>`;
    this.root.appendChild(d);
    d.querySelector('#help-x').onclick = () => this.toggleHelp();
    d.addEventListener('mouseenter', () => this.overUI = true); d.addEventListener('mouseleave', () => this.overUI = false);
  }
  toggleTech() {
    if (this.techEl) { this.techEl.remove(); this.techEl = null; this.techOpen = false; this.overUI = false; return; }
    this.techEl = h('div', 'panel techtree pe'); this.techOpen = true;
    this.root.appendChild(this.techEl);
    this.techEl.addEventListener('mouseenter', () => this.overUI = true); this.techEl.addEventListener('mouseleave', () => this.overUI = false);
    this.renderTech();
  }
  renderTech() {
    const g = this.g, w = g.world, P = g.P, F = P.F, team = P.color.hex;
    const reqTxt = req => req && req.length ? 'Needs ' + req.map(r => F.buildings[r].name).join(', ') : 'Available';
    const bl = Object.values(F.buildings).filter(b => !b.internal).map(b => { const ok = w.meetsReq(g.pid, b.req), has = w.hasBuilding(g.pid, b.key); return `<div class="tt ${has ? 'done' : ok ? 'ok' : 'lock'}"><img src="${g.r.icon(b.id, team)}"><div><div class="ttn">${b.name}</div><div class="tts">${has ? 'Built' : reqTxt(b.req)}</div></div></div>`; }).join('');
    const ul = Object.values(F.units).filter(u => !u.internal).map(u => { const ok = w.meetsReq(g.pid, u.req); return `<div class="tt ${ok ? 'ok' : 'lock'}"><img src="${g.r.icon(u.id, team)}"><div><div class="ttn">${u.name}</div><div class="tts">${u.morphFrom ? 'Morphs from ' + F.units[u.morphFrom].name + ' · ' : ''}${ok ? 'Available' : reqTxt(u.req)}</div></div></div>`; }).join('');
    const up = Object.values(F.upgrades).map(u => { const lvl = P.upgrades[u.key] || 0; const ok = w.meetsReq(g.pid, u.req); return `<div class="tt ${lvl >= u.levels ? 'done' : ok ? 'ok' : 'lock'}" title="${u.desc}">${upgradeIcon(u.key).replace('<svg', '<svg width="38" height="38" style="flex:none"')}<div><div class="ttn">${u.name}</div><div class="tts">${P.researching[u.key] ? 'Researching…' : `Level ${lvl}/${u.levels}`} · ${F.buildings[u.at || Object.values(F.buildings).find(b => b.research?.includes(u.key))?.key]?.name || ''}</div></div></div>`; }).join('');
    const html = `<div class="row" style="justify-content:space-between"><h2 style="margin:0;letter-spacing:4px">${F.name} — Tech Tree</h2><button class="btn small" id="tt-x">Close (F3)</button></div>
      <h3 style="color:var(--acc)">Structures</h3><div class="tt-grid">${bl}</div><h3 style="color:var(--acc)">Units</h3><div class="tt-grid">${ul}</div><h3 style="color:var(--acc)">Research</h3><div class="tt-grid">${up}</div>`;
    if (this.techEl.dataset.h !== html) { this.techEl.dataset.h = html; this.techEl.innerHTML = html; this.techEl.querySelector('#tt-x').onclick = () => this.toggleTech(); }
  }
  buildSandbox() {
    const g = this.g, w = g.world;
    const d = h('div', 'panel sandbox pe');
    d.innerHTML = `<b style="color:var(--acc2)">SANDBOX</b><label style="display:block;margin-top:6px"><input type="checkbox" id="sb-inst"> Instant build &amp; train</label>
      <label style="display:block"><input type="checkbox" id="sb-fog" ${w.fogEnabled ? '' : 'checked'}> Reveal map</label>
      <button class="btn small" id="sb-res">+10000 resources</button><button class="btn small" id="sb-up">Max all upgrades</button>
      <div style="margin-top:6px">Spawn enemy unit at cursor:</div><select id="sb-unit" style="width:100%"></select><button class="btn small" id="sb-spawn">Spawn (K)</button>`;
    this.root.appendChild(d);
    const sel = d.querySelector('#sb-unit');
    const enemy = w.players.find(p => p.id !== g.pid);
    for (const p of w.players) for (const u of Object.values(p.F.units)) if (!u.internal) { const o = document.createElement('option'); o.value = p.id + '|' + u.key; o.textContent = `${p.id === g.pid ? 'Own' : 'Enemy'}: ${u.name}`; sel.appendChild(o); }
    d.querySelector('#sb-inst').onchange = e => { w.instantBuild = e.target.checked; };
    d.querySelector('#sb-fog').onchange = e => { w.fogEnabled = !e.target.checked; w.updateFog(true); g.r.updateFogTexture(true); };
    d.querySelector('#sb-res').onclick = () => { g.P.res.m += 10000; g.P.res.p += 10000; g.P.res.e += 5000; };
    d.querySelector('#sb-up').onclick = () => { for (const u of Object.values(g.P.F.upgrades)) g.P.upgrades[u.key] = u.levels; for (const e of w.ents) if (e.owner === g.pid && e.cat === 'unit') { e.maxSh = e.def.sh || 0; } this.message('All upgrades unlocked', 'good'); };
    const spawn = () => { const [pid, key] = sel.value.split('|'); const p = g.r.screenToGround(g.mouse.x, g.mouse.y); for (let i = 0; i < 1; i++) w.spawnUnit(+pid, key, p.x, p.z); };
    d.querySelector('#sb-spawn').onclick = () => { g.mouse.x = innerWidth / 2; g.mouse.y = innerHeight / 2; spawn(); };
    window.addEventListener('keydown', this._sbKey = e => { if (e.key === 'k' || e.key === 'K') { if (g.world === w) spawn(); } });
    d.addEventListener('mouseenter', () => this.overUI = true); d.addEventListener('mouseleave', () => this.overUI = false);
    void enemy;
  }
}
