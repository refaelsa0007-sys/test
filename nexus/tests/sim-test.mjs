// Headless simulation test: runs AI-vs-AI games and checks the game loop end-to-end.
import { World } from '../src/sim/world.js';

const args = process.argv.slice(2);
const minutes = Number(args[0] || 20);
const configs = args[1] ? [JSON.parse(args[1])] : [
  { map: 'rifts', players: [{ faction: 'dominion', ai: 'hard' }, { faction: 'veyr', ai: 'hard' }] },
  { map: 'rifts', players: [{ faction: 'astral', ai: 'hard' }, { faction: 'dominion', ai: 'normal' }] },
  { map: 'expanse', players: [{ faction: 'veyr', ai: 'hard' }, { faction: 'astral', ai: 'nightmare' }, { faction: 'dominion', ai: 'hard' }] },
];
let failed = false;
for (const cfg of configs) {
  const t0 = Date.now();
  const w = new World({ seed: 7, mode: 'skirmish', ...cfg });
  let maxUnits = 0, tickMs = 0, ticks = 0;
  const end = minutes * 60;
  let lastPrint = 0;
  while (w.time < end && !w.over) {
    const a = performance.now();
    w.tick();
    tickMs += performance.now() - a; ticks++;
    w.drainEvents();
    const units = w.ents.filter(e => e.cat === 'unit').length;
    maxUnits = Math.max(maxUnits, units);
    if (w.time - lastPrint >= 120) {
      lastPrint = w.time;
      const s = w.players.map(p => {
        const my = w.ents.filter(e => e.owner === p.id);
        const army = my.filter(e => e.cat === 'unit' && !e.def.worker).length;
        const wk = my.filter(e => e.def.worker).length;
        const b = my.filter(e => e.cat === 'building').length;
        return `${p.faction[0].toUpperCase()}:${p.alive ? '' : 'X'} sup ${Math.round(p.supply)}/${p.cap} wk ${wk} army ${army} bld ${b} m${Math.round(p.res.m)} p${Math.round(p.res.p)} e${Math.round(p.res.e)} up${Object.keys(p.upgrades).length} st:${w.ai[p.id]?.state}`;
      }).join(' | ');
      console.log(`[${(w.time / 60).toFixed(1)}m] ${s}`);
    }
  }
  const dt = (Date.now() - t0) / 1000;
  console.log(`== ${cfg.map} ${cfg.players.map(p => p.faction + '/' + p.ai).join(' vs ')}: ${w.over ? 'winner team ' + w.winner : 'no winner'} at ${(w.time / 60).toFixed(1)}m; maxUnits ${maxUnits}; avg tick ${(tickMs / ticks).toFixed(2)}ms; wall ${dt.toFixed(1)}s`);
  for (const p of w.players) console.log('   ', p.name, JSON.stringify(p.stats));
  if (w.time < 60) failed = true;
}
process.exit(failed ? 1 : 0);
