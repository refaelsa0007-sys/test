// THE ASTRAL ASCENDANCY — ancient energy civilisation.
// Mechanics: Acolytes summon structures that construct themselves; structures need the
// power field of a Conduit; all units carry regenerating energy shields; Nexus
// Chrono Surge accelerates production; teleportation (Blink, Recall, Warp Matrix);
// spatial distortion (Barrier, Time Warp); expensive, powerful elite units.

export default {
  id: 'astral',
  name: 'The Astral Ascendancy',
  short: 'Astral',
  tagline: 'We were ancient when your stars were young.',
  desc: 'An ancient civilisation of psionic warriors and floating energy architecture. Few in number, each unit is shielded, powerful and costly.',
  strengths: ['Regenerating shields', 'Elite powerful units', 'Teleportation & spatial control'],
  weaknesses: ['Very expensive units', 'Structures need Conduit power', 'Small army size'],
  build: 'warp',
  hq: 'nexus', worker: 'acolyte', supply: 'conduit', extractor: 'assimilator',
  startUnits: { acolyte: 6 },

  units: {
    acolyte: {
      name: 'Acolyte', role: 'Worker', desc: 'Floating construct that harvests resources and summons self-assembling structures.',
      cost: { m: 50 }, supply: 1, time: 12, hp: 20, sh: 20, armor: 0, speed: 3.6, r: 0.42, attrs: ['light', 'mech'], sight: 8,
      weapons: [{ n: 'Particle Beam', d: 5, rng: 0.2, cd: 1.5, tg: 'g', fx: 'laser', col: 0x7fe7ff }], worker: true, at: 'nexus', hk: 'E', anim: 'hover', hoverH: 0.6,
    },
    blademaster: {
      name: 'Blademaster', role: 'Melee warrior', desc: 'Psionic swordsman with twin energy blades. Dash lets it close distance instantly.',
      cost: { m: 100 }, supply: 2, time: 27, hp: 100, sh: 50, armor: 1, speed: 3.15, r: 0.5, attrs: ['light', 'bio'], sight: 9,
      weapons: [{ n: 'Psi Blades', d: 8, rng: 0.1, cd: 0.86, tg: 'g', fx: 'psiblade', hits: 2 }], at: 'gateway', hk: 'Z', anim: 'infantry',
      upg: { w: 'ast_ground_weapons', a: 'ast_ground_armor' },
    },
    phase_strider: {
      name: 'Phase Strider', role: 'Ranged walker', desc: 'Agile four-legged walker. Particle disruptors hit ground and air. Can Blink.',
      cost: { m: 125, p: 50 }, supply: 2, time: 30, hp: 80, sh: 80, armor: 1, speed: 4.1, r: 0.6, attrs: ['armored', 'mech'], sight: 10,
      weapons: [{ n: 'Particle Disruptor', d: 13, b: { armored: 5 }, rng: 6, cd: 1.34, tg: 'ga', fx: 'plasma', col: 0x66d9ff }], at: 'gateway', req: ['resonance_core'], hk: 'S', anim: 'walker', abil: ['blink'],
      upg: { w: 'ast_ground_weapons', a: 'ast_ground_armor' },
    },
    warden: {
      name: 'Warden', role: 'Support caster', desc: 'Projects a Guardian Field that reduces ranged damage and can raise a Barrier that blocks movement.',
      cost: { m: 50, p: 100 }, supply: 2, time: 26, hp: 40, sh: 40, armor: 1, energy: 200, speed: 3.15, r: 0.5, attrs: ['light', 'mech'], sight: 10,
      weapons: [{ n: 'Disruption Beam', d: 6, rng: 5, cd: 0.71, tg: 'ga', fx: 'beam', col: 0x88ffcc }], at: 'gateway', req: ['resonance_core'], hk: 'D', anim: 'hover', hoverH: 0.8, abil: ['guardian', 'barrier'],
      upg: { w: 'ast_ground_weapons', a: 'ast_ground_armor' },
    },
    psion: {
      name: 'Psion', role: 'Psionic master', desc: 'Calls down Psi Tempests. Two Psions can merge into a Radiant.',
      cost: { m: 50, p: 150 }, supply: 2, time: 39, hp: 40, sh: 40, armor: 0, energy: 200, speed: 2.6, r: 0.45, attrs: ['light', 'bio', 'psionic'], sight: 10,
      weapons: [], at: 'gateway', req: ['psionic_archive'], hk: 'T', anim: 'hover', hoverH: 0.3, abil: ['tempest', 'merge'],
      upg: { a: 'ast_ground_armor' },
    },
    radiant: {
      name: 'Radiant', role: 'Psionic avatar', desc: 'A being of pure psionic fire. Its arcs splash nearby enemies and scorch biological foes.',
      cost: { m: 100, p: 300 }, supply: 4, time: 9, hp: 10, sh: 350, armor: 0, speed: 3.0, r: 0.9, attrs: ['psionic', 'massive'], sight: 9,
      weapons: [{ n: 'Psionic Arc', d: 25, b: { bio: 10 }, rng: 3, cd: 1.25, tg: 'ga', fx: 'psi', splash: 1 }], morphFrom: 'psion', hk: 'R', anim: 'hover', hoverH: 1.2,
      upg: { w: 'ast_ground_weapons', a: 'ast_ground_armor' },
    },
    aegis_walker: {
      name: 'Aegis Walker', role: 'Heavy assault', desc: 'Armoured walker with phase cannons. Hardened Shields limit any hit to 10 damage while shields hold.',
      cost: { m: 275, p: 100 }, supply: 4, time: 39, hp: 200, sh: 100, armor: 1, speed: 3.15, r: 0.85, attrs: ['armored', 'mech'], sight: 9,
      weapons: [{ n: 'Phase Cannons', d: 20, b: { armored: 30 }, rng: 6, cd: 1.04, tg: 'g', fx: 'plasma', col: 0xffd36b }], at: 'construct_foundry', hk: 'I', anim: 'walker', hardened: 10,
      upg: { w: 'ast_ground_weapons', a: 'ast_ground_armor' },
    },
    lancer: {
      name: 'Lancer Colossus', role: 'Siege walker', desc: 'Towering walker that strides over cliffs and sweeps thermal lances across groups. Can be hit by anti-air.',
      cost: { m: 300, p: 200 }, supply: 6, time: 54, hp: 200, sh: 150, armor: 1, speed: 3.15, r: 1.0, attrs: ['armored', 'mech', 'massive'], sight: 10,
      weapons: [{ n: 'Thermal Lances', d: 10, b: { light: 5 }, rng: 7, cd: 1.07, tg: 'g', fx: 'lance', splash: 1.4, hits: 2 }], at: 'construct_foundry', req: ['psionic_archive'], hk: 'C', anim: 'walker', cliffwalk: true, tall: true,
      upg: { w: 'ast_ground_weapons', a: 'ast_ground_armor' },
    },
    seer: {
      name: 'Seer', role: 'Observer', desc: 'Permanently cloaked flying observer. Detects cloaked and burrowed units.',
      cost: { m: 25, p: 75 }, supply: 1, time: 21, hp: 40, sh: 20, armor: 0, speed: 3.0, r: 0.5, air: true, attrs: ['light', 'mech'], sight: 11,
      weapons: [], at: 'construct_foundry', hk: 'O', anim: 'hover', flyH: 6, detector: 11, cloaked: true,
      upg: { a: 'ast_air_armor' },
    },
    lightwing: {
      name: 'Lightwing', role: 'Interceptor', desc: 'Very fast fighter. Ion cannons with splash rip apart light air units.',
      cost: { m: 150, p: 100 }, supply: 2, time: 25, hp: 120, sh: 60, armor: 0, speed: 5.5, r: 0.65, air: true, attrs: ['light', 'mech'], sight: 10,
      weapons: [{ n: 'Ion Cannons', d: 10, b: { light: 5 }, rng: 5, cd: 1.1, tg: 'a', fx: 'laser', col: 0x66e0ff, splash: 0.6, multi: 2 }], at: 'celestial_gate', hk: 'L', anim: 'air', flyH: 5.5, abil: ['overcharge'],
      upg: { w: 'ast_air_weapons', a: 'ast_air_armor' },
    },
    prism_ray: {
      name: 'Prism Ray', role: 'Beam frigate', desc: 'Its prismatic beam intensifies the longer it fires. Excellent against armoured targets.',
      cost: { m: 250, p: 150 }, supply: 4, time: 43, hp: 150, sh: 100, armor: 0, speed: 3.85, r: 0.95, air: true, attrs: ['armored', 'mech'], sight: 10,
      weapons: [{ n: 'Prismatic Beam', d: 6, b: { armored: 4 }, rng: 6, cd: 0.36, tg: 'ga', fx: 'beam', col: 0xb07bff, ramp: true }], at: 'celestial_gate', hk: 'V', anim: 'air', flyH: 5.5, abil: ['alignment'],
      upg: { w: 'ast_air_weapons', a: 'ast_air_armor' },
    },
    sovereign: {
      name: 'Sovereign', role: 'Carrier', desc: 'Elite capital carrier that launches swarms of interceptor drones.',
      cost: { m: 350, p: 250, e: 75 }, supply: 6, time: 64, hp: 300, sh: 150, armor: 2, speed: 2.6, r: 1.6, air: true, attrs: ['armored', 'massive', 'mech'], sight: 12,
      weapons: [{ n: 'Interceptor Drones', d: 5, rng: 8, cd: 0.25, tg: 'ga', fx: 'drone', col: 0x9fefff }], at: 'celestial_gate', req: ['astral_beacon'], hk: 'C', anim: 'air', flyH: 7.5,
      upg: { w: 'ast_air_weapons', a: 'ast_air_armor' },
    },
    oracle: {
      name: 'Time Oracle', role: 'Elite flagship', desc: 'Ancient flagship. Cloaks nearby allies, recalls armies across the map and warps time.',
      cost: { m: 400, p: 400, e: 150 }, supply: 8, time: 80, hp: 350, sh: 350, armor: 2, energy: 200, speed: 2.4, r: 1.8, air: true, attrs: ['armored', 'massive', 'psionic', 'mech'], sight: 14,
      weapons: [{ n: 'Purifier Beam', d: 6, rng: 7, cd: 0.25, tg: 'ga', fx: 'beam', col: 0xfff0a0 }], at: 'nexus', req: ['astral_beacon'], hk: 'O', anim: 'air', flyH: 8.5, abil: ['recall', 'timewarp'], cloakField: 5, unique: true,
      upg: { w: 'ast_air_weapons', a: 'ast_air_armor' },
    },
  },

  buildings: {
    nexus: {
      name: 'Nexus Spire', desc: 'Main base. Summons Acolytes, receives resources. Chrono Surge accelerates a structure.', cost: { m: 400 }, time: 71, hp: 1000, sh: 1000, armor: 1, size: 5, sight: 11,
      provides: 15, hq: true, energy: 200, produce: ['acolyte', 'oracle'], abil: ['chrono'], noPower: true, hk: 'N',
    },
    conduit: { name: 'Conduit', desc: 'Provides 8 supply and a power field for structures.', cost: { m: 100 }, time: 18, hp: 200, sh: 200, armor: 1, size: 2, sight: 9, provides: 8, power: 6.5, noPower: true, hk: 'E' },
    assimilator: { name: 'Assimilator', desc: 'Harvests plasma from a vent.', cost: { m: 75 }, time: 21, hp: 450, sh: 450, armor: 1, size: 3, sight: 8, extractor: true, noPower: true, hk: 'A' },
    gateway: {
      name: 'Gateway', desc: 'Summons ground warriors. With Warp Matrix, warriors materialise at the rally point inside any power field.', cost: { m: 150 }, time: 46, hp: 500, sh: 500, armor: 1, size: 3, sight: 9,
      req: ['nexus'], produce: ['blademaster', 'phase_strider', 'warden', 'psion'], research: ['ast_warp'], hk: 'G',
    },
    forge: { name: 'Forge', desc: 'Researches ground and shield upgrades.', cost: { m: 150 }, time: 32, hp: 400, sh: 400, armor: 1, size: 3, sight: 9, req: ['nexus'], research: ['ast_ground_weapons', 'ast_ground_armor', 'ast_shields'], hk: 'F' },
    prism_cannon: {
      name: 'Prism Cannon', desc: 'Defensive energy turret. Hits air and ground. Detects cloaked units.', cost: { m: 150 }, time: 29, hp: 150, sh: 150, armor: 1, size: 2, sight: 11, req: ['forge'], detector: 11, hk: 'C',
      weapons: [{ n: 'Prism Bolt', d: 20, rng: 7, cd: 0.89, tg: 'ga', fx: 'plasma', col: 0x66d9ff }],
    },
    resonance_core: { name: 'Resonance Core', desc: 'Unlocks advanced warriors, the Construct Foundry and Celestial Gate. Researches Blink.', cost: { m: 150 }, time: 36, hp: 550, sh: 550, armor: 1, size: 3, sight: 9, req: ['gateway'], research: ['ast_blink', 'ast_dash'], hk: 'Y' },
    construct_foundry: { name: 'Construct Foundry', desc: 'Assembles robotic war constructs.', cost: { m: 150, p: 100 }, time: 46, hp: 450, sh: 450, armor: 1, size: 3, sight: 9, req: ['resonance_core'], produce: ['aegis_walker', 'lancer', 'seer'], research: ['ast_lance'], hk: 'R' },
    celestial_gate: { name: 'Celestial Gate', desc: 'Summons starships.', cost: { m: 150, p: 150 }, time: 43, hp: 600, sh: 600, armor: 1, size: 3, sight: 9, req: ['resonance_core'], produce: ['lightwing', 'prism_ray', 'sovereign'], research: ['ast_air_weapons', 'ast_air_armor'], hk: 'S' },
    psionic_archive: { name: 'Psionic Archive', desc: 'Unlocks Psions and Lancer Colossi. Researches Psi Tempest.', cost: { m: 150, p: 200 }, time: 36, hp: 500, sh: 500, armor: 1, size: 3, sight: 9, req: ['resonance_core'], research: ['ast_tempest'], hk: 'T' },
    astral_beacon: { name: 'Astral Beacon', desc: 'Exotic resonance spire. Unlocks Sovereigns and the Time Oracle.', cost: { m: 300, p: 200, e: 75 }, time: 57, hp: 500, sh: 500, armor: 1, size: 3, sight: 9, req: ['celestial_gate'], research: ['ast_flux'], hk: 'B' },
  },

  upgrades: {
    ast_ground_weapons: { name: 'Ground Weapons', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 50, p: 50 }, time: 70, desc: '+1 ground weapon damage per level.' },
    ast_ground_armor: { name: 'Ground Armour', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 50, p: 50 }, time: 70, desc: '+1 ground armour per level.' },
    ast_shields: { name: 'Shield Matrix', levels: 3, cost: { m: 150, p: 150 }, costInc: { m: 75, p: 75 }, time: 70, desc: '+1 shield armour for all units and structures per level.' },
    ast_air_weapons: { name: 'Air Weapons', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 75, p: 75 }, time: 70, desc: '+1 air weapon damage per level.' },
    ast_air_armor: { name: 'Air Armour', levels: 3, cost: { m: 150, p: 150 }, costInc: { m: 75, p: 75 }, time: 70, desc: '+1 air armour per level.' },
    ast_warp: { name: 'Warp Matrix', cost: { m: 50, p: 50 }, time: 50, desc: 'Gateways summon 30% faster and units materialise at the rally point if it is powered.' },
    ast_blink: { name: 'Blink', cost: { m: 150, p: 150 }, time: 60, desc: 'Phase Striders can teleport short distances.' },
    ast_dash: { name: 'Psionic Dash', cost: { m: 100, p: 100 }, time: 50, desc: 'Blademasters dash at their targets and move 25% faster.' },
    ast_tempest: { name: 'Psi Tempest', cost: { m: 200, p: 200 }, time: 60, desc: 'Psions can unleash Psi Tempest.' },
    ast_lance: { name: 'Extended Lances', cost: { m: 150, p: 150 }, time: 60, desc: 'Lancer Colossi gain +2 range.' },
    ast_flux: { name: 'Flux Vanes', cost: { m: 150, p: 150, e: 50 }, time: 60, desc: 'Starships move 20% faster.' },
  },
};
