/* The King of Elevators — static game data and tuning constants.
 * Classic script (no modules) so the game also runs from file://.
 * Exposes everything on the global KOE namespace (window or globalThis). */
(function (G) {
  'use strict';
  const KOE = (G.KOE = G.KOE || {});

  const FLOORS = 30; // L (0) + 1..29
  const MIN_FLOOR = -2; // B1 and B2
  const FLOOR_H = 24; // world pixels per floor
  const ROOF_H = 40;
  const UNDER_H = 64; // street + old cemetery under the building
  const WORLD_W = 480;
  const WORLD_H = ROOF_H + (FLOORS - MIN_FLOOR) * FLOOR_H + UNDER_H;

  // Floor plan. Index = floor number.
  const FLOOR_TYPES = [];
  for (let f = 0; f < FLOORS; f++) {
    let t;
    if (f === 0) t = 'lobby';
    else if (f === 1) t = 'staff';
    else if (f === 10 || f === 19) t = 'service';
    else if (f === 2) t = 'canteen';
    else if (f === 16) t = 'storage';
    else if (f === 3 || f === 13) t = 'servers';
    else if ((f >= 4 && f <= 9) || (f >= 17 && f <= 18) || (f >= 20 && f <= 22)) t = 'office';
    else t = 'apartment'; // 11,12,14,15,23..29
    FLOOR_TYPES.push(t);
  }

  const FLOOR_INFO = {
    lobby: { label: 'Lobby', color: '#6b4f3a' },
    office: { label: 'Offices', color: '#3f5a73' },
    apartment: { label: 'Apartments', color: '#6a4c6b' },
    storage: { label: 'Store rooms', color: '#5b5440' },
    servers: { label: 'Server room', color: '#2f4f4f' },
    service: { label: 'Service rooms', color: '#4b4b4b' },
    staff: { label: 'Staff hideout', color: '#405b55' },
    canteen: { label: 'Canteen', color: '#63795a' },
    engine: { label: 'Engine room', color: '#536069' },
    carpark: { label: 'Car park', color: '#414952' },
  };

  function range(a, b) {
    const r = [];
    for (let i = a; i <= b; i++) r.push(i);
    return r;
  }

  // Shaft layout (x positions in world px).
  const STAIRS_X = 0;
  const STAIRS_W = 16;
  const SHAFT_X0 = 112;
  const SHAFT_W = 24;
  const LEFT_DOORS = [30, 54, 78];
  const RIGHT_DOORS = [300, 326, 352];
  const STAFF_QUARTERS_FLOOR = 0;
  const STAFF_QUARTERS_X = 62;
  const STAFF_HIDEOUT_FLOOR = 1;
  const STAFF_HIDEOUT_X = 78;
  const ENGINE_PANEL = { floor: -1, x: 76 };
  const TOILET_VALVE = { floor: -1, x: 46, cooldown: 10, seconds: 6, joy: 1000, vossTierOneChance: 0.5 };
  const VOSS_GHOST = { toiletWait: 15, toiletDuration: 20, ratInterval: 30, toxicDamage: 3 };
  const DIVINE_SWITCH = { floor: -1, x: 110 };
  const DIVINE_RESET_COST = 3333;
  const STAFF_STORE = { floor: -1, x: 320 };
  const TEMPERATURE_PANEL = { floor: -1, x: 340 };
  const BIN_X = 398;
  const LITTER_LIFT_X = 438;
  const BIN_CAPACITY = 5;
  const WASTE_BAG_SECONDS = 8;
  const RESTOCK_SECONDS = 5;
  const EXTINGUISH_SECONDS = 3;
  const DISPENSER_X = 100;
  const LOUNGES = FLOOR_TYPES.flatMap((type, floor) => type === 'office' || type === 'apartment' ?
    [{ floor, x: 324, seats: [314, 338] }] : []);
  const REST_CHAIRS = [0, 5, 10, 19, 25].map((floor) => ({ floor, x: 88 }));
  const FIRE_EXTINGUISHERS = [0, 3, 5, 10, 13, 19, 25, 29].map((floor) => ({ floor, x: 24 }));
  const TOILETS = [0, 4, 17, 22].map((floor) => ({ floor, x: 354 }));
  const EXTRA_TOILETS = [
    { upgrade: 'extraToiletTier1', floor: 26, x: 354 },
    { upgrade: 'extraToiletTier2', floor: 11, x: 354 },
  ];
  const SHOWER = { floors: [10, 11, 12, 14, 15, 23, 24, 25], x: 414, price: 600, seconds: 15, jamChance: 0.1 };
  const WC = { capacity: 3, seconds: 15, stamina: 15, dirtyChance: 0.25, vomitChance: 0.25, skidChance: 0.25,
    queueOverflow: 6, queueBrawlChance: 0.05 };
  const CANTEEN = { floor: 2, x: 320, seats: [300, 318, 336, 354, 406, 424, 442, 460, 28, 46, 64, 82],
    visitChance: 0.18, mealSeconds: 20, crewSeconds: 20, jamChance: 0.15 };
  const CHRISTMAS_FLOORS = [0, 2, 5, 10, 19, 25, 29];
  const FURNITURE = FLOOR_TYPES.flatMap((type, floor) => {
    const festive = CHRISTMAS_FLOORS.includes(floor);
    const items = ['office', 'apartment', 'canteen'].includes(type) ?
      [{ floor, x: 43, kind: 'chair' }] : [];
    if (festive) items.push({ floor, x: 368, kind: 'tree' }, { floor, x: 376, kind: 'present' });
    else if (items.length) items.push({ floor, x: 370, kind: 'chair' });
    return items;
  });

  // 6 passenger elevators + 1 service elevator. Not every elevator reaches every floor!
  const ELEVATORS = [
    { id: 'A', name: 'Low A', floors: range(MIN_FLOOR, 12) },
    { id: 'B', name: 'Low B', floors: range(MIN_FLOOR, 12) },
    { id: 'C', name: 'High C', floors: [0].concat(range(12, 29)) },
    { id: 'D', name: 'High D', floors: [0].concat(range(12, 29)) },
    { id: 'E', name: 'Even E', floors: range(0, 29).filter((f) => f % 2 === 0) },
    { id: 'F', name: 'Grand F', floors: range(0, 29) },
    { id: 'S', name: 'Service', floors: range(MIN_FLOOR, 29), service: true },
  ];

  const PARTS = ['motor', 'cable', 'brakes', 'doors'];

  const MODELS = {
    rattlebox: { name: 'Rattlebox 1962', price: 0, speed: 1.0, wear: 1.0, breaks: 1.0, joy: 1.0, capacity: 6, color: '#8a6d3b', desc: 'Came with the building. Smells like 1962.' },
    steady: { name: 'SteadyLift S2', price: 1800, speed: 1.15, wear: 0.7, breaks: 0.55, joy: 1.15, capacity: 6, color: '#4a7fb5', desc: 'Boring. Reliable. Boringly reliable.' },
    titan: { name: 'Titan Pro X', price: 3900, unlock: 10, speed: 1.35, wear: 0.5, breaks: 0.35, joy: 1.3, capacity: 6, color: '#b54a4a', desc: 'Fast, comfortable, plays smooth jazz.' },
    seraphim: { name: 'Seraphim Glass', price: 7800, unlock: 18, speed: 1.5, wear: 0.35, breaks: 0.15, joy: 1.6, capacity: 6, color: '#e6d27a', desc: 'Blessed glass cabin. Ghosts cannot possess it.', blessed: true },
  };

  const CAMPAIGN_LIFTS = [
    'The Polite Pause', 'Going Up-ish', 'The Button Whisperer', 'Smooth Operator',
    'The Floor Philosopher', 'The Quiet Climber', 'Express Yourself', 'The Velvet Vertical',
    'The Penthouse Punchline', 'The Sky Butler', 'Cloud Nine Plus', 'The Royal Ascender',
  ];
  CAMPAIGN_LIFTS.forEach((name, i) => {
    const tier = i + 1;
    // Spread over shifts 3-30 so the best cabin still matters before the shift 36 finale.
    const unlock = Math.round(tier * 2.5);
    MODELS['campaign' + tier] = {
      name, unlock, price: 1800 + tier * 600, speed: 1 + tier * 0.055,
      wear: 1 - tier * 0.06, breaks: 1 - tier * 0.075, joy: 1 + tier * 0.065,
      capacity: 6, color: ['#668c99', '#a67c63', '#6b8f79', '#9c82a6'][i % 4],
      desc: 'Shift ' + unlock + ' model. The buttons promise not to judge your floor choice.',
    };
  });
  const MYSTERY_PRICE = 18000;
  const TUNING_PRICES = { speed: 750, oxygen: 650, music: 500, motor: 550, cable: 550, brakes: 550, doors: 550 };
  const ELEVATOR_TUNING_SECONDS = 4;
  const RARE_CABIN_ABILITIES = ['oxygen', 'temperature', 'joy', 'clean', 'repair'];
  const CABIN_ABILITIES = RARE_CABIN_ABILITIES.concat(['unjammable', 'claustro', 'fire', 'cold', 'grandpa', 'seraphim', 'unbreacable']);
  const CONSTRUCTION = { arrival: 15, setup: 6, work: 45, replacement: 15 };
  const MYSTERY_NAMES = {
    1: ['The Lucky Lift', 'Captain Upwards', 'The Gilded Ding'],
    2: ['The Thunder Ascendant', 'The Celestial Express', 'Baron von Vertigo'],
    3: ['The Crown of the Sky', 'The Infinite Ascendant', 'The Sovereign of Floors'],
  };

  const ROLES = {
    manager: { name: 'Manager', color: '#222244', icon: '👔', speed: 1.0, skills: 'Uses dispenser items once to clean, heal, maintain or repair. Can also catch cats, dogs and chickens, calm ghosts, stall criminals and phone for help.' },
    janitor: { name: 'Janitor', color: '#3c8c3c', icon: '🧹', speed: 1.0, skills: 'Cleans messes and filthy elevator cabs (dirty cabs cost joy!) and catches cats, dogs and chickens. Unblocks jammed toilets.' },
    medic: { name: 'Medic', color: '#e8e8e8', icon: '⛑️', speed: 1.1, skills: 'Treats light injuries, revives medium injuries, stabilizes serious injuries, and heals nearby crew.' },
    technician: { name: 'Technician', color: '#d9822b', icon: '🔧', speed: 0.95, skills: 'Repairs: broken elevators, worn parts, overheating servers.' },
    security: { name: 'Security Guard', color: '#304968', icon: '🛡️', speed: 0.4, skills: 'A slow, heavyset guard who patrols CCTV sightings and removes troublemakers. Four levels improve speed, stamina and power. Ghosts frighten guards; stamina battles can exhaust them. Craves donuts; vending-machine donuts restore stamina and prevent a speed penalty.' },
  };

  const CREW_NAMES = ['Zbyszek', 'Grażyna', 'Mietek', 'Halina', 'Janusz', 'Bożena', 'Krzysiek', 'Wiesia', 'Heniek', 'Danuta', 'Rysiek', 'Jadzia'];
  const PEOPLE_NAMES = ['Mr. Nowak', 'Ms. Kowalska', 'Dr. Lis', 'Mrs. Wiśniewska', 'Mr. Bąk', 'Ms. Zając', 'Mr. Wójcik', 'Grandpa Edek', 'Ms. Kamińska', 'Mr. Lewandowski', 'Little Tosia', 'Mr. Dąbrowski', 'Ms. Pawlak', 'Mr. Sowa', 'Prof. Kruk', 'Ms. Wrona',
    'Mr. Zielinski', 'Ms. Szymanska', 'Mr. Wozniak', 'Ms. Kozlowska', 'Mr. Jankowski', 'Ms. Mazur', 'Mr. Krawczyk', 'Ms. Piotrowska'];

  // Vending dispensers (role-restricted like a workplace vending machine).
  const DISPENSER_FLOORS = [0, 5, 10, 14, 19, 25];
  const DISPENSER_COOLDOWN = 30; // seconds
  const COFFEE_MACHINES = [0, 1, 10, 23].map((floor) => ({ floor, x: 374 }));
  // Items sit in the dispensers (limited stock, replenished by crew). A crew member
  // fetches one, carries it (one item in hand) and then USES it on a target.
  const ITEMS = {
    extinguisher: { name: 'Fire Extinguisher', price: 0, icon: '🧯', roles: ['manager', 'janitor', 'medic', 'technician', 'security'], uses: 5, stock: 0, cabinet: true, desc: 'Free from red wall cabinets. Five fire-unit charges; each takes 3 seconds and reduces a fire by one stage. Use from a safe distance.' },
    coffee: { name: 'Black Coffee', price: 10, icon: '☕', roles: ['manager', 'janitor', 'medic', 'technician', 'security'], uses: 1, stock: 1, desc: 'Clears fear, restores 35 stamina and boosts walking and climbing speed for 45 s.' },
    food: { name: 'Staff Sandwich', price: 15, icon: '🥪', roles: ['manager', 'janitor', 'medic', 'technician', 'security'], uses: 1, stock: 1, desc: 'Eat it to restore 60 stamina.' },
    donut: { name: 'Donut', price: 8, icon: '🍩', roles: ['security'], uses: 1, stock: 1, desc: 'For security only: restores 60 stamina and clears donut cravings. A guard who goes 90 active seconds without one moves 20% slower.' },
    medkit: { name: 'First Aid Kit', price: 25, icon: '🩹', roles: ['manager', 'janitor', 'medic', 'technician', 'security'], uses: 1, stock: 1, desc: 'One use: treat injuries or stabilize serious ones. Heal yourself or another conscious crew member: +60 HP.' },
    advancedMedkit: { name: 'Advanced Medikit', price: 75, icon: '🚑', roles: ['manager', 'janitor', 'medic', 'technician', 'security'], uses: 1, stock: 1, requires: 'advancedMedkits', desc: 'One use: revive a knocked-down staff member, including serious injuries.' },
    torch: { name: 'Emergency Torch', price: 20, icon: '🔦', roles: ['manager', 'janitor', 'medic', 'technician', 'security'], uses: 1, stock: 1, wearable: true, desc: 'Wear independently of carried items. Its light removes the 15% movement and work penalty in darkness.' },
    toolbox: { name: 'Pro Toolbox', price: 25, icon: '🧰', roles: ['manager', 'technician'], uses: 2, stock: 1, desc: 'Fix broken elevators or hot servers, or maintain a stopped empty cab (spare parts cost extra).' },
    mop: { name: 'Turbo Mop', price: 15, icon: '🪣', roles: ['manager', 'janitor'], uses: 3, stock: 1, desc: 'Use on a mess or a dirty cab standing at the floor: spotless instantly.' },
    holywater: { name: 'Holy Water', price: 40, icon: '💧', roles: ['manager', 'janitor', 'medic', 'technician', 'security'], uses: 1, stock: 1, desc: 'Calm a ghost for 3 minutes (100% on tiers 1-2, 75% on tier 3, 55% on tier 4), banish the Shadow or a possessed cab, or use one dose on yourself to clear fear.' },
    ghosttrap: { name: 'Ghost Trap', price: 50, icon: '🪤', roles: ['manager', 'janitor', 'medic', 'technician', 'security'], uses: 1, stock: 1, desc: 'Catch a calmed ghost without a fight. It only works on ghosts that were calmed first.' },
    bugspray: { name: 'Bug Spray', price: 20, icon: '🪳', roles: ['manager', 'janitor', 'medic', 'technician', 'security'], uses: 1, stock: 1, desc: 'Clears one floor roach infestation or ghost roaches on a person. Does not treat infestations inside elevators.' },
    rattrap: { name: 'Humane Rat Trap', price: 20, icon: '🐀', roles: ['manager', 'janitor', 'medic', 'technician', 'security'], uses: 1, stock: 1, desc: 'Humanely clears one floor rat infestation and its rats.' },
  };

  // Emergency services on the phone.
  const SERVICES = {
    rescue: { name: 'Rescue Team', icon: '🚒', price: 70, delay: 15, handles: ['trapped'] },
    ambulance: { name: 'Ambulance', icon: '🚑', price: 60, delay: 18, handles: ['injury'] },
    police: { name: 'Police', icon: '🚓', price: 50, delay: 22, handles: ['intruder', 'robber', 'bum', 'drunk', 'furious', 'drugvisitor', 'scumbag', 'blobfish', 'dick', 'porkhead', 'santa', 'grinch', 'slimey', 'bastard'] },
    exorcist: { name: 'Father Exorcist', icon: '✝️', price: 120, delay: 30, handles: ['ghost', 'shadow', 'possessed'] },
    ghostbusters: { name: 'Spectral Cleanup Crew', icon: '🚐', price: 1200, delay: 15, handles: ['ghost'], desc: 'Fighters split across ghosts and team up when possible. Base success by tier: 90%, 80%, 65%, 30%. Defeated fighters flee.' },
    coroner: { name: 'Coroner', icon: '⚰️', price: 150, delay: 20, handles: ['corpse'] },
    morguepatrol: { name: 'Morgue Patrol', icon: '🛻', price: 450, delay: 20, handles: ['corpse', 'petcorpse'], desc: 'Three collectors load all human, alien and animal corpses into one pickup before leaving.' },
    petCoroner: { name: 'Pet Coroner', icon: '🐾', price: 150, delay: 20, handles: ['petcorpse'] },
    buildingrepair: { name: 'Building Repair Crew', icon: '🏗️', price: 450, delay: 0, handles: ['roofdamage'] },
    firebrigade: { name: 'Fire Brigade', icon: '🚒', price: 90, delay: 12, handles: ['fire', 'burning'] },
    vending: { name: 'Vending Service', icon: '🚐', price: 75, delay: 15, handles: [] },
    vendingrepair: { name: 'Vending Repair Service', icon: '🔧', price: 75, delay: 15, handles: ['dispenserfault'] },
    cleaning: { name: 'Cleaning Crew', icon: '🧼', price: 1200, delay: 15, handles: [] },
    elevatorService: { name: 'Elevator Cleaning Service', icon: '🧹', price: 900, delay: 15, handles: [] },
    elevatorCleaning: { name: 'Elevator Cleaning Service', icon: '🧹', price: 900, delay: 15, handles: [] },
    elevatorCleaningCrew: { name: 'Elevator Cleaning Crew', icon: '🧰', price: 0, delay: 15, handles: [] },
    bugpatrol: { name: 'Bug Patrol', icon: '🪳', price: 150, delay: 15, handles: ['roaches'], desc: 'Treats infestations on the same floor within 48 pixels of the first target for 30 seconds; upgrades extend the visit.' },
    rodentcontrol: { name: 'Rodent Control', icon: '🐀', price: 150, delay: 15, handles: ['ratinfestation', 'rat'], desc: 'Humanely clears rats and infestations on the same floor within 48 pixels of the first target for 30 seconds; upgrades extend the visit.' },
  };

  const GHOST_TIERS = {
    1: { name: 'Timid Wisp', color: '#bdeeff', shade: '#76b4d6', width: 9, height: 10, cleanupChance: 0.9, managerCalmChance: 0.5, holyWaterChance: 1, minShift: 1, minShp: 0 },
    2: { name: 'Mournful Specter', color: '#b6e895', shade: '#6f9e70', width: 13, height: 14, cleanupChance: 0.8, managerCalmChance: 0.25, holyWaterChance: 1, minShift: 4, minShp: 0 },
    3: { name: 'Grinning Poltergeist', color: '#d8a5f2', shade: '#9661bb', width: 17, height: 14, cleanupChance: 0.65, managerCalmChance: 0.1, holyWaterChance: 0.75, minShift: 8, minShp: 2000 },
    4: { name: 'Super Ghost', color: '#ff8b93', shade: '#bb4c70', width: 23, height: 20, cleanupChance: 0.3, managerCalmChance: 0.03, holyWaterChance: 0.55, minShift: 12, minShp: 2000 },
  };

  const HIRE_PRICE = { janitor: 300, medic: 350, technician: 350, security: 500 };
  const CREW_ABILITIES = {
    rescue: { name: 'FREE RESCUE TEAM', levels: { manager: 4, technician: 4 } },
    ambulance: { name: 'FREE AMBULANCE', levels: { manager: 5, medic: 4 } },
    revive: { name: 'RAPID CREW REVIVE', levels: { manager: 5 } },
    exorcism: { name: 'EXORCISE ALL GHOSTS', levels: { manager: 6 } },
    speed: { name: 'MOP DASH', levels: { janitor: 4 } },
  };
  const MAX_PER_ROLE = 3;

  const UPGRADES = {
    vendingTraining: { name: 'Vending Machine Training', price: 150, icon: '🔧', desc: 'Train a technician to repair dispensers once they reach level 3.' },
    fireHero1: { name: 'Fire Hero IQ Zero I', price: 75, icon: '🧯', desc: 'Train selected staff: on an explicit fire order, fetch an extinguisher and tackle nearby fire tiles.' },
    fireHero2: { name: 'Fire Hero IQ Zero II', price: 100, icon: '🧯', desc: 'Train selected staff: Dumb-a-roll every 3 seconds while burning, with a 20% chance to extinguish themselves.' },
    fireHero3: { name: 'Fire Hero IQ Zero III', price: 125, icon: '🧯', desc: 'Train selected staff: Dumb-a-roll has a 40% chance to extinguish them.' },
    fireHero4: { name: 'Fire Hero IQ Zero IV', price: 150, icon: '🧯', desc: 'Train selected staff: no fire panic and a 65% Dumb-a-roll chance. Star Patrol has this tier by default.' },
    fireInstinct: { name: 'Staff Training: Fire Instinct', price: 75, icon: '🔥', desc: 'Train selected staff to refuse orders inside flames and stay outside burning areas.' },
    bugExpert1: { name: 'Staff Training: Bug Expert I', price: 75, icon: '🪳', desc: 'Automatically buy bug spray and treat floor infestations; 2 treatments per spray.' },
    bugExpert2: { name: 'Staff Training: Bug Expert II', price: 100, icon: '🪳', desc: 'Bug spray lasts for 3 treatments.' },
    bugExpert3: { name: 'Staff Training: Bug Expert III', price: 150, icon: '🪳', desc: 'Bug spray lasts for 5 treatments and can treat elevator infestations.' },
    ratExpert1: { name: 'Staff Training: Rat Catcher I', price: 75, icon: '🐀', desc: 'Automatically buy humane rat traps and treat floor infestations; 2 treatments per trap.' },
    ratExpert2: { name: 'Staff Training: Rat Catcher II', price: 100, icon: '🐀', desc: 'Rat traps last for 3 treatments.' },
    ratExpert3: { name: 'Staff Training: Rat Catcher III', price: 150, icon: '🐀', desc: 'Rat traps last for 5 treatments and can treat elevator infestations.' },
    bugPatrol2: { name: 'Bug Patrol II', price: 150, icon: '🪳', desc: 'Future visits send 2 agents for 60 seconds.' },
    bugPatrol3: { name: 'Bug Patrol III', price: 250, requires: 'bugPatrol2', icon: '🪳', desc: 'Future visits send 3 agents for 90 seconds.' },
    rodentControl2: { name: 'Rodent Control II', price: 150, icon: '🐀', desc: 'Future visits send 2 agents for 60 seconds.' },
    rodentControl3: { name: 'Rodent Control III', price: 250, requires: 'rodentControl2', icon: '🐀', desc: 'Future visits send 3 agents for 90 seconds.' },
    engineRoom: { name: 'Engine Modifications', price: 6000, icon: '⚙️', desc: 'Unlock the engine-room panel on B1. Technicians can inspect stuck elevators and trapped occupants.' },
    engineOverride1: { name: 'Engine Override Tier 1', price: 4500, requires: 'engineRoom', icon: '🚀', desc: 'Unlock a technician-operated override: elevators move 15% faster and normal wear per operation increases by 15%.' },
    cabinHeaters: { name: 'Cabin Heaters', price: 3000, icon: '🔥', desc: 'Unlock technician-controlled heating at the B1 storeroom panel for 15 seconds.' },
    cabinHeaters2: { name: 'Cabin Heaters II', price: 2500, requires: 'cabinHeaters', icon: '🔥', desc: 'Extend heating boosts to 30 seconds.' },
    cabinCooling: { name: 'Cabin Cooling', price: 3000, icon: '❄️', desc: 'Unlock technician-controlled cooling at the B1 storeroom panel for 15 seconds.' },
    cabinCooling2: { name: 'Cabin Cooling II', price: 2500, requires: 'cabinCooling', icon: '❄️', desc: 'Extend cooling boosts to 30 seconds.' },
    advancedMedkits: { name: 'Advanced Medikit Supply', price: 900, icon: '🚑', desc: 'Unlock single-use Advanced Medikits in dispensers to revive knocked-down staff, whatever the cause.' },
    fireSystems: { name: 'Fire Systems', price: 1500, unlock: 1, icon: '🚿', desc: 'Activate ceiling sprinklers once per shift to extinguish every fire outside server rooms. Electrical server fires need foam or firefighters.' },
    autoFireSystems: { name: 'Automatic Fire Systems', price: 1200, requires: 'fireSystems', icon: '🚿', desc: 'Automatically activate sprinklers at the first non-server fire each shift.' },
    fireSwitch: { name: 'Fire Switch', price: 1000, icon: '🚒', desc: 'Any crew member can use the B1 engine-room fire switch to call the Fire Brigade. Normal service fees apply.' },
    betterDispensers: { name: 'Better Dispensers', price: 900, icon: '📦', desc: 'Double the capacity of every dispenser item slot. Restock to fill the extra space.' },
    dispenserBios: { name: 'Dispenser BIOS Update', price: 600, icon: '💾', desc: 'Halve the chance of dispenser breakdowns caused by alien curiosity.' },
    betterCoffeeMachines: { name: 'Better Coffee Machines', price: 900, icon: '☕', desc: 'Coffee restores 30 stamina instead of 20; spills and breakdowns are less likely.' },
    passiveStamina: { name: 'Staff Stamina Replenishment', price: 300, icon: '☕', desc: 'Available staff gradually recover 5 stamina per game hour, even while working.' },
    bodySnatch: { name: 'Body Snatch', price: 150, icon: '🧲', desc: 'Staff and Star Patrol can drag unconscious people or bodies to a selected location. Click the character, choose a carrier, then click the destination.' },
    superCharger: { name: 'SUPER Charger', price: 1800, icon: '✨', desc: 'Gradually charge the SUPER meter during active shifts, even when trips are quiet.' },
    litterCarrier: { name: 'Litter Carrier', price: 1200, icon: '🛒', desc: 'Janitors collect up to nine bin bags on a wheeled cart before taking them to the waste lift.' },
    patrol: { name: 'Crew Auto-Patrol', price: 450, crewLevel: 3, icon: '🚶', desc: 'Enable patrol individually for level-3+ staff. They roam, intercept nearby jobs and take safe social breaks. Manual orders take priority.' },
    emergencyResponse: { name: 'Emergency Response', price: 450, unlock: 1, icon: '🚨', desc: 'Idle medics rush to serious injuries on their own, one after another, and the rescue team is called automatically for people stuck in elevators (normal call fee). Can be switched on and off once bought.' },
    medicalLiftPriority: { name: 'Ambulance Elevator Priority', price: 300, icon: '🚑', desc: 'Prioritize elevator pickup and delivery for ambulance crews and their patients.' },
    rescueLiftPriority: { name: 'Rescue Elevator Priority', price: 300, icon: '🚒', desc: 'Prioritize elevator pickup and delivery for rescue teams freeing trapped passengers.' },
    cctv: { name: 'CCTV Cameras', price: 1500, icon: '📹', desc: 'Intruders and shadows take 50% longer to strike.' },
    securityBooth: { name: 'Security Booth', price: 450, unlock: 3, requires: 'cctv', icon: '🛡️', desc: 'Unlock heavyset security guards from shift 3. Guards patrol CCTV sightings without Auto-Patrol, remove troublemakers and gain four levels of speed and power.' },
    animalWatch: { name: 'Animal Watch', price: 450, requires: 'cctv', icon: '🐾', desc: 'Enable individual janitors to spot loose dogs, chickens and reindeer across the tower and catch them. Manual orders take priority.' },
    floorCare: { name: 'Floor Care', price: 600, unlock: 1, icon: '🧽', desc: 'Order any staff member to look after one floor. They go there and handle the jobs they can do: janitors clean messes and jammed toilets, medics treat the injured, technicians fix lights and machines, and guards remove troublemakers. Manual orders take priority.' },
    starPatrol: { name: 'Star Patrol', price: 1500, unlock: 2, icon: '🛸', desc: 'A manager can call the Star Patrol during an alien invasion. Captain Tytus and recruits Piotrek and Michal land Eagle 5 on the roof, then join your roster to be commanded.' },
    roadworks: { name: 'Roadworks', price: 1500, unlock: 36, icon: '🚧', desc: 'A manager can call a road roller to flatten Suczygonov while he eats in B2.' },
    patrolMinigun: { name: 'Patrol Minigun', price: 600, requires: 'starPatrol', icon: '🔫', desc: 'Star Patrol fires twice as fast. Uses twice the firing stamina.' },
    valeRolls: { name: 'Marcus Vale II: Combat Rolls', price: 300, unlock: 5, icon: '🛡️', desc: 'Marcus automatically avoids 80% of explosion damage with a combat roll costing 6 stamina.' },
    valeRocket: { name: 'Marcus Vale III: Rocket Launcher', price: 600, unlock: 5, requires: 'valeRolls', icon: '🚀', desc: 'Marcus fires animated rockets with a giant explosion and 100 damage per direct hit.' },
    valeGrenades: { name: 'Marcus Vale: Grenades', price: 300, unlock: 5, icon: '💣', desc: 'Order Marcus to throw a grenade at a nearby hostile alien, Slimey or Bastard. Three-second fuse, 25 damage, 10 stamina and 15-second cooldown. The blast can harm others.' },
    patrolMartialArts: { name: 'Star Patrol Training: Kudarate and Hudo', price: 300, requires: 'starPatrol', icon: '🥋', desc: 'Cosmic martial arts training raises Star Patrol alien knockout chances from 50% to 75%.' },
    patrolGrenades: { name: 'Patrol Grenades', price: 300, requires: 'starPatrol', icon: '💣', desc: 'Throw a grenade at an alien within 60 pixels. Three-second fuse, 25 damage in a 30-pixel radius; friendly fire injures. Costs 10 stamina; 15-second cooldown.' },
    patrolBomb: { name: 'Patrol Bomb', price: 450, requires: 'starPatrol', icon: '💣', desc: 'Place a bomb within 16 pixels. Six-second fuse, 55-pixel radius. Instantly kills aliens; friendly fire injures only. Costs 20 stamina; 30-second cooldown.' },
    patrolDynamite: { name: 'Patrol Back-Dynamite', price: 450, requires: 'starPatrol', icon: '🧨', desc: 'Attach dynamite on contact with an alien or Porkhead. Choose a 3–120 second fuse; 50 damage to aliens in a 35-pixel radius. Costs 15 stamina; 20-second cooldown.' },
    patrolPooMine: { name: 'Artificial Poo Mines', price: 300, requires: 'starPatrol', icon: '💩', desc: 'Send a Patrol member to plant a decoy anywhere. Attracts available aliens within three floors and explodes after three seconds of sniffing: 35 damage in a 30-pixel radius. Costs 10 stamina; 15-second cooldown.' },
    patrolSelfPreservation: { name: 'Star Patrol Training: Self-Preservation', price: 300, requires: 'starPatrol', icon: '🛡️', desc: 'Train one selected Star Patrol member to return fire and dodge when targeted. A trained Tytus orders a retreat at critical health during combat. Purchased separately for each member.' },
    contract: { name: 'Hospital Contract', price: 1350, unlock: 4, icon: '🏥', desc: 'Emergency services arrive 40% faster and cost 30% less.' },
    blessed: { name: 'Blessed Foundation', price: 2700, unlock: 16, icon: '⛪', desc: 'Horror events 35% less likely.' },
    muzak: { name: 'Elevator Muzak', price: 900, icon: '🎵', desc: '+15% joy from every trip.' },
    lube: { name: 'Auto-Lubrication', price: 1950, unlock: 6, icon: '🛢️', desc: 'All elevator parts wear 30% slower.' },
    scales: { name: 'Overload Sensor', price: 1050, icon: '⚖️', desc: 'Buzzes when a cab reaches its six-person limit. Nobody can squeeze in.' },
    cooling3: { name: 'Cooling System (floor 3)', price: 1200, unlock: 3, icon: '❄️', desc: 'Server room 3 overheats 75% less often and twice as slowly.' },
    cooling13: { name: 'Cooling System (floor 13)', price: 1200, unlock: 9, icon: '❄️', desc: 'Server room 13 overheats 75% less often and twice as slowly.' },
    staffing: { name: 'Staff Expansion I', price: 2400, unlock: 3, icon: '👥', desc: 'Add one hiring slot each for janitors, medics and technicians. Hiring costs extra.' },
    staffing2: { name: 'Staff Expansion II', price: 4800, unlock: 16, icon: '👥', desc: 'Add one more hiring slot each for janitors, medics and technicians. Hiring costs extra.' },
    staffing3: { name: 'Staff Expansion III', price: 9600, unlock: 32, icon: '👥', desc: 'Add one more hiring slot each for janitors, medics and technicians. Hiring costs extra.' },
    refreshments: { name: 'Staff Refreshment Corner', price: 1050, unlock: 7, icon: '☕', desc: 'Hidden staff regain 10 stamina per game hour in the floor 1 hideout.' },
    recovery: { name: 'Staff Recovery Cots', price: 1800, unlock: 13, icon: '🛏️', desc: 'Hidden staff regain 6 HP per game hour in the floor 1 hideout.' },
    hideoutUpgrade: { name: 'Improved Staff Hideout', price: 2400, unlock: 10, icon: '🏠', desc: 'Hidden staff regain 10 extra stamina and 6 extra HP per game hour, in addition to existing hideout upgrades.' },
    restEquipment: { name: 'Rest Room Equipment', price: 1800, unlock: 8, icon: '🛏️', desc: 'Staff resting in the lobby recover stamina 50% faster and regain 12 HP per game hour.' },
    autoRecovery: { name: 'Automatic Staff Recovery', price: 1200, unlock: 2, icon: '☕', desc: 'At 25% stamina, staff buy coffee, then use a recovery chair until at least 75% before resuming their orders.' },
    survivalInstinct: { name: 'Staff Training: Survival Instinct', price: 150, icon: '🛡️', desc: 'Train the selected staff member to avoid B2 and its cars. Purchased separately for each staff member.' },
    dumpAPoo: { name: 'Staff Training: Dump-a-poo', price: 150, icon: '💩', desc: 'Train the selected staff member to drop poo down the shaft onto a corpse they dropped there, once per corpse, for 1,000 joy. Trained staff can also use Toilet Blow on a special NPC beside a working WC.' },
    toiletValve1: { name: 'Toilet Blow Valve I', price: 250, icon: '🚽', desc: 'Train the selected Dump-a-poo worker to use the B1 valve on a random toilet. Has a 50% chance to blast Voss. Requires Canteen Connection and Poo-tion.' },
    toiletValve2: { name: 'Toilet Blow Valve II', price: 400, icon: '🚽', desc: 'Train this worker to choose the toilet affected by the B1 valve. Always blasts Voss if he is inside.' },
    dumpAPee: { name: 'Staff Training: Dump-a-pee', price: 150, icon: '💧', desc: 'Train the selected staff member to drop pee down the shaft onto a corpse they dropped there, once per corpse, for 1,000 joy. Can be combined with Dump-a-poo on the same corpse.' },
    multitasking1: { name: 'Staff Training: Multitasking Tier 1', price: 150, icon: '📋', desc: 'Train this staff member to queue up to 3 orders, including the current order.' },
    multitasking2: { name: 'Staff Training: Multitasking Tier 2', price: 300, requires: 'multitasking1', icon: '📋', desc: 'Train this staff member to queue up to 6 orders; requires their Tier 1.' },
    multitasking3: { name: 'Staff Training: Multitasking Tier 3', price: 450, requires: 'multitasking2', icon: '📋', desc: 'Train this staff member to queue up to 9 orders; requires their Tier 2.' },
    lootLust: { name: 'Staff Training: Loot Lust', price: 100, icon: '💰', desc: 'Train the selected manager to seek tips, presents and celebrity bags when idle. Manual orders and recovery take priority.' },
    recallCrew: { name: 'Manager Training: Recall Crew', price: 100, icon: '📣', desc: 'Train the selected manager to call all hidden crew back to duty for 20 stamina.' },
    managerCarRespect1: { name: 'Staff Training: Manager Car Respect Tier 1', price: 150, icon: '🚘', desc: 'Train the selected manager to stop cars approaching from the direction they face. Cars wait until that manager leaves B2.' },
    managerCarRespect2: { name: 'Staff Training: Manager Car Respect Tier 2', price: 300, icon: '🚘', desc: 'Requires that manager’s Car Respect Tier 1. Cars also stop when approaching from behind.' },
    focusUnderPressure: { name: 'Focus Under Pressure', price: 300, icon: '🎯', desc: 'The camera no longer jumps to disappointed elevator passengers.' },
    managementIntelligence: { name: 'Management Intelligence', price: 300, unlock: 2, icon: '🧠', desc: 'Choose an eligible staff member or the nearest available worker when an incident has multiple assignment options.' },
    managerOverride1: { name: 'Manager Override Tier 1', price: 1200, icon: '🔑', desc: 'Request priority pickup for a selected manager from an elevator card. Other stops wait until the manager boards.' },
    managerOverride2: { name: 'Manager Override Tier 2', price: 2400, requires: 'managerOverride1', icon: '🔑', desc: 'Keep priority after pickup: the manager controls the elevator until leaving, then queued trips resume.' },
    staffOverride: { name: 'Staff Override Key', price: 1800, icon: '🔑', desc: 'Level-4+ staff can request priority pickup from an elevator card. Other stops resume when they board.' },
    roofFans1: { name: 'Roof Fans I', price: 1200, icon: '🌬️', desc: 'Keep cabin oxygen at or above 25%.' },
    roofFans2: { name: 'Roof Fans II', price: 2400, requires: 'roofFans1', icon: '🌬️', desc: 'Raise the minimum cabin oxygen to 35%.' },
    roofFans3: { name: 'Roof Fans III', price: 3600, requires: 'roofFans2', icon: '🌬️', desc: 'Raise the minimum cabin oxygen to 45%.' },
    extraToiletTier1: { name: 'Extra Toilets Tier 1', price: 2400, unlock: 1, icon: '🚽', desc: 'Builders install a new WC door on floor 26.' },
    extraToiletTier2: { name: 'Extra Toilets Tier 2', price: 4800, unlock: 1, requires: 'extraToiletTier1', icon: '🚽', desc: 'Builders install another WC door on floor 11.' },
    ...Object.fromEntries(SHOWER.floors.map((floor) => ['shower' + floor,
      { name: 'Shower Cabin (floor ' + floor + ')', price: SHOWER.price, unlock: 1, icon: '🚿',
        desc: 'Builders install a shower cabin for soiled visitors.' }])),
    canteenConnection: { name: 'Canteen Connection', price: 900, unlock: 1, icon: '🍽️', desc: 'Establish a connection to bribe canteen staff for favors. Unlocks the Poo-tion improvement.' },
    pooPotion: { name: 'Poo-tion', price: 150, requires: 'canteenConnection', icon: '🧪', desc: 'Install a shower, then click an eligible diner while they eat to add laxatives to their food.' },
    extraElevatorStop: { name: 'Extra Elevator Stop', price: 30000, unlock: 1, icon: '🚧', desc: 'Hire builders to add one passenger elevator stop on a selected floor.' },
    elevatorService: { name: 'Elevator Cleaning Service', price: 2400, unlock: 12, icon: '🧹', desc: 'A manager can call a professional elevator service once per shift to clean every dirty elevator.' },
    elevatorServiceCrew: { name: 'Elevator Cleaning Crew', price: 3600, unlock: 18, requires: 'elevatorService', icon: '🧰', desc: 'Maintains a dedicated elevator cleaning crew: a manager can dispatch available janitors to every dirty elevator without a call fee.' },
    divineReset: { name: 'Divine Reset', price: 6000, requires: 'engineRoom', icon: '✨', desc: 'Legacy improvement: the secret switch is now available from the first shift.' },
    cleaningCrew1: { name: 'Cleaning Crew I', price: 1200, unlock: 3, icon: '🧼', desc: 'Call one professional cleaner for floor messes and toilets once per shift.' },
    cleaningCrew2: { name: 'Cleaning Crew II', price: 2400, unlock: 9, requires: 'cleaningCrew1', icon: '🧼', desc: 'A second cleaner specializes in dirty toilets.' },
    cleaningCrew3: { name: 'Cleaning Crew III', price: 3600, unlock: 15, requires: 'cleaningCrew2', icon: '🧼', desc: 'A third cleaner services dirty elevators.' },
    inspiration1: { name: 'Inspiration I', price: 1200, unlock: 3, icon: '✨', desc: 'Once per shift, restore all available crew stamina.' },
    inspiration2: { name: 'Inspiration II', price: 2400, unlock: 9, requires: 'inspiration1', icon: '✨', desc: 'Once per shift, restore all available crew health.' },
    inspiration3: { name: 'Inspiration III', price: 3600, unlock: 15, requires: 'inspiration2', icon: '✨', desc: 'Once per shift, restore all available crew health and stamina.' },
    inspiration4: { name: 'Inspiration IV', price: 4800, unlock: 21, requires: 'inspiration3', icon: '✨', desc: 'Once per shift, restore available crew health and stamina and clear fear, injuries and cravings.' },
    joyConverter: { name: 'Joy-to-SHP Converter', price: 5000, icon: '✨', desc: 'Activate once per shift for ten simulation minutes: spend 10 joy per SHP removed, up to 1 SHP per second. Remaining time carries into the next shift; activations cannot overlap.' },
    vendingSync: { name: 'Vending Service Sync', price: 1200, icon: '📦', desc: 'A manager can call a vending technician to refill depleted machines in 5 seconds each.' },
    bonVoyageScoorvoala: { name: 'Bon voyage to Scoorvoala', price: 1000, fixedPrice: true, icon: '👻', desc: 'Purge an active Slimey companion ghost for $750. Does not affect Bastard ghosts.' },
    spectralCrew2: { name: 'Spectral Crew II', price: 1200, icon: '👻', desc: 'Future spectral cleanup calls bring two fighters in one vehicle.' },
    spectralCrew3: { name: 'Spectral Crew III', price: 2400, requires: 'spectralCrew2', icon: '👻', desc: 'Future spectral cleanup calls bring three fighters in one vehicle.' },
    spectralCrew4: { name: 'Spectral Crew IV', price: 3600, requires: 'spectralCrew3', icon: '👻', desc: 'Future spectral cleanup calls bring four fighters in one vehicle.' },
    spectralTraining1: { name: 'Spectral Training I', price: 1500, icon: '🎯', desc: 'Increase spectral fighters’ success chance against every ghost tier by 10 percentage points.' },
    spectralTraining2: { name: 'Spectral Training II', price: 3000, requires: 'spectralTraining1', icon: '🎯', desc: 'Increase spectral fighters’ success chance against every ghost tier by another 10 percentage points.' },
    spectralTraining3: { name: 'Spectral Training III', price: 4500, requires: 'spectralTraining2', icon: '🎯', desc: 'Increase spectral fighters’ success chance against every ghost tier by another 10 percentage points.' },
    emergencyLighting: { name: 'Emergency Hall Lighting', price: 1200, icon: '💡', desc: 'Automatically lights the halls slightly dimmer than normal during a power or lighting failure.' },
  };

  const STAFF_PROFESSIONS = {
    board: { name: 'CEO board', count: 6, floors: [20, 21, 22], activity: 'Board meeting' },
    leader: { name: 'Team leaders', count: 6, floors: [7, 8, 9], activity: 'Planning' },
    developer: { name: 'Developers', count: 6, floors: [4, 5, 6], activity: 'Coding' },
    tester: { name: 'Testers', count: 6, floors: [7, 8], activity: 'Testing' },
    devops: { name: 'DevOps', count: 2, floors: [3, 13], activity: 'Deploying' },
    designer: { name: 'Design', count: 3, floors: [9], activity: 'Designing' },
    cybersecurity: { name: 'Cybersecurity', count: 3, floors: [13, 17], activity: 'Security checks' },
    serviceDesk: { name: 'Service Desk', count: 8, floors: [4, 5], activity: 'Helping users' },
    backup: { name: 'Backup ops', count: 2, floors: [3, 13], activity: 'Verifying backups' },
    receptionist: { name: 'Receptionists', count: 2, floors: [0], activity: 'Reception' },
    secretary: { name: 'Secretaries', count: 4, floors: [20, 21], activity: 'Organising' },
    serverService: { name: 'Server service', count: 4, floors: [3, 13], activity: 'Servicing servers' },
    canteenService: { name: 'Canteen service', count: 4, floors: [2], activity: 'Serving food' },
  };
  const STAFF_SHIFTS = [{ start: 9, end: 17 }, { start: 15, end: 23.75 }];
  const MAX_AMBIENT_PEOPLE = 28;

  // Passenger kinds. Unlock day is spread over the 36-shift campaign.
  const PERSON_KINDS = {
    regular: { name: 'Tenant', weight: 10, unlock: 1, joy: 1.0, rageBelow: -1 },
    staff: { name: 'Staff', weight: 3, unlock: 1, joy: 1.0, rageBelow: 30, icon: '🧑‍🔧' },
    claustro: { name: 'Claustrophobic', weight: 2, unlock: 2, joy: 2.0, rageBelow: -1, icon: '😰', trappedDeath: 35 },
    ceo: { name: 'CEO', weight: 1.5, unlock: 4, joy: 1.6, rageBelow: 55, icon: '💼' },
    celebrity: { name: 'Celebrity', weight: 0, unlock: 1, joy: 1.6, rageBelow: -1, icon: '🎤' },
    // Bigots: grumpy, impatient and they cause far more trouble than happy tenants.
    bigot: { name: 'Bigot', weight: 1.2, unlock: 2, joy: 0.8, rageBelow: 45, icon: '🤬', startMood: 70, patienceMult: 1.4, troubleRate: 1 / 45 },
    drunk: { name: 'Drunk', weight: 0.2, unlock: 2, joy: 0, rageBelow: -1, icon: '🥴', troubleRate: 1 / 30 },
    drugvisitor: { name: 'Drug-affected visitor', weight: 0.08, unlock: 11, joy: 0, rageBelow: -1, icon: '😵' },
    // Animals wander in, ride the cabs and... leave presents. Clean it up or there is NO joy.
    dog: { name: 'Dog', weight: 1.0, unlock: 1, joy: 0.3, rageBelow: -1, icon: '🐕', animal: true, pooRate: 1 / 25, floorPooRate: 1 / 70, serviceTripRate: 1 / 90 },
    chicken: { name: 'Chicken', weight: 0.45, unlock: 3, joy: 0.3, rageBelow: -1, icon: '🐔', animal: true, pooRate: 1 / 40, floorPooRate: 1 / 90, eggChance: 0.15 },
    duck: { name: 'Duck', weight: 0.3, unlock: 3, joy: 0.3, rageBelow: -1, icon: '🦆', animal: true, pooRate: 1 / 40, floorPooRate: 1 / 90, eggChance: 0.15 },
    goose: { name: 'Goose', weight: 0.3, unlock: 3, joy: 0.3, rageBelow: -1, icon: '🪿', animal: true, pooRate: 1 / 40, floorPooRate: 1 / 90, eggChance: 0.15 },
    reindeer: { name: 'Reindeer', weight: 0.35, unlock: 1, joy: 0.5, rageBelow: -1, icon: '🦌', animal: true, pooRate: 1 / 35, floorPooRate: 1 / 50, giftChance: 0.4 },
  };
  const DOG_NAMES = ['Burek', 'Azor', 'Reksio', 'Szarik', 'Pimpek', 'Kluska'];
  const DOG_BREEDS = {
    mixed: { name: 'Mixed breed', coat: '#8d5a2b', shade: '#33251f', highlight: '#b47c49', ear: '#5a3a1a' },
    labrador: { name: 'Labrador', coat: '#e1b865', shade: '#a77a3b', highlight: '#f5d58b', ear: '#a77a3b' },
    shepherd: { name: 'German shepherd', coat: '#b47c49', shade: '#312824', highlight: '#d9a366', ear: '#312824' },
    dachshund: { name: 'Dachshund', coat: '#a54e2b', shade: '#5e281d', highlight: '#d77b4c', ear: '#5e281d' },
  };
  const CHICKEN_NAMES = ['Zosia', 'Kluseczka', 'Pani Kura', 'Gdakula', 'Jajcarka'];
  // Male / female characters: who is who (anything not listed falls back to the name prefix).
  const FEMALE_NAMES = ['Grażyna', 'Halina', 'Bożena', 'Wiesia', 'Danuta', 'Jadzia', 'Little Tosia', 'Dr. Lis', 'Prof. Kruk'];
  const CEO_NAMES = ['CEO Pan Prezes', 'CEO Mrs. Diamond', 'CEO Mr. Goldberg', 'CEO Lady Coppervale', 'CEO Dr. Moneybags'];

  // Incident definitions.
  const INCIDENTS = {
    trapped: { shp: 25, name: 'People trapped', icon: '🆘', role: null, work: 0, desc: 'Elevator stuck with people inside! Call the rescue team, then a technician repairs it.' },
    malfunction: { shp: 10, name: 'Elevator failure', icon: '⚙️', role: 'technician', work: 5, desc: 'Elevator broke down. Send a technician.' },
    dispenserfault: { shp: 8, name: 'Broken dispenser', icon: '🔧', role: 'technician', work: 6, desc: 'Alien curiosity broke a dispenser. A technician must repair it before purchases or restocking.' },
    injury: { shp: 20, name: 'Injured person', icon: '🩹', role: 'medic', work: 5, deadline: 90, desc: 'Light and medium injuries need a medic. Serious injuries need stabilization and an ambulance.' },
    burning: { shp: 5, name: 'Burning casualty', icon: '🔥', role: null, work: 0, desc: 'A panicking casualty is on fire! Use a staff extinguisher or call the Fire Brigade, then treat the burns.' },
    corpse: { shp: 25, name: 'Deceased person', icon: '⚰️', role: null, work: 0, desc: 'Call the coroner. Uncollected bodies rot, attract flies and generate SHP.' },
    petcorpse: { shp: 10, name: 'Deceased animal', icon: '🐾', role: null, work: 0, desc: 'Call the pet coroner to collect the animal.' },
    mess: { shp: 3, name: 'Mess', icon: '💩', role: 'janitor', work: 4, desc: 'Something slippery on the floor. Janitor!' },
    toiletjam: { shp: 8, name: 'Jammed toilet', icon: '🚽', role: 'janitor', work: 6, desc: 'The toilet is blocked. Send a janitor before desperate visitors use an elevator instead.' },
    showerjam: { shp: 8, name: 'Jammed shower', icon: '🚿', role: 'technician', work: 6, desc: 'The shower door is stuck. Send a technician to repair it.' },
    roaches: { shp: 15, name: 'Roach infestation', icon: '🪳', role: null, work: 0, desc: 'Bums can infest full bins and elevators at least 75% dirty. Infestations sicken visitors and spread to neighboring tiles every three minutes. Call Bug Patrol.' },
    ratinfestation: { shp: 12, name: 'Rat infestation', icon: '🐀', role: null, work: 0, desc: 'Bums may infest full bins and dirty elevators with rats. Rats roam the area and can be caught by staff. Call Rodent Control to clear the infestation.' },
    rat: { shp: 0, name: 'Rat', icon: '🐀', role: 'janitor', work: 2, desc: 'A rat is roaming nearby. Send a janitor or manager to catch it.' },
    overheat: { shp: 12, name: 'Server overheat', icon: '🔥', role: 'technician', work: 6, deadline: 75, desc: 'Servers overheating. Fix it or the elevators black out!' },
    lightsout: { shp: 8, name: 'Lights out', icon: '💡', role: 'technician', work: 6, desc: 'The lights have failed. Send a technician to the B1 engine room to restore them.' },
    intruder: { shp: 15, name: 'Intruder', icon: '🥷', role: 'manager', work: 0, deadline: 100, desc: 'A masked stranger lurks. Call the police; manager can stall him.' },
    ghost: { shp: 10, name: 'Ghost', icon: '👻', role: 'manager', work: 8, desc: 'Seeing ghosts drains stamina. Managers may calm ordinary ghosts (50/25/10/3% by tier) and holy water calms them for 3 minutes; calmed ghosts drift to B1 and can be caught with a Ghost Trap or spectral cleanup. Basement ghosts need holy water, an exorcist or spectral cleanup. A janitor can sweep away a knocked-out tier 1 or 2 ghost. Staff ghosts are harmless and stay near their profession workplaces; Slimey ghosts spit damaging green goo.', horror: true },
    shadow: { shp: 30, name: 'The Shadow', icon: '👤', role: null, work: 0, deadline: 120, desc: 'It drains crew life. Holy water or the exorcist only!', horror: true },
    possessed: { shp: 30, name: 'Possessed elevator', icon: '😈', role: null, work: 0, deadline: 120, desc: 'An elevator moves by itself! Holy water at the cabin or exorcist.', horror: true },
    robber: { shp: 20, name: 'Robber', icon: '💰', role: 'manager', work: 0, deadline: 80, desc: 'A robber is cracking the dispenser! Police, or the manager stalls him. Steals your cash!' },
    bum: { shp: 10, name: 'Bum', icon: '🧔', role: null, work: 0, desc: 'A smelly bum hops between the cabs and soils every one he rides (no joy!). Call the police, then let a janitor clean the cabs.' },
    furious: { shp: 10, name: 'Furious passenger', icon: '😡', role: 'security', work: 5, desc: 'A repeatedly disappointed passenger snapped. Contact can start a scuffle (10%): ordinary visitors are knocked out 50/50, special visitors win 75% of the time, aliens may laser them into a serious injury, and staff or services always knock them out. Send a level-4+ security guard or call the police.' },
    drunk: { shp: 5, name: 'Drunk', icon: '🥴', role: null, work: 0, desc: 'A drunk passenger is wandering the tower. Call the police.' },
    drugvisitor: { shp: 2, name: 'Drug-affected visitor', icon: '😵', role: null, work: 0, desc: 'Non-aggressive visitor roaming or resting. Call police before an overdose; afterward, send a medic and ambulance.' },
    roofdamage: { shp: 0, name: 'Damaged building', icon: '🏚️', role: null, work: 0, desc: 'Damage accumulates, raises SHP and fire risk, and limits elevator durability. Book repairs for shift end.' },
    fire: { shp: 30, name: 'Building fire', icon: '🔥', role: null, work: 0, desc: 'Flames grow and spread; crossing them burns people. Use foam, sprinklers or the Fire Brigade. Two burning floors lock all elevators and cut the power; switch on B1 emergency lights.' },
    disruptor: { shp: 20, name: 'Dirty receding bastard', icon: '🤨', role: 'manager', work: 6, desc: 'Slow, intoxicated troublemaker. The manager can tackle him for 50 HP, or security can escort him out using stamina. Other staff flee to the lobby and need new orders. Appears at most once per shift after every elevator exceeds 50% dirt, with a single 50% chance.' },
    scumbag: { shp: 12, name: 'Scumbag', icon: '🎒', role: 'security', work: 4, desc: 'From 2,000 SHP, groups of young adult vandals (1-2 at first, up to 2-4 from shift 15) enter offices and steal equipment, costing joy and adding SHP. They leave foul messes and start small fires. Send security or call police.' },
    marauder: { shp: 20, name: 'Mammoth Marauder', icon: '👜', role: 'security', work: 100, desc: 'A huge, slow fictional thief with a 30% chance to show up at every 1,333 SHP. Steals office supplies, reduces joy and adds SHP. Leaves after five simulation minutes. Police cannot remove this visitor: only security can win a stamina battle.' },
    daniel: { shp: 0, name: 'Daniel S.', icon: '🥊', role: 'manager', work: 100, desc: 'A fictional tiptoeing martial artist arrives at each 3000 total SHP and stays for three simulation minutes. Ordinary visitors risk injury; other special characters can be knocked out. Other staff lose half their stamina and flee to the hideout. The manager or security can win a stamina battle; police cannot remove him.' },
    blobfish: { shp: 0, name: 'Blobfish', icon: '📋', role: 'security', work: 5, desc: 'Visits on even shifts, sometimes alone. Arrives between 06:00 and 09:00 and leaves between 14:00 and 19:00. Harasses tenants and has 35 HP.' },
    dick: { shp: 0, name: 'Dick', icon: '💼', role: 'security', work: 5, desc: 'Visits on even shifts, sometimes alone. Arrives between 06:00 and 09:00 and leaves between 14:00 and 19:00. Harasses tenants and has 35 HP.' },
    porkhead: { shp: 0, name: 'Porkhead', icon: '👔', role: 'security', work: 5, desc: 'A grim blue-collar visitor who inspects bodily messes for vegan ingredients. Visits at 09:00 and 13:00 if absent, sometimes accompanies Blobfish or Dick, and eats at those times and randomly. Leaves at 17:00; security or police can escort him out.' },
    santa: { shp: 0, name: 'Drunken Santa', icon: '🎅', role: 'security', work: 5, desc: 'One 50% arrival chance per shift. This big, drunken Santa staggers around, harasses visitors, pees, vomits and sometimes knocks people out for 30 seconds. Call police, send security or use Knockout.' },
    grinch: { shp: 0, name: 'Grinch', icon: '🎁', role: 'security', work: 5, desc: 'A green present thief has one 50% arrival chance per shift. He steals Christmas presents, making children cry and generating SHP, then runs from police. Send security or use Knockout with a level-5 manager or level-3 security guard.' },
    towerEngineer: { shp: 0, name: 'Marcus Vale', icon: '🔧', role: null, work: 0, desc: 'A tower engineer confronting a saboteur.' },
    slimey: { shp: 0, name: 'Slimey', icon: '👽', role: null, work: 0, desc: 'Big, mean, very ugly and very fat. Slimeys return every seven shifts in stronger groups. Call Marcus Vale or Star Patrol; return their poo grenades within three seconds.' },
    bastard: { shp: 0, name: 'Bastard', icon: '🔫', role: null, work: 0, desc: 'Seven armed troublemakers arrive by helicopter on shift 13. They search the floors, use the toilets in small groups and shoot at people and other combatants.' },
    imperator: { shp: 0, name: 'Ghost Imperator', icon: '👑', role: null, work: 0, desc: 'The ruler of Endless Night throws plasma grenades and twists visitors in spectral goo. Marcus and Star Patrol can fight him.' },
    suczygonov: { shp: 0, name: 'Suczygonov', icon: '🐺', role: null, work: 0, desc: 'The 6,666-HP rotten werewolf throws visitors and spits venom while sitting: four-tile range, 60% accuracy, 20 damage. A shaft corpse covered with both Dump-a-pee and Dump-a-poo lures him into a two-minute meal.' },
    towerSaboteur: { shp: 0, name: 'Silas Voss', icon: '⚠️', role: null, work: 0, desc: 'A saboteur pursued by the tower engineer.' },
    cat: { shp: 1, name: 'Lost cat', icon: '🐈', role: 'janitor', work: 3, desc: "Mrs. Kowalska's cat escaped. Catch it for a joy bonus!", bonus: true },
  };

  const MESS_KINDS = ['coffee spill', 'broken jar of pickles', 'vomit', 'muddy footprints'];
  const ACCIDENT_DETAILS = [
    'tripped over an imaginary step',
    'lost a duel with a revolving door',
    'slipped while chasing a runaway sandwich',
    'tried to race the elevator and lost to the stairs',
    'sat on a chair that had other plans',
  ];
  const HORROR_MESS_KINDS = ['ectoplasm', 'GET OUT written in blood', 'grave soil'];

  const TUNING = {
    dogInvasionShp: 4000,
    dogInvasionCount: 20,
    birdInvasionShp: 5000,
    birdInvasionCount: 20,
    responderLiftWaitSeconds: 12,
    priorityResponderLiftWaitSeconds: 45,
    policeCatchSeconds: 3,
    gameMinutesPerSecond: 3, // 24h shift = 480 s at 1x
    shiftStartHour: 6,
    shiftMinutes: 1440,
    lastDay: 36, // survive 36 shifts to win.
    nightmareDays: [13, 26, 36], // shift 13 is THE NIGHTMARE; 36 is the final one.
    startMoney: 500,
    priceIncreasePerShift: 0.03,
    improvementPriceAcceleration: 0.0005,
    basePopulation: 50,
    populationFinal: 110, // tenants on the final shift (linear growth in between)
    riskFinal: 3.6, // haunt/break multiplier on the final shift (linear from 1)
    tripsPerPersonPerDay: 2.55,
    elevatorSpeed: 2.5, // floors per second
    doorTime: 0.3,
    dwellTime: 1.0,
    elevatorCapacity: 6,
    crewLoveChance: 0.15,
    crewLoveSeconds: 6,
    emergencyLoveChance: 0.25,
    emergencyLoveSeconds: 30,
    furiousAfter: 2, // patience timeouts before a passenger becomes furious
    managerCalmCost: 10,
    managerSlapChance: 0.1,
    managerCalmXp: 3,
    staffCalmStamina: 10,
    furiousScuffleChance: 0.1,
    furiousSpecialWinChance: 0.25,
    furiousAlienLaserChance: 0.3,
    furiousSecurityLevel: 4,
    loveReliefShp: 300, // relief dates can appear when SHP is at least this high and joy has gone quiet
    loveReliefSeconds: 360,
    loveReliefBase: 20,
    loveReliefMax: 80,
    shpCashPenaltyPer: 10000, // trip cash loses 1% per 100 SHP...
    shpCashPenaltyMax: 0.3, // ...up to 30%
    shpReliefRate: 0.004, // extra SHP removed by positive tasks, as a share of current SHP
    shpReliefMax: 12,
    positiveTaskJoy: 15,
    tipChance: 0.08,
    tipSeconds: 240,
    tipMax: 10,
    celebrityBagCarryChance: 0.6,
    celebrityBagDropRate: 1 / 45,
    celebrityBagSeconds: 300,
    celebrityBagMax: 10,
    loversSpawnSeconds: 1800,
    loversWaitSeconds: 90,
    loversJamSeconds: 12,
    loversJoy: 600,
    roofCrewCableDamage: 10,
    fireGrowSeconds: 20,
    fireSpreadSeconds: 30,
    fireCrewDamagePerSecond: 1,
    fireNpcDamagePerSecond: 8,
    burningDamagePerSecond: 5,
    fireIgnitionRate: 0.3,
    burningContactSeconds: 1,
    burningSpreadSeconds: 4,
    burningDeathSeconds: 20,
    fireSpraySeconds: 6,
    roofFireChance: 0.6,
    walkSpeed: 22, // px per second
    stairsSecondsPerFloor: 2.2,
    patienceSeconds: 100,
    trappedFaintAfter: 60,
    trappedCrewHealthPerSecond: 0.5,
    trappedCrewStaminaPerSecond: 1,
    trappedCrewHeartAttackChance: 0.1,
    baseBreakChance: 0.00035, // per floor travelled
    repairRate: 12, // durability points per second
    repairCostPerPoint: 0.25,
    crewXpThresholds: [0, 30, 75, 135, 210, 300],
    crewXpPerJob: 10,
    crewAbilityCooldown: 30,
    crewAbilityStamina: { 4: 10, 5: 20, 6: 30 },
    janitorSpeedDuration: 10,
    patrolPauseSeconds: 6,
    animalCatchSeconds: 1,
    securityPower: [8, 11, 15, 20],
    securityMaleChance: 0.8,
    securityStaminaPerSecond: 5,
    marauderStaminaPerSecond: 10,
    ghostCalmSeconds: 180,
    ghostFloatSeconds: 0.4,
    hauntingChance: 0.25,
    hauntingPeeChance: 0.25,
    hauntingStaminaPerSecond: 1,
    ghostAttackInterval: 8,
    ghostAttackChance: 0.3,
    ghostAttackRange: 45,
    ghostFaintChance: 0.2,
    ghostGooStickChance: 0.5,
    toiletBlowRange: 32,
    slimeyGhostHitChance: 0.25,
    slimeyGhostRange: 120,
    slimeyGhostDamage: 3,
    staffShowerHealth: 15,
    staffShowerStamina: 30,
    staffShowerCooldown: 60,
    ghostRoachStaminaPerSecond: 1,
    coffinPurgePrice: 10000,
    slimeyGhostPurgePrice: 750,
    scumbagShp: 2000,
    scumbagGroupMax: 4,
    marauderMilestone: 1333,
    marauderChance: 0.3,
    marauderVisitSeconds: 300,
    danielMilestone: 3000,
    danielVisitSeconds: 180,
    danielInjuryChance: 0.2,
    danielSpecialChance: 0.3,
    danielKnockoutSeconds: 30,
    invasionStartSeconds: 60,
    curvidoodlerHp: 200,
    curvidoodlerDamage: 15,
    curvidoodlerAccuracy: 0.2,
    scoorvivijHp: 1000,
    scoorvivijTentacleDamage: 7,
    scoorvivijTentacleAccuracy: 0.3,
    scoorvivijThrowDamage: 30,
    scoorvivijKnockoutChance: 0.1,
    alienWaveMilestone: 3000,
    curiousWaveMilestone: 10000,
    alienWaveChance: 0.5,
    curiousHp: 50,
    perveesaurusHp: 50,
    curiousInspectSeconds: 4,
    curiousAccidentChance: 0.4,
    curiousTreeFireChance: 0.15,
    curiousTreeKoChance: 0.15,
    curiousDispenserBreakChance: 0.5,
    patrolXpThresholds: [0, 10, 25, 45, 70, 100, 140, 190, 250],
    patrolLevelBonus: 20,
    patrolKillXp: 5,
    valeXpThresholds: [0, 10, 25, 45, 70, 100, 140],
    valeLevelBonus: 20,
    valeKillXp: 5,
    valeKungfuriiorStamina: 25,
    valeKungfuriiorSeconds: 30,
    valeHideStamina: 20,
    valeHideRestore: 30,
    valeHideCooldownSeconds: 180,
    valeRevivalStamina: 50,
    valeRevivalCooldownSeconds: 180,
    alienHp: 25,
    raperozaurusHp: 500,
    raperozaurusLaserDamage: 7,
    raperozaurusLaserChance: 0.3,
    alienLaserDamage: 5,
    curvinoxRetaliationInterval: 3,
    curvinoxRetaliationChance: 0.5,
    curvinoxRetaliationHitChance: 0.1,
    curvinoxPatrolDamage: 6,
    spaceAmbulanceArrival: 3,
    spaceAmbulanceTreatment: 30,
    alienPartySeconds: 120,
    starPatrolCost: 500,
    valeCost: 1000,
    slimeyHp: 1000,
    slimeyLaserRange: 48,
    slimeyLaserDamage: 15,
    slimeyLaserHitChance: 0.15,
    slimeyGrenadeDamage: 30,
    slimeyGrenadeRadius: 32,
    slimeyGrenadeReturnDamage: 300,
    patrolHitChance: 0.3,
    patrolDamage: 5,
    patrolFireInterval: 0.2,
    patrolFireStamina: 2,
    patrolWalkStamina: 0.4,
    patrolBurgerSeconds: 30,
    patrolBurgerRate: 3,
    patrolRange: 40,
    patrolTrickRange: 48,
    crewArrestChance: 0.25,
    danielGhostFleeChance: 0.5,
    danielGhostKnockoutSeconds: 30,
    danielStaminaPerSecond: 6,
    donutCravingSeconds: 90,
    donutStamina: 60,
    harasserShpThreshold: 1000,
    harasserVisitSeconds: 180,
    porkDepartureHour: 17,
    harassmentSeconds: 5,
    harasserCabPeeRate: 0.004,
    vomitAnimationSeconds: 0.8,
    bodilyAnimationSeconds: 1.5,
    pooPotionBurstSeconds: 1.2,
    furnitureThrowSeconds: 12,
    furnitureFlightSeconds: 2,
    furnitureHitChance: 0.3,
    furnitureHitDamage: 20,
    holidayVisitSeconds: 180,
    santaMischiefSeconds: 14,
    santaGiftSeconds: 45,
    dirtyToiletAccidentSeconds: 300,
    lightsOutSeconds: 420,
    ghostTerrorSeconds: 10,
    darknessPanicSeconds: 15,
    darknessPanicRate: 0.01,
    santaKnockoutChance: 0.2,
    knockoutStamina: 25,
    grinchStealSeconds: 3,
    childrenCrySeconds: 30,
    childrenScuffleSeconds: 2,
    harasserSpreadSeconds: 20,
    harasserTogetherDistance: 60,
    seatedStaminaPerHour: 15,
    funnyFireSeconds: 900,
    elevatorReinforcementMax: 4,
    elevatorReinforcementPrice: 200,
    overloadMax: 3, // impatient people squeeze in up to this many over capacity
    overloadStuckChance: 0.012, // per floor per extra passenger: cab gets stuck
    overloadFallBelow: 30, // overloaded + weakest part below this = it may FALL
    overloadFallChance: 0.04, // per floor per extra passenger, scaled by how worn it is
    dirtPerTrip: 0.7, // cab filth added per passenger
    filthyAt: 75, // a cab this dirty disgusts everybody (SHP!)
    cleanRate: 20, // dirt removed per second by a janitor
    crewRegen: 1,
    staminaDrainPerHour: 5,
    coffeeStamina: 35,
    foodStamina: 60,
    sleepMinutes: 240,
    basementShift: 16,
    staffAccidentSeconds: 240,
    ghostStaminaShock: 20,
    ghostFearSeconds: 10,
    hideoutStaminaPerHour: 10,
    hideoutHealthPerHour: 6,
    improvedHideoutStaminaPerHour: 10,
    improvedHideoutHealthPerHour: 6,
    restEquipmentSpeed: 1.5,
    restEquipmentHealthPerHour: 12,
    corpseRotSeconds: 30,
    corpseShpSeconds: 10,
    roofStrikeShift: 25,
    roofStrikeSeconds: 1200,
    roofStrikeFallSeconds: 1.5,
    roofShpSeconds: 30,
    roofDurabilityLoss: 10,
    roofMinDurability: 60,
    fireSeconds: 1200,
    maxIncidentsBase: 2,
    // Joy multiplier: every `comboStep` utterly happy trips in a row add `comboBonus`, capped at `comboMax`.
    utterlyHappy: 90,
    comboStep: 5,
    comboBonus: 0.25,
    comboMax: 3,
    superPerTrip: 1.5, // SUPER bar points per utterly happy trip (times the joy multiplier)
    superDrainPerShp: 0.5, // SHP drains the SUPER bar
    coolGrace: 12, // seconds without an utterly happy trip before bars cool down
    superCoolRate: 1.5, // SUPER bar points lost per second while cooling
    comboCoolEvery: 10, // while cooling, lose one multiplier tier this often
  };

  const BASTARD_WAVE = {
    day: 13,
    arrivalMinute: 60,
    rappelSeconds: 5,
    topWaitSeconds: 60,
    floorWaitSeconds: 60,
    stairsSecondsPerFloor: 2,
    pistol: { hp: 200, damage: 6, hitChance: 0.3, fireInterval: 1.2, range: 170 },
    shotgun: { hp: 250, damage: 15, hitChance: 0.3, fireInterval: 3, range: 48 },
    machinegun: { hp: 300, damage: 5, hitChance: 0.3, fireInterval: 0.2, range: 170 },
    headshotChance: 0.05,
    toiletBlownFireIntervalMultiplier: 3,
    toiletBlownAccuracyMultiplier: 0.5,
    toiletInterval: 45,
    toiletUseSeconds: 12,
    members: [
      { name: 'The Velvet Viper', weapon: 'pistol', look: 'velvetViper' },
      { name: 'Count Cringula', weapon: 'pistol', look: 'countCringula' },
      { name: 'Doctor Dreadful', weapon: 'pistol', look: 'doctorDreadful' },
      { name: 'The Plot Twist', weapon: 'pistol', look: 'plotTwist' },
      { name: 'Lord Side-Eye', weapon: 'pistol', look: 'lordSideEye' },
      { name: 'Duke Boomboom', weapon: 'shotgun', look: 'dukeBoomboom' },
      { name: 'Baron Blunderbuss', weapon: 'shotgun', look: 'baronBlunderbuss' },
    ],
    secondDay: 21,
    secondArrivalMinute: 120,
    secondMembers: [
      { name: 'Blue Uniform: Orlov', weapon: 'shotgun', look: 'blue' },
      { name: 'Blue Uniform: Sarek', weapon: 'shotgun', look: 'blue' },
      { name: 'Blue Uniform: Jarek', weapon: 'shotgun', look: 'blue' },
      { name: 'Blue Uniform: Miro', weapon: 'shotgun', look: 'blue' },
      { name: 'Red Uniform: Koval', weapon: 'machinegun', look: 'red' },
      { name: 'Red Uniform: Draz', weapon: 'machinegun', look: 'red' },
    ],
    thirdDay: 33,
    finalDay: 35,
    grenadier: { hp: 250, damage: 25, fireInterval: 6, range: 130 },
    rocket: { hp: 1000, damage: 35, fireInterval: 6, range: 170 },
    shellRadius: 30,
    shellSpeed: 200,
    grenadeFuseSeconds: 1.5,
    bossGrenadeSeconds: 8,
    bossCanteenMinutes: 5,
    bossCanteenInterval: 60,
    bossMealSeconds: 30,
    bossToiletWaitSeconds: 60,
    bossReviveSeconds: 30,
    bossExchangeSeconds: 3,
    bossBlastExtraSeconds: 4,
    pooTionJoy: 10000,
    retreatInterval: 120,
    washedFloorMinutes: 2,
    shpRelief: 0.7,
    thirdMembers: [
      { name: 'White Suit: Kurt', weapon: 'machinegun', look: 'white' },
      { name: 'White Suit: Uwe', weapon: 'machinegun', look: 'white' },
      { name: 'White Suit: Fritz', weapon: 'shotgun', look: 'white' },
      { name: 'White Suit: Otto', weapon: 'shotgun', look: 'white' },
      { name: 'White Suit: Boris', weapon: 'grenadier', look: 'white' },
      { name: 'Dietrich Voss', weapon: 'rocket', look: 'dietrich', boss: true },
    ],
    finalMembers: [
      { name: 'Papa Voss', weapon: 'shotgun', look: 'papa', boss: true, grenades: true, hp: 2000 },
      { name: 'Helmut Voss', weapon: 'rocket', look: 'helmut', boss: true },
      { name: 'Red Uniform: Klaus', weapon: 'machinegun', look: 'red' },
      { name: 'Red Uniform: Horst', weapon: 'machinegun', look: 'red' },
      { name: 'Red Uniform: Gunter', weapon: 'machinegun', look: 'red' },
    ],
  };
  // Wave numbers: 1 shift 13, 2 shift 21, 3 shift 33, 4 and 5 are the two stages of shift 35.
  BASTARD_WAVE.waves = {
    1: BASTARD_WAVE.members,
    2: BASTARD_WAVE.secondMembers,
    3: BASTARD_WAVE.thirdMembers,
    4: BASTARD_WAVE.members,
    5: BASTARD_WAVE.finalMembers,
  };

  // SUUUPER events fire when the SUPER bar is fully loaded.
  const SUPER_EVENTS = {
    golden: { name: 'GOLDEN HOUR', icon: '🌟', desc: 'All trips give double joy for 40 s!' },
    angel: { name: 'GUARDIAN ANGEL', icon: '😇', desc: 'Every elevator repaired to 100% and all horrors banished!' },
    celebrity: { name: 'CELEBRITY VISIT', icon: '🎤', desc: 'A celebrity visits: +2000 joy and $250! They may drop a bag for the manager to collect for $60–$120 or 3 XP.' },
    investor: { name: 'MYSTERY INVESTOR', icon: '🎩', desc: 'A stranger in a top hat leaves a briefcase of cash!' },
    pizza: { name: 'PIZZA PARTY', icon: '🍕', desc: 'Crew fully healed and caffeinated for 60 s!' },
    rest: { name: 'ETERNAL REST', icon: '🕊️', desc: 'The dead sleep: no horror events for 90 s.' },
  };

  const ROOF_EVENTS = {
    missile: {
      name: 'Return-to-sender missile',
      warning: 'A cartoon missile is falling toward the roof! The address label says: RETURN TO SENDER.',
      impact: 'BOOM! The roof lost an argument with express delivery.',
      injuries: ['was bonked by a ceiling tile marked FRAGILE', 'was flattened by an emergency inflatable cactus', 'tried to catch the chandelier with a breakfast tray'],
    },
    meteorite: {
      name: 'Meteorite',
      warning: 'A meteorite is falling toward the roof! The universe has mistaken the tower for a bowling pin.',
      impact: 'BOOM! A celestial bowling ball has checked into the penthouse.',
      injuries: ['was ambushed by a bouncing moon pebble', 'was buried in a very small avalanche of office cushions', 'lost a duel with a flying astronomy textbook'],
    },
  };
  const FIRE_CAUSES = {
    burning: ['A burning casualty ignited the floor.'],
    spread: ['Flames took the stairs. Apparently they have no patience for elevators.'],
    missile: ['A hot missile fragment has started an unsolicited office barbecue.'],
    meteorite: ['A glowing space pebble set the carpet alight. The universe refuses to pay the cleaning bill.'],
    server: ['A server rack tried to calculate infinity. The cooling fan resigned and the cables caught fire.'],
    damage: ['Rain found the roof crater, then the wiring. The wiring was not amused.'],
    arson: ['A vandal set the office wastebasket alight. Send help before the flames spread.'],
    alien: ['An alien laser set a litter bin on fire.'],
    explosion: ['An explosion left a small fire.'],
    funny: ['Someone microwaved a trophy to warm up their career. The break room is on fire.',
      'The office toaster declared war on a bagel. Firefighters are now the referees.',
      'A motivational candle took "burn with ambition" far too literally.',
      'The photocopier tried to print a barbecue invitation. It supplied the barbecue.'],
  };

  KOE.config = {
    ROOF_EVENTS, FIRE_CAUSES, LOUNGES, REST_CHAIRS, FIRE_EXTINGUISHERS, TOILETS, EXTRA_TOILETS, SHOWER, WC, CANTEEN, ENGINE_PANEL, TOILET_VALVE, VOSS_GHOST, BASTARD_WAVE, DIVINE_SWITCH, DIVINE_RESET_COST, STAFF_STORE, TEMPERATURE_PANEL, BIN_X, LITTER_LIFT_X, BIN_CAPACITY, WASTE_BAG_SECONDS, RESTOCK_SECONDS, EXTINGUISH_SECONDS,
    SUPER_EVENTS,
    FLOORS, MIN_FLOOR, FLOOR_H, ROOF_H, UNDER_H, WORLD_W, WORLD_H,
    FLOOR_TYPES, FLOOR_INFO, ELEVATORS, PARTS, MODELS, ROLES, MYSTERY_PRICE, TUNING_PRICES, ELEVATOR_TUNING_SECONDS, RARE_CABIN_ABILITIES, CABIN_ABILITIES, MYSTERY_NAMES, CONSTRUCTION,
    STAIRS_X, STAIRS_W, SHAFT_X0, SHAFT_W, LEFT_DOORS, RIGHT_DOORS, STAFF_QUARTERS_FLOOR, STAFF_QUARTERS_X, STAFF_HIDEOUT_FLOOR, STAFF_HIDEOUT_X, DISPENSER_X,
    CREW_NAMES, PEOPLE_NAMES, DISPENSER_FLOORS, DISPENSER_COOLDOWN, COFFEE_MACHINES, ITEMS, SERVICES, PERSON_KINDS, STAFF_PROFESSIONS, STAFF_SHIFTS, MAX_AMBIENT_PEOPLE, CEO_NAMES, DOG_NAMES, DOG_BREEDS, CHICKEN_NAMES, FEMALE_NAMES, CHRISTMAS_FLOORS, FURNITURE,
    HIRE_PRICE, CREW_ABILITIES, MAX_PER_ROLE, UPGRADES, INCIDENTS, GHOST_TIERS, MESS_KINDS, ACCIDENT_DETAILS, HORROR_MESS_KINDS, TUNING,
  };
})(typeof window !== 'undefined' ? window : globalThis);
