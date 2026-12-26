// Ability definitions. Behaviour lives in sim/abilities.js.
// target: 'none' (instant), 'toggle', 'point', 'unit', 'passive'
export const ABILITIES = {
  stim: { name: 'Stim Injectors', hk: 'T', target: 'none', res: 'dom_stim', cd: 1, hpCost: 10, desc: '+50% attack and movement speed for 10 seconds. Costs 10 health (20 for Breachers).', icon: 'stim' },
  heal: { name: 'Heal', target: 'passive', desc: 'Automatically heals nearby biological units.', icon: 'heal' },
  cloak: { name: 'Cloak', hk: 'C', target: 'toggle', res: 'dom_cloak', energy: 25, desc: 'Become invisible to enemies without detection. Drains energy.', icon: 'cloak' },
  nuke: { name: 'Tactical Nuke', hk: 'N', target: 'point', range: 12, needNuke: true, desc: 'Guide a tactical nuclear strike (requires an armed Nuclear Silo). 14s channel; 300 damage (+200 vs structures) in a large radius.', icon: 'nuke' },
  siege: { name: 'Siege Mode', hk: 'E', target: 'toggle', mode: 'siege', time: 2.7, desc: 'Deploy into siege mode: range 13 splash artillery, cannot move.', icon: 'siege' },
  transform: { name: 'Transform', hk: 'E', target: 'toggle', mode: 'ground', time: 2.2, desc: 'Switch between fighter (anti-air) and assault walker (anti-ground) modes.', icon: 'transform' },
  sunfire: { name: 'Sunfire Cannon', hk: 'Y', target: 'unit', range: 10, res: 'dom_sunfire', cd: 60, damage: 240, channel: 2, desc: 'Charges for 2s and fires a devastating blast dealing 240 damage.', icon: 'sunfire' },
  repair: { name: 'Repair', hk: 'R', target: 'unit', desc: 'Repair a mechanical unit or structure. Costs resources.', icon: 'repair' },
  scan: { name: 'Scanner Sweep', hk: 'X', target: 'point', energy: 50, range: 999, radius: 13, duration: 12, desc: 'Reveals and detects a target area for 12 seconds.', icon: 'scan' },

  burrow: { name: 'Burrow', hk: 'R', target: 'toggle', res: 'veyr_burrow', time: 1, desc: 'Burrow underground: hidden from enemies without detection, regenerates 5x faster. (Lurkers can only attack while burrowed; they burrow without research.)', icon: 'burrow' },
  morph_bloater: { name: 'Mutate: Bloater', hk: 'B', target: 'morph', into: 'bloater', desc: 'Mutate into a Bloater.', icon: 'morph' },
  morph_lurker: { name: 'Mutate: Lurker', hk: 'L', target: 'morph', into: 'lurker', desc: 'Mutate into a Lurker.', icon: 'morph' },
  morph_leviathan: { name: 'Mutate: Leviathan', hk: 'L', target: 'morph', into: 'leviathan', desc: 'Mutate into a Leviathan.', icon: 'morph' },
  transfuse: { name: 'Transfusion', hk: 'T', target: 'unit', energy: 50, range: 7, desc: 'Instantly restores 75 health plus 50 over 7 seconds to a friendly unit or structure.', icon: 'heal' },
  creep_node: { name: 'Biomass Node', hk: 'C', target: 'point', energy: 25, range: 6, desc: 'Plants a hidden Biomass Node that spreads biomass. Must be placed on biomass.', icon: 'creep' },
  fungal: { name: 'Fungal Bloom', hk: 'F', target: 'point', energy: 75, range: 10, radius: 2.4, desc: 'Roots enemies in the area and deals 30 damage over 3 seconds.', icon: 'fungal' },

  blink: { name: 'Blink', hk: 'B', target: 'point', res: 'ast_blink', cd: 7, range: 8, desc: 'Teleport to a nearby location.', icon: 'blink' },
  guardian: { name: 'Guardian Field', hk: 'G', target: 'none', energy: 75, duration: 11, radius: 4.5, desc: 'For 11s, nearby allies take 2 less damage from ranged attacks.', icon: 'guardian' },
  barrier: { name: 'Barrier', hk: 'F', target: 'point', energy: 50, range: 9, duration: 11, desc: 'Creates an impassable energy barrier for 11 seconds.', icon: 'barrier' },
  tempest: { name: 'Psi Tempest', hk: 'T', target: 'point', energy: 75, res: 'ast_tempest', range: 9, radius: 1.8, desc: 'Psionic storm dealing 80 damage over 4 seconds to all units in the area.', icon: 'storm' },
  merge: { name: 'Merge into Radiant', hk: 'R', target: 'merge', desc: 'Select two Psions to merge them into a Radiant.', icon: 'merge' },
  chrono: { name: 'Chrono Surge', hk: 'C', target: 'unit', energy: 50, range: 999, duration: 20, desc: 'Target structure works 50% faster for 20 seconds.', icon: 'chrono' },
  overcharge: { name: 'Ion Overcharge', hk: 'O', target: 'none', cd: 30, duration: 6, desc: 'Attack speed +100% for 6 seconds.', icon: 'bolt' },
  alignment: { name: 'Prismatic Alignment', hk: 'E', target: 'none', cd: 40, duration: 14, desc: '+10 damage vs armoured for 14 seconds; speed reduced.', icon: 'prism' },
  recall: { name: 'Mass Recall', hk: 'R', target: 'point', energy: 100, range: 999, radius: 6.5, desc: 'Teleports all your units in the target area to the Oracle.', icon: 'recall' },
  timewarp: { name: 'Time Warp', hk: 'W', target: 'point', energy: 100, range: 10, radius: 3.5, duration: 9, desc: 'Slows enemy movement and attack speed by 50% in an area.', icon: 'timewarp' },

  // ---- Synthara Collective (behaviour aliases via `as`)
  syn_cloak: { name: 'Phase Cloak', as: 'cloak', hk: 'C', target: 'toggle', res: 'syn_phase', energy: 25, desc: 'Phase out of visibility. Drains energy.', icon: 'cloak' },
  syn_anchor: { name: 'Anchor Mode', as: 'siege', hk: 'E', target: 'toggle', mode: 'anchor', time: 2.2, desc: 'Anchor into the ground: range 13 gauss mortar, cannot move.', icon: 'siege' },
  syn_stasis: { name: 'Stasis Field', as: 'timewarp', hk: 'W', target: 'point', energy: 100, range: 10, radius: 3.5, duration: 9, desc: 'Slows enemy movement and attack speed by 50% in an area.', icon: 'timewarp' },
  syn_boost: { name: 'Process Boost', as: 'chrono', hk: 'B', target: 'unit', energy: 50, range: 999, duration: 20, desc: 'Target structure works 50% faster for 20 seconds.', icon: 'chrono' },
  // ---- Ashen Horde
  ash_frenzy: { name: 'Blood Frenzy', as: 'stim', hk: 'F', target: 'none', res: 'ash_frenzy', cd: 1, desc: '+50% attack and movement speed for 10 seconds. Costs 10 health.', icon: 'stim' },
  ash_banner: { name: 'War Banner', as: 'guardian', hk: 'G', target: 'none', energy: 75, duration: 11, radius: 5, desc: 'For 11s, nearby allies take 2 less damage from ranged attacks.', icon: 'guardian' },
  ash_snare: { name: 'Ash Snare', as: 'fungal', hk: 'F', target: 'point', res: 'ash_snare', energy: 75, range: 9, radius: 2.4, desc: 'Roots enemies in burning ash and deals 30 damage over 3 seconds.', icon: 'fungal' },
  // ---- Verdant Grove
  vg_root: { name: 'Take Root', as: 'siege', hk: 'E', target: 'toggle', mode: 'rooted', time: 2.5, desc: 'Take root: hurl seed-bombs at range 12, cannot move.', icon: 'siege' },
  vg_bloom: { name: 'Lifebloom', as: 'transfuse', hk: 'T', target: 'unit', energy: 50, range: 7, desc: 'Instantly restores 75 health plus 50 over 7 seconds.', icon: 'heal' },
  vg_entangle: { name: 'Entangle', as: 'fungal', hk: 'F', target: 'point', res: 'vg_entangle', energy: 75, range: 9, radius: 2.4, desc: 'Roots enemies in the area and deals 30 damage over 3 seconds.', icon: 'fungal' },
  vg_sanctuary: { name: 'Sanctuary', as: 'guardian', hk: 'G', target: 'none', energy: 75, duration: 11, radius: 5, desc: 'For 11s, nearby allies take 2 less damage from ranged attacks.', icon: 'guardian' },
  vg_thicket: { name: 'Thicket Wall', as: 'barrier', hk: 'B', target: 'point', energy: 50, range: 9, duration: 11, desc: 'Grows an impassable wall of thorns for 11 seconds.', icon: 'barrier' },
};
