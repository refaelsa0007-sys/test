// Vector command / ability / upgrade icons (inline SVG), plus resource glyphs.
const wrap = (body, c1 = '#5fd0ff', c2 = '#0a1a2c') => `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="g" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="${c2}" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient><filter id="f"><feGaussianBlur stdDeviation="1.2"/></filter></defs><rect width="64" height="64" fill="url(#g)"/><g fill="none" stroke="${c1}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><g filter="url(#f)" opacity=".7">${body}</g>${body}</g></svg>`;

const P = {
  move: '<path d="M14 50 L46 18"/><path d="M28 16 H48 V36"/>',
  stop: '<rect x="18" y="18" width="28" height="28" rx="3"/>',
  hold: '<path d="M32 10 L50 17 V32 C50 44 41 51 32 55 C23 51 14 44 14 32 V17 Z"/>',
  attack: '<circle cx="32" cy="32" r="16"/><path d="M32 8 V22 M32 42 V56 M8 32 H22 M42 32 H56"/>',
  patrol: '<path d="M16 26 A16 16 0 0 1 46 22"/><path d="M40 14 L47 22 L38 26"/><path d="M48 38 A16 16 0 0 1 18 42"/><path d="M24 50 L17 42 L26 38"/>',
  gather: '<path d="M18 46 L40 24"/><path d="M34 14 L50 30 L44 34 L30 20 Z"/><path d="M14 50 l6 -2 -4 -4 z"/>',
  ret: '<path d="M44 20 H22 V44"/><path d="M14 36 L22 46 L30 36"/>',
  build: '<path d="M12 50 H52"/><rect x="18" y="30" width="28" height="20"/><path d="M14 30 L32 14 L50 30"/>',
  build2: '<path d="M10 52 H54"/><rect x="14" y="30" width="16" height="22"/><rect x="34" y="18" width="16" height="34"/><path d="M38 26 h8 M38 34 h8 M18 38 h8"/>',
  repair: '<path d="M44 12 a10 10 0 0 0 -12 14 L14 44 a4 4 0 0 0 6 6 L38 32 a10 10 0 0 0 14 -12 l-6 6 -6 -2 -2 -6 z"/>',
  rally: '<path d="M20 54 V10"/><path d="M20 12 H46 L40 20 L46 28 H20"/>',
  cancel: '<path d="M18 18 L46 46 M46 18 L18 46"/>',
  back: '<path d="M40 14 L22 32 L40 50"/>',
  stim: '<path d="M22 42 L42 22"/><rect x="26" y="14" width="10" height="30" transform="rotate(45 32 32)"/><path d="M44 12 l8 8 M14 44 l-4 4"/>',
  heal: '<path d="M26 12 H38 V26 H52 V38 H38 V52 H26 V38 H12 V26 H26 Z"/>',
  cloak: '<path d="M8 32 C18 18 46 18 56 32 C46 46 18 46 8 32 Z" stroke-dasharray="5 4"/><circle cx="32" cy="32" r="7" stroke-dasharray="3 3"/>',
  nuke: '<circle cx="32" cy="32" r="5"/><path d="M32 24 L26 12 A22 22 0 0 1 38 12 Z M39 36 L52 38 A22 22 0 0 1 46 50 Z M25 36 L18 50 A22 22 0 0 1 12 38 Z"/>',
  siege: '<path d="M10 44 H54"/><path d="M14 44 L22 30 H42 L50 44"/><path d="M32 30 L50 12"/><path d="M18 52 L14 44 M46 52 L50 44"/>',
  transform: '<path d="M14 24 L32 14 L50 24"/><path d="M14 40 L32 50 L50 40"/><path d="M46 30 l4 -6 4 6 M10 34 l4 6 4 -6"/>',
  sunfire: '<circle cx="32" cy="32" r="9"/><path d="M32 6 V16 M32 48 V58 M6 32 H16 M48 32 H58 M14 14 l7 7 M43 43 l7 7 M50 14 l-7 7 M21 43 l-7 7"/>',
  scan: '<circle cx="32" cy="32" r="22"/><circle cx="32" cy="32" r="12"/><path d="M32 32 L48 16"/>',
  burrow: '<path d="M8 40 H56"/><path d="M20 40 C20 28 44 28 44 40"/><path d="M32 46 V56 M26 50 l6 6 6 -6"/>',
  morph: '<ellipse cx="32" cy="36" rx="14" ry="18"/><path d="M26 22 C30 30 34 30 38 22 M24 40 h16"/>',
  transfuse: '<path d="M32 10 C20 28 18 34 18 40 a14 14 0 0 0 28 0 C46 34 44 28 32 10 Z"/><path d="M26 40 h12 M32 34 v12"/>',
  creep: '<circle cx="32" cy="32" r="6"/><path d="M32 26 C30 18 22 14 14 14 M38 32 C46 30 50 22 50 14 M32 38 C34 46 42 50 50 50 M26 32 C18 34 14 42 14 50"/>',
  fungal: '<path d="M14 34 C14 18 50 18 50 34 Z"/><path d="M28 34 V52 H36 V34"/><circle cx="24" cy="26" r="2"/><circle cx="38" cy="24" r="2"/>',
  blink: '<path d="M10 40 l10 -10 M14 46 l10 -10" stroke-dasharray="3 4"/><path d="M30 34 L44 20 M36 18 H46 V28"/><circle cx="48" cy="16" r="4"/>',
  guardian: '<path d="M8 44 A24 24 0 0 1 56 44"/><path d="M16 44 A16 16 0 0 1 48 44"/><path d="M8 50 H56"/>',
  barrier: '<path d="M12 52 V22 M24 52 V14 M40 52 V14 M52 52 V22"/><path d="M12 22 L24 14 L40 14 L52 22"/>',
  tempest: '<path d="M36 8 L22 32 H34 L26 56 L46 26 H34 L42 8 Z"/>',
  merge: '<circle cx="24" cy="32" r="12"/><circle cx="40" cy="32" r="12"/>',
  chrono: '<circle cx="32" cy="34" r="20"/><path d="M32 34 V20 M32 34 L42 40 M26 8 H38"/>',
  overcharge: '<path d="M16 46 L48 18"/><path d="M42 14 l8 2 -2 8 M20 50 l-8 -2 2 -8"/><circle cx="32" cy="32" r="5"/>',
  alignment: '<path d="M32 8 L32 56 M18 22 L46 22 M22 38 L42 38"/><circle cx="32" cy="22" r="4"/>',
  recall: '<circle cx="32" cy="32" r="20" stroke-dasharray="4 4"/><path d="M32 18 V46 M22 36 L32 46 L42 36"/>',
  timewarp: '<path d="M18 10 H46 L32 32 L46 54 H18 L32 32 Z"/>',
  dash: '<path d="M10 24 H30 M14 32 H38 M10 40 H30"/><path d="M38 20 L52 32 L38 44"/>',
  weapons: '<path d="M14 50 L44 20"/><path d="M38 14 L50 14 L50 26"/><path d="M20 36 l8 8 M14 50 l-4 4"/>',
  armor: '<path d="M32 10 L50 17 V32 C50 44 41 51 32 55 C23 51 14 44 14 32 V17 Z"/><path d="M32 18 V46 M22 28 H42"/>',
  shields: '<circle cx="32" cy="32" r="20"/><circle cx="32" cy="32" r="12" stroke-dasharray="4 3"/>',
  speed: '<path d="M14 46 A20 20 0 1 1 50 46"/><path d="M32 40 L44 24"/>',
  range: '<circle cx="20" cy="44" r="5"/><path d="M24 40 L50 14"/><path d="M50 14 l-10 2 M50 14 l-2 10"/><path d="M12 22 A30 30 0 0 1 42 52" stroke-dasharray="3 4"/>',
  generic: '<path d="M32 10 L54 32 L32 54 L10 32 Z"/><circle cx="32" cy="32" r="7"/>',
  egg: '<ellipse cx="32" cy="34" rx="14" ry="19"/><path d="M24 28 C28 34 36 34 40 28"/>',
  nukearm: '<path d="M26 54 V30 L32 12 L38 30 V54 Z"/><path d="M26 44 L18 52 M38 44 L46 52"/>',
};
const COL = { attack: '#ff7a5a', stop: '#ff8a7a', cancel: '#ff6a5a', nuke: '#ff5a4a', nukearm: '#ffcf4a', heal: '#6aff8a', transfuse: '#a6ff5a', creep: '#b6ff5a', fungal: '#a6ff5a', morph: '#a6ff5a', burrow: '#d2c090', egg: '#a6ff5a', weapons: '#ffbf66', armor: '#9fd0ff', tempest: '#c890ff', merge: '#c890ff', timewarp: '#c890ff', sunfire: '#ffcf4a', stim: '#ff6a6a', gather: '#ffd060', ret: '#ffd060', build: '#ffd060', build2: '#ffd060', repair: '#ffd060' };
const cache = {};
export function icon(name) {
  const k = P[name] ? name : 'generic';
  if (!cache[k]) cache[k] = wrap(P[k], COL[k] || '#5fd0ff');
  return cache[k];
}
export function upgradeIcon(key) {
  if (/weapons|attacks|melee|missile/.test(key)) return icon('weapons');
  if (/armor|carapace|plating|chitin/.test(key)) return icon('armor');
  if (/shield/.test(key)) return icon('shields');
  if (/speed|metabolic|servo|adrenal|igniter|dash|grav|warp/.test(key)) return /warp/.test(key) ? icon('blink') : icon('speed');
  if (/hisec|groove|range|lance/.test(key)) return icon('range');
  if (/stim/.test(key)) return icon('stim'); if (/cloak/.test(key)) return icon('cloak'); if (/burrow/.test(key)) return icon('burrow'); if (/blink/.test(key)) return icon('blink');
  if (/sunfire/.test(key)) return icon('sunfire'); if (/siege/.test(key)) return icon('siege'); if (/tempest|storm/.test(key)) return icon('tempest');
  return icon('generic');
}
export const RES_ICON = {
  m: '<svg class="ic" viewBox="0 0 16 16"><path d="M8 1 L14 6 L11 15 H5 L2 6 Z" fill="#3fa9ff" stroke="#bfe6ff" stroke-width="1"/></svg>',
  p: '<svg class="ic" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="#3ddc6a" stroke="#c0ffd0" stroke-width="1"/><circle cx="6" cy="6" r="2" fill="#d0ffe0"/></svg>',
  e: '<svg class="ic" viewBox="0 0 16 16"><path d="M8 1 L10 6 L15 8 L10 10 L8 15 L6 10 L1 8 L6 6 Z" fill="#c067ff" stroke="#f0d0ff" stroke-width="1"/></svg>',
  s: '<svg class="ic" viewBox="0 0 16 16"><path d="M3 14 V6 L8 2 L13 6 V14 Z" fill="none" stroke="#ffd060" stroke-width="1.6"/><path d="M6 14 V9 H10 V14" stroke="#ffd060" stroke-width="1.4" fill="none"/></svg>',
};
