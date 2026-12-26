// THE VERDANT GROVE — a sentient world-forest that seeded itself between the stars.
// Mechanics: Living Grove (finished structures heal nearby friendly units); Photosynthesis
// (every Grove Tree grows minerals on its own, no workers needed); Sprites merge into the
// structures they grow (consumed on build); Elder Treants take root to become artillery.

export default {
  id: 'verdant',
  name: 'The Verdant Grove',
  short: 'Verdant',
  tagline: 'The forest remembers. The forest returns.',
  desc: 'An ancient world-forest that drifted between stars as seed and spore. It wakes when the Nexus stirs, and it does not forgive those who burn its children.',
  strengths: ['Structures heal nearby units', 'Grove Trees generate minerals', 'Durable, regenerating army'],
  weaknesses: ['Slow army', 'Sprites are consumed when building', 'Expensive air'],
  build: 'consume',
  hq: 'heart_tree', worker: 'sprite', supply: 'grove_tree', extractor: 'sap_well',
  startUnits: { sprite: 6 },
  grove: { r: 7, heal: 2.5 },
  income: { key: 'grove_tree', m: 0.35 },
  bio: true,
  fxKind: 'bio', color: 0x7dff6a,
  mechanic: 'Living Grove & Photosynthesis',

  units: {
    sprite: {
      name: 'Sprite', role: 'Worker', desc: 'Glowing forest spirit. Gathers resources and merges into new structures.',
      cost: { m: 50 }, supply: 1, time: 12, hp: 40, armor: 0, speed: 3.6, r: 0.4, attrs: ['light', 'bio'], sight: 8,
      weapons: [{ n: 'Thorn Prick', d: 5, rng: 0.2, cd: 1.5, tg: 'g', fx: 'melee' }], worker: true, at: 'heart_tree', hk: 'S', anim: 'hover', hoverH: 0.5,
    },
    thornling: {
      name: 'Thornling', role: 'Melee swarm', desc: 'Bramble beast that rushes in packs.',
      cost: { m: 50 }, supply: 1, time: 14, hp: 60, armor: 0, speed: 3.6, r: 0.42, attrs: ['light', 'bio'], sight: 8,
      weapons: [{ n: 'Bramble Claws', d: 6, rng: 0.1, cd: 0.7, tg: 'g', fx: 'melee' }], at: 'bramble_den', hk: 'T', anim: 'beast',
      upg: { w: 'vg_thorns', a: 'vg_bark' },
    },
    briar: {
      name: 'Briar Archer', role: 'Ranged infantry', desc: 'Living archer of woven vines. Hits ground and air.',
      cost: { m: 75 }, supply: 1, time: 18, hp: 60, armor: 0, speed: 3.0, r: 0.42, attrs: ['light', 'bio'], sight: 10,
      weapons: [{ n: 'Thorn Bow', d: 8, rng: 6, cd: 0.9, tg: 'ga', fx: 'spine' }], at: 'bramble_den', hk: 'A', anim: 'infantry',
      upg: { w: 'vg_thorns', a: 'vg_bark' },
    },
    dryad: {
      name: 'Dryad', role: 'Healer', desc: 'Grove spirit that heals living allies and casts Lifebloom.',
      cost: { m: 75, p: 75 }, supply: 2, time: 24, hp: 80, armor: 0, energy: 200, speed: 3.2, r: 0.45, attrs: ['light', 'bio'], sight: 10,
      weapons: [], abil: ['heal', 'vg_bloom'], healer: { rate: 12, range: 4.5, cost: 1 / 4 }, at: 'bramble_den', req: ['elder_circle'], hk: 'D', anim: 'hover',
      upg: { a: 'vg_bark' },
    },
    stag: {
      name: 'Antler Warden', role: 'Charger', desc: 'Swift armoured stag that gores armoured targets.',
      cost: { m: 125, p: 50 }, supply: 2, time: 24, hp: 160, armor: 1, speed: 4.4, r: 0.65, attrs: ['armored', 'bio'], sight: 9,
      weapons: [{ n: 'Gore', d: 14, b: { armored: 6 }, rng: 0.3, cd: 1.1, tg: 'g', fx: 'melee' }], at: 'bramble_den', req: ['elder_circle'], hk: 'W', anim: 'beast',
      upg: { w: 'vg_thorns', a: 'vg_bark' },
    },
    thornback: {
      name: 'Thornback', role: 'Heavy beast', desc: 'Armoured tortoise-beast firing volleys of quills.',
      cost: { m: 150, p: 75 }, supply: 3, time: 30, hp: 300, armor: 2, speed: 2.8, r: 0.9, attrs: ['armored', 'bio'], sight: 9,
      weapons: [{ n: 'Quill Volley', d: 10, b: { light: 6 }, rng: 5, cd: 1.1, tg: 'ga', fx: 'spine', splash: 0.8 }], at: 'root_cavern', hk: 'B', anim: 'beast',
      upg: { w: 'vg_thorns', a: 'vg_bark' },
    },
    treant: {
      name: 'Elder Treant', role: 'Siege', desc: 'Walking ancient tree. Takes root to hurl seed-bombs across the battlefield.',
      cost: { m: 175, p: 125 }, supply: 4, time: 36, hp: 280, armor: 1, speed: 2.4, r: 1.0, attrs: ['armored', 'bio'], sight: 11,
      weapons: [{ n: 'Crushing Limbs', d: 20, b: { structure: 15 }, rng: 1.0, cd: 1.6, tg: 'g', fx: 'melee' }], abil: ['vg_root'], at: 'root_cavern', hk: 'T', anim: 'walker',
      modes: { rooted: { speed: 0, weapons: [{ n: 'Seed Barrage', d: 36, b: { armored: 15, structure: 20 }, rng: 12, min: 2, cd: 2.4, tg: 'g', fx: 'artillery', splash: 1.4, ff: true }] } },
      upg: { w: 'vg_thorns', a: 'vg_bark' },
    },
    mycelid: {
      name: 'Mycelid', role: 'Spore caster', desc: 'Fungal mind that detects hidden foes and roots enemies with Entangle.',
      cost: { m: 75, p: 125 }, supply: 2, time: 30, hp: 100, armor: 0, energy: 200, speed: 3.0, r: 0.55, attrs: ['light', 'bio', 'psionic'], sight: 10,
      weapons: [{ n: 'Spore Spit', d: 8, rng: 6, cd: 1.3, tg: 'g', fx: 'acid' }], abil: ['vg_entangle'], detector: 9, at: 'root_cavern', req: ['moonwell'], hk: 'M', anim: 'floater',
      upg: { w: 'vg_thorns', a: 'vg_bark' },
    },
    lumen_moth: {
      name: 'Lumen Moth', role: 'Light flyer', desc: 'Glowing moth that fires darts of light at air and ground.',
      cost: { m: 100, p: 50 }, supply: 2, time: 24, hp: 100, armor: 0, speed: 4.5, r: 0.6, air: true, attrs: ['light', 'bio'], sight: 10,
      weapons: [{ n: 'Lumen Darts', d: 7, rng: 5, cd: 0.8, tg: 'ga', fx: 'laser', col: 0xd8ff7a }], at: 'canopy', hk: 'L', anim: 'flyer', flyH: 5.5,
      upg: { w: 'vg_air', a: 'vg_bark' },
    },
    thornwasp: {
      name: 'Thornwasp', role: 'Anti-air', desc: 'Armoured wasp swarm-queen. Twin venom stingers rip apart air units.',
      cost: { m: 125, p: 75 }, supply: 2, time: 26, hp: 120, armor: 1, speed: 4.0, r: 0.6, air: true, attrs: ['armored', 'bio'], sight: 10,
      weapons: [{ n: 'Venom Stingers', d: 10, b: { armored: 6 }, rng: 6, cd: 1.1, tg: 'a', fx: 'spine', multi: 2 }], at: 'canopy', hk: 'W', anim: 'flyer', flyH: 6,
      upg: { w: 'vg_air', a: 'vg_bark' },
    },
    seedpod: {
      name: 'Drifting Seedpod', role: 'Detector', desc: 'Floating seed that detects cloaked and burrowed units.',
      cost: { m: 50, p: 50 }, supply: 1, time: 18, hp: 80, armor: 1, speed: 2.8, r: 0.7, air: true, attrs: ['armored', 'bio'], sight: 11,
      weapons: [], detector: 11, at: 'canopy', hk: 'P', anim: 'floater', flyH: 6,
      upg: { a: 'vg_bark' },
    },
    ancient: {
      name: 'Ancient of Ages', role: 'Hero titan', desc: 'The oldest tree of the Grove. Sanctuary protects allies; Thicket Wall blocks paths. Only one may walk.',
      cost: { m: 400, p: 300, e: 100 }, supply: 8, time: 75, hp: 900, armor: 3, energy: 200, speed: 2.0, r: 1.6, attrs: ['armored', 'bio', 'massive'], sight: 12,
      weapons: [{ n: 'Worldroot Slam', d: 40, b: { armored: 15 }, rng: 1.5, cd: 1.8, tg: 'g', fx: 'melee', splash: 1.5 }, { n: 'Spore Burst', d: 12, rng: 7, cd: 1.2, tg: 'a', fx: 'spine' }], abil: ['vg_sanctuary', 'vg_thicket'], unique: true, at: 'heart_tree', req: ['moonwell'], hk: 'N', anim: 'walker',
      upg: { w: 'vg_thorns', a: 'vg_bark' },
    },
  },

  buildings: {
    heart_tree: { name: 'Heart Tree', desc: 'Main base. Grows Sprites and the Ancient of Ages, receives resources.', cost: { m: 400 }, time: 71, hp: 1600, armor: 1, size: 5, sight: 11, provides: 15, hq: true, produce: ['sprite', 'ancient'], hk: 'H' },
    grove_tree: { name: 'Grove Tree', desc: 'Provides 8 supply and grows minerals by itself (Photosynthesis).', cost: { m: 100 }, time: 20, hp: 400, armor: 1, size: 2, sight: 9, provides: 8, hk: 'G' },
    sap_well: { name: 'Sap Well', desc: 'Harvests plasma from a vent.', cost: { m: 75 }, time: 21, hp: 450, armor: 1, size: 3, sight: 8, extractor: true, hk: 'E' },
    bramble_den: { name: 'Bramble Den', desc: 'Grows forest warriors.', cost: { m: 150 }, time: 40, hp: 1000, armor: 1, size: 3, sight: 9, req: ['heart_tree'], produce: ['thornling', 'briar', 'dryad', 'stag'], research: ['vg_swift'], hk: 'B' },
    elder_circle: { name: 'Elder Circle', desc: 'Researches thorns and bark. Unlocks Dryads, Antler Wardens and Thorn Spires.', cost: { m: 125 }, time: 30, hp: 700, armor: 1, size: 3, sight: 9, req: ['heart_tree'], research: ['vg_thorns', 'vg_bark', 'vg_sharp', 'vg_regrowth'], hk: 'C' },
    thorn_spire: {
      name: 'Thorn Spire', desc: 'Living tower firing thorn volleys. Hits air and ground. Detects cloaked units.', cost: { m: 125 }, time: 26, hp: 400, armor: 1, size: 2, sight: 11, req: ['elder_circle'], detector: 10, hk: 'T',
      weapons: [{ n: 'Thorn Volley', d: 12, rng: 7, cd: 0.8, tg: 'ga', fx: 'spine' }],
    },
    root_cavern: { name: 'Root Cavern', desc: 'Grows great beasts and treants.', cost: { m: 150, p: 100 }, time: 46, hp: 1100, armor: 1, size: 3, sight: 9, req: ['bramble_den'], produce: ['thornback', 'treant', 'mycelid'], research: ['vg_deeproots'], hk: 'R' },
    canopy: { name: 'Canopy', desc: 'Nests winged creatures of the Grove.', cost: { m: 150, p: 100 }, time: 46, hp: 900, armor: 1, size: 3, sight: 10, req: ['bramble_den'], produce: ['lumen_moth', 'thornwasp', 'seedpod'], research: ['vg_air', 'vg_wings'], hk: 'N' },
    moonwell: { name: 'Moonwell', desc: 'Pool of starlight. Unlocks Mycelids and the Ancient of Ages.', cost: { m: 150, p: 200 }, time: 50, hp: 800, armor: 1, size: 3, sight: 9, req: ['root_cavern'], research: ['vg_entangle', 'vg_photosynth', 'vg_heartwood'], hk: 'M' },
  },

  upgrades: {
    vg_thorns: { name: 'Ironthorn', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 50, p: 50 }, time: 70, desc: '+1 ground weapon damage per level.' },
    vg_bark: { name: 'Ironbark', levels: 3, cost: { m: 125, p: 125 }, costInc: { m: 50, p: 50 }, time: 70, desc: '+1 armour per level for all units.' },
    vg_air: { name: 'Venom Sacs', levels: 2, cost: { m: 100, p: 100 }, costInc: { m: 75, p: 75 }, time: 70, desc: '+1 air weapon damage per level.' },
    vg_swift: { name: 'Swiftroot', cost: { m: 100, p: 100 }, time: 50, desc: 'Thornlings and Antler Wardens move 30% faster.', eff: { keys: ['thornling', 'stag'], speed: 1.3 } },
    vg_sharp: { name: 'Hawkeye Sap', cost: { m: 100, p: 100 }, time: 50, desc: 'Briar Archers gain +1 range.', eff: { keys: ['briar'], range: 1 } },
    vg_regrowth: { name: 'Regrowth', cost: { m: 150, p: 150 }, time: 60, desc: 'Living Grove healing doubled.', eff: { grove: 2 } },
    vg_deeproots: { name: 'Deep Roots', cost: { m: 150, p: 150 }, time: 60, desc: 'Thornbacks and Elder Treants gain +2 armour.', eff: { keys: ['thornback', 'treant'], armor: 2 } },
    vg_wings: { name: 'Gossamer Wings', cost: { m: 100, p: 100 }, time: 50, desc: 'Air units move 20% faster.', eff: { air: true, speed: 1.2 } },
    vg_entangle: { name: 'Entangle', cost: { m: 150, p: 150 }, time: 60, desc: 'Mycelids can cast Entangle.' },
    vg_photosynth: { name: 'Photosynthesis', cost: { m: 150, p: 100 }, time: 60, desc: 'Grove Trees grow 60% more minerals.', eff: { income: 1.6 } },
    vg_heartwood: { name: 'Heartwood', cost: { m: 200, p: 200 }, time: 70, desc: 'Elder Treants and the Ancient gain +150 health.', eff: { keys: ['treant', 'ancient'], hp: 150 } },
  },

  ai: {
    plan: [
      { k: 'grove_tree', n: 1, w: 10 }, { k: 'bramble_den', n: 1, w: 12 }, { k: 'sap_well', n: 1, w: 13 },
      { k: '$expand', n: 2 }, { k: 'elder_circle', n: 1, t: 200 }, { k: 'sap_well', n: 2, t: 220 }, { k: 'root_cavern', n: 1, t: 260 },
      { k: 'bramble_den', n: 2, t: 290 }, { k: 'sap_well', n: 3, t: 380 }, { k: 'canopy', n: 1, t: 420 }, { k: 'moonwell', n: 1, t: 480 },
      { k: '$expand', n: 3, t: 500 }, { k: 'bramble_den', n: 3, t: 540 }, { k: 'root_cavern', n: 2, t: 580 }, { k: 'sap_well', n: 4, t: 580 }, { k: 'canopy', n: 2, t: 720 }, { k: '$expand', n: 4, t: 780 },
    ],
    research: ['vg_thorns', 'vg_bark', 'vg_swift', 'vg_sharp', 'vg_regrowth', 'vg_deeproots', 'vg_photosynth', 'vg_air', 'vg_entangle', 'vg_wings', 'vg_heartwood'],
    roster: { thornling: 2.2, briar: 3, dryad: 0.6, stag: 1.6, thornback: 1.6, treant: 1.3, mycelid: 0.4, lumen_moth: 0.9, thornwasp: 0.8, ancient: 0.6 },
    defense: ['thorn_spire'],
    extra: [['bramble_den', 5], ['root_cavern', 3], ['canopy', 2], ['grove_tree', 12]],
    waves: [['thornling', 1], ['briar', 1], ['stag', 3], ['thornback', 4], ['lumen_moth', 5], ['treant', 6], ['thornwasp', 6], ['ancient', 12]],
  },
};
