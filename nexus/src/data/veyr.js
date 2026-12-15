// THE VEYR COLLECTIVE — evolving biological swarm.
// Mechanics: Gatherers mutate into structures (consumed); structures must grow on
// Biomass (creep) which spreads from Hives and Biomass Nodes; units hatch from Larva
// produced by Hives; units morph into advanced strains; everything regenerates;
// burrowing; Vesicles (flying) provide supply.

export default {
  id: 'veyr',
  name: 'The Veyr Collective',
  short: 'Veyr',
  tagline: 'Adapt. Consume. Multiply.',
  desc: 'A hive-minded organic swarm. Living structures spread biomass, larva hatch cheap creatures in great numbers and strains mutate into deadlier forms.',
  strengths: ['Fast, cheap mass production', 'Regeneration & burrowing', 'Mutation flexibility'],
  weaknesses: ['Fragile individual units', 'Must build on biomass', 'Workers consumed by building'],
  build: 'consume',
  hq: 'hive', worker: 'drone', supply: 'vesicle', extractor: 'extractor',
  startUnits: { drone: 6, vesicle: 1 },
  regen: 0.6,

  units: {
    drone: {
      name: 'Gatherer', role: 'Worker', desc: 'Harvests resources. Mutates into structures (the Gatherer is consumed).',
      cost: { m: 50 }, supply: 1, time: 12, hp: 40, armor: 0, speed: 3.6, r: 0.42, attrs: ['light', 'bio'], sight: 8,
      weapons: [{ n: 'Claws', d: 5, rng: 0.2, cd: 1.5, tg: 'g', fx: 'melee' }], worker: true, larva: true, hk: 'D', anim: 'beast', abil: ['burrow'],
    },
    vesicle: {
      name: 'Vesicle', role: 'Supply / detector', desc: 'Floating gas-sac organism. Provides 8 supply and detects cloaked units.',
      cost: { m: 100 }, supply: 0, provides: 8, time: 18, hp: 200, armor: 0, speed: 1.6, r: 0.9, air: true, attrs: ['armored', 'bio'], sight: 11,
      weapons: [], larva: true, detector: 9, hk: 'V', anim: 'floater', flyH: 6.5, upg: { a: 'veyr_flyer_carapace' },
    },
    swarmling: {
      name: 'Swarmling', role: 'Swarm melee', desc: 'Fast, cheap melee creature. Hatches in pairs. Can mutate into a Bloater.',
      cost: { m: 50 }, supply: 0.5, pair: true, time: 17, hp: 35, armor: 0, speed: 4.1, r: 0.33, attrs: ['light', 'bio'], sight: 8,
      weapons: [{ n: 'Talons', d: 5, rng: 0.1, cd: 0.5, tg: 'g', fx: 'melee' }], larva: true, req: ['spawning_pit'], hk: 'Z', anim: 'beast', abil: ['burrow', 'morph_bloater'],
      upg: { w: 'veyr_melee', a: 'veyr_carapace' },
    },
    bloater: {
      name: 'Bloater', role: 'Suicide splash', desc: 'Volatile acid sac. Detonates on contact, dealing massive splash damage, especially to light units and structures.',
      cost: { m: 25, p: 25 }, supply: 0.5, time: 14, hp: 30, armor: 0, speed: 3.5, r: 0.45, attrs: ['bio'], sight: 8,
      weapons: [{ n: 'Acid Burst', d: 16, b: { light: 19, structure: 64 }, rng: 0.25, cd: 1, tg: 'g', fx: 'explode', splash: 2.2, suicide: true }], morphFrom: 'swarmling', req: ['spawning_pit'], hk: 'B', anim: 'beast', abil: ['burrow'],
      upg: { w: 'veyr_melee', a: 'veyr_carapace' },
    },
    spitter: {
      name: 'Spitter', role: 'Ranged strain', desc: 'Launches needle spines at ground and air targets. Can mutate into a Lurker.',
      cost: { m: 100, p: 50 }, supply: 2, time: 24, hp: 90, armor: 0, speed: 3.15, r: 0.5, attrs: ['light', 'bio'], sight: 9,
      weapons: [{ n: 'Needle Spines', d: 12, rng: 5, cd: 0.59, tg: 'ga', fx: 'spine' }], larva: true, req: ['spitter_den'], hk: 'S', anim: 'beast', abil: ['burrow', 'morph_lurker'],
      upg: { w: 'veyr_missile', a: 'veyr_carapace' },
    },
    lurker: {
      name: 'Lurker', role: 'Burrowed ambusher', desc: 'Attacks only while burrowed, sending spine eruptions that pierce everything in a line.',
      cost: { m: 50, p: 100 }, supply: 3, time: 25, hp: 190, armor: 1, speed: 4.1, r: 0.7, attrs: ['armored', 'bio'], sight: 10,
      weapons: [{ n: 'Spine Eruption', d: 20, b: { armored: 10 }, rng: 8, cd: 1.43, tg: 'g', fx: 'eruption', splash: 0.6, line: true, burrowedOnly: true }], morphFrom: 'spitter', req: ['lurker_pit'], hk: 'L', anim: 'beast', abil: ['burrow'],
      upg: { w: 'veyr_missile', a: 'veyr_carapace' },
    },
    crusher: {
      name: 'Carapace Crusher', role: 'Armoured brute', desc: 'Durable heavily-plated beast that smashes enemies in a small area.',
      cost: { m: 125, p: 75 }, supply: 3, time: 27, hp: 260, armor: 2, speed: 3.5, r: 0.85, attrs: ['armored', 'bio'], sight: 9,
      weapons: [{ n: 'Crushing Mandibles', d: 18, b: { armored: 6 }, rng: 0.4, cd: 1.2, tg: 'g', fx: 'melee', splash: 0.8 }], larva: true, req: ['crusher_warren'], hk: 'C', anim: 'beast', abil: ['burrow'],
      upg: { w: 'veyr_melee', a: 'veyr_carapace' },
    },
    matriarch: {
      name: 'Matriarch', role: 'Hive guardian', desc: 'Defends the Hive. Transfusion heals allies; plants Biomass Nodes to spread creep.',
      cost: { m: 150 }, supply: 2, time: 36, hp: 175, armor: 1, energy: 200, speed: 2.4, r: 0.75, attrs: ['bio', 'psionic'], sight: 9,
      weapons: [{ n: 'Acid Spit', d: 8, rng: 5, cd: 0.71, tg: 'g', fx: 'acid' }, { n: 'Talon Volley', d: 9, rng: 7, cd: 0.71, tg: 'a', fx: 'spine' }], at: 'hive', req: ['spawning_pit'], hk: 'Q', anim: 'beast', abil: ['transfuse', 'creep_node'],
      upg: { w: 'veyr_missile', a: 'veyr_carapace' },
    },
    plaguebearer: {
      name: 'Plaguebearer', role: 'Spellcaster', desc: 'Psionic parasite host. Fungal Bloom roots and damages enemies in an area.',
      cost: { m: 100, p: 150 }, supply: 2, time: 36, hp: 90, armor: 0, energy: 200, speed: 3.15, r: 0.6, attrs: ['armored', 'bio', 'psionic'], sight: 10,
      weapons: [], larva: true, req: ['plague_pit'], hk: 'F', anim: 'beast', abil: ['fungal', 'burrow'],
      upg: { a: 'veyr_carapace' },
    },
    wyvern: {
      name: 'Wyvern', role: 'Harasser flyer', desc: 'Fast flyer. Its glaive bounces to hit up to three targets.',
      cost: { m: 100, p: 100 }, supply: 2, time: 24, hp: 120, armor: 0, speed: 5.0, r: 0.6, air: true, attrs: ['light', 'bio'], sight: 11,
      weapons: [{ n: 'Bone Glaive', d: 9, rng: 3, cd: 1.1, tg: 'ga', fx: 'glaive', bounce: 3 }], larva: true, req: ['spire'], hk: 'W', anim: 'flyer', flyH: 5,
      upg: { w: 'veyr_flyer_attacks', a: 'veyr_flyer_carapace' },
    },
    devourer: {
      name: 'Devourer', role: 'Anti-capital flyer', desc: 'Heavy flyer specialised against massive air units. Can mutate into a Leviathan.',
      cost: { m: 150, p: 100 }, supply: 2, time: 29, hp: 200, armor: 2, speed: 4.0, r: 0.8, air: true, attrs: ['armored', 'bio'], sight: 10,
      weapons: [{ n: 'Corrosive Spray', d: 14, b: { massive: 6 }, rng: 6, cd: 1.36, tg: 'a', fx: 'acid' }], larva: true, req: ['spire'], hk: 'E', anim: 'flyer', flyH: 6, abil: ['morph_leviathan'],
      upg: { w: 'veyr_flyer_attacks', a: 'veyr_flyer_carapace' },
    },
    leviathan: {
      name: 'Leviathan', role: 'Siege flyer', desc: 'Colossal flyer that bombards ground targets from long range with brood sacs.',
      cost: { m: 150, p: 150, e: 50 }, supply: 4, time: 34, hp: 300, armor: 1, speed: 1.9, r: 1.3, air: true, attrs: ['armored', 'bio', 'massive'], sight: 12,
      weapons: [{ n: 'Brood Sacs', d: 22, rng: 10, cd: 1.6, tg: 'g', fx: 'brood', splash: 1.2 }], morphFrom: 'devourer', req: ['mutation_cradle'], hk: 'L', anim: 'flyer', flyH: 7,
      upg: { w: 'veyr_flyer_attacks', a: 'veyr_flyer_carapace' },
    },
    behemoth: {
      name: 'Behemoth', role: 'Ultimate beast', desc: 'Towering monster with scything blades that cleave entire squads. Armoured and massive.',
      cost: { m: 275, p: 200, e: 50 }, supply: 6, time: 39, hp: 500, armor: 2, speed: 4.1, r: 1.3, attrs: ['armored', 'bio', 'massive'], sight: 10,
      weapons: [{ n: 'Kaiser Scythes', d: 35, rng: 1, cd: 0.86, tg: 'g', fx: 'melee', splash: 1.6 }], larva: true, req: ['mutation_cradle'], hk: 'U', anim: 'beast',
      upg: { w: 'veyr_melee', a: 'veyr_carapace' },
    },
    egg: { name: 'Egg', role: 'Cocoon', desc: 'A developing organism.', hp: 200, armor: 10, speed: 0, r: 0.5, attrs: ['bio'], sight: 4, weapons: [], internal: true, anim: 'egg' },
    broodling: { name: 'Broodling', role: 'Timed life', desc: 'Short-lived spawn.', hp: 20, armor: 0, speed: 4, r: 0.3, attrs: ['light', 'bio'], sight: 6, weapons: [{ n: 'Bite', d: 4, rng: 0.1, cd: 0.7, tg: 'g', fx: 'melee' }], internal: true, life: 6, anim: 'beast', supply: 0 },
  },

  buildings: {
    hive: {
      name: 'Hive', desc: 'Heart of the swarm. Spawns Larva, receives resources and spreads Biomass.', cost: { m: 300 }, time: 71, hp: 1500, armor: 1, size: 5, sight: 11,
      provides: 6, hq: true, larva: true, creep: 12, produce: ['matriarch'], research: ['veyr_burrow', 'veyr_vesicle_speed'], noCreep: true, hk: 'H',
    },
    extractor: { name: 'Extractor', desc: 'Mutated on a plasma vent to harvest plasma.', cost: { m: 25 }, time: 21, hp: 500, armor: 1, size: 3, sight: 8, extractor: true, noCreep: true, hk: 'E' },
    spawning_pit: {
      name: 'Spawning Pit', desc: 'Unlocks Swarmlings, Matriarchs and defensive structures.', cost: { m: 200 }, time: 46, hp: 1000, armor: 1, size: 3, sight: 9,
      req: ['hive'], research: ['veyr_metabolic', 'veyr_adrenal'], hk: 'P',
    },
    evolution_chamber: {
      name: 'Evolution Chamber', desc: 'Researches ground strain upgrades.', cost: { m: 75 }, time: 25, hp: 750, armor: 1, size: 3, sight: 9,
      req: ['hive'], research: ['veyr_melee', 'veyr_missile', 'veyr_carapace'], hk: 'V',
    },
    spine_crawler: {
      name: 'Spine Crawler', desc: 'Defensive organism. Impales ground targets.', cost: { m: 100 }, time: 36, hp: 300, armor: 2, size: 2, sight: 11, req: ['spawning_pit'], hk: 'C',
      weapons: [{ n: 'Impaler Tentacle', d: 25, b: { armored: 5 }, rng: 7, cd: 1.32, tg: 'g', fx: 'eruption' }],
    },
    spore_tower: {
      name: 'Spore Tower', desc: 'Anti-air defense organism. Detects cloaked units.', cost: { m: 75 }, time: 21, hp: 400, armor: 1, size: 2, sight: 11, req: ['spawning_pit'], detector: 11, hk: 'T',
      weapons: [{ n: 'Acid Spores', d: 15, b: { bio: 15 }, rng: 7, cd: 0.61, tg: 'a', fx: 'spine' }],
    },
    spitter_den: { name: 'Spitter Den', desc: 'Unlocks Spitters.', cost: { m: 100, p: 100 }, time: 29, hp: 850, armor: 1, size: 3, sight: 9, req: ['spawning_pit'], research: ['veyr_grooved'], hk: 'S' },
    crusher_warren: { name: 'Crusher Warren', desc: 'Unlocks Carapace Crushers.', cost: { m: 150, p: 100 }, time: 36, hp: 850, armor: 1, size: 3, sight: 9, req: ['spawning_pit'], research: ['veyr_chitin'], hk: 'R' },
    lurker_pit: { name: 'Lurker Pit', desc: 'Unlocks the Lurker mutation.', cost: { m: 100, p: 150 }, time: 46, hp: 850, armor: 1, size: 3, sight: 9, req: ['spitter_den'], hk: 'L' },
    spire: { name: 'Spire', desc: 'Unlocks flying strains and flyer upgrades.', cost: { m: 200, p: 200 }, time: 50, hp: 850, armor: 1, size: 2, sight: 9, req: ['spitter_den'], research: ['veyr_flyer_attacks', 'veyr_flyer_carapace'], hk: 'I' },
    plague_pit: { name: 'Plague Pit', desc: 'Unlocks Plaguebearers.', cost: { m: 100, p: 100 }, time: 36, hp: 850, armor: 1, size: 3, sight: 9, req: ['spitter_den'], hk: 'F' },
    mutation_cradle: { name: 'Mutation Cradle', desc: 'Exotic-energy womb. Unlocks Behemoths and Leviathans.', cost: { m: 150, p: 200, e: 50 }, time: 57, hp: 850, armor: 1, size: 3, sight: 9, req: ['spire', 'plague_pit'], research: ['veyr_behemoth_armor'], hk: 'M' },
    creep_node: { name: 'Biomass Node', desc: 'Spreads Biomass.', cost: {}, time: 11, hp: 50, armor: 0, size: 1, sight: 10, creep: 9, internal: true, cloaked: true },
  },

  upgrades: {
    veyr_melee: { name: 'Melee Strains', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 50, p: 50 }, time: 60, desc: '+1 melee damage per level (+2 for Behemoth).' },
    veyr_missile: { name: 'Missile Strains', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 50, p: 50 }, time: 60, desc: '+1 ranged damage per level.' },
    veyr_carapace: { name: 'Ground Carapace', levels: 3, cost: { m: 150, p: 150 }, costInc: { m: 75, p: 75 }, time: 60, desc: '+1 ground armour per level.' },
    veyr_flyer_attacks: { name: 'Flyer Attacks', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 75, p: 75 }, time: 70, desc: '+1 flyer damage per level.' },
    veyr_flyer_carapace: { name: 'Flyer Carapace', levels: 3, cost: { m: 150, p: 150 }, costInc: { m: 75, p: 75 }, time: 70, desc: '+1 flyer armour per level.' },
    veyr_metabolic: { name: 'Metabolic Surge', cost: { m: 100, p: 100 }, time: 50, desc: 'Swarmlings move 60% faster.' },
    veyr_adrenal: { name: 'Adrenal Glands', cost: { m: 200, p: 200 }, time: 60, req: ['mutation_cradle'], desc: 'Swarmlings attack 40% faster.' },
    veyr_burrow: { name: 'Burrow', cost: { m: 100, p: 100 }, time: 40, desc: 'Ground strains can burrow underground, becoming hidden and regenerating rapidly.' },
    veyr_vesicle_speed: { name: 'Pneumatised Sacs', cost: { m: 100, p: 100 }, time: 40, desc: 'Vesicles move 150% faster.' },
    veyr_grooved: { name: 'Grooved Spines', cost: { m: 100, p: 100 }, time: 50, desc: 'Spitters gain +1 range.' },
    veyr_chitin: { name: 'Chitinous Plating', cost: { m: 150, p: 150 }, time: 55, desc: 'Carapace Crushers gain +2 armour.' },
    veyr_behemoth_armor: { name: 'Anabolic Carapace', cost: { m: 150, p: 150, e: 50 }, time: 60, desc: 'Behemoths gain +2 armour.' },
  },
};
