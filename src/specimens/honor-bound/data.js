// Honor Bound: everything you would tune. No logic here.
//
// Skills, faction traits and unit traits all share one shape, a modifier:
//   { k: what it changes, v: amount, ...conditions }
// Conditions: cls (troop class), ter (terrain stood on), foe (enemy class),
// mounted / foot, o (outpost type), when (see `holds` in rules.js).

export const TERRAIN = {
  //          foot horse siege, defence
  plain: { name: 'Plains', foot: 1, horse: 1, siege: 1, def: 0, note: 'Open ground. Horses love it.' },
  road: { name: 'Road', foot: 0.5, horse: 0.5, siege: 0.5, def: -0.05, note: 'Half the cost to cross. No cover.' },
  bridge: { name: 'Bridge', foot: 0.5, horse: 0.5, siege: 0.5, def: -0.1, note: 'The only quick way over. Everyone knows it.' },
  forest: { name: 'Forest', foot: 1.5, horse: 3, siege: 3, def: 0.25, note: 'Good cover. Horses fight at -30%.' },
  hill: { name: 'Hills', foot: 2, horse: 2, siege: 3, def: 0.15, note: '+15% attack, +1 range for archers and siege.' },
  mountain: { name: 'Mountain', foot: 3, horse: 0, siege: 0, def: 0.4, note: 'Foot only. Best cover, longest view.' },
  river: { name: 'River', foot: 3, horse: 3, siege: 0, def: -0.25, note: 'Slow to ford and a bad place to be hit. Freezes in winter.' },
  water: { name: 'Deep water', foot: 0, horse: 0, siege: 0, def: 0, note: 'Nobody crosses without a ship.' },
  marsh: { name: 'Marsh', foot: 2, horse: 4, siege: 0, def: -0.1, note: 'Swallows horses. Hardens in winter.' },
  dune: { name: 'Dunes', foot: 1.5, horse: 1, siege: 2, def: 0, note: 'Slow on foot, easy for horses.' },
}

export const OUTPOSTS = {
  village: { name: 'Village', income: 20, def: 0.1, note: 'Musters foot troops.' },
  fort: { name: 'Fort', income: 20, def: 0.3, note: 'Musters every troop. Strong walls.' },
  mine: { name: 'Mine', income: 40, def: 0, note: 'Rich, but musters nobody.' },
  shrine: { name: 'Shrine', income: 10, def: 0.1, note: 'Earns favour. Four favour is one honor.' },
}

export const CLASSES = ['scout', 'spear', 'blade', 'archer', 'horse', 'siege', 'champion']

export const CLASS = {
  scout: { label: 'Scout', beats: 'Finds things', move: 5, min: 1, max: 1, vis: 4, cost: 30, unlock: 0, mount: 'horse' },
  spear: { label: 'Spear', beats: 'Beats horse', move: 3, min: 1, max: 1, vis: 2, cost: 40, unlock: 0 },
  archer: { label: 'Archer', beats: 'Beats foot at range', move: 3, min: 1, max: 2, vis: 3, cost: 60, unlock: 30 },
  blade: { label: 'Blade', beats: 'Beats spear', move: 3, min: 1, max: 1, vis: 2, cost: 70, unlock: 40 },
  horse: { label: 'Horse', beats: 'Beats archer, blade, siege', move: 5, min: 1, max: 1, vis: 3, cost: 80, unlock: 40, mount: 'horse' },
  siege: { label: 'Siege', beats: 'Beats walls. Fires or moves', move: 2, min: 2, max: 4, vis: 2, cost: 110, unlock: 80 },
  champion: { label: 'Champion', beats: 'Beats most things', move: 3, min: 1, max: 1, vis: 3, cost: 150, unlock: 110 },
}

// Percent of health an unhurt attacker takes off on open ground.
export const DAMAGE = {
  scout: { scout: 40, spear: 18, blade: 18, archer: 34, horse: 16, siege: 40, champion: 10 },
  spear: { scout: 68, spear: 45, blade: 34, archer: 52, horse: 82, siege: 62, champion: 38 },
  archer: { scout: 62, spear: 52, blade: 46, archer: 48, horse: 38, siege: 44, champion: 32 },
  blade: { scout: 56, spear: 68, blade: 48, archer: 64, horse: 32, siege: 76, champion: 42 },
  horse: { scout: 78, spear: 32, blade: 70, archer: 84, horse: 52, siege: 90, champion: 42 },
  siege: { scout: 46, spear: 66, blade: 66, archer: 62, horse: 42, siege: 72, champion: 60 },
  champion: { scout: 88, spear: 66, blade: 66, archer: 82, horse: 66, siege: 92, champion: 52 },
}

const FOOT = ['spear', 'blade', 'archer']

export const FACTIONS = {
  japan: {
    name: 'Feudal Japan', banner: 'The Shogunate', color: '#ff5f7e', style: 'Precise, proud, deadly when fresh',
    lore: 'The blade is drawn once. It is not drawn to talk.',
    trait: { name: 'Bushido', text: 'Unhurt troops attack at +10%.', fx: [{ k: 'atk', v: 0.1, when: 'full' }] },
    scale: [0, 1, 5, 7, 8], root: 57,
    units: {
      scout: { name: 'Tsukaiban' }, spear: { name: 'Ashigaru' },
      blade: { name: 'Samurai', unique: 'Strikes first, even when attacked.', fx: [{ k: 'first', v: 1 }] },
      archer: { name: 'Yumi Archer' }, horse: { name: 'Kiba Rider' }, siege: { name: 'Ozutsu Cannon', art: 'cannon' },
      champion: { name: 'Shinobi', move: 5, cost: 140, unique: 'Ignores terrain. +35% on wounded prey.', fx: [{ k: 'glide', v: 1 }, { k: 'atk', v: 0.35, when: 'prey' }] },
    },
    skills: {
      w1: ['Iaido', 'Blades attack at +15%.', [{ k: 'atk', v: 0.15, cls: ['blade'] }]],
      w2: ['Way of the Bow', 'Archers gain +1 range.', [{ k: 'range', v: 1, cls: ['archer'] }]],
      w3: ['Death Before Dishonor', 'Troops below half health attack at +35%.', [{ k: 'atk', v: 0.35, when: 'hurt' }]],
      r1: ['Rice Tax', 'Villages pay +10.', [{ k: 'out', v: 10, o: ['village'] }]],
      r2: ['Castle Towns', 'Forts pay +15. Outposts heal +10.', [{ k: 'out', v: 15, o: ['fort'] }, { k: 'outheal', v: 10 }]],
      r3: ['Sword Hunt', 'Each kill pays 25.', [{ k: 'loot', v: 25 }]],
      crown: ['The Shogun’s Mandate', 'A troop that kills may act again, once a turn.', [{ k: 'again', v: 1 }]],
    },
  },
  rome: {
    name: 'Ancient Rome', banner: 'The Legions', color: '#b48bff', style: 'Slow, stacked, very hard to shift',
    lore: 'We did not come to win a battle. We came to build a road.',
    trait: { name: 'Testudo', text: '+12% defence beside a friend.', fx: [{ k: 'def', v: 0.12, when: 'ally' }] },
    scale: [0, 2, 3, 7, 9], root: 55,
    units: {
      scout: { name: 'Explorator' }, spear: { name: 'Triarius' },
      blade: { name: 'Legionary', unique: 'A further +15% defence beside a friend.', fx: [{ k: 'def', v: 0.15, when: 'ally' }] },
      archer: { name: 'Sagittarius' }, horse: { name: 'Eques' }, siege: { name: 'Ballista', art: 'ballista' },
      champion: { name: 'Praetorian', unique: 'Armoured. +20% defence, more on an outpost.', fx: [{ k: 'def', v: 0.2 }, { k: 'def', v: 0.15, when: 'outpost' }] },
    },
    skills: {
      w1: ['Manipular Drill', 'Spears and blades attack at +12% beside a friend.', [{ k: 'atk', v: 0.12, cls: ['spear', 'blade'], when: 'ally' }]],
      w2: ['Pilum', 'Blades can strike from two tiles away.', [{ k: 'range', v: 1, cls: ['blade'] }]],
      w3: ['Siegecraft', 'Siege may move and fire in one turn.', [{ k: 'roll', v: 1 }]],
      r1: ['Via Appia', 'Foot troops move +1.', [{ k: 'move', v: 1, cls: FOOT }]],
      r2: ['Taxation', '+20 gold every turn.', [{ k: 'flat', v: 20 }]],
      r3: ['Colonies', 'Troops cost 15% less.', [{ k: 'cost', v: -0.15 }]],
      crown: ['Pax Romana', 'Every outpost pays +10. Army size +3.', [{ k: 'out', v: 10 }, { k: 'cap', v: 3 }]],
    },
  },
  britain: {
    name: 'British Knights', banner: 'The Crown', color: '#6aa8ff', style: 'Longbows, then horses, then tea',
    lore: 'God and the right. Mostly the right flank.',
    trait: { name: 'Chivalry', text: 'Riders hit +5% harder per tile they charged.', fx: [{ k: 'charge', v: 0.05, mounted: true }] },
    scale: [0, 2, 4, 7, 9], root: 55,
    units: {
      scout: { name: 'Hobelar' }, spear: { name: 'Billman' }, blade: { name: 'Man-at-Arms' },
      archer: { name: 'Longbowman', max: 3, cost: 70, unique: 'Shoots three tiles.' },
      horse: { name: 'Sergeant' }, siege: { name: 'Trebuchet', art: 'treb' },
      champion: { name: 'Knight', mount: 'horse', move: 5, cost: 160, unique: 'Mounted. +10% defence. Charges for double.', fx: [{ k: 'def', v: 0.1 }, { k: 'charge', v: 0.05 }] },
    },
    skills: {
      w1: ['Couched Lance', 'Riders attack at +12%.', [{ k: 'atk', v: 0.12, mounted: true }]],
      w2: ['Yeoman’s Eye', 'Archers attack at +25% from hills and forest.', [{ k: 'atk', v: 0.25, cls: ['archer'], ter: ['hill', 'forest'] }]],
      w3: ['Plate Harness', 'Blades, horses and champions gain +15% defence.', [{ k: 'def', v: 0.15, cls: ['blade', 'horse', 'champion'] }]],
      r1: ['Domesday Book', 'Villages pay +10.', [{ k: 'out', v: 10, o: ['village'] }]],
      r2: ['Royal Mines', 'Mines pay +20.', [{ k: 'out', v: 20, o: ['mine'] }]],
      r3: ['Magna Carta', 'Troops cost 15% less.', [{ k: 'cost', v: -0.15 }]],
      crown: ['For Saint George', 'Riders may move again after attacking.', [{ k: 'slip', v: 1, mounted: true }]],
    },
  },
  persia: {
    name: 'Persian Warriors', banner: 'The Immortal Court', color: '#ffe08a', style: 'Rich, patient, brings elephants',
    lore: 'Our arrows will blot out the sun. Our accountants have checked.',
    trait: { name: 'Royal Treasury', text: '+15 gold every turn.', fx: [{ k: 'flat', v: 15 }] },
    scale: [0, 1, 4, 5, 8], root: 57,
    units: {
      scout: { name: 'Angaros' },
      spear: { name: 'Immortal', cost: 50, unique: 'Heals 15 every turn, anywhere.', fx: [{ k: 'heal', v: 15 }] },
      blade: { name: 'Kardakes' }, archer: { name: 'Satrap Archer' }, horse: { name: 'Cataphract' }, siege: { name: 'Fire Catapult', art: 'treb' },
      champion: { name: 'War Elephant', mount: 'elephant', move: 3, cost: 170, unique: 'Tramples. Troops around the target take 35%.', fx: [{ k: 'splash', v: 0.35 }, { k: 'def', v: 0.1 }] },
    },
    skills: {
      w1: ['Arrow Storm', 'Archers attack at +12% and cost 15% less.', [{ k: 'atk', v: 0.12, cls: ['archer'] }, { k: 'cost', v: -0.15, cls: ['archer'] }]],
      w2: ['The Ten Thousand', 'Spears gain +18% defence.', [{ k: 'def', v: 0.18, cls: ['spear'] }]],
      w3: ['Beast Masters', 'Riders move +1 and attack at +10%.', [{ k: 'move', v: 1, mounted: true }, { k: 'atk', v: 0.1, mounted: true }]],
      r1: ['Royal Road', 'Everyone sees +1 tile. Army size +2.', [{ k: 'vision', v: 1 }, { k: 'cap', v: 2 }]],
      r2: ['Satrapies', 'Every outpost pays +5.', [{ k: 'out', v: 5 }]],
      r3: ['Tribute of Nations', 'Each kill pays 30.', [{ k: 'loot', v: 30 }]],
      crown: ['King of Kings', 'New troops can act the turn they muster.', [{ k: 'ready', v: 1 }]],
    },
  },
  vikings: {
    name: 'Nordic Vikings', banner: 'The Longships', color: '#7dffea', style: 'Raid, burn, get angrier',
    lore: 'We are only here for the monastery. And the next one.',
    trait: { name: 'Sea Legs', text: 'Foot troops cross rivers and marsh like open ground.', fx: [{ k: 'ter', v: 1, ter: ['river', 'marsh'], foot: true }] },
    scale: [0, 2, 3, 7, 10], root: 52,
    units: {
      scout: { name: 'Hirdman' }, spear: { name: 'Karl' },
      blade: { name: 'Berserker', unique: '+40% attack below half health.', fx: [{ k: 'atk', v: 0.4, when: 'hurt' }] },
      archer: { name: 'Bondi Bowman' }, horse: { name: 'Raider' }, siege: { name: 'Stone Thrower', art: 'treb' },
      champion: { name: 'Drakkar Crew', move: 4, cost: 150, unique: 'Rows across deep water. No river penalty.', fx: [{ k: 'ter', v: 1, ter: ['water', 'river'] }, { k: 'def', v: 0.25, ter: ['river'] }, { k: 'atk', v: 0.15, ter: ['water', 'river'] }] },
    },
    skills: {
      w1: ['Shield Wall', 'Spears and blades gain +15% defence beside a friend.', [{ k: 'def', v: 0.15, cls: ['spear', 'blade'], when: 'ally' }]],
      w2: ['Blood Rage', 'Blades heal for a quarter of the damage they deal.', [{ k: 'leech', v: 0.25, cls: ['blade'] }]],
      w3: ['Wolf Skins', '+20% attack on wounded prey.', [{ k: 'atk', v: 0.2, when: 'prey' }]],
      r1: ['Plunder', 'Each kill pays 25.', [{ k: 'loot', v: 25 }]],
      r2: ['Danegeld', 'Capturing an outpost pays 40.', [{ k: 'raid', v: 40 }]],
      r3: ['Longhouses', 'Troops heal 10 every turn.', [{ k: 'heal', v: 10 }]],
      crown: ['Valhalla Waits', 'Enemy outposts fall in one turn. +15% attack below half health.', [{ k: 'storm', v: 1 }, { k: 'atk', v: 0.15, when: 'hurt' }]],
    },
  },
  sparta: {
    name: 'Greek Spartans', banner: 'The Lambda', color: '#ff9a3a', style: 'Few, expensive, enough',
    lore: 'They asked how many we were. We asked where they were.',
    trait: { name: 'The Agoge', text: 'Foot troops: +12% attack and defence, 10% dearer.', fx: [{ k: 'atk', v: 0.12, foot: true }, { k: 'def', v: 0.12, foot: true }, { k: 'cost', v: 0.1, foot: true }] },
    scale: [0, 1, 3, 7, 8], root: 52,
    units: {
      scout: { name: 'Skirites' },
      spear: { name: 'Hoplite', cost: 50, unique: 'Phalanx. +18% defence beside a friend.', fx: [{ k: 'def', v: 0.18, when: 'ally' }] },
      blade: { name: 'Perioikos' }, archer: { name: 'Helot Slinger' }, horse: { name: 'Hippeus' }, siege: { name: 'Lithobolos', art: 'ballista' },
      champion: { name: 'Spartiate', unique: '+30% attack with no friend beside him.', fx: [{ k: 'atk', v: 0.3, when: 'lone' }] },
    },
    skills: {
      w1: ['Othismos', 'Spears attack at +18% beside a friend.', [{ k: 'atk', v: 0.18, cls: ['spear'], when: 'ally' }]],
      w2: ['Hold the Pass', '+18% defence on hills, mountains, bridges and rivers.', [{ k: 'def', v: 0.18, ter: ['hill', 'mountain', 'bridge', 'river'] }]],
      w3: ['With It or On It', '+25% defence below half health.', [{ k: 'def', v: 0.25, when: 'hurt' }]],
      r1: ['Iron Coin', '+15 gold every turn.', [{ k: 'flat', v: 15 }]],
      r2: ['Krypteia', 'Everyone sees +1 tile. Kills pay 15.', [{ k: 'vision', v: 1 }, { k: 'loot', v: 15 }]],
      r3: ['Black Broth', 'Troops heal 10 every turn.', [{ k: 'heal', v: 10 }]],
      crown: ['The Three Hundred', 'While outnumbered: +20% attack, +12% defence.', [{ k: 'atk', v: 0.2, when: 'fewer' }, { k: 'def', v: 0.12, when: 'fewer' }]],
    },
  },
  mongols: {
    name: 'Mongolian Horselords', banner: 'The Horde', color: '#c6ff6b', style: 'Fast, rude, already gone',
    lore: 'A wall is a thing you ride around.',
    trait: { name: 'Born in the Saddle', text: 'Riders move +1 and cost 10% less.', fx: [{ k: 'move', v: 1, mounted: true }, { k: 'cost', v: -0.1, mounted: true }] },
    scale: [0, 2, 4, 7, 9], root: 50,
    units: {
      scout: { name: 'Arrow Rider' }, spear: { name: 'Levy Spear' }, blade: { name: 'Torguud' },
      archer: { name: 'Mangudai', mount: 'horse', move: 4, cost: 70, unique: 'Mounted archer. Moves again after shooting.', fx: [{ k: 'slip', v: 1 }] },
      horse: { name: 'Lancer' }, siege: { name: 'Traction Trebuchet', art: 'treb' },
      champion: { name: 'Keshik', mount: 'horse', move: 5, max: 2, cost: 170, unique: 'Mounted. Fights near or far.' },
    },
    skills: {
      w1: ['Feigned Retreat', 'Riders take 40% less when struck back.', [{ k: 'swift', v: 0.4, mounted: true }]],
      w2: ['Encirclement', '+18% attack on wounded prey.', [{ k: 'atk', v: 0.18, when: 'prey' }]],
      w3: ['Composite Bows', 'Archers and champions attack at +15%.', [{ k: 'atk', v: 0.15, cls: ['archer', 'champion'] }]],
      r1: ['Yam Relay', 'Everyone sees +1 tile. Scouts move +2.', [{ k: 'vision', v: 1 }, { k: 'move', v: 2, cls: ['scout'] }]],
      r2: ['Great Herds', 'Riders cost 15% less.', [{ k: 'cost', v: -0.15, mounted: true }]],
      r3: ['Silk Road', 'Mines and villages pay +10.', [{ k: 'out', v: 10, o: ['mine', 'village'] }]],
      crown: ['The Great Khan', 'Riders that kill may act again, once a turn.', [{ k: 'again', v: 1, mounted: true }]],
    },
  },
  monks: {
    name: 'Chinese Warrior Monks', banner: 'The Temple', color: '#ff7be5', style: 'Calm. Heals. Hits back harder',
    lore: 'Violence is the last resort. We have been very patient.',
    trait: { name: 'Inner Calm', text: 'Troops that hold still heal 12.', fx: [{ k: 'heal', v: 12, when: 'still' }] },
    scale: [0, 2, 4, 7, 9], root: 57,
    units: {
      scout: { name: 'Wandering Monk', mount: null, unique: 'On foot. Ignores terrain.', fx: [{ k: 'glide', v: 1 }] },
      spear: { name: 'Spear Monk' },
      blade: { name: 'Shaolin Monk', unique: 'Strikes back at +50%.', fx: [{ k: 'counter', v: 0.5 }] },
      archer: { name: 'Crossbowman' }, horse: { name: 'Temple Rider' }, siege: { name: 'Fire Arrow Cart', art: 'cart' },
      champion: { name: 'Grandmaster', unique: 'Heals friends beside him by 15. Strikes first.', fx: [{ k: 'aura', v: 15 }, { k: 'first', v: 1 }] },
    },
    skills: {
      w1: ['Iron Shirt', 'Foot troops gain +12% defence.', [{ k: 'def', v: 0.12, foot: true }]],
      w2: ['Drunken Fist', 'Everyone strikes back at +35%.', [{ k: 'counter', v: 0.35 }]],
      w3: ['Fire Medicine', 'Archers and siege attack at +20%.', [{ k: 'atk', v: 0.2, cls: ['archer', 'siege'] }]],
      r1: ['Temple Tithes', 'Shrines pay +20.', [{ k: 'out', v: 20, o: ['shrine'] }]],
      r2: ['Meditation', '+1 favour every turn.', [{ k: 'favor', v: 1 }]],
      r3: ['Tea Houses', 'Villages pay +10. Outposts heal +10.', [{ k: 'out', v: 10, o: ['village'] }, { k: 'outheal', v: 10 }]],
      crown: ['Thousand Hands', 'Foot troops that kill may act again, once a turn.', [{ k: 'again', v: 1, foot: true }]],
    },
  },
}

export const FACTION_IDS = Object.keys(FACTIONS)

// Tree shape: two branches of three, and a crown that needs either branch done.
export const TREE = {
  w1: { cost: 1 }, w2: { cost: 1, needs: ['w1'] }, w3: { cost: 2, needs: ['w2'] },
  r1: { cost: 1 }, r2: { cost: 1, needs: ['r1'] }, r3: { cost: 2, needs: ['r2'] },
  crown: { cost: 3, any: ['w3', 'r3'] },
}

// Deeds are the monuments: each can be earned once, each is worth one honor.
export const DEEDS = {
  banner: ['First Banner', 'Capture an outpost'],
  blood: ['First Blood', 'Defeat an enemy troop'],
  path: ['Pathfinder', 'Uncover 60% of the map'],
  lord: ['Landlord', 'Hold five outposts'],
  shrine: ['Pilgrim', 'Capture a shrine'],
  arms: ['Combined Arms', 'Field four kinds of troop at once'],
  high: ['High Ground', 'Win a fight from a hill or mountain'],
  odds: ['Against the Odds', 'Defeat a troop while below 40 health'],
  vet: ['Old Guard', 'Raise a veteran'],
  gold: ['Full Coffers', 'Bank 200 gold'],
  war: ['Warlord', 'Defeat six troops'],
  storm: ['Oathbreaker', 'Take an outpost from an enemy'],
}

export const LANDS = {
  steppe: { name: 'Steppe', mountain: 0.02, hill: 0.1, water: 0, forest: 0.08, marsh: 0, dune: 0, rivers: 0, note: 'Wide open. Horses rule.' },
  highlands: { name: 'Highlands', mountain: 0.16, hill: 0.24, water: 0.01, forest: 0.12, marsh: 0, dune: 0, rivers: 0, note: 'Passes and peaks. Hold the high ground.' },
  riverlands: { name: 'Riverlands', mountain: 0.02, hill: 0.1, water: 0.02, forest: 0.14, marsh: 0.08, dune: 0, rivers: 2, note: 'Fight for the bridges.' },
  lakes: { name: 'Lakes', mountain: 0.03, hill: 0.1, water: 0.2, forest: 0.16, marsh: 0.04, dune: 0, rivers: 0, note: 'Narrow land, long shores.' },
  wildwood: { name: 'Wildwood', mountain: 0.02, hill: 0.1, water: 0.02, forest: 0.42, marsh: 0.03, dune: 0, rivers: 1, note: 'Ambush country. Bring blades.' },
  dunes: { name: 'Dunes', mountain: 0.05, hill: 0.12, water: 0.02, forest: 0.03, marsh: 0, dune: 0.45, rivers: 0, note: 'Slow on foot. Mind the oasis.' },
}

export const PLACE = {
  a: ['Vale', 'Pass', 'Fields', 'Marches', 'Gate', 'Hollow', 'Crossing', 'Reach', 'Shoulder', 'Table'],
  b: ['Broken Oaths', 'the Red Comet', 'Nine Crows', 'the Last Harvest', 'Quiet Drums', 'the Drowned King', 'Two Moons', 'Old Iron', 'the Patient Wolf', 'Unpaid Debts', 'Salt and Ash', 'the Second Sun'],
}

export const SEASONS = [
  { name: 'Spring', note: 'Rivers run high' },
  { name: 'Summer', note: 'Everyone sees +1 tile' },
  { name: 'Autumn', note: 'Harvest: villages pay +5' },
  { name: 'Winter', note: 'Rivers and marsh freeze over' },
]

export const LEVELS = {
  squire: { name: 'Squire', gold: 0.7, wits: 0.6 },
  knight: { name: 'Knight', gold: 1, wits: 1 },
  warlord: { name: 'Warlord', gold: 1.35, wits: 1 },
}
