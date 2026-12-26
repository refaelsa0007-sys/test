# NEXUS: Galactic Ascension

A real-time strategy game for the browser, built with Three.js and Vite. It has six original factions, an eight-chapter story campaign, base building, an economy, fog of war, AI opponents at four difficulty levels, and procedural 3D models, effects and audio. The game uses no external art or sound files.

```bash
cd nexus
npm install
npm run dev        # development server
npm run build      # production build -> dist/
npm run preview    # serve the production build
npm test           # headless AI-vs-AI simulation test (node)
```

Quick-start URL parameters (useful for testing):
`?autostart=1&faction=astral&enemy=veyr&ai=hard&map=expanse&fog=0&quality=high`

## Factions

| Faction | Identity | Unique mechanics |
|---|---|---|
| **Iron Dominion** (human mechanised) | Durable, repairable, strong static defence | Engineers stay to build and can repair. Bastion tanks switch to siege mode. Valkyr fighters transform into walkers. Spectre cloak plus tactical nukes from the Nuclear Silo. Dreadnought Sunfire Cannon. Scanner Sweep. |
| **Veyr Collective** (organic swarm) | Cheap, fast and numerous | Larva/egg production at Hives. Drones are consumed to grow structures. Biomass (creep) spreads, speeds up allies and is required for building. Units regenerate, burrow and morph (Swarmling→Bloater, Spitter→Lurker, Devourer→Leviathan). Fungal bloom and transfusion. |
| **Astral Ascendancy** (psionic) | Few, expensive, shielded elites | Regenerating shields. Structures warp in without a builder but need Conduit power fields. Blink, Guardian field, Barrier, Psionic Tempest, Psion merge into Radiant, Chrono boost, Warp Gate, Oracle recall, time-warp and cloaking field. |
| **Synthara Collective** (machine consensus) | Self-repairing, attrition-proof | *Nanite self-repair:* every unit and structure regenerates after a few seconds out of combat. *Salvage:* 30% of a lost unit's minerals is refunded. Assemblers seed structures that build themselves. Tripods anchor into artillery, Phantoms cloak, Arks cast stasis, Titanframes overcharge, and the Mainframe boosts production. |
| **Ashen Horde** (raider clans) | Fast and aggressive, rewarded for killing | *Plunder:* every kill pays 25% of the victim's cost. *Bloodrage:* units below half HP attack 35% faster. Berserker frenzy, Shaman heal and snare, suicide Blast Carts, Catapults, Firedrakes, and a unique Warlord with a war banner. |
| **Verdant Grove** (living forest) | Durable and sustained, with an economy that grows | *Photosynthesis:* Grove Trees (supply) grow minerals by themselves. *Living Grove:* finished structures heal nearby friendly units. Sprites are consumed to grow structures. Treants root into fortresses, Dryads bloom-heal, Mycelids entangle, and a unique Ancient casts Sanctuary and Thicket. |

Each faction has 12 or more units (Dominion 12, Veyr 13, Astral 13, Synthara 13, Ashen 12, Verdant 12), 8 or more structures and 10 or more research projects. Some research has several levels. Each faction also has its own tech tree, abilities, strengths and weaknesses. The in-game **Codex** lists every faction's data, and **F3** opens a live tech tree.

## Controls

| Input | Action |
|---|---|
| Left-drag / click a unit | Select / box-select (Shift adds; Ctrl-click or double-click selects all of that type on screen) |
| **Easy controls** (default, toggle in Settings) | With units selected, left-click the ground to move there, left-click an enemy to attack it, or left-click a resource to gather it |
| Right-click / right-drag | Smart command (move, attack, gather, repair, follow, set rally), Shift queues waypoints / **drag pans the camera** |
| F / ⌖ Follow, ⌂ Base | The camera follows the selection / jumps to your main base |
| A / M / P / S / H | Attack-move, Move, Patrol, Stop, Hold position |
| B | Build menu (workers). Every command-card button shows its hotkey. |
| Ctrl+1-9 / 1-9 / Shift+1-9 | Set / recall (double-tap to centre the camera) / add to a control group |
| Tab | Cycle the active unit type in a mixed selection |
| F1 / F2 / F3 / F9 | Idle worker / whole army / tech tree / help |
| Space / Backspace | Jump to the last alert / cycle bases |
| Arrows, screen edge, right/middle-drag, wheel | Camera pan, and zoom toward the cursor |
| + / - | Game speed |
| Esc / F10 | Cancel, go back, deselect, or open the pause menu (save, settings, surrender, quit) |

The minimap moves the camera with a left-click or drag. A right-click on it issues a command at that spot.

## Architecture

```
src/
  data/        faction definitions (units, buildings, upgrades, AI profile), abilities, story & campaign script, registry
  sim/         deterministic simulation, no rendering dependencies
    world.js         entity store, fixed 20 Hz tick, command queue, events, victory
    map.js           procedural maps: plateaus, ramps, chokepoints, mountains, forests, ruins, bases
    pathfinding.js   A* (binary heap, generation stamps, string pulling, budgeted request queue)
    spatial.js       uniform spatial hash for proximity queries and collision avoidance
    units.js         orders, movement, formations, separation, veterancy, command execution
    combat.js        targeting, weapons, projectiles, splash, shields/armour/bonus damage
    economy.js       gathering cycle, deposit, saturation
    construction.js  placement rules, three construction styles, production and research queues, biomass
    abilities.js     active abilities and persistent area effects
    fog.js           per-team fog of war with high-ground rule and detection
    ai.js            AI opponent (economy, build plans, expansion, research, army composition, attack/defend/retreat/harass, scouting, micro)
    modes.js         skirmish, survival waves, sandbox, campaign missions
  render/      Three.js: procedural models (models.js + models_ext.js), terrain and decorations, particles/effects, renderer core and 2D overlay
  audio/       WebAudio synthesis: weapons, explosions, UI, alerts, ambient bed, generative music
  ui/          menus, HUD, icons
  game.js      session controller: loop, input, selection, command card, placement/targeting
  save.js      save/load (localStorage)
tests/sim-test.mjs   headless AI-vs-AI games with performance stats
```

Every action from a human or an AI goes through `world.command()`, so both play by the same rules. The AI cannot see through fog or spawn units, and pays for everything. The only cheat is that Nightmare difficulty gets a +30% income multiplier.

## Feature status

### Implemented
- **Core RTS:** real-time combat, base building, workers gathering minerals, plasma (via extractors) and exotic crystals, unit production queues (up to 5, cancel and refund), research with multiple levels, supply cap up to 200, fog of war with explored/visible states and a high-ground vision rule, detection and cloaking.
- **Commands:** minimap, box and multi-select, control groups, attack-move, patrol, hold, shift-queued waypoints, rally points (including rally-to-mineral), automatic targeting, formations, A* pathfinding with collision avoidance, ground and air units (including cliff-walking units).
- **Construction:** three construction styles. Placement previews with per-cell validity and power-field display, construction times, prerequisites, supply structures, expansions, defensive structures, repair, cancel construction.
- **Combat:** HP, shields, armour, upgrades, damage bonuses against attributes (light, armored, bio, mech, structure…), ranges, attack speeds, radial and line splash, anti-air/anti-ground splits, melee and ranged, counters, abilities with energy and cooldowns, AoE effects, healing and regeneration, and four veterancy ranks (+10% damage and HP per rank).
- **AI:** four difficulties (Easy, Normal, Hard, Nightmare). The AI gathers, follows a build order, expands, researches, scouts, defends (pulling workers when needed), attacks in waves with reinforcements, retreats when outmatched, harasses, adapts its army to the enemy's composition, targets weak enemy clusters and rebuilds.
- **Six factions:** three new ones (Synthara, Ashen, Verdant), each with its own mechanic, models, palette, effects, abilities and data-driven AI profile. Upgrades use a generic effect system (`eff`), and abilities can alias shared behaviour (`as`).
- **Story campaign "The Nexus Awakens":** a prologue, 9 named characters with portraits, and 8 chapters played across all six factions (including survival and allied missions with team-mates). Each chapter has a briefing revealed line by line, an in-mission comms panel (portrait, typewriter text) driven by triggers (time, building finished, first kill, first loss, survival wave), and outro dialogue on victory. In skirmish, a faction advisor explains the race mechanic.
- **Action and purchase feedback:** cost on every command-card button; floating "−cost name" text over the building that pays; a red/green flash and floating number on the resource bar for spending, plunder, salvage and grown income; an activity log ("Training X 12s (queue 2)", "X ready", "Research…", "Constructing…"); an *In production* panel listing every queue, construction and cocoon with progress bars and time left (click to jump); badges over producing buildings showing the item's icon and progress; dashed, colour-coded order and waypoint lines for selected units.
- **Maps and modes:** *Twin Rifts* (2 players), *Shattered Expanse* (4 players, contested exotic crater), *The Crucible* (survival). Modes: Skirmish (1–3 AIs with teams), Survival (escalating waves), Sandbox (huge resources, instant-build toggle, map reveal, unit spawner, max upgrades), and an 8-chapter story Campaign with unlock progression.
- **Graphics:** Three.js scene with ACES tone mapping, bloom, and shadows that follow the camera. Procedural models for every unit, structure and resource, tinted with team colours and emissive glow. Terrain heightfield with biome colouring, cliffs and ambient occlusion. Instanced alien forests, rocks, ruins with neon strips, crystals and lamps. Nebula sky, a fog-of-war shader, and an animated biomass shader. Animations: walk cycles, turret aiming, siege deploy, transformations, wing flaps, hover bob, organic pulsing, holographic construction and Veyr growth. Death animations (falling aircraft, collapsing buildings, dissolving units). Effects: lasers, beams, psionic arcs, plasma, missiles with smoke trails, artillery arcs, flamethrowers, explosions with fireballs, smoke, debris and scorch decals, shield-impact bubbles, warp-ins, storms, nukes, dynamic point lights and screen shake.
- **UI:** main menu over a live AI-vs-AI battle, faction/map/opponent/difficulty/colour setup, campaign screen, load screen, codex and settings. HUD with resources, supply and clock. Interactive minimap with alert pings. Selection panel with a live 3D portrait, stats, HP/shield/energy bars, veterancy and production queue. Command card with hotkeys, tooltips (cost, supply, time, requirements), cooldown overlays and control-group bar. Idle-worker button, tech tree, help, pause menu, and a victory/defeat screen with statistics.
- **Audio:** fully synthesised. Weapon sounds per weapon type, explosions, UI clicks, alerts, construction, ambient wind, and generative music that switches between calm and combat moods. Positional attenuation and panning. Separate master, music and effects volumes.
- **Save/load:** up to 8 saves in localStorage. Entities, players, fog memory, biomass, effects, projectiles, RNG state and mode state are saved.
- **Performance:** the simulation runs separately from rendering with a fixed tick and render interpolation. It uses a spatial hash, budgeted pathfinding, cached merged geometry per model and team colour, instanced decorations and pooled effects. A headless 3-AI game with about 190 units averages about 0.5 ms per simulation tick.

### Planned / not implemented
- Multiplayer networking. The simulation is deterministic and command-driven, so lockstep networking is the intended route.
- Transport units (loading units into dropships) and unit garrisoning.
- Dedicated sampled voice lines. Unit acknowledgements currently use synthesised tones.
- More maps and a map editor. Cinematics, voiced dialogue and mission objectives beyond elimination and survival (escort, capture, timed).
- Hand-authored or skinned 3D assets. All art is procedural low-poly geometry.
- GPU instancing for units. Units currently share merged geometry per type, which is fine for a few hundred units. Instancing would push the limit further.
- Replay system and rebindable hotkeys.
