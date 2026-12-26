// THE ASHEN HORDE — nomad war-clans from a shattered volcanic world.
// Mechanics: Plunder (every enemy kill pays 25% of its cost straight into your
// treasury); Bloodrage (units below half health attack 35% faster); Thralls build on
// site like Dominion engineers; cheap, very fast raiders and suicide blastcarts.

export default {
  id: 'ashen',
  name: 'The Ashen Horde',
  short: 'Ashen',
  tagline: 'Burn the sky. Take what remains.',
  desc: 'Clans of fire-scarred nomads who fled the death of their sun aboard stolen arks. They live by raiding, and every victory feeds the next war.',
  strengths: ['Plunder: kills pay resources', 'Bloodrage: wounded units hit faster', 'Fastest raiders in the galaxy'],
  weaknesses: ['Fragile units', 'Weak static defense', 'Struggles in long sieges'],
  build: 'stay',
  hq: 'war_camp', worker: 'thrall', supply: 'war_tent', extractor: 'furnace',
  startUnits: { thrall: 6 },
  plunder: 0.25,
  rage: { below: 0.5, mult: 1.35 },
  fxKind: 'mech', color: 0xff6a2a,
  mechanic: 'Plunder & Bloodrage',

  units: {
    thrall: {
      name: 'Thrall', role: 'Worker', desc: 'Bonded labourer. Gathers resources and raises structures (must stay on site).',
      cost: { m: 50 }, supply: 1, time: 12, hp: 50, armor: 0, speed: 3.7, r: 0.42, attrs: ['light', 'bio'], sight: 8,
      weapons: [{ n: 'Hooked Pick', d: 5, rng: 0.2, cd: 1.5, tg: 'g', fx: 'melee' }], worker: true, at: 'war_camp', hk: 'T', anim: 'infantry',
    },
    slinger: {
      name: 'Slinger', role: 'Skirmisher', desc: 'Scrap-launcher infantry. Cheap, fast to train, hits ground and air.',
      cost: { m: 50 }, supply: 1, time: 15, hp: 45, armor: 0, speed: 3.3, r: 0.4, attrs: ['light', 'bio'], sight: 9,
      weapons: [{ n: 'Scrap Launcher', d: 6, rng: 5.5, cd: 0.75, tg: 'ga', fx: 'bullet' }], at: 'muster_hall', hk: 'S', anim: 'infantry',
      upg: { w: 'ash_ranged', a: 'ash_hides' },
    },
    raider: {
      name: 'Dune Raider', role: 'Fast raider', desc: 'Jet-bike outrider swinging a chain flail. The fastest ground unit in the galaxy.',
      cost: { m: 75 }, supply: 1, time: 16, hp: 70, armor: 0, speed: 5.2, r: 0.55, attrs: ['light', 'mech'], sight: 10,
      weapons: [{ n: 'Chain Flail', d: 8, b: { light: 4 }, rng: 0.3, cd: 0.9, tg: 'g', fx: 'melee' }], at: 'muster_hall', hk: 'R', anim: 'vehicle',
      upg: { w: 'ash_melee', a: 'ash_hides' },
    },
    berserker: {
      name: 'Berserker', role: 'Shock infantry', desc: 'Armoured cleaver-warrior. Blood Frenzy grants a burst of speed and fury.',
      cost: { m: 100, p: 25 }, supply: 2, time: 20, hp: 140, armor: 1, speed: 3.4, r: 0.55, attrs: ['armored', 'bio'], sight: 9,
      weapons: [{ n: 'Twin Cleavers', d: 12, b: { armored: 4 }, rng: 0.3, cd: 0.9, tg: 'g', fx: 'melee' }], abil: ['ash_frenzy'], at: 'muster_hall', req: ['bonfire_forge'], hk: 'B', anim: 'infantry',
      upg: { w: 'ash_melee', a: 'ash_hides' },
    },
    firebrand: {
      name: 'Firebrand', role: 'Flame infantry', desc: 'Pitch-thrower zealot. Burns clumps of light units.',
      cost: { m: 75, p: 50 }, supply: 2, time: 22, hp: 90, armor: 0, speed: 3.1, r: 0.48, attrs: ['light', 'bio'], sight: 9,
      weapons: [{ n: 'Pitch Thrower', d: 7, b: { light: 5 }, rng: 3.5, cd: 1.2, tg: 'g', fx: 'flame', splash: 1.2, line: true }], at: 'muster_hall', req: ['bonfire_forge'], hk: 'F', anim: 'infantry',
      upg: { w: 'ash_ranged', a: 'ash_hides' },
    },
    shaman: {
      name: 'Ash Shaman', role: 'Support caster', desc: 'Fire-priest who heals the clan and binds foes with Ash Snare.',
      cost: { m: 50, p: 100 }, supply: 2, time: 26, hp: 80, armor: 0, energy: 200, speed: 3.1, r: 0.45, attrs: ['light', 'bio', 'psionic'], sight: 10,
      weapons: [{ n: 'Cinder Bolt', d: 5, rng: 6, cd: 1.2, tg: 'ga', fx: 'plasma', col: 0xff6a2a }], abil: ['heal', 'ash_snare'], healer: { rate: 8, range: 4, cost: 1 / 4 }, at: 'muster_hall', req: ['ash_totem'], hk: 'A', anim: 'infantry',
      upg: { w: 'ash_ranged', a: 'ash_hides' },
    },
    blastcart: {
      name: 'Blastcart', role: 'Suicide charge', desc: 'Rolling powder keg. Detonates on contact, devastating structures and armour.',
      cost: { m: 50, p: 25 }, supply: 1, time: 14, hp: 40, armor: 0, speed: 4.4, r: 0.5, attrs: ['light', 'mech'], sight: 8,
      weapons: [{ n: 'Powder Keg', d: 20, b: { armored: 10, structure: 50 }, rng: 0.25, cd: 1, tg: 'g', fx: 'explode', splash: 2.2, suicide: true }], at: 'siege_yard', hk: 'X', anim: 'vehicle',
      upg: { w: 'ash_melee', a: 'ash_hides' },
    },
    catapult: {
      name: 'Pyre Catapult', role: 'Artillery', desc: 'Lobs burning pitch from extreme range. Cannot fire at point-blank.',
      cost: { m: 150, p: 100 }, supply: 3, time: 32, hp: 130, armor: 0, speed: 2.8, r: 0.85, attrs: ['armored', 'mech'], sight: 11,
      weapons: [{ n: 'Burning Pitch', d: 30, b: { structure: 20 }, rng: 11, min: 3, cd: 2.6, tg: 'g', fx: 'artillery', splash: 1.5, ff: true }], at: 'siege_yard', hk: 'C', anim: 'vehicle',
      upg: { w: 'ash_ranged', a: 'ash_hides' },
    },
    magmaw: {
      name: 'Magmaw', role: 'War beast', desc: 'A lava-blooded behemoth ridden into battle. Its maw bites with splash damage.',
      cost: { m: 275, p: 175 }, supply: 6, time: 42, hp: 500, armor: 2, speed: 3.0, r: 1.2, attrs: ['armored', 'bio', 'massive'], sight: 10,
      weapons: [{ n: 'Molten Maw', d: 30, b: { armored: 10 }, rng: 1.0, cd: 1.5, tg: 'g', fx: 'melee', splash: 1.0 }], abil: ['overcharge'], at: 'siege_yard', req: ['ash_totem'], hk: 'M', anim: 'beast',
      upg: { w: 'ash_melee', a: 'ash_hides' },
    },
    skyraider: {
      name: 'Sky Raider', role: 'Gunship', desc: 'Scrap glider armed with harpoon guns. Hits air and ground.',
      cost: { m: 100, p: 50 }, supply: 2, time: 24, hp: 100, armor: 0, speed: 5.0, r: 0.6, air: true, attrs: ['light', 'mech'], sight: 10,
      weapons: [{ n: 'Harpoon Guns', d: 8, rng: 5, cd: 0.9, tg: 'ga', fx: 'bullet' }], at: 'aerie', hk: 'G', anim: 'air', flyH: 5.5,
      upg: { w: 'ash_air', a: 'ash_hides' },
    },
    firedrake: {
      name: 'Firedrake', role: 'Fire breather', desc: 'Tamed volcanic drake. Sweeps fire across ground armies.',
      cost: { m: 200, p: 150 }, supply: 4, time: 38, hp: 220, armor: 1, speed: 3.6, r: 1.0, air: true, attrs: ['armored', 'bio'], sight: 10,
      weapons: [{ n: 'Dragonfire', d: 14, b: { light: 6 }, rng: 4.5, cd: 1.4, tg: 'g', fx: 'flame', splash: 1.4, line: true }], at: 'aerie', req: ['ash_totem'], hk: 'D', anim: 'flyer', flyH: 6,
      upg: { w: 'ash_air', a: 'ash_hides' },
    },
    warlord: {
      name: 'Warlord', role: 'Hero', desc: 'Clan chieftain. Plants a War Banner that shields nearby warriors. Only one may lead.',
      cost: { m: 300, p: 200, e: 75 }, supply: 5, time: 50, hp: 450, armor: 2, energy: 200, speed: 3.2, r: 0.8, attrs: ['armored', 'bio', 'massive'], sight: 11,
      weapons: [{ n: 'Great Axe', d: 25, b: { armored: 10 }, rng: 0.5, cd: 1.2, tg: 'g', fx: 'melee', splash: 0.9 }, { n: 'Throwing Axes', d: 12, rng: 5, cd: 1.5, tg: 'a', fx: 'bullet' }], abil: ['ash_banner'], unique: true, at: 'war_camp', req: ['ash_totem'], hk: 'W', anim: 'infantry',
      upg: { w: 'ash_melee', a: 'ash_hides' },
    },
  },

  buildings: {
    war_camp: { name: 'War Camp', desc: 'Main base. Trains Thralls and the Warlord, receives resources.', cost: { m: 400 }, time: 71, hp: 1500, armor: 1, size: 5, sight: 11, provides: 15, hq: true, produce: ['thrall', 'warlord'], hk: 'W' },
    war_tent: { name: 'War Tent', desc: 'Provides 8 supply.', cost: { m: 100 }, time: 18, hp: 350, armor: 1, size: 2, sight: 9, provides: 8, hk: 'T' },
    furnace: { name: 'Plasma Furnace', desc: 'Harvests plasma from a vent.', cost: { m: 75 }, time: 21, hp: 450, armor: 1, size: 3, sight: 8, extractor: true, hk: 'E' },
    muster_hall: { name: 'Muster Hall', desc: 'Trains clan warriors.', cost: { m: 150 }, time: 40, hp: 900, armor: 1, size: 3, sight: 9, req: ['war_camp'], produce: ['slinger', 'raider', 'berserker', 'firebrand', 'shaman'], research: ['ash_nitro'], hk: 'M' },
    bonfire_forge: { name: 'Bonfire Forge', desc: 'Researches weapons and hides. Unlocks Berserkers, Firebrands and Spike Towers.', cost: { m: 125 }, time: 30, hp: 650, armor: 1, size: 3, sight: 9, req: ['war_camp'], research: ['ash_melee', 'ash_ranged', 'ash_hides', 'ash_frenzy'], hk: 'F' },
    spike_tower: {
      name: 'Spike Tower', desc: 'Ballista tower. Hits air and ground. Detects cloaked units.', cost: { m: 100 }, time: 24, hp: 350, armor: 1, size: 2, sight: 11, req: ['bonfire_forge'], detector: 10, hk: 'S',
      weapons: [{ n: 'Ballista', d: 14, b: { armored: 6 }, rng: 7, cd: 1.0, tg: 'ga', fx: 'rocket' }],
    },
    siege_yard: { name: 'Siege Yard', desc: 'Builds war machines and tames Magmaws.', cost: { m: 150, p: 100 }, time: 46, hp: 1000, armor: 1, size: 3, sight: 9, req: ['muster_hall'], produce: ['blastcart', 'catapult', 'magmaw'], research: ['ash_pitch'], hk: 'Y' },
    aerie: { name: 'Aerie', desc: 'Launches gliders and breeds Firedrakes.', cost: { m: 150, p: 100 }, time: 46, hp: 900, armor: 1, size: 3, sight: 10, req: ['muster_hall'], produce: ['skyraider', 'firedrake'], research: ['ash_air', 'ash_wings'], hk: 'A' },
    ash_totem: { name: 'Ash Totem', desc: 'Sacred pyre. Unlocks Shamans, Magmaws, Firedrakes and the Warlord.', cost: { m: 150, p: 150 }, time: 45, hp: 700, armor: 1, size: 3, sight: 10, req: ['siege_yard'], research: ['ash_plunder', 'ash_snare', 'ash_firestorm'], hk: 'O' },
  },

  upgrades: {
    ash_melee: { name: 'Melee Weapons', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 50, p: 50 }, time: 65, desc: '+1 melee damage per level.' },
    ash_ranged: { name: 'Ranged Weapons', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 50, p: 50 }, time: 65, desc: '+1 ranged damage per level.' },
    ash_hides: { name: 'Tempered Hides', levels: 3, cost: { m: 125, p: 125 }, costInc: { m: 50, p: 50 }, time: 70, desc: '+1 armour per level for all units.' },
    ash_air: { name: 'Glider Weapons', levels: 2, cost: { m: 100, p: 100 }, costInc: { m: 75, p: 75 }, time: 70, desc: '+1 air weapon damage per level.' },
    ash_nitro: { name: 'Nitro Burners', cost: { m: 100, p: 100 }, time: 50, desc: 'Dune Raiders and Blastcarts move 35% faster.', eff: { keys: ['raider', 'blastcart'], speed: 1.35 } },
    ash_frenzy: { name: 'Blood Frenzy', cost: { m: 100, p: 100 }, time: 60, desc: 'Berserkers can enter a Blood Frenzy.' },
    ash_pitch: { name: 'Long Arms', cost: { m: 150, p: 150 }, time: 60, desc: 'Pyre Catapults gain +2 range.', eff: { keys: ['catapult'], range: 2 } },
    ash_plunder: { name: 'Plunder Rites', cost: { m: 150, p: 150 }, time: 60, desc: 'Plunder from kills increased from 25% to 40%.', eff: { plunder: 0.15 } },
    ash_snare: { name: 'Ash Snare', cost: { m: 150, p: 150 }, time: 60, desc: 'Shamans can cast Ash Snare.' },
    ash_firestorm: { name: 'Firestorm Oil', cost: { m: 150, p: 150 }, time: 60, desc: 'Firebrands and Firedrakes deal +4 damage.', eff: { keys: ['firebrand', 'firedrake'], dmg: 4 } },
    ash_wings: { name: 'Thermal Riders', cost: { m: 100, p: 100 }, time: 50, desc: 'Air units move 25% faster.', eff: { air: true, speed: 1.25 } },
  },

  ai: {
    plan: [
      { k: 'war_tent', n: 1, w: 10 }, { k: 'muster_hall', n: 1, w: 11 }, { k: 'furnace', n: 1, w: 13 }, { k: 'muster_hall', n: 2, w: 15 },
      { k: '$expand', n: 2 }, { k: 'bonfire_forge', n: 1, t: 190 }, { k: 'furnace', n: 2, t: 220 }, { k: 'siege_yard', n: 1, t: 260 },
      { k: 'muster_hall', n: 3, t: 300 }, { k: 'furnace', n: 3, t: 380 }, { k: 'aerie', n: 1, t: 420 }, { k: 'ash_totem', n: 1, t: 460 },
      { k: '$expand', n: 3, t: 480 }, { k: 'siege_yard', n: 2, t: 560 }, { k: 'furnace', n: 4, t: 560 }, { k: 'aerie', n: 2, t: 700 }, { k: '$expand', n: 4, t: 760 },
    ],
    research: ['ash_nitro', 'ash_melee', 'ash_ranged', 'ash_frenzy', 'ash_hides', 'ash_pitch', 'ash_plunder', 'ash_firestorm', 'ash_air', 'ash_snare', 'ash_wings'],
    roster: { slinger: 3, raider: 2.4, berserker: 2, firebrand: 1.2, shaman: 0.5, blastcart: 0.8, catapult: 1.2, magmaw: 1.4, skyraider: 1, firedrake: 1, warlord: 0.5 },
    defense: ['spike_tower'],
    extra: [['muster_hall', 6], ['siege_yard', 3], ['aerie', 2]],
    waves: [['slinger', 1], ['raider', 1], ['berserker', 2], ['firebrand', 3], ['blastcart', 4], ['catapult', 6], ['skyraider', 5], ['magmaw', 8], ['firedrake', 8], ['warlord', 12]],
  },
};
