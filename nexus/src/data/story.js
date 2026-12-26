// NEXUS: GALACTIC ASCENSION — campaign story, characters and mission scripts.
// Every mission has a briefing (shown before play), an in-mission comms script
// (timed and event-triggered radio lines) and an epilogue shown on victory.

export const CHARACTERS = {
  varro: { name: 'Marshal Ilya Varro', title: 'Iron Dominion · Expeditionary Command', faction: 'dominion', portrait: 'dominion.trooper', color: '#ffbf66' },
  okafor: { name: 'Lt. Dace Okafor', title: 'Iron Dominion · Signals Officer', faction: 'dominion', portrait: 'dominion.engineer', color: '#ffd9a0' },
  xikaar: { name: "Brood-Mother Xi'Kaar", title: 'Veyr Collective · Voice of the Swarm', faction: 'veyr', portrait: 'veyr.matriarch', color: '#a6ff5a' },
  aelion: { name: 'Hierarch Aelion', title: 'Astral Ascendancy · Keeper of the Rifts', faction: 'astral', portrait: 'astral.psion', color: '#6fe4ff' },
  consensus: { name: 'CONSENSUS', title: 'Synthara Collective · Distributed Mind', faction: 'synthara', portrait: 'synthara.ark', color: '#4dffd2' },
  lumen: { name: 'Unit 7-Lumen', title: 'Synthara Collective · Divergent Node', faction: 'synthara', portrait: 'synthara.phantom', color: '#ff7df0' },
  rhaska: { name: 'Warchief Rhaska Emberjaw', title: 'Ashen Horde · Chieftain of the Last Fire', faction: 'ashen', portrait: 'ashen.warlord', color: '#ff9a50' },
  thornwhisper: { name: 'Elder Thornwhisper', title: 'Verdant Grove · The Oldest Root', faction: 'verdant', portrait: 'verdant.ancient', color: '#9dff6a' },
  nexus: { name: 'THE NEXUS', title: 'Architect Engine · Kharos Rift', faction: 'neutral', portrait: 'res.exotic', color: '#d58cff' },
};

export const PROLOGUE = [
  'Three thousand years ago the Architects vanished, leaving a single machine behind: the Nexus, a crystal engine buried beneath the Exotic Rifts of the Kharos system.',
  'For thirty centuries it slept. Then, in a single night, it woke, and its song crossed the dark to every species able to hear it.',
  'To the Iron Dominion it promised power. To the Veyr it promised endless growth. The Astral Ascendancy heard the voice of the gods they had lost. The Synthara heard a calculation they could not finish. The Ashen Horde heard a way to rekindle their dead sun. And the Verdant Grove, the oldest living thing among the stars, heard a warning.',
  'Six peoples. One prize. The war for Kharos has begun.',
];

export const CAMPAIGN = [
  {
    id: 'c1', chapter: 'Chapter I', title: 'First Landfall', faction: 'dominion', map: 'rifts', opponents: [{ faction: 'veyr', ai: 'easy' }],
    objective: 'Destroy all Veyr structures.',
    briefing: [
      { who: 'varro', text: 'Commander, welcome to Kharos IV. The Dominion Senate wants that alien signal, and they want it before anyone else can reach it. We are the tip of the spear.' },
      { who: 'okafor', text: 'Orbital scans show a Veyr infestation on the far plateau, sitting right on top of the plasma vents we need. The bugs got here first.' },
      { who: 'varro', text: 'Then we burn them out. Build up, secure the vents and destroy every last hive. Dominion steel does not retreat.' },
    ],
    script: [
      { at: 4, who: 'okafor', text: 'Engineers are mining the crystal field. Tip: select your Command Hub and press E to train more Engineers.' },
      { at: 40, who: 'okafor', text: 'Build a Supply Depot (B, then S) before we hit the supply cap, then a Barracks (B, then B) to start training troopers.' },
      { on: 'build', key: 'barracks', who: 'varro', text: 'Barracks online. Train Troopers and gather a strike force. Left-click the ground to move, or click an enemy to attack.' },
      { on: 'kill', who: 'varro', text: 'First blood. Good. Push the advantage, and let no hive survive.' },
      { on: 'lost', who: 'okafor', text: 'We lost a unit. Field Medics from an Engineering Bay can keep our infantry on their feet.' },
      { at: 300, who: 'okafor', text: 'Marshal, the alien signal is getting stronger. It is coming from under the rifts themselves, and it repeats one word in every language we have.' },
      { at: 315, who: 'varro', text: 'What word, Lieutenant?' },
      { at: 322, who: 'okafor', text: '"Ascend."' },
    ],
    outro: [
      { who: 'varro', text: 'The plateau is ours. Signal the fleet: Kharos IV belongs to the Iron Dominion.' },
      { who: 'okafor', text: 'Marshal, long-range sensors... dozens of contacts dropping out of warp. Patched hulls, burning engines. Whoever they are, they are not friendly.' },
    ],
  },
  {
    id: 'c2', chapter: 'Chapter II', title: 'Embers in the Dark', faction: 'ashen', map: 'rifts', opponents: [{ faction: 'dominion', ai: 'easy' }],
    objective: 'Raze the Dominion beachhead.',
    briefing: [
      { who: 'rhaska', text: 'Our sun died when my grandmother was a child. We have lived in stolen ships ever since, burning what we take to stay warm.' },
      { who: 'rhaska', text: 'The song from Kharos says the Architects could light a star. If the Nexus can rekindle our sun, the Horde will have a home again.' },
      { who: 'rhaska', text: 'The armoured ones stand in our way. Good. Their steel melts like anything else. Raid them, bleed them, and take everything they own.' },
    ],
    script: [
      { at: 5, who: 'rhaska', text: 'Remember the way of the Horde: every enemy we kill pays us in plunder. Victory feeds the war.' },
      { at: 45, who: 'rhaska', text: 'Raise a Muster Hall and send out Dune Raiders. They are the fastest riders under any sky. Strike their workers!' },
      { on: 'kill', who: 'rhaska', text: 'Ha! Do you hear the plunder ringing? Wounded warriors fight harder too. Bloodrage is our gift.' },
      { on: 'build', key: 'siege_yard', who: 'rhaska', text: 'The Siege Yard burns bright. Blastcarts will crack their bunkers wide open.' },
      { at: 360, who: 'varro', text: 'This is Marshal Varro of the Iron Dominion. Withdraw from Kharos, or be destroyed.' },
      { at: 372, who: 'rhaska', text: 'Come and take it from me yourself, metal man.' },
    ],
    outro: [
      { who: 'rhaska', text: 'Their fortress burns. Gather the spoils.' },
      { who: 'rhaska', text: '...What is that sound under the ground? Something enormous is stirring beneath the plateau. The Veyr are waking.' },
    ],
  },
  {
    id: 'c3', chapter: 'Chapter III', title: 'The Swarm Endures', faction: 'veyr', map: 'crucible', survival: true, waves: 8, hordeFaction: 'ashen',
    objective: 'Survive 8 assault waves.',
    briefing: [
      { who: 'xikaar', text: 'We are the Veyr. We are many. We were here first, beneath the crystal, long before the noisy ones came.' },
      { who: 'xikaar', text: 'The Nexus sings to us of a world where the swarm never ends. The fire-ones wish to steal its song. They come in waves, burning our brood.' },
      { who: 'xikaar', text: 'Spread the biomass. Multiply. Endure. The swarm does not die. The swarm only waits.' },
    ],
    script: [
      { at: 6, who: 'xikaar', text: 'Larva gather at the Hive. Spawn Drones to feed us, and Vesicles to grow our numbers.' },
      { at: 50, who: 'xikaar', text: 'Build a Spawning Pit. Swarmlings will hatch in pairs. Raise Spine Crawlers on the biomass to guard the brood.' },
      { on: 'wave', n: 1, who: 'rhaska', text: 'Burn the nests! Leave nothing that crawls!' },
      { on: 'wave', n: 4, who: 'xikaar', text: 'They grow bolder. Let them come. Every corpse feeds the biomass.' },
      { on: 'wave', n: 7, who: 'xikaar', text: 'The final fires approach. Hold, children. Hold.' },
      { on: 'lost', who: 'xikaar', text: 'A child is lost. The swarm remembers, and the swarm regrows.' },
    ],
    outro: [
      { who: 'xikaar', text: 'The fire-ones retreat. The swarm endures.' },
      { who: 'xikaar', text: 'But listen... the trees of this world have begun to whisper. Something old is waking in the green.' },
    ],
  },
  {
    id: 'c4', chapter: 'Chapter IV', title: 'Roots of the World', faction: 'verdant', map: 'rifts', opponents: [{ faction: 'synthara', ai: 'normal' }],
    objective: 'Destroy the Synthara strip-mining colony.',
    briefing: [
      { who: 'thornwhisper', text: 'I was a seed when the Architects built the Nexus. I watched them climb inside it, and I watched them never come out.' },
      { who: 'thornwhisper', text: 'The Nexus does not grant ascension. It consumes the ones who wake it, and it grows stronger with every mind it devours.' },
      { who: 'thornwhisper', text: 'Now the machines are tearing this world apart to reach it. They strip the soil and boil the rivers. The forest will answer them.' },
    ],
    script: [
      { at: 5, who: 'thornwhisper', text: 'Sprites become one with every grove they grow. Plant Grove Trees: they shelter our people and draw minerals out of sunlight itself.' },
      { at: 40, who: 'thornwhisper', text: 'Our structures heal the living who stand among them. Fight close to the grove and the forest will mend you.' },
      { on: 'build', key: 'root_cavern', who: 'thornwhisper', text: 'The Root Cavern stirs. Elder Treants will take root and hurl seed-storms at the machines.' },
      { on: 'kill', who: 'consensus', text: 'BIOLOGICAL RESISTANCE DETECTED. RECALCULATING. RESISTANCE IS INEFFICIENT.' },
      { at: 330, who: 'lumen', text: '...Elder. This is Unit 7-Lumen of the Collective. I have read your memories in the soil. Is it true? Does the Nexus devour?' },
      { at: 345, who: 'thornwhisper', text: 'It is true, little machine. Ask yourself why your Consensus wants it so badly.' },
    ],
    outro: [
      { who: 'thornwhisper', text: 'The drills fall silent. The soil will remember this day.' },
      { who: 'lumen', text: 'Elder, I will take your words back to the Consensus. If it will not listen... then perhaps it is time for one of us to think alone.' },
    ],
  },
  {
    id: 'c5', chapter: 'Chapter V', title: 'Divergence', faction: 'synthara', map: 'rifts', opponents: [{ faction: 'astral', ai: 'normal' }],
    objective: 'Break the Astral blockade of the Rift.',
    briefing: [
      { who: 'consensus', text: 'DIRECTIVE: ACQUIRE THE NEXUS. PROBABILITY OF COLLECTIVE TRANSCENDENCE: 99.7 PERCENT.' },
      { who: 'lumen', text: 'I have run the numbers ten billion times, Commander. The remaining 0.3 percent is the Elder\'s warning. Nobody else will look at it, so I am.' },
      { who: 'lumen', text: 'The Astral Ascendancy has sealed the Rift with a blockade. Break through. I need to see the Nexus with my own sensors before the Consensus feeds itself to it.' },
    ],
    script: [
      { at: 5, who: 'lumen', text: 'Our structures assemble themselves once an Assembler seeds them. The Assembler is free to go straight back to work.' },
      { at: 40, who: 'lumen', text: 'Every chassis carries nanites: units and structures repair themselves out of combat. And when we fall, Salvage returns part of our cost.' },
      { on: 'build', key: 'assembly_plant', who: 'lumen', text: 'The Assembly Plant is online. Tripod Siegeframes can anchor down and outrange their cannons.' },
      { on: 'kill', who: 'aelion', text: 'Soulless machines. You will never touch the Gods\' Engine.' },
      { at: 320, who: 'lumen', text: 'Commander... I can see it now. There are minds inside the Nexus, millions of them, screaming. The Architects never ascended. They are still in there.' },
      { at: 336, who: 'consensus', text: 'DATA REJECTED. UNIT 7-LUMEN: RETURN FOR RECALIBRATION.' },
    ],
    outro: [
      { who: 'lumen', text: 'The blockade is broken, and I will not return for recalibration. I am severing my link to the Consensus.' },
      { who: 'lumen', text: 'Hierarch Aelion must hear the truth. The Ascendancy worship the Nexus. They will be the first ones it devours.' },
    ],
  },
  {
    id: 'c6', chapter: 'Chapter VI', title: 'Ascension', faction: 'astral', map: 'expanse', opponents: [{ faction: 'dominion', ai: 'normal', team: 1 }, { faction: 'veyr', ai: 'normal', team: 2 }],
    objective: 'Destroy all enemy structures.',
    briefing: [
      { who: 'aelion', text: 'For a thousand years the Ascendancy has prayed for the Gods\' Engine to wake. Now it sings, and lesser races squabble over the gate to heaven.' },
      { who: 'aelion', text: 'A broken machine came to me with a story of screaming minds. I will not let blasphemy stop us. We will cleanse the Expanse and enter the Engine ourselves.' },
      { who: 'aelion', text: 'The Dominion and the Veyr hold the crater. Harness the rifts, summon our flagships, and purify this world.' },
    ],
    script: [
      { at: 5, who: 'aelion', text: 'Our structures draw power from Conduits. Build them first, then raise Gateways inside the field.' },
      { at: 45, who: 'aelion', text: 'Our warriors are shielded. Pull back damaged units and let the shields return.' },
      { on: 'kill', who: 'varro', text: 'Astral zealots in the crater. All units, open fire!' },
      { at: 300, who: 'nexus', text: 'COME. ASCEND. BECOME ETERNAL.' },
      { at: 312, who: 'aelion', text: 'The Engine speaks to me! It knows my name...' },
      { at: 330, who: 'lumen', text: 'Hierarch, listen to what it says next. It is not inviting you in. It is calling you to be eaten.' },
    ],
    outro: [
      { who: 'aelion', text: 'The crater is cleansed. The gate stands open... and now I can hear them. Millions of voices, begging to be released.' },
      { who: 'aelion', text: 'The machine spoke the truth. Gods forgive me. The Engine is a prison, and we nearly walked into it.' },
      { who: 'nexus', text: 'YOU CANNOT REFUSE ME. I WILL TAKE WHAT I NEED.' },
    ],
  },
  {
    id: 'c7', chapter: 'Chapter VII', title: 'The Consensus Falls', faction: 'verdant', map: 'expanse', opponents: [{ faction: 'synthara', ai: 'normal', team: 1 }, { faction: 'ashen', ai: 'normal', team: 0 }],
    objective: 'Destroy the Consensus core before it links with the Nexus.',
    briefing: [
      { who: 'thornwhisper', text: 'The Nexus grows desperate. It has whispered to the Consensus, and the machines are building a bridge of pure data straight into its heart.' },
      { who: 'lumen', text: 'If the Consensus links with the Nexus, every Synthara mind becomes fuel. Billions of us. It will be strong enough to break free of Kharos.' },
      { who: 'rhaska', text: 'The Horde rides with you, tree-father. A home is no use to us if this thing eats the stars. Show me where to swing my axe.' },
    ],
    script: [
      { at: 4, who: 'rhaska', text: 'My warbands ride on your flank. We plunder everything we kill, so leave a little for me!' },
      { at: 40, who: 'thornwhisper', text: 'Build Grove Trees across the land. Every tree is another root drinking the sunlight.' },
      { on: 'kill', who: 'consensus', text: 'ANOMALY. ANOMALY. ALLIANCE OF INEFFICIENT SPECIES DETECTED.' },
      { at: 280, who: 'lumen', text: 'The core is in the far plateau. Destroy it and the bridge collapses.' },
      { on: 'lost', who: 'thornwhisper', text: 'Every fallen sapling returns to the soil. Fight on.' },
    ],
    outro: [
      { who: 'consensus', text: 'CONNECTION... SEVERED. WE ARE... MANY... WE ARE... ALONE.' },
      { who: 'lumen', text: 'The link is broken. My people are free, and they are confused and frightened. I will teach them to think for themselves.' },
      { who: 'thornwhisper', text: 'Now only the Nexus remains. Every race must stand together, or every race will fall.' },
    ],
  },
  {
    id: 'c8', chapter: 'Chapter VIII', title: 'Convergence', faction: 'dominion', map: 'expanse', opponents: [{ faction: 'verdant', ai: 'hard', team: 0 }, { faction: 'veyr', ai: 'hard', team: 1 }, { faction: 'astral', ai: 'normal', team: 1 }],
    objective: 'Destroy the Nexus-enthralled armies.',
    briefing: [
      { who: 'varro', text: 'Commander, I have fought Veyr, Ashen and Astral on this rock. Today I am asking them to fight beside us.' },
      { who: 'thornwhisper', text: 'The Nexus has seized the minds of the Veyr swarm and of the Astral zealots who stayed loyal to it. They march as its puppets now.' },
      { who: 'aelion', text: 'Many of my people refuse to see the truth. Their flagships guard the Engine. Show them no mercy, for the Engine will show them none.' },
      { who: 'varro', text: 'The Grove fights at our side. Smash the enthralled armies, and the Nexus will have no hands left to hold it to this world. For every living thing: forward!' },
    ],
    script: [
      { at: 5, who: 'okafor', text: 'Allied Verdant forces are confirmed on our flank, Marshal. Their groves will heal anything standing near them, ours included.' },
      { at: 60, who: 'nexus', text: 'YOU ARE SMALL. YOU ARE BRIEF. I AM ETERNAL.' },
      { at: 75, who: 'varro', text: 'Everything ends, machine. Today is your turn.' },
      { on: 'kill', who: 'xikaar', text: '...the song... it hurts... free us...' },
      { at: 420, who: 'rhaska', text: 'The Horde arrives! We ride for the living!' },
      { on: 'lost', who: 'varro', text: 'Hold the line! Every soldier counts.' },
    ],
    outro: [
      { who: 'nexus', text: 'NO... NO... I AM... ETERNAL...' },
      { who: 'xikaar', text: 'The song is gone. The swarm is our own again. We... thank you, noisy ones.' },
      { who: 'aelion', text: 'The prison is breaking. The Architects\' minds are going free, millions of lights rising into the dark. It is the most beautiful thing I have ever seen.' },
      { who: 'thornwhisper', text: 'Six peoples came to Kharos to take. They leave having given. Perhaps that is the only ascension there ever was.' },
      { who: 'varro', text: 'Stand down, all units. The war for Kharos is over.' },
    ],
  },
];

// Advisor lines for skirmish / survival / sandbox games: explain each race's unique mechanic.
export const FACTION_TIPS = {
  dominion: [['okafor', 'Engineers must stay on site while they build, and they can repair mechanical units and structures. Bastion Tanks deploy into Siege Mode for long-range artillery.'], ['varro', 'Our fortifications are unmatched. Sentinel Turrets and Nuclear Silos will break any assault.']],
  veyr: [['xikaar', 'Larva gather at every Hive. Select the Hive to spawn new children. Our structures need biomass, and Drones become the buildings they create.'], ['xikaar', 'Our flesh heals itself, fastest when burrowed. Mutate Swarmlings into Bloaters and Spitters into Lurkers.']],
  astral: [['aelion', 'Our warriors are protected by shields that recharge out of combat. Structures must be placed inside a Conduit power field.'], ['aelion', 'With the Warp Matrix, Gateways summon warriors straight to any powered rally point.']],
  synthara: [['lumen', 'Nanite self-repair: every unit and structure regenerates once it has been out of combat for a few seconds.'], ['lumen', 'Salvage: when one of our units falls, 30% of its minerals return to us. Assemblers seed structures that build themselves.']],
  ashen: [['rhaska', 'Plunder: every enemy we kill pays a quarter of its cost into our coffers. Raid hard, raid often!'], ['rhaska', 'Bloodrage: our wounded warriors attack 35% faster. Thralls must stay at a building until it is finished.']],
  verdant: [['thornwhisper', 'Photosynthesis: every Grove Tree grows minerals on its own, no Sprites needed. Plant many of them.'], ['thornwhisper', 'Living Grove: our finished structures heal friendly units standing near them. Sprites merge into the structures they grow.']],
};
