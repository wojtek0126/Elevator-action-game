/* The King of Elevators — static game data and tuning constants.
 * Classic script (no modules) so the game also runs from file://.
 * Exposes everything on the global KOE namespace (window or globalThis). */
(function (G) {
  'use strict';
  const KOE = (G.KOE = G.KOE || {});

  const FLOORS = 30; // L (0) + 1..29
  const FLOOR_H = 24; // world pixels per floor
  const ROOF_H = 40;
  const UNDER_H = 64; // street + old cemetery under the building
  const WORLD_W = 384;
  const WORLD_H = ROOF_H + FLOORS * FLOOR_H + UNDER_H;

  // Floor plan. Index = floor number.
  const FLOOR_TYPES = [];
  for (let f = 0; f < FLOORS; f++) {
    let t;
    if (f === 0) t = 'lobby';
    else if (f === 1 || f === 10 || f === 19) t = 'service';
    else if (f === 2 || f === 16) t = 'storage';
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
  const DISPENSER_X = 100;

  // 6 passenger elevators + 1 service elevator. Not every elevator reaches every floor!
  const ELEVATORS = [
    { id: 'A', name: 'Low A', floors: range(0, 12) },
    { id: 'B', name: 'Low B', floors: range(0, 12) },
    { id: 'C', name: 'High C', floors: [0].concat(range(12, 29)) },
    { id: 'D', name: 'High D', floors: [0].concat(range(12, 29)) },
    { id: 'E', name: 'Even E', floors: range(0, 29).filter((f) => f % 2 === 0) },
    { id: 'F', name: 'Grand F', floors: range(0, 29) },
    { id: 'S', name: 'Service', floors: range(0, 29), service: true },
  ];

  const PARTS = ['motor', 'cable', 'brakes', 'doors'];

  const MODELS = {
    rattlebox: { name: 'Rattlebox 1962', price: 0, speed: 1.0, wear: 1.0, breaks: 1.0, joy: 1.0, capacity: 6, color: '#8a6d3b', desc: 'Came with the building. Smells like 1962.' },
    steady: { name: 'SteadyLift S2', price: 600, speed: 1.15, wear: 0.7, breaks: 0.55, joy: 1.15, capacity: 6, color: '#4a7fb5', desc: 'Boring. Reliable. Boringly reliable.' },
    titan: { name: 'Titan Pro X', price: 1300, speed: 1.35, wear: 0.5, breaks: 0.35, joy: 1.3, capacity: 8, color: '#b54a4a', desc: 'Fast, roomy, plays smooth jazz.' },
    seraphim: { name: 'Seraphim Glass', price: 2600, speed: 1.5, wear: 0.35, breaks: 0.15, joy: 1.6, capacity: 8, color: '#e6d27a', desc: 'Blessed glass cabin. Ghosts cannot possess it.', blessed: true },
  };

  const ROLES = {
    manager: { name: 'Manager', color: '#222244', icon: '👔', speed: 1.0, skills: 'Can do everything at half speed, use every dispenser item, stall criminals and phone for help.' },
    janitor: { name: 'Janitor', color: '#3c8c3c', icon: '🧹', speed: 1.0, skills: 'Cleans messes fast and catches lost cats.' },
    medic: { name: 'Medic', color: '#e8e8e8', icon: '⛑️', speed: 1.1, skills: 'Heals: stabilizes the injured and restores health of hurt crew nearby.' },
    technician: { name: 'Technician', color: '#d9822b', icon: '🔧', speed: 0.95, skills: 'Repairs: broken elevators, worn parts, overheating servers.' },
  };

  const CREW_NAMES = ['Zbyszek', 'Grażyna', 'Mietek', 'Halina', 'Janusz', 'Bożena', 'Krzysiek', 'Wiesia', 'Heniek', 'Danuta', 'Rysiek', 'Jadzia'];
  const PEOPLE_NAMES = ['Mr. Nowak', 'Ms. Kowalska', 'Dr. Lis', 'Mrs. Wiśniewska', 'Mr. Bąk', 'Ms. Zając', 'Mr. Wójcik', 'Grandpa Edek', 'Ms. Kamińska', 'Mr. Lewandowski', 'Little Tosia', 'Mr. Dąbrowski', 'Ms. Pawlak', 'Mr. Sowa', 'Prof. Kruk', 'Ms. Wrona'];

  // Vending dispensers (role-restricted like a workplace vending machine).
  const DISPENSER_FLOORS = [0, 5, 10, 14, 19, 25];
  const DISPENSER_COOLDOWN = 30; // seconds
  const ITEMS = {
    coffee: { name: 'Black Coffee', price: 10, icon: '☕', roles: ['manager', 'janitor', 'medic', 'technician'], uses: 1, desc: 'Walk 50% faster for 40 s.' },
    medkit: { name: 'First Aid Kit', price: 25, icon: '🩹', roles: ['manager', 'medic'], uses: 2, desc: 'Medic works 2x faster; lets the manager stabilize injuries.' },
    toolbox: { name: 'Pro Toolbox', price: 25, icon: '🧰', roles: ['manager', 'technician'], uses: 3, desc: 'Repairs 2x faster.' },
    mop: { name: 'Turbo Mop', price: 15, icon: '🪣', roles: ['manager', 'janitor'], uses: 3, desc: 'Cleans 2x faster.' },
    holywater: { name: 'Holy Water', price: 40, icon: '💧', roles: ['manager', 'janitor', 'medic', 'technician'], uses: 1, desc: 'Banishes ghosts, shadows and possessions instantly.' },
  };

  // Emergency services on the phone.
  const SERVICES = {
    rescue: { name: 'Rescue Team', icon: '🚒', price: 70, delay: 15, handles: ['trapped'] },
    ambulance: { name: 'Ambulance', icon: '🚑', price: 60, delay: 18, handles: ['injury'] },
    police: { name: 'Police', icon: '🚓', price: 50, delay: 22, handles: ['intruder', 'robber'] },
    exorcist: { name: 'Father Exorcist', icon: '✝️', price: 120, delay: 30, handles: ['ghost', 'shadow', 'possessed'] },
  };

  const HIRE_PRICE = { janitor: 300, medic: 350, technician: 350 };
  const MAX_PER_ROLE = 3;

  const UPGRADES = {
    cctv: { name: 'CCTV Cameras', price: 500, icon: '📹', desc: 'Intruders and shadows take 50% longer to strike.' },
    contract: { name: 'Hospital Contract', price: 450, icon: '🏥', desc: 'Emergency services arrive 40% faster and cost 30% less.' },
    blessed: { name: 'Blessed Foundation', price: 900, icon: '⛪', desc: 'Horror events 35% less likely.' },
    muzak: { name: 'Elevator Muzak', price: 300, icon: '🎵', desc: '+15% joy from every trip.' },
    lube: { name: 'Auto-Lubrication', price: 650, icon: '🛢️', desc: 'All elevator parts wear 30% slower.' },
    cooling3: { name: 'Cooling System (floor 3)', price: 400, icon: '❄️', desc: 'Server room 3 overheats 75% less often and twice as slowly.' },
    cooling13: { name: 'Cooling System (floor 13)', price: 400, icon: '❄️', desc: 'Server room 13 overheats 75% less often and twice as slowly.' },
  };

  // Passenger kinds. Unlock day is spread over the 36-shift campaign.
  const PERSON_KINDS = {
    regular: { name: 'Tenant', weight: 10, unlock: 1, joy: 1.0, rageBelow: -1 },
    staff: { name: 'Staff', weight: 3, unlock: 1, joy: 1.0, rageBelow: 30, icon: '🧑‍🔧' },
    claustro: { name: 'Claustrophobic', weight: 2, unlock: 2, joy: 2.0, rageBelow: -1, icon: '😰', trappedDeath: 35 },
    ceo: { name: 'CEO', weight: 1.5, unlock: 4, joy: 1.6, rageBelow: 55, icon: '💼' },
  };
  const CEO_NAMES = ['CEO Pan Prezes', 'CEO Mrs. Diamond', 'CEO Mr. Goldberg', 'CEO Lady Morawiecka', 'CEO Dr. Moneybags'];

  // Incident definitions.
  const INCIDENTS = {
    trapped: { name: 'People trapped', icon: '🆘', role: null, work: 0, desc: 'Elevator stuck with people inside! Call the rescue team, then a technician repairs it.' },
    malfunction: { name: 'Elevator failure', icon: '⚙️', role: 'technician', work: 5, desc: 'Elevator broke down. Send a technician.' },
    injury: { name: 'Injured person', icon: '🩸', role: 'medic', work: 5, deadline: 90, desc: 'Someone is hurt! Medic to stabilize + call an ambulance.' },
    mess: { name: 'Mess', icon: '💩', role: 'janitor', work: 4, desc: 'Something slippery on the floor. Janitor!' },
    overheat: { name: 'Server overheat', icon: '🔥', role: 'technician', work: 6, deadline: 75, desc: 'Servers overheating. Fix it or the elevators black out!' },
    intruder: { name: 'Intruder', icon: '🥷', role: 'manager', work: 0, deadline: 100, desc: 'A masked stranger lurks. Call the police; manager can stall him.' },
    ghost: { name: 'Ghost', icon: '👻', role: 'manager', work: 8, desc: 'A ghost scares people. Manager can calm it, holy water banishes it.', horror: true },
    shadow: { name: 'The Shadow', icon: '👤', role: null, work: 0, deadline: 120, desc: 'It drains crew life. Holy water or the exorcist only!', horror: true },
    possessed: { name: 'Possessed elevator', icon: '😈', role: null, work: 0, deadline: 120, desc: 'An elevator moves by itself! Holy water at the cabin or exorcist.', horror: true },
    robber: { name: 'Robber', icon: '💰', role: 'manager', work: 0, deadline: 80, desc: 'A robber is cracking the dispenser! Police, or the manager stalls him. Steals your cash!' },
    cat: { name: 'Lost cat', icon: '🐈', role: 'janitor', work: 3, desc: "Mrs. Kowalska's cat escaped. Catch it for a joy bonus!", bonus: true },
  };

  const MESS_KINDS = ['coffee spill', 'broken jar of pickles', 'vomit', 'muddy footprints'];
  const HORROR_MESS_KINDS = ['ectoplasm', 'GET OUT written in blood', 'grave soil'];

  const TUNING = {
    gameMinutesPerSecond: 3, // 24h shift = 480 s at 1x
    shiftStartHour: 6,
    shiftMinutes: 1440,
    lastDay: 36, // survive 36 shifts to win.
    nightmareDays: [13, 26, 36], // shift 13 is THE NIGHTMARE; 36 is the final one.
    startMoney: 500,
    basePopulation: 50,
    populationFinal: 110, // tenants on the final shift (linear growth in between)
    riskFinal: 3.6, // haunt/break multiplier on the final shift (linear from 1)
    tripsPerPersonPerDay: 3,
    elevatorSpeed: 2.5, // floors per second
    doorTime: 0.3,
    dwellTime: 1.0,
    walkSpeed: 22, // px per second
    stairsSecondsPerFloor: 2.2,
    patienceSeconds: 100,
    trappedFaintAfter: 60,
    baseBreakChance: 0.00035, // per floor travelled
    repairRate: 12, // durability points per second
    repairCostPerPoint: 0.25,
    crewRegen: 1,
    maxIncidentsBase: 2,
  };

  KOE.config = {
    FLOORS, FLOOR_H, ROOF_H, UNDER_H, WORLD_W, WORLD_H,
    FLOOR_TYPES, FLOOR_INFO, ELEVATORS, PARTS, MODELS, ROLES,
    STAIRS_X, STAIRS_W, SHAFT_X0, SHAFT_W, LEFT_DOORS, RIGHT_DOORS, DISPENSER_X,
    CREW_NAMES, PEOPLE_NAMES, DISPENSER_FLOORS, DISPENSER_COOLDOWN, ITEMS, SERVICES, PERSON_KINDS, CEO_NAMES,
    HIRE_PRICE, MAX_PER_ROLE, UPGRADES, INCIDENTS, MESS_KINDS, HORROR_MESS_KINDS, TUNING,
  };
})(typeof window !== 'undefined' ? window : globalThis);
