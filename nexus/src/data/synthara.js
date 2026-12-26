// THE SYNTHARA COLLECTIVE — a distributed machine intelligence that outlived its makers.
// Mechanics: Nanite self-repair (every unit and structure regenerates out of combat);
// Salvage (30% of a destroyed unit's minerals return to the Collective); structures
// self-assemble once seeded by an Assembler (no power grid, no creep); Anchor-mode tripods.

export default {
  id: 'synthara',
  name: 'The Synthara Collective',
  short: 'Synthara',
  tagline: 'One mind. Ten thousand bodies.',
  desc: 'A machine consensus that devoured its creators and now harvests worlds for raw matter. Every chassis repairs itself; every loss is recycled into the next wave.',
  strengths: ['Nanite self-repair on everything', 'Salvage refunds part of every loss', 'Structures assemble themselves'],
  weaknesses: ['No shields', 'Pricey tech tree', 'Slow to recover from early raids'],
  build: 'warp',
  hq: 'mainframe', worker: 'assembler', supply: 'capacitor', extractor: 'siphon',
  startUnits: { assembler: 6 },
  regen: { rate: 1.2, delay: 6 },
  salvage: 0.3,
  fxKind: 'energy', color: 0x4dffd2,
  mechanic: 'Nanite Self-Repair & Salvage',

  units: {
    assembler: {
      name: 'Assembler', role: 'Worker', desc: 'Harvests resources and seeds structures, which then assemble themselves.',
      cost: { m: 50 }, supply: 1, time: 12, hp: 40, armor: 0, speed: 3.6, r: 0.42, attrs: ['light', 'mech'], sight: 8,
      weapons: [{ n: 'Cutting Laser', d: 5, rng: 0.2, cd: 1.5, tg: 'g', fx: 'melee' }], worker: true, at: 'mainframe', hk: 'A', anim: 'hover', hoverH: 0.4,
    },
    watcher: {
      name: 'Watcher', role: 'Line drone', desc: 'Mass-produced bipedal drone with a pulse emitter. Hits ground and air.',
      cost: { m: 50 }, supply: 1, time: 17, hp: 55, armor: 0, speed: 3.0, r: 0.42, attrs: ['light', 'mech'], sight: 9,
      weapons: [{ n: 'Pulse Emitter', d: 6, rng: 5, cd: 0.68, tg: 'ga', fx: 'laser', col: 0x4dffd2 }], at: 'fabricator', hk: 'W', anim: 'infantry',
      upg: { w: 'syn_weapons', a: 'syn_plating' },
    },
    skitter: {
      name: 'Skitter', role: 'Swarm melee', desc: 'Cheap spider-bot that shreds light units in packs.',
      cost: { m: 35 }, supply: 0.5, time: 12, hp: 40, armor: 0, speed: 4.2, r: 0.38, attrs: ['light', 'mech'], sight: 8,
      weapons: [{ n: 'Shear Blades', d: 6, rng: 0.1, cd: 0.6, tg: 'g', fx: 'melee' }], at: 'fabricator', hk: 'S', anim: 'beast',
      upg: { w: 'syn_weapons', a: 'syn_plating' },
    },
    arcwalker: {
      name: 'Arc Walker', role: 'Anti-light splash', desc: 'Discharges arcing electricity that chains through clumped light units.',
      cost: { m: 100, p: 50 }, supply: 2, time: 25, hp: 110, armor: 1, speed: 3.0, r: 0.62, attrs: ['armored', 'mech'], sight: 9,
      weapons: [{ n: 'Arc Discharge', d: 10, b: { light: 8 }, rng: 5, cd: 1.4, tg: 'g', fx: 'psi', col: 0x4dffd2, splash: 1.2 }], at: 'fabricator', req: ['logic_core'], hk: 'R', anim: 'walker',
      upg: { w: 'syn_weapons', a: 'syn_plating' },
    },
    mender: {
      name: 'Mender', role: 'Field repair', desc: 'Hovering repair drone. Automatically mends nearby mechanical units with energy.',
      cost: { m: 75, p: 50 }, supply: 1, time: 22, hp: 70, armor: 0, energy: 150, speed: 3.4, r: 0.45, attrs: ['light', 'mech'], sight: 10,
      weapons: [], abil: ['heal'], at: 'fabricator', req: ['logic_core'], hk: 'M', anim: 'hover', healer: { rate: 10, range: 4, cost: 1 / 4, attr: 'mech' },
      upg: { a: 'syn_plating' },
    },
    phantom: {
      name: 'Phantom', role: 'Infiltrator', desc: 'Stealth assassin frame. Monofilament wire is lethal against biological targets. Can phase-cloak.',
      cost: { m: 125, p: 100 }, supply: 2, time: 28, hp: 90, armor: 0, energy: 200, speed: 3.6, r: 0.42, attrs: ['light', 'mech'], sight: 10,
      weapons: [{ n: 'Monofilament', d: 14, b: { bio: 6 }, rng: 4, cd: 1.0, tg: 'g', fx: 'laser', col: 0xff4df0 }], abil: ['syn_cloak'], at: 'fabricator', req: ['uplink'], hk: 'P', anim: 'infantry',
      upg: { w: 'syn_weapons', a: 'syn_plating' },
    },
    tripod: {
      name: 'Tripod Siegeframe', role: 'Siege walker', desc: 'Tri-legged rail platform. Anchors into the ground to become long-range gauss artillery.',
      cost: { m: 150, p: 125 }, supply: 3, time: 34, hp: 160, armor: 1, speed: 2.9, r: 0.85, attrs: ['armored', 'mech'], sight: 11,
      weapons: [{ n: 'Rail Driver', d: 16, b: { armored: 8 }, rng: 7, cd: 1.1, tg: 'g', fx: 'shell' }], abil: ['syn_anchor'], at: 'assembly_plant', hk: 'T', anim: 'walker',
      modes: { anchor: { speed: 0, weapons: [{ n: 'Gauss Mortar', d: 35, b: { armored: 25 }, rng: 13, min: 2, cd: 2.2, tg: 'g', fx: 'artillery', splash: 1.3, ff: true }] } },
      upg: { w: 'syn_weapons', a: 'syn_plating' },
    },
    bulwark: {
      name: 'Flak Bulwark', role: 'Anti-air tank', desc: 'Tracked flak platform that fills the sky with fragmenting shells.',
      cost: { m: 125, p: 75 }, supply: 3, time: 28, hp: 180, armor: 1, speed: 3.0, r: 0.8, attrs: ['armored', 'mech'], sight: 10,
      weapons: [{ n: 'Flak Array', d: 10, b: { light: 6 }, rng: 9, cd: 1.3, tg: 'a', fx: 'missile', splash: 1.0 }, { n: 'Repeater', d: 8, rng: 5, cd: 0.9, tg: 'g', fx: 'bullet' }], at: 'assembly_plant', hk: 'B', anim: 'tank',
      upg: { w: 'syn_weapons', a: 'syn_plating' },
    },
    titanframe: {
      name: 'Titanframe', role: 'Assault colossus', desc: 'Towering war frame armed with a disintegrator beam. Overcharge doubles its fire rate.',
      cost: { m: 300, p: 200, e: 50 }, supply: 6, time: 45, hp: 450, armor: 2, speed: 2.5, r: 1.2, attrs: ['armored', 'mech', 'massive'], sight: 11,
      weapons: [{ n: 'Disintegrator', d: 28, b: { armored: 10 }, rng: 7, cd: 1.7, tg: 'g', fx: 'beam', col: 0x4dffd2 }, { n: 'Point Defense', d: 8, rng: 7, cd: 1, tg: 'a', fx: 'laser', col: 0x4dffd2 }], abil: ['overcharge'], at: 'assembly_plant', req: ['quantum_vault'], hk: 'X', anim: 'walker',
      upg: { w: 'syn_weapons', a: 'syn_plating' },
    },
    interceptor: {
      name: 'Interceptor', role: 'Air superiority', desc: 'Agile delta-wing drone firing paired needle missiles at air targets.',
      cost: { m: 100, p: 50 }, supply: 2, time: 24, hp: 110, armor: 0, speed: 4.5, r: 0.6, air: true, attrs: ['light', 'mech'], sight: 10,
      weapons: [{ n: 'Needle Missiles', d: 7, b: { light: 4 }, rng: 6, cd: 1.0, tg: 'a', fx: 'missile', multi: 2 }], at: 'skyforge', hk: 'I', anim: 'air', flyH: 6,
      upg: { w: 'syn_air_weapons', a: 'syn_air_plating' },
    },
    harbinger: {
      name: 'Harbinger', role: 'Bomber', desc: 'Heavy drone that rains plasma payloads on ground forces.',
      cost: { m: 150, p: 100 }, supply: 3, time: 32, hp: 160, armor: 1, speed: 3.4, r: 0.9, air: true, attrs: ['armored', 'mech'], sight: 10,
      weapons: [{ n: 'Plasma Payload', d: 18, b: { armored: 6 }, rng: 5, cd: 1.6, tg: 'g', fx: 'plasma', col: 0x4dffd2, splash: 1.2 }], at: 'skyforge', hk: 'H', anim: 'air', flyH: 6.5,
      upg: { w: 'syn_air_weapons', a: 'syn_air_plating' },
    },
    oculus: {
      name: 'Oculus', role: 'Detector', desc: 'Floating sensor eye. Detects cloaked and burrowed units.',
      cost: { m: 25, p: 75 }, supply: 1, time: 20, hp: 60, armor: 0, speed: 3.2, r: 0.5, air: true, attrs: ['light', 'mech'], sight: 11,
      weapons: [], at: 'skyforge', hk: 'O', anim: 'hover', flyH: 6, detector: 11,
      upg: { a: 'syn_air_plating' },
    },
    ark: {
      name: 'Singularity Ark', role: 'Capital ship', desc: 'The Collective\'s mind-ship. Its singularity lance tears apart massive targets; Stasis Field freezes armies.',
      cost: { m: 400, p: 300, e: 100 }, supply: 8, time: 75, hp: 600, armor: 3, energy: 200, speed: 2.3, r: 1.8, air: true, attrs: ['armored', 'massive', 'mech'], sight: 12,
      weapons: [{ n: 'Singularity Lance', d: 30, b: { massive: 20 }, rng: 9, cd: 2.0, tg: 'ga', fx: 'beam', col: 0xff4df0 }, { n: 'Defense Lattice', d: 6, rng: 7, cd: 0.45, tg: 'ga', fx: 'laser', col: 0x4dffd2 }], abil: ['syn_stasis'], at: 'skyforge', req: ['quantum_vault'], hk: 'K', anim: 'air', flyH: 8.5,
      upg: { w: 'syn_air_weapons', a: 'syn_air_plating' },
    },
  },

  buildings: {
    mainframe: {
      name: 'Mainframe', desc: 'Main base. Builds Assemblers and receives resources. Process Boost accelerates a structure.', cost: { m: 400 }, time: 71, hp: 1500, armor: 1, size: 5, sight: 11,
      provides: 15, hq: true, energy: 200, produce: ['assembler'], abil: ['syn_boost'], hk: 'M',
    },
    capacitor: { name: 'Capacitor Spire', desc: 'Provides 8 supply.', cost: { m: 100 }, time: 20, hp: 350, armor: 1, size: 2, sight: 9, provides: 8, hk: 'C' },
    siphon: { name: 'Plasma Siphon', desc: 'Harvests plasma from a vent.', cost: { m: 75 }, time: 21, hp: 450, armor: 1, size: 3, sight: 8, extractor: true, hk: 'E' },
    fabricator: {
      name: 'Fabricator', desc: 'Prints infantry-class drones.', cost: { m: 150 }, time: 40, hp: 900, armor: 1, size: 3, sight: 9,
      req: ['mainframe'], produce: ['watcher', 'skitter', 'arcwalker', 'mender', 'phantom'], hk: 'F',
    },
    logic_core: { name: 'Logic Core', desc: 'Researches ground upgrades. Unlocks Arc Walkers, Menders and the Pulse Turret.', cost: { m: 125 }, time: 30, hp: 600, armor: 1, size: 3, sight: 9, req: ['mainframe'], research: ['syn_weapons', 'syn_plating', 'syn_servo', 'syn_nanites'], hk: 'L' },
    pulse_turret: {
      name: 'Pulse Turret', desc: 'Defensive turret. Hits air and ground. Detects cloaked units.', cost: { m: 125 }, time: 26, hp: 300, armor: 1, size: 2, sight: 11, req: ['logic_core'], detector: 11, hk: 'T',
      weapons: [{ n: 'Pulse Lance', d: 14, rng: 7, cd: 0.9, tg: 'ga', fx: 'laser', col: 0x4dffd2 }],
    },
    assembly_plant: { name: 'Assembly Plant', desc: 'Constructs heavy war frames.', cost: { m: 150, p: 100 }, time: 50, hp: 1100, armor: 1, size: 3, sight: 9, req: ['fabricator'], produce: ['tripod', 'bulwark', 'titanframe'], research: ['syn_range'], hk: 'A' },
    skyforge: { name: 'Skyforge', desc: 'Builds aerial drones and the Singularity Ark.', cost: { m: 150, p: 100 }, time: 46, hp: 1000, armor: 1, size: 3, sight: 9, req: ['fabricator'], produce: ['interceptor', 'harbinger', 'oculus', 'ark'], research: ['syn_air_weapons', 'syn_air_plating'], hk: 'S' },
    uplink: { name: 'Uplink Array', desc: 'Unlocks Phantoms. Researches Phase Cloak and Overclocked Cores.', cost: { m: 150, p: 150 }, time: 40, hp: 700, armor: 1, size: 3, sight: 12, req: ['fabricator'], research: ['syn_phase', 'syn_overclock'], hk: 'U' },
    quantum_vault: { name: 'Quantum Vault', desc: 'Exotic-matter archive. Unlocks Titanframes and the Singularity Ark.', cost: { m: 250, p: 200, e: 50 }, time: 55, hp: 800, armor: 1, size: 3, sight: 9, req: ['assembly_plant'], research: ['syn_salvage', 'syn_hull'], hk: 'Q' },
  },

  upgrades: {
    syn_weapons: { name: 'Ground Weapons', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 50, p: 50 }, time: 70, desc: '+1 ground weapon damage per level.' },
    syn_plating: { name: 'Ground Plating', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 50, p: 50 }, time: 70, desc: '+1 ground armour per level.' },
    syn_air_weapons: { name: 'Air Weapons', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 75, p: 75 }, time: 70, desc: '+1 air weapon damage per level.' },
    syn_air_plating: { name: 'Air Plating', levels: 3, cost: { m: 150, p: 150 }, costInc: { m: 75, p: 75 }, time: 70, desc: '+1 air armour per level.' },
    syn_servo: { name: 'Servo Actuators', cost: { m: 100, p: 100 }, time: 50, desc: 'Watchers and Skitters move 30% faster.', eff: { keys: ['watcher', 'skitter'], speed: 1.3 } },
    syn_nanites: { name: 'Nanite Swarm', cost: { m: 150, p: 150 }, time: 60, desc: 'Self-repair rate doubled for all units and structures.', eff: { all: true, regen: 2 } },
    syn_range: { name: 'Targeting Matrix', cost: { m: 150, p: 150 }, time: 60, desc: 'Tripods and Flak Bulwarks gain +1 range.', eff: { keys: ['tripod', 'bulwark'], range: 1 } },
    syn_phase: { name: 'Phase Cloak', cost: { m: 150, p: 150 }, time: 60, desc: 'Phantoms can cloak.' },
    syn_overclock: { name: 'Overclocked Cores', cost: { m: 150, p: 150 }, time: 60, desc: 'Ground units attack 15% faster.', eff: { ground: true, atk: 1.15 } },
    syn_salvage: { name: 'Total Salvage', cost: { m: 150, p: 150, e: 50 }, time: 60, desc: 'Salvage returns 50% of a lost unit\'s minerals (from 30%).', eff: { salvage: 0.2 } },
    syn_hull: { name: 'Reinforced Chassis', cost: { m: 200, p: 200 }, time: 70, desc: 'Titanframes and Singularity Arks gain +100 health.', eff: { keys: ['titanframe', 'ark'], hp: 100 } },
  },

  ai: {
    plan: [
      { k: 'capacitor', n: 1, w: 10 }, { k: 'fabricator', n: 1, w: 12 }, { k: 'siphon', n: 1, w: 13 },
      { k: '$expand', n: 2 }, { k: 'logic_core', n: 1, t: 200 }, { k: 'siphon', n: 2, t: 220 }, { k: 'assembly_plant', n: 1, t: 240 },
      { k: 'fabricator', n: 2, t: 280 }, { k: 'siphon', n: 3, t: 380 }, { k: 'skyforge', n: 1, t: 420 }, { k: 'uplink', n: 1, t: 460 },
      { k: '$expand', n: 3, t: 500 }, { k: 'fabricator', n: 3, t: 520 }, { k: 'assembly_plant', n: 2, t: 560 }, { k: 'siphon', n: 4, t: 560 },
      { k: 'quantum_vault', n: 1, t: 620 }, { k: 'skyforge', n: 2, t: 720 }, { k: '$expand', n: 4, t: 780 },
    ],
    research: ['syn_weapons', 'syn_plating', 'syn_servo', 'syn_nanites', 'syn_range', 'syn_overclock', 'syn_air_weapons', 'syn_phase', 'syn_air_plating', 'syn_salvage', 'syn_hull'],
    roster: { watcher: 3, skitter: 2, arcwalker: 1.6, mender: 0.6, phantom: 0.4, tripod: 1.6, bulwark: 0.8, titanframe: 1.3, interceptor: 0.8, harbinger: 1, ark: 1.2 },
    defense: ['pulse_turret'],
    extra: [['fabricator', 5], ['assembly_plant', 3], ['skyforge', 2]],
    waves: [['watcher', 1], ['skitter', 1], ['arcwalker', 3], ['tripod', 5], ['bulwark', 5], ['harbinger', 7], ['interceptor', 6], ['titanframe', 9], ['ark', 12]],
  },
};
