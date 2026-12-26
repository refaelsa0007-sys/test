// Front-end menus: main menu (over a live AI-vs-AI battle), game setup, campaign, load, settings, codex.
import { store } from '../storage.js';
import { FACTIONS, FACTION_IDS, PLAYER_COLORS } from '../data/index.js';
import { MAPS, GameMap } from '../sim/map.js';
import { MODES, CAMPAIGN } from '../sim/modes.js';
import { CHARACTERS, PROLOGUE } from '../data/story.js';
import { listSaves, loadGame, deleteSave } from '../save.js';

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const DIFFS = [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard'], ['nightmare', 'Nightmare']];
const mapThumbs = {};

export class Menu {
  constructor(app) { this.app = app; this.el = null; }
  get ui() { return document.getElementById('ui'); }
  clear() { if (this.el) { this.el.remove(); this.el = null; } }
  click() { this.app.audio.init(); this.app.audio.ui('click'); }
  wire(root) { root.querySelectorAll('button, .fac-card, .map-card').forEach(b => b.addEventListener('mouseenter', () => this.app.audio.ui('hover'))); }

  main() {
    this.clear();
    const el = this.el = h('div', 'menu-root');
    el.innerHTML = `<div class="menu-left">
      <div class="logo">NEXUS</div><div class="logo-sub">GALACTIC ASCENSION</div>
      <button class="btn primary" data-a="skirmish">Skirmish</button>
      <button class="btn" data-a="campaign">Campaign — The Nexus Awakens</button>
      <button class="btn" data-a="survival">Survival</button>
      <button class="btn" data-a="sandbox">Sandbox</button>
      <button class="btn" data-a="load">Load Game</button>
      <button class="btn" data-a="codex">Codex</button>
      <button class="btn" data-a="settings">Settings</button>
      <div class="menu-foot">Six peoples. One galaxy. One Nexus.<br>Dominion · Veyr · Astral · Synthara · Ashen · Verdant<br><span style="opacity:.6">Original real-time strategy · WebGL · procedural art &amp; audio</span></div></div>`;
    this.ui.appendChild(el); this.wire(el);
    el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
      this.click();
      const a = b.dataset.a;
      if (a === 'skirmish' || a === 'survival' || a === 'sandbox') this.setup(a);
      if (a === 'campaign') this.campaign();
      if (a === 'load') this.load();
      if (a === 'codex') this.codex('dominion');
      if (a === 'settings') { const p = this.settingsPanel(() => { p.remove(); }); this.el.appendChild(p); }
    });
  }

  screen(title, sub) {
    this.clear();
    const el = this.el = h('div', 'screen');
    const box = h('div', 'panel cut screen-box');
    box.innerHTML = `<h2>${title}</h2><div class="sub">${sub || ''}</div>`;
    el.appendChild(box); this.ui.appendChild(el);
    return box;
  }

  factionCards(sel, onPick, withRandom) {
    const wrap = h('div', 'fac-cards');
    for (const id of FACTION_IDS) {
      const F = FACTIONS[id];
      const c = h('div', `fac-card fac-${id}` + (sel === id ? ' sel' : ''));
      c.innerHTML = `<img src="${this.app.renderer.icon(F.id + '.' + F.hq, PLAYER_COLORS[{ dominion: 0, veyr: 4, astral: 1, synthara: 2, ashen: 3, verdant: 2 }[id] ?? 0].hex)}"><div class="fn" style="color:#${(F.color || 0xffffff).toString(16).padStart(6, '0')}">${F.name}</div><div class="ft">${F.tagline || ''}</div><div class="fm">✦ ${F.mechanic || ''}</div><div class="fd">${F.desc}</div>
        <div class="fs"><b>Strengths:</b> ${[].concat(F.strengths || []).join(', ')}<br><i>Weaknesses:</i> ${[].concat(F.weaknesses || []).join(', ')}</div>`;
      c.onclick = () => { this.click(); wrap.querySelectorAll('.fac-card').forEach(x => x.classList.remove('sel')); c.classList.add('sel'); onPick(id); };
      wrap.appendChild(c);
    }
    void withRandom;
    return wrap;
  }
  mapThumb(id) {
    if (mapThumbs[id]) return mapThumbs[id];
    const m = new GameMap(id), S = m.w;
    const c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), img = x.createImageData(S, S);
    for (let i = 0; i < S * S; i++) {
      const lvl = m.level[i]; let r = 44, g = 54, b = 50;
      if (m.mountain[i] || !m.walk[i]) { r = 30; g = 28; b = 32; } else if (lvl === 2) { r = 110; g = 104; b = 90; } else if (lvl === 1) { r = 74; g = 80; b = 70; }
      if (m.biome[i] === 1) g += 16; if (m.biome[i] === 3) b += 30;
      img.data.set([r, g, b, 255], i * 4);
    }
    x.putImageData(img, 0, 0);
    x.fillStyle = '#6cc8ff'; for (const r of m.resources) x.fillRect(r.x - 1, r.z - 1, 2, 2);
    x.fillStyle = '#ffd34a'; for (const s of m.starts) { x.beginPath(); x.arc(s.x, s.z, S / 30, 0, 7); x.fill(); }
    return (mapThumbs[id] = c.toDataURL());
  }

  setup(mode) {
    const box = this.screen(MODES[mode].name, MODES[mode].desc);
    const st = this.setupState = this.setupState || { faction: 'dominion', color: 0, map: 'rifts', opponents: [{ faction: 'veyr', ai: 'normal', team: 1 }], fog: true, waves: 15, diff: 'normal' };
    if (mode === 'survival') st.map = 'crucible';
    else if (st.map === 'crucible') st.map = 'rifts';
    box.appendChild(h('h3', '', 'Choose your faction'));
    box.appendChild(this.factionCards(st.faction, f => st.faction = f));
    const colRow = h('div', 'row'); colRow.style.marginTop = '10px';
    colRow.innerHTML = 'Color: ' + PLAYER_COLORS.map((c, i) => `<span data-c="${i}" title="${c.name}" style="display:inline-block;width:22px;height:22px;background:${c.css};cursor:pointer;border:2px solid ${st.color === i ? '#fff' : '#000'}"></span>`).join('');
    colRow.querySelectorAll('[data-c]').forEach(s => s.onclick = () => { st.color = +s.dataset.c; colRow.querySelectorAll('[data-c]').forEach(x => x.style.borderColor = +x.dataset.c === st.color ? '#fff' : '#000'); });
    box.appendChild(colRow);
    if (mode !== 'survival') {
      box.appendChild(h('h3', '', 'Battlefield'));
      const maps = h('div', 'maps');
      for (const id of ['rifts', 'expanse']) {
        const M = MAPS[id];
        const c = h('div', 'map-card' + (st.map === id ? ' sel' : ''));
        c.innerHTML = `<img src="${this.mapThumb(id)}" style="width:96px;height:96px;border:1px solid #000"><div><div class="mn">${M.name}</div><div class="md">${M.players} players · ${M.size}×${M.size}<br>${M.desc}</div></div>`;
        c.onclick = () => { this.click(); st.map = id; maps.querySelectorAll('.map-card').forEach(x => x.classList.remove('sel')); c.classList.add('sel'); renderOpp(); };
        maps.appendChild(c);
      }
      box.appendChild(maps);
    }
    const oppBox = h('div');
    box.appendChild(oppBox);
    const renderOpp = () => {
      oppBox.innerHTML = '';
      if (mode === 'survival') {
        oppBox.innerHTML = `<h3>Survival settings</h3><div class="row">Waves: <select id="s-waves">${[8, 12, 15, 20].map(n => `<option ${st.waves === n ? 'selected' : ''}>${n}</option>`).join('')}</select>
          Attacker: <select id="s-horde"><option value="">Random</option>${FACTION_IDS.map(f => `<option value="${f}">${FACTIONS[f].name}</option>`).join('')}</select></div>`;
        oppBox.querySelector('#s-waves').onchange = e => st.waves = +e.target.value;
        oppBox.querySelector('#s-horde').onchange = e => st.horde = e.target.value || undefined;
        return;
      }
      const maxOpp = MAPS[st.map].players - 1;
      st.opponents = st.opponents.slice(0, maxOpp);
      if (mode === 'sandbox') st.opponents = st.opponents.slice(0, 1);
      oppBox.appendChild(h('h3', '', mode === 'sandbox' ? 'Sandbox opponent (passive)' : 'Opponents'));
      st.opponents.forEach((o, i) => {
        const r = h('div', 'opp');
        r.innerHTML = `<span class="sw" style="background:${PLAYER_COLORS[(st.color + i + 1) % 5].css}"></span>
          <select data-k="faction">${FACTION_IDS.map(f => `<option value="${f}" ${o.faction === f ? 'selected' : ''}>${FACTIONS[f].name}</option>`).join('')}</select>
          ${mode === 'sandbox' ? '' : `<select data-k="ai">${DIFFS.map(([k, n]) => `<option value="${k}" ${o.ai === k ? 'selected' : ''}>${n} AI</option>`).join('')}</select>
          Team <select data-k="team">${[0, 1, 2, 3].map(t => `<option value="${t}" ${o.team === t ? 'selected' : ''}>${t === 0 ? '0 (ally)' : t}</option>`).join('')}</select>`}
          ${i > 0 ? '<button class="btn small" data-rm>Remove</button>' : ''}`;
        r.querySelectorAll('select').forEach(s => s.onchange = () => { o[s.dataset.k] = s.dataset.k === 'team' ? +s.value : s.value; });
        const rm = r.querySelector('[data-rm]'); if (rm) rm.onclick = () => { st.opponents.splice(i, 1); renderOpp(); };
        oppBox.appendChild(r);
      });
      if (st.opponents.length < maxOpp && mode !== 'sandbox') { const add = h('button', 'btn small', '+ Add AI opponent'); add.onclick = () => { st.opponents.push({ faction: FACTION_IDS[(st.opponents.length * 2 + 1) % FACTION_IDS.length], ai: 'normal', team: st.opponents.length + 1 }); renderOpp(); }; oppBox.appendChild(add); }
      const fogRow = h('div', 'row'); fogRow.style.marginTop = '10px';
      fogRow.innerHTML = `<label><input type="checkbox" ${st.fog ? 'checked' : ''}> Fog of war</label><span style="color:var(--dim);font-size:12px">You are on team 0. Opponents on the same team are allied with each other.</span>`;
      fogRow.querySelector('input').onchange = e => st.fog = e.target.checked;
      oppBox.appendChild(fogRow);
    };
    renderOpp();
    const f = h('div', 'footer-btns');
    f.innerHTML = '<button class="btn" data-a="back">Back</button><button class="btn primary" data-a="go">Launch</button>';
    box.appendChild(f); this.wire(box);
    f.querySelector('[data-a=back]').onclick = () => { this.click(); this.main(); };
    f.querySelector('[data-a=go]').onclick = () => {
      this.click();
      const cfg = { mode, faction: st.faction, color: st.color, map: st.map, fog: st.fog };
      if (mode === 'survival') { cfg.opponents = []; cfg.waves = st.waves; cfg.hordeFaction = st.horde; cfg.objective = `Survive ${st.waves} assault waves.`; }
      else if (mode === 'sandbox') cfg.opponents = [{ faction: st.opponents[0]?.faction || 'veyr', ai: 'easy', team: 1, passive: true }];
      else cfg.opponents = st.opponents.map(o => ({ ...o }));
      this.app.startGame(cfg);
    };
  }

  campaign() {
    const box = this.screen('Campaign — The Nexus Awakens', 'Eight chapters. Six peoples. One ancient machine beneath the rifts of Kharos.');
    const prog = Number(store.get('nexus_campaign') || 0);
    const pro = h('div', 'prologue');
    pro.innerHTML = `<div class="pt">PROLOGUE</div>${PROLOGUE.map(p => `<p>${p}</p>`).join('')}`;
    box.appendChild(pro);
    CAMPAIGN.forEach((c, i) => {
      const locked = i > prog;
      const F = FACTIONS[c.faction];
      const lead = CHARACTERS[c.briefing[0].who];
      const d = h('div', 'mission' + (locked ? ' locked' : ''));
      d.innerHTML = `<img src="${this.app.renderer.icon(lead.portrait, 0x2f8fff)}" style="width:84px;height:84px"><div style="flex:1"><div class="mch">${c.chapter} · <span style="color:#${F.color.toString(16).padStart(6, '0')}">${F.name}</span></div><div class="mt">${c.title} ${i < prog ? '<span style="color:var(--good);font-size:13px">✔ Completed</span>' : ''}</div>
        <div class="mb">${locked ? '<i>Complete the previous chapter to unlock.</i>' : c.briefing[0].text}</div><div class="mo">Objective: ${c.objective} · Map: ${MAPS[c.map].name}</div></div>
        <div><button class="btn primary" ${locked ? 'disabled' : ''}>${locked ? 'Locked' : 'Briefing ▸'}</button></div>`;
      d.querySelector('button').onclick = () => { if (!locked) { this.click(); this.briefing(i); } };
      box.appendChild(d);
    });
    const f = h('div', 'footer-btns'); f.innerHTML = '<button class="btn">Back</button><button class="btn small" title="Unlock all missions">Unlock all</button>';
    f.children[0].onclick = () => { this.click(); this.main(); };
    f.children[1].onclick = () => { store.set('nexus_campaign', String(CAMPAIGN.length)); this.campaign(); };
    box.appendChild(f); this.wire(box);
  }

  // Mission briefing: the story dialogue for a chapter, revealed line by line.
  briefing(i) {
    const c = CAMPAIGN[i], F = FACTIONS[c.faction];
    if (this.app.game.running) this.app.toMenu();
    const box = this.screen(`${c.chapter}: ${c.title}`, `${F.name} · ${MAPS[c.map].name}`);
    box.classList.add('briefing');
    const lines = h('div', 'brief-lines');
    box.appendChild(lines);
    const obj = h('div', 'brief-obj', `<b>OBJECTIVE</b> ${c.objective}`);
    box.appendChild(obj);
    let n = 0;
    const next = () => {
      if (n >= c.briefing.length) return;
      const l = c.briefing[n++], C = CHARACTERS[l.who];
      const d = h('div', 'bl');
      d.innerHTML = `<img src="${this.app.renderer.icon(C.portrait, C.faction === c.faction ? 0x2f8fff : 0xff3b30)}"><div><div class="bn" style="color:${C.color}">${C.name}</div><div class="bt">${C.title}</div><p>${l.text}</p></div>`;
      lines.appendChild(d); this.app.audio.ui('ready');
      requestAnimationFrame(() => d.classList.add('in'));
      if (n < c.briefing.length) this.briefT = setTimeout(next, 900 + l.text.length * 22);
    };
    next();
    const f = h('div', 'footer-btns');
    f.innerHTML = '<button class="btn" data-a="back">Back</button><button class="btn" data-a="all">Show all</button><button class="btn primary" data-a="go">Begin Mission ▸</button>';
    f.querySelector('[data-a=back]').onclick = () => { clearTimeout(this.briefT); this.click(); this.campaign(); };
    f.querySelector('[data-a=all]').onclick = () => { clearTimeout(this.briefT); while (n < c.briefing.length) { next(); clearTimeout(this.briefT); } };
    f.querySelector('[data-a=go]').onclick = () => { clearTimeout(this.briefT); this.click(); this.app.startCampaign(i); };
    box.appendChild(f); this.wire(box);
  }

  load() {
    const box = this.screen('Load Game', 'Saved games are stored in this browser.');
    const saves = listSaves();
    if (!saves.length) box.appendChild(h('div', '', '<p style="color:var(--dim)">No saved games yet. Use the in-game menu (F10) to save.</p>'));
    for (const s of saves) {
      const d = h('div', 'opp');
      d.innerHTML = `<div style="flex:1"><b>${s.name}</b><br><span style="color:var(--dim);font-size:12px">${s.desc || ''} · ${(s.size / 1024).toFixed(0)} KB</span></div><button class="btn small" data-a="l">Load</button><button class="btn small" data-a="d">Delete</button>`;
      d.querySelector('[data-a=l]').onclick = () => { this.click(); const r = loadGame(s.name); if (r) this.app.resumeGame(r); };
      d.querySelector('[data-a=d]').onclick = () => { this.click(); deleteSave(s.name); this.load(); };
      box.appendChild(d);
    }
    const f = h('div', 'footer-btns'); f.innerHTML = '<button class="btn">Back</button>'; f.firstChild.onclick = () => { this.click(); this.main(); };
    box.appendChild(f); this.wire(box);
  }

  codex(fid) {
    const F = FACTIONS[fid];
    const box = this.screen('Codex', 'Units, structures and research of every faction.');
    const tabs = h('div', 'tabs');
    for (const id of FACTION_IDS) { const b = h('button', 'btn small' + (id === fid ? ' primary' : ''), FACTIONS[id].name); b.onclick = () => { this.click(); this.codex(id); }; tabs.appendChild(b); }
    box.appendChild(tabs);
    box.appendChild(h('div', '', `<p style="color:#b8c8da;line-height:1.5">${F.desc}<br><b style="color:var(--good)">Strengths:</b> ${[].concat(F.strengths).join(', ')}<br><b style="color:#ff9a8a">Weaknesses:</b> ${[].concat(F.weaknesses).join(', ')}</p>`));
    const team = 0x2f8fff, r = this.app.renderer;
    const cost = c => [c.m && c.m + ' min', c.p && c.p + ' pla', c.e && c.e + ' exo'].filter(Boolean).join(' / ');
    box.appendChild(h('h3', '', 'Units'));
    const ug = h('div', 'codex-units');
    for (const u of Object.values(F.units)) if (!u.internal) ug.appendChild(h('div', 'cx', `<img src="${r.icon(u.id, team)}"><div><div class="cn">${u.name}</div><div class="cr">${u.role} · ${cost(u.cost)} · ${u.supply} supply</div><div class="cd">${u.desc}</div><div class="cd">HP ${u.hp}${u.sh ? ' + ' + u.sh + ' shields' : ''} · Armor ${u.armor} · ${u.air ? 'Air' : 'Ground'}${u.weapons.length ? ' · ' + u.weapons.map(w => `${w.n}: ${w.d}${w.multi ? '×' + w.multi : ''} dmg, range ${w.rng}`).join('; ') : ''}</div></div>`));
    box.appendChild(ug);
    box.appendChild(h('h3', '', 'Structures'));
    const bg = h('div', 'codex-units');
    for (const b of Object.values(F.buildings)) if (!b.internal) bg.appendChild(h('div', 'cx', `<img src="${r.icon(b.id, team)}"><div><div class="cn">${b.name}</div><div class="cr">${cost(b.cost)}${b.req?.length ? ' · needs ' + b.req.map(k => F.buildings[k].name).join(', ') : ''}</div><div class="cd">${b.desc}</div></div>`));
    box.appendChild(bg);
    box.appendChild(h('h3', '', 'Research'));
    const rg = h('div', 'codex-units');
    for (const u of Object.values(F.upgrades)) rg.appendChild(h('div', 'cx', `<div><div class="cn">${u.name}${u.levels > 1 ? ` (${u.levels} levels)` : ''}</div><div class="cr">${cost(u.cost)}</div><div class="cd">${u.desc}</div></div>`));
    box.appendChild(rg);
    const f = h('div', 'footer-btns'); f.innerHTML = '<button class="btn">Back</button>'; f.firstChild.onclick = () => { this.click(); this.main(); };
    box.appendChild(f);
  }

  settingsPanel(onClose) {
    const s = this.app.settings;
    const m = h('div', 'modal');
    m.innerHTML = `<div class="panel cut" style="min-width:560px"><h2>SETTINGS</h2><div class="settings-grid">
      <span>Master volume</span><input type="range" min="0" max="1" step="0.05" data-k="master"><span data-v="master"></span>
      <span>Music volume</span><input type="range" min="0" max="1" step="0.05" data-k="music"><span data-v="music"></span>
      <span>Effects volume</span><input type="range" min="0" max="1" step="0.05" data-k="sfx"><span data-v="sfx"></span>
      <span>Scroll speed</span><input type="range" min="0.4" max="2.5" step="0.1" data-k="scroll"><span data-v="scroll"></span>
      <span>Graphics quality</span><select data-k="quality"><option value="low">Low (no bloom/shadows)</option><option value="medium">Medium</option><option value="high">High</option></select><span></span>
      <span>Health bars</span><select data-k="bars"><option value="selected">Selected only</option><option value="damaged">Damaged units</option><option value="all">Always</option></select><span></span>
      <span>Edge scrolling</span><input type="checkbox" data-k="edge"><span></span>
      <span>Easy controls</span><input type="checkbox" data-k="easy"><span style="font-size:12px;color:var(--dim)">Left-click ground to move, click enemies to attack</span>
      </div><div class="footer-btns"><span></span><button class="btn primary" data-a="close">Done</button></div></div>`;
    const upd = () => m.querySelectorAll('[data-v]').forEach(v => v.textContent = Math.round(s[v.dataset.v] * 100) + '%');
    m.querySelectorAll('[data-k]').forEach(inp => {
      const k = inp.dataset.k;
      if (inp.type === 'checkbox') inp.checked = !!s[k]; else inp.value = s[k];
      inp.oninput = inp.onchange = () => { s[k] = inp.type === 'checkbox' ? inp.checked : inp.type === 'range' ? +inp.value : inp.value; upd(); this.app.saveSettings(); };
    });
    upd();
    m.querySelector('[data-a=close]').onclick = () => { this.click(); onClose(); };
    return m;
  }
}
