// THE IRON DOMINION — technologically advanced human military civilization.
// Mechanics: Engineers must stay on site to construct; Engineers repair mechanical
// units and structures; transforming vehicles (Bastion siege mode, Valkyr air/ground);
// tactical nukes from the Nuclear Silo; Scanner Sweep; strong static defense.

export default {
  id: 'dominion',
  name: 'The Iron Dominion',
  short: 'Dominion',
  tagline: 'Steel, discipline and overwhelming firepower.',
  desc: 'A militarised human civilisation of armoured infantry, transforming war machines and capital ships. Engineers build and repair; fortifications are unmatched.',
  strengths: ['Powerful static defense', 'Siege artillery & nukes', 'Repairable army'],
  weaknesses: ['Slow to expand', 'Workers locked while building', 'Low mobility'],
  build: 'stay', // builder must stay
  hq: 'command_hub', worker: 'engineer', supply: 'supply_depot', extractor: 'refinery',
  startUnits: { engineer: 6 },

  units: {
    engineer: {
      name: 'Engineer', role: 'Worker', desc: 'Gathers resources, constructs structures and repairs mechanical units and buildings.',
      cost: { m: 50 }, supply: 1, time: 12, hp: 45, armor: 0, speed: 3.6, r: 0.42, attrs: ['light', 'bio', 'mech'], sight: 8,
      weapons: [{ n: 'Fusion Torch', d: 5, rng: 0.2, cd: 1.5, tg: 'g', fx: 'melee' }], worker: true, abil: ['repair'], at: 'command_hub', hk: 'E', anim: 'infantry',
    },
    trooper: {
      name: 'Trooper', role: 'Light infantry', desc: 'Versatile rifle infantry. Hits ground and air. Stim Injectors boost speed and fire rate.',
      cost: { m: 50 }, supply: 1, time: 16, hp: 50, armor: 0, speed: 3.15, r: 0.4, attrs: ['light', 'bio'], sight: 9,
      weapons: [{ n: 'Gauss Rifle', d: 6, rng: 5, cd: 0.61, tg: 'ga', fx: 'bullet' }], abil: ['stim'], at: 'barracks', hk: 'T', anim: 'infantry',
      upg: { w: 'dom_inf_weapons', a: 'dom_inf_armor' },
    },
    breacher: {
      name: 'Breacher', role: 'Assault infantry', desc: 'Heavily armoured trooper with demolition rockets. Excellent against armoured targets.',
      cost: { m: 100, p: 25 }, supply: 2, time: 21, hp: 125, armor: 1, speed: 3.0, r: 0.55, attrs: ['armored', 'bio'], sight: 10,
      weapons: [{ n: 'Breaching Rockets', d: 10, b: { armored: 10 }, rng: 6, cd: 1.07, tg: 'g', fx: 'rocket' }], abil: ['stim'], at: 'barracks', req: ['engineering_bay'], hk: 'B', anim: 'infantry',
      upg: { w: 'dom_inf_weapons', a: 'dom_inf_armor' },
    },
    medic: {
      name: 'Field Medic', role: 'Support', desc: 'Automatically heals nearby biological units using energy.',
      cost: { m: 75, p: 50 }, supply: 1, time: 22, hp: 70, armor: 1, energy: 150, speed: 3.15, r: 0.42, attrs: ['light', 'bio'], sight: 10,
      weapons: [], abil: ['heal'], at: 'barracks', req: ['engineering_bay'], hk: 'D', anim: 'infantry', healer: { rate: 12, range: 4, cost: 1 / 4 },
      upg: { a: 'dom_inf_armor' },
    },
    spectre: {
      name: 'Spectre', role: 'Covert operative', desc: 'Long-range sniper. Can cloak and guide tactical nuclear strikes.',
      cost: { m: 150, p: 125 }, supply: 2, time: 29, hp: 100, armor: 0, energy: 200, speed: 3.2, r: 0.42, attrs: ['bio', 'psionic'], sight: 11,
      weapons: [{ n: 'Rail Sniper', d: 10, b: { light: 10 }, rng: 6, cd: 1.07, tg: 'ga', fx: 'laser', col: 0x9fe8ff }], abil: ['cloak', 'nuke'], at: 'barracks', req: ['armory'], hk: 'G', anim: 'infantry',
      upg: { w: 'dom_inf_weapons', a: 'dom_inf_armor' },
    },
    hellrunner: {
      name: 'Hellrunner', role: 'Raider', desc: 'Fast assault buggy with a flame projector. Devastating against light units.',
      cost: { m: 100 }, supply: 2, time: 21, hp: 90, armor: 0, speed: 4.9, r: 0.65, attrs: ['light', 'mech'], sight: 10,
      weapons: [{ n: 'Infernal Projector', d: 8, b: { light: 6 }, rng: 4.5, cd: 1.6, tg: 'g', fx: 'flame', splash: 1.2, line: true }], at: 'war_factory', hk: 'H', anim: 'vehicle',
      upg: { w: 'dom_veh_weapons', a: 'dom_veh_armor' },
    },
    bastion: {
      name: 'Bastion Tank', role: 'Siege tank', desc: 'Main battle tank. Transforms into siege mode for long-range splash artillery.',
      cost: { m: 150, p: 125 }, supply: 3, time: 32, hp: 175, armor: 1, speed: 3.0, r: 0.85, attrs: ['armored', 'mech'], sight: 11,
      weapons: [{ n: 'Twin Cannons', d: 15, b: { armored: 10 }, rng: 7, cd: 1.04, tg: 'g', fx: 'shell' }], abil: ['siege'], at: 'war_factory', hk: 'S', anim: 'tank',
      modes: { siege: { speed: 0, weapons: [{ n: 'Siege Artillery', d: 40, b: { armored: 30 }, rng: 13, min: 2, cd: 2.14, tg: 'g', fx: 'artillery', splash: 1.25, ff: true }] } },
      upg: { w: 'dom_veh_weapons', a: 'dom_veh_armor' },
    },
    warhound: {
      name: 'Warhound Walker', role: 'Anti-air walker', desc: 'Bipedal combat walker. Missile pods shred air units; chainguns hit ground.',
      cost: { m: 125, p: 50 }, supply: 3, time: 28, hp: 160, armor: 1, speed: 3.15, r: 0.8, attrs: ['armored', 'mech'], sight: 10,
      weapons: [{ n: 'Hellstorm Pods', d: 12, b: { light: 4 }, rng: 9, cd: 1.5, tg: 'a', fx: 'missile', splash: 0.8 }, { n: 'Chaingun', d: 10, rng: 5, cd: 1, tg: 'g', fx: 'bullet' }], at: 'war_factory', req: ['armory'], hk: 'W', anim: 'walker',
      upg: { w: 'dom_veh_weapons', a: 'dom_veh_armor' },
    },
    juggernaut: {
      name: 'Juggernaut', role: 'Heavy assault mech', desc: 'Massive tread-mech with twin plasma cannons that deal splash damage.',
      cost: { m: 300, p: 200 }, supply: 6, time: 43, hp: 400, armor: 2, speed: 2.6, r: 1.2, attrs: ['armored', 'mech', 'massive'], sight: 11,
      weapons: [{ n: 'Plasma Cannons', d: 24, b: { armored: 6 }, rng: 7, cd: 1.6, tg: 'g', fx: 'plasma', splash: 1.0 }, { n: 'Flak Battery', d: 8, rng: 7, cd: 1.2, tg: 'a', fx: 'bullet' }], at: 'war_factory', req: ['armory'], hk: 'J', anim: 'tank',
      upg: { w: 'dom_veh_weapons', a: 'dom_veh_armor' },
    },
    valkyr: {
      name: 'Valkyr', role: 'Transforming fighter', desc: 'Air superiority fighter that lands and transforms into an assault walker.',
      cost: { m: 150, p: 75 }, supply: 2, time: 30, hp: 135, armor: 0, speed: 3.85, r: 0.75, air: true, attrs: ['armored', 'mech'], sight: 10,
      weapons: [{ n: 'Lance Missiles', d: 10, b: { armored: 4 }, rng: 9, cd: 2, tg: 'a', fx: 'missile', multi: 2 }], abil: ['transform'], at: 'aerodrome', hk: 'V', anim: 'air', flyH: 6,
      modes: { ground: { air: false, speed: 3.15, weapons: [{ n: 'Twin Gatling', d: 12, b: { mech: 8 }, rng: 6, cd: 0.71, tg: 'g', fx: 'bullet' }] } },
      upg: { w: 'dom_ship_weapons', a: 'dom_veh_armor' },
    },
    raptor: {
      name: 'Raptor Gunship', role: 'Air-to-ground', desc: 'Agile gunship raining rockets onto ground targets.',
      cost: { m: 150, p: 100 }, supply: 3, time: 32, hp: 140, armor: 1, speed: 4.2, r: 0.8, air: true, attrs: ['armored', 'mech'], sight: 10,
      weapons: [{ n: 'Rocket Barrage', d: 10, b: { light: 6 }, rng: 6, cd: 1.1, tg: 'g', fx: 'rocket', multi: 2, splash: 0.6 }], at: 'aerodrome', hk: 'R', anim: 'air', flyH: 5,
      upg: { w: 'dom_ship_weapons', a: 'dom_veh_armor' },
    },
    dreadnought: {
      name: 'Dreadnought', role: 'Capital battlecruiser', desc: 'Colossal armoured battlecruiser. Unlocks the devastating Sunfire Cannon.',
      cost: { m: 400, p: 300, e: 100 }, supply: 6, time: 64, hp: 550, armor: 3, energy: 200, speed: 2.6, r: 1.6, air: true, attrs: ['armored', 'mech', 'massive'], sight: 12,
      weapons: [{ n: 'Laser Batteries', d: 8, rng: 6, cd: 0.16, tg: 'g', fx: 'laser', col: 0xffb347 }, { n: 'Flak Lasers', d: 6, rng: 6, cd: 0.16, tg: 'a', fx: 'laser', col: 0xffb347 }], abil: ['sunfire'], at: 'aerodrome', req: ['fusion_core'], hk: 'D', anim: 'air', flyH: 7.5,
      upg: { w: 'dom_ship_weapons', a: 'dom_veh_armor' },
    },
  },

  buildings: {
    command_hub: {
      name: 'Command Hub', desc: 'Main base. Trains Engineers and receives resources. Scanner Sweep reveals any area.',
      cost: { m: 400 }, time: 71, hp: 1500, armor: 1, size: 5, sight: 11, provides: 15, hq: true, energy: 200, produce: ['engineer'], abil: ['scan'], hk: 'C',
    },
    supply_depot: { name: 'Supply Depot', desc: 'Provides 8 supply.', cost: { m: 100 }, time: 21, hp: 400, armor: 1, size: 2, sight: 8, provides: 8, hk: 'S' },
    refinery: { name: 'Plasma Refinery', desc: 'Built on a plasma vent. Workers harvest plasma here.', cost: { m: 75 }, time: 21, hp: 500, armor: 1, size: 3, sight: 8, extractor: true, hk: 'R' },
    barracks: {
      name: 'Barracks', desc: 'Trains infantry. Researches Stim Injectors and Combat Shields.', cost: { m: 150 }, time: 46, hp: 1000, armor: 1, size: 3, sight: 9,
      req: ['supply_depot'], produce: ['trooper', 'breacher', 'medic', 'spectre'], research: ['dom_stim', 'dom_combat_shields', 'dom_cloak'], hk: 'B',
    },
    engineering_bay: {
      name: 'Engineering Bay', desc: 'Researches infantry upgrades and structure armour.', cost: { m: 125 }, time: 25, hp: 850, armor: 1, size: 3, sight: 9,
      req: ['command_hub'], research: ['dom_inf_weapons', 'dom_inf_armor', 'dom_hisec'], hk: 'E',
    },
    sentinel_turret: {
      name: 'Sentinel Turret', desc: 'Defensive turret. Dual autocannons hit air and ground. Detects cloaked units.', cost: { m: 125 }, time: 25, hp: 300, armor: 1, size: 2, sight: 11,
      req: ['engineering_bay'], detector: 11, hk: 'T',
      weapons: [{ n: 'Autocannons', d: 12, rng: 7, cd: 0.9, tg: 'ga', fx: 'bullet', multi: 2 }],
    },
    war_factory: {
      name: 'War Factory', desc: 'Builds combat vehicles and walkers.', cost: { m: 150, p: 100 }, time: 43, hp: 1250, armor: 1, size: 3, sight: 9,
      req: ['barracks'], produce: ['hellrunner', 'bastion', 'warhound', 'juggernaut'], research: ['dom_igniters', 'dom_siege_tech'], hk: 'F',
    },
    armory: {
      name: 'Armory', desc: 'Researches vehicle and ship upgrades. Unlocks advanced units.', cost: { m: 150, p: 100 }, time: 46, hp: 750, armor: 1, size: 3, sight: 9,
      req: ['war_factory'], research: ['dom_veh_weapons', 'dom_veh_armor', 'dom_ship_weapons'], hk: 'A',
    },
    aerodrome: {
      name: 'Aerodrome', desc: 'Builds aircraft and capital ships.', cost: { m: 150, p: 100 }, time: 36, hp: 1300, armor: 1, size: 3, sight: 9,
      req: ['war_factory'], produce: ['valkyr', 'raptor', 'dreadnought'], research: ['dom_servos'], hk: 'P',
    },
    fusion_core: {
      name: 'Fusion Core', desc: 'Exotic-energy reactor. Enables Dreadnoughts and the Sunfire Cannon.', cost: { m: 150, p: 150, e: 50 }, time: 46, hp: 750, armor: 1, size: 3, sight: 9,
      req: ['aerodrome'], research: ['dom_sunfire'], hk: 'U',
    },
    nuclear_silo: {
      name: 'Nuclear Silo', desc: 'Arms tactical nuclear warheads for Spectres to guide.', cost: { m: 100, p: 100 }, time: 30, hp: 600, armor: 1, size: 2, sight: 8,
      req: ['barracks', 'armory'], produce: ['$nuke'], hk: 'N',
    },
  },

  upgrades: {
    dom_inf_weapons: { name: 'Infantry Weapons', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 75, p: 75 }, time: 60, desc: '+1 infantry weapon damage per level.' },
    dom_inf_armor: { name: 'Infantry Plating', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 75, p: 75 }, time: 60, desc: '+1 infantry armour per level.' },
    dom_veh_weapons: { name: 'Vehicle Weapons', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 75, p: 75 }, time: 70, desc: '+1 vehicle weapon damage per level (+2 for heavy guns).' },
    dom_veh_armor: { name: 'Vehicle & Ship Plating', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 75, p: 75 }, time: 70, desc: '+1 armour for vehicles and ships per level.' },
    dom_ship_weapons: { name: 'Ship Weapons', levels: 3, cost: { m: 100, p: 100 }, costInc: { m: 75, p: 75 }, time: 70, desc: '+1 ship weapon damage per level.' },
    dom_stim: { name: 'Stim Injectors', cost: { m: 100, p: 100 }, time: 50, desc: 'Troopers and Breachers can Stim: +50% attack and move speed for 10s at the cost of health.' },
    dom_combat_shields: { name: 'Combat Shields', cost: { m: 100, p: 100 }, time: 40, desc: 'Troopers gain +15 maximum health.' },
    dom_cloak: { name: 'Personal Cloaking', cost: { m: 150, p: 150 }, time: 50, req: ['armory'], desc: 'Spectres can cloak.' },
    dom_hisec: { name: 'Hi-Sec Fortification', cost: { m: 100, p: 100 }, time: 50, desc: '+2 structure armour and +1 turret range.' },
    dom_igniters: { name: 'Infernal Igniters', cost: { m: 150, p: 150 }, time: 50, desc: 'Hellrunners deal +8 damage to light units.' },
    dom_siege_tech: { name: 'Rapid Deployment', cost: { m: 100, p: 100 }, time: 45, desc: 'Bastion Tanks and Valkyrs transform 60% faster.' },
    dom_servos: { name: 'Afterburner Servos', cost: { m: 100, p: 100 }, time: 50, desc: 'Aircraft move 20% faster.' },
    dom_sunfire: { name: 'Sunfire Cannon', cost: { m: 150, p: 150, e: 75 }, time: 60, desc: 'Dreadnoughts can fire the Sunfire Cannon (240 damage).' },
  },
};
