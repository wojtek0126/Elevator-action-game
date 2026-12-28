/* The King of Elevators — pure simulation core (no DOM).
 * Everything lives in one JSON-serialisable `state` object so saves are trivial.
 * Transient UI notifications are pushed to state.events (never saved). */
(function (G) {
  'use strict';
  const KOE = (G.KOE = G.KOE || {});
  const C = KOE.config;
  const T = C.TUNING;
  const tripFloorCache = new Map();
  const ALIEN_NAMES = { curvinox: 'Curvinox', scoorvol: 'Scoorvol', doodlosaur: 'Doodlosaur', perveesaurus: 'Perveesaurus', suckodoodler: 'Suckodoodler', raperozaurus: 'Raperozaurus', peselosaurus: 'Peselosaurus', grumpol: 'Grumpol' };
  function incidentName(inc) {
    if (inc.type !== 'corpse') return C.INCIDENTS[inc.type].name;
    if (inc.sceneVictim && Object.values(ALIEN_NAMES).includes(inc.victim)) return 'Deceased alien';
    if (Number.isInteger(inc.crewVictim) || inc.staffId !== undefined) return 'Deceased staff';
    return C.INCIDENTS.corpse.name;
  }
  const CABIN_ABILITY_NAMES = {
    oxygen: 'Oxygen regeneration', temperature: 'Temperature regulation', joy: 'Passenger joy', clean: 'Slow cleaning', repair: 'Slow repair',
    unjammable: 'Unjammable', claustro: 'Claustrophobic-friendly', fire: 'Fire-immune', cold: 'Cold-immune',
    grandpa: 'Grandpa-friendly', seraphim: 'Seraphim-glassed', unbreacable: 'Unbrea-cable',
  };
  const ALIEN_KILL_LABELS = {
    selfLaser: 'Alien killed by own laser', alienLaser: 'Alien killed by another alien', accident: 'Alien curiosity accident',
    patrolGun: 'Alien killed by Star Patrol gunfire', cqc: 'Alien killed by CQC execution',
    shaft: 'Alien dropped down the service shaft',
    grenade: 'Alien killed by grenade', bomb: 'Alien killed by bomb',
    dynamite: 'Alien killed by dynamite', mine: 'Alien killed by poo mine', police: 'Alien killed by police',
    negotiation: 'Alien killed after negotiation',
  };
  const SPECIAL_ACHIEVEMENTS = new Set(['incident:disruptor', 'incident:marauder', 'incident:daniel',
    'incident:blobfish', 'incident:dick', 'incident:porkhead', 'incident:santa', 'incident:grinch', 'incident:towerEngineer',
    'incident:towerSaboteur', 'visitor:ceo']);
  const ACHIEVEMENTS = [
    ...Object.entries(C.INCIDENTS).map(([key, def]) => ({ id: 'incident:' + key, group: 'Incidents', label: def.name, reward: 50 })),
    ...Object.entries(C.PERSON_KINDS).filter(([key]) => !['regular', 'staff', 'drunk', 'drugvisitor', 'celebrity'].includes(key))
      .map(([key, def]) => ({ id: 'visitor:' + key, group: 'Visitors', label: def.name, reward: 50 })),
    ...Object.entries(C.SERVICES).map(([key, def]) => ({ id: 'service:' + key, group: 'Services', label: def.name, reward: 50 })),
    { id: 'roach:clear', group: 'Events', label: 'Clear a roach infestation', reward: 100 },
    { id: 'roach:building', group: 'Events', label: 'Roach-free building', reward: 200 },
    ...Object.entries(C.UPGRADES).map(([key, def]) => ({ id: 'upgrade:' + key, group: 'Improvements', label: def.name, reward: 100 })),
    ...Object.entries(ALIEN_NAMES).map(([key, name]) => ({ id: 'alien:' + key, group: 'Aliens', label: 'Spot ' + name, reward: 100 })),
    ...Object.entries(ALIEN_NAMES).map(([key, name]) => ({ id: 'alienDefeat:' + key, group: 'Alien eliminations', label: 'Defeat ' + name, reward: 100 })),
    { id: 'alienDefeat:slimey', group: 'Alien eliminations', label: 'Defeat Slimey', reward: 100 },
    ...Object.entries(ALIEN_KILL_LABELS).map(([key, label]) => ({ id: 'alienKill:' + key, group: 'Alien eliminations', label, reward: 100 })),
    ...Object.entries(C.MODELS).map(([key, def]) => ({ id: 'elevatorModel:' + key, group: 'Elevators', label: def.name, reward: 100 })),
    ...Object.entries({ special: 'Special mystery elevator', rare: 'Rare elevator', ultraRare: 'Ultra-rare elevator', legendary: 'Legendary elevator' })
      .map(([key, label]) => ({ id: 'elevatorRarity:' + key, group: 'Elevators', label, reward: 100 })),
    ...Object.entries(CABIN_ABILITY_NAMES).map(([key, name]) => ({ id: 'elevatorAbility:' + key, group: 'Elevators', label: 'Cabin ability: ' + name, reward: 100 })),
    ...Object.entries(C.SUPER_EVENTS).map(([key, def]) => ({ id: 'super:' + key, group: 'Events', label: def.name, reward: 100 })),
    ...Object.entries(C.ROOF_EVENTS).map(([key, def]) => ({ id: 'roof:' + key, group: 'Events', label: def.name, reward: 500 })),
    { id: 'event:dogs', group: 'Events', label: 'Dog invasion', reward: 500 },
    { id: 'event:birds', group: 'Events', label: 'Bird invasion', reward: 500 },
    { id: 'event:divineReset', group: 'Events', label: 'Divine reset', reward: 500 },
    { id: 'event:lovers', group: 'Events', label: 'Lovers visit', reward: 100 },
    { id: 'event:date', group: 'Events', label: 'Lovers in the elevator', reward: 100 },
    { id: 'event:crewLove', group: 'Events', label: 'Crew romance', reward: 100 },
    { id: 'event:poisoning', group: 'Events', label: 'Canteen food poisoning', reward: 100 },
    { id: 'event:tower', group: 'Events', label: 'Tower blackout encounter', reward: 500 },
    { id: 'event:bullies', group: 'Events', label: 'Blobfish and Dick arrive together', reward: 500 },
    { id: 'event:porkDrop', group: 'Events', label: 'Porkhead shaft drop', reward: 100 },
    { id: 'event:dumpAPoo', group: 'Events', label: 'Dump-a-poo', reward: 100 },
    { id: 'event:dumpAPee', group: 'Events', label: 'Dump-a-pee', reward: 100 },
    { id: 'event:toiletBlow', group: 'Events', label: 'Toilet Blow', reward: 100 },
    { id: 'event:children', group: 'Events', label: 'Children fight the Grinch', reward: 100 },
    { id: 'event:furniture', group: 'Events', label: 'Ghost throws furniture', reward: 100 },
    { id: 'event:crossedRays', group: 'Events', label: 'Crossed spectral rays', reward: 500 },
    ...[1, 2, 3].flatMap((wave) => [
      { id: 'saga:wave' + wave, group: 'Events', label: 'Encounter assassin wave ' + wave, reward: 100 },
      { id: 'saga:wave' + wave + ':clear', group: 'Events', label: 'Defeat assassin wave ' + wave, reward: 500 },
    ]),
    { id: 'saga:voss', group: 'Events', label: 'Defeat Ditrich Voss', reward: 1000 },
    { id: 'catch:ghost', group: 'Milestones', label: 'Catch a ghost', reward: 100 },
    { id: 'catch:highGhost', group: 'Milestones', label: 'Catch a tier 3 or 4 ghost', reward: 500 },
    ...['dog', 'chicken', 'duck', 'goose', 'reindeer', 'cat'].map((key) => ({ id: 'catch:' + key, group: 'Milestones', label: C.PERSON_KINDS[key]?.name || C.INCIDENTS[key].name, reward: 50, action: 'Catch' })),
    { id: 'toilet:1', group: 'Milestones', label: 'Clean a toilet', reward: 50 },
    { id: 'toilet:10', group: 'Milestones', label: 'Clean 10 toilets', reward: 100 },
    { id: 'presents:50', group: 'Milestones', label: 'Collect 50 presents', reward: 500 },
    ...Array.from({ length: T.lastDay / 3 }, (_, i) => ({
      id: 'shift:' + ((i + 1) * 3), group: 'Milestones', label: 'Survive shift', number: (i + 1) * 3,
      reward: (i + 1) * 3 === T.lastDay ? 500 : 100,
    })),
  ].map((achievement) => ({
    ...achievement,
    reward: achievement.reward * (SPECIAL_ACHIEVEMENTS.has(achievement.id) ? 5 : achievement.group === 'Events' ? 3 : 2),
  }));
  const ACHIEVEMENT_BY_ID = Object.fromEntries(ACHIEVEMENTS.map((achievement) => [achievement.id, achievement]));
  const newAchievements = () => ({ unlocked: { 'elevatorModel:rattlebox': true }, toilets: 0, presents: 0, upgradesIndexed: true, collectionIndexed: true });

  function unlockAchievement(s, id) {
    const achievement = ACHIEVEMENT_BY_ID[id];
    if (s.achievements.unlocked[id]) return;
    s.achievements.unlocked[id] = true;
    s.money += achievement.reward;
    s.stats.moneyDay += achievement.reward;
    emit(s, 'good', 'Achievement unlocked: ' + achievement.label + (achievement.number ? ' ' + achievement.number : '') + ' · +$' + achievement.reward + '!');
  }
  function pooPotionMess(s, inc, kind = 'poo skidmarks') {
    if (kind === 'poo burst') {
      addIncident(s, 'mess', inc.floor, inc.x, { kind, foul: true, seenPeople: [] });
      emit(s, 'alarm', (C.INCIDENTS[inc.type]?.name || inc.name) + ' burst with poo! Nearby visitors are disgusted.',
        { floor: inc.floor, x: inc.x });
    } else if (!s.incidents.some((item) => item.type === 'mess' && item.kind === kind &&
        item.floor === inc.floor && Math.abs(item.x - inc.x) < 12)) {
      addIncident(s, 'mess', inc.floor, inc.x, { kind, foul: true });
    }
    inc.stains = { ...(inc.stains || {}), poo: true };
    startBodilyAnimation(inc, 'poo');
  }

  function pooPotionToilet(s, floor) {
    let mess = dirtyToilet(s, floor);
    if (!mess) {
      const toilet = toiletLocations(s).find((spot) => spot.floor === floor);
      mess = addIncident(s, 'mess', floor, toilet.x,
        { kind: 'dirty toilet', foul: true, dirt: { poo: 0, pee: 0, vomit: 0 } });
    }
    mess.dirt.poo = Math.min(100, mess.dirt.poo + rint(s, 55, 85));
  }

  function pooPotionTarget(s, inc) {
    const distance = (spot) => Math.abs(spot.floor - inc.floor) * C.FLOOR_H + Math.abs(spot.x - inc.x);
    const toilet = toiletLocations(s).sort((a, b) => distance(a) - distance(b))[0];
    if (inc.type === 'santa') {
      const available = toiletLocations(s).filter((spot) => toiletAvailable(s, spot.floor))
        .sort((a, b) => distance(a) - distance(b))[0];
      const destination = available || toilet;
      return { phase: 'toilet', floor: destination.floor, x: destination.x };
    }
    if (toilet && toiletAvailable(s, toilet.floor)) return { phase: 'toilet', floor: toilet.floor, x: toilet.x };
    const bin = s.bins.slice().sort((a, b) => distance(a) - distance(b))[0];
    return { phase: 'bin', floor: bin.floor, x: bin.x };
  }

  function activatePooPotion(s, incidentId) {
    const inc = s.incidents.find((item) => item.id === incidentId);
    if (!s.upgrades.canteenConnection) return { ok: false, msg: 'Buy Canteen Connection first.' };
    if (!s.upgrades.pooPotion) return { ok: false, msg: 'Buy Poo-tion first.' };
    if (!s.showers.length) return { ok: false, msg: 'Install a shower cabin before using Poo-tion.' };
    const worker = s.crew.find((item) => item.id === incidentId);
    if (worker?.state === 'meal' && canteenSeated(worker) && worker.hp > 0 && !worker.exhausted && !worker.terror &&
        !heldHostage(s, worker.id) && !s.over && !s.won && !s.dayEnded) {
      worker.state = 'idle';
      worker.mealRemaining = 0;
      worker.stains = { ...(worker.stains || {}), poo: true };
      startBodilyAnimation(worker, 'poo');
      startCrewShower(s, worker);
      s.joyTotal += 250;
      s.stats.joyDay += 250;
      emit(s, 'alarm', worker.name + ' needs a shower after the Poo-tion!', { floor: worker.floor, x: worker.x });
      return { ok: true, msg: 'Poo-tion activated on ' + worker.name + '.' };
    }
    const alien = s.invasion?.aliens.find((item) => item.id === incidentId);
    if (alien?.state === 'active' && alien.grumpol?.phase === 'eating' && canteenSeated(alien) && !alien.heldBy && !alien.fallen &&
        !alien.lift && !s.over && !s.won && !s.dayEnded) {
      alien.grumpol.phase = 'return';
      alien.grumpol.poo = true;
      alien.grumpol.t = 0;
      alien.grumpol.target = null;
      alien.stains = { ...(alien.stains || {}), poo: true };
      startBodilyAnimation(alien, 'poo');
      delete alien.canteenSeat;
      emit(s, 'alarm', 'Grumpol rushes back to the rocket!', { floor: alien.floor, x: alien.x });
      return { ok: true, msg: 'Poo-tion activated on Grumpol.' };
    }
    if (alien?.state === 'active' && alien.pesel?.phase === 'eating' && canteenSeated(alien) && !alien.heldBy && !alien.fallen &&
        !alien.lift && !s.over && !s.won && !s.dayEnded) {
      for (const visitor of s.invasion.aliens.filter((a) =>
        (a.id === alien.id || a.id === alien.pesel.partner) && a.state === 'active')) {
        visitor.pesel.phase = 'return';
        visitor.pesel.poo = true;
        visitor.pesel.t = 0;
        visitor.stains = { ...(visitor.stains || {}), poo: true };
        startBodilyAnimation(visitor, 'poo');
        delete visitor.canteenSeat;
      }
      emit(s, 'alarm', 'The Peselosaurus pair rushes back to their rocket!', { floor: alien.floor, x: alien.x });
      return { ok: true, msg: 'Poo-tion activated on Peselosaurus.' };
    }
    if (alien?.state === 'active' && alien.alienMeal?.phase === 'eating' && canteenSeated(alien) && !alien.heldBy && !alien.fallen &&
        !alien.lift && !s.over && !s.won && !s.dayEnded) {
      alien.alienMeal.phase = 'waiting';
      alien.alienMeal.timer = 0;
      alien.stains = { ...(alien.stains || {}), poo: true };
      startBodilyAnimation(alien, 'poo');
      const shower = s.showers.slice().sort((a, b) => Math.abs(a.floor - alien.floor) - Math.abs(b.floor - alien.floor))[0];
      alien.showerVisit = { phase: 'travel', floor: shower.floor, order: null, timer: 0 };
      s.joyTotal += 250;
      s.stats.joyDay += 250;
      emit(s, 'alarm', ALIEN_NAMES[alien.type] + ' needs a shower after the Poo-tion!', { floor: alien.floor, x: alien.x });
      return { ok: true, msg: 'Poo-tion activated on ' + ALIEN_NAMES[alien.type] + '.' };
    }
    if (inc?.type === 'bum' && inc.bumShower?.phase === 'eating' && canteenSeated(inc) && !inc.escortedBy &&
        !inc.detained && !policeHolding(s, inc) && !(inc.knockoutT > 0) && !securityWorkers(s, inc).length &&
        !s.over && !s.won && !s.dayEnded) {
      inc.bumShower.phase = 'shower';
      inc.bumShower.timer = 0;
      inc.bumShower.pooed = true;
      inc.stains = { ...(inc.stains || {}), poo: true };
      startBodilyAnimation(inc, 'poo');
      s.joyTotal += 250;
      s.stats.joyDay += 250;
      emit(s, 'alarm', 'The bum runs to the shower after the Poo-tion!', { floor: inc.floor, x: inc.x });
      return { ok: true, msg: 'Poo-tion activated on the bum.' };
    }
    const person = s.people.find((item) => item.id === incidentId);
    if (person && person.dining?.phase === 'eating' && canteenSeated(person) && person.state === 'dining' &&
        !person.escortedBy && !person.frozenBy && !person.terror && !person.abandoned &&
        !policeHoldingPerson(s, person) && !heldHostage(s, person.id) && !s.over && !s.won && !s.dayEnded) {
      if (person.scorecarder) {
        const target = pooPotionTarget(s, { ...person, type: 'santa' });
        person.scorecarderPotion = { phase: 'toilet', burst: rnd(s) < 0.25, trailT: 0 };
        person.dining.toilet = target.floor;
        diningTrip(s, person, 'toilet', target.floor);
        if (person.scorecarderPotion.burst) pooPotionMess(s, person, 'poo burst');
        s.joyTotal += 250;
        s.stats.joyDay += 250;
        emit(s, 'alarm', 'Scorecarder bolts for the WC after the Poo-tion!', { floor: person.floor, x: person.x });
        return { ok: true, msg: 'Poo-tion activated on Scorecarder.' };
      }
      const returnDest = person.dining.returnDest;
      person.dining = null;
      person.dest = returnDest;
      person.state = 'walkOut';
      person.stains = { ...(person.stains || {}), poo: true };
      startBodilyAnimation(person, 'poo');
      if (rnd(s) < 0.25) visitorAccident(s, person, 'poo', 'Poo-tion');
      startNPCWash(s, person);
      s.joyTotal += 250;
      s.stats.joyDay += 250;
      emit(s, 'alarm', person.name + ' needs a shower after the Poo-tion!', { floor: person.floor, x: person.x });
      return { ok: true, msg: 'Poo-tion activated on ' + person.name + '.' };
    }
    if (!inc || !canteenSeated(inc) || !(HARASSER_TYPES.includes(inc.type) && inc.routine === 'eating' ||
        inc.type === 'santa' && inc.santaMeal?.phase === 'eating') || inc.pooPotion ||
          inc.knockoutT > 0 || inc.escortedBy || inc.detained || policeHolding(s, inc) || securityWorkers(s, inc).length ||
        s.over || s.won || s.dayEnded) {
      return { ok: false, msg: 'Poo-tion only works on an available NPC while they are eating.' };
    }
    const target = pooPotionTarget(s, inc);
    Object.assign(inc, {
      pooPotion: { phase: target.phase, targetFloor: target.floor, targetX: target.x, timer: 0,
        burst: rnd(s) < 0.25, trailT: 0 },
      target: null,
      harassT: 0,
      mode: 'roaming',
    });
    if (inc.type === 'santa') {
      inc.santaMeal.phase = 'waiting';
      inc.santaMeal.timer = 0;
    } else {
      inc.routine = 'done';
      inc.routineT = 0;
      inc.wcFloor = null;
    }
    delete inc.lift;
    delete inc.porkInspect;
    s.joyTotal += 250;
    s.stats.joyDay += 250;
    if (inc.pooPotion.burst) pooPotionMess(s, inc, 'poo burst');
    emit(s, 'alarm', C.INCIDENTS[inc.type].name + ' bolts for the ' +
      (target.phase === 'toilet' ? 'WC' : 'nearest bin') + ' after the Poo-tion!', { floor: inc.floor, x: inc.x });
    emit(s, 'good', 'Poo-tion activated: +250 joy.');
    return { ok: true, msg: 'Poo-tion activated on ' + C.INCIDENTS[inc.type].name + '.' };
  }

  function disgustAtPoo(s, mess) {
    if (mess.kind !== 'poo burst') return;
    for (const person of s.people) {
      if (C.PERSON_KINDS[person.kind]?.animal || person.floor !== mess.floor ||
          Math.abs(person.x - mess.x) > 40 || mess.seenPeople.includes(person.id)) continue;
      mess.seenPeople.push(person.id);
      person.mood = Math.max(0, person.mood - 8);
      person.disgustedT = 3;
      emit(s, 'alarm', person.name + ' is disgusted by the poo!', { floor: person.floor, x: person.x });
    }
  }

  function moveHarasserTo(s, inc, targetFloor, targetX, dt, speed) {
    if (inc.floor !== targetFloor) {
      if (inc.mode === 'stairs') {
        inc.stairsT += dt * speed;
        if (inc.stairsT >= T.stairsSecondsPerFloor - 1e-7) {
          inc.stairsT = 0;
          inc.floor += Math.sign(targetFloor - inc.floor);
          if (inc.floor === targetFloor) inc.mode = 'roaming';
        }
      } else if (walk(inc, STAIRS_CX, T.walkSpeed * speed, dt, s)) {
        inc.targetFloor = targetFloor;
        inc.mode = 'stairs';
        inc.stairsT = 0;
      }
      return false;
    }
    inc.mode = 'roaming';
    inc.targetFloor = targetFloor;
    inc.targetX = targetX;
    inc.face = Math.sign(targetX - inc.x) || inc.face || 1;
    return walk(inc, targetX, T.walkSpeed * speed, dt, s);
  }

  function updatePooPotion(s, inc, dt, speed) {
    const potion = inc.pooPotion;
    if (!potion || inc.escortedBy || inc.detained || policeHolding(s, inc)) return;
    if (potion.burst && ['toilet', 'bin'].includes(potion.phase)) {
      potion.trailT -= dt;
      if (potion.trailT <= 0) {
        if (inc.floor !== 0 || Math.abs(inc.x - 10) > 8) pooPotionMess(s, inc);
        potion.trailT = 1.2;
      }
    }
    if (potion.phase === 'toilet' && !toiletAvailable(s, potion.targetFloor) && inc.type === 'santa') {
      const available = toiletLocations(s).filter((spot) => toiletAvailable(s, spot.floor))
        .sort((a, b) => Math.abs(a.floor - inc.floor) * C.FLOOR_H + Math.abs(a.x - inc.x) -
          (Math.abs(b.floor - inc.floor) * C.FLOOR_H + Math.abs(b.x - inc.x)))[0];
      if (available) {
        potion.targetFloor = available.floor;
        potion.targetX = available.x;
      }
    } else if (potion.phase === 'toilet' && !toiletAvailable(s, potion.targetFloor)) {
      const bin = s.bins.slice().sort((a, b) =>
        Math.abs(a.floor - inc.floor) * C.FLOOR_H + Math.abs(a.x - inc.x) -
        (Math.abs(b.floor - inc.floor) * C.FLOOR_H + Math.abs(b.x - inc.x)))[0];
      potion.phase = 'bin';
      potion.targetFloor = bin.floor;
      potion.targetX = bin.x;
      potion.trailT = 0;
      emit(s, 'info', C.INCIDENTS[inc.type].name + ' found the WC occupied and is running for a bin.',
        { floor: inc.floor, x: inc.x });
    }
    if (['toilet', 'bin'].includes(potion.phase)) {
      if (!moveHarasserTo(s, inc, potion.targetFloor, potion.targetX, dt, speed)) return;
      inc.stains = { ...(inc.stains || {}), poo: true };
      if (potion.phase === 'toilet' && toiletAvailable(s, potion.targetFloor)) {
        potion.phase = 'shake';
        potion.timer = 3;
        if (inc.type !== 'santa') inc.routine = 'done';
        emit(s, 'alarm', C.INCIDENTS[inc.type].name + ' is shaking in the WC!', { floor: inc.floor, x: inc.x });
      } else if (potion.phase === 'toilet' && inc.type === 'santa') {
        return;
      } else if (potion.phase === 'toilet') {
        const bin = s.bins.slice().sort((a, b) =>
          Math.abs(a.floor - inc.floor) * C.FLOOR_H + Math.abs(a.x - inc.x) -
          (Math.abs(b.floor - inc.floor) * C.FLOOR_H + Math.abs(b.x - inc.x)))[0];
        potion.phase = 'bin';
        potion.targetFloor = bin.floor;
        potion.targetX = bin.x;
      } else {
        const bin = s.bins.find((item) => item.floor === inc.floor);
        if (bin) {
          bin.fill = Math.min(C.BIN_CAPACITY, Math.max(1, bin.fill));
          bin.dirty = true;
          bin.stinkT = Math.max(bin.stinkT || 0, bin.porkBag ? 30 : 15);
          if (bin.porkBag && !bin.porkPooed) {
            bin.porkPooed = true;
            s.joyTotal += 500;
            s.stats.joyDay += 500;
            emit(s, 'good', 'The person in the bin got covered in poo! +500 joy.', { floor: bin.floor, x: bin.x });
          }
        }
        pooPotionMess(s, inc, 'poo burst');
        potion.phase = 'flee';
        inc.targetFloor = 0;
        inc.targetX = 10;
        inc.mode = 'roaming';
        emit(s, 'alarm', C.INCIDENTS[inc.type].name + ' pooped in a bin and is fleeing!', { floor: inc.floor, x: inc.x });
      }
      return;
    }
    if (potion.phase === 'shake') {
      potion.timer = Math.max(0, potion.timer - dt);
      if (potion.timer <= 1e-7) {
        pooPotionToilet(s, inc.floor);
        potion.phase = 'fall';
        potion.timer = 1.2;
        if (inc.type === 'santa') {
          pooPotionMess(s, inc, 'poo burst');
          s.joyTotal += 1000;
          s.stats.joyDay += 1000;
          emit(s, 'good', 'Santa made a poo explosion! +1000 joy.', { floor: inc.floor, x: inc.x });
        }
        emit(s, 'alarm', C.INCIDENTS[inc.type].name + ' fell out of the WC covered in poo!', { floor: inc.floor, x: inc.x });
      }
      return;
    }
    if (potion.phase === 'fall') {
      potion.timer = Math.max(0, potion.timer - dt);
      if (potion.timer <= 1e-7) {
        if (inc.type === 'santa') {
          delete inc.pooPotion;
          inc.mode = 'roaming';
          return;
        }
        potion.phase = 'flee';
        inc.mode = 'roaming';
        inc.targetFloor = 0;
        inc.targetX = 10;
      }
      return;
    }
    if (potion.phase === 'flee') {
      if (inc.floor !== 0) {
        if (inc.mode === 'stairs') {
          inc.stairsT += dt * speed;
          if (inc.stairsT >= T.stairsSecondsPerFloor - 1e-7) {
            inc.stairsT = 0;
            inc.floor--;
            if (inc.floor === 0) inc.mode = 'roaming';
          }
        } else if (walk(inc, STAIRS_CX, T.walkSpeed * speed, dt, s)) {
          inc.targetFloor = 0;
          inc.mode = 'stairs';
          inc.stairsT = 0;
        }
      } else if (walk(inc, 10, T.walkSpeed * speed, dt, s)) {
        resolveIncident(s, inc, 'fled after the Poo-tion');
      }
    }
  }
  // ---------- helpers ----------
  function rnd(s) {
    // mulberry32, seed kept in state so saves stay deterministic
    s.seed = (s.seed + 0x6d2b79f5) | 0;
    let t = s.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const rint = (s, a, b) => a + Math.floor(rnd(s) * (b - a + 1));
  const pick = (s, arr) => arr[Math.floor(rnd(s) * arr.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const formatMoney = (value) => '$' + value.toLocaleString(undefined, { maximumFractionDigits: 0 });
  const shaftX = (idx) => C.SHAFT_X0 + idx * C.SHAFT_W;
  const doorX = (idx) => shaftX(idx) + C.SHAFT_W / 2;
  const fireActive = (s) => s.incidents.some((inc) => inc.type === 'fire');
  const fireDark = (s) => s.fireLockdown && !s.emergencyLightsActive;
  const powerOut = (s) => s.blackout > 0 || s.incidents.some((inc) => inc.type === 'lightsout' && inc.fullBlackout);
  const lightsOut = (s) => s.incidents.some((inc) => inc.type === 'lightsout');
  const isDark = (s) => (powerOut(s) || lightsOut(s) || fireDark(s)) && !s.upgrades.emergencyLighting;
  const locallyLit = (s, a) => s.incidents.some((inc) => inc.type === 'fire' && inc.floor === a.floor && Math.abs(inc.x - a.x) <= 38) ||
    s.crew.some((c) => c.torch && !['dead', 'hidden', 'hospital', 'riding'].includes(c.state) &&
      c.floor === a.floor && Math.abs(c.x - a.x) <= 25) ||
    s.responders.some((r) => r.kind === 'firebrigade' && r.phase !== 'arriving' && r.floor === a.floor &&
      Math.abs(r.x - a.x) <= 34);
  const HALL_X = 196;
  const STAIRS_CX = C.STAIRS_X + 8;
  const responderVehicleX = (r) => [32, 68, 308, 346][(r.team || r.id) % 4];
  const responderCarX = (r) => {
    const parkingX = responderVehicleX(r);
    const progress = r.phase === 'arriving' ? Math.min(1, r.t / 4) : r.phase === 'departing' ? 1 - r.t / 2 : 0;
    return parkingX + Math.round((C.WORLD_W + 16 - parkingX) * progress);
  };
  const BULLY_PAIR = ['blobfish', 'dick'];
  const HARASSER_TYPES = [...BULLY_PAIR, 'porkhead'];
  const TOWER_ACTORS = ['towerEngineer', 'towerSaboteur'];
  const HOLIDAY_TYPES = ['santa', 'grinch'];
  const SECURITY_TARGETS = ['intruder', 'robber', 'bum', 'drunk', 'drugvisitor', 'furious', 'disruptor', 'scumbag', 'marauder', 'daniel', ...HARASSER_TYPES, ...HOLIDAY_TYPES];
  const DANIEL_SPECIAL_INCIDENTS = ['intruder', 'robber', 'bum', 'disruptor', 'scumbag', 'marauder', ...HARASSER_TYPES, ...HOLIDAY_TYPES];
  const SLIPPERY_NPCS = ['daniel', ...DANIEL_SPECIAL_INCIDENTS];
  const STAINABLE_NPCS = [...SLIPPERY_NPCS, ...HARASSER_TYPES, 'intruder', 'robber', 'bum', 'cat', 'ghost', 'shadow', ...TOWER_ACTORS];
  const FIRE_NPCS = [...SLIPPERY_NPCS, 'intruder', 'robber', 'bum'];
  const STAIN_TILE_WIDTH = 16;
  const crewLevelCap = (c) => c.role === 'security' ? T.securityPower.length : T.crewXpThresholds.length;
  const crewBonusXpRequired = (c) => T.crewXpThresholds[crewLevelCap(c) - 1] - T.crewXpThresholds[crewLevelCap(c) - 2];
  const securityPower = (c) => c.role === 'security' ? T.securityPower[(c.level || 1) - 1] : 0;
  const crewLevelHealthGain = (c) => c.role === 'manager' || c.role === 'security' ? 10 : 5;
  const crewMax = (c) => 100 + crewLevelHealthGain(c) * ((c.level || 1) - 1) + (c.bonusLevels || 0);
  const crewSpeed = (s, c) => (1 + (c.role === 'security' ? 0.2 : 0.05) * ((c.level || 1) - 1)) *
    (c.speedBurst > 0 ? 1.5 : 1) * (c.role === 'security' && c.donutT >= T.donutCravingSeconds ? 0.8 : 1) *
    (isDark(s) && !c.torch ? 0.85 : 1) * (s.superBoostT > 0 ? 1.1 : 1);
  const crewWork = (s, c) => (1 + (c.role === 'security' ? 0.25 : 0.08) * ((c.level || 1) - 1)) *
    (isDark(s) && !c.torch ? 0.85 : 1) * (s.superBoostT > 0 ? 1.1 : 1);
  const animalCatchXp = (animal) => animal.kind === 'dog' ? 3 : 7;

  function emit(s, kind, text, extra) {
    s.events.push(Object.assign({ kind, text }, extra || {}));
  }

  function emergencyPanelReach(s, c) {
    return !!(c && c.hp > 0 && c.stamina > 0 && !c.exhausted &&
      !['dead', 'hidden', 'down', 'hospital', 'sleeping'].includes(c.state) &&
      c.floor === C.ENGINE_PANEL.floor && Math.abs(c.x - C.ENGINE_PANEL.x) <= 16 &&
      s.fireLockdown && !s.over && !s.won && !s.dayEnded);
  }

  function activateEmergencyLights(s, crewId) {
    const c = s.crew.find((person) => person.id === crewId);
    if (!emergencyPanelReach(s, c)) return { ok: false, msg: 'An available staff member must reach the B1 engine-room emergency-light switch during fire lockdown.' };
    if (s.emergencyLightsActive) return { ok: false, msg: 'Emergency lights are already on.' };
    s.emergencyLightsActive = true;
    s.crew.forEach((worker) => {
      if (worker.goal?.intent?.type === 'emergencyLights') clearCrewGoal(worker);
    });
    emit(s, 'good', '🔦 ' + c.name + ' switched on the engine-room emergency lights.');
    return { ok: true, msg: 'Emergency lights are on.' };
  }

  function awardCrewXp(s, c, amount) {
    const earned = amount === undefined ? T.crewXpPerJob : amount;
    const wasMax = c.level >= crewLevelCap(c);
    c.xp += earned;
    while (c.level < crewLevelCap(c) && c.xp >= T.crewXpThresholds[c.level]) {
      c.level++;
      c.hp = crewMax(c);
      c.stamina = crewMax(c);
      c.hurt = 0;
      clearHealingAssignments(s, c);
      emit(s, 'good', '⭐ ' + c.name + ' reached crew level ' + c.level + '!');
      emit(s, 'float', 'LEVEL UP!', { floor: c.floor, x: c.x, color: '#ffe082', crossover: true });
    }
    if (c.level < crewLevelCap(c)) return;
    c.bonusXp += wasMax ? earned : Math.max(0, c.xp - T.crewXpThresholds[crewLevelCap(c) - 1]);
    while (c.bonusXp >= crewBonusXpRequired(c)) {
      c.bonusXp -= crewBonusXpRequired(c);
      c.bonusLevels++;
      c.hp = crewMax(c);
      c.stamina = crewMax(c);
      c.hurt = 0;
      clearHealingAssignments(s, c);
      emit(s, 'good', '⭐ ' + c.name + ' earned a bonus level: +1 maximum health and stamina!');
      emit(s, 'float', 'LEVEL UP!', { floor: c.floor, x: c.x, color: '#ffe082', crossover: true });
    }
  }

  // Joy multiplier earned by a streak of utterly happy passengers.
  function joyMultiplier(s) {
    return Math.min(T.comboMax, 1 + Math.floor((s.combo || 0) / T.comboStep) * T.comboBonus);
  }

  function casualtyTier(category, identity) {
    if (identity === 'voss') return 4;
    if (/^bastard[123]$/.test(identity)) return Number(identity.slice(-1));
    if (category === 'staff' && Object.prototype.hasOwnProperty.call(C.STAFF_PROFESSIONS, identity)) return 1;
    if (['santa', 'celebrity', 'towerEngineer'].includes(identity)) return 4;
    if (['daniel', 'bum'].includes(identity)) return 3;
    return category === 'patrol' ? 4 : category === 'staff' ? 3 : category === 'special' ? 2 : 1;
  }

  function ghostAttackKind(identity, tier) {
    if (Object.prototype.hasOwnProperty.call(C.STAFF_PROFESSIONS, identity)) return 'fright';
    if (identity === 'voss') return 'vossToxic';
    if (identity === 'slimey' || identity === 'bastard2') return 'slimeyGoo';
    if (identity === 'bum') return 'roaches';
    if (['santa', 'blobfish'].includes(identity)) return 'goo';
    if (['dick', 'celebrity'].includes(identity)) return 'stink';
    if (identity === 'daniel') return 'strike';
    if (!identity || identity === 'generic') return ['fright', 'goo', 'stink', 'strike'][tier - 1];
    return 'fright';
  }

  function recordCasualty(s, name, category, floor, x, cause, actorId, specialType, identity, look) {
    identity = identity || specialType || category;
    const tier = casualtyTier(category, identity);
    s.casualties.push({ name, category, floor, x, cause, day: s.day, minute: Math.min(s.minutes, T.shiftMinutes),
      tier, ghost: 'pending', actorId: actorId ?? null, specialType: specialType || null,
      identity, ...(look ? { look: look.slice() } : {}) });
  }

  function updateGhostMilestones(s) {
    const milestones = Math.floor((s.shp + s.divineShpOffset) / 1000);
    if (milestones > s.ghostMilestones) {
      s.ghostCredits += milestones - s.ghostMilestones;
      s.ghostMilestones = milestones;
    }
  }

  function updateGhostSpawns(s) {
    updateGhostMilestones(s);
    if (!isGhostTime(s)) return;
    while (s.ghostCredits > 0) {
      const casualty = s.casualties.find((entry) => entry.ghost === 'pending');
      if (!casualty) break;
      casualty.ghost = 'spawned';
      s.ghostCredits--;
      const profession = casualty.category === 'staff' && C.STAFF_PROFESSIONS[casualty.identity];
      const employee = profession && s.staff.find((member) => member.id === casualty.actorId);
      const workFloor = employee && profession.floors.includes(employee.workFloor) ?
        employee.workFloor : null;
      const floor = profession ? workFloor ?? pick(s, profession.floors) :
        Math.max(0, Math.min(C.FLOORS - 1, Math.round(casualty.floor)));
      const x = profession && Number.isFinite(employee?.workX) ? employee.workX : casualty.x;
      casualty.ghostId = addIncident(s, 'ghost', floor, x,
        { tier: casualty.tier, identity: casualty.identity || casualty.specialType || casualty.category,
          ...(casualty.identity === 'bastard2' ? { slimeyGooGhost: true, slimeyBossId: casualty.actorId } : {}),
          ...(profession ? { staffGhost: true, staffFloors: profession.floors.slice(),
            staffHomeX: x, staffTargetFloor: floor, staffTargetX: x,
            staffRoamT: rint(s, 6, 14), staffStepT: 0 } : {}),
          ...(casualty.look ? { look: casualty.look.slice() } : {}) }).id;
    }
    if (s.day % 3 === 0 && s.ghostEncounterDay !== s.day) {
      s.ghostEncounterDay = s.day;
      if (rnd(s) < 0.5) {
        const tier = rint(s, 1, Math.min(4, Math.ceil(s.day / 6)));
        addIncident(s, 'ghost', randomFloorWeighted(s, true), wingX(s), { tier });
      }
    }
  }

  function purgeCoffin(s, index) {
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Coffins can only be purged during an active shift.' };
    const casualty = Number.isInteger(index) && s.casualties[index];
    if (!casualty) return { ok: false, msg: 'Select a deceased person to purge their coffin.' };
    if (casualty.ghost === 'purged') return { ok: false, msg: 'This coffin is already purged.' };
    if (s.money < T.coffinPurgePrice) return { ok: false, msg: 'Not enough money to purge this coffin.' };
    const unlinkedGhost = casualty.ghost === 'spawned' && casualty.ghostId === undefined;
    s.money -= T.coffinPurgePrice;
    s.stats.moneyDay -= T.coffinPurgePrice;
    const ghost = s.incidents.find((inc) => inc.type === 'ghost' && inc.id === casualty.ghostId);
    if (ghost) resolveIncident(s, ghost, 'purged with its coffin');
    casualty.ghost = 'purged';
    emit(s, 'good', 'Coffin purged: ' + casualty.name + '.', { floor: casualty.floor, x: casualty.x });
    return { ok: true, msg: unlinkedGhost ?
      'Coffin purged. An older save has no link to its released ghost; remove that ghost normally.' :
      'Coffin purged. This casualty will no longer produce ghosts.' };
  }

  // Something bad happened: add Shit Happens Points and kill the happy streak.
  function shitHappens(s, pts, why) {
    if (!pts) return;
    const hadMult = joyMultiplier(s) > 1;
    s.shp = (s.shp || 0) + pts;
    updateGhostMilestones(s);
    s.stats.shpDay = (s.stats.shpDay || 0) + pts;
    s.combo = 0;
    s.superBar = Math.max(0, (s.superBar || 0) - pts * T.superDrainPerShp * (s.shpBurstT > 0 ? 2 : 1));
    s.shpBurstT = 5;
    emit(s, 'shp', '💩 +' + pts + ' SHP' + (why ? ' — ' + why : ''), { pts });
    if (hadMult) emit(s, 'alarm', '💔 Joy multiplier lost! Back to ×1.');
  }

  function removeShp(s, points) {
    const removed = Math.min(s.shp, points);
    s.shp -= removed;
    s.divineShpOffset += removed;
    if (removed) emit(s, 'good', '-' + removed + ' SHP');
  }

  // Share of trip cash lost to SHP; manager-collected tips and presents are never reduced.
  function shpCashPenalty(s) {
    if (!['hard', 'hardcore'].includes(s.difficulty)) return 0;
    return Math.min(T.shpCashPenaltyMax, Math.max(0, s.shp || 0) / T.shpCashPenaltyPer);
  }

  function passengerFine(s, amount) {
    return ['normal', 'hardcore'].includes(s.difficulty) ? Math.min(Math.max(0, s.money), amount) : 0;
  }

  function setDifficulty(s, difficulty) {
    if (!['casual', 'normal', 'hard', 'hardcore'].includes(difficulty)) return { ok: false, msg: 'Invalid difficulty.' };
    s.difficulty = difficulty;
    return { ok: true, msg: 'Difficulty changed.' };
  }
  function shpRelief(s, base) {
    return base + Math.min(T.shpReliefMax, Math.floor(Math.max(0, s.shp || 0) * T.shpReliefRate));
  }
  function rewardPositiveJoy(s) {
    const joy = T.positiveTaskJoy * (s.superBoostT > 0 ? 4 : 1);
    s.joyTotal += joy;
    s.stats.joyDay += joy;
  }

  // Completed positive work removes more SHP when SHP is high and brightens the tower a little.
  function positiveTask(s, base) {
    removeShp(s, shpRelief(s, base));
    rewardPositiveJoy(s);
  }
  function loveRelief(s, base) {
    removeShp(s, Math.min(T.loveReliefMax, Math.round(base + Math.max(0, s.shp || 0) * 0.01)));
  }

  // Nothing nice happening? The SUPER bar and the joy multiplier slowly cool down.
  function coolDown(s, dt) {
    s.idleT = (s.idleT || 0) + dt;
    if (s.idleT <= T.coolGrace) return;
    s.superBar = Math.max(0, (s.superBar || 0) - T.superCoolRate * dt);
    if ((s.combo || 0) < T.comboStep) return;
    s.comboCoolT = (s.comboCoolT || 0) + dt;
    if (s.comboCoolT >= T.comboCoolEvery) {
      s.comboCoolT = 0;
      s.combo = (Math.floor(s.combo / T.comboStep) - 1) * T.comboStep;
      emit(s, 'info', '❄ Things went quiet... joy multiplier cooled to ×' + joyMultiplier(s).toFixed(2));
    }
  }
  function isCooling(s) {
    return (s.idleT || 0) > T.coolGrace;
  }

  function chargeSuper(s, amount) {
    s.superBar += amount;
    if (s.superBar >= 100) superEvent(s);
  }

  function dirty(s, e, amount) {
    const before = e.dirt || 0;
    e.dirt = Math.min(100, before + amount);
    if (before < T.filthyAt && e.dirt >= T.filthyAt) {
      emit(s, 'alarm', '🤢 Elevator ' + e.id + ' is FILTHY! Send a janitor to clean the cab.');
      shitHappens(s, 5, 'filthy cab ' + e.id);
    }
  }

  function superEvent(s, key) {
    const keys = Object.keys(C.SUPER_EVENTS);
    key = key || pick(s, keys);
    const ev = C.SUPER_EVENTS[key];
    unlockAchievement(s, 'super:' + key);
    s.superBar = 0;
    s.superBoostT = 60;
    if (s.day >= 2 && !s.invasion?.aliens.some((a) => a.type === 'grumpol' && aliveAlien(a)) && rnd(s) < 0.25) {
      if (s.day === 2 && !s.alienInvasionTriggered) s.grumpolBeforeInvasion = true;
      landAlienWave(s, ['grumpol'], 'grumpolRocket');
    }
    for (const c of s.crew) if (c.state !== 'dead') c.stamina = crewMax(c);
    s.lastSuper = key;
    s.stats.supers = (s.stats.supers || 0) + 1;
    if (key === 'golden') s.superT = 40;
    else if (key === 'angel') {
      s.elevators.forEach((e) => {
        if (e.falling) return;
        C.PARTS.forEach((p) => (e.parts[p] = durabilityCap(s)));
        e.possessed = false;
      });
      s.incidents
        .filter((i) => C.INCIDENTS[i.type].horror || i.type === 'malfunction')
        .forEach((i) => resolveIncident(s, i, 'blessed away by the Guardian Angel'));
    } else if (key === 'celebrity') {
      s.joyTotal += 2000;
      s.stats.joyDay += 2000;
      s.money += 250;
      s.stats.moneyDay += 250;
      if (s.people.length < 140) spawnPerson(s, 0, rint(s, 2, C.FLOORS - 1), 'celebrity');
    } else if (key === 'investor') {
      const cash = Math.round(300 + 400 * progress(s.day));
      s.money += cash;
      s.stats.moneyDay += cash;
    } else if (key === 'pizza') {
      s.crew.forEach((c) => {
        if (c.state === 'dead' || c.state === 'hospital') return;
        c.hp = crewMax(c);
        c.buff = 60;
      });
    } else if (key === 'rest') s.restT = 90;
    emit(s, 'super', ev.icon + ' SUUUPER EVENT: ' + ev.name + '! ' + ev.desc, { key });
    emit(s, 'sfx', null, { sfx: 'super' });
  }

  function clockHour(s) {
    return Math.floor(T.shiftStartHour + s.minutes / 60) % 24;
  }
  function clockText(s) {
    const total = (T.shiftStartHour * 60 + Math.floor(s.minutes)) % 1440;
    const h = Math.floor(total / 60);
    const m = total % 60;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }
  function isNight(s) {
    const h = clockHour(s);
    return h >= 22 || h < 6;
  }
  function isGhostTime(s) {
    return s.minutes < T.shiftMinutes && clockHour(s) < 6;
  }
  function isNightmare(s) {
    return T.nightmareDays.indexOf(s.day) !== -1;
  }
  // Campaign progress 0..1, difficulty grows linearly across all shifts.
  function progress(day) {
    return clamp((day - 1) / (T.lastDay - 1), 0, 1);
  }
  function risk(s) {
    return (1 + (T.riskFinal - 1) * progress(s.day)) * (isNightmare(s) ? 1.6 : 1);
  }
  // Lower floors are closer to the old cemetery: more wear, more trouble.
  function haunt(s, floor) {
    const low = 1 - floor / (C.FLOORS - 1);
    return (1 + 2 * low * low) * (isNight(s) || isNightmare(s) ? 1.5 : 1);
  }
  function population(day) {
    return Math.round(T.basePopulation + (T.populationFinal - T.basePopulation) * progress(day));
  }

  function priceFactor(s) {
    return 1 + (s.day - 1) * T.priceIncreasePerShift;
  }
  function price(s, base) {
    return Math.round(base * priceFactor(s) * 100) / 100;
  }
  function improvementPrice(s, base) {
    const shifts = s.day - 1;
    return Math.round(base * (priceFactor(s) + T.improvementPriceAcceleration * shifts * shifts) * 100) / 100;
  }
  function bonusCap(day) {
    return day <= 3 ? 3000 : day <= 9 ? 5000 : 10000;
  }

  function badLuck(s) {
    return 1 + Math.min(2, s.stats.shpDay / 100 + s.people.filter((p) => p.frozenBy).length / 5);
  }

  function staffAccident(s, c) {
    if (c.state === 'dead' || c.state === 'hidden' || c.state === 'sleeping' || c.state === 'hospital' || c.state === 'down' || c.state === 'riding' || c.state === 'stairs' || c.exhausted) return false;
    const drunk = s.people.some((p) => p.kind === 'drunk' && p.state !== 'riding' && p.floor === c.floor && Math.abs(p.x - c.x) < 35);
    const ordinary = ['tripped over their own heroic entrance', 'lost a wrestling match with a mop bucket', 'walked into a door marked PULL', 'was ambushed by a runaway sandwich'];
    const horrible = ['was slapped by a flying haunted filing cabinet', 'found a cursed banana peel with excellent aim', 'was bitten by a stapler possessed by middle management'];
    const detail = drunk ? 'lost a drunken argument about who owns the floor' : pick(s, s.stats.shpDay >= 100 ? horrible : ordinary);
    const damage = drunk ? 25 : rint(s, 8, s.stats.shpDay >= 100 ? 40 : 18);
    c.hp = Math.max(0, c.hp - damage);
    c.hurt = 12;
    shitHappens(s, 3, c.name + ' ' + detail);
    emit(s, 'alarm', '🤕 ' + c.name + ' ' + detail + ': -' + damage + ' HP.', { floor: c.floor, x: c.x });
    return true;
  }

  const HOUR_W = Array.from({ length: 24 }, (_, h) => {
    if (h === 8 || h === 17) return 3;
    if (h === 7 || h === 18 || h === 19) return 1.9;
    if (h >= 9 && h < 17) return 1.8;
    if (h >= 22 || h < 5) return 0.3;
    if (h === 5 || h === 6 || h === 21) return 0.6;
    return 1;
  });

  // ---------- state creation ----------
  function newElevator(s, def, idx) {
    const parts = {};
    C.PARTS.forEach((p) => (parts[p] = 70 + Math.floor(rnd(s) * 26)));
    const startFloors = [0, 6, 0, 20, 10, 0, 0];
    return {
      id: def.id,
      idx,
      name: def.name,
      floors: def.floors.slice(),
      service: !!def.service,
      model: 'rattlebox',
      oxygen: 100,
      temperature: 21,
      temperatureBoost: null,
      cabinHazardT: 0,
      tuning: Object.fromEntries(Object.keys(C.TUNING_PRICES).map((key) => [key, 0])),
      abilities: [],
      cabinTitle: null,
      repairPart: 'motor',
      reinforcement: 0,
      reinforcementDay: 0,
      parts,
      pos: startFloors[idx] || 0,
      dir: 0,
      phase: 'idle',
      doorT: 0,
      timer: 0,
      stops: [],
      riders: [],
      lovePairs: [],
      loveT: 0,
      dateT: 0,
      manualStop: false,
      buildingStop: false,
      broken: false,
      oos: false,
      summon: null,
      possessed: false,
      possTarget: null,
      possWait: 0,
      held: false,
      falling: false,
      fallV: 0,
      odometer: 0,
      dirt: 0,
    };
  }

  function dispenserCapacity(s, key) {
    return C.ITEMS[key].stock * (s.upgrades?.betterDispensers ? 2 : 1);
  }

  function refillDispenser(s, d) {
    Object.keys(C.ITEMS).forEach((key) => { d.stock[key] = dispenserCapacity(s, key); });
  }

  function restock(s) {
    s.dispensers.forEach((d) => {
      d.stock = {};
      refillDispenser(s, d);
    });
  }

  // Keep the historical seeded RNG sequence despite removing random holy-water stock.
  function advanceLegacyStockRolls(s) {
    s.dispensers.forEach(() => rnd(s));
  }

  // 'f' or 'm' for every human character.
  function genderOf(name) {
    if (C.FEMALE_NAMES.indexOf(name) !== -1) return 'f';
    if (/^(CEO )?(Ms\.|Mrs\.|Lady)/.test(name)) return 'f';
    return 'm';
  }

  function newCrew(s, role, name, gender) {
    return {
      id: s.nextId++,
      role,
      name,
      gender: gender || genderOf(name),
      floor: 0,
      x: 180 + rint(s, 0, 40),
      state: 'idle',
      goal: null,
      multitasking: 0,
      multitaskingOn: false,
      goalQueue: [],
      wx: null,
      hp: 100,
      stamina: 100,
      donutT: 0,
      trappedHeartAttackRolled: false,
      level: 1,
      xp: 0,
      bonusXp: 0,
      bonusLevels: 0,
      abilityCooldowns: { rescue: 0, ambulance: 0, revive: 0, speed: 0 },
      speedBurst: 0,
      exorcismDay: 0,
      patrol: role === 'security',
      animalWatch: false,
      careFloor: null,
      patrolTimer: 0,
      socialRemaining: 0,
      seat: null,
      awaitingOrders: false,
      fleeing: false,
      terrified: 0,
      exhausted: false,
      sleepRemaining: 0,
      wcRemaining: 0,
      mealRemaining: 0,
      mealDay: 0,
      item: null,
      torch: false,
      buff: 0,
      stairsT: 0,
      liftFloor: null,
      liftTarget: null,
      preferredLift: 'S',
      liftId: null,
      away: 0,
      task: null,
      face: 1,
    };
  }

  function createState(seed, opts) {
    opts = opts || {};
    const s = {
      version: 3,
      difficulty: 'casual',
      seed: (seed === undefined ? Date.now() : seed) | 0,
      day: 1,
      minutes: 0,
      money: T.startMoney,
      joyTotal: 0,
      shp: 0, // "Shit Happens Points": every negative occurrence piles up here
      combo: 0, // utterly happy trips in a row
      superBar: 0, // 0..100, SUUUPER event when fully loaded
      superT: 0, // golden hour seconds left
      superBoostT: 0,
      shpBurstT: 0,
      restT: 0, // eternal rest seconds left
      lastSuper: null,
      idleT: 0, // seconds since the last utterly happy trip (bars cool down)
      comboCoolT: 0,
      nextId: 1,
      stats: { delivered: 0, resolved: 0, deliveredDay: 0, joyDay: 0, moneyDay: 0, incidentsDay: 0, shpDay: 0, bestCombo: 0 },
      casualties: [],
      ghostMilestones: 0,
      ghostCredits: 0,
      ghostEncounterDay: 0,
      achievements: newAchievements(),
      elevators: [],
      people: [],
      showers: [],
      bodySnatches: [],
      staff: createStaffRoster(),
      staffScheduleMinute: -1,
      furniture: C.FURNITURE.map((f) => ({ ...f, homeX: f.x, flight: null, spent: false, stolen: false })),
      holidayRollDay: 0,
      scorecarderSpawned: false,
      porkArrivalDay: 0,
      porkLunchDay: 0,
      pooPotionShopVersion: 1,
      canteenSeatingVersion: 1,
      reindeerGifts: [],
      cashTips: [],
      celebrityBags: [],
      cryingChildren: [],
      lovers: null,
      loversDay: 0,
      towerEncounterTriggered: false,
      towerEncounter: null,
      slimeyTriggered: false,
      slimeyDefeated: false,
      slimeyLastDay: 0,
      slimeyGrenades: [],
      valeUnlocked: false,
      valeCallDay: 0,
      vale: null,
      valeGrenades: [],
      bastardSaga: { triggered: [], overtime: false, helicopter: null },
      toiletBlow: null,
      toiletBlowCooldown: 0,
      alienInvasionTriggered: false,
      alienWaveMilestone: 0,
      curiousWaveMilestone: 0,
      macaoWaveMilestone: 0,
      curiousBusTriggered: false,
      patrolXp: { captain: 0, slim: 0, fat: 0 },
      patrolTraining: { captain: false, slim: false, fat: false },
      invasion: null,
      spaceAmbulance: { phase: 'idle', patientId: null, queue: [], timer: 0, quote: null, quoteIndex: -1 },
      crew: [],
      incidents: [],
      harassersSpawned: false,
      bullySchedule: null,
      dogInvasionSpawned: false,
      birdInvasionSpawned: false,
      poisoningMilestone: 0,
      danielMilestone: 0,
      marauderMilestone: 0,
      streetVisitorMilestone: 0,
      milestoneRulesV2: true,
      responders: [],
      dispensers: C.DISPENSER_FLOORS.map((f) => ({ floor: f, x: C.DISPENSER_X, cooldown: 0, stock: {} })),
      coffeeMachines: C.COFFEE_MACHINES.map((spot) => ({ ...spot, cooldown: 0, broken: false, service: null })),
      bins: Array.from({ length: C.FLOORS - C.MIN_FLOOR }, (_, i) => ({ floor: i + C.MIN_FLOOR, x: C.BIN_X, fill: 0, dirty: false })),
      waste: { phase: 'idle', progress: 0, bags: 0, queued: 0 },
      fireExtinguishers: C.FIRE_EXTINGUISHERS.map((cabinet) => ({ ...cabinet, stock: 1 })),
      fireLockdown: false,
      sprinklerDay: 0,
      sprayT: 0,
      upgrades: {},
      construction: null,
      inspirationUsed: {},
      joyConversion: { remaining: 0, tick: 0, usedDay: 0 },
      divineResetDay: 0,
      divineShpOffset: 0,
      cleaningCallDay: 0,
      elevatorServiceCallDay: 0,
      elevatorServiceCrewCallDay: 0,
      engineOverrideActive: false,
      blackout: 0,
      emergencyLightsActive: false,
      roofStrike: null,
      roofScars: [],
      spawnAcc: 0,
      over: null,
      won: false,
      dayEnded: false,
      summary: null,
      usedNames: [],
      events: [],
    };
    C.ELEVATORS.forEach((def, i) => s.elevators.push(newElevator(s, def, i)));
    advanceLegacyStockRolls(s);
    restock(s);
    const female = opts.managerGender === 'f';
    s.crew.push(newCrew(s, 'manager', female ? 'You (Manager)' : 'You (Manager)', female ? 'f' : 'm'));
    s.crew.push(newCrew(s, 'janitor', 'Zbyszek'));
    s.crew.push(newCrew(s, 'medic', 'Grażyna'));
    s.crew.push(newCrew(s, 'technician', 'Mietek'));
    s.crew.forEach((c) => { c.floor = 1; c.x += 120; });
    s.usedNames = ['Zbyszek', 'Grażyna', 'Mietek'];
    if (opts.scorecarder) {
      const p = spawnPerson(s, 0, 0, 'regular');
      Object.assign(p, { name: 'Scorecarder', scorecarder: true, hp: 45, x: 6 });
      visitCanteen(s, p);
      s.scorecarderSpawned = true;
    }
    return s;
  }

  // ---------- elevator helpers ----------
  const serves = (e, f) => e.floors.indexOf(f) !== -1;
  function usable(e) {
    return !e.broken && !e.oos && !e.possessed && !e.falling && !(e.dateT > 0);
  }
  function addStop(e, f) {
    if (e.stops.indexOf(f) === -1) e.stops.push(f);
  }
  function crewHallCall(e, f) {
    if (Math.abs(e.pos - f) > 0.05 || !['opening', 'open'].includes(e.phase)) addStop(e, f);
  }
  function model(e) {
    return C.MODELS[e.model];
  }
  function capacity(e) {
    return T.elevatorCapacity;
  }

  function overrideRiderDestination(s, e, id) {
    const a = getAgent(s, id);
    if (!a || a.escortedBy) return null;
    const floor = a.lift?.phase === 'riding' ? a.lift.leg :
      a.role || isResponder(a) ? a.liftTarget : a.leg;
    return Number.isInteger(floor) && serves(e, floor) ? floor : null;
  }

  function managerPriorityTarget(s, e) {
    const order = e.managerOverride;
    if (!order) return undefined;
    const manager = s.crew.find((c) => c.id === order.manager);
    const waiting = manager && ((manager.state === 'waitLift' && manager.liftId === e.id && !manager.goal) ||
      (manager.goal?.intent?.type === 'board' && manager.goal.intent.elev === e.id));
    const riding = manager && manager.state === 'riding' && e.riders.includes(manager.id);
    if (!manager || manager.hp <= 0 || manager.exhausted ||
        (order.stage === 'pickup' ? !waiting : !riding) || e.oos) {
      delete e.managerOverride;
      emit(s, 'info', (manager?.role === 'manager' ? 'Manager' : 'Staff') + ' priority for elevator ' + e.id + ' ended.');
      return undefined;
    }

    const target = order.stage === 'ride' ? manager.liftTarget ?? order.destination : order.pickup;
    if (target !== null && target < 0) {
      const passengers = e.riders.map((id) => s.people.find((p) => p.id === id && !p.escortedBy)).filter(Boolean);
      if (passengers.length) {
        const exits = passengers.map((p) => p.leg).filter((floor) => Number.isInteger(floor) && floor >= 0 && serves(e, floor));
        if (exits.length) return exits.reduce((best, floor) => Math.abs(floor - e.pos) < Math.abs(best - e.pos) ? floor : best);
        delete e.managerOverride;
        emit(s, 'alarm', manager.role === 'manager' ? 'Manager priority ended: passengers cannot travel underground.' : 'Staff priority ended: passengers cannot travel underground.');
        return undefined;
      }

    }
    if (order.stage === 'ride') return target;
    if (e.riders.length < capacity(e)) return order.pickup;
    const regularRiders = e.riders.some((id) => s.people.some((p) => p.id === id && !p.escortedBy));
    const exits = e.riders.map((id) => overrideRiderDestination(s, e, id))
      .filter((floor) => floor !== null && (!regularRiders || floor >= 0));
    if (exits.length) return exits.reduce((best, floor) => Math.abs(floor - e.pos) < Math.abs(best - e.pos) ? floor : best);
    delete e.managerOverride;
    emit(s, 'alarm', manager.role === 'manager' ? 'Manager priority ended: the full elevator has no passenger destination to free a space.' : 'Staff priority ended: the full elevator has no passenger destination to free a space.');
    return undefined;
  }
  function priorityResponder(s, r) {
    return ((r.kind === 'ambulance' && s.upgrades.medicalLiftPriority && ['travel', 'escort'].includes(r.phase)) ||
      (r.kind === 'rescue' && s.upgrades.rescueLiftPriority && r.phase === 'travel')) &&
      s.incidents.some((inc) => inc.id === r.inc && C.SERVICES[r.kind].handles.includes(inc.type));
  }

  function emergencyPriority(s, e) {
    if ((!s.upgrades.medicalLiftPriority && !s.upgrades.rescueLiftPriority) ||
        fireActive(s) || s.fireLockdown || powerOut(s) || !usable(e) || e.manualStop || e.held ||
        (s.lovers?.lift === e.id && s.lovers.phase !== 'seeking')) return null;
    const candidates = s.responders.filter((r) =>
      priorityResponder(s, r) && r.liftId === e.id &&
      (r.state === 'waitLift' || (r.state === 'riding' && e.riders.includes(r.id))) &&
      Number.isInteger(r.liftTarget) && serves(e, r.liftTarget));
    candidates.sort((a, b) => Number(b.state === 'riding') - Number(a.state === 'riding') || a.id - b.id);
    const responder = candidates[0];
    if (!responder) return null;
    let target = responder.state === 'riding' ? responder.liftTarget : responder.floor;
    const regularRiders = e.riders.some((id) => s.people.some((p) => p.id === id && !p.escortedBy));
    const needsRoom = responder.state === 'waitLift' &&
      e.riders.length + (responderPrisoner(s, responder) ? 2 : 1) > capacity(e);
    if (needsRoom || (target < 0 && regularRiders)) {
      const exits = e.riders.map((id) => overrideRiderDestination(s, e, id))
        .filter((floor) => floor !== null && (!regularRiders || floor >= 0));
      if (!exits.length) return null;
      target = exits.reduce((best, floor) => Math.abs(floor - e.pos) < Math.abs(best - e.pos) ? floor : best);
    }
    return { responder, target };
  }
  function minPart(e) {
    return Math.min.apply(null, C.PARTS.map((p) => e.parts[p]));
  }

  function durabilityCap(s) {
    return Math.max(T.roofMinDurability, 100 - (s.roofScars || []).length * T.roofDurabilityLoss);
  }
  function overload(e) {
    return Math.max(0, e.riders.length - capacity(e));
  }
  function getAgent(s, id) {
    for (let i = 0; i < s.people.length; i++) if (s.people[i].id === id) return s.people[i];
    for (let i = 0; i < s.crew.length; i++) if (s.crew[i].id === id) return s.crew[i];
    for (const r of s.responders) if (r.id === id) return r;
    if (s.invasion) {
      for (const a of s.invasion.aliens) if (a.id === id) return a;
      for (const m of s.invasion.patrol?.members || []) if (m.id === id) return m;
      for (const o of s.invasion.police?.officers || []) if (o.id === id) return o;
    }
    return s.incidents.find((inc) => inc.id === id && (inc.escortedBy || inc.lift?.phase === 'riding')) || null;
  }

  const isResponder = (a) => a && Object.prototype.hasOwnProperty.call(C.SERVICES, a.kind);

  function waitingFor(s, e) {
    let n = 0;
    for (const p of s.people) if (p.elev === e.id && (p.state === 'waiting' || p.state === 'walkIn')) n++;
    return n;
  }

  // Route planning: compare a direct ride against one transfer using a rough
  // "seconds to arrive" estimate, so busy cabs don't get every passenger.
  function legCost(s, e, from, to) {
    const load = e.riders.length + waitingFor(s, e);
    const full = load >= capacity(e) ? 6 : 0;
    return (Math.abs(e.pos - from) + Math.abs(from - to)) / (T.elevatorSpeed * model(e).speed * (1 + 0.06 * e.tuning.speed) * engineMultiplier(s)) + e.stops.length * 1.6 + load * 1.1 + full;
  }

  function planRoute(s, from, to, responder = false, avoidFirst = null) {
    const pass = s.elevators.filter((e) => (responder || !e.service) && usable(e) &&
      (!responder || (!e.held && !e.manualStop)));
    let best = null;
    let bestScore = Infinity;
    for (const e of pass) {
      if (e.id === avoidFirst || !serves(e, from) || !serves(e, to)) continue;
      const score = legCost(s, e, from, to) + rnd(s) * 0.5;
      if (score < bestScore) {
        bestScore = score;
        best = { elev: e.id, leg: to };
      }
    }
    for (const e1 of pass) {
      if (e1.id === avoidFirst) continue;
      if (!serves(e1, from)) continue;
      for (const e2 of pass) {
        if (e2 === e1 || !serves(e2, to)) continue;
        for (const t of e1.floors) {
          if (t === 1 || t === from || t === to || !serves(e2, t)) continue;
          const score = legCost(s, e1, from, t) + legCost(s, e2, t, to) + 5 + rnd(s) * 0.5;
          if (score < bestScore) {
            bestScore = score;
            best = { elev: e1.id, leg: t };
          }
        }
      }
    }
    return best;
  }

  function elevById(s, id) {
    for (const e of s.elevators) if (e.id === id) return e;
    return null;
  }

  // ---------- people ----------
  function createStaffRoster() {
    let number = 0;
    return Object.entries(C.STAFF_PROFESSIONS).flatMap(([profession, def]) =>
      Array.from({ length: def.count }, (_, i) => ({
        id: profession + ':' + (i + 1), profession,
        name: C.PEOPLE_NAMES[number++ % C.PEOPLE_NAMES.length] + ' #' + number,
        shift: i % 2, workFloor: def.floors[Math.floor(i / 2) % def.floors.length],
        workX: profession === 'receptionist' ? 312 + i * 22 :
          profession === 'canteenService' ? 366 + Math.floor(i / 2) * 12 : 32 + (i % 3) * 22,
        arrivalOffset: ['receptionist', 'canteenService'].includes(profession) ? 0 : (number * 7) % 45,
        breakOffset: (number * 3) % 30,
        attendedDay: 0, dead: false,
      })));
  }

  function staffMember(s, p) {
    return p.staffId ? s.staff.find((member) => member.id === p.staffId) : null;
  }

  function staffTrip(s, p, floor, activity, x) {
    p.staffActivity = activity;
    p.staffTargetX = x;
    p.staffTripFrom = p.floor;
    p.dest = floor;
    p.patience = 100;
    p.waited = 0;
    p.replan = 0;
    p.seat = null;
    p.socialRemaining = 0;
    if (p.floor === floor) {
      p.state = 'walkOut';
      p.elev = null;
      p.leg = null;
      p.tx = x;
    } else assignRoute(s, p);
  }

  function updateStaffSchedule(s) {
    const minute = (s.day - 1) * T.shiftMinutes + Math.floor(s.minutes);
    if (s.staffScheduleMinute === minute) return;
    s.staffScheduleMinute = minute;
    const time = T.shiftStartHour * 60 + s.minutes;
    const active = new Map(s.people.filter((p) => p.staffId).map((p) => [p.staffId, p]));
    const offDuty = new Set();
    for (let shift = 0; shift < C.STAFF_SHIFTS.length; shift++) {
      const roster = s.staff.filter((member) => member.shift === shift);
      const candidates = roster.filter((member) => !['receptionist', 'canteenService'].includes(member.profession));
      const count = Math.min(candidates.length, Math.round(roster.length * 0.1));
      for (let i = 0; i < count; i++) {
        const index = (s.day - 1 + Math.floor(i * candidates.length / count)) % candidates.length;
        offDuty.add(candidates[index].id);
      }
    }
    for (const member of s.staff) {
      if (member.dead) continue;
      const shift = C.STAFF_SHIFTS[member.shift];
      let p = active.get(member.id);
      if (p && member.attendedDay !== s.day) {
        member.attendedDay = s.day;
        p.staffBreaks = [];
      }
      if (!p && !offDuty.has(member.id) && member.attendedDay !== s.day &&
          time >= shift.start * 60 + member.arrivalOffset && time < shift.end * 60) {
        const canteenService = member.profession === 'canteenService';
        p = spawnPerson(s, canteenService ? member.workFloor : 0, member.workFloor,
          member.profession === 'board' ? 'ceo' : 'staff');
        p.name = member.name;
        p.gender = genderOf(p.name);
        p.staffId = member.id;
        p.staffBreaks = [];
        member.attendedDay = s.day;
        staffTrip(s, p, member.workFloor, 'work', member.workX);
        if (canteenService) {
          p.x = member.workX;
          p.state = 'visitorSpot';
          p.staffTimer = 8;
        }
      }
      if (!p || p.dining || p.escortedBy || p.frozenBy || p.terror || p.abandoned ||
          !['visitorSpot', 'walkOut', 'walkIn', 'waiting'].includes(p.state)) continue;
      if (time >= shift.end * 60 && p.staffActivity !== 'leaving') {
        staffTrip(s, p, 0, 'leaving', 10);
        continue;
      }
      if (p.staffActivity !== 'work') continue;
      const hour = Math.floor(time / 60);
      const due = time % 60 >= member.breakOffset;
      if (member.profession === 'canteenService') {
        const mealHour = { 'canteenService:1': 11, 'canteenService:2': 18,
          'canteenService:3': 14, 'canteenService:4': 21 }[member.id];
        const covered = s.people.some((other) => other !== p && other.staffId &&
          s.staff.some((colleague) => colleague.id === other.staffId && colleague.profession === 'canteenService' &&
            !colleague.dead) && other.staffActivity === 'work' && other.state === 'visitorSpot' &&
          other.floor === C.CANTEEN.floor && !other.dining && !other.terror && !other.frozenBy && !other.escortedBy);
        if (hour === mealHour && due && covered && !p.staffBreaks.includes('meal:' + hour)) {
          p.staffBreaks.push('meal:' + hour);
          p.dest = member.workFloor;
          visitCanteen(s, p);
        }
        continue;
      }
      if (due && [10, 13, 17, 20].includes(hour) && !p.staffBreaks.includes('meal:' + hour)) {
        p.staffBreaks.push('meal:' + hour);
        p.dest = member.workFloor;
        visitCanteen(s, p);
      } else if (due && hour === (member.shift === 0 ? 10 : 16) && !p.staffBreaks.includes(hour)) {
        const machine = s.coffeeMachines.filter((m) => !m.broken)
          .sort((a, b) => Math.abs(a.floor - p.floor) - Math.abs(b.floor - p.floor))[0];
        p.staffBreaks.push(hour);
        if (machine) staffTrip(s, p, machine.floor, 'coffee', machine.x);
      }
    }
  }

  function staffArrival(s, p) {
    const member = staffMember(s, p);
    if (!member) return false;
    if (p.staffTripFrom !== p.floor) deliver(s, p);
    p.staffTripFrom = p.floor;
    if (p.staffActivity === 'leaving') {
      s.people.splice(s.people.indexOf(p), 1);
    } else {
      p.state = 'visitorSpot';
      p.elev = null;
      p.leg = null;
      p.staffTimer = p.staffActivity === 'coffee' ? 4 : 8 + (member.breakOffset % 9);
    }
    return true;
  }

  function updateStaffActivity(s, p, dt) {
    if (!p.staffId || p.state !== 'visitorSpot') return false;
    const member = staffMember(s, p);
    p.staffTimer = Math.max(0, p.staffTimer - dt);
    if (p.staffTimer <= 0) {
      if (member.profession === 'canteenService' && p.staffActivity === 'work') {
        p.staffTimer = 8;
        return true;
      }
      if (p.staffActivity === 'coffee') {
        const machine = s.coffeeMachines.find((m) => m.floor === p.floor && m.x === p.x);
        if (machine && !machine.broken && machine.cooldown > 0) {
          p.staffTimer = 1;
          return true;
        }
        if (machine && !machine.broken) {
          machine.cooldown = C.DISPENSER_COOLDOWN;
          p.mood = Math.min(100, p.mood + 10);
        }
      }
      const x = member.profession === 'receptionist' ? member.workX :
        p.x === member.workX ? member.workX + 30 : member.workX;
      staffTrip(s, p, member.workFloor, 'work', x);
    }
    return true;
  }

  function staffDeath(s, p, text, location) {
    const member = p && staffMember(s, p);
    if (!member) return false;
    if (member.dead) return true;
    member.dead = true;
    recordCasualty(s, p.name, 'staff', location.floor, location.x, text, member.id, null, member.profession, p.look);
    for (const inc of s.incidents.filter((inc) => inc.person === p.id)) {
      clearIncidentAssignments(s, inc);
      s.incidents.splice(s.incidents.indexOf(inc), 1);
    }
    s.elevators.forEach((e) => { e.riders = e.riders.filter((id) => id !== p.id); });
    const index = s.people.indexOf(p);
    if (index !== -1) s.people.splice(index, 1);
    addIncident(s, 'corpse', location.floor, location.x,
      { victim: p.name, sceneVictim: true, staffId: member.id, timer: null });
    shitHappens(s, C.INCIDENTS.corpse.shp, p.name + ' died');
    const remaining = s.staff.filter((m) => m.profession === member.profession && !m.dead).length;
    emit(s, 'alarm', text + ' ' + C.STAFF_PROFESSIONS[member.profession].name + ': ' + remaining + ' remaining. Call the coroner.', location);
    if (!remaining) gameOver(s, 'death', 'No ' + C.STAFF_PROFESSIONS[member.profession].name + ' remain. ' + text, location);
    return true;
  }

  function visitorDeath(s, person, victim, floor, x, injury, specialType, cause) {
    const special = !!specialType || person?.scorecarder || victim === 'Scorecarder';
    recordCasualty(s, victim, special ? 'special' : 'npc', floor, x,
      cause || (injury?.burnVictim ? 'Burns' : injury ? 'Untreated injury' : 'Died'),
      person?.id, specialType || (special ? 'scorecarder' : null),
      specialType || (special ? 'scorecarder' : person?.kind), person?.look);
    if (injury) {
      releaseSnatchForIncident(s, injury);
      clearIncidentAssignments(s, injury);
      s.incidents.splice(s.incidents.indexOf(injury), 1);
    }
    if (person) {
      if (s.lovers?.ids.includes(person.id)) releaseLovers(s);
      for (const inc of s.incidents.filter((other) => other.person === person.id)) {
        clearIncidentAssignments(s, inc);
        s.incidents.splice(s.incidents.indexOf(inc), 1);
      }
      s.elevators.forEach((e) => { e.riders = e.riders.filter((id) => id !== person.id); });
      s.people.splice(s.people.indexOf(person), 1);
    }
    const body = addIncident(s, 'corpse', floor, x, {
      victim, sceneVictim: true, visitorDeath: true, timer: null,
    });
    for (const kind of ['police', 'coroner']) {
      const r = {
        id: s.nextId++, kind, inc: body.id, visitorResponse: true, phase: 'arriving',
        t: C.SERVICES[kind].delay, floor: C.MIN_FLOOR, x: 0, work: 0,
        state: 'idle', goal: null, liftId: null, liftTarget: null,
        stairsT: 0, stairsDir: 0, waitT: 0,
      };
      r.x = responderVehicleX(r);
      if (kind === 'coroner') body.responder = r.id;
      s.responders.push(r);
    }
    emit(s, 'alarm', victim + ' died. Police and the coroner are on their way.', { floor, x });
  }

  function randomFloorOfType(s, types) {
    const key = types.join(',');
    if (!tripFloorCache.has(key)) {
      tripFloorCache.set(key, C.FLOOR_TYPES.flatMap((t, f) => types.includes(t) ? [f] : []));
    }
    const list = tripFloorCache.get(key);
    return pick(s, list);
  }

  function chooseTrip(s) {
    const h = clockHour(s);
    const r = rnd(s);
    const any = () => {
      const f = rint(s, 0, C.FLOORS - 2);
      return f >= 1 ? f + 1 : f;
    };
    let from, to;
    if (h >= 7 && h <= 9) {
      if (r < (h === 8 ? 0.75 : 0.5)) (from = 0), (to = randomFloorOfType(s, ['office']));
      else if (r < (h === 8 ? 0.9 : 0.85)) (from = randomFloorOfType(s, ['apartment'])), (to = 0);
      else (from = any()), (to = any());
    } else if (h >= 17 && h <= 19) {
      if (r < (h === 17 ? 0.75 : 0.45)) (from = randomFloorOfType(s, ['office'])), (to = 0);
      else if (r < (h === 17 ? 0.9 : 0.85)) (from = 0), (to = randomFloorOfType(s, ['apartment']));
      else (from = any()), (to = any());
    } else if (h >= 12 && h <= 13) {
      if (r < 0.35) (from = randomFloorOfType(s, ['office'])), (to = 0);
      else if (r < 0.7) (from = 0), (to = randomFloorOfType(s, ['office']));
      else (from = any()), (to = any());
    } else if (h >= 22 || h < 5) {
      if (r < 0.4) (from = 0), (to = randomFloorOfType(s, ['apartment']));
      else if (r < 0.7) (from = randomFloorOfType(s, ['servers', 'service'])), (to = any());
      else (from = any()), (to = any());
    } else {
      if (r < 0.25) (from = 0), (to = any());
      else if (r < 0.5) (from = any()), (to = 0);
      else (from = any()), (to = any());
    }
    if (from === to) to = from === 0 ? rint(s, 2, C.FLOORS - 1) : 0;
    return { from, to };
  }

  function roomDoorX(s) {
    return rnd(s) < 0.5 ? pick(s, C.LEFT_DOORS) : pick(s, C.RIGHT_DOORS);
  }

  function pickKind(s) {
    const kinds = Object.keys(C.PERSON_KINDS).filter((k) => !['staff', 'ceo'].includes(k) &&
      C.PERSON_KINDS[k].weight > 0 && C.PERSON_KINDS[k].unlock <= s.day &&
      (k !== 'drugvisitor' || !s.people.some((p) => p.kind === 'drugvisitor')));
    let total = 0;
    kinds.forEach((k) => (total += C.PERSON_KINDS[k].weight));
    let r = rnd(s) * total;
    for (const k of kinds) {
      r -= C.PERSON_KINDS[k].weight;
      if (r <= 0) return k;
    }
    return 'regular';
  }

  function spawnPerson(s, from, to, kind) {
    kind = kind || pickKind(s);
    const p = {
      id: s.nextId++,
      kind,
      name: kind === 'ceo' ? pick(s, C.CEO_NAMES) : kind === 'dog' ? pick(s, C.DOG_NAMES) + ' the dog' : ['chicken', 'duck', 'goose'].includes(kind) ? pick(s, C.CHICKEN_NAMES) + ' the ' + kind :
        kind === 'reindeer' ? pick(s, ['Rudolph', 'Dasher', 'Dancer', 'Comet', 'Blitzen']) + ' the reindeer' : pick(s, C.PEOPLE_NAMES),
      trappedT: 0,
      floor: from,
      x: from === 0 && rnd(s) < 0.6 ? (rnd(s) < 0.5 ? 10 : C.WORLD_W - 12) : roomDoorX(s),
      dest: to,
      leg: null,
      elev: null,
      state: 'walkIn',
      tx: HALL_X,
      patience: 100,
      mood: 100,
      hp: 100,
      waited: 0,
      replan: 0,
      look: [rint(s, 0, 3), rint(s, 0, 4), rint(s, 0, 7)],
      lastModel: 'rattlebox',
      scared: 0,
      chatted: false,
      socialRemaining: 0,
      seat: null,
      face: 1,
    };
    const kd = C.PERSON_KINDS[kind];
    if (kind === 'celebrity') p.carryingBag = rnd(s) < T.celebrityBagCarryChance;
    if (kind === 'dog') p.breed = Object.keys(C.DOG_BREEDS)[p.look[0]];
    if (kd && kd.startMood) p.mood = kd.startMood;
    p.gender = kd && kd.animal ? null : genderOf(p.name);
    assignRoute(s, p);
    s.people.push(p);
    if (ACHIEVEMENT_BY_ID['visitor:' + kind]) unlockAchievement(s, 'visitor:' + kind);
    if (kind === 'drunk') addIncident(s, 'drunk', p.floor, p.x, { person: p.id });
    if (kind === 'drugvisitor') addIncident(s, 'drugvisitor', p.floor, p.x, {
      person: p.id, mode: 'roaming', overdoseT: rint(s, 120, 200), shpT: 0, activityT: rint(s, 15, 30), sitT: 0, spotX: null,
    });
    return p;
  }

  function assignRoute(s, p) {
    const r = planRoute(s, p.floor, p.dest, false, p.avoidedElev);
    if (r) {
      p.elev = r.elev;
      p.leg = r.leg;
      const e = elevById(s, r.elev);
      p.tx = doorX(e.idx) + rint(s, -6, 6);
    } else {
      p.elev = null;
      p.leg = null;
      p.tx = HALL_X + rint(s, -50, 50);
    }
    if (p.state !== 'walkIn' && p.state !== 'waiting') p.state = 'walkIn';
    else p.state = Math.abs(p.x - p.tx) < 1 ? 'waiting' : 'walkIn';
  }

  function wanderPerson(s, p) {
    p.dest = rint(s, 0, C.FLOORS - 2);
    if (p.dest >= 1) p.dest++;
    if (p.dest === p.floor) p.dest = p.floor === 0 ? 2 : 0;
    p.waited = 0;
    p.patience = 100;
    p.state = 'walkIn';
    assignRoute(s, p);
  }

  function walk(a, tx, speed, dt, s) {
    if (s) {
      const fires = s.incidents.filter((inc) => inc.type === 'fire' && inc.floor === a.floor);
      const inside = fires.find((inc) => Math.abs(a.x - inc.x) <= fireRadius(inc));
      if (inside) {
        let left = inside.x - fireRadius(inside);
        let right = inside.x + fireRadius(inside);
        let expanded;
        do {
          expanded = false;
          for (const fire of fires) {
            const lo = fire.x - fireRadius(fire);
            const hi = fire.x + fireRadius(fire);
            if (lo <= right && hi >= left && (lo < left || hi > right)) {
              left = Math.min(left, lo);
              right = Math.max(right, hi);
              expanded = true;
            }
          }
        } while (expanded);
        const exit = left >= 2 && (right > C.WORLD_W - 2 || a.x - left <= right - a.x) ?
          left - 2 : Math.min(C.WORLD_W, right + 2);
        walk(a, exit, speed, dt);
        return false;
      }
      const next = a.x + Math.sign(tx - a.x) * Math.min(Math.abs(tx - a.x), speed * dt);
      const blocked = fires.filter((inc) => Math.max(a.x, next) >= inc.x - fireRadius(inc) &&
        Math.min(a.x, next) <= inc.x + fireRadius(inc));
      if (blocked.length) {
        a.x = next > a.x ? Math.min(...blocked.map((inc) => inc.x - fireRadius(inc))) - 1 :
          Math.max(...blocked.map((inc) => inc.x + fireRadius(inc))) + 1;
        return false;
      }
    }
    const d = tx - a.x;
    if (Math.abs(d) <= speed * dt) {
      a.x = tx;
      return true;
    }
    a.face = d > 0 ? 1 : -1;
    a.x += Math.sign(d) * speed * dt;
    return false;
  }

  function diningTrip(s, p, phase, floor) {
    p.dining.phase = phase;
    delete p.dining.queueOrder;
    p.dest = floor;
    p.patience = 100;
    p.waited = 0;
    p.replan = 0;
    p.seat = null;
    if (p.floor === floor) {
      p.state = 'walkOut';
      p.elev = null;
      p.leg = null;
    } else {
      assignRoute(s, p);
    }
  }

  function visitCanteen(s, p) {
    if (!p || p.dining || (!p.staffId && !['regular', 'staff', 'claustro'].includes(p.kind)) ||
        !(['walkIn', 'waiting', 'walkOut'].includes(p.state) || p.staffId && p.state === 'visitorSpot') ||
        s.lovers?.ids.includes(p.id)) return false;
    p.dining = { phase: 'canteen', returnDest: p.dest, toilet: null, cab: null, timer: 0,
      sick: false, messT: 0, vomitNext: true, triedToilets: [] };
    diningTrip(s, p, 'canteen', C.CANTEEN.floor);
    return true;
  }

  function toiletLocations(s) {
    const installed = C.EXTRA_TOILETS.filter((toilet) => s.upgrades?.[toilet.upgrade] &&
      !(s.construction?.type === 'toilet' && s.construction.upgrade === toilet.upgrade && s.construction.phase !== 'done'))
      .map((toilet) => ({ floor: toilet.floor, x: toilet.x }));
    return C.TOILETS.concat(installed).map((spot, index) => {
      const owner = s.invasion?.aliens.find((a) => ['locked', 'negotiating', 'breach'].includes(a.hostage?.phase) &&
        a.hostage?.toiletIndex === index && a.state === 'active');
      return owner ? { ...spot, lockedBy: owner.id } : { ...spot };
    });
  }

  function toiletJammed(s, floor) {
    return s.incidents.some((inc) => inc.type === 'toiletjam' && inc.floor === floor);
  }

  function dirtyToilet(s, floor) {
    return s.incidents.find((inc) => inc.type === 'mess' && inc.kind === 'dirty toilet' && inc.floor === floor);
  }

  function slipperyMess(inc) {
    return inc.type === 'mess' && typeof inc.kind === 'string' &&
      (inc.kind === 'dirty toilet' || /poo|pee|vomit|droppings/i.test(inc.kind));
  }

  function fluidStains(mess) {
    if (mess.kind === 'dirty toilet') {
      return { pee: mess.dirt.pee >= 50, vomit: mess.dirt.vomit >= 50 };
    }
    return { pee: /pee/i.test(mess.kind), vomit: /vomit/i.test(mess.kind) };
  }

  function markStains(s, target, source) {
    if (!source.pee && !source.vomit) return;
    if (!target.stains) target.stains = {};
    if (source.pee) target.stains.pee = true;
    if (source.vomit) target.stains.vomit = true;
    if (C.PERSON_KINDS[target.kind] && !C.PERSON_KINDS[target.kind].animal) startNPCWash(s, target);
  }

  function soilToilet(s, floor, force = false) {
    if (!force && rnd(s) >= C.WC.dirtyChance) return;
    let mess = dirtyToilet(s, floor);
    if (!mess) {
      const toilet = toiletLocations(s).find((spot) => spot.floor === floor);
      mess = addIncident(s, 'mess', floor, toilet.x,
        { kind: 'dirty toilet', foul: true, dirt: { poo: 0, pee: 0, vomit: 0 } });
      emit(s, 'alarm', 'The WC is dirty. Send a janitor to clean it!', { floor, x: toilet.x });
    }
    const kind = ['poo', 'pee', 'vomit'][rint(s, 0, 2)];
    mess.dirt[kind] = Math.min(100, mess.dirt[kind] + rint(s, force ? 51 : 25, force ? 90 : 50));
  }

  function startSkidmarks(s, person) {
    if (!dirtyToilet(s, person.floor) || rnd(s) >= C.WC.skidChance) return;
    person.skidT = 8;
    person.skidMarkT = 0;
    emit(s, 'alarm', (C.INCIDENTS[person.type]?.name || person.name) + ' left poo skidmarks after using the dirty WC!',
      { floor: person.floor, x: person.x });
  }

  function updateSkidmarks(s, person, dt) {
    if (!(person.skidT > 0)) return;
    person.skidT = Math.max(0, person.skidT - dt);
    person.skidMarkT -= dt;
    if (person.skidMarkT <= 0 && !(person.knockoutT > 0) &&
        !['riding', 'trapped', 'stairs', 'injured', 'knockedOut'].includes(person.state) &&
        person.mode !== 'stairs' && !person.escortedBy &&
        !s.incidents.some((inc) => inc.type === 'mess' && inc.kind === 'poo skidmarks' &&
          inc.floor === person.floor && Math.abs(inc.x - person.x) < 12)) {
      addIncident(s, 'mess', person.floor, person.x, { kind: 'poo skidmarks' });
      person.skidMarkT = 2;
    }
    if (person.skidT < 1e-7) {
      delete person.skidT;
      delete person.skidMarkT;
    } else if (person.skidMarkT < 0) person.skidMarkT = 0;
  }

  function toiletOccupancy(s, floor) {
    return s.people.filter((p) => p.state === 'dining' && p.dining?.phase === 'using' && p.floor === floor).length +
      s.crew.filter((c) => c.state === 'toilet' && c.floor === floor).length +
      (s.invasion?.aliens || []).filter((a) => a.state === 'active' && a.floor === floor &&
        (a.cards?.phase === 'using' || a.pesel?.phase === 'using' || a.grumpol?.phase === 'using')).length +
      s.incidents.filter((inc) => (HARASSER_TYPES.includes(inc.type) && inc.routine === 'using' ||
        (HARASSER_TYPES.includes(inc.type) || inc.type === 'santa') && inc.pooPotion?.phase === 'shake' ||
        inc.type === 'santa' && inc.santaWcT > 0) &&
        inc.floor === floor && !inc.escortedBy && !inc.detained && !(inc.knockoutT > 0)).length;
  }

  function toiletAvailable(s, floor) {
    return toiletLocations(s).some((spot) => spot.floor === floor && !spot.lockedBy) && !toiletJammed(s, floor) &&
      !s.incidents.some((inc) => inc.type === 'fire' && inc.floor === floor) &&
      toiletOccupancy(s, floor) < C.WC.capacity;
  }

  function toiletQueue(s, floor) {
    return s.people.filter((p) => p.floor === floor && p.state === 'dining' && p.dining?.phase === 'queue' &&
      !p.frozenBy && !p.abandoned && !p.escortedBy)
      .sort((a, b) => (a.dining.queueOrder ?? Infinity) - (b.dining.queueOrder ?? Infinity) || a.id - b.id);
  }

  function toiletQueueX(s, floor, index) {
    const toilet = toiletLocations(s).find((spot) => spot.floor === floor);
    return Math.max(8, toilet.x - (index + 1) * 12);
  }

  function toiletUsable(s, spot) {
    return !spot.lockedBy && !toiletJammed(s, spot.floor) &&
      !s.incidents.some((inc) => inc.type === 'fire' && inc.floor === spot.floor);
  }

  function queueBrawl(s, p, queue) {
    if (s.shp <= 3000) return;
    const other = queue.filter((q) => q.hp > 0 && !q.terror && !q.frozenBy && !q.escortedBy &&
      !q.abandoned && !q.blastDead && !(q.blastKoT > 0) && !heldHostage(s, q.id) && !policeHoldingPerson(s, q))
      .sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
    if (!other || rnd(s) >= C.WC.queueBrawlChance) return;
    const loser = rnd(s) < 0.5 ? p : other;
    const winner = loser === p ? other : p;
    knockOutPerson(s, loser, 'toiletBrawl');
    loser.knockoutState = 'walkOut';
    emit(s, 'scuffle', null, { floor: p.floor, x: (p.x + other.x) / 2 });
    emit(s, 'alarm', winner.name + ' knocked out ' + loser.name + ' in a toilet queue brawl!',
      { floor: loser.floor, x: loser.x });
  }

  function startNPCWash(s, p) {
    const slimeyGoo = p.slimeyGoo === true;
    if (!p.stains || p.dining || C.PERSON_KINDS[p.kind]?.animal && !slimeyGoo ||
        (!['regular', 'staff', 'claustro', 'ceo', 'bigot', 'drunk', 'drugvisitor'].includes(p.kind) &&
          !p.ghostGoo && !p.ghostStench) ||
        !['walkIn', 'waiting', 'walkOut', 'chatting', 'walkToSeat', 'sitting', 'visitorSpot'].includes(p.state) ||
        p.terror || p.escortedBy || policeHoldingPerson(s, p) || p.frozenBy || p.abandoned ||
        s.lovers?.ids.includes(p.id)) return false;
    const shower = s.showers.slice().sort((a, b) =>
      Math.abs(p.floor - a.floor) - Math.abs(p.floor - b.floor))[0];
    if (slimeyGoo && !shower) return false;
    if (shower) {
      p.dining = { phase: 'shower', returnDest: p.dest, toilet: null, shower: shower.floor, cab: null, timer: 0,
        sick: false, messT: 0, vomitNext: true, triedToilets: [], washing: true };
      diningTrip(s, p, 'shower', shower.floor);
      return true;
    }
    const toilets = toiletLocations(s).slice().sort((a, b) =>
      Math.abs(p.floor - a.floor) * C.FLOOR_H + Math.abs(p.x - a.x) -
      Math.abs(p.floor - b.floor) * C.FLOOR_H - Math.abs(p.x - b.x));
    const toilet = toilets.find((spot) => !toiletJammed(s, spot.floor) &&
      !s.incidents.some((inc) => inc.type === 'fire' && inc.floor === spot.floor)) || toilets[0];
    if (!toilet) return false;
    p.dining = { phase: 'toilet', returnDest: p.dest, toilet: toilet.floor, cab: null, timer: 0,
      sick: false, messT: 0, vomitNext: true, triedToilets: [], washing: true };
    diningTrip(s, p, 'toilet', toilet.floor);
    return true;
  }

  function soilShower(s, shower, stains) {
    Object.assign(shower.dirt, stains);
    if (Object.keys(shower.dirt).length && !s.incidents.some((inc) =>
      inc.type === 'mess' && inc.kind === 'dirty shower' && inc.floor === shower.floor)) {
      addIncident(s, 'mess', shower.floor, C.SHOWER.x, { kind: 'dirty shower', foul: true });
    }
  }

  function canteenMealDuration(s) {
    return rint(s, 15, 60) / T.gameMinutesPerSecond;
  }

  function canteenDiners(s) {
    const people = s.people.filter((p) => p.state === 'dining' && p.dining?.phase === 'eating' &&
      !p.terror && !p.frozenBy && !p.escortedBy && !p.abandoned && !heldHostage(s, p.id) &&
      !policeHoldingPerson(s, p));
    const crew = s.crew.filter((c) => c.state === 'meal' && c.hp > 0 && !c.exhausted &&
      !c.terror && !heldHostage(s, c.id));
    const incidents = s.incidents.filter((inc) => inc.floor === C.CANTEEN.floor &&
      (HARASSER_TYPES.includes(inc.type) && inc.routine === 'eating' ||
        inc.type === 'santa' && inc.santaMeal?.phase === 'eating' && inc.santaMeal.floor === C.CANTEEN.floor ||
        inc.type === 'bum' && inc.bumShower?.phase === 'eating') &&
      !inc.pooPotion && !inc.escortedBy && !inc.detained && !(inc.knockoutT > 0) &&
      !policeHolding(s, inc) && !securityWorkers(s, inc).length);
    const aliens = (s.invasion?.phase === 'done' ? [] : s.invasion?.aliens || []).filter((a) =>
      a.state === 'active' && a.floor === C.CANTEEN.floor && !['drop', 'surrender', 'flee'].includes(a.mode) &&
      (a.alienMeal?.phase === 'eating' || a.curiosity?.kind === 'canteen' && a.curiosity.phase === 'sit' ||
        a.cards?.phase === 'cards' || a.pesel?.phase === 'eating' || a.grumpol?.phase === 'eating') && !a.heldBy && !a.fallen && !a.lift && !a.showerVisit &&
      !(a.type === 'doodlosaur' && a.curiosity?.phase === 'sit' &&
        s.invasion.explosives.some((item) => item.type === 'mine' && item.armed && Math.abs(item.floor - a.floor) <= 3)));
    return people.concat(crew, incidents, aliens);
  }

  function requestCanteenSeat(s, actor) {
    if (!actor.canteenSeat) actor.canteenSeat = {
      order: s.nextId++, seat: null, side: actor.x < C.SHAFT_X0 ? 'left' : 'right',
    };
  }

  function canteenSeated(actor) {
    return actor.floor !== C.CANTEEN.floor || !!actor.canteenSeat &&
      actor.canteenSeat.seat !== null && actor.x === actor.canteenSeat.seat;
  }

  function updateCanteenSeat(s, actor, dt) {
    requestCanteenSeat(s, actor);
    const diners = canteenDiners(s).filter((diner) => diner.canteenSeat);
    const visit = actor.canteenSeat;
    const waiting = diners.filter((diner) => diner.canteenSeat.seat === null)
      .sort((a, b) => a.canteenSeat.order - b.canteenSeat.order);
    if (visit.seat === null && waiting[0] === actor) {
      const occupied = new Set(diners.map((diner) => diner.canteenSeat.seat));
      const preferred = C.CANTEEN.seats.filter((seat) => (seat < C.SHAFT_X0) === (visit.side === 'left'));
      const other = C.CANTEEN.seats.filter((seat) => !preferred.includes(seat));
      const free = preferred.concat(other).find((seat) => !occupied.has(seat));
      if (free !== undefined) visit.seat = free;
    }
    if (visit.seat !== null) return walk(actor, visit.seat, T.walkSpeed, dt, s);
    const index = waiting.indexOf(actor);
    walk(actor, Math.max(116, 282 - Math.max(0, index) * 12), T.walkSpeed, dt, s);
    return false;
  }

  function cleanupCanteenSeats(s) {
    const active = new Set(canteenDiners(s));
    for (const actor of s.people.concat(s.crew, s.incidents, s.invasion?.aliens || [])) {
      if (actor.canteenSeat && !active.has(actor)) delete actor.canteenSeat;
    }
  }

  function showerLine(s, floor, order) {
    const queued = [];
    let busy = false;
    for (const p of s.people) {
      if (p.state !== 'dining' || p.dining?.shower !== floor) continue;
      if (p.dining.phase === 'showerQueue') queued.push(p.dining.queueOrder);
      if (p.dining.phase === 'showering') busy = true;
    }
    for (const inc of s.incidents) {
      if (inc.type !== 'bum' || inc.bumShower?.floor !== floor) continue;
      if (inc.bumShower.phase === 'queue') queued.push(inc.bumShower.queueOrder);
      if (inc.bumShower.phase === 'washing') busy = true;
    }
    for (const actor of s.crew.concat(s.invasion?.aliens || [])) {
      const visit = actor.showerVisit;
      if (!visit || visit.floor !== floor) continue;
      const available = actor.actor ? actor.state === 'active' && !actor.heldBy && !actor.fallen :
        actor.state === 'idle' && !actor.goal && !actor.terror && !actor.exhausted &&
          actor.hp > 0 && !heldHostage(s, actor.id);
      if (!available) continue;
      if (visit.phase === 'queue') queued.push(visit.order);
      if (visit.phase === 'washing') busy = true;
    }
    return { ahead: queued.filter((n) => n < order).length, busy,
      blocked: s.incidents.some((inc) => inc.floor === floor && ['showerjam', 'fire'].includes(inc.type)) };
  }

  function finishActorShower(s, actor) {
    const visit = actor.showerVisit;
    const shower = s.showers.find((item) => item.floor === visit.floor);
    soilShower(s, shower, actor.stains || {});
    delete actor.stains;
    clearGhostFilth(actor);
    delete actor.showerVisit;
    if (actor.role && visit.recovery) {
      actor.hp = Math.min(crewMax(actor), actor.hp + T.staffShowerHealth);
      actor.stamina = Math.min(crewMax(actor), actor.stamina + T.staffShowerStamina);
      actor.hurt = actor.hp === crewMax(actor) ? 0 : actor.hurt;
      emit(s, 'good', actor.name + ' recovered in the shower: +' + T.staffShowerHealth +
        ' HP, +' + T.staffShowerStamina + ' stamina.');
    }
    if (rnd(s) < C.SHOWER.jamChance &&
        !s.incidents.some((inc) => inc.type === 'showerjam' && inc.floor === shower.floor)) {
      addIncident(s, 'showerjam', shower.floor, C.SHOWER.x);
    }
  }

  function updateActorShower(s, actor, dt) {
    const visit = actor.showerVisit;
    if (visit.phase === 'washing' && s.incidents.some((inc) => inc.floor === visit.floor && inc.type === 'fire')) {
      visit.phase = 'queue';
      visit.order = s.nextId++;
      visit.timer = 0;
    }
    if (visit.phase === 'queue') {
      const line = showerLine(s, visit.floor, visit.order);
      const target = !line.ahead && !line.busy && !line.blocked ? C.SHOWER.x :
        Math.max(20, C.SHOWER.x - 12 - line.ahead * 8);
      if (walk(actor, target, T.walkSpeed, dt, s) && target === C.SHOWER.x) {
        visit.phase = 'washing';
        visit.timer = C.SHOWER.seconds;
        visit.order = null;
      }
    } else if (visit.phase === 'washing') {
      visit.timer = Math.max(0, visit.timer - dt);
      if (visit.timer <= 1e-7) finishActorShower(s, actor);
    }
  }

  function startCrewShower(s, worker, recovery = false) {
    const shower = s.showers.slice().sort((a, b) => Math.abs(a.floor - worker.floor) - Math.abs(b.floor - worker.floor))[0];
    if (!shower) return false;
    worker.showerVisit = { phase: 'travel', floor: shower.floor, order: null, timer: 0, ...(recovery ? { recovery: true } : {}) };
    worker.patrol = false;
    worker.animalWatch = false;
    worker.careFloor = null;
    worker.goalQueue = [];
    return commandCrew(s, worker.id, shower.floor, C.SHOWER.x - 12, { type: 'showerVisit' });
  }

  function updateBumShower(s, inc, dt) {
    if (!inc.bumShower && s.showers.length) {
      const shower = s.showers.slice().sort((a, b) => Math.abs(a.floor - inc.floor) - Math.abs(b.floor - inc.floor))[0];
      inc.bumShower = { phase: 'canteen', floor: shower.floor, timer: 0, queueOrder: null, pooed: false };
    }
    const visit = inc.bumShower;
    if (!visit || visit.phase === 'done') return false;
    if (visit.phase === 'canteen') {
      if (moveHarasserTo(s, inc, C.CANTEEN.floor, C.CANTEEN.x, dt, 0.9)) {
        visit.phase = 'eating';
        visit.timer = canteenMealDuration(s);
        requestCanteenSeat(s, inc);
      }
    } else if (visit.phase === 'eating') {
      if (!updateCanteenSeat(s, inc, dt)) return true;
      visit.timer = Math.max(0, visit.timer - dt);
      if (visit.timer <= 1e-7) {
        visit.timer = 0;
        visit.phase = 'shower';
      }
    } else if (visit.phase === 'shower') {
      if (moveHarasserTo(s, inc, visit.floor, C.SHOWER.x - 12, dt, visit.pooed ? 1.6 : 0.9)) {
        visit.phase = 'queue';
        visit.queueOrder = s.nextId++;
      }
    } else if (visit.phase === 'queue') {
      const line = showerLine(s, visit.floor, visit.queueOrder);
      const target = !line.ahead && !line.busy && !line.blocked ? C.SHOWER.x :
        Math.max(20, C.SHOWER.x - 12 - line.ahead * 8);
      if (walk(inc, target, T.walkSpeed, dt, s) && target === C.SHOWER.x) {
        visit.phase = 'washing';
        visit.queueOrder = null;
        visit.timer = C.SHOWER.seconds;
        if (visit.pooed) infestRoaches(s, visit.floor, C.SHOWER.x);
      }
    } else if (visit.phase === 'washing') {
      visit.timer = Math.max(0, visit.timer - dt);
      if (visit.timer <= 1e-7) {
        const shower = s.showers.find((item) => item.floor === visit.floor);
        soilShower(s, shower, { poo: true, ...(inc.stains || {}) });
        delete inc.stains;
        visit.phase = 'done';
        visit.timer = 0;
        if (rnd(s) < C.SHOWER.jamChance &&
            !s.incidents.some((other) => other.type === 'showerjam' && other.floor === visit.floor)) {
          addIncident(s, 'showerjam', visit.floor, C.SHOWER.x);
        }
      }
    }
    return true;
  }

  function visitToilet(s, crewId, floor) {
    const c = s.crew.find((person) => person.id === crewId);
    if (!c || c.hp <= 0 || c.exhausted || ['dead', 'hidden', 'down', 'hospital', 'sleeping'].includes(c.state) ||
        s.over || s.won || s.dayEnded) return { ok: false, msg: 'Select an available staff member for a WC break.' };
    if (c.state === 'toilet' || c.goal?.intent?.type === 'toilet') {
      return { ok: false, msg: 'That staff member is already on a WC break.' };
    }
    const toilets = toiletLocations(s).filter((spot) => (floor === undefined || spot.floor === floor) && toiletAvailable(s, spot.floor))
      .sort((a, b) => Math.abs(c.floor - a.floor) * C.FLOOR_H + Math.abs(c.x - a.x) -
        Math.abs(c.floor - b.floor) * C.FLOOR_H - Math.abs(c.x - b.x));
    if (!toilets.length) return { ok: false, msg: 'No free, working WC is available. Try again later.' };
    const toilet = toilets[0];
    releaseCrewService(s, c, c.task);
    commandCrew(s, c.id, toilet.floor, toilet.x, { type: 'toilet' });
    return { ok: true, msg: c.name + ' is heading to the WC for a 15-second break (+15 stamina).' };
  }

  function visitCrewCanteen(s, crewId) {
    const c = s.crew.find((person) => person.id === crewId);
    if (!c || c.hp <= 0 || c.exhausted || ['dead', 'hidden', 'down', 'hospital', 'sleeping'].includes(c.state) ||
        s.over || s.won || s.dayEnded) return { ok: false, msg: 'Select an available staff member for a canteen meal.' };
    if (c.mealDay === s.day) return { ok: false, msg: 'That staff member has already eaten in the canteen this shift.' };
    if (c.state === 'meal' || c.goal?.intent?.type === 'meal') {
      return { ok: false, msg: 'That staff member is already on a canteen break.' };
    }
    if (s.incidents.some((inc) => inc.type === 'fire' && inc.floor === C.CANTEEN.floor)) {
      return { ok: false, msg: 'The canteen is unsafe. Extinguish the fire first.' };
    }
    releaseCrewService(s, c, c.task);
    commandCrew(s, c.id, C.CANTEEN.floor, C.CANTEEN.x, { type: 'meal' });
    return { ok: true, msg: c.name + ' is heading to the canteen: a 15–60 game minute meal restores full HP, once per shift.' };
  }

  function seekToilet(s, p) {
    const destination = p.dining.sick ? 0 : p.dining.returnDest;
    const score = (spot) => Math.abs(spot.floor - p.floor) + Math.abs(spot.floor - destination);
    const toilet = toiletLocations(s).reduce((best, spot) => score(spot) < score(best) ||
      (score(spot) === score(best) && Math.abs(spot.floor - destination) < Math.abs(best.floor - destination)) ? spot : best);
    p.dining.toilet = toilet.floor;
    diningTrip(s, p, 'toilet', toilet.floor);
  }

  function finishToilet(s, p) {
    if (p.dining.phase === 'using') {
      p.toiletExit = { floor: p.floor, x: p.x };
      delete p.stains;
      clearGhostFilth(p);
      if (p.dining.washing) {
        emit(s, 'good', p.name + ' washed off the mess at the WC.', { floor: p.floor, x: p.x });
      }
    }
    if (p.dining.sick || p.scorecarder) {
      diningTrip(s, p, 'leaving', 0);
    } else {
      const dest = p.dining.returnDest;
      p.dining = null;
      p.dest = dest;
      p.state = 'walkOut';
      p.tx = roomDoorX(s);
      if (p.floor !== dest) assignRoute(s, p);
    }
  }

  function startBodilyAnimation(person, kind) {
    person.bodilyKind = kind;
    person.bodilyT = T.bodilyAnimationSeconds;
  }

  function updateBodilyAnimation(person, dt) {
    if (!(person.bodilyT > 0)) return;
    person.bodilyT = Math.max(0, person.bodilyT - dt);
    if (person.bodilyT < 1e-7) {
      delete person.bodilyT;
      delete person.bodilyKind;
    }
  }

  function visitorAccident(s, p, kind, source = 'canteen') {
    const e = s.elevators.find((cab) => cab.riders.includes(p.id));
    if (e) {
      if (e.soiled) return;
      e.soiled = kind;
      dirty(s, e, 30);
      shitHappens(s, 5, source + ' accident in cab ' + e.id);
      emit(s, 'alarm', p.name + ' left ' + kind + ' in elevator ' + e.id + '. Send a janitor!');
    } else if (!s.incidents.some((inc) => inc.type === 'mess' && inc.floor === p.floor &&
        inc.kind === source + ' ' + kind && Math.abs(inc.x - p.x) < 20)) {
      addIncident(s, 'mess', p.floor, p.x, { kind: source + ' ' + kind, foul: true });
    }
    if (kind === 'vomit') p.vomitT = T.vomitAnimationSeconds;
    else startBodilyAnimation(p, kind);
  }

  function updatePoisoning(s) {
    if (s.shp >= 2500 && s.poisoningMilestone < 5) {
      s.poisoningMilestone = 5;
      const outbreak = rnd(s) < 0.5;
      emit(s, outbreak ? 'alarm' : 'info', outbreak ?
        'Canteen food poisoning at 2500 SHP! The mystery stew has won. Diners need toilets, then the exit.' :
        'Canteen inspection at 2500 SHP: the mystery stew passed. This time.');
      if (!outbreak) return;
      unlockAchievement(s, 'event:poisoning');
      for (const p of s.people) {
        if (!p.dining || p.dining.sick || p.floor !== C.CANTEEN.floor ||
            !['canteen', 'eating'].includes(p.dining.phase) || !['walkOut', 'dining'].includes(p.state)) continue;
        p.dining.sick = true;
        p.dining.messT = 0;
        seekToilet(s, p);
      }
    }
  }

  function diningArrival(s, p) {
    const d = p.dining;
    if (d.phase === 'canteen') {
      p.state = 'dining';
      d.phase = 'eating';
      d.timer = canteenMealDuration(s);
      requestCanteenSeat(s, p);
    } else if (d.phase === 'shower') {
      p.state = 'dining';
      d.phase = 'showerQueue';
      d.queueOrder = s.nextId++;
    } else if (d.phase === 'toilet') {
      const queue = toiletQueue(s, p.floor);
      if (queue.length > C.WC.queueOverflow) {
        if (!Array.isArray(d.queueVisited)) d.queueVisited = [];
        if (!d.queueVisited.includes(p.floor)) d.queueVisited.push(p.floor);
        const toilets = toiletLocations(s).filter((spot) => toiletUsable(s, spot) &&
          !d.queueVisited.includes(spot.floor))
          .map((spot) => ({ spot, length: toiletQueue(s, spot.floor).length }))
          .sort((a, b) => a.length - b.length || Math.abs(a.spot.floor - p.floor) - Math.abs(b.spot.floor - p.floor));
        if (toilets.length && toilets[0].length < queue.length) {
          d.toilet = toilets[0].spot.floor;
          emit(s, 'info', p.name + ' found a long toilet queue and is trying another bathroom.');
          diningTrip(s, p, 'toilet', d.toilet);
          return;
        }
      }
      p.state = 'dining';
      d.phase = 'queue';
      d.timer = 0;
      d.queueOrder = s.nextId++;
      queueBrawl(s, p, queue);
    } else if (d.phase === 'cabRide') {
      finishToilet(s, p);
    } else if (d.phase === 'leaving') {
      s.people.splice(s.people.indexOf(p), 1);
    }
  }

  function updateDining(s, p, dt) {
    const d = p.dining;
    if (!d || p.frozenBy || p.abandoned) return false;
    if (p.scorecarderPotion?.phase === 'toilet' && p.scorecarderPotion.burst &&
        !['riding', 'trapped', 'stairs', 'dining'].includes(p.state)) {
      p.scorecarderPotion.trailT = Math.max(0, p.scorecarderPotion.trailT - dt);
      if (!p.scorecarderPotion.trailT) {
        pooPotionMess(s, p);
        p.scorecarderPotion.trailT = 1.2;
      }
    }
    if (d.sick) {
      d.messT -= dt;
      if (d.messT <= 0) {
        visitorAccident(s, p, d.vomitNext ? 'vomit' : 'poo');
        d.vomitNext = !d.vomitNext;
        d.messT = 5;
      }
    }
    if (p.state === 'stairs') {
      if (walk(p, STAIRS_CX, T.walkSpeed, dt, s)) {
        p.stairsT += dt;
        if (p.stairsT >= T.stairsSecondsPerFloor) {
          p.stairsT = 0;
          p.floor += p.stairsDir;
          if (p.floor === p.dest) {
            p.state = 'walkOut';
          } else p.stairsDir = Math.sign(p.dest - p.floor);
        }
      }
      return true;
    }
    if (p.state === 'waiting' && (p.patience < 40 || fireActive(s) || powerOut(s)) && p.floor !== p.dest) {
      if (powerOut(s) && !C.PERSON_KINDS[p.kind]?.animal) {
        p.dest = 0;
        p.elev = null;
        p.dining = null;
        p.blackoutEvac = true;
        p.state = p.floor === 0 ? 'walkOut' : 'stairs';
        p.stairsT = 0;
        p.stairsDir = p.floor === 0 ? 0 : -1;
        return true;
      }
      p.state = 'stairs';
      p.stairsT = 0;
      p.stairsDir = Math.sign(p.dest - p.floor);
      p.elev = null;
      return true;
    }
    if (p.state === 'walkOut' && p.floor === p.dest && ['eating', 'queue', 'using', 'cab', 'showerQueue', 'showering'].includes(d.phase)) {
      p.state = 'dining';
    }
    if (p.state !== 'dining') return false;
    if (d.phase === 'showerQueue') {
      p.mood = Math.max(0, p.mood - dt);
      const line = showerLine(s, d.shower, d.queueOrder);
      const target = !line.ahead && !line.busy && !line.blocked ? C.SHOWER.x :
        Math.max(20, C.SHOWER.x - 12 - line.ahead * 8);
      if (walk(p, target, T.walkSpeed, dt, s) && target === C.SHOWER.x) {
        d.phase = 'showering';
        d.timer = C.SHOWER.seconds;
        delete d.queueOrder;
      }
    } else if (d.phase === 'showering') {
      d.timer = Math.max(0, d.timer - dt);
      if (d.timer <= 1e-7) {
        const shower = s.showers.find((item) => item.floor === d.shower);
        soilShower(s, shower, p.stains || {});
        delete p.stains;
        clearGhostFilth(p);
        if (rnd(s) < C.SHOWER.jamChance && !s.incidents.some((inc) => inc.type === 'showerjam' && inc.floor === shower.floor)) {
          addIncident(s, 'showerjam', shower.floor, C.SHOWER.x);
        }
        const dest = d.returnDest;
        p.dining = null;
        p.dest = dest;
        p.state = 'walkOut';
        p.tx = roomDoorX(s);
        if (p.floor !== dest) assignRoute(s, p);
        emit(s, 'good', p.name + ' washed in the shower.', { floor: p.floor, x: p.x });
      }
    } else if (d.phase === 'eating') {
      if (fireActive(s)) {
        seekToilet(s, p);
        return true;
      }
      if (!updateCanteenSeat(s, p, dt)) return true;
      d.timer = Math.max(0, d.timer - dt);
      if (d.timer === 0) seekToilet(s, p);
    } else if (d.phase === 'queue') {
      if (d.queueOrder === undefined) d.queueOrder = s.nextId++;
      if (!d.washing && !p.scorecarderPotion && !d.triedToilets.includes(p.floor)) d.triedToilets.push(p.floor);
      const blocked = !toiletLocations(s).some((spot) => spot.floor === p.floor && !spot.lockedBy) ||
        toiletJammed(s, p.floor) || s.incidents.some((inc) => inc.type === 'fire' && inc.floor === p.floor);
      if (!blocked) {
        const queue = toiletQueue(s, p.floor);
        const index = queue.indexOf(p);
        if (index >= 0) {
          const toilet = toiletLocations(s).find((spot) => spot.floor === p.floor);
          const target = index === 0 && toiletAvailable(s, p.floor) ? toilet.x : toiletQueueX(s, p.floor, index);
          if (walk(p, target, T.walkSpeed, dt, s) && target === toilet.x) {
            d.phase = 'using';
            d.timer = p.scorecarderPotion ? 3 : C.WC.seconds;
            delete d.queueOrder;
          }
        }
      } else if (p.scorecarderPotion) {
        const next = toiletLocations(s).filter((spot) => spot.floor !== p.floor && toiletAvailable(s, spot.floor))
          .sort((a, b) => Math.abs(a.floor - p.floor) - Math.abs(b.floor - p.floor))[0];
        if (next) {
          d.toilet = next.floor;
          diningTrip(s, p, 'toilet', next.floor);
        }
      } else if (d.washing) {
        const next = toiletLocations(s).filter((spot) => spot.floor !== p.floor && !toiletJammed(s, spot.floor) &&
          !spot.lockedBy && !s.incidents.some((inc) => inc.type === 'fire' && inc.floor === spot.floor))
          .sort((a, b) => Math.abs(a.floor - p.floor) - Math.abs(b.floor - p.floor))[0];
        if (next) {
          d.toilet = next.floor;
          diningTrip(s, p, 'toilet', next.floor);
        }
      } else if (d.triedToilets.length < 2) {
        const next = toiletLocations(s).filter((spot) => !d.triedToilets.includes(spot.floor))
          .sort((a, b) => Math.abs(a.floor - p.floor) - Math.abs(b.floor - p.floor))[0];
        d.toilet = next.floor;
        emit(s, 'info', p.name + ' found the WC unavailable and is trying another toilet.');
        diningTrip(s, p, 'toilet', next.floor);
      } else {
        d.phase = 'cab';
        delete d.queueOrder;
        d.timer = 0;
        d.cab = null;
        emit(s, 'alarm', p.name + ' found both WCs unavailable and is looking for an elevator restroom.');
      }
    } else if (d.phase === 'using') {
      d.timer = Math.max(0, d.timer - dt);
      if (d.timer === 0) {
        if (p.scorecarderPotion) {
          pooPotionToilet(s, p.floor);
          pooPotionMess(s, p, 'poo burst');
          p.scorecarderPotion.phase = 'fall';
          d.phase = 'potionFall';
          d.timer = 1.2;
          s.joyTotal += 500;
          s.stats.joyDay += 500;
          emit(s, 'good', 'Scorecarder made a poo explosion! +500 joy.', { floor: p.floor, x: p.x });
          return true;
        }
        if (!d.washing && dirtyToilet(s, p.floor)) {
          p.mood = Math.max(0, p.mood - 25);
          shitHappens(s, 3, 'a visitor used a dirty toilet');
          emit(s, 'alarm', p.name + ' is unhappy about the dirty WC!', { floor: p.floor, x: p.x });
          if (rnd(s) < C.WC.vomitChance) visitorAccident(s, p, 'vomit', 'dirty WC');
          startSkidmarks(s, p);
        }
        if (!d.washing) {
          soilToilet(s, p.floor);
          if (!toiletJammed(s, p.floor) && rnd(s) < C.CANTEEN.jamChance) {
            addIncident(s, 'toiletjam', p.floor, toiletLocations(s).find((spot) => spot.floor === p.floor).x);
          }
        }
        finishToilet(s, p);
      }
    } else if (d.phase === 'potionFall') {
      d.timer = Math.max(0, d.timer - dt);
      if (d.timer <= 1e-7) {
        delete p.scorecarderPotion;
        finishToilet(s, p);
      }
    } else if (d.phase === 'cab') {
      d.timer += dt;
      let e = elevById(s, d.cab);
      if (!e || !usable(e) || e.manualStop || e.riders.length >= capacity(e)) {
        e = s.elevators.filter((cab) => usable(cab) && !cab.manualStop && serves(cab, p.floor) &&
          cab.riders.length < capacity(cab) && cab.floors.some((floor) => floor !== p.floor))
          .sort((a, b) => Math.abs(doorX(a.idx) - p.x) + Math.abs(a.pos - p.floor) * C.FLOOR_H -
            Math.abs(doorX(b.idx) - p.x) - Math.abs(b.pos - p.floor) * C.FLOOR_H)[0];
        d.cab = e ? e.id : null;
      }
      if (e && !s.fireLockdown && !powerOut(s)) {
        addStop(e, p.floor);
        if (walk(p, doorX(e.idx), T.walkSpeed, dt, s) && Math.abs(e.pos - p.floor) < 0.01 && e.phase === 'open') {
          e.riders.push(p.id);
          p.elev = e.id;
          p.lastElev = e.id;
          p.lastModel = e.model;
          p.leg = e.floors.filter((floor) => floor >= 0 && floor !== p.floor)
            .sort((a, b) => Math.abs(a - p.floor) - Math.abs(b - p.floor))[0];
          p.dest = p.leg;
          p.state = 'riding';
          d.phase = 'cabRide';
          addStop(e, p.leg);
          visitorAccident(s, p, rnd(s) < 0.5 ? 'pee' : 'poo');
        }
      }
      if (p.state === 'dining' && d.timer >= 25) {
        emit(s, 'alarm', p.name + ' could not find a free cab. A corridor accident was unavoidable.');
        visitorAccident(s, p, 'poo');
        finishToilet(s, p);
      }
    }
    return true;
  }

  function deliver(s, p) {
    const m = C.MODELS[p.lastModel] || C.MODELS.rattlebox;
    const kd = C.PERSON_KINDS[p.kind] || C.PERSON_KINDS.regular;
    if (p.mood < kd.rageBelow) {
      rage(s, p);
      return;
    }
    const cab = elevById(s, p.lastElev);
    if (cab) dirty(s, cab, T.dirtPerTrip * (p.kind === 'ceo' ? 0.5 : 1));
    // poo or pee in the cab / on the destination floor: NO joy until it is cleaned
    const ew = (cab && cab.soiled) || s.incidents.some((i) => i.type === 'mess' && (i.animal || i.foul) && i.floor === p.floor);
    if (ew || kd.animal) {
      s.stats.delivered++;
      s.stats.deliveredDay++;
      if (kd.animal) {
        // animals do not care, but somebody's lost pet found its way: a tiny bit of joy
        if (!ew) {
          const joy = s.superBoostT > 0 ? 40 : 10;
          s.joyTotal += joy;
          s.stats.joyDay += joy;
        }
        return;
      }
      emit(s, 'float', 'EW! 0 joy', { floor: p.floor, x: p.x, color: '#a0703a' });
      p.mood = Math.min(p.mood, 40);
      if (s.combo) shitHappens(s, 3, p.name + ' stepped in it');
      return;
    }
    let joy = Math.max(5, p.mood) * m.joy;
    // special guests pay back happiness generously
    if (p.mood >= 60) joy *= kd.joy;
    if (s.upgrades.muzak) joy *= 1.15;
    if (cab) {
      joy *= (0.75 + cab.oxygen / 400) * (1 + 0.1 * minPart(cab) / 100);
      joy *= 1 + 0.04 * cab.tuning.music + (cab.abilities.includes('joy') ? 0.15 : 0);
    }
    if (isNightmare(s)) joy *= 1.5;
    if (p.mood >= T.utterlyHappy) {
      s.idleT = 0;
      s.comboCoolT = 0;
      const before = joyMultiplier(s);
      s.combo = (s.combo || 0) + 1;
      s.stats.bestCombo = Math.max(s.stats.bestCombo || 0, s.combo);
      const after = joyMultiplier(s);
      if (after > before) {
        emit(s, 'good', '🌈 ' + s.combo + ' utterly happy trips in a row! Joy multiplier ×' + after.toFixed(2));
        emit(s, 'sfx', null, { sfx: 'combo' });
      }
      s.superBar = (s.superBar || 0) + T.superPerTrip * joyMultiplier(s) * (p.kind === 'claustro' ? 2 : 1);
    } else if (p.mood >= 60) {
      s.idleT = 0;
      s.superBar += T.superPerTrip * 0.5;
    } else if (p.mood < 30) {
      shitHappens(s, 2, p.name + ' arrived grumpy');
    }
    joy *= joyMultiplier(s);
    joy *= s.superBoostT > 0 ? 4 : s.superT > 0 ? 2 : 1;
    if (cab) joy *= 1 - (cab.dirt || 0) / 250; // nobody enjoys a filthy cab
    joy = Math.round(joy);
    const cash = joy / 8 * (1 - shpCashPenalty(s));
    s.joyTotal += joy;
    s.money += cash;
    s.stats.delivered++;
    s.stats.deliveredDay++;
    s.stats.joyDay += joy;
    s.stats.moneyDay += cash;
    if (joy >= 90) emit(s, 'float', '+' + joy, { floor: p.floor, x: p.x, color: '#ffe066' });
    if (p.mood >= T.utterlyHappy) {
      if (s.shp > 0) {
        const relief = Math.min(s.shp, 1);
        s.shp -= relief;
        s.divineShpOffset += relief;
      }
      if (s.cashTips.length < T.tipMax && rnd(s) < T.tipChance) {
        const money = Math.round(rint(s, 10, 25) * (1 + progress(s.day)));
        s.cashTips.push({ id: s.nextId++, floor: p.floor, x: clamp(p.x, 20, C.WORLD_W - 20), money, age: 0 });
        emit(s, 'info', '💵 ' + p.name + ' left a $' + money + ' tip. The manager can collect it.', { floor: p.floor, x: p.x });
      }
    }
    if (s.superBar >= 100) superEvent(s);
  }

  // Unhappy staff and CEOs go into a rage when they finally arrive.
  function rage(s, p) {
    s.stats.delivered++;
    s.stats.deliveredDay++;
    s.stats.rages = (s.stats.rages || 0) + 1;
    shitHappens(s, p.kind === 'ceo' ? 20 : 10, p.name + ' rages');
    if (p.kind === 'ceo') {
      const fine = passengerFine(s, Math.round(60 + 180 * progress(s.day)));
      s.money -= fine;
      s.joyTotal = Math.max(0, s.joyTotal - 150);
      emit(s, 'alarm', '💢 ' + p.name + ' is FURIOUS about the trip! Fined $' + fine + ' and -150 joy.');
      emit(s, 'float', '-$' + fine, { floor: p.floor, x: p.x, color: '#ff4444' });
    } else {
      const e = elevById(s, p.lastElev);
      if (e) dirty(s, e, 10);
      if (e && rnd(s) < 0.5) {
        const part = pick(s, C.PARTS);
        e.parts[part] = Math.max(1, e.parts[part] - 15);
        emit(s, 'alarm', '💢 ' + p.name + ' (staff) RAGES and kicks elevator ' + e.id + '! ' + part + ' -15%');
      } else {
        addIncident(s, 'mess', p.floor, p.x, { kind: 'trash thrown by a raging worker' });
        emit(s, 'alarm', '💢 ' + p.name + ' (staff) RAGES and trashes floor ' + floorLabel(p.floor) + '!');
      }
    }
    emit(s, 'sfx', null, { sfx: 'rage' });
  }

  function dogServiceTrip(s, dt) {
    if (s.fireLockdown || powerOut(s)) return;
    const dogs = s.people.filter((p) => p.kind === 'dog' && !p.serviceRide && !p.frozenBy &&
      !p.abandoned && p.state === 'waiting' && p.floor === 0);
    for (const p of dogs) {
      if (rnd(s) >= C.PERSON_KINDS.dog.serviceTripRate * dt) continue;
      const e = s.elevators.find((cab) => cab.service);
      if (!e || !usable(e) || e.manualStop || e.riders.length >= capacity(e)) continue;
      const destinations = e.floors.filter((floor) => floor >= 2 && floor !== p.dest);
      if (!destinations.length) continue;
      p.serviceRide = true;
      p.elev = e.id;
      p.leg = pick(s, destinations);
      p.dest = p.leg;
      p.tx = doorX(e.idx);
      p.state = 'serviceWalk';
      addStop(e, 0);
      emit(s, 'info', '🐕 ' + p.name + ' wandered into the service elevator.', { floor: 0, x: p.x });
    }
  }

  function boardServiceDogs(s, e, floor) {
    for (const p of s.people) {
      if (e.riders.length >= capacity(e)) break;
      if (p.kind !== 'dog' || !p.serviceRide || p.state !== 'serviceWait' || p.elev !== e.id ||
          p.floor !== floor || e.floors.indexOf(floor) < 0) continue;
      p.state = 'riding';
      p.lastModel = e.model;
      p.lastElev = e.id;
      e.riders.push(p.id);
      addStop(e, p.leg);
    }
  }

  // Animals do their business wherever they are.
  function animalBusiness(s, p, dt) {
    const kd = C.PERSON_KINDS[p.kind];
    if (p.state === 'riding' || p.state === 'trapped') {
      const e = s.elevators.find((x) => x.riders.indexOf(p.id) !== -1);
      if (!e || e.soiled || rnd(s) >= kd.pooRate * dt) return;
      e.soiled = p.kind === 'dog' ?
        (e.service ? pick(s, ['pee', 'poo', 'vomit']) : rnd(s) < 0.5 ? 'pee' : 'poo') : 'poo';
      if (e.soiled === 'vomit') p.vomitT = T.vomitAnimationSeconds;
      else startBodilyAnimation(p, e.soiled);
      dirty(s, e, 30);
      const action = e.soiled === 'pee' ? ' PEED' : e.soiled === 'poo' ? ' POOPED' : ' VOMITED';
      emit(s, 'alarm', kd.icon + ' ' + p.name + action + ' in ' +
        (e.service ? 'service ' : '') + 'elevator ' + e.id + '! No joy from that cab until a janitor cleans it.');
      if (p.kind !== 'reindeer') emit(s, 'sfx', null, { sfx: p.kind === 'dog' ? 'bark' : 'cluck' });
      shitHappens(s, 8, 'animal accident in cab ' + e.id);
      return;
    }
    if (p.state !== 'waiting' && p.state !== 'walkIn') return;
    if (rnd(s) >= kd.floorPooRate * dt) return;
    const bin = s.bins.find((b) => b.floor === p.floor && Math.abs(b.x - p.x) < 25);
    if (bin && !bin.dirty && rnd(s) < 0.3) {
      bin.dirty = true;
      startBodilyAnimation(p, 'pee');
      emit(s, 'alarm', p.name + ' peed on a bin. Send a janitor.', { floor: p.floor, x: bin.x });
      return;
    }
    if (p.kind === 'reindeer' && rnd(s) < kd.giftChance && s.reindeerGifts.length < 20) {
      s.reindeerGifts.push({ id: s.nextId++, floor: p.floor, x: p.x, money: rint(s, 15, 60) });
      emit(s, 'good', p.name + ' left a small present. The manager can open it!', { floor: p.floor, x: p.x });
      return;
    }
    if (kd.eggChance && rnd(s) < kd.eggChance) {
      s.money += 50;
      s.stats.moneyDay += 50;
      emit(s, 'good', '🥚 ' + p.name + ' laid a GOLDEN EGG on floor ' + floorLabel(p.floor) + '! +$50');
      emit(s, 'float', '+$50 🥚', { floor: p.floor, x: p.x, color: '#ffd700' });
      emit(s, 'sfx', null, { sfx: 'cluck' });
      return;
    }
    if (s.incidents.some((i) => i.type === 'mess' && i.animal && i.floor === p.floor)) return;
    const kind = p.kind === 'dog' ? (rnd(s) < 0.5 ? 'dog poo' : 'dog pee puddle') :
      p.kind === 'reindeer' ? 'reindeer droppings' : 'chicken poop & feathers';
    addIncident(s, 'mess', p.floor, p.x, { kind, animal: true });
    startBodilyAnimation(p, kind.includes('pee') ? 'pee' : 'poo');
    if (p.kind !== 'reindeer') emit(s, 'sfx', null, { sfx: p.kind === 'dog' ? 'bark' : 'cluck' });
  }

  function updateAnimalAction(s, p, dt) {
    if (!['dog', 'chicken', 'duck', 'goose'].includes(p.kind)) return false;
    const active = ['walkIn', 'waiting', 'walkOut'].includes(p.state) && !p.escortedBy &&
      !p.frozenBy && !p.terror && !p.abandoned && p.invasionEntry === undefined &&
      !s.crew.some((c) => c.goal?.intent?.type === 'catchAnimal' && c.goal.intent.person === p.id);
    if (!active) {
      delete p.animalAction;
      return false;
    }
    if (!p.animalAction) {
      if (rnd(s) >= dt / 24) return false;
      const victim = p.kind === 'goose' && s.people.find((other) => other.kind === 'regular' &&
        other.floor === p.floor && Math.abs(other.x - p.x) < 70 &&
        ['walkIn', 'waiting', 'walkOut'].includes(other.state) && !other.escortedBy);
      if (victim && rnd(s) < 0.6) {
        p.animalAction = { kind: 'chase', timer: 4, target: victim.id };
      } else if (p.kind === 'dog' && rnd(s) < 0.5) {
        p.animalAction = { kind: rnd(s) < 0.5 ? 'sit' : 'lie', timer: rint(s, 2, 6) };
      } else {
        p.animalAction = { kind: 'jump', timer: 0.6 };
      }
    }
    const action = p.animalAction;
    action.timer = Math.max(0, action.timer - dt);
    if (action.kind === 'chase') {
      const victim = s.people.find((other) => other.id === action.target && other.kind === 'regular' &&
        other.floor === p.floor && ['walkIn', 'waiting', 'walkOut'].includes(other.state));
      if (!victim) action.timer = 0;
      else if (Math.abs(victim.x - p.x) <= 8) {
        p.face = Math.sign(victim.x - p.x) || p.face;
        p.animalAction = { kind: 'bite', timer: 0.7 };
        shitHappens(s, 1, 'a goose nipped a visitor');
      } else walk(p, victim.x, T.walkSpeed * 1.4, dt, s);
    }
    if (action.timer <= 1e-7 && p.animalAction === action) delete p.animalAction;
    return action.kind !== 'jump';
  }

  // Bigots make trouble wherever they go (more so the grumpier they get).
  function bigotTrouble(s, p, dt) {
    const kd = C.PERSON_KINDS[p.kind];
    const grump = 1 + (100 - p.mood) / 50;
    if (rnd(s) >= kd.troubleRate * grump * dt) return;
    const riding = p.state === 'riding';
    const e = riding ? s.elevators.find((x) => x.riders.indexOf(p.id) !== -1) : null;
    const r = rnd(s);
    if (r < 0.12) {
      // a fight breaks out
      const fl = e ? Math.round(e.pos) : p.floor;
      emit(s, 'alarm', '🤬 ' + p.name + ' (bigot) started a FIGHT on floor ' + floorLabel(fl) + '!');
      emit(s, 'scuffle', null, { floor: fl, x: e ? doorX(e.idx) : p.x });
      spawnInjury(s, fl, e ? doorX(e.idx) + 10 : p.x + 6, pick(s, C.PEOPLE_NAMES) + ' (punched by a bigot)');
    } else if (r < 0.45 && e) {
      const part = pick(s, C.PARTS);
      e.parts[part] = Math.max(1, e.parts[part] - 8);
      dirty(s, e, 6);
      shitHappens(s, 4, p.name + ' kicked cab ' + e.id);
      emit(s, 'alarm', '🤬 ' + p.name + ' kicks the wall of elevator ' + e.id + '! ' + part + ' -8%');
    } else if (r < 0.7 && !riding) {
      addIncident(s, 'mess', p.floor, p.x, { kind: 'litter thrown by a bigot' });
    } else {
      let n = 0;
      s.people.forEach((q) => {
        if (q === p || q.kind === 'bigot' || (C.PERSON_KINDS[q.kind] && C.PERSON_KINDS[q.kind].animal)) return;
        const same = riding ? e && e.riders.indexOf(q.id) !== -1 : q.floor === p.floor && q.state !== 'riding' && Math.abs(q.x - p.x) < 50;
        if (same) {
          q.mood = Math.max(0, q.mood - 25);
          n++;
        }
      });
      if (n) {
        shitHappens(s, 4, p.name + ' insulted ' + n + ' tenant' + (n > 1 ? 's' : ''));
        emit(s, 'float', '🤬 #@!%', { floor: riding ? Math.round(e.pos) : p.floor, x: p.x, color: '#ff7043' });
      }
    }
  }

  function drunkTrouble(s, p, dt) {
    if (p.state === 'trapped' || rnd(s) >= C.PERSON_KINDS.drunk.troubleRate * dt) return;
    const riding = p.state === 'riding';
    const e = riding ? s.elevators.find((cab) => cab.riders.indexOf(p.id) !== -1) : null;
    if (riding && !e) return;
    const roll = rnd(s);
    if (roll < 0.45) {
      if (e) {
        e.soiled = rnd(s) < 0.5 ? 'pee' : 'vomit';
        if (e.soiled === 'vomit') p.vomitT = T.vomitAnimationSeconds;
        else startBodilyAnimation(p, 'pee');
        dirty(s, e, 30);
        shitHappens(s, 8, p.name + ' soiled cab ' + e.id);
        emit(s, 'alarm', '🥴 ' + p.name + (e.soiled === 'pee' ? ' mistook elevator ' + e.id + ' for a restroom!' : ' redecorated elevator ' + e.id + ' with vomit!') + ' A janitor is needed.');
      } else {
        p.vomitT = T.vomitAnimationSeconds;
        addIncident(s, 'mess', p.floor, p.x, { kind: 'drunken vomit', foul: true });
        emit(s, 'alarm', '🥴 ' + p.name + ' left an unpleasant surprise on floor ' + floorLabel(p.floor) + '.');
      }
      return;
    }
    const targets = s.people.filter((q) => {
      if (q === p || q.kind === 'drunk' || q.kind === 'drugvisitor') return false;
      return e ? e.riders.indexOf(q.id) !== -1 :
        q.floor === p.floor && (q.state === 'waiting' || q.state === 'walkIn' || q.state === 'walkOut') && Math.abs(q.x - p.x) < 35;
    });
    if (!targets.length) return;
    const target = pick(s, targets);
    if (roll < 0.8) {
      target.mood = Math.max(0, target.mood - 15);
      if (!e) target.x = clamp(target.x + (target.x >= p.x ? 10 : -10), 6, C.WORLD_W - 6);
      shitHappens(s, 3, p.name + ' shoved ' + target.name);
      emit(s, 'alarm', '🥴 ' + p.name + ' bumped into ' + target.name + ' and insisted the floor moved.');
    } else {
      if (e) e.riders.splice(e.riders.indexOf(target.id), 1);
      emit(s, 'alarm', '🥴 ' + p.name + ' got into a silly scuffle with ' + target.name + '.');
      emit(s, 'scuffle', null, { floor: e ? Math.round(e.pos) : target.floor, x: e ? doorX(e.idx) : target.x });
      if (target.staffId) {
        target.floor = e ? Math.round(e.pos) : target.floor;
        target.x = e ? doorX(e.idx) + 10 : target.x;
        const injury = spawnInjury(s, target.floor, target.x, target.name + ' (after a drunken scuffle)');
        injury.personVictim = target.id;
        Object.assign(target, { state: 'injured', injury: injury.id });
      } else {
        s.people.splice(s.people.indexOf(target), 1);
        spawnInjury(s, e ? Math.round(e.pos) : target.floor, e ? doorX(e.idx) + 10 : target.x, target.name + ' (after a drunken scuffle)');
      }
    }
  }

  function updateDrugVisitor(s, p, dt) {
    const inc = s.incidents.find((i) => i.type === 'drugvisitor' && i.person === p.id);
    if (!inc) return;
    inc.overdoseT -= dt;
    inc.shpT += dt;
    if (inc.shpT >= 15 - 1e-7) {
      inc.shpT = Math.max(0, inc.shpT - 15);
      shitHappens(s, 1, p.name + ' needs assistance');
    }
    if (p.state === 'riding' || p.state === 'trapped') return;
    if (inc.overdoseT <= 0 && inc.mode !== 'seeking') {
      inc.mode = 'seeking';
      inc.spotX = clamp(roomDoorX(s) + 8, 12, C.WORLD_W - 12);
      p.state = 'visitorSpot';
      emit(s, 'alarm', p.name + ' is looking for a quiet corner. Call the police before a medical emergency.', { floor: p.floor, x: p.x });
    }
    if (inc.mode === 'seeking') {
      if (!walk(p, inc.spotX, T.walkSpeed * 0.6, dt, s)) return;
      Object.assign(inc, {
        type: 'injury', floor: p.floor, x: p.x, age: 0, severity: 'serious', timer: C.INCIDENTS.injury.deadline,
        progress: 0, stabilized: false, responder: null, crewVictim: null, personVictim: p.id, victim: p.name + ' (overdose)',
      });
      unlockAchievement(s, 'incident:injury');
      p.state = 'injured';
      p.injury = inc.id;
      shitHappens(s, C.INCIDENTS.injury.shp, 'medical emergency');
      emit(s, 'alarm', p.name + ' has overdosed. Send a medic to stabilize them, then call an ambulance.', { floor: p.floor, x: p.x });
      return;
    }
    if (inc.mode === 'sitting') {
      inc.sitT = Math.max(0, inc.sitT - dt);
      if (inc.sitT === 0) {
        inc.mode = 'roaming';
        if (p.floor === p.dest) wanderPerson(s, p);
        else assignRoute(s, p);
      }
      return;
    }
    inc.activityT -= dt;
    if (inc.activityT > 0) return;
    inc.activityT = rint(s, 25, 45);
    if (rnd(s) < 0.5) {
      addIncident(s, 'mess', p.floor, p.x, { kind: 'discarded wrappers and a spilled drink' });
    } else {
      inc.mode = 'sitting';
      inc.sitT = rint(s, 8, 18);
      p.state = 'sitting';
      emit(s, 'info', p.name + ' is sitting quietly and needs assistance.', { floor: p.floor, x: p.x });
    }
  }

  function updatePeople(s, dt) {
    const walkSpeed = T.walkSpeed;
    for (const p of s.people.filter((person) => person.scorecarderCarrier || person.scorecarderShaft)) {
      if (p.scorecarderShaft) {
        p.scorecarderShaft.t = Math.min(4, p.scorecarderShaft.t + dt);
        p.floor = Math.round(porkShaftFloor(p.scorecarderShaft.t));
        if (p.scorecarderShaft.t >= 4) {
          shaftImpactBlood(s, p.x);
          s.people.splice(s.people.indexOf(p), 1);
          recordCasualty(s, p.name, 'special', C.MIN_FLOOR, p.x, 'Service shaft fall', p.id, 'scorecarder');
          addIncident(s, 'corpse', C.MIN_FLOOR, p.x, {
            victim: p.name, crewVictim: null, sceneVictim: true, timer: null,
            shaftDropper: p.scorecarderShaft.dropper,
          });
          s.joyTotal += 50;
          s.stats.joyDay += 50;
          shitHappens(s, C.INCIDENTS.corpse.shp, 'corpse uncollected');
          emit(s, 'alarm', 'Scorecarder landed on B2. +50 joy! Call the coroner!',
            { floor: C.MIN_FLOOR, x: p.x, scorecarderFallLanded: p.id });
        }
      } else {
        const carrier = s.crew.find((c) => c.id === p.scorecarderCarrier);
        if (carrier && carrier.hp > 0 && !carrier.exhausted &&
            !['dead', 'down', 'hospital', 'hidden', 'sleeping'].includes(carrier.state) &&
            carrier.goal?.intent?.type === 'scorecarderShaft' && carrier.goal.intent.id === p.id &&
            !p.escortedBy && !policeHoldingPerson(s, p)) {
          p.floor = carrier.floor;
          p.x = carrier.x;
        } else delete p.scorecarderCarrier;
      }
    }
    dogServiceTrip(s, dt);
    for (const p of s.people.slice()) {
      const kd = C.PERSON_KINDS[p.kind];
      if (!kd || s.people.indexOf(p) === -1) continue;
      if (p.scorecarderCarrier || p.scorecarderShaft) continue;
      if (p.scorecarderPotion && !p.dining) delete p.scorecarderPotion;
      if (p.dining && ['showerQueue', 'showering'].includes(p.dining.phase) && p.state !== 'dining') {
        p.dining.phase = 'shower';
        p.dining.timer = 0;
        delete p.dining.queueOrder;
      }
      if (heldHostage(s, p.id)) continue;
      if (p.blastDead) continue;
      if (p.blastRagT > 0) {
        p.blastRagT = Math.max(0, p.blastRagT - dt);
        if (!p.blastRagT && !kd.animal) delete p.blastRagT;
      }
      if (p.blastKoT > 0) {
        p.blastKoT = Math.max(0, p.blastKoT - dt);
        if (!p.blastKoT) delete p.blastKoT;
        continue;
      }
      if (p.invasionEntry !== undefined &&
          (p.state !== 'walkIn' || p.floor !== 0 || p.abandoned || p.escortedBy)) {
        delete p.invasionEntry;
        delete p.invasionDelay;
      }
      updateSkidmarks(s, p, dt);
      updateBodilyAnimation(p, dt);
      if (p.litterT > 0) {
        p.litterT = Math.max(0, p.litterT - dt);
        if (!p.litterT) delete p.litterT;
      }
      if (p.pervDisgustT > 0) {
        p.pervDisgustT = Math.max(0, p.pervDisgustT - dt);
        if (!p.pervDisgustT) delete p.pervDisgustT;
      }
      if (p.ratScreamT > 0) {
        p.ratScreamT = Math.max(0, p.ratScreamT - dt);
        if (!p.ratScreamT) delete p.ratScreamT;
      }
      if (p.coldT > 0) {
        p.coldT = Math.max(0, p.coldT - dt);
        if (!p.coldT) delete p.coldT;
      }
      if (p.vomitT > 0) {
        p.vomitT = Math.max(0, p.vomitT - dt);
        if (p.vomitT < 1e-7) delete p.vomitT;
      }
      if (p.stains && !p.dining) startNPCWash(s, p);
      if (p.burning || p.terror || p.escortedBy || policeHoldingPerson(s, p) || p.frozenBy || p.state === 'injured' || p.state === 'knockedOut' || p.abandoned) continue;
      if (p.dining?.washing) continue;
      if (!kd.animal && !p.dining && !p.litterT && ['walkIn', 'walkOut'].includes(p.state) &&
          Math.abs(p.x - C.BIN_X) < 55 && rnd(s) < dt / 10) {
        const bin = s.bins.find((b) => b.floor === p.floor);
        if (bin) {
          p.litterT = 0.8;
          if (bin.fill < C.BIN_CAPACITY) bin.fill++;
          else if (!s.incidents.some((inc) => inc.type === 'mess' && inc.kind === 'litter' && inc.floor === p.floor)) {
            addIncident(s, 'mess', p.floor, bin.x, { kind: 'litter' });
          }
        }
      }
      if (p.kind === 'drugvisitor') updateDrugVisitor(s, p, dt);
      else if (kd.animal) animalBusiness(s, p, dt);
      else if (p.kind === 'drunk') drunkTrouble(s, p, dt);
      else if (kd.troubleRate && (p.state === 'waiting' || p.state === 'riding')) bigotTrouble(s, p, dt);
    }
    for (let i = s.people.length - 1; i >= 0; i--) {
      const p = s.people[i];
      if (p.burning) continue;
      if (p.scorecarderCarrier || p.scorecarderShaft) continue;
      if (p.ratFleeT > 0 && (p.terror || p.escortedBy || p.abandoned || p.frozenBy || p.blastDead ||
          p.blastKoT > 0 || p.dining || heldHostage(s, p.id) ||
          !['walkIn', 'waiting', 'walkOut', 'sitting', 'chatting'].includes(p.state))) {
        delete p.ratFleeT;
        delete p.ratFleeX;
      }
      if (heldHostage(s, p.id)) continue;
      if (p.blastDead || p.blastKoT > 0) continue;
      if (p.kind === 'celebrity' && p.carryingBag && !p.escortedBy && !p.frozenBy && !p.terror &&
          s.celebrityBags.length < T.celebrityBagMax &&
          ['walkIn', 'waiting', 'walkOut'].includes(p.state) && p.floor >= 0 &&
          rnd(s) < T.celebrityBagDropRate * dt) {
        p.carryingBag = false;
        s.celebrityBags.push({ id: s.nextId++, floor: p.floor, x: clamp(p.x, 20, C.WORLD_W - 20), age: 0 });
        emit(s, 'info', '👜 ' + p.name + ' dropped a bag. The manager can collect it!', { floor: p.floor, x: p.x });
      }
      if (p.escortedBy || policeHoldingPerson(s, p)) {
        delete p.terror;
        continue;
      }
      maybeDarkPanic(s, p, dt);
      if (updateTerror(s, p, dt)) continue;
      if (p.state === 'injured') continue;
      if (p.state === 'knockedOut') {
        p.knockoutT = Math.max(0, p.knockoutT - dt);
        if (p.knockoutT < 1e-7) {
          clearDanielRevivalAssignments(s, 'person', p.id);
          p.state = p.knockoutState;
          delete p.knockoutT;
          delete p.knockoutState;
          emit(s, 'info', p.knockoutCause === 'darkness' ? p.name + ' recovered after panicking in the dark.' :
            ['furious', 'toiletBrawl'].includes(p.knockoutCause) ? p.name + ' recovered after the scuffle.' :
            p.knockoutCause === 'patrol' ? p.name + ' recovered from the Star Patrol knockout.' :
            p.knockoutCause === 'manager' ? p.name + ' recovered from the manager’s knockout.' :
            p.knockoutCause === 'santa' ? p.name + ' recovered after the encounter with Drunken Santa.' :
            p.knockoutCause === 'slimey' ? p.name + ' recovered after the encounter with Slimey.' :
            p.knockoutCause === 'ghost' ? p.name + ' recovered after fainting from a ghost attack.' :
            p.name + ' recovered after the encounter with Daniel S.');
          delete p.knockoutCause;
        }
        continue;
      }
      if (p.ratFleeT > 0) {
        p.ratFleeT = Math.max(0, p.ratFleeT - dt);
        if (walk(p, p.ratFleeX, walkSpeed * 2, dt, s) || !p.ratFleeT) {
          delete p.ratFleeT;
          delete p.ratFleeX;
        }
        continue;
      }
      if (!['riding', 'trapped', 'stairs'].includes(p.state) &&
          s.incidents.some((inc) => inc.type === 'fire' && inc.floor === p.floor && Math.abs(p.x - inc.x) <= fireRadius(inc))) {
        walk(p, p.x, walkSpeed, dt, s);
        continue;
      }
      if (s.invasion?.aliens.some((a) => a.pervConversation?.person === p.id &&
          a.state === 'active' && !a.heldBy && !a.lift && a.hostage?.phase === 'travel' &&
          pervConversationEligible(s, a, p))) continue;
      if (p.state === 'waiting' && powerOut(s) && !C.PERSON_KINDS[p.kind]?.animal && p.floor !== 0) {
        p.dest = 0;
        p.elev = null;
        p.dining = null;
        p.blackoutEvac = true;
        p.state = 'stairs';
        p.stairsT = 0;
        p.stairsDir = -1;
      } else if (p.state === 'waiting' && powerOut(s) && !C.PERSON_KINDS[p.kind]?.animal) {
        p.dest = 0;
        p.elev = null;
        p.dining = null;
        p.blackoutEvac = true;
        p.state = 'walkOut';
      }
      if (p.staffId && p.blackoutEvac) {
        p.staffActivity = 'leaving';
        p.staffTargetX = 10;
      }
      if (p.state === 'stairs') {
        if (walk(p, STAIRS_CX, walkSpeed, dt, s)) {
          p.stairsT += dt;
          if (p.stairsT >= T.stairsSecondsPerFloor) {
            p.stairsT = 0;
            p.floor += p.stairsDir;
            if (p.floor === p.dest) {
              p.state = 'walkOut';
              delete p.blackoutEvac;
            }
            else p.stairsDir = Math.sign(p.dest - p.floor);
          }
        }
        continue;
      }
      if (updateDining(s, p, dt)) continue;
      if (updateStaffActivity(s, p, dt)) continue;
      if (p.serviceRide && p.state === 'serviceWalk') {
        if (walk(p, p.tx, T.walkSpeed, dt, s)) {
          p.state = 'serviceWait';
          addStop(elevById(s, p.elev), p.floor);
        }
        continue;
      }
      if (p.serviceRide && p.state === 'serviceWait') {
        const e = elevById(s, p.elev);
        if (!e || !usable(e) || e.manualStop) {
          p.serviceRide = false;
          p.elev = null;
          p.leg = null;
          p.state = 'waiting';
          p.replan = 0;
        }
        continue;
      }
      if (p.state === 'fleeLobby') {
        if (p.floor > 0) {
          if (walk(p, STAIRS_CX, walkSpeed * 2, dt, s)) {
            p.fleeStairs = (p.fleeStairs || 0) + dt * 2;
            if (p.fleeStairs >= T.stairsSecondsPerFloor) {
              p.fleeStairs = 0;
              p.floor--;
            }
          }
        } else if (walk(p, 10, walkSpeed * 2, dt, s)) s.people.splice(i, 1);
        continue;
      }
      if (p.frozenBy) {
        if (!s.incidents.some((inc) => inc.id === p.frozenBy && inc.type === 'ghost')) {
          p.frozenBy = null;
          p.freezeT = 0;
        } else {
          p.freezeT = (p.freezeT || 0) + dt;
          if (p.freezeT >= 10 - 1e-7) {
            p.freezeT = Math.max(0, p.freezeT - 10);
            shitHappens(s, 2, p.name + ' is frozen with fright');
          }
          continue;
        }
      }
      if (p.scared > 0) p.scared -= dt;
      if (C.PERSON_KINDS[p.kind]?.animal && updateAnimalAction(s, p, dt)) continue;
      if (p.state === 'walkToSeat' || p.state === 'chatting') {
        if (!loungeSafe(s, p.floor) || p.socialRemaining <= 0) {
          p.state = 'walkOut';
          p.tx = roomDoorX(s);
          p.seat = null;
          p.socialRemaining = 0;
        } else if (p.state === 'walkToSeat') {
          if (walk(p, p.seat.x, walkSpeed, dt, s)) p.state = 'chatting';
        } else {
          p.socialRemaining = Math.max(0, p.socialRemaining - dt);
          if (hasChatPartner(s, p)) p.mood = Math.min(100, p.mood + dt);
          if (p.socialRemaining <= 0) {
            p.state = 'walkOut';
            p.tx = roomDoorX(s);
            p.seat = null;
          }
        }
        continue;
      }
      if (p.state === 'walkIn') {
        if (p.invasionEntry !== undefined) {
          if (p.invasionDelay > 0) {
            p.invasionDelay = Math.max(0, p.invasionDelay - dt);
          } else if (walk(p, p.invasionEntry, walkSpeed, dt, s)) {
            delete p.invasionEntry;
            delete p.invasionDelay;
          }
          continue;
        }
        if (walk(p, p.tx, walkSpeed, dt, s)) {
          p.state = 'waiting';
          const e = p.elev ? elevById(s, p.elev) : null;
          if (e) addStop(e, p.floor);
        }
        continue;
      }
      if (p.state === 'waiting') {
        p.waited += dt;
        const e = p.elev ? elevById(s, p.elev) : null;
        const stranded = !e;
        let rate = 100 / T.patienceSeconds;
        if (stranded) rate *= 2;
        if (C.PERSON_KINDS[p.kind] && C.PERSON_KINDS[p.kind].patienceMult) rate *= C.PERSON_KINDS[p.kind].patienceMult;
        if (p.scared > 0) rate *= 1.5;
        p.patience -= rate * dt;
        if (p.waited > 15) p.mood = Math.max(0, p.mood - 1.2 * dt);
        p.replan -= dt;
        if (p.replan <= 0) {
          p.replan = 1;
          const full = e && e.riders.length >= capacity(e);
          if (!e || !usable(e) || (full && Math.abs(e.pos - p.floor) < 0.5)) assignRoute(s, p);
          else if (!full) addStop(e, p.floor);
        }
        if (p.patience <= 0 && C.PERSON_KINDS[p.kind] && C.PERSON_KINDS[p.kind].animal) {
          // a bored animal just wanders off
          s.people.splice(i, 1);
          continue;
        }
        if (p.patience <= 0 && (p.kind === 'drunk' || p.kind === 'drugvisitor')) p.patience = 60;
        if (p.patience <= 0) {
          const fine = passengerFine(s, 1000);
          const joy = Math.min(1000, Math.max(0, s.joyTotal));
          s.money -= fine;
          s.joyTotal -= joy;
          s.stats.joyDay = Math.max(0, s.stats.joyDay - joy);
          p.patience = 100;
          p.waited = 0;
          p.replan = 0;
          p.mood = 0;
          if (e) p.avoidedElev = e.id;
          assignRoute(s, p);
          emit(s, 'alarm', p.name + ' waited too long and is looking for another elevator. -$' + fine + ', -' + joy + ' joy.',
            { floor: p.floor, x: p.x, tenantRevolt: p.id });
          p.disappointments = (p.disappointments || 0) + 1;
          makeFurious(s, p);
        }
        continue;
      }
      if (p.state === 'walkOut') {
        if (p.floor !== p.dest) {
          // transfer: plan the next leg right away
          p.state = 'walkIn';
          p.patience = Math.min(100, p.patience + 30);
          assignRoute(s, p);
          continue;
        }
        if (p.staffId && !p.dining) p.tx = p.blackoutEvac ? 10 : p.staffTargetX;
        if (p.dining) p.tx = p.dining.phase === 'canteen' ? C.CANTEEN.x :
            p.dining.phase === 'shower' ? C.SHOWER.x - 12 :
            p.dining.phase === 'toilet' ? toiletQueueX(s, p.dest, toiletQueue(s, p.dest).length) :
            p.dining.phase === 'leaving' ? 10 : p.tx;
        if (walk(p, p.tx, walkSpeed, dt, s)) {
          if (p.dining) {
            diningArrival(s, p);
            continue;
          }
          if (p.staffId) {
            if (p.blackoutEvac) p.staffActivity = 'leaving';
            if (staffArrival(s, p)) continue;
          }
          if (p.kind === 'drunk' || p.kind === 'drugvisitor') {
            wanderPerson(s, p);
          } else {
            if (!p.chatted && !C.PERSON_KINDS[p.kind].animal && loungeSafe(s, p.floor)) {
              p.chatted = true;
              const seat = freeLoungeSeat(s, p.floor);
              if (seat && rnd(s) < 0.35) {
                p.seat = seat;
                p.socialRemaining = rint(s, 8, 16);
                p.state = 'walkToSeat';
                continue;
              }
            }
            deliver(s, p);
            s.people.splice(i, 1);
          }
        }
      }
      // riding / trapped: positions follow the cab
    }
  }

  function floorLabel(f) {
    return f < 0 ? 'B' + -f : f === 0 ? 'L' : String(f);
  }

  function loungeSafe(s, floor) {
    return !powerOut(s) && !s.incidents.some((inc) => inc.floor === floor &&
      ['fire', 'overheat', 'ghost', 'shadow', 'possessed', 'intruder', 'robber', 'drunk', 'drugvisitor', 'furious', 'bum', 'disruptor', 'corpse', 'mess', 'injury'].includes(inc.type));
  }

  function freeLoungeSeat(s, floor) {
    const lounge = C.LOUNGES.find((spot) => spot.floor === floor);
    if (!lounge) return null;
    const x = lounge.seats.find((seatX) => !seatOccupied(s, { floor, x: seatX }));
    return x === undefined ? null : { floor, x };
  }

  function seatOccupied(s, seat, except) {
    return s.people.concat(s.crew).some((person) => {
      if (person === except) return false;
      const reserved = person.seat || (person.goal && person.goal.intent && ['sit', 'social'].includes(person.goal.intent.type) && person.goal.intent.seat);
      return reserved && reserved.floor === seat.floor && reserved.x === seat.x;
    });
  }

  function sitCrew(s, crewId) {
    const c = s.crew.find((person) => person.id === crewId);
    if (!c || c.hp <= 0 || c.exhausted || ['dead', 'down', 'hidden', 'hospital', 'sleeping'].includes(c.state)) {
      return { ok: false, msg: 'Select an available crew member to sit down.' };
    }
    if (c.state === 'seated') {
      commandCrew(s, c.id, c.floor, c.x);
      return { ok: true, msg: c.name + ' stood up and is ready for new orders.' };
    }
    const chairs = C.REST_CHAIRS.filter((seat) => loungeSafe(s, seat.floor) && !seatOccupied(s, seat, c));
    chairs.sort((a, b) => Math.abs(c.floor - a.floor) * C.FLOOR_H + Math.abs(c.x - a.x) -
      Math.abs(c.floor - b.floor) * C.FLOOR_H - Math.abs(c.x - b.x));
    if (!chairs.length) return { ok: false, msg: 'No safe recovery chair is free right now.' };
    releaseCrewService(s, c, c.task);
    commandCrew(s, c.id, chairs[0].floor, chairs[0].x, { type: 'sit', seat: chairs[0] });
    return { ok: true, msg: c.name + ' is heading to a recovery chair.' };
  }

  function hasChatPartner(s, person) {
    return s.people.concat(s.crew).some((other) => other !== person && other.state === 'chatting' &&
      other.floor === person.floor && Math.abs(other.x - person.x) <= 30);
  }

  function spawnLovers(s, relief = false) {
    if (s.over || s.won || s.dayEnded || s.lovers || (!relief && s.loversDay === s.day) || s.people.length > 138) return null;
    const pair = [
      spawnPerson(s, 0, 2, 'regular'),
      spawnPerson(s, 0, 2, 'regular'),
    ];
    pair.forEach((p, i) => Object.assign(p, {
      name: i ? 'Ms. Valentine' : 'Mr. Valentine', gender: i ? 'f' : 'm',
      state: 'loverWalk', x: 20 + i * 7, elev: null, leg: null, chatted: true,
    }));
    s.lovers = { ids: pair.map((p) => p.id), phase: 'seeking', lift: null, destination: null, age: 0 };
    if (relief) s.lovers.relief = true;
    else s.loversDay = s.day;
    unlockAchievement(s, 'event:lovers');
    s.idleT = 0;
    chargeSuper(s, 10);
    emit(s, 'info', relief ? '💞 Despite the chaos, an adult couple entered the lobby, looking for an empty elevator.' :
      'An adult couple entered the lobby, looking for an empty elevator.', { floor: 0, x: 24 });
    return s.lovers;
  }

  function releaseLovers(s) {
    const date = s.lovers;
    if (!date) return;
    const e = elevById(s, date.lift);
    if (e) e.dateT = 0;
    for (const id of date.ids) {
      const p = s.people.find((person) => person.id === id);
      if (!p || p.frozenBy || p.abandoned || !['loverWalk', 'loverWait', 'riding'].includes(p.state)) continue;
      if (p.state === 'riding' && e) {
        p.leg = p.dest;
        addStop(e, p.leg);
      } else {
        p.state = 'walkIn';
        assignRoute(s, p);
      }
    }
    s.lovers = null;
  }

  function updateLovers(s, dt) {
    const date = s.lovers;
    if (!date) return;
    const pair = date.ids.map((id) => s.people.find((p) => p.id === id));
    const e = elevById(s, date.lift);
    if (pair.some((p) => !p || p.frozenBy || p.abandoned ||
        !['loverWalk', 'loverWait', 'riding'].includes(p.state)) ||
        (date.phase !== 'seeking' && (!e || e.broken || e.falling || e.possessed || e.oos ||
          e.riders.length !== 2 || !date.ids.every((id) => e.riders.includes(id))))) {
      emit(s, 'info', 'The couple postponed their elevator date. Safety first.');
      releaseLovers(s);
      return;
    }
    if (date.phase !== 'seeking') return;
    date.age += dt;
    if (date.age >= T.loversWaitSeconds) {
      emit(s, 'info', 'The couple could not find a private elevator and continued their visit.');
      releaseLovers(s);
      return;
    }
    if (fireActive(s) || powerOut(s)) return;
    const available = (cab) => cab && !cab.service && usable(cab) && !cab.manualStop && !cab.riders.length &&
      serves(cab, 0) && cab.floors.some((f) => f >= 2);
    const cab = available(e) ? e : s.elevators.filter(available).sort((a, b) => Math.abs(a.pos) - Math.abs(b.pos))[0];
    date.lift = cab ? cab.id : null;
    if (!cab) return;
    addStop(cab, 0);
    pair.forEach((p, i) => {
      p.elev = cab.id;
      p.state = walk(p, doorX(cab.idx) + (i ? 3 : -3), T.walkSpeed, dt, s) ? 'loverWait' : 'loverWalk';
    });
  }

  // ---------- elevators ----------
  function engineMultiplier(s) {
    return s.engineOverrideActive ? 1.15 : 1;
  }

  function engineFaults(s) {
    return s.elevators.filter((e) => e.broken || s.incidents.some((inc) => inc.type === 'trapped' && inc.elev === e.id));
  }

  function enginePanelReach(s, c) {
    return !!(c && c.role === 'technician' && c.hp > 0 && !c.exhausted && ['idle', 'walk'].includes(c.state) &&
      c.floor === C.ENGINE_PANEL.floor && Math.abs(c.x - C.ENGINE_PANEL.x) <= 16 &&
      s.upgrades.engineRoom && !s.over && !s.won && !s.dayEnded);
  }

  function temperaturePanelReach(s, c) {
    return !!(c && c.role === 'technician' && c.hp > 0 && !c.exhausted && ['idle', 'walk'].includes(c.state) &&
      c.floor === C.TEMPERATURE_PANEL.floor && Math.abs(c.x - C.TEMPERATURE_PANEL.x) <= 16 &&
      (s.upgrades.cabinHeaters || s.upgrades.cabinCooling) && !s.over && !s.won && !s.dayEnded);
  }

  function setTemperatureBoost(s, crewId, elevatorId, mode) {
    const c = s.crew.find((person) => person.id === crewId);
    if (!temperaturePanelReach(s, c)) return { ok: false, msg: 'An available technician must be at the B1 temperature panel.' };
    if (!['heat', 'cool'].includes(mode)) return { ok: false, msg: 'Choose heating or cooling.' };
    const upgrade = mode === 'heat' ? 'cabinHeaters' : 'cabinCooling';
    if (!s.upgrades[upgrade]) return { ok: false, msg: 'Purchase the matching cabin temperature system first.' };
    const e = elevById(s, elevatorId);
    if (!e) return { ok: false, msg: 'Choose a valid elevator.' };
    if (e.possessed) return { ok: false, msg: 'Clear the haunting before controlling this cabin.' };
    e.temperatureBoost = { mode, remaining: s.upgrades[upgrade + '2'] ? 30 : 15 };
    return { ok: true, msg: 'Cabin temperature boost started.' };
  }

  function setEmergencyResponse(s, enabled) {
    if (!s.upgrades.emergencyResponse) return { ok: false, msg: 'Buy Emergency Response first.' };
    s.emergencyResponseOn = !!enabled;
    return { ok: true, msg: enabled ? 'Emergency Response enabled.' : 'Emergency Response disabled.' };
  }

  // Auto-dispatches idle medics to serious injuries (one after another) and books the rescue team for trapped passengers.
  function updateEmergencyResponse(s, dt) {
    if (!s.upgrades.emergencyResponse || s.emergencyResponseOn === false || s.over || s.won || s.dayEnded) return;
    s.emergencyT = (s.emergencyT || 0) + dt;
    if (s.emergencyT < 1) return;
    s.emergencyT = 0;
    const open = (inc) => inc.responder === null && !inc.hidden;
    for (let guard = 0; guard < 6 && s.incidents.some((inc) => inc.type === 'trapped' && open(inc)); guard++) {
      const call = callService(s, 'rescue');
      if (!call.ok) break;
    }
    const idle = (c) => c.state === 'idle' && !c.goal && !c.task && !c.follow && !c.exhausted && c.hp > 0;
    const busyWith = (inc) => s.crew.some((c) => c.goal?.intent?.id === inc.id || c.follow === inc.id || c.task === inc.id);
    const injuries = s.incidents.filter((inc) => inc.type === 'injury' && injurySeverity(inc) === 'serious' &&
      !inc.stabilized && open(inc) && !busyWith(inc));
    for (const inc of injuries) {
      if (!s.crew.some((c) => c.role === 'medic' && idle(c))) break;
      if (Number.isInteger(inc.crewVictim)) {
        dispatchCrewAid(s, inc.crewVictim);
        continue;
      }
      const choices = incidentAssignments(s, inc.id).filter((action) => {
        const c = s.crew.find((worker) => worker.id === action.crewId);
        return c && c.role === 'medic' && idle(c);
      });
      if (choices.length) dispatchIncident(s, inc.id, choices[0].crewId);
    }
  }

  function setEngineOverride(s, crewId, enabled) {
    const c = s.crew.find((person) => person.id === crewId);
    if (!enginePanelReach(s, c)) return { ok: false, msg: 'An available technician must be at the unlocked engine panel.' };
    if (!s.upgrades.engineOverride1) return { ok: false, msg: 'Buy Engine Override Tier 1 first.' };
    if (typeof enabled !== 'boolean') return { ok: false, msg: 'Choose whether to enable or disable the engine override.' };
    s.engineOverrideActive = enabled;
    return { ok: true, msg: enabled ? 'Engine override enabled: +15% speed and normal wear.' : 'Engine override disabled.' };
  }

  function wearMult(s, e) {
    return model(e).wear * (s.upgrades.lube ? 0.7 : 1) * (1 - 0.1 * (e.reinforcement || 0)) * engineMultiplier(s);
  }

  function onFloorPassed(s, e, f) {
    e.odometer++;
    const low = 1 - f / (C.FLOORS - 1);
    const over = overload(e);
    const w = wearMult(s, e) * (1 + 0.5 * low) * (e.possessed ? 3 : 1) * (1 + 0.6 * over);
    e.parts.motor -= 0.05 * w * (1 - 0.12 * e.tuning.motor) * (0.5 + rnd(s));
    e.parts.cable -= 0.04 * w * (1 - 0.12 * e.tuning.cable) * (0.5 + rnd(s));
    e.parts.brakes -= 0.015 * w * (1 - 0.12 * e.tuning.brakes) * (0.5 + rnd(s));
    C.PARTS.forEach((p) => (e.parts[p] = Math.max(0, e.parts[p])));
    if (e.parts.cable <= 0 && !e.abilities.includes('unbreacable')) {
      startFall(s, e);
      return true;
    }
    if (over > 0) {
      const weakest = minPart(e);
      if (!e.abilities.includes('unbreacable') && weakest < T.overloadFallBelow && rnd(s) < T.overloadFallChance * over * (1 - weakest / T.overloadFallBelow + 0.2)) {
        emit(s, 'alarm', '⚖️💥 Overloaded elevator ' + e.id + ' with worn parts gives way!');
        startFall(s, e);
        return true;
      }
      if (!e.abilities.includes('unjammable') && rnd(s) < T.overloadStuckChance * over) {
        emit(s, 'alarm', '⚖️ Overloaded elevator ' + e.id + ' got STUCK between floors!');
        breakdown(s, e, f - e.dir * 0.4);
        return true;
      }
    }
    const worn = 1 - minPart(e) / 100;
    let p = T.baseBreakChance * risk(s) * haunt(s, f) * model(e).breaks * (1 + 4 * worn * worn);
    if (e.service) p *= 0.5;
    if (!e.possessed && !e.abilities.includes('unjammable') && rnd(s) < p) {
      breakdown(s, e, f - e.dir * 0.4);
      return true;
    }
    return false;
  }

  function breakdown(s, e, pos) {
    e.broken = true;
    e.pos = clamp(pos, C.MIN_FLOOR, C.FLOORS - 1);
    e.phase = 'idle';
    e.doorT = 0;
    const part = pick(s, C.PARTS);
    e.parts[part] = Math.max(1, e.parts[part] - rint(s, 8, 18));
    const floor = Math.round(e.pos);
    e.riders.forEach((id) => {
      const rider = getAgent(s, id);
      if (rider) {
        rider.floor = floor;
        rider.x = doorX(e.idx);
      }
    });
    const people = e.riders.filter((id) => s.people.some((p) => p.id === id && !p.escortedBy));
    people.forEach((id) => {
      const p = getAgent(s, id);
      p.state = 'trapped';
    });
    const type = e.riders.length ? 'trapped' : 'malfunction';
    addIncident(s, type, floor, doorX(e.idx), { elev: e.id, part });
    emit(s, 'sfx', null, { sfx: 'break' });
  }

  function startFall(s, e) {
    if (e.falling || e.abilities.includes('unbreacable')) return;
    e.falling = true;
    e.fallV = 0;
    e.phase = 'idle';
    emit(s, 'sfx', null, { sfx: 'fall' });
    emit(s, 'gore', null, { floor: Math.round(e.pos), x: doorX(e.idx), size: 3, words: ['AAAAAA!', 'NOOOO!'] });
    emit(s, 'alarm', 'CABLE SNAPPED! Elevator ' + e.id + ' is falling!!!', { elevatorFall: e.id });
  }

  function releaseCabinExposure(s, p) {
    const exposure = p.cabinExposure;
    if (!exposure) return;
    delete p.cabinExposure;
    if (exposure.roaches) {
      visitorAccident(s, p, 'vomit', 'roach infestation');
      p.coldT = 30;
      emit(s, 'alarm', p.name + ' feels sick after leaving the roach-infested elevator.', { floor: p.floor, x: p.x });
    }
    if (exposure.cold) p.coldT = 30;
    if (exposure.injury) {
      const inc = addIncident(s, 'injury', p.floor, p.x, {
        severity: exposure.injury, personVictim: p.id, victim: p.name,
      });
      p.state = 'injured';
      p.injury = inc.id;
      emit(s, 'alarm', p.name + ' needs medical attention after leaving the elevator.');
    }
  }

  function cabinProtects(e, p) {
    return (p.kind === 'claustro' && e.abilities.includes('claustro')) ||
      (p.name === 'Grandpa Edek' && e.abilities.includes('grandpa'));
  }

  function updateCabin(s, e, dt) {
    if (dt > 0 && s.incidents.some((inc) => inc.type === 'roaches' && inc.elev === e.id)) {
      for (const p of s.people.filter((person) => e.riders.includes(person.id) && !C.PERSON_KINDS[person.kind].animal)) {
        p.cabinExposure = p.cabinExposure || { cold: false, fainted: false, injury: null };
        if (p.cabinExposure.roaches) continue;
        p.cabinExposure.roaches = true;
        p.vomitT = T.vomitAnimationSeconds;
        p.mood = Math.max(0, p.mood - 20);
        if (rnd(s) < 0.15) {
          p.cabinExposure.fainted = true;
          if (!p.cabinExposure.injury) p.cabinExposure.injury = 'medium';
        }
        emit(s, 'alarm', p.name + ': ' + pick(s, ['Yuck!', 'What are these bugs?', 'Bleeee!']), { floor: Math.round(e.pos), x: doorX(e.idx) });
      }
    }
    const fans = s.upgrades.roofFans3 ? 45 : s.upgrades.roofFans2 ? 35 : s.upgrades.roofFans1 ? 25 : 0;
    const open = e.phase === 'open' || (e.oos && !e.riders.length && !e.broken);
    const consumption = e.broken ? 4 : powerOut(s) ? 1 : 0.045;
    const airRate = open ? 1 : 0.02 + e.tuning.oxygen * 0.025 - e.riders.length * consumption;
    e.oxygen = clamp(e.oxygen + (airRate + (e.abilities.includes('oxygen') ? 0.15 : 0)) * dt, fans, 100);
    const coldImmune = e.abilities.includes('cold');
    const wasFreezing = !coldImmune && e.temperature <= 0;
    const fire = s.incidents.some((inc) => inc.type === 'fire' && inc.floor === Math.round(e.pos));
    if (fire && !e.abilities.includes('fire')) e.temperature = Math.min(150, e.temperature + 1.2 * dt);
    else if (e.temperature > 30) {
      if (e.abilities.includes('temperature') || (e.oos && !e.riders.length)) e.temperature = Math.max(21, e.temperature - 2 * dt);
    } else {
      const target = (e.broken || powerOut(s)) && e.riders.length && !e.abilities.includes('temperature') ? 13 : 21;
      const rate = e.abilities.includes('temperature') ? 1 : target === 13 ? 0.2 : 0.1;
      e.temperature += clamp(target - e.temperature, -rate * dt, rate * dt);
    }
    if (e.temperatureBoost) {
      const active = Math.min(dt, e.temperatureBoost.remaining);
      if (!e.possessed) {
        if (e.temperatureBoost.mode === 'heat' && e.temperature < 30) e.temperature = Math.min(30, e.temperature + active);
        if (e.temperatureBoost.mode === 'cool' && e.temperature > 13) e.temperature = Math.max(13, e.temperature - active);
      }
      e.temperatureBoost.remaining = Math.max(0, e.temperatureBoost.remaining - dt);
      if (e.temperatureBoost.remaining < 1e-8) e.temperatureBoost = null;
    }
    if (e.possessed) e.temperature = 6;
    if (coldImmune) e.temperature = Math.max(1, e.temperature);
    if (e.abilities.includes('clean')) e.dirt = Math.max(0, e.dirt - 0.04 * dt);
    if (e.abilities.includes('repair') && !e.broken && !e.falling) {
      e.parts[e.repairPart] = Math.min(durabilityCap(s), e.parts[e.repairPart] + 0.025 * dt);
    }
    const freezing = wasFreezing || e.temperature <= 0;
    const unsafe = e.oxygen <= 0 || freezing;
    if (!unsafe) {
      e.cabinHazardT = 0;
      return;
    }
    for (const id of e.riders) {
      const p = s.people.find((person) => person.id === id);
      if (!p || p.escortedBy || p.lift?.phase === 'riding' || C.PERSON_KINDS[p.kind]?.animal || cabinProtects(e, p)) continue;
      if (e.oxygen <= 0) p.mood = Math.max(0, p.mood - dt);
      if (e.oxygen <= 0 && (p.kind === 'claustro' || p.name === 'Grandpa Edek')) {
        p.cabinExposure = p.cabinExposure || { cold: false, fainted: false, injury: null };
        if (!p.cabinExposure.airChecked) {
          p.cabinExposure.airChecked = true;
          if (rnd(s) < 0.25) p.cabinExposure.fainted = true;
        }
      }
      if (freezing) {
        p.cabinExposure = p.cabinExposure || { cold: false, fainted: false, injury: null };
        if (!p.cabinExposure.cold && !p.cabinExposure.injury && rnd(s) < 0.2) {
          p.cabinExposure.injury = pick(s, ['light', 'medium', 'serious']);
        }
        p.cabinExposure.cold = true;
      }
      if (e.oxygen <= 0 && e.broken && p.name === 'Grandpa Edek') {
        p.cabinExposure = p.cabinExposure || { cold: false, fainted: false, injury: null };
        if (!p.cabinExposure.injury) p.cabinExposure.injury = pick(s, ['light', 'medium', 'serious']);
      }
    }
    e.cabinHazardT += dt;
    while (e.cabinHazardT >= 10) {
      e.cabinHazardT -= 10;
      for (const id of e.riders) {
        const p = s.people.find((person) => person.id === id);
        if (!p || p.escortedBy || p.lift?.phase === 'riding' || C.PERSON_KINDS[p.kind]?.animal || cabinProtects(e, p)) continue;
        if (e.oxygen <= 0 && (p.kind === 'claustro' || p.name === 'Grandpa Edek') && rnd(s) < 0.25) {
          p.cabinExposure = p.cabinExposure || { cold: false, fainted: false, injury: null };
          p.cabinExposure.fainted = true;
        }
      }
    }
  }

  function alightAndBoard(s, e, f) {
    if (s.fireLockdown) return false;
    const emergencyExit = e.manualStop && Math.abs(e.pos - f) < 1e-6 && serves(e, f);
    const date = s.lovers;
    if (date && date.lift === e.id && date.phase !== 'seeking') {
      if (date.phase === 'riding' && f === date.destination) {
        unlockAchievement(s, 'event:date');
        date.phase = 'celebrating';
        e.dateT = T.loversJamSeconds;
        e.phase = 'idle';
        e.doorT = 0;
        C.PARTS.forEach((part) => { e.parts[part] = Math.max(0, e.parts[part] - 10); });
        s.idleT = 0;
        chargeSuper(s, 10);
        emit(s, 'good', 'Love in elevator ' + e.id + '! A private date: +600 joy over 12 seconds, -10% durability.',
          { floor: f, x: doorX(e.idx) });
        loveRelief(s, date.relief ? T.loveReliefBase * 2 : T.loveReliefBase);
      }
      return false;
    }
    let moved = false;
    let waitingToAlight = false;
    let exitBusy = s.people.some((p) => p.lastElev === e.id && p.floor === f &&
      ['walkOut', 'walkIn'].includes(p.state) && !p.frozenBy && !p.abandoned && !p.escortedBy &&
      !p.terror && !p.blastDead && !(p.blastKoT > 0) && !heldHostage(s, p.id) && Math.abs(p.tx - p.x) > 1 &&
      Math.abs(p.x - doorX(e.idx)) < 12);
    for (let i = e.riders.length - 1; i >= 0; i--) {
      const a = getAgent(s, e.riders[i]);
      if (!a) {
        e.riders.splice(i, 1);
        continue;
      }
      if (isResponder(a)) {
        if (a.liftTarget === f) {
          e.riders.splice(i, 1);
          Object.assign(a, { floor: f, x: doorX(e.idx), state: 'idle', liftId: null, liftTarget: null });
          const prisoner = responderPrisoner(s, a);
          if (prisoner) {
            e.riders = e.riders.filter((id) => id !== prisoner.id);
            syncPoliceEscort(s, a);
          }
          moved = true;
        }
      } else if (a.escortedBy) {
        continue;
      } else if (a.actor && a.lift?.phase === 'riding') {
        if (a.lift.leg === f || emergencyExit && (s.invasion?.aliens || []).includes(a)) {
          e.riders.splice(i, 1);
          a.floor = f;
          // squad members step out spread over several tiles
          a.x = doorX(e.idx) + (a.rank ? (s.invasion.patrol.members.indexOf(a) - 1) * 12 : 0);
          delete a.lift;
          if (emergencyExit && !a.rank) a.liftCool = 15;
          moved = true;
        }
      } else if (a.lift?.phase === 'riding') {
        if (a.lift.leg === f || emergencyExit) {
          e.riders.splice(i, 1);
          a.floor = f;
          a.x = doorX(e.idx);
          delete a.lift;
          a.mode = 'roaming';
          a.target = null;
          a.harassT = 0;
          if (emergencyExit) a.liftCooldown = 20;
          moved = true;
        }
      } else if (a.role) {
        if (a.liftTarget === f) {
          e.riders.splice(i, 1);
          e.lovePairs = e.lovePairs.filter((pair) => !pair.includes(a.id));
          a.floor = f;
          a.x = doorX(e.idx);
          a.state = 'walk';
          a.liftTarget = null;
          a.liftId = null;
          a.wx = a.goal ? a.goal.x : a.x;
          if (a.goal && a.goal.floor !== f) routeCrew(s, a);
          moved = true;
        }
      } else if (a.leg === f || emergencyExit && s.people.includes(a)) {
        if (exitBusy) {
          waitingToAlight = true;
          continue;
        }
        e.riders.splice(i, 1);
        a.floor = f;
        a.x = doorX(e.idx);
        a.state = 'walkOut';
        a.tx = f === 0 ? (rnd(s) < 0.5 ? 6 : C.WORLD_W - 6) : roomDoorX(s);
        if (emergencyExit && a.leg !== f) {
          if (!e.service) a.avoidedElev = e.id;
          if (a.serviceRide) a.serviceRide = false;
        }
        releaseCabinExposure(s, a);
        exitBusy = true;
        moved = true;
      }
    }
    // Keep the doors open while the previous passenger clears the doorway.
    moved = moved || waitingToAlight;
    if (e.manualStop) return moved;
    if (e.oos || e.possessed) return moved;
    const cap = capacity(e);
    const emergency = emergencyPriority(s, e);
    const priorityManager = !emergency && e.managerOverride && s.crew.find((c) => c.id === e.managerOverride.manager);
    const boardingCrew = priorityManager ? [priorityManager, ...s.crew.filter((c) => c !== priorityManager)] : s.crew;
    for (const c of boardingCrew) {
      if (e.riders.length >= cap) break;
      if (emergency) continue;
      if (e.managerOverride && (e.managerOverride.stage !== 'pickup' || c.id !== e.managerOverride.manager)) continue;
      if (!fireActive(s) && c.state === 'waitLift' && c.liftFloor === f && c.liftId === e.id) {
        if ((f === 0 || f === 1) && c.liftTarget === C.FLOORS - 1 && c.goal && c.goal.floor === C.FLOORS - 1) {
          for (const id of e.riders) {
            const other = getAgent(s, id);
            if (other && other.role && other.liftFloor === f && other.liftTarget === c.liftTarget &&
                other.goal && other.goal.floor === C.FLOORS - 1 &&
                ['f', 'm'].includes(c.gender) && ['f', 'm'].includes(other.gender) && c.gender !== other.gender) {
              e.lovePairs.push([other.id, c.id]);
            }
          }
        }
        c.state = 'riding';
        e.riders.push(c.id);
        if (e.managerOverride && c.id === e.managerOverride.manager) {
          if (c.role === 'manager' && s.upgrades.managerOverride2) e.managerOverride.stage = 'ride';
          else delete e.managerOverride;
        }
        if (c.liftTarget !== null) addStop(e, c.liftTarget);
        moved = true;
        if (s.upgrades.scales && e.riders.length === cap) emit(s, 'sfx', null, { sfx: 'overload' });
      }
    }
    if (e.managerOverride && !emergency) return moved;
    const boardingResponders = emergency ? [emergency.responder] : s.responders;
    for (const r of boardingResponders) {
      if (r.state !== 'waitLift' || r.floor !== f || r.liftId !== e.id || fireActive(s)) continue;
      const prisoner = responderPrisoner(s, r);
      if (e.riders.length + (prisoner ? 2 : 1) > cap) continue;
      r.state = 'riding';
      e.riders.push(r.id);
      if (prisoner) {
        e.riders.push(prisoner.id);
        syncPoliceEscort(s, r);
      }
      addStop(e, r.liftTarget);
      moved = true;
    }
    if (emergency) return moved;
    if (!e.service) {
      if (date && date.phase === 'seeking' && date.lift === e.id && f === 0 && !e.riders.length &&
          !fireActive(s) && !e.manualStop && date.ids.every((id) => {
            const p = getAgent(s, id);
            return p && p.state === 'loverWait' && p.floor === 0 && Math.abs(p.x - doorX(e.idx)) <= 6;
          })) {
        date.destination = pick(s, e.floors.filter((floor) => floor >= 2));
        date.phase = 'riding';
        date.ids.forEach((id) => {
          const p = getAgent(s, id);
          Object.assign(p, { state: 'riding', dest: date.destination, leg: date.destination, lastModel: e.model, lastElev: e.id });
          e.riders.push(id);
        });
        addStop(e, date.destination);
        return true;
      }
      if (!e.service && date && date.phase === 'seeking' && date.lift === e.id && f === 0) return moved;
      for (const a of invasionActors(s)) {
        if (e.riders.length >= cap) break;
        if (a.lift?.phase !== 'waiting' || a.lift.id !== e.id || a.floor !== f || fireActive(s) || !usable(e) || e.manualStop) continue;
        const team = patrolTeam(s, a);
        if (team.length > 1) {
          // a patrol team boards together: everyone at the door and room for all of them
          const squad = team.filter((m) => m.lift?.phase !== 'riding');
          if (!squad.every((m) => m.lift?.phase === 'waiting' && m.lift.id === e.id && m.floor === f)) continue;
          if (e.riders.length + squad.length > cap) {
            patrolNoRoom(s);
            continue;
          }
        }
        a.lift.phase = 'riding';
        a.beam = null;
        e.riders.push(a.id);
        addStop(e, a.lift.leg);
        moved = true;
      }
      for (const inc of s.incidents) {
        if (e.riders.length >= cap) break;
        if (inc.lift?.phase !== 'waiting' || inc.lift.id !== e.id || inc.floor !== f ||
            inc.escortedBy || inc.detained || inc.knockoutT > 0 || policeHolding(s, inc) || fireActive(s) ||
            !usable(e) || e.manualStop) continue;
        inc.lift.phase = 'riding';
        inc.mode = 'roaming';
        inc.target = null;
        inc.harassT = 0;
        e.riders.push(inc.id);
        addStop(e, inc.lift.leg);
        moved = true;
      }
      for (const p of s.people) {
        if (e.riders.length >= cap) break;
        if (!p.terror && !p.escortedBy && p.state === 'waiting' && !p.frozenBy && p.elev === e.id && p.floor === f) {
          p.state = 'riding';
          delete p.avoidedElev;
          p.lastModel = e.model;
          p.lastElev = e.id;
          p.patience = Math.min(100, p.patience + 10);
          e.riders.push(p.id);
          if (s.upgrades.scales && e.riders.length === cap) emit(s, 'sfx', null, { sfx: 'overload' });
          addStop(e, p.leg);
          moved = true;
        }
      }
    }
    if (e.service && usable(e) && !e.manualStop) boardServiceDogs(s, e, f);
    return moved;
  }

  function updateElevator(s, e, dt) {
    e.loveT = Math.max(0, e.loveT - dt);
    if (e.falling) {
      const ground = C.MIN_FLOOR - 0.5;
      const previous = e.pos;
      e.fallV = e.pos <= ground ? 0.8 : e.fallV + 25 * dt;
      e.pos -= e.fallV * dt;
      if (previous > ground && e.pos <= ground) {
        e.pos = ground;
        emit(s, 'alarm', 'Elevator ' + e.id + ' is digging into the cemetery!', { impact: true, floor: e.pos, x: doorX(e.idx) });
      }
      if (e.pos <= C.MIN_FLOOR - 2) {
        e.pos = C.MIN_FLOOR - 2;
        gameOver(s, 'fall', 'Elevator ' + e.id + ' plunged into the old cemetery below. The building finally got what it wanted...', { x: doorX(e.idx), floor: e.pos });
      }
      return;
    }
    // keep riders glued to the cab
    for (const id of e.riders) {
      const a = getAgent(s, id);
      if (a) {
        a.floor = Math.round(e.pos);
        a.x = doorX(e.idx);
      }
    }
    if (e.broken) return;
    if (s.fireLockdown) return;
    if (powerOut(s)) return;
    if (!e.possessed && !(e.dateT > 0) && s.responders.some((r) => ['bugpatrol', 'rodentcontrol'].includes(r.kind) && r.phase === 'work' &&
        r.state === 'idle' && Math.abs(e.pos - r.floor) < 0.05 &&
        s.incidents.some((inc) => inc.id === r.inc && ['roaches', 'ratinfestation', 'rat'].includes(inc.type) && inc.elev === e.id))) {
      e.held = true;
      return;
    }
    if (e.dateT > 0) {
      const spent = Math.min(dt, e.dateT);
      e.dateT = Math.max(0, e.dateT - dt);
      const joy = T.loversJoy * spent / T.loversJamSeconds * (s.superBoostT > 0 ? 4 : 1);
      s.joyTotal += joy;
      s.stats.joyDay += joy;
      if (e.dateT < 1e-7) {
        e.dateT = 0;
        e.loveT = 0;
        s.lovers = null;
        e.phase = 'opening';
        emit(s, 'good', 'The elevator date is over. Elevator ' + e.id + ' is back in service.');
      }
      return;
    }
    if (e.manualStop) {
      if (!e.buildingStop && !e.riders.some((id) => {
        const a = getAgent(s, id);
        return a && (a.role || (s.invasion?.patrol?.members || []).includes(a) && a.state === 'active' && a.hp > 0);
      })) {
        e.manualStop = false;
        if (e.phase === 'open' || e.phase === 'opening') e.phase = 'closing';
      } else {
        if (e.phase === 'opening') {
          e.doorT = Math.min(1, e.doorT + dt / T.doorTime);
          if (e.doorT >= 1) e.phase = 'open';
        } else if (e.phase === 'closing') {
          e.doorT = Math.max(0, e.doorT - dt / T.doorTime);
          if (e.doorT <= 0) e.phase = 'idle';
        }
        if (e.phase === 'open') alightAndBoard(s, e, Math.round(e.pos));
        return;
      }
    }

    if (e.possessed) {
      e.riders.forEach((id) => {
        const a = getAgent(s, id);
        if (a && !a.role && !isResponder(a) && !a.escortedBy && a.lift?.phase !== 'riding') {
          a.mood = Math.max(0, a.mood - 4 * dt);
          a.scared = 1;
        }
      });
      if (e.possWait > 0) {
        e.possWait -= dt;
        return;
      }
      if (e.possTarget === null || e.possTarget === Math.round(e.pos)) {
        e.possTarget = rint(s, 0, C.FLOORS - 1);
      }
      const dir = Math.sign(e.possTarget - e.pos);
      e.dir = dir;
      const speed = T.elevatorSpeed * 1.6 * engineMultiplier(s);
      const before = e.pos;
      e.pos = clamp(e.pos + dir * speed * dt, 0, C.FLOORS - 1);
      if (Math.floor(before) !== Math.floor(e.pos) || Math.ceil(before) !== Math.ceil(e.pos)) {
        if (onFloorPassed(s, e, Math.round(e.pos))) return;
      }
      if ((dir > 0 && e.pos >= e.possTarget) || (dir < 0 && e.pos <= e.possTarget) || dir === 0) {
        e.pos = e.possTarget;
        e.possWait = 2.5 + rnd(s) * 2;
        e.possTarget = null;
      }
      return;
    }

    const privateRide = s.lovers?.lift === e.id && s.lovers.phase === 'riding';
    const emergency = privateRide ? null : emergencyPriority(s, e);
    const managerPriority = fireActive(s) || emergency ? undefined : managerPriorityTarget(s, e);
    const priority = privateRide ? s.lovers.destination : emergency ? emergency.target : managerPriority;
    if (priority !== undefined && priority !== null) addStop(e, priority);
    if (priority !== undefined && priority !== null && e.phase === 'moving') {
      e.dir = Math.sign(priority - e.pos);
      if (!e.dir) e.phase = 'idle';
    }
    const speed = T.elevatorSpeed * model(e).speed * (1 + 0.06 * e.tuning.speed) * engineMultiplier(s);
    if (e.phase === 'idle') {
      if (e.oos && e.riders.length === 0) {
        e.stops = e.summon !== null ? [e.summon] : [];
      }
      if (e.held && e.riders.length === 0) return;
      if (priority === null) return;
      if (priority !== undefined) {
        if (!privateRide && !emergency && Math.round(e.pos) === priority && e.managerOverride.stage === 'pickup' &&
            e.riders.length < capacity(e)) {
          const manager = s.crew.find((c) => c.id === e.managerOverride.manager);
          if (manager.state !== 'waitLift') return;
        }
      }
      if (e.stops.length === 0) {
        e.dir = 0;
        return;
      }
      const f = Math.round(e.pos);
      e.pos = f;
      if (e.stops.indexOf(f) !== -1 && (priority === undefined || priority === f)) {
        if (priority === undefined || privateRide) e.stops.splice(e.stops.indexOf(f), 1);
        if (!emergency && e.managerOverride?.stage === 'ride' && e.managerOverride.destination === f) e.managerOverride.destination = null;
        if (e.summon === f) e.summon = null;
        // a full cab with nobody getting out here would just reopen forever
        const full = e.riders.length >= capacity(e);
        const leaving = e.riders.some((id) => {
          const a = getAgent(s, id);
          return a && (a.lift?.phase === 'riding' ? a.lift.leg === f :
            a.role || isResponder(a) ? a.liftTarget === f : !a.escortedBy && a.leg === f);
        });
        if (!full || leaving) {
          e.phase = 'opening';
          return;
        }
        if (e.stops.length === 0) return;
      }
      const regularRiders = e.riders.some((id) => s.people.some((p) => p.id === id && !p.escortedBy));
      const availableStops = priority !== undefined ? [priority] : regularRiders ? e.stops.filter((stop) => stop >= 0) : e.stops;
      if (!availableStops.length) {
        e.riders.forEach((id) => {
          const p = s.people.find((person) => person.id === id && !person.escortedBy);
          if (p && Number.isInteger(p.leg) && p.leg >= 0) addStop(e, p.leg);
        });
        return;
      }
      const ahead = e.dir !== 0 && availableStops.some((x) => (x - f) * e.dir > 0);
      if (!ahead) {
        let nearest = availableStops[0];
        for (const x of availableStops) if (Math.abs(x - f) < Math.abs(nearest - f)) nearest = x;
        e.dir = Math.sign(nearest - f);
      }
      e.phase = 'moving';
      for (const pair of e.lovePairs) {
        const a = getAgent(s, pair[0]);
        const b = getAgent(s, pair[1]);
        if (e.dir <= 0 || !a || !b || !e.riders.includes(a.id) || !e.riders.includes(b.id) ||
            a.liftTarget !== C.FLOORS - 1 || b.liftTarget !== C.FLOORS - 1 ||
            !a.goal || !b.goal || a.goal.floor !== C.FLOORS - 1 || b.goal.floor !== C.FLOORS - 1) continue;
        if (rnd(s) < T.crewLoveChance) {
          for (const c of [a, b]) {
            c.hp = crewMax(c);
            c.stamina = crewMax(c);
            c.hurt = 0;
            c.terrified = 0;
          }
          e.loveT = T.crewLoveSeconds;
          unlockAchievement(s, 'event:crewLove');
          s.idleT = 0;
          chargeSuper(s, 10);
          emit(s, 'good', 'Love in elevator ' + e.id + ': ' + a.name + ' and ' + b.name +
            ' found a spark. Full health and stamina; HR has left the chat.');
          loveRelief(s, T.loveReliefBase);
        }
      }
      e.lovePairs = [];
      return;
    }
    if (e.phase === 'moving') {
      let remaining = speed * dt;
      while (remaining > 0) {
        if (Math.abs(e.pos - Math.round(e.pos)) < 1e-6) e.pos = Math.round(e.pos);
        const nf = e.dir > 0 ? Math.floor(e.pos) + 1 : Math.ceil(e.pos) - 1;
        if (nf < 0 && e.dir < 0 && e.riders.some((id) => s.people.some((p) => p.id === id && !p.escortedBy))) {
          e.dir = 1;
          e.phase = 'idle';
          return;
        }
        if (nf < C.MIN_FLOOR || nf > C.FLOORS - 1 || e.dir === 0) {
          e.pos = clamp(Math.round(e.pos), C.MIN_FLOOR, C.FLOORS - 1);
          e.phase = 'idle';
          return;
        }
        const dist = Math.abs(nf - e.pos);
        if (dist > remaining) {
          e.pos += e.dir * remaining;
          break;
        }
        e.pos = nf;
        remaining -= dist;
        if (onFloorPassed(s, e, nf)) return;
        if (e.stops.indexOf(nf) !== -1 && (priority === undefined || priority === nf)) {
          if (priority === undefined || privateRide) e.stops.splice(e.stops.indexOf(nf), 1);
          if (!emergency && e.managerOverride?.stage === 'ride' && e.managerOverride.destination === nf) e.managerOverride.destination = null;
          if (e.summon === nf) e.summon = null;
          e.parts.brakes = Math.max(0, e.parts.brakes - 0.12 * wearMult(s, e) * (1 - 0.12 * e.tuning.brakes));
          e.phase = 'opening';
          return;
        }
        const ahead = priority !== undefined ? (priority - nf) * e.dir > 0 : e.stops.some((x) => (x - nf) * e.dir > 0);
        if (!ahead || nf <= C.MIN_FLOOR || nf >= C.FLOORS - 1) {
          e.phase = 'idle';
          return;
        }
      }
      return;
    }
    if (e.phase === 'opening') {
      e.doorT += dt / T.doorTime;
      if (e.doorT >= 1) {
        e.doorT = 1;
        e.phase = 'open';
        e.timer = T.dwellTime;
        e.parts.doors = Math.max(0, e.parts.doors - 0.2 * wearMult(s, e) * (1 - 0.12 * e.tuning.doors));
        alightAndBoard(s, e, Math.round(e.pos));
      }
      return;
    }
    if (e.phase === 'open') {
      if (alightAndBoard(s, e, Math.round(e.pos))) e.timer = Math.max(e.timer, 0.6);
      e.timer -= dt;
      if (e.timer <= 0) e.phase = 'closing';
      return;
    }
    if (e.phase === 'closing') {
      e.doorT -= dt / T.doorTime;
      if (e.doorT <= 0) {
        e.doorT = 0;
        e.phase = 'idle';
      }
    }
  }

  // ---------- incidents ----------
  function maxIncidents(s) {
    return T.maxIncidentsBase + Math.floor(progress(s.day) * 7) + (isNightmare(s) ? 2 : 0) +
      s.incidents.filter((inc) => HOLIDAY_TYPES.includes(inc.type)).length;
  }

  function addIncident(s, type, floor, x, data) {
    const def = C.INCIDENTS[type];
    const inc = Object.assign(
      {
        id: s.nextId++,
        type,
        floor,
        x,
        age: 0,
        timer: def.deadline || null,
        progress: 0,
        stabilized: false,
        paused: false,
        responder: null,
        slipT: 0,
        trappedT: 0,
        fainted: false,
        victim: null,
        crewVictim: null,
      },
      data || {}
    );
    if (type === 'injury') {
      inc.severity = inc.severity || 'serious';
      if (inc.severity !== 'serious') inc.timer = null;
    }
    if (type === 'slimey') Object.assign(inc, {
      hp: T.slimeyHp, mode: 'landing', phaseT: 0, targetX: 340, stairsT: 0,
      laserT: 0, grenadeT: 12, messT: 0, meleeT: 0, face: -1,
    }, data || {});
    if (type === 'mess' && inc.kind === 'blood stain' && inc.seenBlood === undefined) inc.seenBlood = [];
    if (type === 'fire') {
      inc.timer = null;
      inc.intensity = 1;
      inc.growT = 0;
      inc.spreadT = 0;
      inc.foamT = 0;
    }
    if (type === 'roaches') {
      inc.elev = data?.elev || null;
      inc.spreadT = 0;
      inc.pulseT = 0;
    }
    if (type === 'ratinfestation') {
      inc.elev = data?.elev || null;
      inc.spreadT = 0;
      inc.pulseT = 0;
      inc.spawnT = 3;
    }
    if (type === 'rat') {
      inc.nestId = data?.nestId;
      inc.elev = data?.elev || null;
      inc.roamT = data?.roamT ?? 1;
      inc.roamDir = data?.roamDir || 1;
    }
    if (type === 'lightsout') {
      inc.floor = C.ENGINE_PANEL.floor;
      inc.x = C.ENGINE_PANEL.x;
      inc.fullBlackout = data?.fullBlackout ?? (s.shp > 3000 && rnd(s) < 0.3);
      emit(s, 'alarm', inc.fullBlackout ?
        'The lights and elevator power have failed! Send a technician to the engine room.' :
        'The lights have failed! Send a technician to the engine room.');
    }
    if (type === 'scumbag' || type === 'marauder') {
      Object.assign(inc, {
        targetFloor: floor, targetX: 30, stairsT: 0, shpT: 0, theftT: 0, messT: 0, fireT: 0,
        mode: 'roaming', loot: 0, stamina: 100, roomSide: -1, face: 1,
      }, data || {});
    }
    if (type === 'daniel') {
      Object.assign(inc, {
        targetFloor: 0, targetX: 360, stairsT: 0, mode: 'roaming',
        stamina: 100, face: 1, seenPeople: [], seenCrew: [], seenSpecial: [],
      }, data || {});
    }
    if (HARASSER_TYPES.includes(type) || type === 'santa') {
      Object.assign(inc, {
        targetFloor: floor, targetX: 90, stairsT: 0, mode: 'roaming',
        harassT: 0, harassed: 0, target: null, face: 1, togetherT: 0, spread: false,
      }, data || {});
      if (type !== 'santa') {
        Object.assign(inc, { routine: type === 'porkhead' ? 'entering' : 'waiting', routineT: 0, wcFloor: null }, data || {});
        if (inc.hp === undefined) inc.hp = type === 'porkhead' ? 50 : 35;
        if (BULLY_PAIR.includes(type)) s.harassersSpawned = true;
      }
      else Object.assign(inc, { mischiefT: 0, giftT: 0, antic: null, anticT: 0, strikeT: 0, strikeFace: 1,
        visitedTrees: [], visitedToilets: [], santaWcT: 0, ignoredVictim: null, hp: 45 }, data || {});
    }
    if (type === 'grinch') {
      Object.assign(inc, {
        targetFloor: floor, targetX: 376, stairsT: 0, mode: 'roaming',
        stealT: 0, stealTarget: null, loot: 0, presents: [], fleeT: 0, exiting: false, face: 1, hp: 75,
      }, data || {});
      if (inc.presents.length === 0 && inc.loot > 0) inc.presents = Array(inc.loot).fill(10);
    }
    if (type === 'ghost') {
      const tiers = Object.keys(C.GHOST_TIERS).map(Number).filter((tier) => {
        const ghost = C.GHOST_TIERS[tier];
        return s.day >= ghost.minShift && s.shp >= ghost.minShp;
      });
      inc.tier = data && data.tier !== undefined ? data.tier : pick(s, tiers);
      inc.haunting = data?.haunting ?? rnd(s) < T.hauntingChance;
      inc.hauntTarget = null;
      inc.hauntAttached = false;
      inc.hauntStep = 0;
      inc.home = inc.x;
      inc.phase = 0;
      inc.seenCrew = [];
      inc.identity = data?.identity || 'generic';
      inc.attackKind = ghostAttackKind(inc.identity, inc.tier);
      inc.attackCooldown = T.ghostAttackInterval;
      inc.attackT = 0;
      if (data?.staffGhost === true) Object.assign(inc, {
        staffGhost: true, staffFloors: data.staffFloors.slice(),
        staffHomeX: data.staffHomeX, staffTargetFloor: data.staffTargetFloor, staffTargetX: data.staffTargetX,
        staffRoamT: data.staffRoamT, staffStepT: data.staffStepT,
      });
      if (data?.slimeyGooGhost === true) Object.assign(inc, {
        slimeyGooGhost: true, slimeyBossId: data.slimeyBossId,
        identity: data.identity === 'bastard2' ? 'bastard2' : 'slimey',
        tier: data.identity === 'bastard2' ? 2 : 4, haunting: false, attackKind: 'slimeyGoo',
        attackCooldown: data.attackCooldown ?? T.ghostAttackInterval,
      });
      if (s.day >= T.basementShift && !data?.staffGhost && !data?.slimeyGooGhost) {
        inc.basement = true;
        inc.hidden = true;
        inc.mode = 'hidden';
        inc.moveT = 3;
        inc.floor = 0;
      }
    }
    if (inc.timer && (type === 'intruder' || type === 'shadow') && s.upgrades.cctv) inc.timer *= 1.5;
    s.incidents.push(inc);
    if (type === 'slimey') {
      const ghost = addIncident(s, 'ghost', floor, x, {
        tier: 4, identity: 'slimey', haunting: false, slimeyGooGhost: true,
        slimeyBossId: inc.id, home: x,
      });
      inc.ghostId = ghost.id;
    }
    unlockAchievement(s, 'incident:' + type);
    if (type === 'fire') syncFireLockdown(s);
    s.stats.incidentsDay++;
    shitHappens(s, inc.visitorDeath ? 3000 : def.shp || 0, inc.visitorDeath ? inc.victim + ' died' : incidentName(inc));
    let text = def.icon + ' ' + incidentName(inc) + ' on floor ' + floorLabel(floor);
    if (type === 'mess' && inc.kind) text = def.icon + ' ' + inc.kind + ' on floor ' + floorLabel(floor);
    if (type === 'injury' && inc.victim) text = def.icon + ' ' + inc.victim + ' has a ' + inc.severity + ' injury on floor ' + floorLabel(floor) + '!';
    if (type === 'drunk') text = '🥴 A drunk passenger is roaming floor ' + floorLabel(floor) + '. Call the police!';
    if (type === 'furious') text = '😡 A furious passenger is roaming floor ' + floorLabel(floor) + '. Send level-4+ security or call the police!';
    if (type === 'trapped' || type === 'malfunction') text = def.icon + ' Elevator ' + inc.elev + ': ' + def.name.toLowerCase() + ' near floor ' + floorLabel(floor);
    emit(s, def.horror ? 'horror' : 'alarm', text, { incident: inc.id });
    emit(s, 'sfx', null, { sfx: def.horror ? 'horror' : def.bonus ? 'meow' : 'alarm' });
    return inc;
  }

  function clearCrewGoal(c) {
    if (c.state === 'stairs') {
      c.goal = { floor: c.floor + Math.sign(c.goal.floor - c.floor), x: c.x, intent: { type: 'finishTransit' } };
    } else {
      c.goal = null;
      if (c.state === 'walk' || c.state === 'waitLift') {
        c.state = 'idle';
        c.liftId = null;
        c.liftFloor = null;
        c.liftTarget = null;
      }
    }
  }

  function danielKnockoutTarget(s, kind, id) {
    if (kind === 'person') return s.people.find((p) => p.id === id && p.state === 'knockedOut' &&
      !p.scorecarderCarrier && !p.scorecarderShaft && !p.escortedBy && !policeHoldingPerson(s, p));
    if (kind === 'incident') return s.incidents.find((inc) => inc.id === id && inc.knockoutT > 0 &&
      inc.knockoutCause === undefined && !inc.hidden && !inc.escortedBy && !inc.detained && !policeHolding(s, inc));
    return null;
  }

  function clearDanielRevivalAssignments(s, kind, id) {
    for (const worker of s.crew) {
      const intent = worker.goal?.intent;
      if (intent?.type === 'reviveDaniel' && intent.kind === kind && intent.id === id) clearCrewGoal(worker);
    }
  }

  function recoverDanielKnockout(s, kind, target, worker) {
    clearDanielRevivalAssignments(s, kind, target.id);
    if (kind === 'person') {
      target.state = target.knockoutState;
      delete target.knockoutState;
    } else {
      if (target.type === 'ghost') {
        target.progress = 0;
        clearIncidentAssignments(s, target);
      }
      if (BULLY_PAIR.includes(target.type) && target.departureMinute === undefined) {
        target.age = Math.min(target.age, T.harasserVisitSeconds - 1e-6);
      }
      if (target.type === 'marauder') target.age = Math.min(target.age, T.marauderVisitSeconds - 1e-6);
    }
    delete target.knockoutT;
    delete target.knockoutCause;
    emit(s, 'good', worker.name + ' revived ' + (target.name || C.INCIDENTS[target.type].name) + '.',
      { floor: target.floor, x: target.x });
  }

  const knockoutRevivalSeconds = (c) => c.role === 'medic' ? 3 : c.role === 'manager' ? 6 : 10;

  function clearIncidentAssignments(s, inc, preserveAdvancedKit = false) {
    clearDanielRevivalAssignments(s, 'incident', inc.id);
    for (const c of s.crew) {
      if (c.task === inc.id) c.task = null;
      if (c.follow === inc.id) c.follow = null;
      const intent = c.goal && c.goal.intent;
      if (preserveAdvancedKit && intent?.type === 'use' && intent.inc === inc.id &&
          c.item?.type === 'advancedMedkit') continue;
      if (!intent || !((['incident', 'revive', 'knockout', 'escortSanta'].includes(intent.type) && intent.id === inc.id) ||
          (intent.type === 'use' && intent.inc === inc.id))) continue;
      clearCrewGoal(c);
    }
  }

  function releaseGhostVictims(s, inc) {
    s.people.forEach((p) => {
      if (p.frozenBy === inc.id) Object.assign(p, { frozenBy: null, freezeT: 0, scared: 0 });
    });
  }

  function fadeGhostsAtDawn(s) {
    s.incidents = s.incidents.filter((inc) => {
      if (inc.type !== 'ghost') return true;
      clearIncidentAssignments(s, inc);
      releaseGhostVictims(s, inc);
      return false;
    });
  }

  function removeOldestMesses(s, limit = 7) {
    const messes = s.incidents.filter((inc) => inc.type === 'mess')
      .sort((a, b) => b.age - a.age || a.id - b.id).slice(0, limit);
    for (const inc of messes) {
      s.incidents.splice(s.incidents.indexOf(inc), 1);
      clearIncidentAssignments(s, inc);
      if (inc.kind === 'dirty shower') {
        const shower = s.showers.find((item) => item.floor === inc.floor);
        if (shower) shower.dirt = {};
      }
    }
    return messes.length;
  }

  function clearElevatorAssignments(s, e, type) {
    for (const c of s.crew) {
      if (c.task === type + ':' + e.id) c.task = null;
      const intent = c.goal && c.goal.intent;
      if (intent && intent.elev === e.id && (intent.type === type ||
          (intent.type === 'use' && c.item && c.item.type === (type === 'clean' ? 'mop' : 'toolbox')))) clearCrewGoal(c);
    }
    if (e.autoReturn === type) setOutOfService(s, e.idx, false);
  }

  function clearHealingAssignments(s, patient) {
    for (const c of s.crew) {
      if (c.task === 'heal:' + patient.id) c.task = null;
      const intent = c.goal && c.goal.intent;
      if (intent && intent.crew === patient.id && (intent.type === 'heal' ||
          (intent.type === 'use' && c.item && c.item.type === 'medkit'))) clearCrewGoal(c);
    }
  }

  function resolveIncident(s, inc, how, reviveInPlace = false) {
    const i = s.incidents.indexOf(inc);
    if (i === -1) return;
    if (inc.type === 'injury' && inc.burnVictim) {
      const victim = burnVictim(s, inc.burnVictim);
      if (victim) {
        delete victim.burnInjury;
        victim.hp = Math.max(victim.hp, burnHealth(victim) * 0.7);
        if (inc.burnVictim.kind === 'alien') {
          victim.state = injurySeverity(inc) === 'serious' && !reviveInPlace ? 'hospital' : 'active';
          victim.koT = 0;
        }
        if (inc.burnVictim.kind === 'incident' && injurySeverity(inc) === 'serious' && !reviveInPlace) {
          resolveIncident(s, victim, 'taken to hospital');
        }
      }
    }
    if (inc.type === 'roaches') {
      positiveTask(s, 50);
      unlockAchievement(s, 'roach:clear');
      if (!s.incidents.some((other) => other !== inc && other.type === 'roaches')) unlockAchievement(s, 'roach:building');
    } else if (inc.type === 'ratinfestation') {
      s.incidents.filter((other) => other.type === 'rat' && other.nestId === inc.id)
        .forEach((rat) => resolveIncident(s, rat, 'cleared with the rat infestation'));
    } else if (inc.type === 'mess') positiveTask(s, inc.kind === 'dirty toilet' ? 2 : 1);
    else if (inc.type !== 'cat' && how && !/^(left|escaped|fled|recovered after)/.test(how)) positiveTask(s, 2);
    if (inc.type === 'mess' && inc.kind === 'dirty toilet') {
      s.achievements.toilets = Math.min(10, s.achievements.toilets + 1);
      unlockAchievement(s, 'toilet:1');
      if (s.achievements.toilets === 10) unlockAchievement(s, 'toilet:10');
    }
    if (inc.lift?.phase === 'riding') {
      const e = elevById(s, inc.lift.id);
      if (e) e.riders = e.riders.filter((id) => id !== inc.id);
    }
    s.incidents.splice(s.incidents.indexOf(inc), 1);
    if (inc.type === 'mess' && inc.kind === 'dirty shower') {
      const shower = s.showers.find((item) => item.floor === inc.floor);
      if (shower) shower.dirt = {};
    }
    clearIncidentAssignments(s, inc);
    if (inc.type === 'fire') syncFireLockdown(s);
    s.stats.resolved++;
    if (inc.type === 'dispenserfault') s.dispensers[inc.dispenser].broken = false;
    if (inc.type === 'ghost') releaseGhostVictims(s, inc);
    if (inc.type === 'corpse') {
      s.crew = s.crew.filter((c) => c.id !== inc.crewVictim);
      if (inc.sceneVictim && !inc.visitorDeath && ['collected by the coroner', 'loaded into the Morgue Patrol pickup'].includes(how)) {
        const rewards = { [C.INCIDENTS.santa.name]: 100, [C.INCIDENTS.grinch.name]: 500,
          [C.INCIDENTS.blobfish.name]: 250, [C.INCIDENTS.dick.name]: 250, [C.INCIDENTS.porkhead.name]: 1500 };
        const reward = rewards[inc.victim] ?? (Object.values(ALIEN_NAMES).includes(inc.victim) ? 200 : 0);
        if (reward) {
          s.money += reward;
          s.stats.moneyDay += reward;
          emit(s, 'good', 'Corpse collection payout: $' + reward + ' for ' + inc.victim + '.', { floor: inc.floor, x: inc.x });
        }
      }
    }
    if (inc.type === 'petcorpse' && inc.animalId !== null) s.people = s.people.filter((p) => p.id !== inc.animalId);
    const def = C.INCIDENTS[inc.type];
    if (inc.type === 'trapped' || inc.type === 'malfunction') {
      const e = elevById(s, inc.elev);
      if (e && e.broken) {
        e.broken = false;
        e.pos = Math.round(e.pos);
        e.phase = 'idle';
        e.riders.forEach((id) => {
          const p = getAgent(s, id);
          if (p && !p.role) p.state = 'riding';
        });
      }
    }
    if (inc.type === 'possessed') {
      const e = elevById(s, inc.elev);
      if (e) {
        e.possessed = false;
        e.pos = Math.round(e.pos);
        e.phase = 'idle';
        e.possTarget = null;
        e.riders.forEach((id) => {
          const p = getAgent(s, id);
          if (p && !p.escortedBy) {
            const target = p.lift?.phase === 'riding' ? p.lift.leg :
              p.role || isResponder(p) ? p.liftTarget : p.leg;
            if (Number.isInteger(target)) addStop(e, target);
          }
        });
      }
    }
    if (inc.type === 'injury' && inc.crewVictim !== null) {
      const c = s.crew.find((x) => x.id === inc.crewVictim);
      if (c) {
        const hospital = injurySeverity(inc) === 'serious' && !inc.carAccident && !reviveInPlace;
        c.state = hospital ? 'hospital' : 'idle';
        c.away = 0;
        c.hp = 70;
      }
    }
    if (inc.type === 'injury' && inc.personVictim !== undefined) {
      const p = s.people.find((person) => person.id === inc.personVictim);
      if (p) {
        if (injurySeverity(inc) === 'serious' && !reviveInPlace && !(inc.furnitureAttack && ['ceo', 'bigot', 'drunk', 'drugvisitor'].includes(p.kind))) {
          s.people.splice(s.people.indexOf(p), 1);
        } else {
          if (inc.furnitureAttack) p.hp = p.scorecarder ? 45 : 70;
          p.injury = null;
          p.patience = Math.max(p.patience, 60);
          p.waited = 0;
          if (p.floor === p.dest) {
            p.state = 'walkOut';
            p.tx = roomDoorX(s);
          } else {
            assignRoute(s, p);
          }
        }
      }
    }
    if (inc.type === 'drunk' || inc.type === 'drugvisitor' || inc.type === 'furious') {
      const person = s.people.find((p) => p.id === inc.person);
      if (person) {
        s.elevators.forEach((e) => {
          const rider = e.riders.indexOf(person.id);
          if (rider !== -1) e.riders.splice(rider, 1);
        });
        s.people.splice(s.people.indexOf(person), 1);
      }
    }
    if (inc.type === 'cat') {
      removeShp(s, 50);
      const joy = s.superBoostT > 0 ? 2000 : 500;
      s.joyTotal += joy;
      s.stats.joyDay += joy;
      s.money += 40;
      emit(s, 'float', '+' + joy + ' joy', { floor: inc.floor, x: inc.x, color: '#ffe066' });
      chargeSuper(s, 25);
    }
    if (how) emit(s, 'good', '✔ ' + incidentName(inc) + ' on floor ' + floorLabel(inc.floor) + ' ' + how);
    emit(s, 'sfx', null, { sfx: 'resolve' });
  }

  function randomFloorWeighted(s, horror) {
    if (!horror) return rint(s, 0, C.FLOORS - 1);
    let total = 0;
    const w = [];
    for (let f = 0; f < C.FLOORS; f++) {
      const v = Math.pow(C.FLOORS + 1 - f, 2);
      w.push(v);
      total += v;
    }
    let r = rnd(s) * total;
    for (let f = 0; f < C.FLOORS; f++) {
      r -= w[f];
      if (r <= 0) return f;
    }
    return 0;
  }

  function wingX(s) {
    return rnd(s) < 0.5 ? rint(s, 22, 100) : rint(s, 290, 368);
  }

  function injurySeverity(inc) {
    return inc.severity || 'serious';
  }

  function spawnInjury(s, floor, x, victim, crewVictim) {
    const roll = rnd(s);
    const severity = roll < 0.5 ? 'light' : roll < 0.8 ? 'medium' : 'serious';
    const detail = victim || pick(s, C.PEOPLE_NAMES) + ' (' + pick(s, C.ACCIDENT_DETAILS) + ')';
    emit(s, 'gore', null, { floor, x, size: 2, words: ['SPLAT!', 'OUCH!!', 'BONK!', 'CRUNCH!', 'OOF!'] });
    return addIncident(s, 'injury', floor, x, { victim: detail, severity, crewVictim: crewVictim === undefined ? null : crewVictim });
  }

  function isPorkCorpse(inc) {
    return inc.type === 'corpse' && inc.sceneVictim && !inc.visitorDeath && inc.victim === C.INCIDENTS.porkhead.name;
  }

  function porkShaftFloor(t) {
    return (C.FLOORS - 1) + (C.MIN_FLOOR - (C.FLOORS - 1)) * t / 4;
  }

  function shaftImpactBlood(s, x) {
    emit(s, 'blood', null, { floor: C.MIN_FLOOR, x, dir: -1, big: true, impact: true });
    emit(s, 'blood', null, { floor: C.MIN_FLOOR, x, dir: 1, big: true });
  }

  function porkShaftImpact(s, x, id) {
    shaftImpactBlood(s, x);
    emit(s, 'info', null, { floor: C.MIN_FLOOR, x, porkFallLanded: id });
  }

  function trySpawnStreetVisitors(s) {
    const milestone = Math.floor((s.shp + s.divineShpOffset) / 500);
    if (s.streetVisitorMilestone >= milestone) return;
    s.streetVisitorMilestone++;
    const bum = rnd(s) < 0.25;
    const junkie = rnd(s) < 0.3;
    if (bum && !s.incidents.some((inc) => inc.type === 'bum')) {
      spawnRandomIncident(s, 'bum');
      emit(s, 'alarm', 'Extra SHP milestone arrival: a bum.');
    }
    if (junkie && !s.people.some((p) => p.kind === 'drugvisitor')) {
      const visitor = spawnPerson(s, 0, rint(s, 2, C.FLOORS - 1), 'drugvisitor');
      visitor.milestoneVisit = true;
      emit(s, 'alarm', 'Extra SHP milestone arrival: a drug-affected visitor.');
    }
  }

  function trySpawnIncidents(s, dt) {
    if (s.day === 1 && s.minutes < 45) return;
    if (s.roofStrike && s.roofStrike.age < T.roofStrikeFallSeconds) return;
    if (s.incidents.length >= maxIncidents(s)) return;
    if (s.disruptorAttemptDay !== s.day && !s.incidents.some((inc) => inc.type === 'disruptor') && s.elevators.every((e) => e.dirt > 50)) {
      s.disruptorAttemptDay = s.day;
      if (rnd(s) < 0.5) {
        spawnRandomIncident(s, 'disruptor');
        return;
      }
    }
    const r = risk(s) * badLuck(s);
    const night = isNight(s) || isNightmare(s);
    const horror = s.restT > 0 ? 0 : (s.upgrades.blessed ? 0.65 : 1) * (isNightmare(s) ? 2.5 : 1);
    // threats unlock evenly across the campaign
    const rates = {
      mess: (1 / 100) * (0.6 + 0.4 * r),
      injury: (1 / 260) * r * (isDark(s) ? 2 : 1),
      overheat: (1 / 230) * r,
      ghost: 0,
      intruder: s.day >= 3 ? (1 / 320) * r * (night ? 2 : 0.6) * (isDark(s) ? 2 : 1) : 0,
      robber: s.day >= 5 ? (1 / 360) * r * (night ? 1.6 : 0.8) : 0,
      possessed: s.day >= 8 ? (1 / 420) * r * horror * (night ? 2 : 0.5) : 0,
      shadow: (s.day >= 12 && night) || isNightmare(s) ? (1 / 280) * r * horror : 0,
      cat: 1 / 350,
      bum: s.day >= 2 && !s.incidents.some((i) => i.type === 'bum') ? (1 / 420) * r : 0,
    };
    if (!s.incidents.some((inc) => inc.type === 'fire')) {
      rates.fire = Math.min(3, (s.roofScars || []).length) / T.fireSeconds + (s.day >= 10 ? r / T.funnyFireSeconds : 0);
    }
    if (s.shp >= T.scumbagShp && !s.incidents.some((i) => i.type === 'scumbag')) rates.scumbag = r / 400;
    if (toiletLocations(s).some((toilet) => !dirtyToilet(s, toilet.floor))) {
      rates.dirtyToilet = r / T.dirtyToiletAccidentSeconds;
    }
    if (!lightsOut(s)) rates.lightsout = r / T.lightsOutSeconds;
    for (const type in rates) {
      const roll = rnd(s);
      if (roll < rates[type] * dt) {
        spawnRandomIncident(s, type);
        return;
      }
    }
  }

  function startRoofStrike(s, kind) {
    if (!Object.prototype.hasOwnProperty.call(C.ROOF_EVENTS, kind) || s.day < T.roofStrikeShift ||
        s.over || s.won || s.dayEnded || (s.roofStrike && s.roofStrike.day === s.day) ||
        maxIncidents(s) - s.incidents.length < 3) return false;
    const x = (rnd(s) < 0.5 ? 80 : 320) + rint(s, -20, 20);
    s.roofStrike = { kind, x, age: 0, day: s.day };
    unlockAchievement(s, 'roof:' + kind);
    emit(s, 'horror', C.ROOF_EVENTS[kind].warning, { roofStrike: true, floor: C.FLOORS - 1, x });
    return true;
  }

  function updateRoofStrike(s, dt, opts) {
    if (!opts.noIncidents && s.day >= T.roofStrikeShift && s.minutes >= 180 && s.minutes <= 1200 &&
        s.restT <= 0 && (!s.roofStrike || s.roofStrike.day !== s.day) &&
        maxIncidents(s) - s.incidents.length >= 3 && rnd(s) < dt / T.roofStrikeSeconds) {
      startRoofStrike(s, rnd(s) < 0.5 ? 'missile' : 'meteorite');
    }
    const strike = s.roofStrike;
    if (!strike) return;
    const before = strike.age;
    strike.age = Math.min(8, strike.age + dt);
    if (before >= T.roofStrikeFallSeconds || strike.age < T.roofStrikeFallSeconds) return;
    s.roofScars.push({ kind: strike.kind, x: strike.x });
    let damage = s.incidents.find((inc) => inc.type === 'roofdamage');
    if (!damage) damage = addIncident(s, 'roofdamage', C.FLOORS - 1, strike.x);
    damage.x = strike.x;
    const limit = durabilityCap(s);
    s.elevators.forEach((e) => C.PARTS.forEach((part) => { e.parts[part] = Math.min(limit, e.parts[part]); }));
    for (const e of s.elevators) {
      if (!e.falling && e.riders.some((id) => { const a = getAgent(s, id); return a && a.role; })) {
        e.parts.cable = Math.max(0, e.parts.cable - T.roofCrewCableDamage);
        if (e.parts.cable === 0) startFall(s, e);
      }
    }
    const event = C.ROOF_EVENTS[strike.kind];
    const candidates = s.people.filter((p) => !C.PERSON_KINDS[p.kind].animal && p.kind !== 'drunk' && p.kind !== 'drugvisitor' &&
      !p.frozenBy && ['walkIn', 'waiting', 'walkOut', 'riding'].includes(p.state));
    const count = Math.min(rint(s, 1, 3), candidates.length, Math.max(0, maxIncidents(s) - s.incidents.length));
    let serious = s.incidents.some((inc) => inc.type === 'injury' && injurySeverity(inc) === 'serious');
    for (let i = 0; i < count; i++) {
      const p = candidates.splice(rint(s, 0, candidates.length - 1), 1)[0];
      if (p.cabinExposure?.cold) p.coldT = 30;
      delete p.cabinExposure;
      for (const e of s.elevators) {
        if (!e.riders.includes(p.id)) continue;
        p.floor = Math.round(e.pos);
        p.x = doorX(e.idx) + 14;
        e.riders = e.riders.filter((id) => id !== p.id);
      }
      const roll = rnd(s);
      const severity = roll < 0.5 ? 'light' : roll < 0.85 || serious ? 'medium' : 'serious';
      if (severity === 'serious') serious = true;
      const inc = addIncident(s, 'injury', p.floor, p.x, {
        severity, personVictim: p.id, victim: p.name + ' (' + pick(s, event.injuries) + ')',
      });
      p.state = 'injured';
      p.injury = inc.id;
      p.mood = Math.max(0, p.mood - 20);
    }
    shitHappens(s, 50 + (s.roofScars.length - 1) * 25, event.name + ' damaged the building');
    const aftermath = count ? count + ' tenant' + (count === 1 ? ' needs' : 's need') + ' medical help.' : 'No tenants were caught in the blast.';
    emit(s, 'horror', event.impact + ' ' + aftermath,
      { impact: true, floor: C.FLOORS - 1, x: strike.x });
    emit(s, 'sfx', null, { sfx: 'boom' });
    if (rnd(s) < T.roofFireChance) {
      const floors = [C.FLOORS - 1, C.FLOORS - 2, C.FLOORS - 3, C.FLOORS - 4];
      const count = rint(s, 1, 2);
      for (let i = 0; i < count; i++) {
        const floor = floors.splice(rint(s, 0, floors.length - 1), 1)[0];
        startFire(s, strike.kind, floor);
      }
    }
  }

  function spawnRandomIncident(s, type) {
    if (type === 'lightsout') {
      if (lightsOut(s)) return null;
      return addIncident(s, type, C.ENGINE_PANEL.floor, C.ENGINE_PANEL.x);
    }
    if (type === 'dirtyToilet') {
      const clean = toiletLocations(s).filter((toilet) => !dirtyToilet(s, toilet.floor));
      if (!clean.length) return null;
      const toilet = pick(s, clean);
      soilToilet(s, toilet.floor, true);
      return dirtyToilet(s, toilet.floor);
    }
    const def = C.INCIDENTS[type];
    if (type === 'porkhead') {
      if (porkheadInBuilding(s)) return null;
      return addIncident(s, type, 0, 10);
    }
    if (BULLY_PAIR.includes(type)) {
      return null;
    }
    if (type === 'scumbag') {
      if (s.shp < T.scumbagShp || s.incidents.some((inc) => inc.type === 'scumbag')) return null;
      const size = s.day >= 15 ? rint(s, 2, T.scumbagGroupMax) : s.day >= 11 ? rint(s, 1, 3) : rint(s, 1, 2);
      let first = null;
      for (let n = 0; n < size; n++) {
        const inc = addIncident(s, 'scumbag', 0, 30 + n * 10, { targetFloor: 4, targetX: STAIRS_CX });
        first = first || inc;
      }
      return first;
    }
    if (type === 'marauder') {
      if (s.incidents.some((inc) => inc.type === 'marauder')) return null;
      return addIncident(s, type, 0, 30, { targetFloor: 4, targetX: STAIRS_CX });
    }
    if (type === 'fire') {
      const source = s.roofScars.length && (s.day < 10 || rnd(s) < 0.5) ? 'damage' : 'funny';
      return startFire(s, source);
    }
    if (type === 'disruptor') {
      return addIncident(s, 'disruptor', 0, 30, {
        targetFloor: 0, targetX: 350, stairsT: 0, mode: 'walk',
        shpT: 0, messT: 0, seen: [], face: 1,
      });
    }
    if (type === 'bum') {
      const inc = addIncident(s, 'bum', 0, 20, { hopT: 6 });
      emit(s, 'alarm', '🧔 A smelly bum shuffled into the lobby and heads for the elevators! Call the police!');
      return inc;
    }
    if (type === 'overheat') {
      const f = pick(s, [3, 13]);
      const cooled = !!s.upgrades['cooling' + f];
      // a cooling system prevents 75% of overheats and halves the heating speed
      if (cooled && rnd(s) < 0.75) return null;
      if (s.incidents.some((i) => i.type === 'overheat' && i.floor === f)) return null;
      const inc = addIncident(s, 'overheat', f, 60);
      if (cooled) inc.timer *= 2;
      return inc;
    }
    if (type === 'robber') {
      const d = pick(s, s.dispensers);
      if (s.incidents.some((i) => i.type === 'robber' && i.floor === d.floor)) return null;
      return addIncident(s, 'robber', d.floor, d.x + 10);
    }
    if (type === 'possessed') {
      const cands = s.elevators.filter((e) => !e.service && usable(e) && !model(e).blessed && !e.abilities.includes('seraphim'));
      if (!cands.length) return null;
      const e = pick(s, cands);
      e.possessed = true;
      e.temperature = 6;
      e.possTarget = null;
      e.phase = 'idle';
      e.doorT = 0;
      e.stops = [];
      s.people.forEach((p) => {
        if (p.elev === e.id && (p.state === 'waiting' || p.state === 'walkIn')) p.replan = 0;
      });
      return addIncident(s, 'possessed', Math.round(e.pos), doorX(e.idx), { elev: e.id });
    }
    const floor = randomFloorWeighted(s, !!def.horror || type === 'intruder');
    const x = wingX(s);
    if (type === 'mess') {
      const spooky = s.day >= 2 && (isNight(s) || isNightmare(s)) && rnd(s) < 0.5;
      return addIncident(s, 'mess', floor, x, { kind: spooky ? pick(s, C.HORROR_MESS_KINDS) : pick(s, C.MESS_KINDS), spooky });
    }
    if (type === 'injury') return spawnInjury(s, floor, x);
    return addIncident(s, type, floor, x, { home: x, phase: rnd(s) * 6 });
  }

  function startFire(s, source, floor, x) {
    if (!Object.prototype.hasOwnProperty.call(C.FIRE_CAUSES, source) ||
        (source === 'funny' && s.day < 10) || (source === 'damage' && !s.roofScars.length) ||
        (['missile', 'meteorite'].includes(source) && s.day < T.roofStrikeShift)) return null;
    if (floor === undefined) floor = source === 'server' ? pick(s, [3, 13]) : randomFloorWeighted(s, false);
    if (s.incidents.some((inc) => inc.type === 'fire' && inc.floor === floor)) return null;
    const cause = pick(s, C.FIRE_CAUSES[source]);
    const inc = addIncident(s, 'fire', floor, x === undefined ? wingX(s) : x, { source, cause });
    emit(s, 'alarm', '🔥 ' + cause + ' Call the Fire Brigade!', { floor, x: inc.x });
    return inc;
  }

  function syncFireLockdown(s) {
    const floors = new Set(s.incidents.filter((inc) => inc.type === 'fire').map((inc) => inc.floor));
    if (!s.fireLockdown && floors.size >= 2) {
      s.fireLockdown = true;
      s.emergencyLightsActive = false;
      emit(s, 'alarm', 'FIRE LOCKDOWN: all elevators frozen. Everyone aboard stays inside until every fire is extinguished.');
    } else if (s.fireLockdown && !floors.size) {
      s.fireLockdown = false;
      s.emergencyLightsActive = false;
      s.crew.forEach((c) => {
        if (c.goal?.intent?.type === 'emergencyLights') clearCrewGoal(c);
      });
      emit(s, 'good', 'All fires are out. Elevator fire lockdown lifted.');
    }
  }

  function controlAllElevators(s, action) {
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Elevator controls require an active shift.' };
    if (s.fireLockdown || powerOut(s)) return { ok: false, msg: 'Elevator controls are unavailable during a blackout or fire lockdown.' };

    if (action === 'stop') {
      let stopped = 0;
      s.elevators.forEach((e) => {
        if (e.broken || e.falling || e.possessed || e.oos) return;
        e.manualStop = true;
        e.buildingStop = true;
        if (e.phase === 'moving') e.phase = 'idle';
        stopped++;
      });
      return stopped ?
        { ok: true, msg: 'Emergency stop engaged for all available elevators.' } :
        { ok: false, msg: 'No elevators are available for an emergency stop.' };
    }

    if (action === 'release') {
      let released = 0;
      s.elevators.forEach((e) => {
        if (!e.buildingStop) return;
        e.buildingStop = false;
        e.manualStop = false;
        const atFloor = Math.abs(e.pos - Math.round(e.pos)) < 1e-6;
        if (!atFloor) {
          if (!e.stops.length) {
            const nearest = e.floors.reduce((best, f) => Math.abs(f - e.pos) < Math.abs(best - e.pos) ? f : best, e.floors[0]);
            addStop(e, nearest);
          }
          const ahead = e.stops.filter((f) => (f - e.pos) * e.dir > 0);
          const choices = ahead.length ? ahead : e.stops;
          if (choices.length) {
            const target = choices.reduce((best, f) => Math.abs(f - e.pos) < Math.abs(best - e.pos) ? f : best);
            e.dir = Math.sign(target - e.pos);
            e.phase = 'moving';
          }
        }
        released++;
      });
      return released ?
        { ok: true, msg: 'Emergency stop released for all elevators.' } :
        { ok: false, msg: 'No building-wide emergency stop is engaged.' };
    }
    return { ok: false, msg: 'Unknown elevator stop control.' };
  }

  function removeElevatorRider(s, idx, riderId, actorId) {
    const e = s.elevators[idx];
    if (!e) return { ok: false, msg: 'Elevator not found.' };
    if (e.broken || e.falling || e.possessed || e.oos || s.fireLockdown || powerOut(s)) {
      return { ok: false, msg: 'The elevator must be stopped safely before removing a rider.' };
    }
    if (Math.abs(e.pos - Math.round(e.pos)) >= 1e-6) {
      return { ok: false, msg: 'Stop the elevator at a served floor before removing a rider.' };
    }
    if (!e.riders.includes(riderId)) return { ok: false, msg: 'Choose a rider currently inside this elevator.' };
    const target = getAgent(s, riderId);
    if (!target) return { ok: false, msg: 'That rider is no longer available.' };
    if (target.role) return { ok: false, msg: 'Use the staff member’s LEAVE ELEVATOR control instead.' };
    if (actorId !== undefined) {
      const actor = getAgent(s, actorId);
      if (!actor || !e.riders.includes(actor.id)) return { ok: false, msg: 'The requested rider remover must be aboard.' };
      if (!actor.role && !actor.type && !(s.invasion?.patrol?.members || []).includes(actor)) {
        return { ok: false, msg: 'Only staff or Star Patrol can remove elevator riders.' };
      }
    }
    if (target.lift?.phase === 'riding') delete target.lift;
    if (target.state === 'riding' || target.state === 'trapped') target.state = 'waiting';
    if (target.mode !== undefined) target.mode = 'roaming';
    if (target.target !== undefined) target.target = null;
    if (target.leg !== undefined) target.leg = null;
    e.riders = e.riders.filter((id) => id !== target.id);
    target.floor = Math.round(e.pos);
    target.x = doorX(e.idx);
    const name = target.name || (target.type ? ALIEN_NAMES[target.type] : null) ||
      (target.type ? C.INCIDENTS[target.type]?.name : null) || 'Rider';
    return { ok: true, msg: name + ' removed from elevator ' + e.id + '.' };
  }

  function fixEmergencyStop(s, idx) {
    return controlOccupiedElevator(s, idx, 'fix');
  }

  function controlOccupiedElevator(s, idx, action, floor, riderId) {
    const e = s.elevators[idx];
    const authorized = !!e && e.riders.some((id) => {
      const a = getAgent(s, id);
      return a && ((a.role && a.state === 'riding' && a.hp > 0) ||
        (s.invasion?.patrol?.members || []).includes(a) && a.state === 'active' && a.hp > 0);
    });
    if (!authorized) {
      return { ok: false, msg: 'An active staff member or Star Patrol member must be aboard to control this elevator.' };
    }
    if (s.over || s.won || s.dayEnded || s.fireLockdown || powerOut(s) || e.broken || e.falling || e.possessed || e.oos) {
      return { ok: false, msg: 'Elevator controls are unavailable during a fault, blackout or fire lockdown.' };
    }
    const atFloor = Math.abs(e.pos - Math.round(e.pos)) < 1e-6;
    if (action === 'stop') {
      if (e.manualStop) return { ok: false, msg: 'Emergency stop is already engaged.' };
      e.manualStop = true;
      e.buildingStop = false;
      if (e.phase === 'moving') e.phase = 'idle';
      if (!atFloor) {
        const crew = e.riders.map((id) => getAgent(s, id)).filter((a) => a && a.role && a.state === 'riding');
        for (let i = 0; i < crew.length; i++) {
          for (let j = i + 1; j < crew.length; j++) {
            const a = crew[i], b = crew[j];
            if (!['f', 'm'].includes(a.gender) || !['f', 'm'].includes(b.gender) || a.gender === b.gender) continue;
            if (rnd(s) >= T.emergencyLoveChance) continue;
            for (const c of [a, b]) {
              c.hp = crewMax(c);
              c.stamina = crewMax(c);
              c.hurt = 0;
              c.terrified = 0;
            }
            e.loveT = T.emergencyLoveSeconds;
            unlockAchievement(s, 'event:crewLove');
            s.idleT = 0;
            chargeSuper(s, 10);
            emit(s, 'good', 'Love between floors in elevator ' + e.id + ': ' + a.name + ' and ' + b.name + ' found a spark. Full health and stamina; the emergency stop found romance.');
            loveRelief(s, T.loveReliefBase);
          }
        }
      }
      return { ok: true, msg: 'Emergency stop engaged. Select a floor to resume.' };
    }
    if (action === 'floor') {
      if (!Number.isInteger(floor) || !serves(e, floor)) return { ok: false, msg: 'Choose a floor served by this elevator.' };
      if (floor === C.MIN_FLOOR && e.riders.some((id) => getAgent(s, id)?.survivalInstinct)) {
        return { ok: false, msg: 'Survival Instinct avoids B2.' };
      }
      if (e.managerOverride?.stage === 'ride') e.managerOverride.destination = floor;
      e.manualStop = false;
      e.buildingStop = false;
      addStop(e, floor);
      if (floor !== e.pos) e.dir = Math.sign(floor - e.pos);
      if (e.doorT > 0) e.phase = 'closing';
      else if (atFloor && Math.round(e.pos) === floor) e.phase = 'idle';
      else {
        e.dir = Math.sign(floor - e.pos);
        e.phase = 'moving';
      }
      return { ok: true, msg: 'Floor selected. Elevator resuming.' };
    }
    if (action === 'remove' || action === 'eject') {
      return removeElevatorRider(s, idx, riderId, e.riders.find((id) => {
        const rider = getAgent(s, id);
        return rider && rider.role && rider.state === 'riding';
      }));
    }
    if (action === 'release' || action === 'fix' || action === 'fixStop') {
      if (!e.manualStop) return { ok: false, msg: 'Emergency stop is not engaged.' };
      e.manualStop = false;
      e.buildingStop = false;
      if (!atFloor) {
        if (!e.stops.length) {
          const nearest = e.floors.reduce((best, f) => Math.abs(f - e.pos) < Math.abs(best - e.pos) ? f : best, e.floors[0]);
          addStop(e, nearest);
        }
        const ahead = e.stops.filter((f) => (f - e.pos) * e.dir > 0);
        const choices = ahead.length ? ahead : e.stops;
        const target = choices.reduce((best, f) => Math.abs(f - e.pos) < Math.abs(best - e.pos) ? f : best);
        e.dir = Math.sign(target - e.pos);
        e.phase = 'moving';
      }
      return { ok: true, msg: 'Emergency stop released. Elevator resuming its queued stops.' };
    }
    if (action === 'open' || action === 'close') {
      if (!atFloor || !serves(e, Math.round(e.pos))) return { ok: false, msg: 'Doors cannot open between served floors.' };
      if (e.phase === 'moving') return { ok: false, msg: 'Stop the elevator before operating its doors.' };
      e.manualStop = true;
      e.buildingStop = false;
      e.phase = action === 'open' ? 'opening' : 'closing';
      return { ok: true, msg: action === 'open' ? 'Doors opening; select a floor to resume.' : 'Doors closing; select a floor to resume.' };
    }
    return { ok: false, msg: 'Unknown elevator control.' };
  }

  function fireRadius(inc) {
    return inc.source === 'explosion' ? 4 : 12 + inc.intensity * 10;
  }

  function useFireSystems(s) {
    if (!s.upgrades.fireSystems) return { ok: false, msg: 'Install Fire Systems first.' };
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Sprinklers need an active shift.' };
    if (s.sprinklerDay === s.day) return { ok: false, msg: 'Ceiling sprinklers already used this shift.' };
    const fires = s.incidents.filter((inc) => inc.type === 'fire' && C.FLOOR_TYPES[inc.floor] !== 'servers');
    if (!fires.length) return { ok: false, msg: 'No non-server fires to extinguish. Server rooms need foam or firefighters.' };
    s.sprinklerDay = s.day;
    s.sprayT = T.fireSpraySeconds;
    for (const fire of fires) resolveIncident(s, fire, 'drenched by the ceiling sprinklers');
    emit(s, 'good', 'Ceiling sprinklers activated. The tower is having a shower; server rooms politely decline.');
    return { ok: true, msg: 'Non-server fires extinguished. Sprinklers recharge next shift.' };
  }

  function pickFireExtinguisher(s, crewId, index) {
    const c = s.crew.find((person) => person.id === crewId);
    if (!c || s.over || s.won || s.dayEnded || c.exhausted ||
        ['dead', 'hidden', 'down', 'hospital', 'sleeping'].includes(c.state)) return { ok: false, msg: 'That staff member is unavailable.' };
    if (c.item) return { ok: false, msg: 'Drop or use the carried item before picking up an extinguisher.' };
    if (index === undefined) {
      let best = Infinity;
      s.fireExtinguishers.forEach((cabinet, i) => {
        const cost = Math.abs(c.floor - cabinet.floor) * C.WORLD_W + Math.abs(c.x - cabinet.x);
        if (cabinet.stock && cost < best) { best = cost; index = i; }
      });
    }
    const cabinet = s.fireExtinguishers[index];
    if (!cabinet || !cabinet.stock) return { ok: false, msg: 'That extinguisher cabinet is empty. Cabinets refill next shift.' };
    releaseCrewService(s, c, c.task);
    commandCrew(s, c.id, cabinet.floor, cabinet.x, { type: 'extinguisher', index });
    return { ok: true, msg: 'Heading to a free wall-mounted extinguisher.' };
  }

  function fireAttackX(c, inc) {
    const distance = fireRadius(inc) + 4;
    const side = c.x < inc.x && inc.x >= distance || inc.x > C.WORLD_W - distance ? -1 : 1;
    return inc.x + side * distance;
  }

  function firstBlockingFire(s, actor, x) {
    return s.incidents.filter((inc) => inc.type === 'fire' && inc.floor === actor.floor &&
      Math.max(actor.x, x) >= inc.x - fireRadius(inc) && Math.min(actor.x, x) <= inc.x + fireRadius(inc))
      .sort((a, b) => Math.abs(a.x - actor.x) - fireRadius(a) - Math.abs(b.x - actor.x) + fireRadius(b))[0];
  }

  function fireHeroLevel(actor) {
    return actor?.rank ? 4 : actor?.fireHero || 0;
  }

  function startFireHero(s, id, incidentId) {
    const actor = s.crew.find((c) => c.id === id) || patrolMember(s, id);
    if (!actor || fireHeroLevel(actor) < 1) return { ok: false, msg: 'Train Fire Hero IQ Zero I first.' };
    if (s.over || s.won || s.dayEnded || actor.hp <= 0 || actor.exhausted ||
        ['dead', 'hidden', 'down', 'hospital', 'sleeping'].includes(actor.state) ||
        actor.rank && s.invasion?.patrol?.phase !== 'hunt' || actor.burning && fireHeroLevel(actor) < 4 ||
        !actor.rank && heldHostage(s, actor.id)) {
      return { ok: false, msg: 'That fire hero is unavailable.' };
    }
    if (actor.item && actor.item.type !== 'extinguisher') {
      return { ok: false, msg: 'Drop or use the carried item before picking up an extinguisher.' };
    }
    const target = s.incidents.filter((inc) => inc.type === 'fire' && (incidentId === undefined || inc.id === incidentId))
      .sort((a, b) => Math.abs(a.floor - actor.floor) * C.WORLD_W + Math.abs(a.x - actor.x) -
        Math.abs(b.floor - actor.floor) * C.WORLD_W - Math.abs(b.x - actor.x))[0];
    if (!target) return { ok: false, msg: 'No fire to extinguish.' };
    if (actor.survivalInstinct && target.floor === C.MIN_FLOOR) return { ok: false, msg: 'Survival Instinct: this staff member avoids B2.' };
    if (!actor.item && !actor.foamCharges && !s.fireExtinguishers.some((cabinet) => cabinet.stock)) {
      return { ok: false, msg: 'That extinguisher cabinet is empty. Cabinets refill next shift.' };
    }
    if (actor.rank) {
      releasePatrolCarrier(s, actor.id);
      patrolDropHeld(s, actor);
      actor.order = null;
    } else {
      releaseCrewService(s, actor, actor.task);
      clearCrewGoal(actor);
      actor.goalQueue = [];
      actor.follow = null;
    }
    actor.fireJob = { floor: target.floor, x: target.x, progress: 0 };
    return { ok: true, msg: 'Fire Hero ordered to fetch foam and tackle the selected fire area.' };
  }

  function updateFireHero(s, actor, dt) {
    const job = actor.fireJob;
    if (!job) return;
    const stop = (message) => { delete actor.fireJob; emit(s, 'info', actor.name + ': ' + message); };
    if (actor.hp <= 0 || actor.exhausted || actor.burning && fireHeroLevel(actor) < 4) {
      stop('Fire Hero order stopped.');
      return;
    }
    const targets = s.incidents.filter((inc) => inc.type === 'fire' && inc.floor === job.floor && Math.abs(inc.x - job.x) <= 64)
      .sort((a, b) => Math.abs(a.x - actor.x) - Math.abs(b.x - actor.x));
    if (!targets.length) { stop('Selected fire area is clear.'); return; }
    if (!actor.rank) {
      if (actor.goal || !['idle', 'walk'].includes(actor.state)) return;
      const result = actor.item?.type === 'extinguisher' ? fightFire(s, actor.id, targets[0].id, true) :
        pickFireExtinguisher(s, actor.id);
      if (result.ok) actor.fireJob = job;
      else stop(result.msg);
      return;
    }
    if (!actor.foamCharges) {
      const cabinet = s.fireExtinguishers.filter((c) => c.stock)
        .sort((a, b) => Math.abs(a.floor - actor.floor) * C.WORLD_W + Math.abs(a.x - actor.x) -
          Math.abs(b.floor - actor.floor) * C.WORLD_W - Math.abs(b.x - actor.x))[0];
      if (!cabinet) { stop('No stocked extinguisher cabinet remains.'); return; }
      if (patrolMoveTo(s, actor, cabinet.floor, cabinet.x, dt)) {
        cabinet.stock = 0;
        actor.foamCharges = C.ITEMS.extinguisher.uses;
      }
      return;
    }
    let target = targets[0];
    if (actor.floor === target.floor) target = firstBlockingFire(s, actor, target.x) || target;
    if (job.target !== target.id) { job.target = target.id; job.progress = 0; }
    if (!patrolMoveTo(s, actor, target.floor, fireAttackX(actor, target), dt)) return;
    actor.face = Math.sign(target.x - actor.x) || 1;
    job.progress += dt;
    if (job.progress < C.EXTINGUISH_SECONDS - 1e-7) return;
    actor.foamCharges--;
    target.intensity--;
    target.growT = target.spreadT = 0;
    target.foamT = 3;
    job.progress = 0;
    if (target.intensity <= 0) resolveIncident(s, target, 'foamed out by ' + actor.name);
  }

  function fightFire(s, crewId, incidentId, singleCharge = false) {
    const c = s.crew.find((person) => person.id === crewId);
    if (fireHeroLevel(c) >= 1 && !singleCharge) return startFireHero(s, crewId, incidentId);
    if (!c || !c.item || c.item.type !== 'extinguisher') return { ok: false, msg: 'Pick up a fire extinguisher first.' };
    if (s.over || s.won || s.dayEnded || c.exhausted ||
        ['dead', 'hidden', 'down', 'hospital', 'sleeping'].includes(c.state)) return { ok: false, msg: 'That staff member is unavailable.' };
    const fires = s.incidents.filter((inc) => inc.type === 'fire' && (incidentId === undefined || inc.id === incidentId));
    fires.sort((a, b) => Math.abs(a.floor - c.floor) - Math.abs(b.floor - c.floor) || Math.abs(a.x - c.x) - Math.abs(b.x - c.x));
    let fire = fires[0];
    if (!fire) return { ok: false, msg: 'No fire to extinguish.' };
    if (fire.floor === c.floor) fire = firstBlockingFire(s, c, fire.x) || fire;
    releaseCrewService(s, c, c.task);
    commandCrew(s, c.id, fire.floor, fireAttackX(c, fire), { type: 'use', inc: fire.id });
    return { ok: true, msg: 'Approaching the fire from foam-spraying distance.' };
  }

  function burnVictim(s, ref) {
    if (!ref) return null;
    return (ref.kind === 'person' ? s.people : ref.kind === 'alien' ? s.invasion?.aliens :
      ref.kind === 'incident' ? s.incidents : ref.kind === 'crew' ? s.crew :
        ref.kind === 'patrol' ? s.invasion?.patrol?.members : [])?.find((a) => a.id === ref.id) || null;
  }

  function fireCasualties(s) {
    return s.people.filter((p) => !p.blastDead && !p.escortedBy && !heldHostage(s, p.id) &&
      !['riding', 'trapped', 'stairs', 'done'].includes(p.state))
      .map((actor) => ({ actor, ref: { kind: 'person', id: actor.id } }))
      .concat((s.invasion?.aliens || []).filter((a) => aliveAlien(a) && !a.heldBy && !a.inBin && !a.shaftDrop &&
        a.lift?.phase !== 'riding' && !['drop', 'surrender'].includes(a.mode))
        .map((actor) => ({ actor, ref: { kind: 'alien', id: actor.id } })))
      .concat(s.incidents.filter((inc) => FIRE_NPCS.includes(inc.type) && !inc.hidden && !inc.escortedBy &&
        !inc.detained && inc.lift?.phase !== 'riding' && !(inc.mode === 'stairs' && inc.stairsT > 0))
        .map((actor) => ({ actor, ref: { kind: 'incident', id: actor.id } })))
      .concat(s.crew.filter((c) => !c.escortedBy && !['dead', 'hidden', 'hospital', 'riding', 'stairs', 'sleeping', 'trapped'].includes(c.state) &&
        !heldHostage(s, c.id)).map((actor) => ({ actor, ref: { kind: 'crew', id: actor.id } })))
      .concat((s.invasion?.patrol?.members || []).filter((m) => m.state === 'active' && !m.aboard &&
        !m.draggedBy && m.lift?.phase !== 'riding').map((actor) => ({ actor, ref: { kind: 'patrol', id: actor.id } })));
  }

  function burnName(actor) {
    return actor.name || ALIEN_NAMES[actor.type] || C.INCIDENTS[actor.type]?.name || 'Casualty';
  }

  function burnHealth(actor) {
    if (actor.role) return crewMax(actor);
    if (actor.rank) return actor.maxHp;
    return C.PERSON_KINDS[actor.kind] ? (actor.scorecarder ? 45 : 100) :
      SHOOTABLE_NPC_HP[actor.type] || (actor.type === 'grumpol' ? 200 : actor.type === 'peselosaurus' ? 120 : actor.type === 'raperozaurus' ? T.raperozaurusHp : actor.type === 'doodlosaur' ? T.curiousHp :
        actor.type === 'perveesaurus' ? T.perveesaurusHp : actor.type === 'suckodoodler' ? 70 :
          Object.hasOwn(ALIEN_NAMES, actor.type) ? T.alienHp : 100);
  }

  function damageBurnVictim(actor, amount) {
    actor.hp = Math.max(0, (actor.hp ?? burnHealth(actor)) - amount);
    if (actor.hp < 1e-7) actor.hp = 0;
  }

  function igniteActor(s, kind, id) {
    const ref = { kind, id };
    const match = fireCasualties(s).find((entry) => entry.ref.kind === kind && entry.ref.id === id);
    if (!match) return null;
    const a = match.actor;
    const existing = s.incidents.find((inc) => inc.type === 'burning' && inc.burnVictim.kind === kind && inc.burnVictim.id === id);
    if (existing) return existing;
    if (s.lovers?.ids.includes(id)) releaseLovers(s);
    a.hp = a.hp ?? burnHealth(a);
    a.burning = true;
    a.burned = true;
    delete a.terror;
    a.seat = null;
    a.socialRemaining = 0;
    a.frozenBy = null;
    a.freezeT = 0;
    if (kind === 'person') {
      a.dining = null;
      delete a.ratFleeT;
      delete a.ratFleeX;
    }
    if (kind === 'alien') {
      releaseHostages(s, a, 'freed');
      a.beam = null;
      delete a.pervConversation;
    }
    if (kind === 'crew' && fireHeroLevel(a) < 4) {
      releaseCrewService(s, a, a.task);
      clearCrewGoal(a);
      a.goalQueue = [];
      a.follow = null;
      delete a.fireJob;
    }
    const inc = addIncident(s, 'burning', a.floor, a.x, {
      burnVictim: ref, victim: burnName(a), panicX: clamp(a.x + (rnd(s) < 0.5 ? -70 : 70), 4, C.WORLD_W - 4),
      contactT: 0, spreadT: 0, rollElapsed: 0,
    });
    emit(s, 'alarm', inc.victim + ' is on fire! Use an extinguisher or call the Fire Brigade.', { floor: a.floor, x: a.x });
    return inc;
  }

  function burnInjury(s, a, ref) {
    let injury = s.incidents.find((inc) => inc.type === 'injury' &&
      (inc.id === a.burnInjury || ref.kind === 'person' && inc.personVictim === a.id ||
        ref.kind === 'crew' && inc.crewVictim === a.id));
    const severity = a.hp <= 0 ? 'serious' : a.hp < burnHealth(a) * 0.7 ? 'medium' : 'light';
    if (!injury) {
      injury = addIncident(s, 'injury', a.floor, a.x, {
        severity, victim: burnName(a) + ' (burns)', burnVictim: { ...ref },
        ...(ref.kind === 'person' ? { personVictim: a.id } : {}),
        ...(ref.kind === 'crew' ? { crewVictim: a.id } : {}),
      });
    } else {
      injury.burnVictim = { ...ref };
      if (severity === 'medium' && injurySeverity(injury) === 'light') injury.severity = 'medium';
      if (severity === 'serious') {
        injury.severity = 'serious';
        injury.stabilized = false;
        injury.timer = C.INCIDENTS.injury.deadline;
        injury.progress = 0;
      }
    }
    if (a.burning && severity === 'serious') injury.timer = Math.min(injury.timer, T.burningDeathSeconds);
    a.burnInjury = injury.id;
    if (ref.kind === 'person') {
      delete a.knockoutT;
      delete a.knockoutState;
      delete a.knockoutCause;
      a.state = 'injured';
      a.injury = injury.id;
    } else if (ref.kind === 'alien' && a.state !== 'ko') {
      knockOutAlien(s, a, burnName(a) + ' collapsed from burns. Send medical help.');
    } else if (ref.kind === 'crew' && a.hp <= 0) {
      releaseCrewService(s, a, a.task);
      clearCrewGoal(a);
      Object.assign(a, { state: 'down', task: null, follow: null, exhausted: false, sleepRemaining: 0, seat: null });
      delete a.fireJob;
    }
    return injury;
  }

  function collapseBurnVictim(s, a, ref) {
    if (a.hp <= 0 && !s.incidents.some((inc) => inc.id === a.burnInjury && injurySeverity(inc) === 'serious')) {
      burnInjury(s, a, ref);
    }
  }

  function extinguishCasualty(s, inc) {
    const a = burnVictim(s, inc.burnVictim);
    if (a) {
      delete a.burning;
      a.burned = false;
      a.fireExposure = 0;
      const injury = burnInjury(s, a, inc.burnVictim);
      if (injury.severity === 'serious') injury.timer = C.INCIDENTS.injury.deadline;
    }
    resolveIncident(s, inc, 'extinguished with foam');
  }

  function clearBurning(s, actor) {
    delete actor.burning;
    actor.burned = false;
    for (const inc of s.incidents.filter((inc) => inc.type === 'burning' && burnVictim(s, inc.burnVictim) === actor)) {
      resolveIncident(s, inc);
    }
  }

  function cleanupBurnCasualties(s) {
    for (const inc of s.incidents.filter((inc) => inc.type === 'burning' || inc.burnVictim)) {
      const a = burnVictim(s, inc.burnVictim);
      if (a && !a.blastDead && !['dead', 'arrested', 'departed', 'hospital'].includes(a.state)) continue;
      if (a) {
        delete a.burning;
        delete a.burnInjury;
      }
      resolveIncident(s, inc);
    }
  }

  function burnCrossingAgents(s, dt, before) {
    const fires = s.incidents.filter((inc) => inc.type === 'fire');
    for (const a of s.crew) {
      if (a.blastDead || heldHostage(s, a.id)) continue;
      const protectedState = a.escortedBy || ['riding', 'trapped', 'stairs', 'dead', 'hidden', 'hospital', 'sleeping', 'done'].includes(a.state);
      const old = before.get(a.id);
      const x0 = old && old.floor === a.floor && !['riding', 'stairs', 'trapped'].includes(old.state) ? old.x : a.x;
      const fire = !protectedState && fires.find((inc) => inc.floor === a.floor &&
        Math.max(x0, a.x) >= inc.x - fireRadius(inc) && Math.min(x0, a.x) <= inc.x + fireRadius(inc));
      if (!fire) {
        a.burned = false;
        continue;
      }
      if (!a.burned) emit(s, 'alarm', a.name + ' crossed the flames! Move away or use foam.');
      a.burned = true;
    }
    const casualties = fireCasualties(s);
    for (const { actor: a, ref } of casualties) {
      if (a.fireRollT > 0) a.fireRollT = Math.max(0, a.fireRollT - dt);
      const old = before.get(a.id);
      const x0 = old && old.floor === a.floor && !['riding', 'stairs', 'trapped'].includes(old.state) ? old.x : a.x;
      const exposed = fires.some((fire) => fire.floor === a.floor &&
        Math.max(x0, a.x) >= fire.x - fireRadius(fire) && Math.min(x0, a.x) <= fire.x + fireRadius(fire));
      a.burned = exposed || !!a.burning;
      if (exposed) {
        a.fireExposure = Math.min(5, (a.fireExposure || 0) + dt);
        const damage = a.role || a.rank ? T.fireCrewDamagePerSecond : T.fireNpcDamagePerSecond;
        damageBurnVictim(a, damage * dt);
        if (a.role) a.hurt = 1;
        if (!a.burning && rnd(s) < 1 - Math.exp(-T.fireIgnitionRate * dt)) igniteActor(s, ref.kind, a.id);
        if (C.PERSON_KINDS[a.kind]?.animal && a.hp <= 0) killAnimal(s, a);
        else collapseBurnVictim(s, a, ref);
      } else if (!a.burning && a.fireExposure > 0) {
        a.fireExposure = 0;
        if (!C.PERSON_KINDS[a.kind]?.animal) burnInjury(s, a, ref);
      }
    }
    for (const inc of s.incidents.filter((inc) => inc.type === 'burning')) {
      const a = burnVictim(s, inc.burnVictim);
      if (!a || a.blastDead || ['dead', 'arrested', 'departed', 'hospital'].includes(a.state)) {
        if (a) delete a.burning;
        resolveIncident(s, inc);
        continue;
      }
      const exposed = fires.some((fire) => fire.floor === a.floor && Math.abs(a.x - fire.x) <= fireRadius(fire));
      if (!exposed) damageBurnVictim(a, T.burningDamagePerSecond * dt);
      if (C.PERSON_KINDS[a.kind]?.animal && a.hp <= 0) {
        clearBurning(s, a);
        killAnimal(s, a);
        continue;
      }
      collapseBurnVictim(s, a, inc.burnVictim);
      const hero = fireHeroLevel(a);
      if (hero >= 2 && a.hp > 0 && a.state !== 'knockedOut' && a.state !== 'ko') {
        inc.rollElapsed = (inc.rollElapsed || 0) + dt;
        if (inc.rollElapsed >= 3 - 1e-7) {
          inc.rollElapsed = 0;
          a.fireRollT = 0.6;
          if (rnd(s) < [0, 0, 0.2, 0.4, 0.65][hero]) {
            extinguishCasualty(s, inc);
            continue;
          }
        }
      }
      const foamed = s.crew.some((c) => c.item?.type === 'extinguisher' && c.state === 'idle' &&
        c.goal?.intent?.type === 'use' && c.goal.intent.inc === inc.id && c.goal.intent.progress !== undefined &&
        c.floor === a.floor && Math.abs(c.x - a.x) <= 64) ||
        s.responders.some((r) => r.kind === 'firebrigade' && r.inc === inc.id && r.phase === 'work' &&
          r.floor === a.floor && Math.abs(r.x - a.x) <= 64);
      if (hero < 4 && a.hp > 0 && !a.burnInjury && a.state !== 'knockedOut' && a.state !== 'ko' &&
          !(a.knockoutT > 0) && !foamed) {
        if (walk(a, inc.panicX, T.walkSpeed * 1.8, dt, s)) {
          inc.panicX = clamp(a.x + (a.x < C.WORLD_W / 2 ? 80 : -80), 4, C.WORLD_W - 4);
        }
      }
      inc.floor = a.floor;
      inc.x = a.x;
      inc.contactT += dt;
      if (inc.contactT >= T.burningContactSeconds - 1e-7) {
        inc.contactT = 0;
        for (const other of casualties) {
          const b = other.actor;
          if (b === a || b.blastDead || b.floor !== a.floor || Math.abs(b.x - a.x) > 12) continue;
          damageBurnVictim(b, T.burningDamagePerSecond);
          if (rnd(s) < 0.25) igniteActor(s, other.ref.kind, b.id);
          if (C.PERSON_KINDS[b.kind]?.animal && b.hp <= 0) {
            clearBurning(s, b);
            killAnimal(s, b);
          } else collapseBurnVictim(s, b, other.ref);
        }
      }
      inc.spreadT += dt;
      if (inc.spreadT >= T.burningSpreadSeconds - 1e-7) {
        inc.spreadT = 0;
        if (rnd(s) < 0.35 && !s.incidents.some((fire) => fire.type === 'fire' &&
            fire.floor === a.floor && Math.abs(fire.x - a.x) < 48)) {
          addIncident(s, 'fire', a.floor, clamp(Math.round(a.x / 24) * 24, 4, C.WORLD_W - 4),
            { source: 'burning', cause: 'A burning casualty ignited the floor.' });
        }
      }
    }
  }

  // Where a chaser should head: a target inside an elevator is met at its exit floor by that shaft.
  function chaseSpot(s, target) {
    if (!target) return null;
    const bound = ['drunk', 'drugvisitor', 'furious'].includes(target.type) ? s.people.find((p) => p.id === target.person) : null;
    const a = bound || target;
    let e = null;
    let floor;
    if (a.lift?.phase === 'riding') {
      e = elevById(s, a.lift.id);
      floor = a.lift.leg;
    } else if (a.state === 'riding' || a.state === 'trapped') {
      e = s.elevators.find((lift) => lift.riders.includes(a.id));
      floor = a.role ? a.liftTarget : a.leg;
    }
    if (!e) return { floor: target.floor, x: target.x, riding: false };
    if (e.broken || a.state === 'trapped' || !Number.isFinite(floor)) floor = Math.round(e.pos);
    return { floor, x: doorX(e.idx), riding: true };
  }

  function steerChase(s, c, spot) {
    const floorChanged = c.goal.floor !== spot.floor;
    c.goal.floor = spot.floor;
    c.goal.x = spot.x;
    if (c.state === 'riding' || c.state === 'stairs') return;
    // idle with a chase goal means the chaser waited at the doors; the target has stepped out
    if (floorChanged || (c.state === 'idle' && !spot.riding)) routeCrew(s, c);
    else if (c.state === 'walk' && c.floor === spot.floor) c.wx = spot.x;
  }

  // Arrived while the target rides: wait at its exit doors (or head there) instead of dropping the order.
  function awaitRidingTarget(s, c, g, target) {
    const spot = chaseSpot(s, target);
    if (!spot?.riding) return false;
    if (c.floor === spot.floor && Math.abs(c.x - spot.x) <= 18) {
      c.goal = g;
      c.state = 'idle';
    } else commandCrew(s, c.id, spot.floor, spot.x, g.intent);
    return true;
  }

  function crewNear(s, inc, radius) {
    if (inc.escortedBy || inc.detained || inc.lift?.phase === 'riding' || chaseSpot(s, inc).riding) return [];
    return s.crew.filter((c) => c.state === 'idle' && !c.terror && !c.exhausted && !c.awaitingOrders &&
      !(c.goal && c.goal.intent && c.goal.intent.type === 'catchAnimal') &&
      !['reviveDaniel', 'reviveChildren'].includes(c.goal?.intent?.type) &&
      !c.goal?.intent?.revival &&
      !(c.goal?.intent?.type === 'use' && c.item?.type === 'extinguisher') &&
      !(c.goal && c.goal.intent && c.goal.intent.type === 'restockDispenser') &&
      c.floor === inc.floor && Math.abs(c.x - inc.x) <= radius);
  }

  function securityWorkers(s, inc) {
    if (inc.mode === 'stairs') return [];
    return crewNear(s, inc, 18).filter((c) => c.role === 'security' && canHelp(c, inc));
  }

  function danielWorkers(s, inc) {
    if (inc.mode === 'stairs') return [];
    return crewNear(s, inc, 18).filter((c) =>
      (c.role === 'security' || (c.role === 'manager' && c.follow === inc.id)) && canHelp(c, inc));
  }

  function battleWorkers(s, inc) {
    if (!SECURITY_TARGETS.includes(inc.type) || inc.escortedBy || inc.detained || inc.knockoutT > 0) return [];
    return inc.type === 'daniel' ? danielWorkers(s, inc) : securityWorkers(s, inc);
  }

  function trySpawnDaniel(s) {
    if (s.casualties.some((entry) => entry.specialType === 'daniel') ||
        s.danielMilestone >= Math.floor(s.shp / T.danielMilestone) || s.incidents.some((inc) => inc.type === 'daniel')) return;
    s.danielMilestone++;
    addIncident(s, 'daniel', 0, 30);
    emit(s, 'alarm', 'Daniel S. arrived at the ' + s.danielMilestone * T.danielMilestone + ' SHP milestone.');
  }

  const CALM_ROOST_FLOOR = -1;

  function calmGhost(s, inc) {
    Object.assign(inc, {
      calmT: T.ghostCalmSeconds, calmStepT: 0, calmFrom: { floor: inc.floor, x: inc.x, hidden: !!inc.hidden },
      hidden: false, progress: 0,
    });
    if (inc.basement) Object.assign(inc, { mode: 'idle', moveT: 30 });
    clearIncidentAssignments(s, inc);
    s.people.forEach((p) => {
      if (p.frozenBy === inc.id) Object.assign(p, { frozenBy: null, freezeT: 0, scared: 0 });
    });
    positiveTask(s, 1);
    emit(s, 'good', '🕊️ The ' + C.GHOST_TIERS[inc.tier].name + ' calmed down for ' + Math.round(T.ghostCalmSeconds / 60) +
      ' minutes and drifts to B1. Catch it with a Ghost Trap or the Spectral Crew.', { floor: inc.floor, x: inc.x });
  }

  function calmingTarget(s, intent) {
    if (intent.kind === 'ghost') {
      return s.incidents.find((inc) => inc.id === intent.id && inc.type === 'ghost' &&
        !inc.hidden && !inc.detained && !inc.escortedBy && !(inc.calmT > 0) && !(inc.knockoutT > 0));
    }
    if (intent.kind !== 'person') return null;
    return s.people.find((p) => p.id === intent.id && p.state === 'waiting' && !p.frozenBy &&
      !p.escortedBy && !p.abandoned && !C.PERSON_KINDS[p.kind]?.animal &&
      ((p.disappointments || 0) > 0 || p.mood < 50 || p.patience <= 20));
  }

  function canCalm(c, kind) {
    return c.role === 'manager' || (kind === 'person' &&
      (c.role === 'medic' && c.level >= 6 ||
        c.role === 'security' && c.level >= crewLevelCap(c) && c.bonusLevels >= 2));
  }

  function calmPassenger(s, c, intent) {
    const target = calmingTarget(s, intent);
    if (s.over || s.won || s.dayEnded || !canCalm(c, intent.kind) || c.hp <= 0 || !target ||
        target.floor !== c.floor || Math.abs(target.x - c.x) > 18) {
      emit(s, 'info', 'The calming target is no longer available.');
      return false;
    }
    const manager = c.role === 'manager';
    if (manager ? s.money < T.managerCalmCost : c.stamina < T.staffCalmStamina) {
      emit(s, 'info', manager ? 'Calming requires $10.' : 'Calming requires 10 stamina.');
      return false;
    }
    if (manager) s.money -= T.managerCalmCost;
    else c.stamina -= T.staffCalmStamina;
    if (manager && rnd(s) < T.managerSlapChance) {
      c.hp = Math.max(0, c.hp - 3);
      c.hurt = Math.max(c.hurt || 0, 0.8);
      emit(s, 'slap', null, { floor: c.floor, x: target.x, targetX: c.x, crew: c.id });
      emit(s, 'alarm', c.name + ' was slapped while calming: -3 HP. No XP earned.', { floor: c.floor, x: c.x });
      return false;
    }
    emit(s, c.role === 'security' ? 'slap' : 'calming', null,
      { floor: c.floor, x: c.x, targetX: target.x, person: intent.kind === 'person' ? target.id : null });
    if (intent.kind === 'ghost') calmGhost(s, target);
    else {
      Object.assign(target, { mood: 100, patience: 100, disappointments: 0, furious: false });
      const inc = s.incidents.find((incident) => incident.type === 'furious' && incident.person === target.id);
      if (inc) {
        clearIncidentAssignments(s, inc);
        s.incidents.splice(s.incidents.indexOf(inc), 1);
      }
    }
    if (intent.kind !== 'ghost') positiveTask(s, 1);
    awardCrewXp(s, c, T.managerCalmXp);
    emit(s, 'good', c.name + ' successfully calmed ' +
      (intent.kind === 'ghost' ? C.GHOST_TIERS[target.tier].name : target.name) + ': +3 XP.', { floor: c.floor, x: c.x });
    emit(s, 'float', '+3 XP', { floor: c.floor, x: c.x, color: '#a7f9cc', crossover: true });
    return true;
  }

  function updateCalmedGhost(s, inc, dt) {
    inc.calmT = Math.max(0, inc.calmT - dt);
    if (inc.calmT < 1e-7) {
      const from = inc.calmFrom;
      delete inc.calmT;
      delete inc.calmStepT;
      delete inc.calmFrom;
      Object.assign(inc, { floor: from.floor, x: from.x, home: from.x, phase: 0, seenCrew: [] });
      if (inc.basement) Object.assign(inc, { hidden: from.hidden, mode: from.hidden ? 'hidden' : 'idle', moveT: 3 });
      emit(s, 'alarm', '👻 The calmed ' + C.GHOST_TIERS[inc.tier].name + ' is roaming again!', { floor: inc.floor, x: inc.x });
      return;
    }
    const roostX = doorX(1);
    if (inc.floor !== CALM_ROOST_FLOOR) {
      inc.calmStepT += dt;
      while (inc.calmStepT >= T.ghostFloatSeconds && inc.floor !== CALM_ROOST_FLOOR) {
        inc.calmStepT -= T.ghostFloatSeconds;
        inc.floor += Math.sign(CALM_ROOST_FLOOR - inc.floor);
      }
    }
    walk(inc, roostX, T.walkSpeed, dt, s);
  }

  function trySpawnMarauder(s) {
    const milestone = Math.floor(s.shp / T.marauderMilestone);
    if (s.marauderMilestone >= milestone) return;
    s.marauderMilestone = milestone;
    if (rnd(s) >= T.marauderChance || s.incidents.some((inc) => inc.type === 'marauder')) return;
    addIncident(s, 'marauder', 0, 30, { targetFloor: 4, targetX: STAIRS_CX });
    emit(s, 'alarm', 'A Mammoth Marauder arrived at the ' + milestone * T.marauderMilestone + ' SHP milestone.');
  }

  function updateDaniel(s, inc, dt) {
    if (inc.age >= T.danielVisitSeconds - 1e-7) {
      resolveIncident(s, inc, 'left after three minutes');
      return;
    }
    const nearby = (other) => other && inc.mode !== 'stairs' && other.floor === inc.floor && Math.abs(other.x - inc.x) <= 14;
    inc.seenPeople = inc.seenPeople.filter((id) => {
      const p = s.people.find((person) => person.id === id);
      return nearby(p) && !['riding', 'trapped', 'stairs'].includes(p.state);
    });
    inc.seenCrew = inc.seenCrew.filter((id) => {
      const c = s.crew.find((person) => person.id === id);
      return nearby(c) && !['hidden', 'riding', 'stairs', 'hospital', 'dead', 'down'].includes(c.state);
    });
    inc.seenSpecial = inc.seenSpecial.filter((id) => {
      const other = s.incidents.find((incident) => incident.id === id);
      return nearby(other) && other.mode !== 'stairs' && other.lift?.phase !== 'riding';
    });
    const members = s.invasion?.patrol?.members || [];
    inc.seenPatrol = (inc.seenPatrol || []).filter((id) =>
      members.some((member) => member.id === id && member.state === 'active' && !member.aboard &&
        !member.lift && nearby(member)));
    if (inc.highFiveT > 0) inc.highFiveT = Math.max(0, inc.highFiveT - dt);
    if (inc.strikeT > 0) inc.strikeT = Math.max(0, inc.strikeT - dt);
    if (inc.mode === 'stairs') {
      inc.stairsT += dt;
      if (inc.stairsT >= T.stairsSecondsPerFloor) {
        inc.stairsT = 0;
        inc.floor += Math.sign(inc.targetFloor - inc.floor);
      }
      if (inc.floor === inc.targetFloor) {
        inc.mode = 'roaming';
        inc.targetX = wingX(s);
      }
      return;
    }
    const friend = members.find((member) => member.state === 'active' && member.hp > 0 && !member.aboard &&
      !member.lift && !member.firing && !member.order && !(member.eatT > 0) &&
      nearby(member) && !inc.seenPatrol.includes(member.id));
    if (friend && !s.invasion.patrol.finale) {
      inc.seenPatrol.push(friend.id);
      inc.highFiveT = friend.highFiveT = 0.8;
      inc.highFiveFace = Math.sign(friend.x - inc.x) || inc.face || 1;
      friend.highFiveFace = -inc.highFiveFace;
      emit(s, 'good', 'Daniel S. and ' + friend.name + ' exchange a high five.', { floor: inc.floor, x: inc.x });
    }
    for (const ghost of s.incidents) {
      if (ghost.type !== 'ghost' || ghost.hidden || ghost.knockoutT > 0 || ghost.calmT > 0 ||
          !nearby(ghost) || inc.seenSpecial.includes(ghost.id)) continue;
      inc.seenSpecial.push(ghost.id);
      if (rnd(s) < T.danielGhostFleeChance) {
        emit(s, 'alarm', 'A ghost scared Daniel S. out of the building!');
        resolveIncident(s, inc, 'fled after seeing a ghost');
        return;
      }
      ghost.knockoutT = T.danielGhostKnockoutSeconds;
      ghost.progress = 0;
      inc.strikeT = 0.8;
      inc.strikeFace = Math.sign(ghost.x - inc.x) || inc.face || 1;
      clearIncidentAssignments(s, ghost);
      s.people.forEach((p) => {
        if (p.frozenBy === ghost.id) {
          p.frozenBy = null;
          p.freezeT = 0;
          p.scared = 0;
        }
      });
      emit(s, 'alarm', ghost.tier <= 2 ?
        'Daniel S. knocked out a ghost with a flying scissor elbow strike! Send a janitor to sweep it away.' :
        'Daniel S. knocked out a powerful ghost with a flying scissor elbow strike! It cannot be swept away.');
    }
    if (danielWorkers(s, inc).length) return;
    const lovers = s.lovers ? s.lovers.ids.slice() : [];
    for (const p of s.people) {
      const special = ['ceo', 'bigot', 'drunk', 'drugvisitor'].includes(p.kind) || lovers.includes(p.id);
      if (p.escortedBy || (!special && !['regular', 'staff', 'claustro'].includes(p.kind)) || p.abandoned || p.frozenBy ||
          !['walkIn', 'waiting', 'walkOut', 'chatting', 'walkToSeat', 'sitting', 'visitorSpot', 'loverWalk', 'loverWait'].includes(p.state) ||
          p.floor !== inc.floor || Math.abs(p.x - inc.x) > 14 || inc.seenPeople.includes(p.id)) continue;
      inc.seenPeople.push(p.id);
      if (rnd(s) >= (special ? T.danielSpecialChance : T.danielInjuryChance)) continue;
      inc.strikeT = 0.8;
      inc.strikeFace = Math.sign(p.x - inc.x) || inc.face || 1;
      if (special) {
        if (s.lovers?.ids.includes(p.id)) releaseLovers(s);
        if (['chatting', 'walkToSeat'].includes(p.state)) {
          p.seat = null;
          p.socialRemaining = 0;
          p.state = 'walkOut';
          p.tx = roomDoorX(s);
        }
        p.knockoutState = p.state;
        p.knockoutT = T.danielKnockoutSeconds;
        p.state = 'knockedOut';
        emit(s, 'alarm', 'Daniel S. knocked out ' + p.name + ' in a clash. They will recover shortly.');
        continue;
      }
      const strike = rnd(s) < 0.5 ? 'elbow strike' : 'groin kick';
      const severity = rnd(s) < 0.5 ? 'light' : 'medium';
      p.seat = null;
      p.socialRemaining = 0;
      p.frozenBy = null;
      p.freezeT = 0;
      const injury = addIncident(s, 'injury', p.floor, p.x, {
        severity, personVictim: p.id, victim: p.name, danielKnockoutT: T.danielKnockoutSeconds,
      });
      p.state = 'injured';
      p.injury = injury.id;
      emit(s, 'alarm', 'Daniel S. knocked out ' + p.name + ' with a ' + strike + '. Send medical help.');
    }
    for (const other of s.incidents.slice()) {
      if (other.escortedBy || other.detained || other.lift?.phase === 'riding' || !DANIEL_SPECIAL_INCIDENTS.includes(other.type) || other.mode === 'stairs' || other.knockoutT > 0 ||
          other.hidden || other.floor !== inc.floor || Math.abs(other.x - inc.x) > 14 || inc.seenSpecial.includes(other.id)) continue;
      inc.seenSpecial.push(other.id);
      if (rnd(s) >= T.danielSpecialChance) continue;
      other.knockoutT = T.danielKnockoutSeconds;
      if (other.type === 'grinch') dropGrinchPresents(s, other);
      inc.strikeT = 0.8;
      inc.strikeFace = Math.sign(other.x - inc.x) || inc.face || 1;
      clearIncidentAssignments(s, other);
      emit(s, 'alarm', 'Daniel S. knocked out ' + C.INCIDENTS[other.type].name + ' in a clash. They will recover shortly.');
    }
    for (const c of s.crew) {
      if (['manager', 'security'].includes(c.role) || c.hp <= 0 || c.exhausted ||
          !['idle', 'walk', 'waitLift', 'chatting', 'seated', 'meal'].includes(c.state) ||
          c.floor !== inc.floor || Math.abs(c.x - inc.x) > 14 || inc.seenCrew.includes(c.id)) continue;
      inc.seenCrew.push(c.id);
      c.stamina *= 0.5;
      releaseCrewService(s, c, c.task);
      c.task = null;
      c.patrol = false;
      c.animalWatch = false;
      c.careFloor = null;
      commandCrew(s, c.id, C.STAFF_HIDEOUT_FLOOR, C.STAFF_HIDEOUT_X, { type: 'hide' });
      emit(s, 'alarm', c.name + ' lost half their stamina to Daniel S. and fled to the staff hideout.');
    }
    if (walk(inc, inc.targetX, T.walkSpeed * 0.8, dt, s)) {
      if (inc.floor !== inc.targetFloor) inc.mode = 'stairs';
      else {
        inc.targetFloor = clamp(inc.floor + pick(s, [-3, -2, -1, 1, 2, 3]), 0, C.FLOORS - 1);
        if (inc.targetFloor === 1) inc.targetFloor = 2;
        inc.targetX = STAIRS_CX;
      }
    }
  }

  function trySpawnHarassers(s) {
    if (s.day % 2 !== 0) return;
    if (!s.bullySchedule || s.bullySchedule.day !== s.day) {
      const scheduleRng = { seed: (s.seed ^ Math.imul(s.day, 0x9e3779b9)) >>> 0 };
      const choice = rnd(scheduleRng);
      s.bullySchedule = { day: s.day, arrival: rint(scheduleRng, 0, 180), departure: rint(scheduleRng, 480, 780),
        visitors: choice < 0.25 ? ['blobfish'] : choice < 0.5 ? ['dick'] : BULLY_PAIR.slice(),
        arrived: s.minutes >= 180 };
    }
    const visit = s.bullySchedule;
    if (visit.arrived || s.minutes < visit.arrival) return;
    visit.arrived = true;
    const arrivals = visit.visitors.filter((type) => !s.incidents.some((inc) => inc.type === type) &&
      !s.casualties.some((entry) => entry.specialType === type));
    if (arrivals.length === 2) unlockAchievement(s, 'event:bullies');
    for (const type of arrivals) {
      const inc = addIncident(s, type, 0, type === 'blobfish' ? 30 : 54, { departureMinute: visit.departure });
      emit(s, 'alarm', C.INCIDENTS[type].name + ' arrived for a visit.', { floor: inc.floor, x: inc.x });
    }
    const companionRng = { seed: (s.seed ^ Math.imul(s.day, 0x85ebca6b)) >>> 0 };
    if (arrivals.length && rnd(companionRng) < 0.25) spawnPorkheadVisit(s);
  }

  function trySpawnDogInvasion(s) {
    if (s.dogInvasionSpawned || s.shp < T.dogInvasionShp) return;
    s.dogInvasionSpawned = true;
    unlockAchievement(s, 'event:dogs');
    const breeds = Object.keys(C.DOG_BREEDS);
    for (let i = 0; i < T.dogInvasionCount; i++) {
      const dog = spawnPerson(s, 0, rint(s, 2, C.FLOORS - 1), 'dog');
      dog.breed = breeds[i % breeds.length];
      dog.x = i % 2 ? 10 : C.WORLD_W - 12;
      dog.invasionEntry = i % 2 ? 100 : C.WORLD_W - 102;
      dog.invasionDelay = Math.floor(i / 2) * 0.4;
      dog.state = 'walkIn';
    }
    emit(s, 'alarm', 'Doggie invasion! 20 dogs have entered the building at 4,000 total SHP.', { floor: 0, x: HALL_X });
  }

  function trySpawnBirdInvasion(s) {
    if (s.birdInvasionSpawned || s.shp < T.birdInvasionShp) return;
    s.birdInvasionSpawned = true;
    unlockAchievement(s, 'event:birds');
    const kinds = ['chicken', 'duck', 'goose'];
    for (let i = 0; i < T.birdInvasionCount; i++) {
      const bird = spawnPerson(s, 0, rint(s, 2, C.FLOORS - 1), kinds[i % kinds.length]);
      bird.x = i % 2 ? 10 : C.WORLD_W - 12;
      bird.invasionEntry = i % 2 ? 100 : C.WORLD_W - 102;
      bird.invasionDelay = Math.floor(i / 2) * 0.4;
      bird.state = 'walkIn';
    }
    emit(s, 'alarm', 'Bird invasion! Chickens, ducks and geese entered at 5,000 total SHP.', { floor: 0, x: HALL_X });
  }

  function trySpawnHolidayVisitors(s) {
    if (s.holidayRollDay === s.day) return;
    s.holidayRollDay = s.day;
    if (rnd(s) < 0.5 && !s.casualties.some((entry) => entry.specialType === 'santa') && !s.incidents.some((inc) => inc.type === 'santa')) {
      addIncident(s, 'santa', 0, 30);
      emit(s, 'alarm', 'Big fat drunken Santa entered the building, somebody call security. Call Police or KO if available.',
        { floor: 0, x: 30 });
    }
    if (rnd(s) < 0.5 && !s.casualties.some((entry) => entry.specialType === 'grinch') && !s.incidents.some((inc) => inc.type === 'grinch')) {
      addIncident(s, 'grinch', 0, 364);
      emit(s, 'alarm', 'The Grinch ran in to steal presents! Call police or send security.', { floor: 0, x: 364 });
    }
  }

  function trySpawnPorkhead(s) {
    if (s.porkArrivalDay !== s.day && (s.day === 1 || s.minutes >= (9 - T.shiftStartHour) * 60)) {
      s.porkArrivalDay = s.day;
      if (s.day === 1 && s.minutes < 60 || s.minutes >= 180 && s.minutes < 240) spawnPorkheadVisit(s);
    }
    if (s.porkLunchDay !== s.day && s.minutes >= (13 - T.shiftStartHour) * 60) {
      s.porkLunchDay = s.day;
      if (s.minutes < (14 - T.shiftStartHour) * 60) spawnPorkheadVisit(s);
    }
  }

  function spawnPorkheadVisit(s) {
    const inc = spawnRandomIncident(s, 'porkhead');
    if (inc) emit(s, 'alarm', 'Porkhead entered the building.', { floor: inc.floor, x: inc.x });
  }

  function porkheadInBuilding(s) {
    return s.casualties.some((entry) => entry.specialType === 'porkhead') ||
      s.incidents.some((inc) => inc.type === 'porkhead' || isPorkCorpse(inc)) ||
      s.bins.some((bin) => bin.porkBag) || s.crew.some((crew) => crew.porkBag) ||
      (s.waste.porkBags || 0) > 0 || (s.waste.porkQueued || 0) > 0;
  }

  function updateSantaMeal(s, inc, dt) {
    const now = (s.day - 1) * T.shiftMinutes + s.minutes;
    if (!inc.santaMeal) {
      inc.santaMeal = { phase: 'waiting', nextDue: now + 180, nextRandom: now + 60,
        timer: 0, floor: C.CANTEEN.floor, x: C.CANTEEN.x, seed: (s.seed ^ inc.id) | 0 };
    }
    const meal = inc.santaMeal;
    if (meal.phase === 'waiting') {
      let randomVisit = false;
      while (now >= meal.nextRandom) {
        meal.nextRandom += 60;
        if (rnd(meal) < 0.15) randomVisit = true;
      }
      const scheduled = now >= meal.nextDue;
      if ((!scheduled && !randomVisit) || inc.santaWcT > 0 || inc.anticT > 0 || inc.binVisit ||
          inc.mode === 'stairs') return false;
      while (meal.nextDue <= now) meal.nextDue += 180;
      meal.phase = 'travel';
      meal.floor = inc.floor;
      meal.x = meal.floor === C.CANTEEN.floor ? pick(meal, [43, C.CANTEEN.x]) : inc.x;
      inc.target = null;
      inc.harassT = 0;
      emit(s, 'info', 'Drunken Santa is looking for a meal.', { floor: inc.floor, x: inc.x });
    }
    if (meal.phase === 'travel') {
      if (moveHarasserTo(s, inc, meal.floor, meal.x, dt, 0.7)) {
        meal.phase = 'eating';
        meal.timer = canteenMealDuration(s);
        if (meal.floor === C.CANTEEN.floor) requestCanteenSeat(s, inc);
        emit(s, 'info', 'Drunken Santa is eating.', { floor: inc.floor, x: inc.x });
      }
      return true;
    }
    if (meal.phase === 'eating') {
      if (meal.floor === C.CANTEEN.floor && !updateCanteenSeat(s, inc, dt)) return true;
      meal.timer = Math.max(0, meal.timer - dt);
      if (meal.timer <= 1e-7) {
        meal.timer = 0;
        meal.phase = 'waiting';
      }
      return true;
    }
    return false;
  }

  function updateSanta(s, inc, dt) {
    if (inc.pooPotion) {
      updatePooPotion(s, inc, dt, 0.7);
      return;
    }
    inc.strikeT = Math.max(0, inc.strikeT - dt);
    if (inc.shoutT > 0) {
      inc.shoutT = Math.max(0, inc.shoutT - dt);
      if (inc.shoutT < 1e-7) delete inc.shoutT;
    } else if (inc.mode !== 'stairs' && !inc.santaWcT &&
        Math.floor((inc.age + 1e-7) / 45) > Math.floor((inc.age - dt + 1e-7) / 45)) {
      inc.shoutT = 3;
      emit(s, 'alarm', 'Drunken Santa shouts: "HO HO STUPID HO"!', { floor: inc.floor, x: inc.x });
    }
    const remaining = s.furniture.map((tree, index) => ({ tree, index }))
      .filter(({ tree, index }) => tree.kind === 'tree' && !inc.visitedTrees.includes(index));
    if (securityWorkers(s, inc).length) {
      inc.santaWcT = 0;
      inc.antic = null;
      inc.anticT = 0;
      delete inc.binVisit;
      inc.mode = 'roaming';
      inc.harassT = 0;
      if (inc.santaMeal && inc.santaMeal.phase !== 'waiting') {
        inc.santaMeal.phase = 'waiting';
        inc.santaMeal.timer = 0;
      }
      return;
    }
    if (updateSantaMeal(s, inc, dt)) return;
    if (inc.binVisit) {
      inc.mode = 'roaming';
      if (walk(inc, C.BIN_X, T.walkSpeed * 0.7, dt, s)) {
        delete inc.binVisit;
        const bin = s.bins.find((b) => b.floor === inc.floor);
        bin.dirty = true;
        inc.antic = 'binPoo';
        inc.anticT = 3;
        emit(s, 'alarm', 'Drunken Santa used a bin as a toilet! Send a janitor.', { floor: inc.floor, x: bin.x });
      }
      return;
    }
    if (inc.santaWcT > 0) {
      if (toiletJammed(s, inc.floor) || s.incidents.some((other) => other.type === 'fire' && other.floor === inc.floor)) {
        inc.santaWcT = 0;
        return;
      }
      inc.santaWcT = Math.max(0, inc.santaWcT - dt);
      if (inc.santaWcT < 1e-7) {
        inc.santaWcT = 0;
        inc.visitedToilets.push(inc.floor);
        soilToilet(s, inc.floor, true);
        emit(s, 'alarm', 'Drunken Santa left a filthy toilet! Send a janitor.', { floor: inc.floor, x: inc.x });
      }
      return;
    }
    const toilets = toiletLocations(s).filter((toilet) => !inc.visitedToilets.includes(toilet.floor) && toiletAvailable(s, toilet.floor));
    if (inc.mode !== 'stairs') {
      inc.giftT += dt;
      if (inc.giftT >= T.santaGiftSeconds - 1e-7) {
        inc.giftT = 0;
        if (s.reindeerGifts.length < 20) {
          s.reindeerGifts.push({ id: s.nextId++, floor: inc.floor, x: inc.x, money: rint(s, 10, 100), source: 'santa' });
          emit(s, 'good', 'Drunken Santa left a present. The manager can open it!', { floor: inc.floor, x: inc.x });
        }
      }
    }
    if (inc.anticT > 0) {
      inc.anticT = Math.max(0, inc.anticT - dt);
      if (inc.anticT < 1e-7) {
        inc.anticT = 0;
        inc.antic = null;
      }
      return;
    }
    if (inc.mode !== 'stairs') {
      inc.mischiefT += dt;
      if (inc.mischiefT >= T.santaMischiefSeconds - 1e-7) {
        inc.mischiefT = 0;
        if ((!remaining.length && !toilets.length || Math.abs(inc.x - C.BIN_X) <= 10) &&
            s.bins.some((b) => b.floor === inc.floor) && rnd(s) < 0.3) {
          inc.binVisit = true;
          return;
        }
        inc.antic = rnd(s) < 0.5 ? 'pee' : 'vomit';
        inc.anticT = 3;
        addIncident(s, 'mess', inc.floor, inc.x, { kind: 'Santa ' + inc.antic, foul: true });
        spraySanta(s, inc, inc.antic);
        emit(s, 'alarm', inc.antic === 'pee' ? 'Drunken Santa is peeing in the hallway!' : 'Drunken Santa is vomiting in the hallway!',
          { floor: inc.floor, x: inc.x });
        return;
      }
    }
    const ignored = s.people.find((p) => p.id === inc.ignoredVictim);
    if (!ignored || ignored.floor !== inc.floor || Math.abs(ignored.x - inc.x) > 30) inc.ignoredVictim = null;
    const nearby = inc.mode !== 'stairs' && s.people.find((p) => p.id !== inc.ignoredVictim &&
      !C.PERSON_KINDS[p.kind].animal && !p.abandoned && !p.frozenBy && !p.escortedBy &&
      !policeHoldingPerson(s, p) && p.floor === inc.floor && Math.abs(p.x - inc.x) <= 22 &&
      ['walkIn', 'waiting', 'walkOut', 'chatting', 'walkToSeat'].includes(p.state));
    const before = inc.harassed;
    if (nearby || !remaining.length && !toilets.length) {
      if (nearby) inc.target = nearby.id;
      updateHarasser(s, inc, dt);
    } else if (inc.mode === 'stairs') {
      inc.stairsT += dt * 0.7;
      if (inc.stairsT >= T.stairsSecondsPerFloor - 1e-7) {
        inc.stairsT = 0;
        inc.floor += Math.sign(inc.targetFloor - inc.floor);
        if (inc.floor === inc.targetFloor) inc.mode = 'roaming';
      }
    } else {
      inc.mode = 'roaming';
      inc.harassT = 0;
      inc.target = null;
      const available = remaining.filter(({ tree }) => !tree.flight)
        .map(({ tree, index }) => ({ floor: tree.floor, x: tree.x, index, tree: true }))
        .concat(toilets.map((toilet) => ({ floor: toilet.floor, x: toilet.x, tree: false })));
      available.sort((a, b) => Math.abs(a.floor - inc.floor) * C.FLOOR_H + Math.abs(a.x - inc.x) -
        Math.abs(b.floor - inc.floor) * C.FLOOR_H - Math.abs(b.x - inc.x));
      const next = available[0];
      if (next) {
        inc.targetFloor = next.floor;
        inc.targetX = inc.floor === next.floor ? next.x : STAIRS_CX;
        if (walk(inc, inc.targetX, T.walkSpeed * 0.7, dt, s)) {
          if (inc.floor !== next.floor) inc.mode = 'stairs';
          else if (next.tree) {
            inc.visitedTrees.push(next.index);
            s.reindeerGifts.push({ id: s.nextId++, floor: inc.floor, x: next.x,
              money: rint(s, 10, 100), source: 'santa' });
            emit(s, 'good', 'Drunken Santa left a present by a Christmas tree!', { floor: inc.floor, x: next.x });
          } else if (toiletAvailable(s, inc.floor)) inc.santaWcT = C.WC.seconds;
        }
      }
    }
    if (inc.harassed !== before) inc.ignoredVictim = inc.target;
    if (inc.harassed === before || rnd(s) >= T.santaKnockoutChance) return;
    const victim = s.people.find((p) => p.id === inc.target);
    if (!victim || victim.escortedBy || policeHoldingPerson(s, victim)) return;
    if (s.lovers?.ids.includes(victim.id)) releaseLovers(s);
    victim.seat = null;
    victim.socialRemaining = 0;
    if (['chatting', 'walkToSeat'].includes(victim.state)) {
      victim.state = 'walkOut';
      victim.tx = roomDoorX(s);
    }
    victim.knockoutState = victim.state;
    victim.knockoutCause = 'santa';
    victim.knockoutT = T.danielKnockoutSeconds;
    victim.state = 'knockedOut';
    inc.strikeT = 0.8;
    inc.strikeFace = Math.sign(victim.x - inc.x) || inc.face;
    emit(s, 'alarm', 'Drunken Santa knocked out ' + victim.name + ' for 30 seconds!', { floor: victim.floor, x: victim.x });
  }

  const FURIOUS_KINDS = ['regular', 'staff', 'claustro', 'ceo', 'bigot'];
  const FURIOUS_SPECIAL = ['ceo', 'bigot', 'drunk', 'drugvisitor'];
  function makeFurious(s, p) {
    if (p.furious || (p.disappointments || 0) < T.furiousAfter || !FURIOUS_KINDS.includes(p.kind) ||
        s.lovers?.ids.includes(p.id) || p.dining) return null;
    p.furious = true;
    p.mood = 0;
    emit(s, 'alarm', '😡 ' + p.name + ' has been disappointed once too often and is FURIOUS! Send a level-4+ security guard or call the police.',
      { floor: p.floor, x: p.x });
    return addIncident(s, 'furious', p.floor, p.x, { person: p.id, contacts: [] });
  }

  function knockOutPerson(s, p, cause) {
    if (s.lovers?.ids.includes(p.id)) releaseLovers(s);
    p.seat = null;
    p.socialRemaining = 0;
    p.knockoutState = p.state;
    p.knockoutCause = cause;
    p.knockoutT = T.danielKnockoutSeconds;
    p.state = 'knockedOut';
  }

  function scorecarderTarget(s, id) {
    return s.people.find((p) => p.id === id && p.scorecarder && p.hp > 0 && !p.blastDead &&
      !(p.blastKoT > 0) && !p.frozenBy && !p.escortedBy && !p.abandoned && !p.terror &&
      !heldHostage(s, p.id) && !policeHoldingPerson(s, p) &&
      !['injured', 'knockedOut'].includes(p.state) &&
      !(p.state === 'dining' && ['using', 'showering', 'cab', 'potionFall'].includes(p.dining?.phase)));
  }

  // A furious passenger may start a scuffle with anyone they bump into (one roll per contact).
  function furiousTrouble(s, inc, p) {
    const fighting = (a) => ['walkIn', 'waiting', 'walkOut'].includes(a.state) && !a.frozenBy && !a.escortedBy && !a.abandoned && !a.dining;
    if (!fighting(p) || inc.detained || inc.escortedBy || policeHoldingPerson(s, p)) {
      inc.contacts = [];
      return;
    }
    const near = (a) => a.floor === p.floor && Math.abs(a.x - p.x) <= 8;
    const contacts = [];
    for (const q of s.people) {
      if (q !== p && near(q) && fighting(q) && !C.PERSON_KINDS[q.kind]?.animal && (FURIOUS_KINDS.includes(q.kind) || FURIOUS_SPECIAL.includes(q.kind))) {
        contacts.push({ key: 'p' + q.id, kind: FURIOUS_SPECIAL.includes(q.kind) || q.furious ? 'special' : 'regular', who: q });
      }
    }
    for (const c of s.crew) {
      if (near(c) && c.hp > 0 && ['idle', 'walk', 'waitLift'].includes(c.state)) contacts.push({ key: 'c' + c.id, kind: 'staff', who: c });
    }
    for (const r of s.responders) {
      if (near(r) && !['riding', 'stairs'].includes(r.state) && !['arriving', 'departing', 'knockedOut'].includes(r.phase)) {
        contacts.push({ key: 'r' + r.id, kind: 'staff', who: r });
      }
    }
    for (const a of liveAliens(s)) if (a.state === 'active' && near(a)) contacts.push({ key: 'a' + a.id, kind: 'alien', who: a });
    const previous = inc.contacts || [];
    inc.contacts = contacts.map((contact) => contact.key);
    for (const contact of contacts) {
      if (previous.includes(contact.key)) continue;
      if (contact.kind === 'alien') {
        if (rnd(s) >= T.furiousAlienLaserChance) continue;
        alienBeam(s, contact.who, p.x, 0.35);
        p.frozenBy = null;
        const injury = addIncident(s, 'injury', p.floor, p.x, { severity: 'serious', personVictim: p.id, victim: p.name });
        p.state = 'injured';
        p.injury = injury.id;
        emit(s, 'alarm', 'An alien lasered furious ' + p.name + ' into a serious injury!', { floor: p.floor, x: p.x });
        return;
      }
      if (rnd(s) >= T.furiousScuffleChance) continue;
      emit(s, 'scuffle', null, { floor: p.floor, x: (p.x + contact.who.x) / 2 });
      const furiousWins = contact.kind === 'staff' ? false :
        rnd(s) < (contact.kind === 'special' ? T.furiousSpecialWinChance : 0.5);
      if (furiousWins) {
        knockOutPerson(s, contact.who, 'furious');
        shitHappens(s, 5, 'Furious scuffle');
        emit(s, 'alarm', '😡 Furious ' + p.name + ' knocked out ' + contact.who.name + '!', { floor: p.floor, x: p.x });
        continue;
      }
      knockOutPerson(s, p, 'furious');
      emit(s, 'alarm', (contact.who.name || 'A responder') + ' knocked out furious ' + p.name + '!', { floor: p.floor, x: p.x });
      inc.contacts = [];
      return;
    }
  }

  function updateGrinch(s, inc, dt) {
    if (s.cryingChildren.some((children) => children.state === 'scuffling' && children.scuffleGrinch === inc.id)) return;
    if (securityWorkers(s, inc).length) {
      inc.stealT = 0;
      return;
    }
    const treePresents = s.furniture.filter((f) => f.kind === 'present' && !f.stolen);
    if (inc.exiting || (!treePresents.length && !s.reindeerGifts.length)) {
      inc.exiting = true;
      inc.targetFloor = 0;
      inc.fleeT = 0;
      inc.stealT = 0;
      inc.stealTarget = null;
      if (inc.mode === 'stairs') {
        inc.stairsT += dt;
        if (inc.stairsT >= T.stairsSecondsPerFloor - 1e-7) {
          inc.stairsT = 0;
          inc.floor += Math.sign(inc.targetFloor - inc.floor);
          if (inc.floor === 0) inc.mode = 'leaving';
        }
        return;
      }
      inc.mode = 'leaving';
      inc.targetX = inc.floor === 0 ? C.BIN_X - 22 : STAIRS_CX;
      if (walk(inc, inc.targetX, T.walkSpeed * 1.1, dt, s)) {
        if (inc.floor === 0) resolveIncident(s, inc, inc.loot ? 'escaped with the presents' : 'left after finding no presents');
        else inc.mode = 'stairs';
      }
      return;
    }
    if (inc.mode === 'stairs') {
      inc.stairsT += dt;
      if (inc.stairsT >= T.stairsSecondsPerFloor - 1e-7) {
        inc.stairsT = 0;
        inc.floor += Math.sign(inc.targetFloor - inc.floor);
        if (inc.floor === inc.targetFloor) inc.mode = 'roaming';
      }
      return;
    }
    const police = s.responders.find((r) => r.kind === 'police' && r.inc === inc.id &&
      ['travel', 'work'].includes(r.phase) && !['riding', 'stairs', 'waitLift'].includes(r.state) &&
      r.floor === inc.floor && Math.abs(r.x - inc.x) < 90);
    inc.fleeT = Math.max(0, inc.fleeT - dt);
    if (police && inc.fleeT === 0) {
      inc.fleeT = 5;
      inc.mode = 'fleeing';
      inc.targetFloor = clamp(inc.floor + (inc.floor === C.FLOORS - 1 ? -1 : 1), 0, C.FLOORS - 1);
      inc.targetX = police.x < inc.x ? C.WORLD_W - 12 : STAIRS_CX;
      inc.stealT = 0;
      emit(s, 'alarm', 'The Grinch is running from the police!', { floor: inc.floor, x: inc.x });
    }
    if (inc.mode === 'fleeing') {
      if (inc.fleeT === 0) inc.mode = 'roaming';
      else if (walk(inc, inc.targetX, T.walkSpeed * 1.1, dt, s)) {
        inc.targetX = STAIRS_CX;
        if (inc.x === STAIRS_CX && inc.targetFloor !== inc.floor) inc.mode = 'stairs';
      }
      return;
    }
    const presents = treePresents.filter((f) => !f.flight).concat(s.reindeerGifts);
    presents.sort((a, b) => Math.abs(a.floor - inc.floor) * C.FLOOR_H + Math.abs(a.x - inc.x) -
      Math.abs(b.floor - inc.floor) * C.FLOOR_H - Math.abs(b.x - inc.x));
    const present = presents[0];
    if (!present) {
      inc.stealTarget = null;
      inc.stealT = 0;
      inc.mode = 'roaming';
      return;
    }
    const isTreeGift = s.furniture.includes(present);
    const target = isTreeGift ? 'tree:' + s.furniture.indexOf(present) : 'gift:' + present.id;
    if (inc.stealTarget !== target) {
      inc.stealTarget = target;
      inc.stealT = 0;
    }
    inc.targetFloor = present.floor;
    inc.targetX = present.floor === inc.floor ? present.x : STAIRS_CX;
    if (!walk(inc, inc.targetX, T.walkSpeed * 1.1, dt, s)) {
      inc.mode = 'roaming';
      inc.stealT = 0;
      return;
    }
    if (inc.floor !== inc.targetFloor) {
      inc.mode = 'stairs';
      inc.stealT = 0;
      return;
    }
    inc.mode = 'stealing';
    inc.stealT += dt;
    if (inc.stealT < T.grinchStealSeconds - 1e-7) return;
    inc.stealT = 0;
    inc.mode = 'roaming';
    if (isTreeGift) present.stolen = true;
    else s.reindeerGifts.splice(s.reindeerGifts.indexOf(present), 1);
    for (const c of s.crew) {
      const intent = c.goal?.intent;
      if (isTreeGift ? intent?.type === 'openTreeGift' && intent.index === s.furniture.indexOf(present) :
          intent?.type === 'openGift' && intent.id === present.id) clearCrewGoal(c);
    }
    inc.presents.push(isTreeGift ? rint(s, 10, 100) : present.money);
    inc.loot = inc.presents.length;
    inc.stealTarget = null;
    s.cryingChildren.push({ floor: present.floor, x: Math.max(0, present.x - 20), remaining: T.childrenCrySeconds,
      shpT: 0, state: 'chasing', stairsT: 0, stairsDir: 0 });
    shitHappens(s, 5, 'the Grinch stole a Christmas present');
    emit(s, 'alarm', 'The Grinch stole a present! Children are crying on floor ' + floorLabel(present.floor) + '.',
      { floor: present.floor, x: present.x });
  }

  function dropGrinchPresents(s, inc) {
    if (!inc.presents.length) return;
    for (const money of inc.presents) {
      s.reindeerGifts.push({ id: s.nextId++, floor: inc.floor, x: inc.x, money, source: 'recovered' });
    }
    inc.presents = [];
    inc.loot = 0;
    emit(s, 'good', 'The Grinch dropped all his stolen presents!', { floor: inc.floor, x: inc.x });
  }

  function recoverChildren(s, children, medic) {
    children.state = 'crying';
    const id = children.koId;
    delete children.koId;
    delete children.knockoutT;
    for (const worker of s.crew) {
      if (worker.goal?.intent?.type === 'reviveChildren' && worker.goal.intent.id === id) clearCrewGoal(worker);
    }
    if (medic) awardCrewXp(s, medic);
    emit(s, 'good', medic ? medic.name + ' revived the children.' : 'The children recovered from the knockout.',
      { floor: children.floor, x: children.x });
  }

  function updateCryingChildren(s, dt) {
    for (const children of s.cryingChildren) {
      if (children.state === 'knockedOut') {
        children.knockoutT = Math.max(0, children.knockoutT - dt);
        if (children.knockoutT < 1e-7) recoverChildren(s, children);
        continue;
      }
      const active = children.state === 'scuffling' ? dt : Math.min(dt, children.remaining);
      if (children.state !== 'scuffling') children.remaining = Math.max(0, children.remaining - dt);
      children.shpT += active;
      if (children.shpT >= 5 - 1e-7) {
        children.shpT = Math.max(0, children.shpT - 5);
        shitHappens(s, 2, 'children crying over stolen presents');
      }
      if (children.remaining <= 0) continue;
      if (children.state !== 'chasing' && children.state !== 'scuffling') continue;
      const grinch = s.incidents.find((inc) => inc.type === 'grinch' && !inc.escortedBy && !inc.detained);
      if (!grinch || grinch.knockoutT > 0 || policeHolding(s, grinch) ||
          children.state === 'scuffling' && grinch.id !== children.scuffleGrinch) {
        children.state = 'crying';
        delete children.scuffleT;
        delete children.scuffleGrinch;
        delete children.scuffleWin;
        continue;
      }
      if (children.state === 'scuffling') {
        children.scuffleT = Math.max(0, children.scuffleT - dt);
        if (children.scuffleT > 1e-7) continue;
        const wins = children.scuffleWin;
        delete children.scuffleT;
        delete children.scuffleGrinch;
        delete children.scuffleWin;
        if (wins) {
          grinch.knockoutT = T.danielKnockoutSeconds;
          grinch.knockoutCause = 'children';
          grinch.progress = 0;
          clearIncidentAssignments(s, grinch);
          dropGrinchPresents(s, grinch);
          children.state = 'crying';
          emit(s, 'good', 'The children knocked out the Grinch!', { floor: grinch.floor, x: grinch.x });
        } else {
          children.state = 'knockedOut';
          children.koId = s.nextId++;
          children.knockoutT = T.danielKnockoutSeconds;
          emit(s, 'alarm', 'The children knocked themselves out chasing the Grinch!', { floor: children.floor, x: children.x });
        }
        continue;
      }
      if (children.stairsDir) {
        children.stairsT += active;
        if (children.stairsT >= T.stairsSecondsPerFloor - 1e-7) {
          children.floor += children.stairsDir;
          children.stairsT = 0;
          children.stairsDir = 0;
        }
        continue;
      }
      const targetX = children.floor === grinch.floor ? grinch.x : STAIRS_CX;
      if (!walk(children, targetX, T.walkSpeed * 1.5, active, s)) continue;
      if (children.floor !== grinch.floor) {
        children.stairsDir = Math.sign(grinch.floor - children.floor);
        continue;
      }
      if (grinch.mode === 'stairs') continue;
      if (s.cryingChildren.some((other) => other !== children && other.state === 'scuffling' && other.scuffleGrinch === grinch.id)) continue;
      children.state = 'scuffling';
      children.scuffleT = T.childrenScuffleSeconds;
      children.scuffleGrinch = grinch.id;
      children.scuffleWin = rnd(s) < 0.25;
      unlockAchievement(s, 'event:children');
      emit(s, 'alarm', 'The children are scuffling with the Grinch!', { floor: grinch.floor, x: grinch.x });
    }
    s.cryingChildren = s.cryingChildren.filter((children) => children.remaining > 1e-7);
  }

  function harassVictim(s, inc, victim, dt, cab = null) {
    if (inc.mode !== 'harassing' || inc.target !== victim.id) {
      emit(s, 'alarm', C.INCIDENTS[inc.type].name + ' started harassing ' + victim.name + '.',
        { floor: inc.floor, x: inc.x });
    }
    inc.target = victim.id;
    inc.mode = 'harassing';
    inc.harassT += dt;
    if (inc.harassT < T.harassmentSeconds - 1e-7) return;
    inc.harassT = 0;
    inc.harassed++;
    victim.mood = Math.max(0, victim.mood - 15);
    victim.patience = Math.max(0, victim.patience - 8);
    victim.scared = 1;
    shitHappens(s, 3, C.INCIDENTS[inc.type].name + ' is harassing ' + victim.name);
    emit(s, 'alarm', C.INCIDENTS[inc.type].name + ' harassed ' + victim.name + ': -15 mood.',
      { floor: inc.floor, x: inc.x });
    if (inc.type === 'porkhead' && !cab && rnd(s) < 0.1) {
      inc.knockoutT = T.danielKnockoutSeconds;
      inc.knockoutCause = 'victim';
      inc.blastRagT = 0.6;
      inc.face = Math.sign(inc.x - victim.x) || 1;
      inc.progress = 0;
      clearIncidentAssignments(s, inc);
      emit(s, 'slap', null, { floor: inc.floor, x: victim.x, targetX: inc.x });
      emit(s, 'alarm', victim.name + ' slapped and knocked out Porkhead!', { floor: inc.floor, x: inc.x });
      return;
    }
    if (rnd(s) >= 0.2) return;
    victim.vomitT = T.vomitAnimationSeconds;
    if (cab) {
      if (!cab.soiled) {
        cab.soiled = 'vomit';
        dirty(s, cab, 30);
      }
    } else if (!s.incidents.some((other) => other.type === 'mess' && /vomit/.test(other.kind) &&
        other.floor === victim.floor && Math.abs(other.x - victim.x) < 24)) {
      addIncident(s, 'mess', victim.floor, victim.x, { kind: 'vomit', foul: true });
    }
    emit(s, 'alarm', victim.name + ' vomited after being harassed by ' + C.INCIDENTS[inc.type].name +
      '. A janitor is needed.', { floor: victim.floor, x: victim.x });
  }

  function harasserLift(s, inc, destination, dt, speed) {
    if (BULLY_PAIR.includes(inc.type) && !inc.lift && !inc.spread && s.incidents.some((other) => other !== inc &&
        BULLY_PAIR.includes(other.type) && !other.spread && other.floor === inc.floor &&
        Math.abs(other.x - inc.x) <= T.harasserTogetherDistance)) return false;
    if (!inc.lift && !inc.liftCooldown && !fireActive(s) && !s.fireLockdown && !powerOut(s)) {
      const route = planRoute(s, inc.floor, destination);
      const e = route && elevById(s, route.elev);
      if (e && !e.manualStop && e.riders.length < capacity(e)) {
        inc.lift = { id: e.id, leg: route.leg, phase: 'walking', wait: 0 };
        inc.mode = 'roaming';
        inc.harassT = 0;
      }
    }
    if (!inc.lift) return false;
    const e = elevById(s, inc.lift.id);
    if (inc.lift.phase !== 'riding' &&
        (!e || !usable(e) || e.manualStop || fireActive(s) || s.fireLockdown || powerOut(s) ||
         inc.lift.wait >= 15)) {
      delete inc.lift;
      inc.liftCooldown = 20;
      return false;
    }
    if (inc.lift.phase === 'riding') {
      if (!e.soiled && rnd(s) < T.harasserCabPeeRate * dt) {
        e.soiled = 'pee';
        dirty(s, e, 30);
        startBodilyAnimation(inc, 'pee');
        shitHappens(s, 8, 'accident in cab ' + e.id);
        emit(s, 'alarm', C.INCIDENTS[inc.type].name + ' peed in elevator ' + e.id + '! A janitor is needed.');
      }
      const victim = s.people.find((p) => e.riders.includes(p.id) && p.state === 'riding' &&
        !C.PERSON_KINDS[p.kind].animal && !p.escortedBy);
      if (victim) harassVictim(s, inc, victim, dt, e);
      else {
        inc.mode = 'roaming';
        inc.target = null;
        inc.harassT = 0;
      }
      return true;
    }
    if (inc.lift.phase === 'walking' && walk(inc, doorX(e.idx), T.walkSpeed * speed, dt, s)) {
      inc.lift.phase = 'waiting';
      crewHallCall(e, inc.floor);
    } else if (inc.lift.phase === 'waiting') {
      inc.lift.wait += dt;
      crewHallCall(e, inc.floor);
    }
    return true;
  }

  function updateHarasserRoutine(s, inc, dt, speed) {
    if (inc.routine === 'entering') {
      if (walk(inc, 90, T.walkSpeed * speed, dt, s)) inc.routine = 'waiting';
      return true;
    }
    if (inc.routine === 'done' || inc.routine === 'waiting' && inc.age < 10) return false;
    if (inc.routine === 'waiting') {
      inc.routine = inc.type === 'porkhead' ? pick(s, ['canteen', 'toilet', 'coffee', 'done']) : 'canteen';
      if (inc.routine === 'canteen' && BULLY_PAIR.includes(inc.type)) inc.canteenX = pick(s, [43, C.CANTEEN.x]);
      inc.mode = 'roaming';
      inc.harassT = 0;
      if (inc.routine === 'done') return false;
      if (inc.routine === 'canteen') emit(s, 'info', C.INCIDENTS[inc.type].name + ' is heading to the canteen.', { floor: inc.floor, x: inc.x });
    }
    if (inc.routine === 'eating' || inc.routine === 'using' || inc.routine === 'drinking') {
      if (inc.routine === 'using' && (toiletJammed(s, inc.floor) ||
          s.incidents.some((other) => other.type === 'fire' && other.floor === inc.floor))) {
        inc.routine = 'toilet';
        inc.routineT = 0;
        inc.wcFloor = null;
        return true;
      }
      if (inc.routine === 'eating' && !updateCanteenSeat(s, inc, dt)) return true;
      inc.routineT = Math.max(0, inc.routineT - dt);
      if (inc.routineT > 1e-7) return true;
      inc.routineT = 0;
      if (inc.routine === 'drinking') {
        inc.routine = 'done';
      } else if (inc.routine === 'eating') {
        inc.routine = 'toilet';
        emit(s, 'info', C.INCIDENTS[inc.type].name + ' finished eating and is looking for a WC.',
          { floor: inc.floor, x: inc.x });
      } else {
        startSkidmarks(s, inc);
        soilToilet(s, inc.floor);
        inc.routine = 'done';
        inc.wcFloor = null;
        emit(s, 'info', C.INCIDENTS[inc.type].name + ' finished their WC visit.',
          { floor: inc.floor, x: inc.x });
      }
      return true;
    }
    if (inc.mode === 'stairs') {
      inc.stairsT += dt * speed;
      if (inc.stairsT >= T.stairsSecondsPerFloor - 1e-7) {
        inc.stairsT = 0;
        inc.floor += Math.sign(inc.targetFloor - inc.floor);
        if (inc.floor === inc.targetFloor) inc.mode = 'roaming';
      }
      return true;
    }
    let destination = inc.canteenX === undefined ? C.CANTEEN : { floor: C.CANTEEN.floor, x: inc.canteenX };
    if (inc.routine === 'coffee') {
      destination = s.coffeeMachines.filter((machine) => !machine.broken && machine.cooldown <= 0)
        .sort((a, b) => Math.abs(a.floor - inc.floor) * C.FLOOR_H + Math.abs(a.x - inc.x) -
          Math.abs(b.floor - inc.floor) * C.FLOOR_H - Math.abs(b.x - inc.x))[0];
      if (!destination) { inc.routine = 'done'; return false; }
    }
    if (inc.routine === 'toilet') {
      destination = toiletLocations(s).find((spot) => spot.floor === inc.wcFloor && toiletAvailable(s, spot.floor));
      if (!destination) {
        destination = toiletLocations(s).filter((spot) => toiletAvailable(s, spot.floor))
          .sort((a, b) => Math.abs(a.floor - inc.floor) - Math.abs(b.floor - inc.floor))[0];
        inc.wcFloor = destination ? destination.floor : null;
      }
      if (!destination) return true;
    }
    inc.targetFloor = destination.floor;
    if (inc.floor !== destination.floor && harasserLift(s, inc, destination.floor, dt, speed)) return true;
    inc.targetX = inc.floor === destination.floor ? destination.x : STAIRS_CX;
    if (!walk(inc, inc.targetX, T.walkSpeed * speed, dt, s)) return true;
    if (inc.floor !== destination.floor) inc.mode = 'stairs';
    else if (inc.routine === 'canteen') {
      inc.routine = 'eating';
      inc.routineT = canteenMealDuration(s);
      requestCanteenSeat(s, inc);
      emit(s, 'info', C.INCIDENTS[inc.type].name + ' is eating in the canteen.', { floor: inc.floor, x: inc.x });
    } else if (inc.routine === 'coffee') {
      destination.cooldown = 10;
      inc.routine = 'drinking';
      inc.routineT = 5;
    } else if (toiletAvailable(s, inc.floor)) {
      inc.routine = 'using';
      inc.routineT = C.WC.seconds;
    }
    return true;
  }

  function updatePorkMeals(s, inc) {
    if (!inc.porkMeals || inc.porkMeals.day !== s.day) {
      const rng = { seed: (Math.imul(s.day, 0x9e3779b9) ^ inc.id) >>> 0 };
      const randomMinute = rnd(rng) < 0.5 ? rint(rng, 255, 405) : rint(rng, 495, 630);
      inc.porkMeals = { day: s.day, morning: s.minutes >= 240, lunch: s.minutes >= 480,
        randomMinute, randomDone: s.minutes >= randomMinute + 30 };
    }
    const meals = inc.porkMeals;
    const slot = s.minutes >= 180 && s.minutes < 240 && !meals.morning ? 'morning' :
      s.minutes >= 420 && s.minutes < 480 && !meals.lunch ? 'lunch' :
      s.minutes >= meals.randomMinute && s.minutes < meals.randomMinute + 30 && !meals.randomDone ? 'randomDone' : null;
    if (!slot) return;
    if (['canteen', 'eating'].includes(inc.routine)) {
      meals[slot] = true;
    } else if (['waiting', 'done'].includes(inc.routine) && !inc.lift && inc.mode !== 'stairs') {
      meals[slot] = true;
      inc.routine = 'canteen';
      inc.mode = 'roaming';
      inc.target = null;
      inc.harassT = 0;
      delete inc.porkInspect;
      emit(s, 'info', 'Porkhead is heading to the canteen.', { floor: inc.floor, x: inc.x });
    }
  }

  function updatePorkInspection(s, inc, dt) {
    if (inc.lift || inc.mode === 'stairs' || inc.routine === 'entering' || ['eating', 'using', 'drinking'].includes(inc.routine)) return false;
    if (inc.porkInspect && !s.incidents.some((mess) => mess.id === inc.porkInspect.id && mess.type === 'mess')) {
      delete inc.porkInspect;
    }
    if (!inc.porkInspect) {
      const mess = s.incidents.find((item) => item.type === 'mess' && item.id !== inc.porkLastMess &&
        /vomit|pee|poo/i.test(item.kind || '') && item.floor === inc.floor && Math.abs(item.x - inc.x) <= 12);
      if (!mess) return false;
      inc.porkInspect = { id: mess.id, remaining: 5, vegan: rnd(s) < 0.2 };
      inc.mode = 'roaming';
      inc.harassT = 0;
      inc.face = Math.sign(mess.x - inc.x) || inc.face || 1;
    }
    inc.porkInspect.remaining = Math.max(0, inc.porkInspect.remaining - dt);
    if (inc.porkInspect.remaining < 1e-7) {
      inc.porkLastMess = inc.porkInspect.id;
      emit(s, 'info', 'Porkhead: ' + (inc.porkInspect.vegan ? 'vegan' : 'non vegan'), { floor: inc.floor, x: inc.x });
      delete inc.porkInspect;
    }
    return true;
  }

  function harasserVisitOver(s, inc) {
    return inc.type === 'porkhead' ? s.minutes >= (T.porkDepartureHour - T.shiftStartHour) * 60 - 1e-7 :
      BULLY_PAIR.includes(inc.type) && (inc.departureMinute === undefined ?
        inc.age >= T.harasserVisitSeconds - 1e-7 : s.minutes >= inc.departureMinute - 1e-7);
  }

  function updateHarasser(s, inc, dt) {
    const speed = inc.type === 'santa' ? 0.7 : inc.type === 'blobfish' ? 0.9 : 1;
    if (inc.pooPotion) {
      updatePooPotion(s, inc, dt, speed);
      return;
    }
    if (harasserVisitOver(s, inc)) {
      resolveIncident(s, inc, inc.type === 'porkhead' ? 'left at 17:00' :
        inc.departureMinute === undefined ? 'left after three minutes' : 'left after their visit');
      return;
    }
    if (inc.liftCooldown > 0) {
      inc.liftCooldown = Math.max(0, inc.liftCooldown - dt);
      if (!inc.liftCooldown) delete inc.liftCooldown;
    }
    if (inc.lift?.phase === 'riding' && harasserLift(s, inc, inc.targetFloor, dt, speed)) return;
    if (securityWorkers(s, inc).length) {
      delete inc.lift;
      delete inc.porkInspect;
      if (inc.routine === 'using') {
        inc.routine = 'toilet';
        inc.routineT = 0;
      }
      inc.mode = 'roaming';
      inc.harassT = 0;
      return;
    }
    if (inc.type === 'porkhead') updatePorkMeals(s, inc);
    if (inc.type === 'porkhead' && updatePorkInspection(s, inc, dt)) return;
    if (HARASSER_TYPES.includes(inc.type) && updateHarasserRoutine(s, inc, dt, speed)) return;
    const partner = BULLY_PAIR.includes(inc.type) &&
      s.incidents.find((other) => other !== inc && BULLY_PAIR.includes(other.type));
    if (partner && !inc.spread && partner.floor === inc.floor &&
        Math.abs(partner.x - inc.x) <= T.harasserTogetherDistance) {
      inc.togetherT = (inc.togetherT || 0) + dt;
      if (inc.togetherT >= T.harasserSpreadSeconds - 1e-7) {
        inc.spread = partner.spread = true;
        inc.togetherT = partner.togetherT = T.harasserSpreadSeconds;
        emit(s, 'alarm', 'Blobfish and Dick split up to harass different floors.', { floor: inc.floor, x: inc.x });
      }
    }
    if (inc.lift && harasserLift(s, inc, inc.targetFloor, dt, speed)) return;
    const avoidFloors = inc.spread && partner ? [partner.floor, partner.targetFloor] : [];
    if (inc.mode === 'stairs') {
      inc.stairsT += dt * speed;
      if (inc.stairsT >= T.stairsSecondsPerFloor) {
        inc.stairsT = 0;
        inc.floor += Math.sign(inc.targetFloor - inc.floor);
      }
      if (inc.floor === inc.targetFloor) {
        inc.mode = 'roaming';
        inc.targetX = wingX(s);
      }
      return;
    }
    let victims = s.people.filter((p) => !C.PERSON_KINDS[p.kind].animal && !p.abandoned && !p.frozenBy &&
      !p.escortedBy && !policeHoldingPerson(s, p) &&
      ['walkIn', 'waiting', 'walkOut', 'chatting', 'walkToSeat'].includes(p.state));
    const apart = victims.filter((p) => !avoidFloors.includes(p.floor));
    if (apart.length) victims = apart;
    const victim = victims.find((p) => p.id === inc.target) || victims.sort((a, b) =>
      Math.abs(a.floor - inc.floor) * C.FLOOR_H + Math.abs(a.x - inc.x) -
      Math.abs(b.floor - inc.floor) * C.FLOOR_H - Math.abs(b.x - inc.x))[0];
    if (victim && victim.floor === inc.floor && Math.abs(victim.x - inc.x) <= 22) {
      inc.face = Math.sign(victim.x - inc.x) || inc.face || 1;
      harassVictim(s, inc, victim, dt);
      return;
    }
    inc.target = victim ? victim.id : null;
    inc.mode = 'roaming';
    inc.harassT = 0;
    if (victim) {
      inc.targetFloor = victim.floor;
      inc.targetX = victim.floor === inc.floor ? victim.x : STAIRS_CX;
    }
    if (HARASSER_TYPES.includes(inc.type) && inc.floor !== inc.targetFloor &&
        harasserLift(s, inc, inc.targetFloor, dt, speed)) return;
    if (walk(inc, inc.targetX, T.walkSpeed * speed, dt, s)) {
      if (inc.floor !== inc.targetFloor) inc.mode = 'stairs';
      else if (!victim) {
        inc.targetFloor = rint(s, 2, C.FLOORS - 1);
        if (inc.targetFloor === inc.floor) inc.targetFloor = 0;
        if (avoidFloors.includes(inc.targetFloor)) {
          inc.targetFloor = [0, ...Array.from({ length: C.FLOORS - 2 }, (_, i) => i + 2)]
            .find((floor) => floor !== inc.floor && !avoidFloors.includes(floor)) ?? inc.targetFloor;
        }
        inc.targetX = STAIRS_CX;
      }
    }
  }

  function santaSprayHits(santa, x) {
    const facing = Math.sign(santa.face) || 1;
    const santaTile = Math.floor(santa.x / STAIN_TILE_WIDTH);
    const targetTile = Math.floor(x / STAIN_TILE_WIDTH);
    return targetTile === santaTile || targetTile === santaTile + facing;
  }

  function spraySanta(s, santa, fluid) {
    const source = { pee: fluid === 'pee', vomit: fluid === 'vomit' };
    for (const target of s.people) {
      if (target.floor === santa.floor && santaSprayHits(santa, target.x)) markStains(s, target, source);
    }
    for (const target of s.incidents) {
      if (target.id !== santa.id && (STAINABLE_NPCS.includes(target.type) || target.sceneVictim) &&
          target.floor === santa.floor && santaSprayHits(santa, target.x)) markStains(s, target, source);
    }
    for (const group of s.cryingChildren) {
      if (group.floor !== santa.floor) continue;
      for (let i = 0; i < 2; i++) {
        const x = group.x - i * 12;
        if (!santaSprayHits(santa, x)) continue;
        const target = { stains: group.childStains?.[i] || undefined };
        markStains(s, target, source);
        if (!group.childStains) group.childStains = [null, null];
        group.childStains[i] = target.stains;
      }
    }
  }

  function updateTroublemaker(s, inc, dt) {
    if (inc.type === 'marauder' && inc.age >= T.marauderVisitSeconds - 1e-7) {
      resolveIncident(s, inc, 'left after five minutes');
      return;
    }
    if (securityWorkers(s, inc).length) return;
    const speed = inc.type === 'marauder' ? 0.22 : 0.7;
    inc.shpT += dt;
    inc.messT += dt;
    inc.fireT += dt;
    if (inc.shpT >= 15) {
      inc.shpT -= 15;
      shitHappens(s, 2, C.INCIDENTS[inc.type].name + ' is still around');
    }
    if (inc.type === 'scumbag' && inc.messT >= 35) {
      inc.messT -= 35;
      if (s.incidents.length < maxIncidents(s) &&
          !s.incidents.some((mess) => mess.type === 'mess' && mess.foul && mess.floor === inc.floor)) {
        addIncident(s, 'mess', inc.floor, inc.x, { kind: 'vandal poo', foul: true });
        startBodilyAnimation(inc, 'poo');
      }
    }
    if (inc.type === 'scumbag' && inc.fireT >= 70 && Math.abs(inc.x - C.BIN_X) < 20 &&
        (s.bins.some((bin) => bin.floor === inc.floor && bin.fill > 0) ||
          s.incidents.some((mess) => mess.floor === inc.floor && mess.type === 'mess' && mess.kind === 'litter')) &&
        s.incidents.length < maxIncidents(s)) {
      inc.fireT = 0;
      startFire(s, 'arson', inc.floor, C.BIN_X);
    }
    if (inc.mode === 'stealing') {
      inc.theftT += dt;
      if (inc.theftT < 3) return;
      inc.theftT = 0;
      inc.loot++;
      const loss = inc.type === 'marauder' ? 35 : 20;
      s.joyTotal = Math.max(0, s.joyTotal - loss);
      s.stats.joyDay = Math.max(0, s.stats.joyDay - loss);
      shitHappens(s, inc.type === 'marauder' ? 6 : 4, C.INCIDENTS[inc.type].name + ' stole office equipment');
      emit(s, 'alarm', C.INCIDENTS[inc.type].name + ' stole office equipment: -' + loss + ' joy.',
        { floor: inc.floor, x: inc.x });
      if (inc.type === 'scumbag' && inc.fireT >= 70 && s.incidents.length < maxIncidents(s)) {
        inc.fireT = 0;
        startFire(s, 'arson', inc.floor, inc.x);
      }
      const offices = C.FLOOR_TYPES.map((type, floor) => ({ type, floor }))
        .filter((room) => room.type === 'office' && room.floor !== inc.floor);
      inc.targetFloor = pick(s, offices).floor;
      inc.targetX = STAIRS_CX;
      inc.mode = 'roaming';
    } else if (inc.mode === 'stairs') {
      inc.stairsT += dt * speed;
      if (inc.stairsT >= T.stairsSecondsPerFloor) {
        inc.stairsT = 0;
        inc.floor += Math.sign(inc.targetFloor - inc.floor);
      }
      if (inc.floor === inc.targetFloor) {
        inc.mode = 'roaming';
        inc.roomSide = rnd(s) < 0.5 ? -1 : 1;
        inc.targetX = inc.type === 'scumbag' && s.bins.some((bin) => bin.floor === inc.floor && bin.fill > 0) &&
          rnd(s) < 0.35 ? C.BIN_X : pick(s, inc.roomSide < 0 ? C.LEFT_DOORS : C.RIGHT_DOORS);
      }
    } else if (walk(inc, inc.targetX, T.walkSpeed * speed, dt, s)) {
      if (inc.floor !== inc.targetFloor) {
        inc.mode = 'stairs';
      } else if (C.FLOOR_TYPES[inc.floor] === 'office') {
        inc.mode = 'stealing';
        inc.theftT = 0;
      } else {
        inc.targetFloor = 4;
        inc.targetX = STAIRS_CX;
      }
    }
  }

  function exhaustCrew(s, c, task) {
    releaseCrewService(s, c, task);
    c.task = null;
    commandCrew(s, c.id, C.STAFF_QUARTERS_FLOOR, C.STAFF_QUARTERS_X, { type: 'sleep' });
    c.exhausted = true;
    emit(s, 'alarm', '😴 ' + c.name + ' is exhausted and heading to the lobby staff quarters.');
  }

  function releaseSantaEscort(s, inc) {
    const guard = s.crew.find((c) => c.id === inc.securityEscort);
    if (guard?.goal?.intent?.type === 'escortSanta' && guard.goal.intent.id === inc.id) clearCrewGoal(guard);
    delete inc.securityEscort;
    delete inc.detained;
    Object.assign(inc, { mode: 'roaming', stairsT: 0, targetFloor: inc.floor, targetX: inc.x,
      guardProgress: 0, progress: 0 });
    emit(s, 'alarm', 'Security lost custody of Drunken Santa.', { floor: inc.floor, x: inc.x });
  }

  function workSecurity(s, inc, dt) {
    if (!SECURITY_TARGETS.includes(inc.type)) return false;
    const guards = battleWorkers(s, inc);
    if (!guards.length) return false;
    const marauder = inc.type === 'marauder' || inc.type === 'daniel';
    let power = 0;
    for (const c of guards) {
      const drain = inc.type === 'daniel' ? T.danielStaminaPerSecond :
        marauder ? T.marauderStaminaPerSecond : T.securityStaminaPerSecond;
      const contact = Math.min(dt, c.stamina / drain);
      const strength = c.role === 'manager' ? 8 * crewWork(s, c) : securityPower(c);
      power += (marauder ? strength : strength / 8) * contact;
      c.stamina = Math.max(0, c.stamina - drain * dt);
    }
    if (marauder) {
      inc.stamina = Math.max(0, inc.stamina - power);
      inc.progress = 100 - inc.stamina;
    } else {
      inc.guardProgress = (inc.guardProgress || 0) + power;
      if (inc.type === 'scumbag' || HARASSER_TYPES.includes(inc.type) || HOLIDAY_TYPES.includes(inc.type)) inc.progress = inc.guardProgress;
    }
    const complete = marauder ? inc.stamina <= 1e-7 : inc.guardProgress >= Math.max(4, C.INCIDENTS[inc.type].work) - 1e-7;
    if (complete) {
      for (const guard of guards) awardCrewXp(s, guard);
      const escort = inc.type === 'santa' && guards.find((guard) => guard.stamina > 1e-7);
      if (escort) {
        clearIncidentAssignments(s, inc);
        delete inc.pooPotion;
        delete inc.binVisit;
        if (inc.santaMeal) Object.assign(inc.santaMeal, { phase: 'waiting', timer: 0 });
        Object.assign(inc, { detained: true, securityEscort: escort.id, timer: null, responder: null,
          santaWcT: 0, antic: null, anticT: 0, harassT: 0, mode: 'roaming', stairsT: 0,
          targetFloor: 0, targetX: STAIRS_CX });
        commandCrew(s, escort.id, 0, 6, { type: 'escortSanta', id: inc.id });
        emit(s, 'info', escort.name + ' is escorting Drunken Santa out of the building.');
      } else collectCaptured(s, inc);
    }
    for (const guard of guards) {
      if (guard.stamina <= 1e-7) {
        guard.stamina = 0;
        exhaustCrew(s, guard, guard.task);
        emit(s, 'alarm', guard.name + ' ran out of stamina in a security battle.');
      }
    }
    return complete;
  }

  function updateDisruptor(s, inc, dt) {
    const contested = securityWorkers(s, inc).length > 0;
    if (!contested && inc.mode === 'stairs') {
      inc.stairsT += dt * 0.35;
      if (inc.stairsT >= T.stairsSecondsPerFloor) {
        inc.stairsT = 0;
        inc.floor += Math.sign(inc.targetFloor - inc.floor);
      }
      if (inc.floor === inc.targetFloor) {
        inc.mode = 'walk';
        inc.targetX = wingX(s);
      }
    } else if (!contested && walk(inc, inc.targetX, T.walkSpeed * 0.35, dt, s)) {
      if (inc.floor !== inc.targetFloor) inc.mode = 'stairs';
      else {
        inc.targetFloor = clamp(inc.floor + pick(s, [-2, -1, 1, 2]), 0, C.FLOORS - 1);
        if (inc.targetFloor === 1) inc.targetFloor = 2;
        inc.targetX = STAIRS_CX;
      }
    }
    inc.shpT += dt;
    inc.messT += dt;
    if (inc.shpT >= 5) {
      inc.shpT -= 5;
      shitHappens(s, 4, 'the troublemaker is still around');
    }
    if (inc.messT >= 10) {
      inc.messT -= 10;
      s.elevators.filter((e) => Math.abs(e.pos - inc.floor) < 0.5).forEach((e) => {
        dirty(s, e, 40);
        e.soiled = 'vomit';
        startBodilyAnimation(inc, 'vomit');
      });
      if (s.incidents.length < maxIncidents(s) && !s.incidents.some((i) => i.type === 'mess' && i.floor === inc.floor)) {
        addIncident(s, 'mess', inc.floor, inc.x, { kind: 'a monumental puddle of questionable life choices' });
      }
    }
    for (const c of s.crew) {
      if (c.role === 'manager' || c.role === 'security' || inc.seen.includes(c.id) || c.floor !== inc.floor || Math.abs(c.x - inc.x) > 28 ||
          ['dead', 'down', 'hidden', 'hospital', 'sleeping', 'riding'].includes(c.state) || c.exhausted) continue;
      inc.seen.push(c.id);
      releaseCrewService(s, c, c.task);
      c.patrol = false;
      c.animalWatch = false;
      c.careFloor = null;
      commandCrew(s, c.id, 0, 30, { type: 'flee' });
      if (c.floor > 0) {
        c.via = 'stairs';
        c.wx = STAIRS_CX;
      }
      c.awaitingOrders = true;
      c.fleeing = true;
      emit(s, 'alarm', c.name + ' fled to the lobby. Their job was cancelled; assign new orders.');
    }
    for (const p of s.people) {
      if (inc.seen.includes(p.id) || p.floor !== inc.floor || Math.abs(p.x - inc.x) > 28 ||
          ['riding', 'trapped', 'injured', 'knockedOut', 'fleeLobby'].includes(p.state)) continue;
      inc.seen.push(p.id);
      p.frozenBy = null;
      p.freezeT = 0;
      p.seat = null;
      p.socialRemaining = 0;
      p.abandoned = true;
      s.incidents = s.incidents.filter((incident) => {
        const removed = ['drunk', 'drugvisitor', 'furious'].includes(incident.type) && incident.person === p.id;
        if (removed) clearIncidentAssignments(s, incident);
        return !removed;
      });
      p.elev = null;
      p.dest = 0;
      p.state = 'fleeLobby';
      p.fleeStairs = 0;
      emit(s, 'alarm', p.name + ' abandoned their trip and is fleeing to the lobby.');
    }
  }

  function tackleDisruptor(s, manager) {
    manager.hp = Math.max(0, manager.hp - 50);
    emit(s, 'scuffle', null, { floor: manager.floor, x: manager.x });
    manager.hurt = 0.5;
    emit(s, 'alarm', manager.name + ' tackled the troublemaker and lost 50 HP.');
    if (manager.hp > 0) return true;
    releaseCrewService(s, manager, manager.task);
    recordCasualty(s, manager.name, 'staff', manager.floor, manager.x, 'Tackled the troublemaker', manager.id, null, manager.role);
    Object.assign(manager, { state: 'dead', goal: null, goalQueue: [], task: null, follow: null, item: null, exhausted: false, sleepRemaining: 0 });
    s.elevators.forEach((e) => { e.riders = e.riders.filter((id) => id !== manager.id); });
    addIncident(s, 'corpse', manager.floor, manager.x, { crewVictim: manager.id, victim: manager.name });
    gameOver(s, 'death', 'The manager died tackling the troublemaker. The tower has no ruler.', { floor: manager.floor, x: manager.x });
    return false;
  }

  function useItem(c, type) {
    if (!c.item || c.item.type !== type) return false;
    const expertItem = type === 'bugspray' && c.bugExpert || type === 'rattrap' && c.ratExpert;
    if ((c.role === 'manager' && type !== 'extinguisher' && !expertItem) || type === 'medkit') {
      c.item = null;
      return true;
    }
    c.item.uses--;
    if (c.item.uses <= 0) c.item = null;
    return true;
  }

  function startTerror(s, victim) {
    const fleeing = rnd(s) < 0.5;
    victim.terror = { remaining: T.ghostTerrorSeconds, fleeing, destination: rint(s, 22, C.WORLD_W - 22) };
    if (victim.role) {
      releaseCrewService(s, victim, victim.task);
      clearCrewGoal(victim);
      victim.follow = null;
      victim.patrol = false;
      victim.animalWatch = false;
      victim.careFloor = null;
      victim.state = 'idle';
      victim.terrified = T.ghostFearSeconds;
    }
    if (victim.type && victim.lift) delete victim.lift;
    emit(s, 'horror', (victim.name || C.INCIDENTS[victim.type].name) +
      (fleeing ? ' panicked and ran from a ghost!' : ' froze in terror at the sight of a ghost!'),
      { floor: victim.floor, x: victim.x });
  }

  function maybeDarkPanic(s, victim, dt) {
    if (victim.panicCooldown > 0) {
      victim.panicCooldown = Math.max(0, victim.panicCooldown - dt);
      if (!victim.panicCooldown) delete victim.panicCooldown;
    }
    if (!isDark(s) || victim.terror || victim.panicCooldown || victim.escortedBy || victim.detained ||
        victim.knockoutT > 0 || victim.abandoned || victim.frozenBy ||
        victim.mode === 'stairs' || victim.lift?.phase === 'riding' ||
        ['using', 'eating'].includes(victim.routine) || locallyLit(s, victim)) return;
    const person = victim.kind && C.PERSON_KINDS[victim.kind];
    if (victim.kind === 'vending') {
      if (!['travel', 'work', 'leaving'].includes(victim.phase) ||
          !['idle', 'walk', 'waitLift'].includes(victim.state)) return;
    } else if (person) {
      if (person.animal || victim.kind === 'drunk' ||
          !['walkIn', 'waiting', 'walkOut', 'visitorSpot', 'sitting'].includes(victim.state)) return;
    } else if (!DANIEL_SPECIAL_INCIDENTS.includes(victim.type) || HOLIDAY_TYPES.includes(victim.type)) return;
    if (rnd(s) >= T.darknessPanicRate * dt) return;
    victim.terror = { kind: 'panic', remaining: T.darknessPanicSeconds, fleeing: true,
      destination: rint(s, 22, C.WORLD_W - 22) };
    if (victim.lift) delete victim.lift;
    emit(s, 'alarm', (victim.name || C.INCIDENTS[victim.type].name) + ' panicked in the dark!',
      { floor: victim.floor, x: victim.x });
  }

  function updateTerror(s, victim, dt) {
    if (!victim.terror) return false;
    if (victim.escortedBy || victim.detained || victim.knockoutT > 0 ||
        ['injured', 'knockedOut', 'dead', 'down', 'hospital', 'hidden', 'riding', 'trapped', 'stairs'].includes(victim.state)) {
      delete victim.terror;
      return false;
    }
    const fear = victim.terror;
    if (fear.fleeing && walk(victim, fear.destination, T.walkSpeed * 1.8, dt, s) && fear.kind === 'panic') {
      fear.destination = victim.x < C.WORLD_W / 2 ? rint(s, C.WORLD_W / 2, C.WORLD_W - 22) : rint(s, 22, C.WORLD_W / 2);
    }
    fear.remaining = Math.max(0, fear.remaining - dt);
    if (fear.remaining <= 1e-7) {
      if (fear.kind === 'panic') {
        victim.panicCooldown = 30;
        if (victim.kind && victim.state === 'waiting') victim.state = 'walkIn';
        if (rnd(s) < 0.5) {
          victim.knockoutT = T.danielKnockoutSeconds;
          if (victim.kind === 'vending') {
            Object.assign(victim, { phase: 'knockedOut', state: 'idle', goal: null, work: 0, liftId: null, liftTarget: null });
          } else if (victim.kind) {
            victim.knockoutCause = 'darkness';
            victim.knockoutState = victim.state;
            victim.state = 'knockedOut';
          } else {
            victim.knockoutCause = 'darkness';
            victim.progress = 0;
            clearIncidentAssignments(s, victim);
          }
          emit(s, 'alarm', (victim.name || C.INCIDENTS[victim.type].name) + ' collapsed after panicking in the dark.',
            { floor: victim.floor, x: victim.x });
        } else {
          victim.vomitT = T.vomitAnimationSeconds;
          if (!s.incidents.some((inc) => inc.type === 'mess' && /vomit/.test(inc.kind) &&
              inc.floor === victim.floor && Math.abs(inc.x - victim.x) < 20)) {
            addIncident(s, 'mess', victim.floor, victim.x, { kind: 'panic vomit', foul: true });
          }
          emit(s, 'alarm', (victim.name || C.INCIDENTS[victim.type].name) + ' vomited after panicking in the dark.',
            { floor: victim.floor, x: victim.x });
        }
      } else if (fear.fleeing) {
        if (!s.incidents.some((inc) => inc.type === 'mess' && inc.kind === 'panic pee' &&
            inc.floor === victim.floor && Math.abs(inc.x - victim.x) < 20)) {
          addIncident(s, 'mess', victim.floor, victim.x, { kind: 'panic pee', foul: true });
        }
        startBodilyAnimation(victim, 'pee');
        if (victim.kind && victim.state === 'waiting') victim.state = 'walkIn';
      }
      delete victim.terror;
    }
    return true;
  }

  function ghostEncounters(s, ghost) {
    if (!ghost.seenTerror) ghost.seenTerror = [];
    if (!ghost.santaEncounters) ghost.santaEncounters = [];
    const santa = s.incidents.find((inc) => inc.type === 'santa' && !inc.hauntFlee && !inc.escortedBy && !inc.detained &&
      !(inc.knockoutT > 0) && inc.mode !== 'stairs' && inc.floor === ghost.floor && Math.abs(inc.x - ghost.x) <= 14);
    ghost.santaEncounters = ghost.santaEncounters.filter((id) => santa?.id === id);
    if (santa && !ghost.santaEncounters.includes(santa.id)) {
      ghost.santaEncounters.push(santa.id);
      const loser = rnd(s) < 0.5 ? santa : ghost;
      loser.knockoutT = T.danielKnockoutSeconds;
      loser.knockoutCause = loser === santa ? 'ghost' : 'santa';
      if (loser === ghost) {
        loser.progress = 0;
        s.people.forEach((p) => {
          if (p.frozenBy === ghost.id) {
            p.frozenBy = null;
            p.freezeT = 0;
            p.scared = 0;
          }

        });
      }
      clearIncidentAssignments(s, loser);
      santa.strikeT = 0.8;
      santa.strikeFace = Math.sign(ghost.x - santa.x) || 1;
      emit(s, 'scuffle', null, { floor: santa.floor, x: santa.x });
      emit(s, 'alarm', loser === santa ? 'A ghost knocked out Drunken Santa!' : 'Drunken Santa knocked out a ghost!',
        { floor: santa.floor, x: santa.x });
      if (loser === ghost) return;
    }
    if (!isDark(s)) return;
    const candidates = s.people.filter((p) => p.kind !== 'drunk' && !C.PERSON_KINDS[p.kind].animal &&
      !p.escortedBy && !p.abandoned && !p.frozenBy && ['walkIn', 'waiting', 'walkOut', 'visitorSpot', 'sitting'].includes(p.state))
      .concat(s.incidents.filter((inc) => DANIEL_SPECIAL_INCIDENTS.includes(inc.type) &&
        !HOLIDAY_TYPES.includes(inc.type) && !inc.hauntFlee && !inc.escortedBy && !inc.detained && !(inc.knockoutT > 0) &&
        inc.mode !== 'stairs' && !['using', 'eating'].includes(inc.routine) && inc.lift?.phase !== 'riding'));
    candidates.push(...s.crew.filter((c) => ['idle', 'walk', 'waitLift'].includes(c.state) &&
      !c.exhausted && c.hp > 0 && !c.torch));
    candidates.push(...s.responders.filter((r) => r.kind === 'vending' &&
      ['travel', 'work', 'leaving'].includes(r.phase) && ['idle', 'walk', 'waitLift'].includes(r.state)));
    for (const victim of candidates) {
      if (victim.terror || victim.floor !== ghost.floor || Math.abs(victim.x - ghost.x) > 45 ||
          ghost.seenTerror.includes(victim.id) || locallyLit(s, victim)) continue;
      ghost.seenTerror.push(victim.id);
      if (victim.role && rnd(s) >= 0.35) continue;
      startTerror(s, victim);
    }
  }

  function hauntCandidates(s) {
    const crew = s.crew.filter((c) => c.hp > 0 && !['dead', 'down', 'hospital', 'hidden', 'sleeping'].includes(c.state));
    const patrol = (s.invasion?.patrol?.members || []).filter((m) => m.state === 'active' && m.hp > 0 && !m.aboard);
    const people = s.people.filter((p) => !C.PERSON_KINDS[p.kind]?.animal && !p.abandoned &&
      !p.escortedBy && !p.frozenBy && !p.terror && !p.dining && !heldHostage(s, p.id) &&
      !policeHoldingPerson(s, p) && ['walkIn', 'waiting', 'walkOut', 'chatting', 'walkToSeat', 'sitting', 'visitorSpot'].includes(p.state));
    const specials = s.incidents.filter((inc) => [...DANIEL_SPECIAL_INCIDENTS, 'daniel'].includes(inc.type) &&
      inc.person === undefined && !inc.hauntFlee && !inc.escortedBy && !inc.detained && !inc.terror &&
      !(inc.knockoutT > 0) && !inc.porkCarrier && !inc.porkShaft && inc.mode !== 'stairs' &&
      !inc.lift && !policeHolding(s, inc));
    return crew.concat(patrol, people, specials).filter((actor) => actor.floor >= C.MIN_FLOOR);
  }

  function clearGhostFilth(actor) {
    delete actor.ghostGoo;
    delete actor.ghostStench;
    delete actor.slimeyGoo;
    delete actor.ghostFoulT;
  }

  function updateGhostAfflictions(s, dt) {
    for (const actor of s.crew.concat(s.people)) {
      if (actor.hp <= 0 || actor.state === 'dead') continue;
      if (actor.ghostRoaches && actor.role) {
        actor.stamina = Math.max(0, actor.stamina - T.ghostRoachStaminaPerSecond * dt);
      }
      if (actor.ghostGoo || actor.ghostStench || actor.slimeyGoo) {
        actor.ghostFoulT = (actor.ghostFoulT || 0) + dt;
        if (actor.ghostFoulT >= 10) {
          actor.ghostFoulT -= 10;
          shitHappens(s, 1, 'Ghost filth');
          if (actor.mood !== undefined) actor.mood = Math.max(0, actor.mood - 5);
          if (actor.slimeyGoo && s.people.includes(actor)) {
            for (const nearby of s.people) {
              if (nearby === actor || nearby.floor !== actor.floor || Math.abs(nearby.x - actor.x) > 40 ||
                  C.PERSON_KINDS[nearby.kind]?.animal || nearby.slimeyGoo || nearby.ghostGoo || nearby.ghostStench) continue;
              nearby.mood = Math.max(0, nearby.mood - 8);
              nearby.disgustedT = 3;
            }
          }
        }
      }
    }
  }

  function updateGhostAttack(s, ghost, dt) {
    ghost.attackT = Math.max(0, (ghost.attackT || 0) - dt);
    const slimeyGoo = ghost.slimeyGooGhost === true;
    if ((!slimeyGoo && (ghost.staffGhost || !isGhostTime(s))) ||
        ghost.hidden || ghost.calmT > 0 || ghost.knockoutT > 0) return;
    ghost.attackCooldown = Math.max(0, (ghost.attackCooldown ?? T.ghostAttackInterval) - dt);
    if (ghost.attackCooldown > 0) return;
    ghost.attackCooldown = T.ghostAttackInterval;
    const kind = slimeyGoo ? 'slimeyGoo' : ghost.attackKind || ghostAttackKind(ghost.identity, ghost.tier);
    const candidates = s.people.filter((p) => (slimeyGoo || !C.PERSON_KINDS[p.kind]?.animal) && p.hp > 0 &&
      !p.abandoned && !p.escortedBy && !p.frozenBy && !p.dining && !heldHostage(s, p.id) &&
      !p.slimeyGoo && !p.ghostGoo && !p.ghostStench && !policeHoldingPerson(s, p) &&
      ['walkIn', 'waiting', 'walkOut', 'chatting', 'sitting', 'visitorSpot'].includes(p.state));
    if (kind === 'roaches') candidates.push(...s.crew.filter((c) => c.hp > 0 && !c.ghostRoaches &&
      !c.exhausted && !heldHostage(s, c.id) && ['idle', 'walk', 'waitLift'].includes(c.state)));
    if (slimeyGoo) candidates.push(...s.crew.filter((c) => c.hp > 0 && !c.slimeyGoo &&
      !c.ghostGoo && !c.ghostStench && !c.exhausted && !heldHostage(s, c.id) &&
      ['idle', 'walk', 'waitLift'].includes(c.state)));
    const target = candidates.filter((actor) => actor.floor === ghost.floor &&
      Math.abs(actor.x - ghost.x) <= (slimeyGoo ? T.slimeyGhostRange : T.ghostAttackRange) &&
      (kind !== 'roaches' || !actor.ghostRoaches))
      .sort((a, b) => Math.abs(a.x - ghost.x) - Math.abs(b.x - ghost.x) || a.id - b.id)[0];
    if (!target || rnd(s) >= (slimeyGoo ? T.slimeyGhostHitChance : T.ghostAttackChance)) return;
    ghost.attackKind = kind;
    ghost.attackT = 0.8;
    ghost.attackX = target.x;
    ghost.attackFloor = target.floor;
    if (slimeyGoo) {
      target.hp = Math.max(0, target.hp - T.slimeyGhostDamage);
      target.hitT = 0.6;
      target.slimeyGoo = true;
      target.ghostGoo = true;
      target.stains = { ...(target.stains || {}), vomit: true };
      if (s.people.includes(target) && target.hp === 0) {
        if (s.lovers?.ids.includes(target.id)) releaseLovers(s);
        target.seat = null;
        target.socialRemaining = 0;
        target.frozenBy = null;
        target.freezeT = 0;
        target.dining = null;
        const injury = addIncident(s, 'injury', target.floor, target.x, {
          severity: 'serious', personVictim: target.id, victim: target.name, slimeyGhostAttack: true,
        });
        target.state = 'injured';
        target.injury = injury.id;
      }
      emit(s, 'horror', 'A Slimey ghost spat stinky green goo on ' + target.name +
        '. They need a shower.', { floor: target.floor, x: target.x });
      return;
    }
    const frightened = !!target.terror || target.scared > 0;
    if (kind === 'roaches') {
      target.ghostRoaches = true;
      if (target.role) {
        if (!target.terror) startTerror(s, target);
        target.terrified = T.ghostFearSeconds;
      } else {
        target.dining = null;
        delete target.terror;
        target.scared = 1;
        patrolNpcFlee(s, target, 'person', 'ghost roaches');
      }
      shitHappens(s, 5, 'Ghost roaches');
      emit(s, 'horror', 'Ghost roaches are crawling over ' + target.name + '. Use Bug Spray.',
        { floor: target.floor, x: target.x });
      return;
    }
    target.scared = 1;
    if (!target.terror) startTerror(s, target);
    if (kind === 'goo') {
      if (rnd(s) < T.ghostGooStickChance) {
        target.ghostGoo = true;
        target.stains = { ...(target.stains || {}), vomit: true };
        emit(s, 'horror', 'Green ghost goo stuck to ' + target.name + '. They need a shower or WC.',
          { floor: target.floor, x: target.x });
      }
    } else if (kind === 'stink') {
      target.ghostStench = true;
      target.stains = { ...(target.stains || {}), vomit: true };
      emit(s, 'horror', 'Ghost stench clings to ' + target.name + '. They need a shower or WC.',
        { floor: target.floor, x: target.x });
    }
    emit(s, 'horror', 'A ghost attacked ' + target.name + '.', { floor: target.floor, x: target.x });
    if (frightened && rnd(s) < T.ghostFaintChance) {
      delete target.terror;
      knockOutPerson(s, target, 'ghost');
      emit(s, 'alarm', target.name + ' fainted after a ghost attack.', { floor: target.floor, x: target.x });
    }
  }

  function updateHaunting(s, ghost, dt) {
    const patrol = s.invasion?.patrol?.members || [];
    let target = s.crew.concat(patrol, s.people, s.incidents).find((actor) => actor.id === ghost.hauntTarget);
    if (!target || target.role && (target.hp <= 0 || ['dead', 'hospital', 'hidden', 'sleeping'].includes(target.state)) ||
        patrol.includes(target) && (target.state !== 'active' || target.hp <= 0 || target.aboard) ||
        s.people.includes(target) && ['injured', 'knockedOut'].includes(target.state) ||
        s.incidents.includes(target) && ![...DANIEL_SPECIAL_INCIDENTS, 'daniel'].includes(target.type) ||
        !ghost.hauntAttached && !hauntCandidates(s).includes(target)) {
      target = null;
      ghost.hauntTarget = null;
      ghost.hauntAttached = false;
    }
    if (!target) {
      const candidates = hauntCandidates(s);
      candidates.sort((a, b) => Math.hypot((a.floor - ghost.floor) * C.FLOOR_H, a.x - ghost.x) -
        Math.hypot((b.floor - ghost.floor) * C.FLOOR_H, b.x - ghost.x) || a.id - b.id);
      target = candidates[0];
      if (!target) return;
      ghost.hauntTarget = target.id;
    }
    const floor = Math.max(C.MIN_FLOOR, Math.min(C.FLOORS - 1, Math.round(target.floor)));
    if (ghost.hauntAttached) {
      ghost.floor = floor;
      ghost.x = target.x;
      if (target.role || patrol.includes(target)) target.stamina = Math.max(0, target.stamina - T.hauntingStaminaPerSecond * dt);
      return;
    }
    ghost.hauntStep += dt;
    while (ghost.hauntStep >= T.ghostFloatSeconds) {
      ghost.hauntStep -= T.ghostFloatSeconds;
      if (ghost.floor !== floor) ghost.floor += Math.sign(floor - ghost.floor);
    }
    walk(ghost, target.x, T.walkSpeed * 1.5, dt, s);
    if (ghost.floor !== floor || Math.abs(ghost.x - target.x) > 8) return;
    ghost.hauntAttached = true;
    if (target.role || patrol.includes(target)) {
      emit(s, 'horror', target.name + ' is being haunted; the ghost drains stamina.', { floor, x: target.x });
      return;
    }
    if (s.people.includes(target)) {
      patrolNpcFlee(s, target, 'person', 'a haunting ghost');
      target.hauntFlee = true;
    } else {
      if (target.type === 'grinch') dropGrinchPresents(s, target);
      if (target.type === 'santa') {
        target.santaWcT = 0;
        target.antic = null;
        target.anticT = 0;
        delete target.binVisit;
      }
      clearIncidentAssignments(s, target);
      target.hauntFlee = { stairs: 0 };
      emit(s, 'horror', C.INCIDENTS[target.type].name + ' fled from a haunting ghost.', { floor, x: target.x });
    }
    if (rnd(s) < T.hauntingPeeChance) {
      addIncident(s, 'mess', floor, target.x, { kind: 'panic pee', foul: true });
      startBodilyAnimation(target, 'pee');
    }
  }

  function infestRoaches(s, floor, x, elev = null) {
    if (s.incidents.some((inc) => inc.type === 'roaches' &&
        (elev ? inc.elev === elev : !inc.elev && inc.floor === floor && Math.abs(inc.x - x) < 20))) return;
    addIncident(s, 'roaches', floor, x, { elev });
  }

  function infestRats(s, floor, x, elev = null) {
    if (s.incidents.some((inc) => inc.type === 'ratinfestation' &&
        (elev ? inc.elev === elev : !inc.elev && inc.floor === floor && Math.abs(inc.x - x) < 20))) return;
    addIncident(s, 'ratinfestation', floor, x, { elev });
  }

  function updateRats(s, dt) {
    for (const p of s.people) {
      if (p.ratReactionT > 0) {
        p.ratReactionT = Math.max(0, p.ratReactionT - dt);
        if (p.ratReactionT < 1e-7) delete p.ratReactionT;
      }
    }
    for (const nest of s.incidents.filter((inc) => inc.type === 'ratinfestation')) {
      const e = nest.elev && elevById(s, nest.elev);
      if (e) {
        nest.floor = clamp(Math.round(e.pos), C.MIN_FLOOR, C.FLOORS - 1);
        nest.x = doorX(e.idx);
      }
      nest.spreadT += dt;
      nest.pulseT += dt;
      nest.spawnT -= dt;
      if (nest.pulseT >= 15 - 1e-7) {
        nest.pulseT = Math.max(0, nest.pulseT - 15);
        shitHappens(s, 1, 'rat infestation');
      }
      if (nest.spawnT <= 1e-7) {
        const rats = s.incidents.filter((inc) => inc.type === 'rat' && inc.nestId === nest.id);
        if (rats.length < 3) {
          addIncident(s, 'rat', nest.floor, nest.x, {
            nestId: nest.id, elev: nest.elev, roamT: rint(s, 1, 3), roamDir: rnd(s) < 0.5 ? -1 : 1,
          });
        }
        nest.spawnT = rint(s, 20, 35);
      }
      if (nest.spreadT >= 180 - 1e-7) {
        nest.spreadT = 0;
        const candidates = [
          { floor: nest.floor, x: nest.x + 24 }, { floor: nest.floor, x: nest.x - 24 },
          { floor: nest.floor + 1, x: nest.x }, { floor: nest.floor - 1, x: nest.x },
        ].filter((spot) => spot.floor >= C.MIN_FLOOR && spot.floor < C.FLOORS && spot.x >= 12 &&
          spot.x <= C.WORLD_W - 12 && !s.incidents.some((other) => other.type === 'ratinfestation' && !other.elev &&
            other.floor === spot.floor && Math.abs(other.x - spot.x) < 20));
        if (candidates.length) {
          const spot = candidates[0];
          infestRats(s, spot.floor, spot.x);
        }
      }
    }
    for (const rat of s.incidents.filter((inc) => inc.type === 'rat')) {
      const nest = s.incidents.find((inc) => inc.id === rat.nestId && inc.type === 'ratinfestation');
      if (!nest) {
        resolveIncident(s, rat, 'left its infestation');
        continue;
      }
      if (rat.elev) {
        const e = elevById(s, rat.elev);
        if (e) {
          rat.floor = clamp(Math.round(e.pos), C.MIN_FLOOR, C.FLOORS - 1);
          rat.x = doorX(e.idx) + 8;
        }
      } else {
        const pursued = s.crew.some((c) => c.follow === rat.id || c.goal?.intent?.id === rat.id);
        if (!pursued) {
          rat.roamT -= dt;
          if (rat.roamT <= 1e-7) {
            rat.roamDir = rnd(s) < 0.5 ? -1 : 1;
            const minX = Math.max(0, nest.x - 36);
            const maxX = Math.min(C.WORLD_W - 1, nest.x + 36);
            rat.x = clamp(rat.x + rat.roamDir * rint(s, 8, 24), minX, maxX);
            rat.floor = nest.floor;
            rat.roamT = rint(s, 2, 5);
          }
        }
      }
      if (dt <= 0) continue;
      for (const p of s.people) {
        const sameLocation = rat.elev ? p.state === 'riding' && p.elev === rat.elev :
          p.floor === rat.floor && !['riding', 'trapped', 'stairs'].includes(p.state) && Math.abs(p.x - rat.x) <= 6;
        if (p.gender !== 'f' || p.ratReactionT > 0 || !sameLocation || p.terror || p.escortedBy ||
            p.abandoned || p.frozenBy || p.blastDead || p.blastKoT > 0 || p.dining || heldHostage(s, p.id) ||
            p.state === 'knockedOut' ||
            !['walkIn', 'waiting', 'walkOut', 'sitting', 'chatting', 'riding'].includes(p.state)) continue;
        p.ratReactionT = 12;
        if (rnd(s) >= 0.1) continue;
        p.mood = Math.max(0, p.mood - 8);
        if (p.state === 'riding' || rnd(s) < 0.5) {
          p.ratScreamT = 1;
          emit(s, 'alarm', p.name + ' screamed after a rat ran by!', { floor: rat.floor, x: rat.x });
        } else {
          p.ratFleeX = clamp(p.x + (p.x >= rat.x ? 1 : -1) * 32, 6, C.WORLD_W - 6);
          p.ratFleeT = 2;
          emit(s, 'alarm', p.name + ' ran away from a rat!', { floor: rat.floor, x: rat.x });
        }
      }
    }
  }

  function updateRoaches(s, dt) {
    for (const p of s.people) {
      if (p.roachReactionT > 0) {
        p.roachReactionT = Math.max(0, p.roachReactionT - dt);
        if (p.roachReactionT < 1e-7) delete p.roachReactionT;
      }
    }
    for (const inc of s.incidents.filter((other) => other.type === 'roaches')) {
      const e = inc.elev && elevById(s, inc.elev);
      if (e) {
        inc.floor = clamp(Math.round(e.pos), C.MIN_FLOOR, C.FLOORS - 1);
        inc.x = doorX(e.idx);
      }
      inc.spreadT += dt;
      inc.pulseT += dt;
      if (inc.pulseT >= 10 - 1e-7) {
        inc.pulseT = 0;
        shitHappens(s, 3, 'roach infestation');
      }
      if (inc.spreadT >= 180 - 1e-7) {
        inc.spreadT = 0;
        const candidates = [
          { floor: inc.floor, x: inc.x + 24 }, { floor: inc.floor, x: inc.x - 24 },
          { floor: inc.floor + 1, x: inc.x }, { floor: inc.floor - 1, x: inc.x },
        ].filter((spot) => spot.floor >= C.MIN_FLOOR && spot.floor < C.FLOORS && spot.x >= 12 &&
          spot.x <= C.WORLD_W - 12 && !s.incidents.some((other) => other.type === 'roaches' && !other.elev &&
            other.floor === spot.floor && Math.abs(other.x - spot.x) < 20));
        if (candidates.length) {
          const spot = candidates[0];
          infestRoaches(s, spot.floor, spot.x);
        }
      }
      if (e || dt <= 0) continue;
      for (const p of s.people) {
        if (p.roachReactionT > 0 || C.PERSON_KINDS[p.kind].animal || p.floor !== inc.floor ||
            !['walkIn', 'walkOut', 'waiting', 'sitting', 'chatting'].includes(p.state) || Math.abs(p.x - inc.x) > 18) continue;
        p.roachReactionT = 10;
        p.mood = Math.max(0, p.mood - 15);
        p.coldT = 30;
        visitorAccident(s, p, 'vomit', 'roach infestation');
        emit(s, 'alarm', p.name + ': ' + pick(s, ['Yuck!', 'What are these bugs?', 'Bleeee!']), { floor: p.floor, x: p.x });
      }
    }
  }

  function updateIncidents(s, dt) {
    for (const person of s.people) {
      if (person.disgustedT > 0) {
        person.disgustedT = Math.max(0, person.disgustedT - dt);
        if (!person.disgustedT) delete person.disgustedT;
      }
    }
    for (const bin of s.bins) {
      if (bin.stinkT > 0) {
        bin.stinkT = Math.max(0, bin.stinkT - dt);
        if (!bin.stinkT) delete bin.stinkT;
      }
    }
    for (const inc of s.incidents.slice()) {
      if (s.incidents.indexOf(inc) === -1) continue;
      if (inc.type === 'bastard' || inc.type === 'voss') continue;
      if (inc.securityEscort !== undefined) {
        const guard = s.crew.find((c) => c.id === inc.securityEscort);
        if (!guard || guard.hp <= 0 || guard.exhausted || guard.terror ||
            !['idle', 'walk', 'stairs'].includes(guard.state) ||
            guard.goal?.intent?.type !== 'escortSanta' || guard.goal.intent.id !== inc.id) {
          releaseSantaEscort(s, inc);
        } else {
          inc.floor = guard.floor;
          inc.x = clamp(guard.x + 8, 0, C.WORLD_W - 1);
          inc.face = guard.face;
          inc.mode = guard.state === 'stairs' ? 'stairs' : 'roaming';
          inc.stairsT = guard.state === 'stairs' ? guard.stairsT : 0;
          continue;
        }
      }
      if (inc.type === 'burning' || FIRE_NPCS.includes(inc.type) && (inc.burning || inc.burnInjury)) continue;
      if (inc.person !== undefined && s.people.some((p) => p.id === inc.person && (p.burning || p.burnInjury))) continue;
      if (TOWER_ACTORS.includes(inc.type)) continue;
      for (const flight of [
        { field: 'dumpFlight', done: 'dumpDone', splash: 'dumpSplashT', achievement: 'event:dumpAPoo', name: 'Dump-a-poo', past: 'Dump-a-poo landed on the corpse: +1000 joy!' },
        { field: 'peeFlight', done: 'peeDone', splash: 'peeSplashT', achievement: 'event:dumpAPee', name: 'Dump-a-pee', past: 'Dump-a-pee landed on the corpse: "rest in piss" +1000 joy!' },
      ]) {
        if (inc[flight.splash] > 0) {
          inc[flight.splash] = Math.max(0, inc[flight.splash] - dt);
          if (!inc[flight.splash]) delete inc[flight.splash];
        }
        if (!inc[flight.field]) continue;
        if (inc.floor !== C.MIN_FLOOR || Math.abs(inc.x - doorX(C.ELEVATORS.findIndex((e) => e.service))) > 2 || inc.escortedBy) {
          delete inc[flight.field];
          emit(s, 'alarm', flight.name + ' missed because the corpse moved.', {
            floor: inc.floor, x: inc.x, dumpLanded: inc.id,
          });
          continue;
        }
        inc[flight.field].t = Math.min(4, inc[flight.field].t + dt);
        if (inc[flight.field].t < 4) continue;
        delete inc[flight.field];
        inc[flight.done] = true;
        inc[flight.splash] = 1;
        s.joyTotal += 1000;
        s.stats.joyDay += 1000;
        unlockAchievement(s, flight.achievement);
        emit(s, 'good', flight.past, { floor: inc.floor, x: inc.x, dumpLanded: inc.id });
      }
      if (inc.type === 'bum' && inc.bumShower && inc.knockoutT > 0) {
        Object.assign(inc.bumShower, { phase: 'done', timer: 0, queueOrder: null });
      }
      if (inc.type === 'cat') {
        const burning = s.incidents.some((fire) => fire.type === 'fire' && fire.floor === inc.floor &&
          Math.abs(fire.x - inc.x) <= fireRadius(fire));
        if (burning) {
          inc.fireExposure = Math.min(5, (inc.fireExposure || 0) + dt);
          if (inc.fireExposure >= 5 - 1e-7) {
            recordCasualty(s, 'Lost cat', 'npc', inc.floor, inc.x, 'Fire', inc.id);
            clearIncidentAssignments(s, inc);
            s.incidents.splice(s.incidents.indexOf(inc), 1);
            addIncident(s, 'petcorpse', inc.floor, inc.x, { animal: 'cat', animalId: null });
            continue;
          }
        } else delete inc.fireExposure;
      }
      if (STAINABLE_NPCS.includes(inc.type) && !inc.hidden && !inc.escortedBy &&
          !(inc.knockoutT > 0) && inc.lift?.phase !== 'riding' &&
          s.incidents.some((fire) => fire.type === 'fire' && fire.floor === inc.floor &&
            Math.abs(inc.x - fire.x) <= fireRadius(fire))) {
        walk(inc, inc.x, T.walkSpeed, dt, s);
        continue;
      }
      if (inc.blastRagT > 0) inc.blastRagT = Math.max(0, inc.blastRagT - dt);
      if (inc.blastKoT > 0) {
        inc.blastKoT = Math.max(0, inc.blastKoT - dt);
        if (!inc.blastKoT) delete inc.blastKoT;
        continue;
      }
      if (inc.type === 'mess' && inc.kind === 'blood stain') {
        for (const person of s.people) {
          if (C.PERSON_KINDS[person.kind]?.animal || person.floor !== inc.floor ||
              ['riding', 'trapped', 'stairs', 'injured'].includes(person.state) || heldHostage(s, person.id) ||
              Math.abs(person.x - inc.x) > 40 || inc.seenBlood.includes(person.id)) continue;
          inc.seenBlood.push(person.id);
          s.joyTotal = Math.max(0, s.joyTotal - 10);
          s.stats.joyDay = Math.max(0, s.stats.joyDay - 10);
        }
      }
      if (inc.type === 'mess' && inc.kind === 'poo burst') disgustAtPoo(s, inc);
      updateSkidmarks(s, inc, dt);
      updateBodilyAnimation(inc, dt);
      if (inc.vomitT > 0) {
        inc.vomitT = Math.max(0, inc.vomitT - dt);
        if (inc.vomitT < 1e-7) delete inc.vomitT;
      }
      if (inc.porkShaft) {
        inc.porkShaft.t = Math.min(4, inc.porkShaft.t + dt);
        inc.floor = Math.round(porkShaftFloor(inc.porkShaft.t));
        if (inc.porkShaft.t >= 4) {
          const x = inc.x;
          porkShaftImpact(s, x, inc.id);
          if (isPorkCorpse(inc)) {
            inc.shaftDropper = inc.porkShaft.dropper;
            delete inc.porkShaft;
            inc.porkShaftDropped = true;
            s.joyTotal += 50;
            s.stats.joyDay += 50;
            unlockAchievement(s, 'event:porkDrop');
            emit(s, 'good', 'Porkhead landed on B2. +50 joy!', { floor: C.MIN_FLOOR, x });
            continue;
          }
          resolveIncident(s, inc, 'fell down the service shaft');
          recordCasualty(s, C.INCIDENTS.porkhead.name, 'special', C.MIN_FLOOR, x, 'Service shaft fall', inc.id, 'porkhead');
          const corpse = addIncident(s, 'corpse', C.MIN_FLOOR, x, {
            victim: C.INCIDENTS.porkhead.name, crewVictim: null, sceneVictim: true, timer: null, porkShaftDropped: true,
            shaftDropper: inc.porkShaft.dropper,
          });
          retargetAttachedDynamite(s, inc, corpse);
          shitHappens(s, C.INCIDENTS.corpse.shp, 'corpse uncollected');
          unlockAchievement(s, 'event:porkDrop');
          emit(s, 'alarm', 'Porkhead landed on B2. Call the coroner!', { floor: C.MIN_FLOOR, x });
        }
        continue;
      }
      if (inc.porkCarrier) {
        const carrier = s.crew.find((c) => c.id === inc.porkCarrier);
        if (carrier && carrier.hp > 0 && !carrier.exhausted &&
            !['dead', 'down', 'hospital', 'hidden', 'sleeping'].includes(carrier.state) &&
            ['porkBin', 'porkShaft'].includes(carrier.goal?.intent?.type) && carrier.goal.intent.id === inc.id &&
            !inc.escortedBy && !inc.detained && !policeHolding(s, inc)) {
          inc.floor = carrier.floor;
          inc.x = carrier.x;
          continue;
        }
        delete inc.porkCarrier;
      }
      if (!inc.hauntFlee) maybeDarkPanic(s, inc, dt);
      if (updateTerror(s, inc, dt)) {
        inc.age += dt;
        if (harasserVisitOver(s, inc)) {
          resolveIncident(s, inc, inc.type === 'porkhead' ? 'left at 17:00' :
            inc.departureMinute === undefined ? 'left after three minutes' : 'left after their visit');
        } else if (inc.type === 'marauder' && inc.age >= T.marauderVisitSeconds - 1e-7) {
          resolveIncident(s, inc, 'left after five minutes');
        }
        continue;
      }
      if (HARASSER_TYPES.includes(inc.type) && inc.knockoutT > 0 && inc.routine === 'using') {
        inc.routine = 'toilet';
        inc.routineT = 0;
      }
      if (inc.type === 'santa' && inc.santaWcT > 0 &&
          (inc.knockoutT > 0 || inc.detained || inc.escortedBy || policeHolding(s, inc))) inc.santaWcT = 0;
      if (inc.escortedBy || inc.detained || policeHolding(s, inc)) {
        if (inc.type === 'bum' && inc.bumShower) {
          Object.assign(inc.bumShower, { phase: 'done', timer: 0, queueOrder: null });
        }
        continue;
      }
      if (inc.hauntFlee && !(inc.knockoutT > 0) && !inc.escortedBy && !inc.detained) {
        if (inc.floor === 0) {
          if (walk(inc, 10, T.walkSpeed * 2, dt, s)) resolveIncident(s, inc, 'fled from a haunting ghost');
        } else if (walk(inc, STAIRS_CX, T.walkSpeed * 2, dt, s)) {
          inc.hauntFlee.stairs += dt * 2;
          if (inc.hauntFlee.stairs >= T.stairsSecondsPerFloor) {
            inc.hauntFlee.stairs = 0;
            inc.floor += inc.floor > 0 ? -1 : 1;
          }
        }
        continue;
      }
      if (inc.patrolFlee && !(inc.knockoutT > 0)) {
        if (walk(inc, STAIRS_CX, T.walkSpeed * 2, dt, s)) {
          inc.patrolFlee.stairs += dt * 2;
          if (inc.patrolFlee.stairs >= T.stairsSecondsPerFloor) {
            inc.floor += inc.floor > 0 ? -1 : 1;
            delete inc.patrolFlee;
          }
        }
        continue;
      }
      if (inc.danielKnockoutT > 0) {
        inc.danielKnockoutT = Math.max(0, inc.danielKnockoutT - dt);
        if (inc.danielKnockoutT < 1e-7) {
          resolveIncident(s, inc, 'recovered after the encounter with Daniel S.');
          continue;
        }
      }
      if (['drunk', 'drugvisitor', 'furious'].includes(inc.type)) {
        const person = s.people.find((p) => p.id === inc.person);
        if (person && person.state === 'injured') {
          inc.floor = person.floor;
          inc.x = person.x;
          continue;
        }
      }
      const def = C.INCIDENTS[inc.type];
      if (inc.knockoutT > 0) {
        if (inc.type === 'grinch') dropGrinchPresents(s, inc);
        inc.age += dt;
        if (inc.type === 'ghost') {
          const janitors = crewNear(s, inc, 18).filter((c) => c.role === 'janitor' && canHelp(c, inc));
          janitors.forEach((c) => { c.task = inc.id; });
          inc.progress += janitors.reduce((total, c) => total + crewWork(s, c), 0) * Math.min(dt, inc.knockoutT);
          if (inc.progress >= C.INCIDENTS.ghost.work - 1e-7) {
            janitors.forEach((c) => awardCrewXp(s, c));
            resolveIncident(s, inc, 'swept away by a janitor');
            continue;
          }
        }
        if (inc.knockoutCause !== undefined && ((inc.type === 'marauder' && inc.age >= T.marauderVisitSeconds - 1e-7) ||
            harasserVisitOver(s, inc))) {
          resolveIncident(s, inc, inc.type === 'marauder' ? 'left after five minutes' :
            inc.type === 'porkhead' ? 'left at 17:00' :
              inc.departureMinute === undefined ? 'left after three minutes' : 'left after their visit');
        } else {
          inc.knockoutT = Math.max(0, inc.knockoutT - dt);
          if (inc.knockoutT < 1e-7) {
            clearDanielRevivalAssignments(s, 'incident', inc.id);
            if (inc.knockoutCause === undefined && BULLY_PAIR.includes(inc.type) && inc.departureMinute === undefined) {
              inc.age = Math.min(inc.age, T.harasserVisitSeconds - 1e-6);
            }
            if (inc.knockoutCause === undefined && inc.type === 'marauder') {
              inc.age = Math.min(inc.age, T.marauderVisitSeconds - 1e-6);
            }
            delete inc.knockoutT;
            if (inc.type === 'ghost') {
              inc.progress = 0;
              clearIncidentAssignments(s, inc);
            }
            emit(s, 'info', inc.knockoutCause === 'towerShootout' ?
              C.INCIDENTS[inc.type].name + ' recovered after the tower shootout.' :
              inc.knockoutCause === 'crew' || inc.knockoutCause === 'children' ||
              inc.knockoutCause === 'patrol' || inc.knockoutCause === 'victim' ||
              inc.knockoutCause === 'ghost' || inc.knockoutCause === 'santa' || inc.knockoutCause === 'darkness' ?
              C.INCIDENTS[inc.type].name + ' recovered from the knockout.' :
              C.INCIDENTS[inc.type].name + ' recovered after the encounter with Daniel S.');
            delete inc.knockoutCause;
          }
        }
        continue;
      }
      if (inc.type === 'disruptor') updateDisruptor(s, inc, dt);
      inc.age += dt;
      if (inc.type === 'scumbag' || inc.type === 'marauder') {
        updateTroublemaker(s, inc, dt);
        if (!s.incidents.includes(inc)) continue;
      }
      if (inc.type === 'daniel') {
        updateDaniel(s, inc, dt);
        if (!s.incidents.includes(inc)) continue;
      }
      if (HARASSER_TYPES.includes(inc.type)) {
        updateHarasser(s, inc, dt);
        if (!s.incidents.includes(inc)) continue;
      }
      if (inc.type === 'santa') {
        updateSanta(s, inc, dt);
        if (!s.incidents.includes(inc)) continue;
      }
      if (inc.type === 'grinch') {
        updateGrinch(s, inc, dt);
        if (!s.incidents.includes(inc)) continue;
      }
      if (inc.type === 'mess' && inc.foul && Math.floor((inc.age + 1e-7) / 10) > Math.floor((inc.age - dt + 1e-7) / 10)) {
        shitHappens(s, 3, /vomit/.test(inc.kind) ? 'uncleaned vomit' :
          inc.kind === 'dirty toilet' ? 'uncleaned dirty toilet' :
          inc.kind === 'canteen poo' ? 'uncleaned canteen poo' :
          inc.kind === 'panic pee' ? 'uncleaned panic pee' : 'uncleaned vandal poo');
      }
      if (inc.type === 'corpse') {
        const previousRot = Math.max(0, inc.age - dt - T.corpseRotSeconds);
        const rot = Math.max(0, inc.age - T.corpseRotSeconds);
        if (inc.age >= T.corpseRotSeconds && inc.age - dt < T.corpseRotSeconds) emit(s, 'alarm', '🪰 ' + inc.victim + ' is attracting flies. Call the coroner!');
        if (Math.floor((rot + 1e-7) / T.corpseShpSeconds) > Math.floor((previousRot + 1e-7) / T.corpseShpSeconds)) {
          shitHappens(s, 2, inc.victim + ' remains uncollected');
        }
        continue;
      }
      if (inc.type === 'roofdamage') {
        if (Math.floor((inc.age + 1e-7) / T.roofShpSeconds) > Math.floor((inc.age - dt + 1e-7) / T.roofShpSeconds)) {
          shitHappens(s, 2 * Math.min(4, s.roofScars.length), 'unrepaired building damage');
        }
        continue;
      }
      if (inc.type === 'fire' && Math.floor(inc.age / 10) > Math.floor((inc.age - dt) / 10)) {
        shitHappens(s, 5, inc.source === 'explosion' ? 'small fire remains' : 'fire is spreading');
      }
      if (inc.type === 'fire') {
        inc.foamT = Math.max(0, (inc.foamT || 0) - dt);
        if (inc.source !== 'explosion') {
          inc.growT = Math.min(T.fireGrowSeconds, inc.growT + dt);
          if (inc.growT >= T.fireGrowSeconds - 1e-7 && inc.intensity < 3) {
            inc.intensity++;
            inc.growT = 0;
            emit(s, 'alarm', 'Fire on floor ' + floorLabel(inc.floor) + ' grew to stage ' + inc.intensity + '. The carpet has joined the rebellion.');
          }
          inc.spreadT += dt;
          if (inc.spreadT >= T.fireSpreadSeconds - 1e-7) {
            inc.spreadT = 0;
            const floors = [inc.floor - 1, inc.floor + 1].filter((f) => f >= 0 && f < C.FLOORS &&
              !s.incidents.some((other) => other.type === 'fire' && other.floor === f));
            if (floors.length) startFire(s, 'spread', pick(s, floors), inc.x);
          }
        }
      }
      if (inc.type === 'ghost') updateGhostAttack(s, inc, dt);
      // calmed ghosts drift to B1 and are harmless until the calm runs out
      if (inc.type === 'ghost' && inc.calmT > 0) {
        inc.hauntTarget = null;
        inc.hauntAttached = false;
        updateCalmedGhost(s, inc, dt);
        continue;
      }
      // moving incidents
      if (inc.type === 'ghost' && inc.haunting && !inc.hidden && (inc.responder === null || inc.hauntAttached)) {
        updateHaunting(s, inc, dt);
      } else if (inc.type === 'ghost' && inc.basement) {
        inc.moveT -= dt;
        if (inc.moveT <= 0 && inc.responder === null) {
          inc.mode = pick(s, inc.hidden ? ['idle', 'chase'] : ['hidden', 'idle', 'chase']);
          inc.hidden = inc.mode === 'hidden';
          inc.moveT = rint(s, 6, 14);
          if (inc.hidden) {
            inc.floor = 0;
            inc.x = 49;
          } else {
            const targets = s.people.filter((p) => ['walkIn', 'waiting', 'walkOut'].includes(p.state) && !p.frozenBy);
            const target = targets.length ? pick(s, targets) : null;
            inc.floor = target ? target.floor : rint(s, 0, 5);
            inc.x = inc.mode === 'chase' && target ? clamp(target.x - 60, 20, C.WORLD_W - 20) : wingX(s);
            inc.target = target ? target.id : null;
          }
        }
        if (!inc.hidden && inc.mode === 'chase' && inc.responder === null) {
          const target = s.people.find((p) => p.id === inc.target && ['walkIn', 'waiting', 'walkOut'].includes(p.state));
          if (target && target.floor === inc.floor) walk(inc, target.x, T.walkSpeed * 1.25, dt, s);
        }
      } else if (inc.type === 'ghost' && inc.staffGhost) {
        inc.staffRoamT = Math.max(0, inc.staffRoamT - dt);
        if (inc.staffRoamT === 0 && inc.floor === inc.staffTargetFloor &&
            Math.abs(inc.x - inc.staffTargetX) <= 8) {
          const options = inc.staffFloors.filter((floor) => floor !== inc.floor);
          inc.staffTargetFloor = options.length ? pick(s, options) : inc.floor;
          inc.staffTargetX = clamp(inc.staffHomeX + rint(s, -40, 40), 20, C.WORLD_W - 20);
          inc.staffRoamT = rint(s, 6, 14);
        }
        if (inc.floor !== inc.staffTargetFloor) {
          inc.staffStepT += dt;
          while (inc.staffStepT >= T.ghostFloatSeconds) {
            inc.staffStepT -= T.ghostFloatSeconds;
            inc.floor += Math.sign(inc.staffTargetFloor - inc.floor);
            if (inc.floor === inc.staffTargetFloor) break;
          }
        } else {
          walk(inc, inc.staffTargetX, T.walkSpeed, dt, s);
        }
      } else if (inc.type === 'ghost' || inc.type === 'shadow' || inc.type === 'cat') {
        inc.phase += dt * (inc.type === 'cat' ? 0.9 : 0.5);
        const targetX = clamp(inc.home + Math.sin(inc.phase) * 40, 20, C.WORLD_W - 20);
        if (dt > 0) walk(inc, targetX, Math.abs(targetX - inc.x) / dt, dt, s);
      }
      if (inc.type === 'ghost' && !inc.hidden) {
        if (!inc.staffGhost) ghostEncounters(s, inc);
        if (inc.knockoutT > 0) continue;
        if (!inc.seenCrew) inc.seenCrew = [];
        s.crew.forEach((c) => {
          if (c.state === 'dead' || c.state === 'hidden' || c.state === 'sleeping' || c.state === 'hospital' || c.state === 'down' || c.state === 'riding' || c.state === 'stairs' || c.floor !== inc.floor ||
              Math.abs(c.x - inc.x) > 55 || inc.seenCrew.indexOf(c.id) !== -1) return;
          inc.seenCrew.push(c.id);
          c.stamina = Math.max(0, c.stamina - T.ghostStaminaShock);
          if (!isDark(s)) c.terrified = T.ghostFearSeconds;
          emit(s, 'alarm', '👻 ' + c.name + ' saw a ghost: -' + T.ghostStaminaShock + ' stamina!');
        });
        if (inc.basement) s.people.forEach((p) => {
          if (!p.frozenBy && ['walkIn', 'waiting', 'walkOut'].includes(p.state) && p.floor === inc.floor && Math.abs(p.x - inc.x) < 28 &&
              !C.PERSON_KINDS[p.kind].animal) {
            p.frozenBy = inc.id;
            p.freezeT = 0;
            p.scared = 1;
            emit(s, 'horror', '🥶 ' + p.name + ' is frozen with fright! Call an exorcist.', { floor: p.floor, x: p.x });
          }
        });
      }
      if (inc.type === 'bum') {
        const r = inc.responder !== null ? s.responders.find((x) => x.id === inc.responder) : null;
        // he keeps hopping between cabs until the police are actually in the building
        if ((!r || r.phase === 'arriving') && !securityWorkers(s, inc).length) {
          if (!updateBumShower(s, inc, dt)) {
            inc.hopT -= dt;
            if (inc.hopT <= 0) {
              inc.hopT = 18;
              const options = s.elevators.filter((e) => !e.service && !e.falling);
              const e = pick(s, options);
              if (!e) continue;
              const f = pick(s, e.floors.filter((floor) => floor >= 0));
              if (f === undefined) continue;
              inc.floor = f;
              inc.x = doorX(e.idx) + 8;
              if (e.dirt >= 75 && !s.incidents.some((other) => other.type === 'roaches' && other.elev === e.id) && rnd(s) < 0.3) {
                infestRoaches(s, f, doorX(e.idx), e.id);
              }
              if (e.dirt >= 75 && rnd(s) < 0.03) infestRats(s, f, doorX(e.idx), e.id);
              if (!e.soiled) {
                e.soiled = 'stench';
                dirty(s, e, 35);
                emit(s, 'alarm', '🧔 The bum rode elevator ' + e.id + ' to floor ' + floorLabel(f) + '. The cab STINKS — no joy until cleaned!');
                shitHappens(s, 4, 'bum soiled cab ' + e.id);
              }
              const bin = s.bins.find((other) => other.floor === f && other.fill >= C.BIN_CAPACITY);
              if (bin) {
                inc.x = bin.x;
                infestRoaches(s, f, bin.x);
                if (rnd(s) < 0.03) infestRats(s, f, bin.x);
              }
            }
          }
        } else if (inc.bumShower && inc.bumShower.phase !== 'done') {
          Object.assign(inc.bumShower, { phase: 'done', timer: 0, queueOrder: null });
        }
        s.people.forEach((p) => {
          if (p.floor === inc.floor && Math.abs(p.x - inc.x) < 40 && p.state !== 'riding') p.mood = Math.max(0, p.mood - 4 * dt);
        });
      }
      if (inc.type === 'possessed') {
        const e = elevById(s, inc.elev);
        if (e) {
          inc.floor = Math.round(e.pos);
          inc.x = doorX(e.idx);
        }
      }
      if (inc.type === 'drunk' || inc.type === 'drugvisitor' || inc.type === 'furious') {
        const person = s.people.find((p) => p.id === inc.person);
        if (!person) {
          resolveIncident(s, inc, 'left the building');
          continue;
        }
        inc.floor = person.floor;
        inc.x = person.x;
        if (inc.type === 'furious') furiousTrouble(s, inc, person);
      }
        const npcKnockout = inc.type === 'injury' && Number.isInteger(inc.personVictim) &&
        (inc.danielKnockoutT > 0 || injurySeverity(inc) === 'medium');
      const near = (inc.hidden || (inc.type === 'ghost' && inc.basement) ? [] : crewNear(s, inc, 18))
        .filter((c) => (!npcKnockout || c.role === 'medic' || c.follow === inc.id || c.goal?.intent?.id === inc.id) &&
          (inc.type !== 'dispenserfault' || inc.responder === null && canHelp(c, inc)));
      if (inc.type !== 'injury' || !inc.stabilized) near.forEach((c) => (c.task = inc.id));
      if (workSecurity(s, inc, dt)) continue;
      let paused = false;

      if (inc.type === 'shadow') {
        s.crew.forEach((c) => {
          if (c.state !== 'dead' && c.state !== 'hidden' && c.state !== 'down' && c.state !== 'hospital' && c.state !== 'sleeping' && c.state !== 'riding' && c.state !== 'stairs' && c.floor === inc.floor && Math.abs(c.x - inc.x) < 70) {
            c.hp -= 7 * dt;
            c.hurt = 0.3;
          }
        });
      }
      if ((inc.type === 'ghost' && !inc.hidden) || inc.type === 'shadow' || inc.type === 'intruder') {
        s.people.forEach((p) => {
          if (p.kind !== 'drunk' && p.floor === inc.floor && Math.abs(p.x - inc.x) < 45 && p.state !== 'riding') {
            p.scared = 1;
            p.mood = Math.max(0, p.mood - 10 * dt);
          }
        });
      }

      // work by crew
      let work = 0;
      const workers = [];
      for (const c of near) {
        const before = work;
        if (inc.type === 'trapped') {
          // only the rescue team can open a cab stuck between floors
        } else if (['malfunction', 'dispenserfault', 'overheat', 'lightsout', 'showerjam'].includes(inc.type)) {
          work += c.role === 'technician' ? 1 : 0;
        } else if (inc.type === 'injury') {
          work += canHelp(c, inc) ? 1 : 0;
        } else if (inc.type === 'mess' || inc.type === 'toiletjam') {
          work += c.role === 'janitor' ? 1 : 0;
        } else if (inc.type === 'rat') {
          work += c.role === 'janitor' || c.role === 'manager' ? 1 : 0;
        } else if (inc.type === 'ghost') {
          if (c.role === 'manager') work += 1;
        } else if (inc.type === 'disruptor') {
          if (c.role === 'manager') work += 1;
        } else if (inc.type === 'cat') {
          if (c.role === 'janitor' || c.role === 'manager') work += 1;
        } else if (inc.type === 'intruder' || inc.type === 'robber') {
          if (c.role === 'manager') paused = true;
        }
        if (work > before) {
          work += crewWork(s, c) - 1;
          workers.push(c);
        }
      }
      if (inc.type === 'injury') {
        if (inc.burnVictim && burnVictim(s, inc.burnVictim)?.burning) {
          if (inc.timer !== null) {
            inc.timer = Math.max(0, inc.timer - dt);
            if (inc.timer <= 0) deadline(s, inc);
          }
          continue;
        }
        if (injurySeverity(inc) === 'light' && Math.floor((inc.age - dt) / 20) < Math.floor(inc.age / 20)) {
          shitHappens(s, 1, inc.victim + ' is still waiting for help');
        }
        if (npcKnockout && !inc.stabilized && workers.length) {
          const worker = workers.reduce((best, c) => knockoutRevivalSeconds(c) < knockoutRevivalSeconds(best) ? c : best);
          inc.progress += def.work * dt / knockoutRevivalSeconds(worker);
          if (inc.progress >= def.work - 1e-7) {
            awardCrewXp(s, worker);
            resolveIncident(s, inc, 'revived by the crew', true);
            continue;
          }
        } else if (!inc.stabilized && work > 0) {
          inc.progress += work * dt;
          if (inc.progress >= def.work) {
            workers.forEach((c) => awardCrewXp(s, c));
            if (inc.carAccident) {
              resolveIncident(s, inc, 'revived by the medic');
              continue;
            } else if (injurySeverity(inc) === 'serious') {
              inc.stabilized = true;
              clearIncidentAssignments(s, inc, true);
              positiveTask(s, 1);
              emit(s, 'good', '🩹 ' + inc.victim + ' stabilized. Waiting for the ambulance...');
            } else {
              resolveIncident(s, inc, injurySeverity(inc) === 'medium' ? 'revived by the crew' : 'treated by the crew');
              continue;
            }
          }
        }
      } else if (def.work > 0 && work > 0) {
        inc.progress += work * dt;
        if (inc.progress >= def.work) {
          if (inc.type === 'disruptor' && !tackleDisruptor(s, workers.find((c) => c.role === 'manager'))) return;
          if (inc.type === 'cat') {
            unlockAchievement(s, 'catch:cat');
            emit(s, 'animalCaught', null, { animal: 'cat', floor: inc.floor, x: inc.x, face: 1 });
          }
          if (inc.type === 'rat') {
            emit(s, 'animalCaught', null, { animal: 'rat', floor: inc.floor, x: inc.x, face: 1 });
          }
          if (inc.type === 'ghost') {
            if (rnd(s) >= C.GHOST_TIERS[inc.tier].managerCalmChance) {
              inc.progress = 0;
              emit(s, 'info', '👔 ' + workers.map((c) => c.name).join(' & ') + ' failed to calm the ' + C.GHOST_TIERS[inc.tier].name + '. Try again!', { floor: inc.floor, x: inc.x });
              continue;
            }
            workers.forEach((c) => awardCrewXp(s, c));
            calmGhost(s, inc);
            continue;
          }
          workers.forEach((c) => awardCrewXp(s, c));
          if (inc.type === 'overheat' && rnd(s) < 0.15) {
            const tech = near.find((c) => c.role === 'technician');
            if (tech) {
              tech.hp -= 35;
              tech.hurt = 0.5;
              emit(s, 'alarm', '⚡ ' + tech.name + ' got an electric shock!');
              emit(s, 'gore', null, { floor: tech.floor, x: tech.x, size: 1, words: ['BZZZT!', 'CRISPY!'], zap: true });
            }
          }
          if (inc.type === 'disruptor') {
            collectCaptured(s, inc);
            continue;
          }
          const toiletWorker = inc.type === 'toiletjam' && workers.find((c) => c.follow === inc.id);
          resolveIncident(s, inc, 'handled by ' + near.map((c) => c.name).join(' & '));
          if (toiletWorker) {
            const mess = dirtyToilet(s, inc.floor);
            if (mess && !s.crew.some((c) => c !== toiletWorker &&
                (c.follow === mess.id || c.goal?.intent?.id === mess.id))) {
              commandCrew(s, toiletWorker.id, mess.floor, mess.x, { type: 'incident', id: mess.id });
            }
          }
          continue;
        }
      }

      // trapped people panic
      if (inc.type === 'trapped') {
        const e = elevById(s, inc.elev);
        inc.trappedT += dt;
        if (e) {
          for (const id of e.riders) {
            const p = getAgent(s, id);
            if (!p || p.role || isResponder(p) || p.escortedBy || p.lift?.phase === 'riding' || cabinProtects(e, p)) continue;
            p.mood = Math.max(0, p.mood - 2.5 * dt);
            if (p.kind === 'claustro') {
              p.trappedT = (p.trappedT || 0) + dt;
              if (p.trappedT >= C.PERSON_KINDS.claustro.trappedDeath) {
                const location = { x: doorX(e.idx), floor: Math.round(e.pos) };
                const text = p.name + ' died of a panic attack in elevator ' + e.id + '.';
                if (!staffDeath(s, p, text, location)) visitorDeath(s, p, p.name, location.floor, location.x, null, null, 'Panic attack');
                if (s.over) return;
              }
            }
          }
          if (!inc.fainted && inc.trappedT >= T.trappedFaintAfter && e.oxygen > 0) {
            inc.fainted = true;
            const pid = e.riders.find((id) => s.people.some((p) => p.id === id && !p.escortedBy && !cabinProtects(e, p)));
            if (pid !== undefined) {
              const p = getAgent(s, pid);
              e.riders.splice(e.riders.indexOf(pid), 1);
              if (p.staffId) {
                p.floor = Math.round(e.pos);
                p.x = doorX(e.idx) + 14;
                const injury = spawnInjury(s, p.floor, p.x, p.name + ' (fainted in the cab)');
                injury.personVictim = p.id;
                Object.assign(p, { state: 'injured', injury: injury.id });
              } else {
                s.people.splice(s.people.indexOf(p), 1);
                spawnInjury(s, Math.round(e.pos), doorX(e.idx) + 14, p.name + ' (fainted in the cab)');
              }
            }
          }
        }
      }
      if (inc.type === 'mess' && !slipperyMess(inc)) {
        inc.slipT += dt;
        if (inc.slipT >= 25) {
          inc.slipT = 0;
          if (rnd(s) < 0.3 && !s.incidents.some((i) => i.type === 'injury' && i.floor === inc.floor)) {
            spawnInjury(s, inc.floor, inc.x + 8, pick(s, C.PEOPLE_NAMES) + ' (slipped)');
          }
        }
      }
      if (inc.type === 'cat' && inc.age > 120) {
        s.incidents.splice(s.incidents.indexOf(inc), 1);
        clearIncidentAssignments(s, inc);
        emit(s, 'info', '🐈 The cat went home by itself. No bonus.');
        continue;
      }

      // deadlines
      if (inc.timer !== null && !(inc.type === 'injury' && (inc.stabilized || injurySeverity(inc) !== 'serious')) && !paused) {
        inc.timer -= dt;
        if (inc.timer <= 0) deadline(s, inc);
      }
      inc.paused = paused || (inc.type === 'injury' && inc.stabilized);
      if (s.over) return;
    }
  }

  function deadline(s, inc) {
    const i = s.incidents.indexOf(inc);
    if (i !== -1 && inc.type !== 'injury') {
      s.incidents.splice(i, 1);
      clearIncidentAssignments(s, inc);
    }
    switch (inc.type) {
      case 'injury': {
        const fireDeath = !!inc.burnVictim;
        clearIncidentAssignments(s, inc);
        if (inc.burnVictim && !['person', 'crew'].includes(inc.burnVictim.kind)) {
          const victim = burnVictim(s, inc.burnVictim);
          if (victim) {
            delete victim.burnInjury;
            clearBurning(s, victim);
            if (inc.burnVictim.kind === 'alien') {
              killAlien(s, victim, 'died from burns');
              s.incidents.splice(s.incidents.indexOf(inc), 1);
            } else if (inc.burnVictim.kind === 'patrol') {
              killPatrolMember(s, victim);
              s.incidents.splice(s.incidents.indexOf(inc), 1);
            } else {
              clearIncidentAssignments(s, victim);
              s.incidents.splice(s.incidents.indexOf(victim), 1);
              visitorDeath(s, null, burnName(victim), inc.floor, inc.x, inc, victim.type);
            }
          }
          break;
      }
        if (inc.burnVictim) {
          const victim = burnVictim(s, inc.burnVictim);
          if (victim) {
            clearBurning(s, victim);
            delete victim.burnInjury;
          }
        }
        if (inc.crewVictim !== null) {
          const c = s.crew.find((x) => x.id === inc.crewVictim);
          if (!c) {
            gameOver(s, 'death', inc.victim + ' died waiting for help.', { x: inc.x, floor: inc.floor });
            break;
          }
          releaseCrewService(s, c, c.task);
          recordCasualty(s, c.name, 'staff', inc.floor, inc.x, fireDeath ? 'Burns' : 'Untreated injury', c.id, null, c.role);
          Object.assign(c, { state: 'dead', hp: 0, goal: null, goalQueue: [], task: null, follow: null, exhausted: false, sleepRemaining: 0, terrified: 0, item: null, buff: 0, floor: inc.floor, x: inc.x });
          c.seat = null;
          c.socialRemaining = 0;
          s.elevators.forEach((e) => { e.riders = e.riders.filter((id) => id !== c.id); });
          Object.assign(inc, { type: 'corpse', age: 0, timer: null, progress: 0, stabilized: false, responder: null, victim: c.name });
          unlockAchievement(s, 'incident:corpse');
          delete inc.carAccident;
          shitHappens(s, C.INCIDENTS.corpse.shp, c.name + ' died');
          emit(s, 'alarm', '⚰️ ' + c.name + ' died. Call the coroner.', { floor: inc.floor, x: inc.x });
          if (c.role === 'manager') gameOver(s, 'death', 'The manager died on floor ' + floorLabel(inc.floor) + '. Without you, the tower has no ruler.', { x: inc.x, floor: inc.floor });
          else if (fireDeath && !s.crew.some((worker) => worker.role === c.role && worker.state !== 'dead')) {
            gameOver(s, 'death', 'No ' + C.ROLES[c.role].name + ' staff remain after the fire.', { x: inc.x, floor: inc.floor });
          }
        } else {
          const victim = s.people.find((p) => p.id === inc.personVictim);
          const text = inc.victim + ' died on floor ' + floorLabel(inc.floor) + ' waiting for help.';
          if (victim?.staffId) {
            s.incidents.splice(s.incidents.indexOf(inc), 1);
            staffDeath(s, victim, text, { x: inc.x, floor: inc.floor });
          } else visitorDeath(s, victim, victim?.name || inc.victim, inc.floor, inc.x, inc);
        }
        break;
        }
      case 'overheat':
        shitHappens(s, 20, 'blackout');
        s.blackout = 20;
        s.people.forEach((p) => (p.mood = Math.max(0, p.mood - 20)));
        emit(s, 'alarm', '🔌 BLACKOUT! Servers on floor ' + floorLabel(inc.floor) + ' fried. All elevators frozen!');
        emit(s, 'sfx', null, { sfx: 'blackout' });
        startFire(s, 'server', inc.floor, inc.x);
        break;
      case 'intruder':
        emit(s, 'alarm', '🔪 The intruder attacked someone on floor ' + floorLabel(inc.floor) + ' and fled!');
        spawnInjury(s, inc.floor, inc.x, pick(s, C.PEOPLE_NAMES) + ' (attacked)');
        break;
      case 'robber': {
        const loot = s.difficulty === 'hardcore' ?
          Math.min(Math.max(0, s.money), Math.max(50, Math.round(s.money * 0.25))) : 0;
        s.money -= loot;
        shitHappens(s, 15, 'robbery');
        emit(s, 'alarm', '💰 The robber escaped with $' + loot + ' from the floor ' + floorLabel(inc.floor) + ' dispenser!');
        emit(s, 'float', '-$' + loot, { floor: inc.floor, x: inc.x, color: '#ff4444' });
        const d = s.dispensers.find((x) => x.floor === inc.floor);
        if (d) d.cooldown = 90;
        break;
      }
      case 'shadow':
        emit(s, 'horror', '👤 The Shadow took someone on floor ' + floorLabel(inc.floor) + '...');
        spawnInjury(s, inc.floor, inc.x, pick(s, C.PEOPLE_NAMES) + ' (cursed)');
        break;
      case 'possessed': {
        const e = elevById(s, inc.elev);
        if (e) {
          e.possessed = false;
          e.parts.cable = Math.min(e.parts.cable, 8);
          e.pos = Math.round(e.pos);
          if (!e.abilities.includes('unjammable')) breakdown(s, e, e.pos);
          emit(s, 'horror', '😈 The demon left elevator ' + e.id + ' — its cable is almost torn! Repair it NOW.');
        }
        break;
      }
    }
  }

  // Rescue team pulls trapped occupants out; the broken cab still needs a technician.
  function evacuate(s, inc) {
    const e = elevById(s, inc.elev);
    const i = s.incidents.indexOf(inc);
    if (i !== -1) s.incidents.splice(i, 1);
    clearIncidentAssignments(s, inc);
    s.stats.resolved++;
    if (!e) return;
    const f = Math.round(e.pos);
    for (const id of e.riders.slice()) {
      const p = getAgent(s, id);
      if (!p) continue;
      e.riders.splice(e.riders.indexOf(id), 1);
      p.floor = f;
      p.x = doorX(e.idx) + rint(s, -8, 8);
      if (isResponder(p)) {
        Object.assign(p, { state: 'idle', liftId: null, liftTarget: null });
        syncPoliceEscort(s, p);
        continue;
      }
      if (p.escortedBy) continue;
      if (p.lift?.phase === 'riding') {
        delete p.lift;
        if (p.actor) {
          p.liftCool = 20;
          if (p.type === 'doodlosaur') p.rescued = true;
          continue;
        }
        p.mode = 'roaming';
        p.target = null;
        p.harassT = 0;
        p.liftCooldown = 20;
        continue;
      }
      if (p.role) {
        p.trappedHeartAttackRolled = false;
        p.liftId = null;
        p.liftTarget = null;
        if (p.state === 'dead') {
          addIncident(s, 'corpse', p.floor, p.x, { crewVictim: p.id, victim: p.name });
        } else {
          p.state = 'idle';
          if (p.goal && p.hp > 0) routeCrew(s, p);
        }
        continue;
      }
      p.mood = Math.max(0, p.mood - 15);
      p.patience = Math.max(p.patience, 60);
      p.trappedT = 0;
      if (p.floor === p.dest) {
        p.state = 'walkOut';
        p.tx = roomDoorX(s);
      } else {
        p.state = 'walkIn';
        assignRoute(s, p);
      }
      releaseCabinExposure(s, p);
    }
    emit(s, 'good', '🚒 Rescue team evacuated elevator ' + e.id + '. Now send a technician to repair it.');
    emit(s, 'sfx', null, { sfx: 'resolve' });
    if (e.broken) addIncident(s, 'malfunction', f, doorX(e.idx), { elev: e.id });
  }

  // ---------- responders ----------
  function servicePrice(s, kind) {
    const base = C.SERVICES[kind].price + (kind === 'buildingrepair' ? Math.max(0, (s.roofScars || []).length - 1) * 150 : 0) +
      (kind === 'cleaning' ? (s.upgrades.cleaningCrew3 ? 1200 : s.upgrades.cleaningCrew2 ? 600 : 0) : 0);
    return price(s, base * (s.upgrades.contract ? 0.7 : 1));
  }

  function spectralTeamSize(s) {
    return s.upgrades.spectralCrew4 ? 4 : s.upgrades.spectralCrew3 ? 3 : s.upgrades.spectralCrew2 ? 2 : 1;
  }

  function callService(s, kind, freeCrewId, targetId) {
    const svc = C.SERVICES[kind];
    if (!svc) return { ok: false, msg: 'Unknown service' };
    if (kind === 'vendingrepair' && (s.over || s.won || s.dayEnded)) return { ok: false, msg: 'Vending repair requires an active shift.' };
    if (kind === 'vendingrepair' && !Number.isInteger(targetId)) return { ok: false, msg: 'Select a broken dispenser for repair.' };
    if (kind === 'police' && freeCrewId === undefined && liveAliens(s).some((a) =>
      ['locked', 'negotiating', 'breach'].includes(a.hostage?.phase))) {
      return callAlienPolice(s) || { ok: false, msg: 'Police are already dealing with the aliens.' };
    }
    const caller = freeCrewId === undefined ? null : s.crew.find((c) => c.id === freeCrewId);
    if (kind === 'morguepatrol' && (s.over || s.won || s.dayEnded)) {
      return { ok: false, msg: 'Morgue Patrol requires an active shift.' };
    }
    if (kind === 'morguepatrol' && s.responders.some((r) => r.kind === kind)) {
      return { ok: false, msg: 'Morgue Patrol is already on site.' };
    }
    if (freeCrewId !== undefined) {
      if (kind !== 'rescue' && kind !== 'ambulance') return { ok: false, msg: 'That service has no free crew call.' };
      const status = crewAbilityStatus(s, caller, kind);
      if (!status.ok) return status;
    }
    const needs = s.incidents
      .filter((i) => svc.handles.indexOf(i.type) !== -1 && i.responder === null && i.securityEscort === undefined &&
        !i.porkShaft && !i.dumpFlight && !i.peeFlight &&
        !s.crew.some((c) => c.id === i.porkCarrier && c.goal?.intent?.type === 'porkShaft') &&
        (kind !== 'ambulance' || injurySeverity(i) === 'serious' && !burnVictim(s, i.burnVictim)?.burning))
      .sort((a, b) => (a.timer === null ? 1e9 : a.timer) - (b.timer === null ? 1e9 : b.timer) || a.age - b.age);
    if (targetId !== undefined && ['bugpatrol', 'rodentcontrol', 'vendingrepair'].includes(kind)) {
      const selected = needs.findIndex((inc) => inc.id === targetId);
      if (selected === -1) return { ok: false, msg: kind === 'vendingrepair' ? 'This dispenser is unavailable for repair.' : 'That infestation is no longer available.' };
      if (kind === 'vendingrepair' && s.crew.some((c) => c.goal?.intent?.id === targetId || c.follow === targetId || c.task === targetId ||
          c.goalQueue?.some((goal) => goal.intent?.id === targetId))) {
        return { ok: false, msg: 'A technician is already assigned to this dispenser.' };
      }
      needs.unshift(needs.splice(selected, 1)[0]);
    }
    if (!needs.length) {
      const alienCall = kind === 'police' && freeCrewId === undefined ? callAlienPolice(s) : null;
      if (alienCall) return alienCall;
      return { ok: false, msg: 'Nobody needs the ' + svc.name.toLowerCase() + ' right now. Prank calls are illegal!' };
    }
    if (kind === 'ghostbusters' && s.responders.some((r) => r.kind === kind && !['leaving', 'departing'].includes(r.phase))) return { ok: false, msg: 'The spectral cleanup crew is already on its way.' };
    if (['bugpatrol', 'rodentcontrol'].includes(kind) &&
        s.responders.some((r) => r.kind === kind && !['leaving', 'departing'].includes(r.phase))) {
      return { ok: false, msg: C.SERVICES[kind].name + ' is already on its way.' };
    }
    const price = caller ? 0 : servicePrice(s, kind);
    if (!caller && s.money < price) return { ok: false, msg: 'Not enough money (price rounded for display: ' + formatMoney(price) + ')' };
    s.money -= price;
    if (caller) {
      caller.stamina -= T.crewAbilityStamina[C.CREW_ABILITIES[kind].levels[caller.role]];
      caller.abilityCooldowns[kind] = T.crewAbilityCooldown;
    }
    const inc = needs[0];
    unlockAchievement(s, 'service:' + kind);
    const pest = ['bugpatrol', 'rodentcontrol'].includes(kind);
    const pestPrefix = kind === 'bugpatrol' ? 'bugPatrol' : 'rodentControl';
    const pestTier = pest ? s.upgrades[pestPrefix + '3'] ? 3 : s.upgrades[pestPrefix + '2'] ? 2 : 1 : 0;
    const size = kind === 'morguepatrol' ? 3 : kind === 'ghostbusters' ? spectralTeamSize(s) : pest ? pestTier : 1;
    const team = size > 1 && !pest ? s.nextId : null;
    const pestTargets = pest ? needs.filter((target) => target.floor === inc.floor && Math.abs(target.x - inc.x) <= 48) : null;
    for (let i = 0; i < size; i++) {
      const target = pest ? pestTargets[i] : kind === 'ghostbusters' ? needs[i % needs.length] : needs[i];
      const r = {
        id: s.nextId++,
        kind,
        inc: target ? target.id : null,
        phase: 'arriving',
        t: svc.delay * (s.upgrades.contract ? 0.6 : 1),
        floor: C.MIN_FLOOR,
        x: 0,
        work: 0,
        state: 'idle',
        goal: null,
        liftId: null,
        liftTarget: null,
        stairsT: 0,
        stairsDir: 0,
        waitT: 0,
      };
      if (team !== null) r.team = team;
      if (pest && size > 1) r.pestVisit = { floor: inc.floor, x: inc.x, remaining: pestTier * 30, pending: true, anchorId: inc.id };
      if (kind === 'morguepatrol') r.loaded = 0;
      r.x = responderVehicleX(r);
      if (target && target.responder === null) {
        releaseSnatchForIncident(s, target);
        target.responder = r.id;
        if (target.type === 'ghost' && target.basement) Object.assign(target, { hidden: false, mode: 'idle', moveT: 30 });
      }
      s.responders.push(r);
    }
    if (s.bodySnatches.length) updateBodySnatches(s, 0);
    emit(s, 'info', svc.icon + ' ' + svc.name + (kind === 'buildingrepair' ? ' is booked to repair the building at shift end.' : ' is on the way to floor ' + floorLabel(inc.floor) + '.'));
    emit(s, 'sfx', null, { sfx: 'phone' });
    return { ok: true, msg: svc.name + ' called' + (caller ? ' for free by ' + caller.name : '') };
  }

  function callVendingService(s, managerId) {
    const manager = s.crew.find((c) => c.id === managerId && c.role === 'manager');
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Vending service requires an active shift.' };
    if (!s.upgrades.vendingSync) return { ok: false, msg: 'Purchase Vending Service Sync first.' };
    if (!manager || manager.hp <= 0 || manager.exhausted || manager.terror ||
        ['dead', 'hidden', 'down', 'hospital', 'sleeping', 'riding', 'stairs'].includes(manager.state)) {
      return { ok: false, msg: 'Select an available manager to call the vending service.' };
    }

    if (s.responders.some((r) => r.kind === 'vending')) return { ok: false, msg: 'The vending service is already on its way.' };
    if (!s.dispensers.some((d) => needsRestock(s, d, 'dispenser'))) return { ok: false, msg: 'All dispensers are already full.' };
    const cost = servicePrice(s, 'vending');
    if (s.money < cost) return { ok: false, msg: 'Not enough money for the vending service.' };
    s.money -= cost;
    const r = {
      id: s.nextId++, kind: 'vending', name: 'Vending technician', inc: null,
      phase: 'arriving', t: C.SERVICES.vending.delay * (s.upgrades.contract ? 0.6 : 1),
      floor: C.MIN_FLOOR, x: 0, work: 0, state: 'idle', goal: null,
      liftId: null, liftTarget: null, stairsT: 0, stairsDir: 0, waitT: 0, vendingIndex: 0,
    };
    r.x = responderVehicleX(r);
    s.responders.push(r);
    unlockAchievement(s, 'service:vending');
    emit(s, 'info', 'Vending service is on the way.');
    emit(s, 'sfx', null, { sfx: 'phone' });
    return { ok: true, msg: 'Vending service called.' };
  }

  function callCleaningCrew(s) {
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Cleaning service requires an active shift.' };
    if (!s.upgrades.cleaningCrew1) return { ok: false, msg: 'Purchase Cleaning Crew I first.' };
    if (s.cleaningCallDay === s.day) return { ok: false, msg: 'The cleaning crew has already been called this shift.' };
    if (s.responders.some((r) => r.kind === 'cleaning')) return { ok: false, msg: 'The cleaning crew is already on site.' };
    const cost = servicePrice(s, 'cleaning');
    if (s.money < cost) return { ok: false, msg: 'Not enough money for the cleaning crew.' };
    s.money -= cost;
    s.cleaningCallDay = s.day;
    const roles = s.upgrades.cleaningCrew2 ? ['floor', 'toilet'] : ['all'];
    if (s.upgrades.cleaningCrew3) roles.push('cab');
    for (const role of roles) {
      const r = { id: s.nextId++, kind: 'cleaning', cleanerRole: role, cleanTarget: null,
        inc: null, phase: 'arriving', t: C.SERVICES.cleaning.delay * (s.upgrades.contract ? 0.6 : 1),
        floor: C.MIN_FLOOR, x: 0, work: 0, state: 'idle', goal: null,
        liftId: null, liftTarget: null, stairsT: 0, stairsDir: 0, waitT: 0 };
      r.x = responderVehicleX(r);
      s.responders.push(r);
    }
    unlockAchievement(s, 'service:cleaning');
    emit(s, 'info', 'The professional cleaning crew is on the way.');
    emit(s, 'sfx', null, { sfx: 'phone' });
    return { ok: true, msg: 'Cleaning crew called.' };
  }

  function elevatorServiceManager(s, managerId) {
    const manager = managerId === undefined ? s.crew.find((c) => c.role === 'manager' &&
      c.state === 'idle' && c.hp > 0 && !c.exhausted) : s.crew.find((c) => c.id === managerId);
    if (!manager || manager.role !== 'manager') return null;
    if (['dead', 'hidden', 'hospital', 'down', 'sleeping', 'riding'].includes(manager.state) || manager.hp <= 0 || manager.exhausted) return null;
    return manager;
  }

  function dirtyElevators(s) {
    return s.elevators.filter((e) => (e.dirt > 0 || e.soiled) &&
      !e.broken && !e.possessed && !e.falling && !e.oos && !e.autoReturn && !e.riders.length);
  }

  function callElevatorService(s, managerId) {
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Elevator cleaning service requires an active shift.' };
    if (!s.upgrades.elevatorService) return { ok: false, msg: 'Purchase Elevator Cleaning Service first.' };
    if (!elevatorServiceManager(s, managerId)) return { ok: false, msg: 'An available manager must call the elevator cleaning service.' };
    if (s.elevatorServiceCallDay === s.day) return { ok: false, msg: 'The elevator cleaning service has already been called this shift.' };
    if (s.responders.some((r) => r.kind === 'elevatorCleaning')) return { ok: false, msg: 'The elevator cleaning service is already on site.' };
    if (!dirtyElevators(s).length) return { ok: false, msg: 'There are no dirty elevators to clean.' };
    const cost = price(s, C.SERVICES.elevatorService.price * (s.upgrades.contract ? 0.7 : 1));
    if (s.money < cost) return { ok: false, msg: 'Not enough money for the elevator cleaning service.' };
    s.money -= cost;
    s.elevatorServiceCallDay = s.day;
    const r = { id: s.nextId++, kind: 'elevatorCleaning', cleanerRole: 'cab', cleanTarget: null,
      inc: null, phase: 'arriving', t: C.SERVICES.elevatorService.delay * (s.upgrades.contract ? 0.6 : 1),
      floor: C.MIN_FLOOR, x: 0, work: 0, state: 'idle', goal: null,
      liftId: null, liftTarget: null, stairsT: 0, stairsDir: 0, waitT: 0 };
    r.x = responderVehicleX(r);
    s.responders.push(r);
    emit(s, 'info', 'The elevator cleaning service is on the way.');
    emit(s, 'sfx', null, { sfx: 'phone' });
    return { ok: true, msg: 'Elevator cleaning service called.' };
  }

  function callElevatorServiceCrew(s, managerId) {
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Elevator cleaning crew dispatch requires an active shift.' };
    if (!s.upgrades.elevatorServiceCrew) return { ok: false, msg: 'Purchase Elevator Cleaning Crew first.' };
    if (!elevatorServiceManager(s, managerId)) return { ok: false, msg: 'An available manager must dispatch the elevator cleaning crew.' };
    if (s.elevatorServiceCrewCallDay === s.day) return { ok: false, msg: 'The elevator cleaning crew has already been dispatched this shift.' };
    const dirty = dirtyElevators(s);
    if (!dirty.length) return { ok: false, msg: 'There are no dirty elevators to clean.' };
    if (s.responders.some((r) => r.kind === 'elevatorCleaning' || r.kind === 'elevatorCleaningCrew')) {
      return { ok: false, msg: 'An elevator cleaning team is already on site.' };
    }
    s.elevatorServiceCrewCallDay = s.day;
    const r = { id: s.nextId++, kind: 'elevatorCleaningCrew', cleanerRole: 'cab', cleanTarget: null,
      inc: null, phase: 'arriving', t: C.SERVICES.cleaning.delay * (s.upgrades.contract ? 0.6 : 1),
      floor: C.MIN_FLOOR, x: 0, work: 0, state: 'idle', goal: null,
      liftId: null, liftTarget: null, stairsT: 0, stairsDir: 0, waitT: 0 };
    r.x = responderVehicleX(r);
    s.responders.push(r);
    emit(s, 'info', 'The elevator cleaning crew is on the way.');
    emit(s, 'sfx', null, { sfx: 'phone' });
    return { ok: true, dispatched: dirty.length, msg: 'Elevator cleaning crew dispatched to ' + dirty.length + ' dirty elevator' + (dirty.length === 1 ? '.' : 's.') };
  }

  function crewAbilityStatus(s, c, kind) {
    const def = Object.prototype.hasOwnProperty.call(C.CREW_ABILITIES, kind) && C.CREW_ABILITIES[kind];
    const level = c && def && def.levels[c.role];
    if (!level) return { ok: false, msg: 'That crew member does not have this ability.' };
    if (c.level < level) return { ok: false, msg: 'Unlocks at crew level ' + level + '.' };
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Abilities need an active shift.' };
    if (c.hp <= 0 || c.exhausted || ['dead', 'hidden', 'down', 'hospital', 'sleeping'].includes(c.state)) {
      return { ok: false, msg: 'That crew member is unavailable.' };
    }
    if (kind === 'exorcism') {
      if (c.exorcismDay === s.day) return { ok: false, msg: 'Used this shift.' };
    } else if (c.abilityCooldowns[kind] > 1e-6) {
      return { ok: false, msg: 'Cooldown: ' + Math.ceil(c.abilityCooldowns[kind]) + 's.' };
    }
    if (kind === 'revive' && c.goal && c.goal.intent && c.goal.intent.type === 'revive') {
      return { ok: false, msg: 'Already heading to revive a colleague.' };
    }
    const cost = T.crewAbilityStamina[level];
    if (c.stamina < cost) return { ok: false, msg: 'Not enough stamina: requires ' + cost + ' STA.' };
    return { ok: true, msg: 'Ready' };
  }

  function recallCrewStatus(s, c) {
    if (!c || c.role !== 'manager' || !c.recallCrew) return { ok: false, msg: 'Select a manager trained in Recall Crew.' };
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Recall Crew requires an active shift.' };
    if (c.hp <= 0 || c.exhausted || heldHostage(s, c.id) || ['dead', 'hidden', 'down', 'hospital', 'sleeping'].includes(c.state)) {
      return { ok: false, msg: 'That manager is unavailable.' };
    }
    if (c.stamina < 20) return { ok: false, msg: 'Not enough stamina: requires 20 STA.' };
    if (!s.crew.some((worker) => worker.state === 'hidden' && worker.hp > 0 && !worker.exhausted)) {
      return { ok: false, msg: 'No hidden crew are available to recall.' };
    }
    return { ok: true, msg: 'Ready' };
  }

  function recallCrew(s, crewId) {
    const manager = s.crew.find((c) => c.id === crewId);
    const status = recallCrewStatus(s, manager);
    if (!status.ok) return status;
    const hidden = s.crew.filter((c) => c.state === 'hidden' && c.hp > 0 && !c.exhausted);
    manager.stamina -= 20;
    hidden.forEach((c) => performActionImpl(s, c.id, { resume: true }));
    return { ok: true, msg: manager.name + ' recalled ' + hidden.length + ' crew to duty.' };
  }

  function revivableCrew(s, c, inc) {
    return inc.type === 'injury' && !burnVictim(s, inc.burnVictim)?.burning &&
      !inc.carAccident && !inc.stabilized && inc.crewVictim !== c.id &&
      s.crew.some((victim) => victim.id === inc.crewVictim && !['dead', 'hidden', 'hospital', 'sleeping'].includes(victim.state));
  }

  function useCrewAbility(s, crewId, kind, incidentId) {
    const c = s.crew.find((person) => person.id === crewId);
    const status = crewAbilityStatus(s, c, kind);
    if (!status.ok) return status;
    if (kind === 'rescue' || kind === 'ambulance') return callService(s, kind, crewId);
    if (kind === 'speed') {
      c.stamina -= T.crewAbilityStamina[C.CREW_ABILITIES.speed.levels[c.role]];
      c.speedBurst = T.janitorSpeedDuration;
      c.abilityCooldowns.speed = T.crewAbilityCooldown;
      emit(s, 'good', c.name + ' activates Mop Dash: +50% movement speed for 10 seconds!');
      return { ok: true, msg: 'Mop Dash activated.' };
    }
    if (kind === 'exorcism') {
      const ghosts = s.incidents.filter((inc) => inc.type === 'ghost');
      if (!ghosts.length) return { ok: false, msg: 'No ghosts to exorcise right now.' };
      c.stamina -= T.crewAbilityStamina[C.CREW_ABILITIES.exorcism.levels[c.role]];
      c.exorcismDay = s.day;
      ghosts.forEach((inc) => resolveIncident(s, inc, 'banished by ' + c.name + "'s exorcism"));
      awardCrewXp(s, c);
      return { ok: true, msg: 'Exorcism cleared ' + ghosts.length + ' ghosts, including basement hauntings.' };
    }
    const injuries = s.incidents.filter((inc) => revivableCrew(s, c, inc) && (incidentId === undefined || inc.id === incidentId));
    injuries.sort((a, b) => Math.abs(c.floor - a.floor) * C.FLOOR_H + Math.abs(c.x - a.x) -
      Math.abs(c.floor - b.floor) * C.FLOOR_H - Math.abs(c.x - b.x));
    const inc = injuries[0];
    if (!inc) return { ok: false, msg: 'No injured colleague needs revival or stabilization.' };
    if (!commandCrew(s, c.id, inc.floor, inc.x, { type: 'revive', id: inc.id })) {
      return { ok: false, msg: 'Unable to dispatch the manager.' };
    }
    return { ok: true, msg: c.name + ' is heading to revive ' + inc.victim + '.' };
  }

  function finishCrewRevive(s, c, id) {
    const status = crewAbilityStatus(s, c, 'revive');
    const inc = s.incidents.find((incident) => incident.id === id);
    if (!status.ok || !inc || !revivableCrew(s, c, inc)) {
      emit(s, 'info', status.ok ? 'That colleague no longer needs revival.' : status.msg);
      return;
    }
    c.abilityCooldowns.revive = T.crewAbilityCooldown;
    c.stamina -= T.crewAbilityStamina[C.CREW_ABILITIES.revive.levels[c.role]];
    awardCrewXp(s, c);
    if (injurySeverity(inc) === 'serious') {
      inc.stabilized = true;
      inc.progress = C.INCIDENTS.injury.work;
      clearIncidentAssignments(s, inc, true);
      positiveTask(s, 1);
      emit(s, 'good', c.name + ' stabilized ' + inc.victim + '. An ambulance is still needed.');
    } else resolveIncident(s, inc, 'revived immediately by ' + c.name);
  }

  function responderPrisoner(s, r) {
    if (r.porkDrop && ['fall', 'retrieve'].includes(r.porkDrop.stage)) return null;
    const inc = s.incidents.find((other) => other.id === r.inc && other.escortedBy === r.id);
    return inc ? s.people.find((p) => p.id === inc.person) || inc : null;
  }

  function policeHolding(s, inc) {
    return inc.lift?.phase !== 'riding' && s.responders.some((r) => r.kind === 'police' && r.inc === inc.id && r.phase === 'work' &&
      r.work > 0 && r.state === 'idle' && r.floor === inc.floor && Math.abs(r.x - inc.x) <= 18);
  }

  function policeHoldingPerson(s, p) {
    return (['drunk', 'drugvisitor'].includes(p.kind) || p.furious) &&
      s.incidents.some((inc) => inc.person === p.id && (inc.detained || policeHolding(s, inc)));
  }

  function collectCaptured(s, inc) {
    delete inc.patrolFlee;
    inc.detained = true;
    inc.timer = null;
    clearIncidentAssignments(s, inc);
    if (inc.responder !== null) return;
    const r = {
      id: s.nextId++, kind: 'police', inc: inc.id, phase: 'arriving', t: C.SERVICES.police.delay,
      floor: C.MIN_FLOOR, x: 0, work: 0, state: 'idle', goal: null,
      liftId: null, liftTarget: null, stairsT: 0, stairsDir: 0, waitT: 0,
    };
    r.x = responderVehicleX(r);
    inc.responder = r.id;
    s.responders.push(r);
    emit(s, 'info', 'Police are collecting the captured suspect from floor ' + floorLabel(inc.floor) + '.');
  }

  function syncPoliceEscort(s, r) {
    if (r.porkDrop && ['fall', 'retrieve'].includes(r.porkDrop.stage)) return;
    const inc = s.incidents.find((other) => other.id === r.inc && other.escortedBy === r.id);
    if (!inc) return;
    const prisoner = responderPrisoner(s, r);
    for (const a of prisoner === inc ? [inc] : [inc, prisoner]) {
      a.floor = r.floor;
      a.x = clamp(r.x + (r.state === 'riding' ? 0 : r.dragging ? -(r.face || 1) * 8 : 8), 0, C.WORLD_W);
      a.state = r.state === 'riding' ? 'riding' : 'escorted';
    }
    if (['ambulance', 'coroner', 'morguepatrol'].includes(r.kind)) {
      const victim = s.people.find((p) => p.id === inc.personVictim) ||
        s.crew.find((c) => c.id === inc.crewVictim) || burnVictim(s, inc.burnVictim);
      if (victim) {
        victim.floor = r.floor;
        victim.x = inc.x;
      }
    }
  }

  function routeResponder(s, r) {
    const g = r.goal;
    r.waitT = 0;
    r.liftId = null;
    r.liftTarget = null;
    r.state = 'walk';
    if (r.floor === g.floor) {
      r.wx = g.x;
      return;
    }
    const ride = !fireActive(s) && !s.fireLockdown && !powerOut(s) && Math.abs(g.floor - r.floor) > 1
      ? planRoute(s, r.floor, g.floor, true) : null;
    r.via = ride ? 'lift' : 'stairs';
    r.liftId = ride ? ride.elev : null;
    r.liftTarget = ride ? ride.leg : null;
    r.wx = ride ? doorX(elevById(s, ride.elev).idx) : STAIRS_CX;
  }

  function travelResponder(s, r, floor, x, dt) {
    const changedFloor = !r.goal || r.goal.floor !== floor;
    r.goal = { floor, x };
    if (r.state === 'riding') return false;
    if (r.state === 'stairs') {
      r.stairsT += dt * (r.scared ? 2 : 1);
      if (r.stairsT >= T.stairsSecondsPerFloor - 1e-7) {
        r.floor += r.stairsDir;
        r.stairsT = 0;
        routeResponder(s, r);
      }
      return false;
    }
    if (changedFloor || r.state === 'idle') routeResponder(s, r);
    if (r.state === 'waitLift') {
      const e = elevById(s, r.liftId);
      const waitLimit = priorityResponder(s, r) ? T.priorityResponderLiftWaitSeconds : T.responderLiftWaitSeconds;
      r.waitT = Math.min(waitLimit, r.waitT + dt);
      if (!e || !usable(e) || e.held || e.manualStop || fireActive(s) || s.fireLockdown || powerOut(s) ||
          r.waitT >= waitLimit) {
        Object.assign(r, { state: 'walk', via: 'stairs', wx: STAIRS_CX, liftId: null, liftTarget: null });
      } else crewHallCall(e, r.floor);
      return false;
    }
    if (r.floor === floor) r.wx = x;
    if (!walk(r, r.wx, T.walkSpeed * 1.2 * (r.scared ? 2 : 1), dt, s)) return false;
    if (r.floor === floor) {
      r.state = 'idle';
      return true;
    }
    const e = elevById(s, r.liftId);
    if (r.via === 'lift' && e && usable(e) && !fireActive(s) && !s.fireLockdown && !powerOut(s) &&
        !e.held && !e.manualStop) {
      r.state = 'waitLift';
      r.waitT = 0;
      crewHallCall(e, r.floor);
    } else if (r.x === STAIRS_CX) {
      r.state = 'stairs';
      r.stairsDir = Math.sign(floor - r.floor);
      r.stairsT = 0;
    } else Object.assign(r, { via: 'stairs', wx: STAIRS_CX });
    return false;
  }

  function responderCanReach(s, r, inc) {
    if (inc.lift?.phase === 'riding' || r.floor !== inc.floor || ['riding', 'stairs', 'waitLift'].includes(r.state) ||
        Math.abs(r.x - inc.x) > 18 || (inc.mode === 'stairs' && inc.stairsT > 0.1)) return false;
    if (r.kind !== 'firebrigade' && s.incidents.some((fire) => fire.type === 'fire' && fire.floor === r.floor &&
        Math.max(r.x, inc.x) >= fire.x - fireRadius(fire) && Math.min(r.x, inc.x) <= fire.x + fireRadius(fire))) return false;
    const person = s.people.find((p) => p.id === inc.person);
    return !person || !['riding', 'trapped', 'stairs'].includes(person.state);
  }

  function spectralTarget(s, r) {
    const unassigned = s.incidents.find((inc) => inc.type === 'ghost' && inc.responder === null);
    if (unassigned || !r.team) return unassigned;
    const targets = s.incidents.filter((inc) => inc.type === 'ghost' &&
      s.responders.some((other) => other.team === r.team && other.id === inc.responder &&
        !['leaving', 'standby', 'box', 'departing'].includes(other.phase)) &&
      !s.responders.some((other) => other.team === r.team && other.inc === inc.id && other.ghostFight === inc.id));
    targets.sort((a, b) => s.responders.filter((other) => other.team === r.team && other.inc === a.id).length -
      s.responders.filter((other) => other.team === r.team && other.inc === b.id).length);
    return targets[0];
  }

  function spectralAttackers(s, r, inc) {
    return r.team ? s.responders.filter((other) => other.team === r.team && other.inc === inc.id &&
      !['leaving', 'standby', 'box', 'departing'].includes(other.phase)) : [r];
  }

  function spectralChance(s, tier, count) {
    const training = ['spectralTraining1', 'spectralTraining2', 'spectralTraining3'].filter((key) => s.upgrades[key]).length;
    return Math.min(1, C.GHOST_TIERS[tier].cleanupChance + 0.1 * (training + count - 1));
  }

  function capturePoliceTarget(s, r, inc) {
    delete inc.patrolFlee;
    clearDanielRevivalAssignments(s, 'incident', inc.id);
    if (inc.lift && inc.lift.phase !== 'riding') delete inc.lift;
    if (inc.person !== undefined) clearDanielRevivalAssignments(s, 'person', inc.person);
    if (HARASSER_TYPES.includes(inc.type) && inc.routine === 'using') {
      inc.routine = 'toilet';
      inc.routineT = 0;
    }
    if (inc.type === 'santa') inc.santaWcT = 0;
    const dragging = inc.type === 'grinch' && inc.knockoutT > 0;
    inc.escortedBy = r.id;
    inc.timer = null;
    inc.progress = 0;
    if (inc.mode) inc.mode = 'roaming';
    if (dragging) r.dragging = true;
    else {
      delete inc.knockoutT;
      delete inc.knockoutCause;
    }
    clearIncidentAssignments(s, inc);
    const prisoner = responderPrisoner(s, r);
    if (prisoner !== inc) {
      prisoner.escortedBy = r.id;
      prisoner.frozenBy = null;
      prisoner.freezeT = 0;
      delete prisoner.knockoutT;
      delete prisoner.knockoutState;
      delete prisoner.knockoutCause;
    }
    Object.assign(r, { phase: 'escort', state: 'idle', goal: null, work: 0 });
    syncPoliceEscort(s, r);
    emit(s, 'good', 'Police caught ' + (prisoner.name || C.INCIDENTS[inc.type].name) + ' and are escorting them to the car park.');
  }

  function cancelElevatorTuning(s, r) {
    const cab = r.cleanTarget && elevById(s, r.cleanTarget);
    if (cab?.autoReturn === 'tuning') {
      cab.oos = false;
      cab.summon = null;
      cab.autoReturn = false;
    }
    s.money += r.tuningCost;
    emit(s, 'alarm', 'Tuning of elevator ' + (cab?.id || r.cleanTarget) +
      ' was canceled. The tuning fee has been refunded.');
    Object.assign(r, { cleanTarget: null, tuningCost: 0, phase: 'leaving', goal: null, work: 0 });
  }

  function routeTuningCrew(s, r, targetFloor, targetX, dt) {
    if (r.floor !== targetFloor) {
      if (r.state === 'stairs') {
        r.stairsT += dt;
        if (r.stairsT >= T.stairsSecondsPerFloor) {
          r.floor += Math.sign(targetFloor - r.floor);
          r.stairsT = 0;
          if (r.floor === targetFloor) {
            r.state = 'walk';
            r.stairsDir = 0;
            r.wx = targetX;
          }
        }
      } else {
        r.state = 'walk';
        r.via = 'stairs';
        r.wx = STAIRS_CX;
        if (walk(r, STAIRS_CX, T.walkSpeed * 1.2, dt, s)) {
          r.state = 'stairs';
          r.stairsDir = Math.sign(targetFloor - r.floor);
          r.stairsT = 0;
        }
      }
      return false;
    }
    r.state = 'walk';
    r.wx = targetX;
    return walk(r, targetX, T.walkSpeed * 1.2, dt, s);
  }

  function updateProfessionalCleaner(s, r, dt) {
    if (r.kind === 'elevatorTuning' && r.phase !== 'leaving') {
      const cab = r.cleanTarget && elevById(s, r.cleanTarget);
      if (!cab || cab.autoReturn !== 'tuning' || cab.broken || cab.possessed || cab.falling) {
        cancelElevatorTuning(s, r);
        return;
      }
    }
    if (r.phase === 'arriving') {
      r.t = Math.max(0, r.t - dt);
      if (r.t === 0) r.phase = 'travel';
      return;
    }
    if (r.phase === 'leaving') {
      const reachedVehicle = r.kind === 'elevatorTuning' ?
        routeTuningCrew(s, r, C.MIN_FLOOR, responderVehicleX(r), dt) :
        travelResponder(s, r, C.MIN_FLOOR, responderVehicleX(r), dt);
      if (reachedVehicle) {
        Object.assign(r, { phase: 'departing', t: 2, goal: null });
      }
      return;
    }
    if (r.kind === 'elevatorTuning') {
      const cab = r.cleanTarget && elevById(s, r.cleanTarget);
      if (r.floor !== 0 || Math.abs(r.x - doorX(cab.idx)) > 1 || r.state !== 'idle') {
        r.phase = 'travel';
        r.work = 0;
        if (routeTuningCrew(s, r, 0, doorX(cab.idx), dt)) r.state = 'idle';
      } else if (Math.abs(cab.pos) < 0.05 && cab.phase === 'idle' && !cab.riders.length) {
        r.phase = 'work';
        r.goal = null;
        r.state = 'idle';
        r.work += dt;
        if (r.work >= C.ELEVATOR_TUNING_SECONDS - 1e-7) {
          cab.tuning[r.tuningKind]++;
          if (C.PARTS.includes(r.tuningKind)) cab.parts[r.tuningKind] = durabilityCap(s);
          const tier = cab.tuning[r.tuningKind];
          cab.oos = false;
          cab.summon = null;
          cab.autoReturn = false;
          Object.assign(r, { cleanTarget: null, tuningCost: 0, phase: 'leaving', goal: null, work: 0 });
          emit(s, 'good', 'Elevator ' + cab.id + ' ' + r.tuningKind +
            ' tuning completed at tier ' + tier + '. The elevator is back in service.');
        }
      }
      return;
    }
    if (r.cleanerRole === 'cab') {
      let cab = r.cleanTarget && elevById(s, r.cleanTarget);
      if (cab && (!(cab.dirt > 0 || cab.soiled) || cab.broken || cab.possessed || cab.falling)) {
        if (cab.autoReturn === 'clean') setOutOfService(s, cab.idx, false);
        r.cleanTarget = null;
        r.work = 0;
        cab = null;
      }
      if (!cab) {
        cab = s.elevators.find((e) => (e.dirt > 0 || e.soiled) && !e.broken && !e.possessed && !e.falling &&
          !e.oos && !e.autoReturn && !e.riders.length);
        if (cab) {
          r.cleanTarget = cab.id;
          const floor = cab.floors.reduce((best, f) => Math.abs(f - r.floor) < Math.abs(best - r.floor) ? f : best);
          setOutOfService(s, cab.idx, true);
          cab.autoReturn = 'clean';
          cab.summon = floor;
        }
      }
      if (!cab) {
        if (s.elevators.some((e) => (e.dirt > 0 || e.soiled) && !e.broken && !e.possessed &&
            !e.falling && !e.oos && !e.autoReturn && e.riders.length)) {
          r.goal = null;
          r.work = 0;
          return;
        }
        Object.assign(r, { phase: 'leaving', goal: null, work: 0 });
        return;
      }
      const floor = cab.summon === null ? Math.round(cab.pos) : cab.summon;
      if (r.floor !== floor || Math.abs(r.x - doorX(cab.idx)) > 1 || ['riding', 'stairs', 'waitLift'].includes(r.state)) {
        r.phase = 'travel';
        r.work = 0;
        travelResponder(s, r, floor, doorX(cab.idx), dt);
      } else if (Math.abs(cab.pos - floor) < 0.05 && cab.phase === 'idle' && !cab.riders.length) {
        r.phase = 'work';
        r.goal = null;
        r.state = 'idle';
        cab.held = true;
        r.work += dt;
        if (r.work >= 4 - 1e-7) {
          cab.dirt = 0;
          cab.soiled = null;
          positiveTask(s, 3);
          clearElevatorAssignments(s, cab, 'clean');
          r.cleanTarget = null;
          r.work = 0;
          r.phase = 'travel';
          emit(s, 'good', 'The cleaning crew cleaned elevator ' + cab.id + '.');
        }
      }
      return;
    }
    let mess = s.incidents.find((inc) => inc.id === r.cleanTarget && inc.type === 'mess');
    if (!mess) {
      r.work = 0;
      mess = s.incidents.filter((inc) => inc.type === 'mess' &&
        (r.cleanerRole === 'all' || (inc.kind === 'dirty toilet') === (r.cleanerRole === 'toilet')))
        .sort((a, b) => Math.abs(r.floor - a.floor) * C.FLOOR_H + Math.abs(r.x - a.x) -
          Math.abs(r.floor - b.floor) * C.FLOOR_H - Math.abs(r.x - b.x))[0];
      r.cleanTarget = mess ? mess.id : null;
    }
    if (!mess) {
      Object.assign(r, { phase: 'leaving', goal: null, work: 0 });
      return;
    }
    if (r.floor !== mess.floor || Math.abs(r.x - mess.x) > 1 || ['riding', 'stairs', 'waitLift'].includes(r.state)) {
      r.phase = 'travel';
      r.work = 0;
      travelResponder(s, r, mess.floor, mess.x, dt);
    } else {
      Object.assign(r, { phase: 'work', state: 'idle', goal: null });
      r.work += dt;
      if (r.work >= 4 - 1e-7) {
        resolveIncident(s, mess, 'cleaned by the professional cleaning crew');
        r.cleanTarget = null;
        r.work = 0;
        r.phase = 'travel';
      }
    }
  }

  function patrolBlocksTraffic(s) {
    return s.invasion?.patrol?.phase !== 'gone' && (s.invasion?.patrol?.members || []).some((member) =>
      member.hp > 0 && member.floor === C.MIN_FLOOR && !member.aboard && member.lift?.phase !== 'riding');
  }

  function trafficManager(s, r) {
    const eligible = (c) => c.role === 'manager' && c.carRespect > 0 && c.hp > 0 &&
      c.floor === C.MIN_FLOOR && !['riding', 'hidden', 'hospital', 'dead', 'down'].includes(c.state);
    const held = s.crew.find((c) => c.id === r.trafficHold && eligible(c));
    return held || s.crew.find((c) => eligible(c) &&
      (c.carRespect >= 2 || (responderCarX(r) - c.x) * (c.face || 1) >= 0));
  }

  function carWaiting(s, r) {
    return ['arriving', 'departing'].includes(r.phase) && (patrolBlocksTraffic(s) || !!trafficManager(s, r));
  }

  function updateFirefighter(s, r, dt) {
    if (r.phase === 'arriving') {
      r.t = Math.max(0, r.t - dt);
      if (r.t === 0) r.phase = 'travel';
      return;
    }
    let target = s.incidents.find((inc) => inc.id === r.inc && ['fire', 'burning'].includes(inc.type) &&
      (inc.responder === null || inc.responder === r.id));
    if (r.phase !== 'departing') {
      const available = s.incidents.filter((inc) => ['fire', 'burning'].includes(inc.type) &&
        (inc.responder === null || inc.responder === r.id));
      available.sort((a, b) => (a.type === 'burning' ? 0 : 1) - (b.type === 'burning' ? 0 : 1) ||
        Math.abs(a.floor - r.floor) * C.WORLD_W + Math.abs(a.x - r.x) -
        Math.abs(b.floor - r.floor) * C.WORLD_W - Math.abs(b.x - r.x));
      let next = available.find((inc) => inc.type === 'burning') || target || available[0];
      if (next && r.floor === next.floor) {
        const barrier = firstBlockingFire(s, r, next.type === 'fire' ? next.x : fireRescueX(r, next));
        if (barrier) next = barrier;
      }
      if (next !== target) {
        if (target?.responder === r.id) target.responder = null;
        r.work = 0;
        r.phase = 'travel';
        target = next;
      }
      if (target) {
        r.inc = target.id;
        if (target.responder === null) target.responder = r.id;
        if (r.phase === 'leaving') r.phase = 'travel';
      } else {
        Object.assign(r, { phase: 'leaving', work: 0 });
      }
    }
    if (r.phase === 'leaving') {
      if (travelResponder(s, r, C.MIN_FLOOR, responderVehicleX(r), dt)) {
        Object.assign(r, { phase: 'departing', t: 2, goal: null });
      }
      return;
    }
    const x = target.type === 'fire' ? fireAttackX(r, target) : fireRescueX(r, target);
    const inRange = target.type === 'burning' ? Math.abs(r.x - target.x) <= 56 : Math.abs(r.x - x) <= 1;
    if (r.floor !== target.floor || !inRange || ['riding', 'stairs', 'waitLift'].includes(r.state)) {
      r.phase = 'travel';
      r.work = 0;
      travelResponder(s, r, target.floor, x, dt);
      return;
    }
    Object.assign(r, { phase: 'work', state: 'idle', goal: null, face: Math.sign(target.x - r.x) || 1 });
    r.work += dt;
    if (r.work < C.EXTINGUISH_SECONDS - 1e-7) return;
    if (target.type === 'burning') extinguishCasualty(s, target);
    else {
      target.intensity--;
      target.foamT = 3;
      target.growT = 0;
      target.spreadT = 0;
      if (target.intensity <= 0) resolveIncident(s, target, 'foamed out by the Fire Brigade');
    }
    r.work = 0;
    r.phase = 'travel';
  }

  function fireRescueX(actor, target) {
    return clamp(target.x + (actor.x < target.x ? -32 : 32), 0, C.WORLD_W);
  }

  function updateResponders(s, dt) {
    const trafficBlocked = patrolBlocksTraffic(s);
    for (let i = s.responders.length - 1; i >= 0; i--) {
      const r = s.responders[i];
      if (r.loadT > 0) r.loadT = Math.max(0, r.loadT - dt);
      if (['arriving', 'departing'].includes(r.phase) && !r.visitorResponse) {
        const manager = trafficManager(s, r);
        if (manager) r.trafficHold = manager.id;
        else delete r.trafficHold;
        if (trafficBlocked || manager) continue;
      }
      if (r.phase === 'knockedOut') {
        r.knockoutT = Math.max(0, r.knockoutT - dt);
        if (r.knockoutT < 1e-7) {
          delete r.knockoutT;
          r.phase = r.kind === 'vending' && r.vendingIndex >= s.dispensers.length ? 'leaving' : 'travel';
          emit(s, 'info', r.kind === 'vending' ? 'The vending technician recovered and resumed the route.' :
            'The police officer recovered and resumed the search.', { floor: r.floor, x: r.x });
        }
        continue;
      }
      if (r.phase === 'departing') {
        r.t = Math.max(0, r.t - dt);
        if (r.t === 0) s.responders.splice(i, 1);
        continue;
      }
      if (r.kind === 'firebrigade') {
        updateFirefighter(s, r, dt);
        continue;
      }
      if (r.pestVisit?.pending) {
        const anchor = s.incidents.find((inc) => inc.id === r.pestVisit.anchorId);
        if (anchor) Object.assign(r.pestVisit, { floor: anchor.floor, x: anchor.x });
      }
      if (r.pestVisit && !r.pestVisit.pending && !['leaving', 'departing'].includes(r.phase)) {
        r.pestVisit.remaining = Math.max(0, r.pestVisit.remaining - dt);
        if (r.pestVisit.remaining < 1e-7) {
          const target = s.incidents.find((inc) => inc.id === r.inc && inc.responder === r.id);
          if (target) target.responder = null;
          delete r.pestVisit;
          Object.assign(r, { phase: 'leaving', work: 0 });
        }
      }
      if (r.kind === 'vending' && r.phase !== 'arriving') {
        updateBodilyAnimation(r, dt);
        if (r.vomitT > 0) {
          r.vomitT = Math.max(0, r.vomitT - dt);
          if (r.vomitT < 1e-7) delete r.vomitT;
        }
        maybeDarkPanic(s, r, dt);
        if (r.terror) {
          r.work = 0;
          r.state = 'idle';
          r.goal = null;
          r.liftId = null;
          r.liftTarget = null;
          updateTerror(s, r, dt);
          continue;
        }
      }
      if (r.kind !== 'firebrigade' && !['riding', 'stairs', 'arriving'].includes(r.state) && r.phase !== 'arriving' &&
          s.incidents.some((fire) => fire.type === 'fire' && fire.floor === r.floor && Math.abs(r.x - fire.x) <= fireRadius(fire))) {
        walk(r, r.x, T.walkSpeed * 1.2, dt, s);
        r.work = 0;
        continue;
      }
      if (['cleaning', 'elevatorCleaning', 'elevatorCleaningCrew', 'elevatorTuning'].includes(r.kind)) {
        updateProfessionalCleaner(s, r, dt);
        continue;
      }
      if (r.team && r.phase === 'arriving') {
        r.t = Math.max(0, r.t - dt);
        if (r.t === 0) r.phase = r.inc === null ? 'standby' : 'travel';
        continue;
      }
      if (r.team && r.phase === 'standby') {
        if (r.scared) continue;
        const target = r.kind === 'morguepatrol' ?
          s.incidents.find((inc) => C.SERVICES.morguepatrol.handles.includes(inc.type) && inc.responder === null &&
            !inc.porkShaft && !inc.porkCarrier) :
          spectralTarget(s, r);
        if (!target) continue;
        r.inc = target.id;
        if (target.responder === null) { releaseSnatchForIncident(s, target); target.responder = r.id; }
        if (target.basement) Object.assign(target, { hidden: false, mode: 'idle', moveT: 30 });
        r.phase = 'travel';
      }
      if (r.kind === 'vending') {
        if (r.phase === 'arriving') {
          r.t = Math.max(0, r.t - dt);
          if (r.t === 0) r.phase = 'travel';
          continue;
        }
        if (r.phase !== 'leaving') {
          while (r.vendingIndex < s.dispensers.length &&
              !needsRestock(s, s.dispensers[r.vendingIndex], 'dispenser')) {
            r.vendingIndex++;
            r.work = 0;
          }
          if (r.vendingIndex === s.dispensers.length) {
            Object.assign(r, { phase: 'leaving', state: 'idle', goal: null, work: 0 });
          } else {
            const machine = s.dispensers[r.vendingIndex];
            if (r.floor !== machine.floor || Math.abs(r.x - machine.x) > 0.01 ||
                ['riding', 'stairs', 'waitLift'].includes(r.state)) {
              r.phase = 'travel';
              r.work = 0;
              travelResponder(s, r, machine.floor, machine.x, dt);
            } else {
              Object.assign(r, { phase: 'work', state: 'idle', goal: null });
              r.work += dt;
              if (r.work >= 5 - 1e-7) {
                refillDispenser(s, machine);
                positiveTask(s, 0);
                r.vendingIndex++;
                r.work = 0;
                r.phase = 'travel';
              }
            }
            continue;
          }
        }
        if (travelResponder(s, r, C.MIN_FLOOR, responderVehicleX(r), dt)) {
          Object.assign(r, { phase: 'departing', t: 2, goal: null });
        }
        continue;
      }
      let inc = s.incidents.find((other) => other.id === r.inc && other.securityEscort === undefined &&
        (C.SERVICES[r.kind].handles.includes(other.type) || (r.kind === 'police' && other.detained) ||
          (r.visitorResponse && r.kind === 'police' && other.visitorDeath)));
      if (inc && r.pestVisit && (inc.floor !== r.pestVisit.floor || Math.abs(inc.x - r.pestVisit.x) > 48)) {
        if (inc.responder === r.id) inc.responder = null;
        inc = null;
      }
      if (!inc && ['ghostbusters', 'firebrigade', 'bugpatrol', 'rodentcontrol', 'morguepatrol'].includes(r.kind) && !['leaving', 'box', 'escort'].includes(r.phase)) {
        inc = r.kind === 'ghostbusters' ? spectralTarget(s, r) :
          s.incidents.find((other) => C.SERVICES[r.kind].handles.includes(other.type) && other.responder === null &&
            !other.porkShaft && !other.porkCarrier &&
            (!r.pestVisit || (other.floor === r.pestVisit.floor && Math.abs(other.x - r.pestVisit.x) <= 48)));
        if (inc) {
          r.inc = inc.id;
          if (inc.responder === null) { releaseSnatchForIncident(s, inc); inc.responder = r.id; }
          if (inc.type === 'ghost') Object.assign(inc, { hidden: false, mode: 'idle', moveT: 30 });
          r.work = 0;
          if (r.phase === 'work') r.phase = 'travel';
        }
        if (!inc && r.pestVisit && !['arriving', 'leaving', 'box'].includes(r.phase)) {
          r.work = 0;
          r.phase = 'travel';
          if (travelResponder(s, r, r.pestVisit.floor, r.pestVisit.x, dt)) {
            r.phase = 'work';
            delete r.pestVisit.pending;
            delete r.pestVisit.anchorId;
          }
          continue;
        }
      }
      if (!inc && !r.pestVisit && !['leaving', 'box'].includes(r.phase)) {
        const old = s.incidents.find((other) => other.id === r.inc);
        if (old && old.responder === r.id) old.responder = null;
        delete r.porkDrop;
        r.phase = 'leaving';
        r.goal = null;
      }
      if (r.phase === 'arriving') {
        r.t = Math.max(0, r.t - dt);
        if (r.t === 0) r.phase = 'travel';
        continue;
      }
      if (r.kind === 'police' && inc?.type === 'slimey' && ['travel', 'work'].includes(r.phase)) {
        r.hp ??= 100;
        if (r.beam) r.beam.t = Math.max(0, r.beam.t - dt);
        if (r.floor !== inc.floor || Math.abs(r.x - inc.x) > T.patrolRange) {
          r.phase = 'travel';
          travelResponder(s, r, inc.floor, clamp(inc.x - 28, 8, C.WORLD_W - 8), dt);
        } else {
          r.phase = 'work';
          r.gunT = (r.gunT || 0) - dt;
          if (r.gunT <= 0) {
            r.gunT = 1;
            const hit = rnd(s) < 0.6;
            r.beam = { floor: r.floor, ox: r.x, x: inc.x + (hit ? 0 : 16), t: 0.18 };
            if (hit) damageSlimey(s, inc, 3);
          }
        }
        continue;
      }
      if (r.kind === 'police' && ['bastard', 'voss'].includes(inc?.type) &&
          ['travel', 'work'].includes(r.phase)) {
        r.hp ??= 100;
        if (r.beam) r.beam.t = Math.max(0, r.beam.t - dt);
        if (inc.knockoutT > 0 || inc.hp <= 0) continue;
        if (r.floor !== inc.floor || Math.abs(r.x - inc.x) > T.patrolRange) {
          r.phase = 'travel';
          travelResponder(s, r, inc.floor, clamp(inc.x - 24, 8, C.WORLD_W - 8), dt);
          continue;
        }
        r.phase = 'work';
        if (!inc.policeAttempted) {
          inc.policeAttempted = true;
          if (rnd(s) < 0.5) {
            inc.knockoutT = 30;
            inc.knockoutCause = 'police';
            inc.mode = 'down';
            emit(s, 'good', 'Police knocked out ' + inc.name + ' for 30 seconds.', { floor: inc.floor, x: inc.x });
            continue;
          }
          emit(s, 'alarm', 'Police could not knock out ' + inc.name + ' and opened fire!', { floor: inc.floor, x: inc.x });
        }
        r.gunT = (r.gunT || 0) - dt;
        if (r.gunT <= 0) {
          r.gunT = 1;
          const hit = rnd(s) < 0.3;
          r.beam = { floor: r.floor, ox: r.x, x: inc.x + (hit ? 0 : 16), t: 0.18, hit };
          emit(s, 'sfx', null, { sfx: 'gunfire', floor: r.floor, x: r.x });
          if (hit) applyBastardDamage(s, inc, 5, 'Police revolver');
        }
        continue;
      }
      if (r.phase === 'escort' || r.phase === 'leaving' || r.phase === 'box') {
        if (r.phase === 'escort' && inc && r.porkDrop && r.porkDrop.stage !== 'delivery') {
          const drop = r.porkDrop;
          const shaft = doorX(C.ELEVATORS.findIndex((e) => e.service));
          if (drop.stage === 'roof') {
            const atShaft = travelResponder(s, r, C.FLOORS - 1, shaft, dt);
            syncPoliceEscort(s, r);
            if (atShaft) {
              Object.assign(drop, { stage: 'fall', t: 0 });
              Object.assign(inc, { floor: C.FLOORS - 1, x: shaft, state: 'escorted' });
              emit(s, 'alarm', 'The coroner drops Porkhead down the service shaft!', { floor: inc.floor, x: shaft, porkFallFocus: inc.id });
            }
          } else if (drop.stage === 'fall') {
            drop.t = Math.min(4, drop.t + dt);
            inc.floor = Math.round(porkShaftFloor(drop.t));
            if (drop.t >= 4) {
              Object.assign(drop, { stage: 'retrieve', t: 0 });
              porkShaftImpact(s, shaft, inc.id);
              unlockAchievement(s, 'event:porkDrop');
              emit(s, 'alarm', 'Porkhead landed on B2. The coroner is going to collect him.', { floor: C.MIN_FLOOR, x: shaft });
            }
          } else if (travelResponder(s, r, C.MIN_FLOOR, shaft, dt)) {
            drop.stage = 'delivery';
            syncPoliceEscort(s, r);
          }
          continue;
        }
        if (r.dragging && inc) {
          inc.knockoutT = Math.max(0, inc.knockoutT - dt);
          if (inc.knockoutT < 1e-7) {
            delete inc.knockoutT;
            delete inc.knockoutCause;
            delete r.dragging;
            emit(s, 'info', 'The Grinch recovered but remains in police custody.', { floor: inc.floor, x: inc.x });
          }
        }
        const exiting = travelResponder(s, r, C.MIN_FLOOR, responderVehicleX(r), dt);
        syncPoliceEscort(s, r);
        if (exiting) {
          if (r.phase === 'escort' && inc) {
            if (r.kind === 'morguepatrol') {
              r.loaded++;
              r.loadT = 0.7;
            }
            resolveIncident(s, inc, r.kind === 'police' ?
              'escorted to the police car' : r.kind === 'morguepatrol' ? 'loaded into the Morgue Patrol pickup' :
                r.kind === 'coroner' ? 'collected by the coroner' : 'taken to hospital by paramedics');
          }
          if (r.phase === 'box') {
            delete r.boxTier;
            r.phase = r.team ? 'standby' : 'travel';
            if (r.team) r.inc = null;
            r.goal = null;
          } else if (r.team) {
            Object.assign(r, { phase: 'standby', inc: null, goal: null });
          } else {
            delete r.porkDrop;
            r.phase = 'departing';
            r.t = 2;
            r.goal = null;
          }
        }
        continue;
      }
      if (!responderCanReach(s, r, inc)) {
        r.phase = 'travel';
        r.work = 0;
        if (r.kind === 'ghostbusters') spectralAttackers(s, r, inc).forEach((fighter) => { fighter.work = 0; });
        travelResponder(s, r, inc.floor, inc.x, dt);
        continue;
      }
      if (['bugpatrol', 'rodentcontrol'].includes(r.kind) && inc.elev) {
        const cab = elevById(s, inc.elev);
        if (cab && (cab.falling || Math.abs(cab.pos - r.floor) > 0.05 || cab.phase === 'moving')) {
          r.phase = 'travel';
          r.work = 0;
          continue;
        }
      }
      if (r.kind === 'police' && ['drunk', 'drugvisitor', 'furious'].includes(inc.type) &&
          s.people.some((p) => p.id === inc.person && p.state === 'injured')) continue;
      r.phase = 'work';
      r.state = 'idle';
      r.goal = null;
      if (['bugpatrol', 'rodentcontrol'].includes(r.kind) && !r.pestVisit) {
        const prefix = r.kind === 'bugpatrol' ? 'bugPatrol' : 'rodentControl';
        const duration = s.upgrades[prefix + '3'] ? 90 : s.upgrades[prefix + '2'] ? 60 : 30;
        r.pestVisit = { floor: inc.floor, x: inc.x, remaining: duration };
      }
      if (r.pestVisit?.pending) {
        delete r.pestVisit.pending;
        delete r.pestVisit.anchorId;
      }
      if (r.visitorResponse && r.kind === 'coroner' && !inc.sceneSecured) continue;
      if (r.kind === 'police' && inc.type === 'santa') inc.santaWcT = 0;
      if (r.kind === 'police' && inc.detained) {
        capturePoliceTarget(s, r, inc);
        continue;
      }
      if (r.kind === 'police' && inc.type === 'grinch' && inc.knockoutT > 0) {
        capturePoliceTarget(s, r, inc);
        continue;
      }
      if (r.kind === 'ghostbusters' && r.ghostFight !== inc.id) {
        const fighters = spectralAttackers(s, r, inc);
        if (!fighters.every((fighter) => fighter.phase !== 'arriving' && responderCanReach(s, fighter, inc))) continue;
        fighters.forEach((fighter) => { fighter.ghostFight = inc.id; fighter.work = 0; });
        const ghost = C.GHOST_TIERS[inc.tier];
        if (fighters.length > 1 && isGhostTime(s) && rnd(s) < 0.05 * (fighters.length - 1)) {
          unlockAchievement(s, 'event:crossedRays');
          const tier = rnd(s) < 0.5 ? 3 : 4;
          const spawned = addIncident(s, 'ghost', C.FLOORS - 1, inc.x, { tier });
          if (spawned.basement) Object.assign(spawned, { floor: C.FLOORS - 1, x: inc.x, home: inc.x, hidden: false, mode: 'idle', moveT: 30 });
          emit(s, 'alarm', 'Crossed trapping rays caused a flash and summoned a tier ' + tier + ' ghost on the top floor.',
            { crossover: true, floor: inc.floor, x: inc.x });
        }
        const chance = inc.calmT > 0 ? 1 : spectralChance(s, inc.tier, fighters.length);
        if (chance < 1 && rnd(s) >= chance) {
          inc.responder = null;
          fighters.forEach((fighter) => Object.assign(fighter, { phase: 'leaving', scared: true, work: 0, state: 'idle', goal: null }));
          if (r.team) {
            emit(s, 'alarm', 'Spectral fighters lost to ' + ghost.name + ' (tier ' + inc.tier + ') and fled to the vehicle.');
          } else {
            emit(s, 'alarm', 'The Spectral Cleanup Crew lost to ' + ghost.name + ' (tier ' + inc.tier +
              ') and fled in terror. Call them again.');
          }
          continue;
        }
      }
      if (r.kind === 'ghostbusters' && !spectralAttackers(s, r, inc).every((fighter) => responderCanReach(s, fighter, inc))) {
        spectralAttackers(s, r, inc).forEach((fighter) => { fighter.work = 0; });
        continue;
      }
      walk(r, inc.x, T.walkSpeed * 1.2, dt, s);
      if (inc.type === 'injury' && injurySeverity(inc) === 'serious' && !inc.stabilized && !inc.carAccident) continue;
      r.work += dt;
      if (r.kind === 'buildingrepair') {
        r.work = Math.min(4, r.work);
        continue;
      }
      const need = r.kind === 'police' ? T.policeCatchSeconds : inc.type === 'injury' ? 2 : 4;
      if (r.work < need - 1e-7) continue;
      if (r.visitorResponse && r.kind === 'police') {
        inc.sceneSecured = true;
        Object.assign(r, { phase: 'leaving', work: 0 });
        emit(s, 'info', 'Police secured the scene with yellow tape.', { floor: inc.floor, x: inc.x });
        continue;
      }
      if (r.kind === 'police') {
        if (inc.type === 'grinch') {
          if (rnd(s) >= 0.5) {
            Object.assign(r, { phase: 'knockedOut', knockoutT: T.danielKnockoutSeconds, state: 'idle', goal: null, work: 0 });
            emit(s, 'alarm', 'The Grinch knocked out the police officer for 30 seconds!', { floor: r.floor, x: r.x });
            continue;
          }
          inc.knockoutT = T.danielKnockoutSeconds;
          inc.knockoutCause = 'police';
          dropGrinchPresents(s, inc);
          emit(s, 'good', 'The police officer knocked out the Grinch!', { floor: inc.floor, x: inc.x });
        }
        capturePoliceTarget(s, r, inc);
        continue;
      }
      if (r.kind === 'ambulance' && inc.carAccident) {
        resolveIncident(s, inc, 'revived by paramedics');
        Object.assign(r, { phase: 'leaving', state: 'idle', goal: null, work: 0 });
        continue;
      }
      if (['ambulance', 'coroner', 'morguepatrol'].includes(r.kind)) {
        if (inc.visitorDeath) delete inc.sceneSecured;
        inc.escortedBy = r.id;
        inc.timer = null;
        clearIncidentAssignments(s, inc);
        Object.assign(r, { phase: 'escort', state: 'idle', goal: null, work: 0 });
        if (r.kind === 'coroner' && inc.sceneVictim && !inc.visitorDeath && inc.victim === C.INCIDENTS.porkhead.name && !inc.porkShaftDropped) {
          r.porkDrop = { stage: 'roof', t: 0 };
        }
        syncPoliceEscort(s, r);
        continue;
      }
      if (r.kind === 'ghostbusters') {
        r.boxTier = inc.tier;
        unlockAchievement(s, 'catch:ghost');
        if (inc.tier >= 3) unlockAchievement(s, 'catch:highGhost');
        resolveIncident(s, inc, 'boxed by the Spectral Cleanup Crew');
        Object.assign(r, { phase: 'box', state: 'idle', goal: null, work: 0 });
        continue;
      }
      if (r.kind === 'rescue') evacuate(s, inc);
      else resolveIncident(s, inc, {
        ambulance: 'taken to hospital by paramedics', exorcist: 'exorcised by Father Exorcist',
        coroner: 'collected by the coroner', ghostbusters: 'vacuumed up by the Spectral Cleanup Crew',
        bugpatrol: 'sprayed by Bug Patrol', rodentcontrol: 'cleared by Rodent Control',
        vendingrepair: 'repaired by the vending repair service',
      }[r.kind]);
      r.work = 0;
      r.phase = ['firebrigade', 'ghostbusters', 'bugpatrol', 'rodentcontrol'].includes(r.kind) ? 'travel' : 'leaving';
    }
    const teams = new Set(s.responders.filter((r) => r.team).map((r) => r.team));
    for (const team of teams) {
      const fighters = s.responders.filter((r) => r.team === team);
      if (!fighters.every((r) => r.phase === 'standby')) continue;
      if (fighters[0].kind === 'morguepatrol') {
        if (s.incidents.some((inc) => C.SERVICES.morguepatrol.handles.includes(inc.type) && inc.responder === null)) continue;
        fighters.forEach((r) => Object.assign(r, { phase: 'departing', t: 2, goal: null }));
        continue;
      }
      if (fighters.some((r) => !r.scared) && s.incidents.some((inc) => inc.type === 'ghost' && inc.responder === null)) continue;
      if (fighters.every((r) => r.scared)) emit(s, 'alarm', 'All spectral fighters fled. Call the cleanup crew again.');
      fighters.forEach((r) => Object.assign(r, { phase: 'departing', t: 2, goal: null }));
    }
  }

  function carParkCollisions(s, before, vehicles) {
    const inaccessible = ['dead', 'hidden', 'down', 'hospital', 'riding', 'stairs'];
    for (const previous of vehicles) {
      const r = previous.responder;
      const phase = previous.phase;
      if (phase !== 'arriving' && phase !== 'departing') continue;
      if (phase === 'arriving' && (previous.t > 4 && r.t > 4 || !['arriving', 'travel'].includes(r.phase))) continue;
      const start = responderCarX(previous);
      const end = responderCarX({ id: r.id, team: r.team, phase, t: r.t });
      for (const c of s.crew) {
        const old = before.get(c.id);
        if (!old || old.floor !== C.MIN_FLOOR || c.floor !== C.MIN_FLOOR || c.hp <= 0 ||
            inaccessible.includes(old.state) || inaccessible.includes(c.state) ||
            (r.vehicleHitsPhase === phase && r.vehicleHits.includes(c.id))) continue;
        const a = start - old.x;
        const b = end - c.x;
        if (Math.min(a, b) > 15 || Math.max(a, b) < -15) continue;
        if (r.vehicleHitsPhase !== phase) {
          r.vehicleHitsPhase = phase;
          r.vehicleHits = [];
        }
        r.vehicleHits.push(c.id);
        releaseCrewService(s, c, c.task);
        clearHealingAssignments(s, c);
        Object.assign(c, { state: 'down', hp: 0, goal: null, task: null, follow: null, seat: null,
          exhausted: false, sleepRemaining: 0, socialRemaining: 0, wcRemaining: 0, mealRemaining: 0,
          liftId: null, liftFloor: null, liftTarget: null });
        addIncident(s, 'injury', c.floor, c.x, {
          victim: c.name, crewVictim: c.id, severity: 'serious', carAccident: true,
        });
        emit(s, 'alarm', '🚑 ' + c.name + ' was hit by a car in the car park. Revive within 90 seconds.', { floor: c.floor, x: c.x });
      }
    }
  }

  // ---------- crew ----------
  function requestManagerOverride(s, crewId, elevatorId) {
    const c = s.crew.find((person) => person.id === crewId && person.role === 'manager');
    if (!s.upgrades.managerOverride1) return { ok: false, msg: 'Buy Manager Override Tier 1 first.' };
    if (!c || !elevById(s, elevatorId)) return { ok: false, msg: 'Select a manager and an elevator.' };
    return requestCrewPriority(s, c, elevatorId);
  }

  function requestStaffOverride(s, crewId, elevatorId) {
    if (!s.upgrades.staffOverride) return { ok: false, msg: 'Buy Staff Override Key first.' };
    const c = s.crew.find((person) => person.id === crewId && person.role !== 'manager');
    if (!c || !elevById(s, elevatorId)) return { ok: false, msg: 'Select a staff member and an elevator.' };
    if (c.level < 4) return { ok: false, msg: 'Staff priority requires level 4 or higher.' };
    return requestCrewPriority(s, c, elevatorId);
  }

  function requestCrewPriority(s, c, elevatorId) {
    const e = elevById(s, elevatorId);
    const manager = c.role === 'manager';
    if (e.managerOverride?.manager === c.id) {
      delete e.managerOverride;
      return { ok: true, msg: manager ? 'Manager priority cancelled. Queued trips resume.' : 'Staff priority cancelled. Queued trips resume.' };
    }
    if (s.over || s.won || s.dayEnded || c.hp <= 0 || c.exhausted ||
        ['dead', 'hidden', 'down', 'hospital', 'sleeping', 'stairs', 'riding'].includes(c.state)) {
      return { ok: false, msg: manager ? 'Select an available manager outside an elevator.' : 'Select an available staff member outside an elevator.' };
    }
    if (fireActive(s) || s.fireLockdown || powerOut(s) || !usable(e) || e.held || e.manualStop || !serves(e, c.floor)) {
      return { ok: false, msg: 'That elevator cannot accept a priority pickup here.' };
    }
    if (s.elevators.some((lift) => lift.managerOverride?.manager === c.id)) {
      return { ok: false, msg: manager ? 'Cancel the manager’s existing priority request first.' : 'Cancel the staff member’s existing priority request first.' };
    }
    if (e.managerOverride) return { ok: false, msg: 'This elevator already has a priority request.' };
    if (e.riders.length >= capacity(e) && !e.riders.some((id) => overrideRiderDestination(s, e, id) !== null)) {
      return { ok: false, msg: 'The full elevator has no passenger destination to free a space.' };
    }
    releaseCrewService(s, c, c.task);
    c.patrol = false;
    c.animalWatch = false;
    c.careFloor = null;
    c.preferredLift = e.id;
    if (!commandCrew(s, c.id, c.floor, doorX(e.idx), { type: 'board', elev: e.id })) {
      return { ok: false, msg: manager ? 'Unable to send the manager to this elevator.' : 'Unable to send the staff member to this elevator.' };
    }
    e.managerOverride = { manager: c.id, stage: 'pickup', pickup: c.floor, destination: null };
    return { ok: true, msg: manager ? 'Manager priority pickup requested. Other trips will wait.' : 'Staff priority pickup requested. Other trips will wait.' };
  }

  function setCrewElevator(s, crewId, elevatorId) {
    const c = s.crew.find((person) => person.id === crewId);
    if (!c || !elevById(s, elevatorId)) return { ok: false, msg: 'Select a staff member and elevator.' };
    if (s.over || s.won || s.dayEnded || c.hp <= 0 || c.exhausted || ['dead', 'hidden', 'down', 'hospital', 'sleeping'].includes(c.state)) {
      return { ok: false, msg: 'That staff member is unavailable.' };
    }
    c.preferredLift = elevatorId;
    if (c.goal && c.goal.intent && c.goal.intent.type === 'board') {
      c.goal.intent.elev = elevatorId;
      c.goal.x = doorX(elevById(s, elevatorId).idx);
    }
    if (c.goal && ['walk', 'waitLift', 'idle'].includes(c.state)) {
      c.state = 'idle';
      c.liftId = null;
      routeCrew(s, c);
    }
    return { ok: true, msg: 'Travel elevator selected. Assign destinations to ride together.' };
  }

  function occupyCrewElevator(s, crewId, elevatorId) {
    const c = s.crew.find((person) => person.id === crewId);
    const e = elevById(s, elevatorId);
    if (!c || !e) return { ok: false, msg: 'Select a staff member and elevator.' };
    if (s.over || s.won || s.dayEnded || c.hp <= 0 || c.exhausted || ['dead', 'hidden', 'down', 'hospital', 'sleeping', 'stairs'].includes(c.state)) {
      return { ok: false, msg: 'That staff member is unavailable.' };
    }
    if (c.state === 'riding') {
      const current = s.elevators.find((lift) => lift.riders.includes(c.id));
      if (!current || current.broken || current.falling || current.possessed || powerOut(s) || s.fireLockdown) {
        return { ok: false, msg: 'Wait until the elevator can stop safely.' };
      }
      const floor = current.floors.reduce((best, f) => Math.abs(f - current.pos) < Math.abs(best - current.pos) ? f : best, current.floors[0]);
      commandCrew(s, c.id, floor, doorX(current.idx));
      c.liftTarget = floor;
      addStop(current, floor);
      return { ok: true, msg: 'Leaving at the nearest served floor.' };
    }
    if (fireActive(s)) return { ok: false, msg: 'Staff must use the stairs while a fire is active.' };
    if (!usable(e) || e.held || s.fireLockdown || !serves(e, c.floor)) return { ok: false, msg: 'That elevator cannot board here.' };
    if (e.riders.length >= capacity(e)) return { ok: false, msg: 'Elevator full: six people maximum.' };
    releaseCrewService(s, c, c.task);
    c.patrol = false;
    c.animalWatch = false;
    c.careFloor = null;
    c.preferredLift = e.id;
    commandCrew(s, c.id, c.floor, doorX(e.idx), { type: 'board', elev: e.id });
    return { ok: true, msg: 'Boarding for shelter. New orders or LEAVE ELEVATOR end the stay.' };
  }

  function releaseCrewService(s, c, task) {
    const intent = c.goal && c.goal.intent;
    const parts = typeof task === 'string' ? task.split(':') : [];
    const operation = intent && (intent.type === 'maint' || intent.type === 'clean') ? intent : { type: parts[0], elev: parts[1] };
    const e = operation.elev && elevById(s, operation.elev);
    if (e && e.autoReturn === operation.type) setOutOfService(s, e.idx, false);
  }

  function commandCrew(s, crewId, floor, x, intent, recoveryOrder = false) {
    const c = s.crew.find((k) => k.id === crewId);
    if (!c || c.slimeyKnockoutT > 0 || heldHostage(s, c.id)) return false;
    if (c.fireInstinct && s.incidents.some((fire) => fire.type === 'fire' && fire.floor === Math.round(floor) &&
        Math.abs(fire.x - x) <= fireRadius(fire))) {
      fireInstinctRefusal(s, c);
      return false;
    }
    if (c.survivalInstinct && Math.round(floor) <= C.MIN_FLOOR) {
      emit(s, 'info', 'Survival Instinct: ' + c.name + ' avoids B2.');
      return false;
    }
    if (c.hp <= 0 || c.state === 'dead' || c.state === 'hidden' || c.state === 'down' || c.state === 'hospital' || c.state === 'sleeping' || c.exhausted) return false;
    if (c.goal?.intent?.type === 'escortSanta' &&
        (intent?.type !== 'escortSanta' || intent.id !== c.goal.intent.id)) {
      const santa = s.incidents.find((inc) => inc.id === c.goal.intent.id && inc.securityEscort === c.id);
      if (santa) releaseSantaEscort(s, santa);
    }
    delete c.fireJob;
    if (c.showerVisit && intent?.type !== 'showerVisit') delete c.showerVisit;
    if (c.goal?.intent?.type === 'bodySnatch' && (intent?.type !== 'bodySnatch' ||
        intent.id !== c.goal.intent.id || intent.kind !== c.goal.intent.kind)) releasePatrolCarrier(s, c.id);
    if (c.goal?.intent?.type === 'dragPatrol' && (intent?.type !== 'dragPatrol' || intent.id !== c.goal.intent.id)) releasePatrolCarrier(s, c.id);
    if (!recoveryOrder && c.autoRecovery) {
      delete c.autoRecovery;
      emit(s, 'info', c.name + "'s automatic recovery was interrupted by a new order.");
    }
    if (['chatting', 'seated', 'toilet', 'meal'].includes(c.state)) c.state = 'idle';
    c.wcRemaining = 0;
    c.mealRemaining = 0;
    if (!intent || intent.type !== 'flee') {
      c.awaitingOrders = false;
      c.fleeing = false;
    }
    c.seat = null;
    c.socialRemaining = 0;
    if (!intent || intent.type !== 'incident') c.follow = null;
    if (typeof c.task === 'string' && c.task.startsWith('catch:')) c.task = null;
    floor = clamp(Math.round(floor), C.MIN_FLOOR, C.FLOORS - 1);
    x = clamp(x, 6, C.WORLD_W - 6);
    c.goal = { floor, x, intent: intent || null };
    if (c.state === 'waitLift') {
      c.state = 'idle';
      c.liftFloor = null;
    }
    if (c.state === 'idle' || c.state === 'walk') routeCrew(s, c);
    // riding / stairs: re-routed on arrival
    return true;
  }

  function fireInstinctRefusal(s, c) {
    c.fireRefusal = rnd(s) < 0.5 ? 'You go first moron' : 'You kidding me?';
    c.fireRefusalT = 3;
    emit(s, 'info', c.name + ': ' + c.fireRefusal, { floor: c.floor, x: c.x });
  }

  function restockTargets(s, kind) {
    return kind === 'dispenser' ? s.dispensers : s.fireExtinguishers;
  }

  function nextLitterJob(s, c) {
    const capacity = s.upgrades.litterCarrier ? 9 : 1;
    const bin = c.litterLoad < capacity && s.bins.find((b) => b.fill >= C.BIN_CAPACITY && !(b.porkBag && c.porkBag) &&
      !s.crew.some((other) => other !== c && other.goal?.intent?.type === 'litter' &&
        other.goal.intent.action === 'empty' && other.goal.floor === b.floor));
    if (bin) commandCrew(s, c.id, bin.floor, bin.x, { type: 'litter', action: 'empty', stage: 'travel', progress: 0 });
    else if (c.litterLoad) commandCrew(s, c.id, -1, C.LITTER_LIFT_X,
      { type: 'litter', action: 'deliver', stage: 'travel', progress: 0 });
    else clearCrewGoal(c);
  }

  function updateWaste(s, dt) {
    const waste = s.waste;
    if (waste.phase === 'idle' && waste.bags > 0) {
      waste.phase = 'descending';
      waste.progress = 0;
    }
    if (waste.phase !== 'idle') {
      if (waste.phase === 'disembarking') {
        const available = (c) => c && c.role === 'janitor' && c.hp > 0 && !c.exhausted && !c.terror &&
          c.floor === -1 && ['idle', 'walk'].includes(c.state) && !heldHostage(s, c.id);
        let worker = s.crew.find((c) => c.id === waste.exitCrew);
        if (!available(worker)) {
          worker = s.crew.find((c) => available(c) && c.state === 'idle' && !c.goal && !c.task && !c.awaitingOrders);
          if (!worker) {
            if (!waste.operatorMissing) emit(s, 'alarm', 'The waste lift needs a janitor on B1 to press its button.');
            waste.operatorMissing = true;
            waste.progress = 0;
          } else {
            waste.exitCrew = worker.id;
            waste.progress = 0;
          }
        }
        if (worker) {
          delete waste.operatorMissing;
          if (walk(worker, C.LITTER_LIFT_X - 16, T.walkSpeed, dt, s)) {
            worker.face = 1;
            waste.progress += dt;
          }
        }
      } else waste.progress += dt;
      const duration = waste.phase === 'collecting' ? C.WASTE_BAG_SECONDS * Math.max(1, waste.bags) :
        waste.phase === 'disembarking' ? 1.5 : 5;
      if (waste.progress >= duration) {
        waste.progress = 0;
        if (waste.phase === 'disembarking') {
          waste.phase = 'descending';
          delete waste.exitCrew;
          delete waste.operatorMissing;
        } else if (waste.phase === 'descending') waste.phase = 'arriving';
        else if (waste.phase === 'arriving') waste.phase = 'collecting';
        else if (waste.phase === 'collecting') {
          if (waste.porkBags) emit(s, 'good', 'The rubbish collector collected Porkhead.');
          waste.bags = 0;
          waste.porkBags = 0;
          waste.phase = 'ascending';
        } else {
          waste.phase = 'idle';
          waste.bags = waste.queued;
          waste.porkBags = waste.porkQueued || 0;
          waste.queued = 0;
          waste.porkQueued = 0;
        }
      }
    }
    for (const c of s.crew) {
      if (c.litterLoad && c.role === 'janitor' && c.state === 'idle' && !c.goal && !c.task &&
          !c.exhausted && c.hp > 0 && !c.awaitingOrders) nextLitterJob(s, c);
    }
  }

  function needsRestock(s, target, kind) {
    if (kind === 'dispenser' && target.broken) return false;
    return kind === 'dispenser' ? Object.keys(C.ITEMS).some((key) => target.stock[key] < dispenserCapacity(s, key)) : target.stock === 0;
  }

  function restockHelpers(s, kind, index) {
    if (!['dispenser', 'extinguisher'].includes(kind) || s.over || s.won || s.dayEnded) return [];
    const locations = restockTargets(s, kind);
    if (index !== undefined && (!Number.isInteger(index) || !locations[index])) return [];
    if (s.crew.some((c) => c.goal?.intent?.type === 'restockDispenser' && c.goal.intent.kind === kind)) return [];
    const targets = index === undefined ? locations : [locations[index]];
    if (!targets.some((target) => needsRestock(s, target, kind))) return [];
    return s.crew.filter((c) => ['janitor', 'manager'].includes(c.role) && c.hp > 0 && c.stamina > 0 &&
      !c.exhausted && !c.fleeing && c.state === 'idle' && !c.goal && !c.task &&
      !(c.follow && s.incidents.some((inc) => inc.id === c.follow)));
  }

  function dispatchRestock(s, kind, index, crewId) {
    if (!['dispenser', 'extinguisher'].includes(kind)) return { ok: false, msg: 'Select a valid restocking job.' };
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Restocking requires an active shift.' };
    const locations = restockTargets(s, kind);
    if (index !== undefined && (!Number.isInteger(index) || !locations[index])) return { ok: false, msg: 'Select a valid restocking location.' };
    if (s.crew.some((c) => c.goal?.intent?.type === 'restockDispenser' && c.goal.intent.kind === kind)) {
      return { ok: false, msg: kind === 'dispenser' ?
        'A dispenser restocking route is already in progress.' : 'An extinguisher restocking route is already in progress.' };
    }
    const targets = index === undefined ? locations.map((_, i) => i) : [index];
    if (!targets.some((i) => needsRestock(s, locations[i], kind))) {
      return { ok: false, msg: index === undefined ? 'All selected supplies are already full.' : 'This location is already fully stocked.' };
    }
    const available = restockHelpers(s, kind, index).filter((c) => crewId === undefined || c.id === crewId);
    available.sort((a, b) => (a.role === b.role ? 0 : a.role === 'janitor' ? -1 : 1) ||
      (Math.abs(a.floor - C.STAFF_STORE.floor) * C.FLOOR_H + Math.abs(a.x - C.STAFF_STORE.x)) -
      (Math.abs(b.floor - C.STAFF_STORE.floor) * C.FLOOR_H + Math.abs(b.x - C.STAFF_STORE.x)));
    const c = available[0];
    if (!c) return { ok: false, msg: 'No free janitor or manager is available to restock.' };
    if (!commandCrew(s, c.id, C.STAFF_STORE.floor, C.STAFF_STORE.x,
      { type: 'restockDispenser', kind, stage: 'collect', targets, current: 0, progress: 0 })) {
      return { ok: false, msg: 'Unable to send staff for restocking supplies.' };
    }
    return { ok: true, crew: c.id, msg: c.name + ' is collecting restocking supplies from the B1 staff storeroom.' };
  }

  function restockDispensers(s, _crewId, index) {
    return dispatchRestock(s, 'dispenser', index);
  }

  function dispatchDispenserTechnician(s, index) {
    const dispenser = Number.isInteger(index) && s.dispensers[index];
    if (!dispenser || s.over || s.won || s.dayEnded) return { ok: false, msg: 'This dispenser cannot be serviced now.' };
    if (!dispenser.broken) return { ok: false, msg: 'This dispenser is not broken.' };
    const incident = s.incidents.find((inc) => inc.type === 'dispenserfault' && inc.dispenser === index);
    if (!incident) return { ok: false, msg: 'No repairable fault was found for this dispenser.' };
    if (incident.responder !== null) return { ok: false, msg: 'A repair service is already assigned to this dispenser.' };
    if (s.crew.some((c) => c.goal?.intent?.id === incident.id || c.follow === incident.id || c.task === incident.id ||
        c.goalQueue?.some((goal) => goal.intent?.id === incident.id))) {
      return { ok: false, msg: 'A technician is already assigned to this dispenser.' };
    }
    const choices = incidentAssignments(s, incident.id).filter((action) => {
      const c = s.crew.find((worker) => worker.id === action.crewId);
      return c && c.role === 'technician' && c.state === 'idle' && c.hp > 0 && c.stamina > 0 &&
        !c.exhausted && !c.fleeing && !c.goal && !c.task &&
        !(c.follow && s.incidents.some((inc) => inc.id === c.follow));
    });
    choices.sort((a, b) => {
      const first = s.crew.find((c) => c.id === a.crewId);
      const second = s.crew.find((c) => c.id === b.crewId);
      return Math.abs(first.floor - dispenser.floor) * C.FLOOR_H + Math.abs(first.x - dispenser.x) -
        Math.abs(second.floor - dispenser.floor) * C.FLOOR_H - Math.abs(second.x - dispenser.x);
    });
    if (!choices.length) return { ok: false, msg: 'No available level 3 technician with Vending Machine Training. Call the paid repair service instead.' };
    const result = dispatchIncident(s, incident.id, choices[0].crewId, choices[0].intent.type);
    return result.ok ? { ...result, msg: 'Technician dispatched to repair the dispenser.' } : result;
  }

  function nextRestockTarget(s, c, task) {
    if (task.current >= task.targets.length) {
      c.goal = null;
      c.state = 'idle';
      emit(s, 'good', c.name + ' finished the restocking route.');
      return;
    }
    task.stage = 'deliver';
    task.progress = 0;
    const next = restockTargets(s, task.kind)[task.targets[task.current]];
    commandCrew(s, c.id, next.floor, next.x, task);
  }

  function routeCrew(s, c) {
    const g = c.goal;
    if (!g) {
      c.state = 'idle';
      return;
    }
    if (c.survivalInstinct && g.floor === C.MIN_FLOOR) {
      releaseCrewService(s, c, c.task);
      c.follow = null;
      clearCrewGoal(c);
      emit(s, 'info', 'Survival Instinct: ' + c.name + ' avoids B2.');
      return;
    }
    if (g.intent && g.intent.type === 'board') {
      const e = elevById(s, g.intent.elev);
      if (!e || fireActive(s)) {
        c.goal = null;
        c.state = 'idle';
        emit(s, 'alarm', fireActive(s) ? 'Staff must use the stairs while a fire is active.' : 'That elevator cannot board here.');
        return;
      }
      c.state = 'walk';
      c.wx = doorX(e.idx);
      return;
    }
    if (c.floor === g.floor) {
      c.state = 'walk';
      c.wx = g.x;
      return;
    }
    const se = elevById(s, c.preferredLift);
    const lift = g.intent?.type !== 'escortSanta' && !s.bodySnatches.some((job) => job.carrier === c.id && job.stage === 'carrying') &&
      !s.invasion?.patrol?.members.some((m) => m.draggedBy === c.id) && se && usable(se) && !se.held && !se.manualStop && !fireActive(s) && !s.fireLockdown &&
      !powerOut(s) && serves(se, c.floor) && serves(se, g.floor);
    c.liftId = lift ? se.id : null;
    c.state = 'walk';
    c.wx = lift ? doorX(se.idx) : STAIRS_CX;
    c.via = lift ? 'lift' : 'stairs';
  }

  function crewArrived(s, c) {
    const g = c.goal;
    if (g?.intent?.type === 'pestTreat') {
      c.state = 'idle';
      return;
    }
    if (g?.intent?.type === 'pestSupply') {
      c.goal = null;
      c.state = 'idle';
      if (!s.incidents.some((inc) => inc.id === g.intent.id)) return;
      const result = buyItem(s, c.id, g.intent.index, g.intent.item);
      if (!result.ok) emit(s, 'alarm', c.name + ': ' + result.msg);
      return;
    }
    if (g?.intent?.type === 'escortSanta') {
      const santa = s.incidents.find((inc) => inc.id === g.intent.id && inc.securityEscort === c.id);
      if (santa) {
        santa.floor = c.floor;
        santa.x = c.x;
        resolveIncident(s, santa, 'escorted out of the building by ' + c.name);
      } else clearCrewGoal(c);
      return;
    }
    if (g?.intent?.type === 'bodySnatch') return;
    if (['dumpAPoo', 'dumpAPee'].includes(g?.intent?.type)) {
      const target = s.incidents.find((inc) => inc.id === g.intent.id);
      const pee = g.intent.type === 'dumpAPee';
      if (!dumpTarget(c, target, pee ? 'pee' : 'poo')) {
        clearCrewGoal(c);
        emit(s, 'alarm', 'That corpse is no longer available for ' + (pee ? 'Dump-a-pee.' : 'Dump-a-poo.'));
        return;
      }
      target[pee ? 'peeFlight' : 'dumpFlight'] = { t: 0 };
      c.dumpSitT = 1.5;
      clearCrewGoal(c);
      emit(s, 'info', c.name + (pee ? ' drops pee' : ' drops a load') + ' down the shaft!',
        { floor: c.floor, x: c.x, dumpFocus: target.id });
      return;
    }
    if (g?.intent?.type === 'toiletBlow') {
      const target = s.incidents.find((inc) => inc.id === g.intent.id);
      if (!applyToiletBlow(s, c, target)) {
        clearCrewGoal(c);
        emit(s, 'alarm', 'Toilet Blow missed: the target or nearby working WC is no longer available.');
      } else clearCrewGoal(c);
      return;
    }
    if (g?.intent?.type === 'scorecarderShaft') {
      const target = s.people.find((p) => p.id === g.intent.id && p.scorecarder && p.state === 'knockedOut' &&
        !p.scorecarderShaft && !p.escortedBy && !policeHoldingPerson(s, p));
      if (target?.scorecarderCarrier === c.id) {
        delete target.scorecarderCarrier;
        target.scorecarderShaft = { t: 0, dropper: c.id };
        target.x = doorX(C.ELEVATORS.findIndex((e) => e.service));
        clearCrewGoal(c);
        emit(s, 'alarm', c.name + ' drops Scorecarder down the service shaft!',
          { floor: target.floor, x: target.x, scorecarderFallFocus: target.id });
      } else if (target && !target.scorecarderCarrier && target.floor === c.floor && Math.abs(target.x - c.x) <= 2) {
        target.scorecarderCarrier = c.id;
        commandCrew(s, c.id, C.FLOORS - 1, doorX(C.ELEVATORS.findIndex((e) => e.service)), g.intent);
      } else {
        clearCrewGoal(c);
        emit(s, 'alarm', 'Scorecarder is no longer available for the shaft.');
      }
      return;
    }
    if (['porkBin', 'porkShaft'].includes(g?.intent?.type)) {
      const target = s.incidents.find((inc) => inc.id === g.intent.id &&
        (inc.type === 'porkhead' || g.intent.type === 'porkShaft' && isPorkCorpse(inc)));
      if (!target || target.type === 'porkhead' && !(target.knockoutT > 0) || target.porkShaft || target.escortedBy || target.detained ||
          g.intent.type === 'porkShaft' && target.responder !== null || policeHolding(s, target)) {
        clearCrewGoal(c);
        emit(s, 'alarm', 'Porkhead is no longer available for this action.');
        return;
      }
      if (target.porkCarrier === c.id) {
        if (g.intent.type === 'porkShaft') {
          delete target.porkCarrier;
          target.porkShaft = { t: 0, dropper: c.id };
          target.x = doorX(C.ELEVATORS.findIndex((e) => e.service));
          clearCrewGoal(c);
          emit(s, 'alarm', c.name + ' drops Porkhead down the service shaft!', { floor: target.floor, x: target.x, porkFallFocus: target.id });
          return;
        }
        const bin = s.bins.find((b) => b.floor === c.floor);
        if (!bin || bin.porkBag) {
          delete target.porkCarrier;
          clearCrewGoal(c);
          emit(s, 'alarm', 'This bin already contains Porkhead.');
          return;
        }
        bin.fill = Math.max(1, bin.fill);
        bin.porkBag = true;
        delete target.porkCarrier;
        resolveIncident(s, target, 'thrown into a litter bin');
        clearCrewGoal(c);
        emit(s, 'good', c.name + ' put Porkhead in the litter bin. A janitor can empty it.');
      } else if (!target.porkCarrier && target.floor === c.floor && Math.abs(target.x - c.x) <= 2) {
        target.porkCarrier = c.id;
        commandCrew(s, c.id, g.intent.type === 'porkShaft' ? C.FLOORS - 1 : c.floor,
          g.intent.type === 'porkShaft' ? doorX(C.ELEVATORS.findIndex((e) => e.service)) : C.BIN_X, g.intent);
      } else {
        clearCrewGoal(c);
        emit(s, 'alarm', 'Porkhead is no longer available for the bin.');
      }
      return;
    }
    if (g?.intent?.type === 'dragPatrol') {
      const body = patrolMember(s, g.intent.id);
      if (!body || body.state !== 'dead') { clearCrewGoal(c); return; }
      if (body.draggedBy === c.id) {
        deliverPatrolBody(s, body);
        clearCrewGoal(c);
      } else if (body.draggedBy === null && body.floor === c.floor && Math.abs(body.x - c.x) <= 2) {
        body.draggedBy = c.id;
        commandCrew(s, c.id, -1, C.LITTER_LIFT_X, g.intent);
      } else if (body.draggedBy === null) {
        commandCrew(s, c.id, body.floor, body.x, g.intent);
      } else clearCrewGoal(c);
      return;
    }
    if (g?.intent?.type === 'calmNpc') {
      const target = calmingTarget(s, g.intent);
      if (target && (target.floor !== c.floor || Math.abs(target.x - c.x) > 18)) {
        commandCrew(s, c.id, target.floor, target.x, g.intent);
        return;
      }
      c.goal = null;
      c.state = 'idle';
      calmPassenger(s, c, g.intent);
      return;
    }
    if (g && g.intent && g.intent.type === 'board') {
      const e = elevById(s, g.intent.elev);
      if (e && usable(e) && !fireActive(s) && serves(e, c.floor)) {
        c.goal = null;
        c.state = 'waitLift';
        c.liftId = e.id;
        c.liftFloor = c.floor;
        c.liftTarget = null;
        crewHallCall(e, c.floor);
        return;
      }
      emit(s, 'alarm', 'That elevator cannot board here.');
    }
    if (g && g.intent && g.intent.type === 'catchAnimal') {
      const animal = s.people.find((p) => p.id === g.intent.person && C.PERSON_KINDS[p.kind]?.animal);
      const spot = chaseSpot(s, animal);
      if (animal && spot.floor === c.floor && Math.abs(spot.x - c.x) <= 18) {
        c.state = 'idle';
        return;
      }
      if (animal) {
        g.floor = spot.floor;
        g.x = spot.x;
        routeCrew(s, c);
        return;
      }
      emit(s, 'info', 'The animal is no longer here to catch.');
    }
    if (g && g.intent && g.intent.type === 'extinguisher') {
      const cabinet = s.fireExtinguishers[g.intent.index];
      if (cabinet && cabinet.stock && !c.item && cabinet.floor === c.floor && Math.abs(cabinet.x - c.x) <= 24) {
        cabinet.stock = 0;
        c.item = { type: 'extinguisher', uses: C.ITEMS.extinguisher.uses };
        emit(s, 'good', c.name + ' picked up an extinguisher. Five foam charges; zero vending-machine drama.');
      } else emit(s, 'alarm', 'That extinguisher cabinet is empty or your hands are full.');
    }
    c.goal = null;
    c.state = 'idle';
    if (g?.intent?.type === 'reviveDaniel') {
      const { kind, id, useKit } = g.intent;
      const target = danielKnockoutTarget(s, kind, id);
      if (!target || target.floor !== c.floor || Math.abs(target.x - c.x) > 24 ||
          (useKit && !['medkit', 'advancedMedkit'].includes(c.item?.type))) {
        emit(s, 'info', 'The knockout victim is no longer available for revival.');
        return;
      }
      c.goal = g;
      g.intent.progress = 0;
      return;
    }
    if (g?.intent?.type === 'reviveChildren') {
      const children = s.cryingChildren.find((group) => group.koId === g.intent.id && group.state === 'knockedOut');
      if (children && children.floor === c.floor && Math.abs(children.x - c.x) <= 18) {
        c.goal = g;
        g.intent.progress = 0;
      } else emit(s, 'info', 'The children no longer need revival.');
      return;
    }
    if (g?.intent?.type === 'openGift') openReindeerGift(s, c, g.intent.id);
    if (g?.intent?.type === 'collectTip') collectCashTip(s, c, g.intent.id);
    if (g?.intent?.type === 'collectCelebrityBag') collectCelebrityBag(s, c, g.intent.id);
    if (g?.intent?.type === 'openTreeGift') openTreeGift(s, c, g.intent.index);
    if (g?.intent?.type === 'knockout') {
      const target = s.incidents.find((inc) => inc.id === g.intent.id);
      if (target && awaitRidingTarget(s, c, g, target)) return;
      if (target && (target.floor !== c.floor || Math.abs(target.x - c.x) > 18 || target.mode === 'stairs')) {
        commandCrew(s, c.id, target.floor, target.x, g.intent);
      } else finishKnockout(s, c, target);
      return;
    }
    if (g?.intent?.type === 'knockoutPerson') {
      const target = scorecarderTarget(s, g.intent.id);
      if (target && awaitRidingTarget(s, c, g, target)) return;
      if (target && (target.floor !== c.floor || Math.abs(target.x - c.x) > 18 || target.state === 'stairs')) {
        commandCrew(s, c.id, target.floor, target.x, g.intent);
      } else if (target && c.role === 'manager' && c.stamina >= T.knockoutStamina && !(c.terrified > 0)) {
        c.stamina -= T.knockoutStamina;
        c.strikeT = 0.8;
        c.strikeFace = Math.sign(target.x - c.x) || c.face || 1;
        knockOutPerson(s, target, 'manager');
        awardCrewXp(s, c);
        emit(s, 'good', c.name + ' knocked out Scorecarder for 30 seconds!', { floor: target.floor, x: target.x });
      } else emit(s, 'alarm', 'Knockout unavailable: check target, stamina and distance.');
      return;
    }
    if (g?.intent?.type === 'toilet') {
      if (toiletLocations(s).some((spot) => spot.floor === c.floor && spot.x === c.x) && toiletAvailable(s, c.floor)) {
        c.state = 'toilet';
        c.wcRemaining = C.WC.seconds;
        c.follow = null;
        c.task = null;
      } else emit(s, 'alarm', c.name + ' could not enter the WC: full, jammed or unsafe. No stamina gained.');
    }
    if (g?.intent?.type === 'meal') {
      if (c.floor === C.CANTEEN.floor && c.x === C.CANTEEN.x && c.mealDay !== s.day &&
          !s.incidents.some((inc) => inc.type === 'fire' && inc.floor === C.CANTEEN.floor)) {
        c.state = 'meal';
        c.mealRemaining = canteenMealDuration(s);
        requestCanteenSeat(s, c);
        c.follow = null;
        c.task = null;
      } else emit(s, 'alarm', 'The canteen is unsafe or that staff member already ate this shift.');
    }
    if (g?.intent?.type === 'showerVisit' && c.showerVisit?.phase === 'travel' &&
        c.floor === c.showerVisit.floor) {
      c.showerVisit.phase = 'queue';
      c.showerVisit.order = s.nextId++;
    }
    if (g && g.intent && g.intent.type === 'patrol') c.patrolTimer = T.patrolPauseSeconds;
    if (g && g.intent && g.intent.type === 'flee') c.fleeing = false;
    if (g && g.intent && g.intent.type === 'social') {
      const seat = g.intent.seat;
      if (loungeSafe(s, c.floor) && !seatOccupied(s, seat, c)) {
        c.seat = seat;
        c.state = 'chatting';
        c.socialRemaining = 8;
      }
    }
    if (g && g.intent && g.intent.type === 'sit') {
      const seat = g.intent.seat;
      if (seat && C.REST_CHAIRS.some((chair) => chair.floor === seat.floor && chair.x === seat.x) &&
          loungeSafe(s, c.floor) && !seatOccupied(s, seat, c)) {
        c.seat = seat;
        c.state = 'seated';
        emit(s, 'info', c.name + ' sat down to slowly recover stamina.');
      } else emit(s, 'alarm', 'That recovery chair is occupied or unsafe. Choose another chair.');
    }
    if (g && g.intent && g.intent.type === 'revive') finishCrewRevive(s, c, g.intent.id);
    if (g && g.intent && g.intent.type === 'dispenser') {
      c.goal = { floor: c.floor, x: c.x, intent: { type: 'dispenserWait', index: g.intent.index } };
      emit(s, 'vending', null, { crew: c.id, dispenser: g.intent.index });
    }
    if (g?.intent?.type === 'coffeeMachine') {
      const machine = s.coffeeMachines[g.intent.index];
      if (!machine || machine.floor !== c.floor || Math.abs(machine.x - c.x) > 2 || machine.broken || machine.cooldown > 0) {
        emit(s, 'alarm', 'The coffee machine is unavailable. Try again later.');
      } else {
        const improved = !!s.upgrades.betterCoffeeMachines;
        const restored = improved ? 30 : 20;
        c.stamina = Math.min(crewMax(c), c.stamina + restored);
        machine.cooldown = 10;
        emit(s, 'good', c.name + ' drank coffee: +' + restored + ' stamina.');
        if (rnd(s) < (improved ? 0.025 : 0.05)) {
          addIncident(s, 'mess', machine.floor, machine.x - 12, { kind: 'spilled coffee' });
        }
        if (rnd(s) < (improved ? 0.015 : 0.03)) {
          machine.broken = true;
          machine.service = { phase: 'arriving', progress: 0 };
          emit(s, 'alarm', 'A coffee machine broke. The coffee repair crew is on its way.', { floor: machine.floor, x: machine.x });
        }
      }
    }
    if (g && g.intent && g.intent.type === 'enginePanel') {
      if (enginePanelReach(s, c)) emit(s, 'enginePanel', null, { crew: c.id });
      else emit(s, 'alarm', 'An available technician must be at the unlocked engine panel.');
    }
    if (g?.intent?.type === 'temperaturePanel') {
      if (temperaturePanelReach(s, c)) emit(s, 'temperaturePanel', null, { crew: c.id });
      else emit(s, 'alarm', 'An available technician must be at the B1 temperature panel.');
    }
    if (g?.intent?.type === 'divineReset') {
      const result = activateDivineReset(s, c.id);
      emit(s, result.ok ? 'good' : 'alarm', result.msg);
    }
    if (g && g.intent && g.intent.type === 'emergencyLights') {
      const result = activateEmergencyLights(s, c.id);
      emit(s, result.ok ? 'good' : 'alarm', result.msg);
    }
    if (g && g.intent && g.intent.type === 'restockDispenser') {
      const task = g.intent;
      if (task.stage === 'collect') {
        nextRestockTarget(s, c, task);
      } else if (needsRestock(s, restockTargets(s, task.kind)[task.targets[task.current]], task.kind)) {
        task.stage = 'working';
        task.progress = 0;
        c.goal = g;
      } else {
        task.current++;
        nextRestockTarget(s, c, task);
      }
    }
    if (g && g.intent && g.intent.type === 'litter') {
      if (g.intent.action === 'deliver') {
        if (s.waste.phase === 'idle') {
          s.waste.bags += c.litterLoad || 0;
          if (c.porkBag) s.waste.porkBags = (s.waste.porkBags || 0) + 1;
          if (c.litterLoad) {
            s.waste.phase = 'disembarking';
            s.waste.progress = 0;
            s.waste.exitCrew = c.id;
          }
        } else {
          s.waste.queued += c.litterLoad || 0;
          if (c.porkBag) s.waste.porkQueued = (s.waste.porkQueued || 0) + 1;
        }
        delete c.porkBag;
        c.litterLoad = 0;
        emit(s, 'good', c.name + ' delivered litter bags to the waste lift.');
      } else {
        g.intent.stage = 'working';
        c.goal = g;
      }
    }
    if (g && g.intent && g.intent.type === 'incident') {
      c.follow = g.intent.id;
      const target = s.incidents.find((inc) => inc.id === g.intent.id);
      if (c.role === 'manager' && target && [...HARASSER_TYPES, ...HOLIDAY_TYPES].includes(target.type)) {
        if (awaitRidingTarget(s, c, { ...g, intent: { type: 'knockout', id: target.id } }, target)) return;
        if (target.floor !== c.floor || Math.abs(target.x - c.x) > 18 || target.mode === 'stairs') {
          commandCrew(s, c.id, target.floor, target.x, { type: 'knockout', id: target.id });
        } else finishKnockout(s, c, target);
      }
    }
    if (g && g.intent && g.intent.type === 'use') applyItem(s, c, g.intent);
    if (g && g.intent && g.intent.type === 'sleep') {
      c.state = 'sleeping';
      c.exhausted = true;
      c.sleepRemaining = T.sleepMinutes;
      emit(s, 'info', '😴 ' + c.name + ' is resting in the lobby staff quarters for four hours.');
    }
    if (g && g.intent && g.intent.type === 'hide') {
      c.state = 'hidden';
      c.follow = null;
      emit(s, 'info', c.name + ' is hidden in the floor 1 staff quarters until released.');
    }
    if (g && g.intent && g.intent.type === 'heal') {
      const k = s.crew.find((x) => x.id === g.intent.crew);
      if (k && awaitRidingTarget(s, c, g, k)) return;
      if (k && k.floor === c.floor && Math.abs(k.x - c.x) > 20) commandCrew(s, c.id, k.floor, k.x + 6, g.intent);
    }
  }

  function canKnockout(c, inc) {
    const assassin = ['bastard', 'voss'].includes(inc.type);
    return [...HARASSER_TYPES, ...HOLIDAY_TYPES, 'bastard', 'voss'].includes(inc.type) &&
      !inc.escortedBy && !inc.detained && inc.lift?.phase !== 'riding' && !(inc.knockoutT > 0) && c.hp > 0 &&
      !c.exhausted && !(c.terrified > 0) &&
      (assassin || inc.type === 'porkhead' || c.role === 'security' && c.level >= 3 || c.role === 'manager' &&
        (HARASSER_TYPES.includes(inc.type) || c.level >= 5));
  }

  function finishKnockout(s, c, inc) {
    if (s.over || s.won || s.dayEnded || !inc || !canKnockout(c, inc) || c.stamina < T.knockoutStamina ||
        c.floor !== inc.floor || Math.abs(c.x - inc.x) > 18 || inc.mode === 'stairs') {
      c.follow = null;
      emit(s, 'alarm', 'Knockout unavailable: check target, level, stamina and distance.');
      return false;
    }
    c.stamina -= T.knockoutStamina;
    c.strikeT = 0.8;
    c.strikeFace = Math.sign(inc.x - c.x) || c.face || 1;
    if (['bastard', 'voss'].includes(inc.type) && rnd(s) >= 0.6) {
      inc.retaliationT = 6;
      inc.retaliationCrew = c.id;
      emit(s, 'alarm', c.name + ' failed to knock out ' + inc.name + '. Watch for retaliation in six seconds!',
        { floor: inc.floor, x: inc.x });
      return true;
    }
    inc.knockoutT = T.danielKnockoutSeconds;
    inc.knockoutCause = 'crew';
    inc.progress = 0;
    if (inc.type === 'grinch') dropGrinchPresents(s, inc);
    if (inc.type === 'santa') {
      inc.santaWcT = 0;
      inc.antic = null;
      inc.anticT = 0;
    }
    clearIncidentAssignments(s, inc);
    awardCrewXp(s, c);
    emit(s, 'good', c.name + ' knocked out ' + C.INCIDENTS[inc.type].name + ' for 30 seconds! Call police to collect them.',
      { floor: inc.floor, x: inc.x });
    return true;
  }

  function collectPresent(s, c) {
    rewardPositiveJoy(s);
    s.achievements.presents = Math.min(50, s.achievements.presents + 1);
    if (s.achievements.presents === 50) unlockAchievement(s, 'presents:50');
    if (rnd(s) < 0.1) {
      awardCrewXp(s, c, 3);
      emit(s, 'good', c.name + ' found 3 XP in the present!');
    }
  }

  function openReindeerGift(s, c, id) {
    const gift = s.reindeerGifts.find((item) => item.id === id);
    if (!gift || c.role !== 'manager' || c.floor !== gift.floor || Math.abs(c.x - gift.x) > 18) {
      emit(s, 'info', 'Only the manager can open a nearby reindeer present.');
      return;
    }
    s.reindeerGifts.splice(s.reindeerGifts.indexOf(gift), 1);
    collectPresent(s, c);
    s.money += gift.money;
    s.stats.moneyDay += gift.money;
    const kind = gift.source === 'santa' ? 'Santa' : gift.source === 'recovered' ? 'recovered' : 'reindeer';
    emit(s, 'good', c.name + ' opened a ' + kind + ' present: +$' + gift.money + '!', { floor: gift.floor, x: gift.x });
    emit(s, 'float', '+$' + gift.money, { floor: gift.floor, x: gift.x, color: '#ffd700' });
  }

  function collectCashTip(s, c, id) {
    const tip = s.cashTips.find((item) => item.id === id);
    if (!tip || c.role !== 'manager' || c.floor !== tip.floor || Math.abs(c.x - tip.x) > 18) {
      emit(s, 'info', 'Only the manager can collect a nearby tip.');
      return;
    }
    s.cashTips.splice(s.cashTips.indexOf(tip), 1);
    rewardPositiveJoy(s);
    s.money += tip.money;
    s.stats.moneyDay += tip.money;
    emit(s, 'good', c.name + ' collected a $' + tip.money + ' tip. SHP cannot touch it!', { floor: tip.floor, x: tip.x });
    emit(s, 'float', '+$' + tip.money, { floor: tip.floor, x: tip.x, color: '#9cff9c' });
  }

  function updateCashTips(s, dt) {
    for (let i = s.cashTips.length - 1; i >= 0; i--) {
      const tip = s.cashTips[i];
      tip.age += dt;
      if (tip.age >= T.tipSeconds) {
        s.cashTips.splice(i, 1);
        continue;
      }
      const manager = s.crew.find((c) => c.role === 'manager' && c.floor === tip.floor && Math.abs(c.x - tip.x) <= 6 &&
        ['idle', 'walk', 'walking'].includes(c.state));
      if (manager) collectCashTip(s, manager, tip.id);
    }
  }

  function collectCelebrityBag(s, c, id) {
    const bag = s.celebrityBags.find((item) => item.id === id);
    if (!bag || c.role !== 'manager' || c.floor !== bag.floor || Math.abs(c.x - bag.x) > 18) {
      emit(s, 'info', 'Only the manager can collect a nearby celebrity bag.');
      return;
    }
    s.celebrityBags.splice(s.celebrityBags.indexOf(bag), 1);
    rewardPositiveJoy(s);
    if (rnd(s) < 0.5) {
      const money = rint(s, 60, 120);
      s.money += money;
      s.stats.moneyDay += money;
      emit(s, 'good', c.name + ' collected a celebrity bag: +$' + money + '!', { floor: bag.floor, x: bag.x });
      emit(s, 'float', '+$' + money, { floor: bag.floor, x: bag.x, color: '#ffd700' });
    } else {
      awardCrewXp(s, c, 3);
      emit(s, 'good', c.name + ' collected a celebrity bag: +3 XP!', { floor: bag.floor, x: bag.x });
      emit(s, 'float', '+3 XP', { floor: bag.floor, x: bag.x, color: '#ffd700' });
    }
  }

  function updateCelebrityBags(s, dt) {
    for (let i = s.celebrityBags.length - 1; i >= 0; i--) {
      s.celebrityBags[i].age += dt;
      if (s.celebrityBags[i].age >= T.celebrityBagSeconds) s.celebrityBags.splice(i, 1);
    }
  }

  function openTreeGift(s, c, index) {
    const gift = s.furniture[index];
    if (!gift || gift.kind !== 'present' || gift.stolen || gift.flight || c.role !== 'manager' ||
        c.floor !== gift.floor || Math.abs(c.x - gift.x) > 18) {
      emit(s, 'info', 'Only the manager can open an available nearby Christmas present.');
      return;
    }
    gift.stolen = true;
    collectPresent(s, c);
    const money = rint(s, 10, 100);
    s.money += money;
    s.stats.moneyDay += money;
    emit(s, 'good', c.name + ' opened a Christmas present: +$' + money + '!', { floor: gift.floor, x: gift.x });
    emit(s, 'float', '+$' + money, { floor: gift.floor, x: gift.x, color: '#ffd700' });
  }

  // Can this crew member contribute to the incident directly?
  function canHelp(c, inc) {
    if (inc.burning || inc.burnInjury || inc.type === 'injury' && inc.burnVictim && c.id === inc.burnVictim.id) return false;
    if (c.survivalInstinct && inc.floor === C.MIN_FLOOR) return false;
    if (inc.escortedBy || inc.detained) return false;
    if (c.state === 'dead' || c.state === 'hidden' || c.exhausted || c.state === 'sleeping' || c.state === 'down' || c.state === 'hospital') return false;
    if (inc.type === 'furious') {
      return c.role === 'security' && c.level >= T.furiousSecurityLevel && c.hp > 0 && c.stamina > 0 && !(c.terrified > 0);
    }
    if (c.role === 'security' && SECURITY_TARGETS.includes(inc.type)) {
      return c.hp > 0 && c.stamina > 0 && !(c.terrified > 0);
    }
    if ([...HARASSER_TYPES, ...HOLIDAY_TYPES].includes(inc.type)) {
      return canKnockout(c, inc) && c.stamina >= T.knockoutStamina;
    }
    switch (inc.type) {
      case 'daniel':
        return c.role === 'manager' && c.hp > 0 && c.stamina > 0;
      case 'trapped':
        return false; // call the rescue team
      case 'disruptor':
        return c.role === 'manager';
      case 'dispenserfault':
        return c.role === 'technician' && c.level >= 3 && c.vendingTraining === true;
      case 'malfunction':
      case 'overheat':
      case 'lightsout':
      case 'showerjam':
        return c.role === 'technician';
      case 'injury':
        if (inc.carAccident) return c.role === 'medic';
        if (Number.isInteger(inc.personVictim) && (inc.danielKnockoutT > 0 || injurySeverity(inc) === 'medium')) return true;
        return c.role === 'medic' || (c.role === 'janitor' && c.level >= 3 && injurySeverity(inc) === 'light') ||
          (c.level >= 3 && Number.isInteger(inc.crewVictim) && c.id !== inc.crewVictim);
      case 'mess':
      case 'toiletjam':
        return c.role === 'janitor';
      case 'rat':
        return !inc.elev && (c.role === 'janitor' || c.role === 'manager');
      case 'ghost':
        return inc.knockoutT > 0 ? inc.tier <= 2 && c.role === 'janitor' : c.role === 'manager' && !inc.basement && !(inc.calmT > 0);
      case 'cat':
        return c.role === 'janitor' || c.role === 'manager';
      case 'intruder':
      case 'robber':
        return c.role === 'manager';
      case 'shadow':
      case 'possessed':
        return false; // holy water or the exorcist
    }
    return false;
  }

  function actionLabel(c, inc) {
    const def = C.INCIDENTS[inc.type];
    if (c.role === 'manager' && canKnockout(c, inc)) return 'Knock out ' + def.name + ' (-25 stamina)';
    if (inc.type === 'daniel' && canHelp(c, inc)) return 'Challenge Daniel S. (stamina battle)';
    if (c.role === 'security' && SECURITY_TARGETS.includes(inc.type)) {
      if (HARASSER_TYPES.includes(inc.type)) return 'Escort out ' + def.name + ' (uses stamina)';
      return inc.type === 'marauder' ? 'Challenge the Mammoth Marauder (stamina battle)' : 'Escort out the ' + def.name.toLowerCase() + ' (uses stamina)';
    }
    switch (inc.type) {
      case 'disruptor':
        return 'Tackle the troublemaker (-50 HP; fatal at 50 HP or below)';
      case 'trapped':
        return 'Free people from elevator ' + inc.elev;
      case 'malfunction':
        return 'Repair elevator ' + inc.elev;
      case 'dispenserfault':
        return 'Repair the dispenser';
      case 'overheat':
        return 'Fix overheating servers';
      case 'lightsout':
        return 'Restore the lights';
      case 'injury':
        return (inc.carAccident || injurySeverity(inc) === 'medium' ? 'Revive ' : 'Treat ') + inc.victim;
      case 'mess':
        return 'Clean the ' + (inc.kind || 'mess');
      case 'toiletjam':
        return 'Unblock the toilet';
      case 'showerjam':
        return 'Repair the shower door';
      case 'rat':
        return 'Catch the rat';
      case 'ghost':
        return inc.knockoutT > 0 && inc.tier <= 2 ? 'Sweep away the knocked-out ghost' : 'Calm the ghost';
      case 'cat':
        return 'Catch the cat';
      case 'intruder':
        return 'Stall the intruder';
      case 'robber':
        return 'Distract the robber';
    }
    return 'Go to ' + def.name.toLowerCase();
  }

  function needsText(inc) {
    if (inc.type === 'ghost' && inc.knockoutT > 0 && inc.tier <= 2) return 'janitor';
    if (inc.type === 'injury' && inc.carAccident) return 'medic / ambulance / Advanced Medikit';
    if (inc.type === 'injury' && Number.isInteger(inc.personVictim) &&
        (inc.danielKnockoutT > 0 || injurySeverity(inc) === 'medium')) return 'any staff member';
    if (inc.type === 'injury') return injurySeverity(inc) === 'serious' ? 'medic / ambulance' : 'medic';
    const svc = Object.keys(C.SERVICES).filter((k) => C.SERVICES[k].handles.indexOf(inc.type) !== -1).map((k) => C.SERVICES[k].name.toLowerCase());
    const def = C.INCIDENTS[inc.type];
    const who = def.role && def.role !== 'manager' ? [C.ROLES[def.role].name.toLowerCase()] : [];
    if (def.horror) who.push('holy water');
    return who.concat(svc).join(' / ');
  }

  // Which incidents can a carried item be used on?
  const ITEM_TARGETS = {
    extinguisher: ['fire', 'burning'],
    medkit: ['injury'],
    advancedMedkit: ['injury'],
    toolbox: ['malfunction', 'overheat'],
    mop: ['mess'],
    holywater: ['ghost', 'shadow', 'possessed'],
    ghosttrap: ['ghost'],
    bugspray: ['roaches'],
    rattrap: ['ratinfestation'],
  };

  function advancedMedkitTarget(s, inc) {
    return inc.type === 'injury' && !burnVictim(s, inc.burnVictim)?.burning && (inc.danielKnockoutT > 0 || s.crew.some((victim) =>
      victim.id === inc.crewVictim && victim.state === 'down' && victim.hp <= 0));
  }

  function crewAidHelpers(s, victimId) {
    const inc = s.incidents.find((i) => i.type === 'injury' && i.crewVictim === victimId);
    if (!inc || !advancedMedkitTarget(s, inc) || inc.escortedBy || s.over || s.won || s.dayEnded) return [];
    return s.crew.filter((c) => c.id !== victimId && c.hp > 0 && c.stamina > 0 && !c.exhausted && !c.fleeing &&
      !['dead', 'hidden', 'down', 'hospital', 'sleeping'].includes(c.state) &&
      !(c.state === 'riding' && s.elevators.some((e) => e.broken && e.riders.includes(c.id))) &&
      (c.item?.type === 'advancedMedkit' || (c.role === 'medic' && !inc.stabilized)));
  }

  function dispatchCrewAid(s, victimId, helperId) {
    const victim = s.crew.find((c) => c.id === victimId);
    const inc = s.incidents.find((i) => i.type === 'injury' && i.crewVictim === victimId);
    let helpers = crewAidHelpers(s, victimId);
    if (helperId === undefined) {
      helpers = helpers.filter((c) => c.state === 'idle' && !c.goal && !c.task &&
        !(c.follow && s.incidents.some((i) => i.id === c.follow)));
      helpers.sort((a, b) => Math.abs(a.floor - inc.floor) * C.FLOOR_H + Math.abs(a.x - inc.x) -
        Math.abs(b.floor - inc.floor) * C.FLOOR_H - Math.abs(b.x - inc.x));
    } else helpers = helpers.filter((c) => c.id === helperId);
    const c = helpers[0];
    if (!c || !victim || !inc) return { ok: false, msg: 'No available medic or Advanced Medikit carrier can help this staff member.' };
    const intent = c.item?.type === 'advancedMedkit' ? { type: 'use', inc: inc.id } : { type: 'incident', id: inc.id };
    releaseCrewService(s, c, c.task);
    c.task = null;
    c.follow = null;
    if (!commandCrew(s, c.id, inc.floor, inc.x, intent)) return { ok: false, msg: 'Unable to dispatch medical help.' };
    return { ok: true, crew: c.id, msg: c.name + ' is heading to help ' + victim.name + '.' };
  }

  function itemActions(s, c, floor, x) {
    const out = [];
    if (c.torch) out.push({ icon: C.ITEMS.torch.icon, label: 'Remove worn torch', torch: false, useful: true });
    if (!c.item) return out;
    const it = C.ITEMS[c.item.type];
    const k = c.item.type;
    if (k === 'coffee') out.push({ icon: it.icon, label: 'Drink coffee (+' + T.coffeeStamina + ' stamina and speed boost' + (c.terrified > 0 ? ', clears fear' : '') + ')', drink: true, useful: true });
    if (k === 'donut' && c.role === 'security') out.push({ icon: it.icon, label: 'Eat a donut (+' + T.donutStamina + ' stamina; clears cravings)', eat: true, useful: true });
    if (k === 'food') out.push({ icon: it.icon, label: 'Eat sandwich (+' + T.foodStamina + ' stamina)', eat: true, useful: true });
    if (k === 'holywater' && c.terrified > 0) out.push({ icon: it.icon, label: 'Use holy water on yourself to clear fear', calm: true, useful: true });
    if (k === 'medkit' && c.hp < crewMax(c)) out.push({ icon: it.icon, label: 'Use first-aid kit on yourself (+60 HP)', selfHeal: true, useful: true });
    if (k === 'medkit' || k === 'advancedMedkit') {
      for (const [kind, targets] of [['person', s.people], ['incident', s.incidents]]) {
        targets.filter((target) => target.floor === floor && Math.abs(target.x - x) < 40 &&
          danielKnockoutTarget(s, kind, target.id)).forEach((target) => out.push({
          icon: it.icon, label: 'Revive ' + (target.name || C.INCIDENTS[target.type].name) + ' with ' + it.name,
          floor, x: target.x, intent: { type: 'reviveDaniel', kind, id: target.id, useKit: true }, useful: true,
        }));
      }
    }
    (ITEM_TARGETS[k] || []).forEach((type) => {
      s.incidents
        .filter((i) => !i.escortedBy && !i.detained && i.type === type && i.floor === floor && Math.abs(i.x - x) < 40)
        .forEach((inc) => {
          if (k === 'medkit' && (inc.stabilized || inc.carAccident)) return;
          if (k === 'advancedMedkit' && !advancedMedkitTarget(s, inc)) return;
          if (k === 'ghosttrap' && !(inc.calmT > 0)) return;
          if (k === 'holywater' && inc.type === 'ghost' && inc.calmT > 0) return;
          if (inc.elev && (k === 'bugspray' && !(c.bugExpert >= 3) || k === 'rattrap' && !(c.ratExpert >= 3))) return;
          const def = C.INCIDENTS[inc.type];
          out.push({ icon: it.icon, label: 'Use ' + it.name + ' on the ' + (inc.victim || inc.kind || def.name.toLowerCase()), floor, x: k === 'extinguisher' ? inc.type === 'burning' ? fireRescueX(c, inc) : fireAttackX(c, inc) : inc.x, intent: { type: 'use', inc: inc.id }, useful: true });
        });
    });
    if (k === 'medkit') {
      s.crew.forEach((m) => {
        if (m === c || m.floor !== floor || Math.abs(m.x - x) > 30 || m.hp >= crewMax(m) || m.state === 'dead' || m.state === 'hidden' || m.state === 'hospital' || m.state === 'down') return;
        out.push({ icon: it.icon, label: 'Use ' + it.name + ' on ' + m.name + ' (' + Math.round(m.hp) + ' HP)', floor, x: m.x + 6, intent: { type: 'use', crew: m.id }, useful: true });
      });
    }
    if (k === 'bugspray') {
      for (const [field, actors] of [['crew', s.crew], ['person', s.people]]) {
        for (const actor of actors) {
          if (!actor.ghostRoaches || actor.floor !== floor || Math.abs(actor.x - x) > 30 ||
              actor.hp <= 0 || ['dead', 'hidden', 'hospital', 'riding', 'trapped'].includes(actor.state) ||
              actor.escortedBy || heldHostage(s, actor.id)) continue;
          out.push({ icon: it.icon, label: 'Clear ghost roaches on ' + actor.name,
            floor, x: actor.x, intent: { type: 'use', [field]: actor.id }, useful: true });
        }
      }
    }
    if (k === 'mop') {
      s.elevators.forEach((e) => {
        if (Math.abs(doorX(e.idx) - x) > 14 || !serves(e, floor) || e.falling || ((e.dirt || 0) < 1 && !e.soiled)) return;
        out.push({ icon: it.icon, label: 'Turbo-mop elevator ' + e.id + ' cab (must stand at this floor)', floor, x: doorX(e.idx), intent: { type: 'use', elev: e.id }, useful: true });
      });
    }
    if (k === 'toolbox') {
      s.elevators.forEach((e) => {
        if (Math.abs(doorX(e.idx) - x) > 14 || !serves(e, floor) || e.falling || e.broken || e.possessed || minPart(e) >= durabilityCap(s) - 0.1) return;
        out.push({ icon: it.icon, label: 'Maintain elevator ' + e.id + ' with toolbox (empty cab must be stopped here; spare parts cost extra)', floor, x: doorX(e.idx), intent: { type: 'use', elev: e.id }, useful: true });
      });
    }
    out.push({ icon: '🗑️', label: 'Drop the ' + it.name, drop: true, useful: true });
    return out;
  }

  // Apply the carried item once the crew member reached the target.
  function applyItem(s, c, intent) {
    if (!c.item || c.state === 'dead' || c.state === 'hidden' || c.exhausted || c.state === 'sleeping' || c.state === 'down' || c.state === 'hospital' ||
        (c.state === 'riding' && c.item.type === 'extinguisher')) return false;
    const it = C.ITEMS[c.item.type];
    const near = (fl, x) => c.floor === fl && Math.abs(c.x - x) <= (c.item.type === 'extinguisher' ? 64 : 24);
    let ok = false;
    if (c.item.type === 'bugspray' && (intent.person !== undefined || intent.crew !== undefined)) {
      const actors = intent.person !== undefined ? s.people : s.crew;
      const target = actors.find((actor) => actor.id === (intent.person ?? intent.crew));
      if (!target?.ghostRoaches || !near(target.floor, target.x) || target.hp <= 0 ||
          ['dead', 'hidden', 'hospital', 'riding', 'trapped'].includes(target.state) ||
          target.escortedBy || heldHostage(s, target.id)) {
        emit(s, 'info', 'The infested person is no longer available for Bug Spray.');
        return false;
      }
      delete target.ghostRoaches;
      if (target.role) {
        target.terrified = 0;
        delete target.terror;
      }
      positiveTask(s, 10);
      emit(s, 'good', 'Bug Spray cleared ghost roaches on ' + target.name + '.');
      ok = true;
    } else if (intent.self) {
      if (c.item.type !== 'holywater' || !(c.terrified > 0)) {
        emit(s, 'info', c.name + ' needs both fear and a dose of holy water for this action.');
        return false;
      }
      c.terrified = 0;
      delete c.terror;
      emit(s, 'good', '💧 ' + c.name + ' used holy water on themselves and is no longer terrified.');
      ok = true;
    } else if (intent.inc !== undefined) {
      const inc = s.incidents.find((i) => i.id === intent.inc);
      if (!inc || inc.hidden || inc.escortedBy || inc.detained || !near(inc.floor, inc.x) || (ITEM_TARGETS[c.item.type] || []).indexOf(inc.type) === -1) {
        emit(s, 'info', c.name + ': too late, nothing to use the ' + it.name + ' on here.');
        return false;
      }
      if (['bugspray', 'rattrap'].includes(c.item.type) && inc.elev) {
        const cab = elevById(s, inc.elev);
        const expert = c.item.type === 'bugspray' ? c.bugExpert : c.ratExpert;
        if (!(expert >= 3) || !cab || cab.falling || cab.broken || cab.possessed || cab.riders.length ||
            Math.abs(cab.pos - c.floor) > 0.05 || cab.phase !== 'idle') {
          emit(s, 'info', 'An expert needs the empty, safe elevator stopped here to treat it.');
          return false;
        }
      }
      if (inc.type === 'injury' && Number.isInteger(inc.personVictim) &&
          (inc.danielKnockoutT > 0 || injurySeverity(inc) === 'medium') &&
          ['medkit', 'advancedMedkit'].includes(c.item.type)) {
        if (c.item.type === 'advancedMedkit' && !advancedMedkitTarget(s, inc)) {
          emit(s, 'info', 'The Advanced Medikit is for knocked-down staff or Daniel S. knockout victims.');
          return false;
        }
        if (!intent.revival) {
          c.goal = { floor: c.floor, x: c.x, intent: { type: 'use', inc: inc.id, revival: true, progress: 0 } };
          c.state = 'idle';
          c.follow = null;
          c.task = null;
          return true;
        }
        if (intent.progress < knockoutRevivalSeconds(c) - 1e-7) {
          c.goal = { floor: c.floor, x: c.x, intent };
          c.state = 'idle';
          return true;
        }
      }
      if (c.item.type === 'extinguisher') {
        const spraying = c.goal?.intent;
        if (spraying?.type !== 'use' || spraying.inc !== inc.id || spraying.progress === undefined) {
          releaseCrewService(s, c, c.task);
          c.task = null;
          c.follow = null;
          c.goal = { floor: c.floor, x: c.x, intent: { type: 'use', inc: inc.id, progress: 0 } };
          c.state = 'idle';
          return true;
        }
        if (spraying.progress < C.EXTINGUISH_SECONDS - 1e-7) return true;
        if (inc.type === 'burning') extinguishCasualty(s, inc);
        else {
          inc.intensity--;
          inc.growT = 0;
          inc.spreadT = 0;
          inc.foamT = 3;
          if (inc.intensity <= 0) resolveIncident(s, inc, 'foamed out by ' + c.name);
          else emit(s, 'good', c.name + ' reduced the fire. Another foam charge is needed.');
        }
        ok = true;
      } else if (c.item.type === 'medkit') {
        if (burnVictim(s, inc.burnVictim)?.burning) {
          emit(s, 'info', 'Extinguish the casualty before medical treatment.');
          return false;
        }
        if (inc.carAccident) {
          emit(s, 'info', 'A car park accident needs a medic, ambulance or Advanced Medikit.');
          return false;
        }
        if (inc.stabilized) {
          emit(s, 'info', inc.victim + ' is already stabilized and needs an ambulance.');
          return false;
        }
        if (injurySeverity(inc) === 'serious') {
          inc.stabilized = true;
          inc.progress = C.INCIDENTS.injury.work;
          clearIncidentAssignments(s, inc, true);
          positiveTask(s, 1);
          emit(s, 'good', '🩹 ' + c.name + ' used a First Aid Kit: ' + inc.victim + ' stabilized. Waiting for the ambulance...');
        } else {
          resolveIncident(s, inc, injurySeverity(inc) === 'medium' ? 'revived with a First Aid Kit by ' + c.name : 'treated with a First Aid Kit by ' + c.name);
        }
        ok = true;
      } else if (c.item.type === 'advancedMedkit') {
        if (burnVictim(s, inc.burnVictim)?.burning) {
          emit(s, 'info', 'Extinguish the casualty before medical treatment.');
          return false;
        }
        if (!advancedMedkitTarget(s, inc)) {
          emit(s, 'info', 'The Advanced Medikit is for knocked-down staff or Daniel S. knockout victims.');
          return false;
        }
        resolveIncident(s, inc, 'revived with an Advanced Medikit by ' + c.name, true);
        ok = true;
      } else if (inc.type === 'ghost' && c.item.type === 'holywater') {
        if (inc.calmT > 0) {
          emit(s, 'info', 'That ghost is already calm. Use a Ghost Trap to catch it.');
          return false;
        }
        if (rnd(s) < C.GHOST_TIERS[inc.tier].holyWaterChance) calmGhost(s, inc);
        else emit(s, 'alarm', '💧 The ' + C.GHOST_TIERS[inc.tier].name + ' shrugged off the holy water!', { floor: inc.floor, x: inc.x });
        ok = true;
      } else if (c.item.type === 'ghosttrap') {
        if (!(inc.calmT > 0)) {
          emit(s, 'info', 'The Ghost Trap only works on calmed ghosts. Calm it first.');
          return false;
        }
        unlockAchievement(s, 'catch:ghost');
        if (inc.tier >= 3) unlockAchievement(s, 'catch:highGhost');
        resolveIncident(s, inc, 'caught in a Ghost Trap by ' + c.name + '!');
        ok = true;
      } else if (inc.type === 'possessed') {
        const e = elevById(s, inc.elev);
        if (!e || Math.abs(e.pos - c.floor) > 0.3) {
          emit(s, 'horror', '😈 The cabin flew away before ' + c.name + ' could splash it! Try again.');
          return false;
        }
        resolveIncident(s, inc, 'banished with holy water by ' + c.name + '!');
        ok = true;
      } else {
        const how = { toolbox: 'fixed in a flash with the Pro Toolbox by ', mop: 'wiped out with the Turbo Mop by ', holywater: 'banished with holy water by ', bugspray: 'sprayed with Bug Spray by ', rattrap: 'humanely trapped by ' }[c.item.type];
        resolveIncident(s, inc, how + c.name + '!');
        ok = true;
      }
    } else if (intent.crew !== undefined) {
      const m = s.crew.find((k) => k.id === intent.crew);
      if (m?.burning && c.item.type === 'medkit') {
        emit(s, 'info', 'Extinguish the casualty before medical treatment.');
        return false;
      }
      if (c.item.type === 'medkit' && m && near(m.floor, m.x) && m.state !== 'dead' && m.state !== 'hidden' && m.state !== 'hospital' && m.state !== 'down' && m.hp < crewMax(m)) {
        m.hp = Math.min(crewMax(m), m.hp + 60);
        if (m.hp === crewMax(m)) {
          m.hurt = 0;
          clearHealingAssignments(s, m);
        }
        emit(s, 'good', '🩹 ' + c.name + ' patched up ' + m.name + ' (+60 HP).');
        positiveTask(s, 0);
        ok = true;
      }
    } else if (intent.elev !== undefined) {
      const e = elevById(s, intent.elev);
      if (c.item.type === 'mop' && e && near(c.floor, doorX(e.idx)) && Math.abs(e.pos - c.floor) < 0.05 && !e.falling && (e.dirt > 0 || e.soiled)) {
        e.dirt = 0;
        e.soiled = null;
        positiveTask(s, 3);
        clearElevatorAssignments(s, e, 'clean');
        emit(s, 'good', '✨ ' + c.name + ' turbo-mopped elevator ' + e.id + '. Sparkling!');
        ok = true;
      } else if (c.item.type === 'toolbox' && e && near(c.floor, doorX(e.idx)) && Math.abs(e.pos - c.floor) < 0.05 && !e.falling && !e.broken && !e.possessed && e.phase === 'idle' && !e.riders.length && minPart(e) < durabilityCap(s) - 0.1) {
        const limit = durabilityCap(s);
        const cost = C.PARTS.reduce((total, part) => total + Math.max(0, limit - e.parts[part]), 0) * T.repairCostPerPoint * priceFactor(s);
        if (s.money < cost) {
          emit(s, 'alarm', '💸 Not enough money for elevator ' + e.id + ' spare parts (' + formatMoney(cost) + ').');
        } else {
          s.money -= cost;
          C.PARTS.forEach((part) => { e.parts[part] = limit; });
          positiveTask(s, 0);
          clearElevatorAssignments(s, e, 'maint');
          emit(s, 'good', '🔧 ' + c.name + ' maintained elevator ' + e.id + ' with a toolbox.');
          ok = true;
        }
      } else emit(s, 'info', c.name + ': no suitable cab is stopped here for the ' + it.name + '.');
    }
    if (ok) {
      if (!intent.self && (intent.inc !== undefined || intent.person !== undefined || intent.elev !== undefined || (intent.crew !== undefined && intent.crew !== c.id))) awardCrewXp(s, c);
      useItem(c, c.item.type);
      emit(s, 'sfx', null, { sfx: 'resolve' });
    }
    return ok;
  }

  function restockActions(s, floor, x) {
    const out = [];
    s.dispensers.forEach((d, index) => {
      if (d.floor === floor && Math.abs(d.x - x) < 24) out.push({
        icon: '📦', label: 'Check and restock this dispenser', restockKind: 'dispenser', restockIndex: index, useful: true,
      });
    });
    s.fireExtinguishers.forEach((cabinet, index) => {
      if (cabinet.floor === floor && Math.abs(cabinet.x - x) < 14) out.push({
        icon: '📦', label: 'Restock this extinguisher cabinet', restockKind: 'extinguisher', restockIndex: index, useful: true,
      });
    });
    return out;
  }

  // Context options for a tap/click at (floor, x) with crew member selected.
  function dumpTarget(c, inc, type = 'poo') {
    const pee = type === 'pee';
    return c[pee ? 'dumpAPee' : 'dumpAPoo'] && inc && inc.type === 'corpse' && inc.shaftDropper === c.id &&
      inc.floor === C.MIN_FLOOR && Math.abs(inc.x - doorX(C.ELEVATORS.findIndex((e) => e.service))) <= 2 &&
      !inc[pee ? 'peeDone' : 'dumpDone'] && !inc.dumpFlight && !inc.peeFlight && !inc.escortedBy &&
      inc.responder === null && !inc.porkCarrier && !inc.porkShaft;
  }

  function toiletBlowTarget(s, c, inc) {
    if (!c.dumpAPoo || !inc || !['blobfish', 'dick', 'porkhead', 'disruptor'].includes(inc.type) ||
        inc.toiletBlowUsed || inc.hp !== undefined && inc.hp <= 0 || inc.knockoutT > 0 ||
        inc.escortedBy || inc.detained || policeHolding(s, inc) || inc.responder !== null ||
        inc.mode === 'stairs' || inc.lift?.phase === 'riding' ||
        HARASSER_TYPES.includes(inc.type) && inc.routine === 'using') return null;
    return toiletLocations(s).filter((spot) => spot.floor === inc.floor &&
      Math.abs(spot.x - inc.x) <= T.toiletBlowRange && toiletUsable(s, spot))
      .sort((a, b) => Math.abs(a.x - inc.x) - Math.abs(b.x - inc.x))[0] || null;
  }

  function applyToiletBlow(s, c, inc) {
    const toilet = toiletBlowTarget(s, c, inc);
    if (!toilet || c.floor !== inc.floor || Math.abs(c.x - inc.x) > 24) return false;
    inc.toiletBlowUsed = true;
    inc.stains = { ...(inc.stains || {}), poo: true };
    startBodilyAnimation(inc, 'poo');
    soilToilet(s, toilet.floor, true);
    s.joyTotal += 1000;
    s.stats.joyDay += 1000;
    unlockAchievement(s, 'event:toiletBlow');
    emit(s, 'good', 'Toilet Blow hit ' + C.INCIDENTS[inc.type].name + ': +1000 joy!', {
      floor: inc.floor, x: inc.x,
    });
    return true;
  }

  function startValveToiletBlow(s, c, floor) {
    const valve = C.TOILET_BLOW_VALVE;
    if (s.over || s.won || s.dayEnded || s.toiletBlow || s.toiletBlowCooldown > 0 ||
        !c.toiletBlowTier || c.floor !== valve.floor || Math.abs(c.x - valve.x) > 16 ||
        !['idle', 'walk'].includes(c.state) || c.terror || c.frozenBy) {
      return { ok: false, msg: 'Toilet Blow requires trained staff at the valve and a ready mechanism.' };
    }
    const toilets = toiletLocations(s);
    const toilet = c.toiletBlowTier >= 2 ? toilets.find((spot) => spot.floor === floor) :
      floor === null ? pick(s, toilets) : null;
    if (!toilet) return { ok: false, msg: 'Choose an installed toilet.' };
    const victim = s.incidents.find((inc) => ['bastard', 'voss'].includes(inc.type) &&
      inc.hp > 0 && inc.floor === toilet.floor && Math.abs(inc.x - toilet.x) <= 8 &&
      inc.mode === 'toilet');
    s.toiletBlow = { floor: toilet.floor, x: toilet.x, phase: 'shake', t: 0,
      victimId: victim?.id ?? null };
    s.toiletBlowCooldown = 10;
    emit(s, 'alarm', c.name + ': Say hello!', { floor: toilet.floor, x: toilet.x, towerSceneFocus: true });
    return { ok: true, msg: 'Toilet Blow activated.' };
  }

  function updateValveToiletBlow(s, dt) {
    s.toiletBlowCooldown = Math.max(0, s.toiletBlowCooldown - dt);
    const scene = s.toiletBlow;
    if (!scene) return;
    if (scene.victimId === null) {
      const victim = s.incidents.find((inc) => ['bastard', 'voss'].includes(inc.type) &&
        inc.hp > 0 && inc.floor === scene.floor && Math.abs(inc.x - scene.x) <= 8 &&
        inc.mode === 'toilet');
      if (victim) scene.victimId = victim.id;
    }
    scene.t += dt;
    if (scene.phase === 'shake' && scene.t >= 3 - 1e-7) {
      scene.t = Math.max(3, scene.t);
      scene.phase = 'leak';
      emit(s, 'alarm', 'Shit door have stuck', { floor: scene.floor, x: scene.x, towerSceneFocus: true });
    }
    if (scene.t < 6 - 1e-7) return;
    soilToilet(s, scene.floor, true);
    dirtyToilet(s, scene.floor).dirt.poo = 100;
    if (!toiletJammed(s, scene.floor)) addIncident(s, 'toiletjam', scene.floor, scene.x);
    addIncident(s, 'mess', scene.floor, scene.x - 12, { kind: 'poo splatter', foul: true });
    const victim = s.incidents.find((inc) => inc.id === scene.victimId &&
      ['bastard', 'voss'].includes(inc.type) && inc.hp > 0);
    if (victim) {
      victim.floor = scene.floor;
      victim.x = scene.x + 14;
      delete victim.toiletT;
      victim.mode = 'down';
      victim.knockoutT = 30;
      victim.toiletBlowSoiled = true;
      victim.toiletBlowJustHit = true;
      victim.say = 'It is me you idiots';
      victim.sayT = 2;
      emit(s, 'gore', null, { floor: scene.floor, x: scene.x, words: ['POO!', 'SPLAT!'] });
      emit(s, 'alarm', victim.name + ' is blasted out of the toilet, unconscious and covered in poo!', {
        floor: scene.floor, x: victim.x, towerSceneFocus: true,
      });
    }
    s.joyTotal += 1000;
    s.stats.joyDay += 1000;
    s.toiletBlow = null;
    emit(s, 'good', 'Toilet Blow burst the WC: +1000 joy!', {
      floor: scene.floor, x: scene.x, towerSceneFocus: true,
    });
  }

  function crewActions(s, crewId, floor, x) {
    const c = s.crew.find((k) => k.id === crewId);
    if (!c || c.hp <= 0 || c.state === 'dead' || c.state === 'hidden' || c.state === 'down' || c.state === 'hospital' || c.state === 'sleeping' || c.exhausted) return [];
    floor = clamp(Math.round(floor), C.MIN_FLOOR, C.FLOORS - 1);
    const out = itemActions(s, c, floor, x).concat(restockActions(s, floor, x));
    if (s.showers.length) {
      const shower = s.showers.slice().sort((a, b) =>
        Math.abs(a.floor - c.floor) - Math.abs(b.floor - c.floor))[0];
      const coolingDown = c.showerCooldownT > 0;
      if (!c.showerVisit && (c.hp < crewMax(c) || c.stamina < crewMax(c) ||
          c.stains || c.slimeyGoo || c.ghostGoo || c.ghostStench)) out.unshift({
        icon: '🚿',
        label: coolingDown ? 'Take a shower (cooldown ' + Math.ceil(c.showerCooldownT) + ' s)' :
          'Take a shower (+15 HP, +30 stamina)',
        floor: shower.floor, x: C.SHOWER.x,
        intent: { type: 'staffShower' }, useful: !coolingDown,
      });
    }
    s.people.filter((p) => p.scorecarder && p.state === 'knockedOut' && !p.scorecarderCarrier &&
      !p.scorecarderShaft && !p.escortedBy && !policeHoldingPerson(s, p) &&
      p.floor === floor && Math.abs(p.x - x) < 24).forEach((p) => out.push({
      icon: '⬇️', label: 'Drop Scorecarder down the service shaft', floor, x: Math.max(6, p.x),
      intent: { type: 'scorecarderShaft', id: p.id }, useful: true,
    }));
    if (c.role === 'manager' || c.role === 'janitor') {
      s.people.filter((p) => C.PERSON_KINDS[p.kind]?.animal && !p.blastDead && !(p.blastKoT > 0) && p.floor === floor && Math.abs(p.x - x) < 28)
        .forEach((animal) => out.unshift({
          icon: C.PERSON_KINDS[animal.kind].icon,
          label: 'Catch ' + animal.name + ' (+' + animalCatchXp(animal) + ' XP)',
          floor: animal.floor,
          x: animal.x,
          intent: { type: 'catchAnimal', person: animal.id },
          useful: true,
        }));
    }
    if (canCalm(c, 'person')) {
      const targets = s.people.map((p) => ({ kind: 'person', id: p.id }))
        .concat(c.role === 'manager' ?
          s.incidents.filter((inc) => inc.type === 'ghost').map((inc) => ({ kind: 'ghost', id: inc.id })) : []);
      targets.forEach((intent) => {
        const target = calmingTarget(s, intent);
        if (target && target.floor === floor && Math.abs(target.x - x) < 24) {
          out.push({ icon: '🕊️', label: 'Calm ' +
            (intent.kind === 'ghost' ? C.GHOST_TIERS[target.tier].name : target.name) +
            (c.role === 'manager' ? ' ($10, +3 XP)' : ' (10 STA, +3 XP)'),
            floor, x: target.x, intent: { type: 'calmNpc', ...intent },
            useful: c.role === 'manager' ? s.money >= T.managerCalmCost : c.stamina >= T.staffCalmStamina });
        }
      });
    }
    if (c.role === 'manager') {
      s.people.filter((p) => p.floor === floor && Math.abs(p.x - x) < 24 &&
        !['riding', 'trapped', 'stairs'].includes(p.state) && scorecarderTarget(s, p.id))
        .forEach((p) => out.push({
          icon: '🥊', label: 'Knock out Scorecarder (-25 stamina)', floor, x: Math.max(6, p.x),
          intent: { type: 'knockoutPerson', id: p.id }, useful: c.stamina >= T.knockoutStamina && !(c.terrified > 0),
        }));
      s.celebrityBags.filter((bag) => bag.floor === floor && Math.abs(bag.x - x) < 24).forEach((bag) => {
        out.push({ icon: '👜', label: 'Collect celebrity bag', floor, x: bag.x,
          intent: { type: 'collectCelebrityBag', id: bag.id }, useful: true });
      });
      s.cashTips.filter((tip) => tip.floor === floor && Math.abs(tip.x - x) < 24).forEach((tip) => {
        out.push({ icon: '💵', label: 'Collect $' + tip.money + ' tip', floor, x: tip.x,
          intent: { type: 'collectTip', id: tip.id }, useful: true });
      });
      s.reindeerGifts.filter((gift) => gift.floor === floor && Math.abs(gift.x - x) < 24).forEach((gift) => {
        out.push({ icon: '🎁', label: gift.source ? 'Open Christmas present' : 'Open reindeer present', floor, x: gift.x,
          intent: { type: 'openGift', id: gift.id }, useful: true });
      });
      s.furniture.forEach((gift, index) => {
        if (gift.kind === 'present' && !gift.stolen && !gift.flight &&
            gift.floor === floor && Math.abs(gift.x - x) < 24) {
          out.push({ icon: '🎁', label: 'Open Christmas present', floor, x: gift.x,
            intent: { type: 'openTreeGift', index }, useful: true });
        }
      });
    }
    const shaft = Math.floor((x - C.SHAFT_X0) / C.SHAFT_W);
    const elevator = s.elevators[shaft];
    if (elevator && !['riding', 'stairs'].includes(c.state)) {
      out.unshift({
        icon: '🛗',
        label: 'Board elevator ' + elevator.id + ' from your current floor',
        boardElev: elevator.id,
        useful: true,
      });
    }
    s.fireExtinguishers.forEach((cabinet, index) => {
      if (cabinet.floor === floor && Math.abs(cabinet.x - x) < 14) out.push({
        icon: '🧯', label: 'Pick up a free fire extinguisher', floor, x: cabinet.x,
        intent: { type: 'extinguisher', index }, useful: !!cabinet.stock && !c.item,
      });
    });
    const potionAction = (id, name, targetX) => ({
      icon: '🧪', label: s.showers.length ? 'Activate Poo-tion on ' + name :
        'Activate Poo-tion on ' + name + ' (install a shower first)',
      floor, x: targetX, intent: { type: 'pooPotion', id }, useful: s.showers.length > 0,
    });
    if (c.role === 'manager' && s.upgrades.canteenConnection && s.upgrades.pooPotion) {
      (s.invasion?.aliens || []).filter((alien) => alien.floor === floor && Math.abs(alien.x - x) < 24 &&
        alien.state === 'active' && (alien.alienMeal?.phase === 'eating' || alien.pesel?.phase === 'eating' || alien.grumpol?.phase === 'eating') && canteenSeated(alien) &&
        !alien.heldBy && !alien.fallen && !alien.lift).forEach((alien) => {
        out.push(potionAction(alien.id, ALIEN_NAMES[alien.type], alien.x));
      });
      s.crew.filter((worker) => worker.floor === floor && Math.abs(worker.x - x) < 24 &&
        worker.state === 'meal' && canteenSeated(worker) && worker.hp > 0 && !worker.exhausted && !worker.terror &&
        !heldHostage(s, worker.id)).forEach((worker) => {
        out.push(potionAction(worker.id, worker.name, worker.x));
      });
      s.people.filter((p) => p.floor === floor && Math.abs(p.x - x) < 24 &&
        p.state === 'dining' && p.dining?.phase === 'eating' && canteenSeated(p) &&
        !p.escortedBy && !p.frozenBy && !p.terror && !p.abandoned &&
        !heldHostage(s, p.id) && !policeHoldingPerson(s, p)).forEach((p) => {
        out.push(potionAction(p.id, p.name, p.x));
      });
    }
    s.incidents
      .filter((i) => i.floor === floor && Math.abs(i.x - x) < 40)
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))
      .forEach((inc) => {
        const def = C.INCIDENTS[inc.type];
        const ok = canHelp(c, inc);
        if (dumpTarget(c, inc)) out.push({ icon: '💩', label: 'Load a dump', floor, x: inc.x,
          intent: { type: 'dumpAPoo', id: inc.id }, useful: true });
        if (dumpTarget(c, inc, 'pee')) out.push({ icon: '💧', label: 'Load a pee', floor, x: inc.x,
          intent: { type: 'dumpAPee', id: inc.id }, useful: true });
        if (toiletBlowTarget(s, c, inc)) out.push({ icon: '🚽', label: 'Toilet Blow on ' + def.name,
          floor, x: inc.x, intent: { type: 'toiletBlow', id: inc.id }, useful: true });
        if (c.role === 'manager' && s.upgrades.canteenConnection && s.upgrades.pooPotion &&
            (HARASSER_TYPES.includes(inc.type) && inc.routine === 'eating' ||
              inc.type === 'bum' && inc.bumShower?.phase === 'eating' ||
              inc.type === 'santa' && inc.santaMeal?.phase === 'eating') &&
            canteenSeated(inc) && !inc.pooPotion && !(inc.knockoutT > 0) && !inc.escortedBy && !inc.detained &&
            !policeHolding(s, inc) && !securityWorkers(s, inc).length) {
          out.push(potionAction(inc.id, def.name, inc.x));
        }
        if (inc.type === 'porkhead' && inc.knockoutT > 0 && !inc.porkCarrier && !inc.porkShaft &&
            !inc.escortedBy && !inc.detained && !policeHolding(s, inc)) {
          out.push({ icon: '🗑️', label: 'Put Porkhead in the litter bin', floor, x: inc.x,
            intent: { type: 'porkBin', id: inc.id }, useful: !s.bins.find((bin) => bin.floor === inc.floor)?.porkBag });
          if (inc.responder === null) out.push({ icon: '⬇️', label: 'Drop Porkhead down the service shaft',
            floor, x: inc.x, intent: { type: 'porkShaft', id: inc.id }, useful: true });
        }
        if (isPorkCorpse(inc) && !inc.porkCarrier && !inc.porkShaft && !inc.escortedBy && inc.responder === null) {
          out.push({ icon: '⬇️', label: 'Drop Porkhead’s corpse down the service shaft', floor, x: inc.x,
            intent: { type: 'porkShaft', id: inc.id }, useful: true });
        }
        if (canKnockout(c, inc)) out.push({
          icon: '🥊', label: 'Knock out ' + def.name + ' (-25 stamina)', floor, x: inc.x,
          intent: { type: 'knockout', id: inc.id }, useful: c.stamina >= T.knockoutStamina,
        });
        out.push({
          icon: def.icon,
          label: ok ? actionLabel(c, inc) : 'Go to ' + def.name.toLowerCase() + ' (needs ' + needsText(inc) + ')',
          floor,
          x: inc.x,
          intent: { type: 'incident', id: inc.id },
          useful: ok,
        });
      });
    s.dispensers.forEach((d, i) => {
      if (d.floor === floor && Math.abs(d.x - x) < 24) {
        out.push({ icon: '🥤', label: 'Use the dispenser' + (d.cooldown > 0 ? ' (cooldown ' + Math.ceil(d.cooldown) + ' s)' : ''), floor, x: d.x, intent: { type: 'dispenser', index: i }, useful: true });
      }
    });
    s.coffeeMachines.forEach((machine, index) => {
      if (machine.floor === floor && Math.abs(machine.x - x) < 14) {
        out.push({ icon: '☕', label: 'Drink coffee from the machine', floor, x: machine.x,
          intent: { type: 'coffeeMachine', index }, useful: !machine.broken && machine.cooldown <= 0 });
      }
    });
    if (c.role === 'janitor') {
      const bin = s.bins.find((b) => b.floor === floor && Math.abs(b.x - x) < 18);
      if (bin) {
        const reserved = s.crew.some((other) => other !== c && other.goal?.intent?.type === 'litter' &&
          other.goal.floor === floor && other.goal.intent.action !== 'deliver');
        if (bin.fill > 0) out.push({ icon: '🗑️', label: 'Empty bin (' + bin.fill + '/' + C.BIN_CAPACITY + ')',
          floor, x: bin.x, intent: { type: 'litter', action: 'empty', stage: 'travel', progress: 0 },
          useful: !reserved && !(bin.porkBag && c.porkBag) && (c.litterLoad || 0) < (s.upgrades.litterCarrier ? 9 : 1) });
        if (bin.dirty) out.push({ icon: '🧽', label: 'Clean dirty bin (-1 SHP)',
          floor, x: bin.x, intent: { type: 'litter', action: 'clean', stage: 'travel', progress: 0 }, useful: !reserved });
      }
    }
    if (s.upgrades.engineRoom && c.role === 'technician' && floor === C.ENGINE_PANEL.floor && Math.abs(x - C.ENGINE_PANEL.x) < 14) {
      out.push({ icon: '⚙️', label: 'Use engine-room panel', floor, x: C.ENGINE_PANEL.x, intent: { type: 'enginePanel' }, useful: true });
    }
    if (c.toiletBlowTier && c.floor === C.TOILET_BLOW_VALVE.floor &&
        Math.abs(c.x - C.TOILET_BLOW_VALVE.x) <= 16 && floor === C.TOILET_BLOW_VALVE.floor &&
        Math.abs(x - C.TOILET_BLOW_VALVE.x) < 14) {
      const options = c.toiletBlowTier >= 2 ? toiletLocations(s) : [null];
      for (const toilet of options) out.push({
        icon: '🚽', label: (toilet ? 'Toilet Blow: floor ' + floorLabel(toilet.floor) : 'Toilet Blow: random toilet') +
          (s.toiletBlowCooldown > 0 ? ' (cooldown ' + Math.ceil(s.toiletBlowCooldown) + ' s)' : ''),
        floor, x: C.TOILET_BLOW_VALVE.x,
        intent: { type: 'valveToiletBlow', toiletFloor: toilet ? toilet.floor : null },
        useful: !s.toiletBlow && s.toiletBlowCooldown <= 0 &&
          ['idle', 'walk'].includes(c.state) && !c.terror && !c.frozenBy,
      });
    }
    if ((s.upgrades.cabinHeaters || s.upgrades.cabinCooling) && c.role === 'technician' &&
        floor === C.TEMPERATURE_PANEL.floor && Math.abs(x - C.TEMPERATURE_PANEL.x) < 14) {
      out.push({ icon: '🌡️', label: 'Use cabin temperature panel', floor, x: C.TEMPERATURE_PANEL.x, intent: { type: 'temperaturePanel' }, useful: true });
    }
    if (floor === C.DIVINE_SWITCH.floor && Math.abs(x - C.DIVINE_SWITCH.x) < 14) {
      out.push({ icon: '✨', label: 'Use secret magic switch ($3,333)', floor, x: C.DIVINE_SWITCH.x,
        intent: { type: 'divineReset' }, useful: s.divineResetDay !== s.day && s.money >= C.DIVINE_RESET_COST });
    }
    if (s.fireLockdown && !s.emergencyLightsActive && floor === C.ENGINE_PANEL.floor &&
        Math.abs(x - C.ENGINE_PANEL.x) < 14) {
      out.push({ icon: '🔦', label: 'Switch on emergency lights', floor, x: C.ENGINE_PANEL.x,
        intent: { type: 'emergencyLights' }, useful: true });
    }
    C.REST_CHAIRS.filter((seat) => seat.floor === floor && Math.abs(seat.x - x) < 14).forEach((seat) => {
      out.push({ icon: '🪑', label: 'Sit and slowly recover stamina', floor, x: seat.x, intent: { type: 'sit', seat }, useful: loungeSafe(s, floor) && !seatOccupied(s, seat, c) });
    });
    toiletLocations(s).filter((spot) => spot.floor === floor && Math.abs(spot.x - x) < 14).forEach((spot) => {
      out.push({ icon: '🚪', label: 'Visit WC (15 seconds, +15 stamina)', floor, x: spot.x,
        intent: { type: 'toilet' }, useful: toiletAvailable(s, floor) && c.state !== 'toilet' });
    });
    if (floor === C.CANTEEN.floor && Math.abs(C.CANTEEN.x - x) < 24) {
      out.push({ icon: '🍽️', label: 'Eat in canteen (15–60 game minutes, full HP, once per shift)',
        floor, x: C.CANTEEN.x, intent: { type: 'meal' },
        useful: c.mealDay !== s.day && c.state !== 'meal' &&
          !s.incidents.some((inc) => inc.type === 'fire' && inc.floor === floor) });
    }
    if (floor === C.STAFF_QUARTERS_FLOOR && Math.abs(C.STAFF_QUARTERS_X - x) < 14) {
      out.push({ icon: '😴', label: 'Rest in staff quarters (4 game hours)', floor, x: C.STAFF_QUARTERS_X, intent: { type: 'sleep' }, useful: true });
    }
    if (floor === C.STAFF_HIDEOUT_FLOOR && Math.abs(C.STAFF_HIDEOUT_X - x) < 14) {
      out.push({ icon: '🚪', label: 'Hide in staff quarters until released', floor, x: C.STAFF_HIDEOUT_X, intent: { type: 'hide' }, useful: true });
    }
    {
      for (const [kind, targets] of [['person', s.people], ['incident', s.incidents]]) {
        targets.filter((target) => target.floor === floor && Math.abs(target.x - x) < 40 &&
          danielKnockoutTarget(s, kind, target.id)).forEach((target) => out.push({
          icon: '🩹', label: 'Revive ' + (target.name || C.INCIDENTS[target.type].name),
          floor, x: target.x, intent: { type: 'reviveDaniel', kind, id: target.id, useKit: false }, useful: true,
        }));
      }
      s.cryingChildren.filter((children) => children.state === 'knockedOut' &&
        children.floor === floor && Math.abs(children.x - x) < 40).forEach((children) => {
        out.push({ icon: '🩹', label: 'Revive knocked-out children', floor, x: children.x,
          intent: { type: 'reviveChildren', id: children.koId }, useful: true });
      });
    }
    if (c.role === 'medic') {
      s.crew.forEach((k) => {
        if (k === c || k.floor !== floor || Math.abs(k.x - x) > 30 || k.hp >= crewMax(k) || k.state === 'dead' || k.state === 'hidden' || k.state === 'hospital' || k.state === 'down') return;
        out.push({ icon: '💉', label: 'Heal ' + k.name + ' (' + Math.round(k.hp) + ' HP)', floor, x: k.x + 6, intent: { type: 'heal', crew: k.id }, useful: true });
      });
    }
    if (['manager', 'medic', 'technician'].includes(c.role)) {
      const seen = {};
      s.incidents
        .filter((i) => i.floor === floor && Math.abs(i.x - x) < 40 && i.responder === null)
        .forEach((inc) => {
          Object.keys(C.SERVICES).forEach((k) => {
            const svc = C.SERVICES[k];
            if (svc.handles.indexOf(inc.type) === -1 || seen[k] || (k === 'ambulance' && injurySeverity(inc) !== 'serious')) return;
            seen[k] = true;
            if (crewAbilityStatus(s, c, k).ok && (k === 'rescue' || k === 'ambulance')) {
              out.push({ icon: '📞', label: 'Call ' + svc.name + ' FREE (30s cooldown)', ability: k, useful: true });
            }
            if (c.role === 'manager') out.push({ icon: '📞', label: 'Call ' + svc.icon + ' ' + svc.name + ' (' + formatMoney(servicePrice(s, k)) + ')', phone: k, ...(k === 'vendingrepair' ? { incidentId: inc.id } : {}), useful: true });
          });
        });
    }
    if (c.role === 'manager' && c.level >= 5) {
      s.incidents.filter((inc) => inc.floor === floor && Math.abs(inc.x - x) < 40 && revivableCrew(s, c, inc)).forEach((inc) => {
        out.push({ icon: '🩹', label: 'Rapid revive ' + inc.victim + ' (30s cooldown)', ability: 'revive', incidentId: inc.id, useful: crewAbilityStatus(s, c, 'revive').ok });
      });
    }
    if (c.role === 'janitor') {
      s.elevators.forEach((e) => {
        if (Math.abs(doorX(e.idx) - x) > 14 || !serves(e, floor) || e.falling || ((e.dirt || 0) < 1 && !e.soiled)) return;
        out.push({ icon: '🧽', label: 'Clean elevator ' + e.id + ' cab (' + (e.soiled ? e.soiled.toUpperCase() + '! ' : '') + Math.round(e.dirt) + '% dirty)', floor, x: doorX(e.idx), intent: { type: 'clean', elev: e.id }, useful: true });
      });
    }
    if (c.role === 'technician') {
      s.elevators.forEach((e) => {
        if (Math.abs(doorX(e.idx) - x) > 14 || !serves(e, floor) || e.falling) return;
        out.push({ icon: '🔧', label: 'Maintain elevator ' + e.id + ' (call it to floor ' + floorLabel(floor) + ')', floor, x: doorX(e.idx), intent: { type: 'maint', elev: e.id }, useful: true });
      });
    }
    out.push({ icon: '🚶', label: 'Walk here (floor ' + floorLabel(floor) + ')', floor, x, intent: null, useful: true });
    return out;
  }

  function crewContextActions(s, floor, x, selectedId, clickedCrewId) {
    if (s.over || s.won || s.dayEnded) return [];
    const actions = [];
    for (const c of s.crew) {
      for (const action of crewActions(s, c.id, floor, x)) {
        if (action.restockKind !== undefined) continue;
        const personal = action.drink || action.eat || action.calm || action.selfHeal || action.drop ||
          action.torch !== undefined || ['staffShower', 'valveToiletBlow'].includes(action.intent?.type);
        if (personal && c.id !== selectedId && c.id !== clickedCrewId) continue;
        if (action.useful === false && !['pooPotion', 'staffShower', 'valveToiletBlow'].includes(action.intent?.type)) continue;
        if (['toilet', 'meal'].includes(action.intent?.type) && c.goal?.intent?.type === action.intent.type) continue;
        if (action.intent?.type === 'use' && action.intent.inc !== undefined &&
            s.incidents.some((inc) => inc.id === action.intent.inc && inc.hidden)) continue;
        if (['clean', 'maint'].includes(action.intent?.type)) {
          const e = elevById(s, action.intent.elev);
          if (!e || e.broken || e.possessed || e.falling || s.fireLockdown) continue;
        }
        if (action.boardElev) {
          const e = elevById(s, action.boardElev);
          if (!e || fireActive(s) || !usable(e) || e.held || s.fireLockdown ||
              !serves(e, c.floor) || e.riders.length >= capacity(e)) continue;
        }
        if (action.phone && s.money < servicePrice(s, action.phone)) continue;
        actions.push({ ...action, crewId: c.id });
      }
    }
    for (const action of restockActions(s, floor, x)) {
      for (const c of restockHelpers(s, action.restockKind, action.restockIndex)) {
        actions.push({ ...action, crewId: c.id });
      }
    }
    return actions.sort((a, b) => Number(b.intent?.type === 'pooPotion') - Number(a.intent?.type === 'pooPotion'));
  }

  function incidentAssignments(s, incidentId) {
    const inc = s.incidents.find((item) => item.id === incidentId);
    if (!inc || inc.responder !== null || inc.hidden || s.over || s.won || s.dayEnded ||
        ['towerEngineer', 'towerSaboteur'].includes(inc.type)) return [];
    const actions = crewContextActions(s, inc.floor, inc.x, null);
    return actions.filter((action) => {
      const intent = action.intent;
      if (!intent) return false;
      if (intent.type === 'use') return intent.inc === inc.id;
      if (!['incident', 'knockout'].includes(intent.type) || intent.id !== inc.id) return false;
      return intent.type !== 'incident' || !actions.some((other) =>
        other.crewId === action.crewId && other.intent?.type === 'knockout' && other.intent.id === inc.id);
    });
  }

  function dispatchIncident(s, incidentId, crewId, actionType) {
    const inc = s.incidents.find((item) => item.id === incidentId);
    let choices = incidentAssignments(s, incidentId);
    if (crewId !== undefined) choices = choices.filter((action) => action.crewId === crewId &&
      (actionType === undefined || action.intent.type === actionType));
    else if (inc) choices.sort((a, b) => {
      const first = s.crew.find((c) => c.id === a.crewId);
      const second = s.crew.find((c) => c.id === b.crewId);
      return (Math.abs(first.floor - inc.floor) * C.FLOOR_H + Math.abs(first.x - inc.x)) -
        (Math.abs(second.floor - inc.floor) * C.FLOOR_H + Math.abs(second.x - inc.x)) ||
        (a.intent.type === 'use' ? 1 : 0) - (b.intent.type === 'use' ? 1 : 0);
    });
    const action = choices[0];
    if (!action) return { ok: false, msg: 'No eligible staff member can handle that incident.' };
    const c = s.crew.find((worker) => worker.id === action.crewId);
    if (!performAction(s, c.id, action)) return { ok: false, msg: 'Unable to dispatch ' + c.name + ' to this incident.' };
    return { ok: true, crew: c.id, msg: c.name + ' dispatched to ' + C.INCIDENTS[inc.type].name.toLowerCase() + '.' };
  }

  function performAction(s, crewId, action, preserveQueue = false) {
    const c = s.crew.find((member) => member.id === crewId);
    const previousGoal = c?.goal;
    const result = performActionImpl(s, crewId, action);
    if (result && c) delete c.fireJob;
    if (result && !preserveQueue && c && c.goal !== previousGoal) c.goalQueue = [];
    return result;
  }

  function performActionImpl(s, crewId, action) {
    if (action.restockKind !== undefined) return dispatchRestock(s, action.restockKind, action.restockIndex).ok;
    if (action.restockDispenser !== undefined) return dispatchRestock(s, 'dispenser', action.restockDispenser).ok;
    const c = s.crew.find((k) => k.id === crewId);
    if (!c || c.hp <= 0 || c.state === 'dead' || c.state === 'down' || c.state === 'hospital' || c.state === 'sleeping' || c.exhausted) return false;
    if (action.resume) {
      if (c.state !== 'hidden') return false;
      c.state = 'idle';
      emit(s, 'good', c.name + ' has left the staff quarters and is ready for duty.');
      return true;
    }
    if (c.state === 'hidden') return false;
    if (action.intent?.type === 'valveToiletBlow') {
      const result = startValveToiletBlow(s, c, action.intent.toiletFloor);
      if (!result.ok) emit(s, 'alarm', result.msg);
      return result.ok;
    }
    if (action.intent?.type === 'staffShower') {
      const shower = s.showers.slice().sort((a, b) =>
        Math.abs(a.floor - c.floor) - Math.abs(b.floor - c.floor))[0];
      if (s.over || s.won || s.dayEnded || !shower || c.showerVisit || c.showerCooldownT > 0) {
        emit(s, 'alarm', 'A staff shower is unavailable or still cooling down.');
        return false;
      }
      releaseCrewService(s, c, c.task);
      const started = startCrewShower(s, c, true);
      if (started) c.showerCooldownT = T.staffShowerCooldown;
      return started;
    }
    if (['dumpAPoo', 'dumpAPee'].includes(action.intent?.type)) {
      const inc = s.incidents.find((target) => target.id === action.intent.id);
      const pee = action.intent.type === 'dumpAPee';
      if (s.over || s.won || s.dayEnded || !dumpTarget(c, inc, pee ? 'pee' : 'poo')) {
        emit(s, 'alarm', 'That corpse is no longer available for ' + (pee ? 'Dump-a-pee.' : 'Dump-a-poo.'));
        return false;
      }
      releaseCrewService(s, c, c.task);
      return commandCrew(s, c.id, C.FLOORS - 1, doorX(C.ELEVATORS.findIndex((e) => e.service)),
        { type: action.intent.type, id: inc.id });
    }
    if (action.intent?.type === 'toiletBlow') {
      const inc = s.incidents.find((target) => target.id === action.intent.id);
      if (s.over || s.won || s.dayEnded || !toiletBlowTarget(s, c, inc)) {
        emit(s, 'alarm', 'Toilet Blow requires trained staff, a special NPC and a nearby working WC.');
        return false;
      }
      releaseCrewService(s, c, c.task);
      return commandCrew(s, c.id, inc.floor, inc.x, { type: 'toiletBlow', id: inc.id });
    }
    if (action.intent?.type === 'scorecarderShaft') {
      const target = s.people.find((p) => p.id === action.intent.id && p.scorecarder &&
        p.state === 'knockedOut' && !p.scorecarderCarrier && !p.scorecarderShaft &&
        !p.escortedBy && !policeHoldingPerson(s, p));
      if (s.over || s.won || s.dayEnded || !target) {
        emit(s, 'alarm', 'Scorecarder is no longer available for the shaft.');
        return false;
      }
      releaseCrewService(s, c, c.task);
      return commandCrew(s, c.id, target.floor, target.x, { type: 'scorecarderShaft', id: target.id });
    }
    if (['porkBin', 'porkShaft'].includes(action.intent?.type)) {
      const inc = s.incidents.find((target) => target.id === action.intent.id &&
        (target.type === 'porkhead' || action.intent.type === 'porkShaft' && isPorkCorpse(target)));
      if (s.over || s.won || s.dayEnded || !inc || inc.type === 'porkhead' && !(inc.knockoutT > 0) || inc.porkCarrier || inc.porkShaft ||
          inc.escortedBy || inc.detained || policeHolding(s, inc) ||
          (action.intent.type === 'porkShaft' ? inc.responder !== null : s.bins.find((bin) => bin.floor === inc.floor)?.porkBag)) {
        emit(s, 'alarm', 'Porkhead is no longer available for this action.');
        return false;
      }
      releaseCrewService(s, c, c.task);
      return commandCrew(s, c.id, inc.floor, inc.x, { type: action.intent.type, id: inc.id });
    }
    if (action.intent?.type === 'calmNpc') {
      const target = calmingTarget(s, action.intent);
      if (s.over || s.won || s.dayEnded || !canCalm(c, action.intent.kind) || !target ||
          (c.role === 'manager' ? s.money < T.managerCalmCost : c.stamina < T.staffCalmStamina)) {
        emit(s, 'info', 'Calming unavailable: check role, level, target and cost.');
        return false;
      }
      releaseCrewService(s, c, c.task);
      return commandCrew(s, c.id, target.floor, target.x, action.intent);
    }
    if (action.intent?.type === 'pooPotion') {
      if (c.role !== 'manager') return false;
      const result = activatePooPotion(s, action.intent.id);
      emit(s, result.ok ? 'info' : 'alarm', result.msg);
      return result.ok;
    }
    if (action.intent?.type === 'reviveDaniel') {
      const { kind, id, useKit } = action.intent;
      const target = danielKnockoutTarget(s, kind, id);
      if (s.over || s.won || s.dayEnded || !target || typeof useKit !== 'boolean' ||
          (useKit && !['medkit', 'advancedMedkit'].includes(c.item?.type))) {
        emit(s, 'alarm', 'The knockout victim or selected medikit is unavailable.');
        return false;
      }
      releaseCrewService(s, c, c.task);
      return commandCrew(s, c.id, target.floor, target.x, { type: 'reviveDaniel', kind, id, useKit });
    }
    if (action.intent?.type === 'reviveChildren') {
      const children = s.cryingChildren.find((group) => group.koId === action.intent.id && group.state === 'knockedOut');
      if (s.over || s.won || s.dayEnded || !children) {
        emit(s, 'alarm', 'Knocked-out children are needed for revival.');
        return false;
      }
      releaseCrewService(s, c, c.task);
      return commandCrew(s, c.id, children.floor, children.x, action.intent);
    }
    if (action.intent?.type === 'knockout') {
      const inc = s.incidents.find((target) => target.id === action.intent.id);
      if (s.over || s.won || s.dayEnded || !inc || !canKnockout(c, inc) || c.stamina < T.knockoutStamina) {
        emit(s, 'alarm', 'Knockout unavailable: check target, level, stamina and distance.');
        return false;
      }
      releaseCrewService(s, c, c.task);
      return commandCrew(s, c.id, inc.floor, inc.x, { type: 'knockout', id: inc.id });
    }
    if (action.intent?.type === 'knockoutPerson') {
      const target = scorecarderTarget(s, action.intent.id);
      if (s.over || s.won || s.dayEnded || c.role !== 'manager' || !target ||
          c.stamina < T.knockoutStamina || c.terrified > 0 ||
          ['riding', 'trapped', 'stairs'].includes(target.state)) {
        emit(s, 'alarm', 'Knockout unavailable: check target, stamina and distance.');
        return false;
      }
      releaseCrewService(s, c, c.task);
      return commandCrew(s, c.id, target.floor, target.x, { type: 'knockoutPerson', id: target.id });
    }
    if (action.intent?.type === 'collectCelebrityBag') {
      const bag = s.celebrityBags.find((item) => item.id === action.intent.id);
      if (s.over || s.won || s.dayEnded || c.role !== 'manager' || !bag) {
        emit(s, 'info', 'Only the manager can collect a nearby celebrity bag.');
        return false;
      }
      releaseCrewService(s, c, c.task);
      return commandCrew(s, c.id, bag.floor, bag.x, { type: 'collectCelebrityBag', id: bag.id });
    }
    if (action.intent?.type === 'collectTip') {
      const tip = s.cashTips.find((item) => item.id === action.intent.id);
      if (s.over || s.won || s.dayEnded || c.role !== 'manager' || !tip) {
        emit(s, 'info', 'Only the manager can collect a nearby tip.');
        return false;
      }
      releaseCrewService(s, c, c.task);
      return commandCrew(s, c.id, tip.floor, tip.x, { type: 'collectTip', id: tip.id });
    }
    if (action.intent?.type === 'openGift') {
      const gift = s.reindeerGifts.find((item) => item.id === action.intent.id);
      if (s.over || s.won || s.dayEnded || c.role !== 'manager' || !gift) {
        emit(s, 'info', 'Only the manager can open a nearby reindeer present.');
        return false;
      }
      releaseCrewService(s, c, c.task);
      return commandCrew(s, c.id, gift.floor, gift.x, { type: 'openGift', id: gift.id });
    }
    if (action.intent?.type === 'openTreeGift') {
      const gift = s.furniture[action.intent.index];
      if (s.over || s.won || s.dayEnded || c.role !== 'manager' || !gift ||
          gift.kind !== 'present' || gift.stolen || gift.flight) {
        emit(s, 'info', 'Only the manager can open an available nearby Christmas present.');
        return false;
      }
      releaseCrewService(s, c, c.task);
      return commandCrew(s, c.id, gift.floor, gift.x, { type: 'openTreeGift', index: action.intent.index });
    }
    if (action.ability) {
      const result = useCrewAbility(s, crewId, action.ability, action.incidentId);
      emit(s, result.ok ? 'info' : 'alarm', result.msg);
      return result.ok;
    }
    if (action.phone) {
      const r = callService(s, action.phone, undefined, action.phone === 'vendingrepair' ? action.incidentId : undefined);
      emit(s, r.ok ? 'info' : 'alarm', r.msg);
      return r.ok;
    }
    if (action.intent?.type === 'emergencyLights') {
      if (!s.fireLockdown || s.emergencyLightsActive) return false;
      releaseCrewService(s, c, c.task);
      c.task = null;
      return commandCrew(s, c.id, C.ENGINE_PANEL.floor, C.ENGINE_PANEL.x, action.intent);
    }
    if (action.torch !== undefined) {
      if (action.torch && c.torch) return false;
      if (!action.torch && !c.torch) return false;
      c.torch = action.torch;
      emit(s, 'info', c.name + (c.torch ? ' put on an emergency torch.' : ' took off the emergency torch.'));
      return true;
    }
    if (action.intent && action.intent.type === 'enginePanel') {
      if (c.role !== 'technician' || !s.upgrades.engineRoom) return false;
      return commandCrew(s, crewId, C.ENGINE_PANEL.floor, C.ENGINE_PANEL.x, { type: 'enginePanel' });
    }
    if (action.intent?.type === 'temperaturePanel') {
      if (c.role !== 'technician' || !(s.upgrades.cabinHeaters || s.upgrades.cabinCooling)) return false;
      return commandCrew(s, crewId, C.TEMPERATURE_PANEL.floor, C.TEMPERATURE_PANEL.x, { type: 'temperaturePanel' });
    }
    if (action.intent?.type === 'divineReset') {
      if (s.over || s.won || s.dayEnded ||
          s.divineResetDay === s.day || s.money < C.DIVINE_RESET_COST) {
        emit(s, 'alarm', 'The magic switch requires $3,333 and can be used once per shift.');
        return false;
      }
      releaseCrewService(s, c, c.task);
      return commandCrew(s, c.id, C.DIVINE_SWITCH.floor, C.DIVINE_SWITCH.x, { type: 'divineReset' });
    }
    if (action.intent && action.intent.type === 'catchAnimal') {
      const animal = s.people.find((p) => p.id === action.intent.person && C.PERSON_KINDS[p.kind]?.animal);
      if (!['manager', 'janitor'].includes(c.role) || !animal) return false;
      return commandCrew(s, c.id, animal.floor, animal.x, { type: 'catchAnimal', person: animal.id, progress: 0 });
    }
    if (action.drink || (action.calm && c.item && c.item.type === 'coffee' && c.terrified > 0)) {
      if (!c.item || c.item.type !== 'coffee') return false;
      const wasTerrified = c.terrified > 0;
      c.terrified = 0;
      delete c.terror;
      c.buff = 45;
      c.stamina = Math.min(crewMax(c), c.stamina + T.coffeeStamina);
      useItem(c, 'coffee');
      emit(s, 'good', '☕ ' + c.name + ' downs the coffee: +' + T.coffeeStamina + ' stamina. ' + (wasTerrified ? 'Fear cleared. ' : '') + 'ZOOM!');
      return true;
    }
    if (action.calm) return applyItem(s, c, { self: true });
    if (action.selfHeal) return applyItem(s, c, { crew: c.id });
    if (action.eat) {
      if (c.item && c.item.type === 'donut' && c.role === 'security') {
        c.stamina = Math.min(crewMax(c), c.stamina + T.donutStamina);
        c.donutT = 0;
        useItem(c, 'donut');
        emit(s, 'good', c.name + ' eats a donut: +' + T.donutStamina + ' stamina. Donut craving cleared.');
        return true;
      }
      if (!c.item || c.item.type !== 'food') return false;
      c.stamina = Math.min(crewMax(c), c.stamina + T.foodStamina);
      useItem(c, 'food');
      emit(s, 'good', '🥪 ' + c.name + ' eats a sandwich: +' + T.foodStamina + ' stamina.');
      return true;
    }
    if (action.drop) {
      if (!c.item) return false;
      emit(s, 'info', c.name + ' dropped the ' + C.ITEMS[c.item.type].name + '.');
      c.item = null;
      return true;
    }
    if (action.intent && action.intent.type === 'sleep') {
      releaseCrewService(s, c, c.task);
      return commandCrew(s, crewId, C.STAFF_QUARTERS_FLOOR, C.STAFF_QUARTERS_X, { type: 'sleep' });
    }
    if (action.intent && action.intent.type === 'hide') {
      releaseCrewService(s, c, c.task);
      c.follow = null;
      return commandCrew(s, crewId, C.STAFF_HIDEOUT_FLOOR, C.STAFF_HIDEOUT_X, { type: 'hide' });
    }
    if (action.intent && action.intent.type === 'sit') {
      const seat = action.intent.seat;
      if (!seat || !C.REST_CHAIRS.some((chair) => chair.floor === seat.floor && chair.x === seat.x) ||
          !loungeSafe(s, seat.floor) || seatOccupied(s, seat, c)) {
        emit(s, 'alarm', 'That recovery chair is occupied or unsafe. Choose another chair.');
        return false;
      }
      releaseCrewService(s, c, c.task);
      return commandCrew(s, crewId, seat.floor, seat.x, action.intent);
    }
    if (action.intent?.type === 'toilet') {
      const result = visitToilet(s, crewId, action.floor);
      emit(s, result.ok ? 'info' : 'alarm', result.msg);
      return result.ok;
    }
    if (action.intent?.type === 'meal') {
      const result = visitCrewCanteen(s, crewId);
      emit(s, result.ok ? 'info' : 'alarm', result.msg);
      return result.ok;
    }
    if (action.intent?.type === 'incident') {
      const incident = s.incidents.find((inc) => inc.id === action.intent.id);
      if (incident?.type === 'dispenserfault' && (!canHelp(c, incident) || incident.responder !== null)) {
        emit(s, 'alarm', 'Dispenser repair requires an available level 3 technician with Vending Machine Training.');
        return false;
      }
    }
    c.follow = null;
    if (action.intent && (action.intent.type === 'maint' || action.intent.type === 'clean')) {
      if (c.role !== (action.intent.type === 'maint' ? 'technician' : 'janitor')) {
        emit(s, 'alarm', c.name + ' needs the appropriate dispenser item for this job.');
        return false;
      }
      const e = elevById(s, action.intent.elev);
      if (e && ['tuning', 'pest'].includes(e.autoReturn)) {
        emit(s, 'alarm', 'This elevator is reserved for service.');
        return false;
      }
      if (e && !e.broken && !e.possessed) {
        setOutOfService(s, e.idx, true);
        e.summon = action.floor;
        e.autoReturn = action.intent.type;
      }
    }
    return commandCrew(s, crewId, action.floor, action.x, action.intent);
  }

  const queueIntentFields = {
    incident: ['id'], knockout: ['id'], knockoutPerson: ['id'], scorecarderShaft: ['id'], porkBin: ['id'], porkShaft: ['id'], dumpAPoo: ['id'], dumpAPee: ['id'], toiletBlow: ['id'], use: ['inc', 'crew', 'person', 'elev'],
    catchAnimal: ['person'], calmNpc: ['kind', 'id'], collectCelebrityBag: ['id'],
    collectTip: ['id'], openGift: ['id'], openTreeGift: ['index'],
    extinguisher: ['index'], dispenser: ['index'], coffeeMachine: ['index'],
    litter: ['action', 'stage', 'progress'], enginePanel: [], temperaturePanel: [], divineReset: [],
    emergencyLights: [], sit: ['seat'], toilet: [], meal: [], sleep: [], hide: [], staffShower: [],
    reviveDaniel: ['kind', 'id', 'useKit'], reviveChildren: ['id'], heal: ['crew'],
    clean: ['elev'], maint: ['elev'],
  };

  function validQueuedAction(action) {
    if (!action || typeof action !== 'object' || Array.isArray(action) ||
        Object.keys(action).some((key) => !['floor', 'x', 'intent'].includes(key)) ||
        !Number.isInteger(action.floor) || action.floor < C.MIN_FLOOR || action.floor >= C.FLOORS ||
        !Number.isFinite(action.x) || action.x < 6 || action.x > C.WORLD_W - 6) return false;
    const intent = action.intent;
    if (intent === null) return true;
    if (!intent || typeof intent !== 'object' || Array.isArray(intent) ||
        !Object.prototype.hasOwnProperty.call(queueIntentFields, intent.type)) return false;
    const fields = queueIntentFields[intent.type];
    if (Object.keys(intent).some((key) => key !== 'type' && !fields.includes(key))) return false;
    if (intent.type === 'use') {
      if (['inc', 'crew', 'person', 'elev'].filter((key) => intent[key] !== undefined).length !== 1) return false;
    } else if (fields.some((key) => intent[key] === undefined)) return false;
    for (const [key, value] of Object.entries(intent)) {
      if (['id', 'person', 'inc', 'crew'].includes(key) && (!Number.isInteger(value) || value <= 0)) return false;
      if (key === 'index' && (!Number.isInteger(value) || value < 0)) return false;
      if (key === 'elev' && (typeof value !== 'string' || !C.ELEVATORS.some((e) => e.id === value))) return false;
      if (key === 'seat' && (!value || typeof value !== 'object' || Array.isArray(value) ||
          Object.keys(value).some((k) => !['floor', 'x'].includes(k)) ||
          !C.REST_CHAIRS.some((seat) => seat.floor === value.floor && seat.x === value.x))) return false;
    }
    if (intent.type === 'litter' && (!['empty', 'clean'].includes(intent.action) || intent.stage !== 'travel' || intent.progress !== 0)) return false;
    if (intent.type === 'calmNpc' && !['person', 'ghost'].includes(intent.kind)) return false;
    if (intent.type === 'reviveDaniel' && (!['person', 'incident'].includes(intent.kind) || typeof intent.useKit !== 'boolean')) return false;
    return true;
  }

  function sameQueueIntent(a, b) {
    if (!a || !b || a.type !== b.type) return false;
    const keys = Object.keys(a).sort();
    return keys.length === Object.keys(b).length && keys.every((key) => {
      if (key === 'seat') return a.seat?.floor === b.seat?.floor && a.seat?.x === b.seat?.x;
      return a[key] === b[key];
    });
  }

  function queuedActionAvailable(s, c, action) {
    if (!validQueuedAction(action) || (c.survivalInstinct && action.floor === C.MIN_FLOOR &&
        !['dumpAPoo', 'dumpAPee'].includes(action.intent?.type))) return null;
    if (!action.intent) return action;
    const intent = action.intent;
    let target;
    if (['incident', 'knockout', 'porkBin', 'porkShaft', 'dumpAPoo', 'dumpAPee', 'toiletBlow'].includes(intent.type) || (intent.type === 'use' && intent.inc)) {
      target = s.incidents.find((inc) => inc.id === (intent.id || intent.inc) && !inc.hidden);
      if (!target) return null;
    } else if (intent.type === 'catchAnimal') target = s.people.find((p) => p.id === intent.person);
    else if (intent.type === 'knockoutPerson') target = scorecarderTarget(s, intent.id);
    else if (intent.type === 'scorecarderShaft') target = s.people.find((p) => p.id === intent.id && p.scorecarder);
    else if (intent.type === 'calmNpc') target = calmingTarget(s, intent);
    else if (intent.type === 'collectTip') target = s.cashTips.find((p) => p.id === intent.id);
    else if (intent.type === 'collectCelebrityBag') target = s.celebrityBags.find((p) => p.id === intent.id);
    else if (intent.type === 'openGift') target = s.reindeerGifts.find((p) => p.id === intent.id);
    else if (intent.type === 'openTreeGift') target = s.furniture[intent.index];
    else if (intent.type === 'heal' || (intent.type === 'use' && intent.crew)) target = s.crew.find((p) => p.id === intent.crew);
    else if (intent.type === 'use' && intent.person) target = s.people.find((p) => p.id === intent.person);
    else if (intent.type === 'reviveDaniel') target = danielKnockoutTarget(s, intent.kind, intent.id);
    else if (intent.type === 'reviveChildren') target = s.cryingChildren.find((p) => p.koId === intent.id && p.state === 'knockedOut');
    const movingTypes = ['incident', 'knockout', 'knockoutPerson', 'scorecarderShaft', 'porkBin', 'porkShaft', 'dumpAPoo', 'dumpAPee', 'toiletBlow', 'catchAnimal', 'calmNpc', 'collectTip', 'collectCelebrityBag', 'staffShower',
      'openGift', 'openTreeGift', 'heal', 'reviveDaniel', 'reviveChildren'];
    if ((movingTypes.includes(intent.type) || (intent.type === 'use' && (intent.inc || intent.crew || intent.person))) && !target) return null;
    const floor = target ? target.floor : action.floor;
    const x = target ? target.x : action.x;
    if (c.survivalInstinct && floor === C.MIN_FLOOR && !['dumpAPoo', 'dumpAPee', 'toiletBlow'].includes(intent.type)) return null;
    const match = crewActions(s, c.id, floor, x).find((candidate) =>
      candidate.useful !== false && sameQueueIntent(intent, candidate.intent));
    if (!match) return null;
    if (['clean', 'maint'].includes(intent.type)) {
      const e = elevById(s, intent.elev);
      if (!e || e.broken || e.possessed || e.falling || s.fireLockdown) return null;
    }
    return { floor: match.floor, x: match.x, intent: match.intent };
  }

  function setMultitasking(s, crewId, enabled) {
    const c = s.crew.find((member) => member.id === crewId);
    if (!c || !c.multitasking) return { ok: false, msg: 'Buy Multitasking training first.' };
    if (typeof enabled !== 'boolean') return { ok: false, msg: 'Choose whether multitasking is enabled.' };
    c.multitaskingOn = enabled;
    if (!enabled) c.goalQueue = [];
    return { ok: true, msg: c.name + (enabled ? ' enabled' : ' stopped') + ' multitasking.' };
  }

  function queueCrewAction(s, crewId, action) {
    const c = s.crew.find((member) => member.id === crewId);
    if (!c || !c.multitasking || !c.multitaskingOn) return { ok: false, msg: 'Enable trained Multitasking first.' };
    if (s.over || s.won || s.dayEnded || c.hp <= 0 || ['dead', 'hidden', 'down', 'hospital', 'sleeping'].includes(c.state) || c.exhausted)
      return { ok: false, msg: 'This staff member cannot accept orders now.' };
    if (!action || typeof action !== 'object' || Array.isArray(action)) return { ok: false, msg: 'Invalid queued action.' };
    const descriptor = { floor: action.floor, x: action.x, intent: action.intent == null ? null : action.intent };
    if (!validQueuedAction(descriptor)) return { ok: false, msg: 'Only valid movement and location actions can be queued.' };
    const available = queuedActionAvailable(s, c, descriptor);
    if (!available) return { ok: false, msg: 'That action or target is unavailable for this staff member.' };
    const busy = !!(c.goal || c.follow || c.task || c.autoRecovery);
    if (c.goalQueue.length + (busy ? 1 : 0) >= c.multitasking * 3)
      return { ok: false, msg: 'Multitasking queue is full.' };
    if (!busy && !c.goalQueue.length && c.state === 'idle') {
      if (!performAction(s, crewId, available, true)) return { ok: false, msg: 'Unable to start that order.' };
      return { ok: true, msg: 'Order started.' };
    }
    c.goalQueue.push(JSON.parse(JSON.stringify(available)));
    return { ok: true, msg: 'Order queued.' };
  }

  function updateMultitasking(s) {
    for (const c of s.crew) {
      if (c.hp <= 0 || c.state === 'dead') {
        c.goalQueue = [];
        continue;
      }
      if (!c.multitaskingOn || !c.goalQueue.length || c.autoRecovery || c.exhausted ||
          c.state !== 'idle' || c.goal || c.task || c.follow || c.fleeing || c.awaitingOrders || heldHostage(s, c.id)) continue;
      while (c.goalQueue.length && !c.goal && !c.follow && c.state === 'idle') {
        const action = c.goalQueue.shift();
        const available = queuedActionAvailable(s, c, action);
        if (!available || !performAction(s, c.id, available, true)) {
          emit(s, 'info', c.name + ' skipped a queued order: target or action is no longer available.');
        }
      }
    }
  }

  function updateAutomaticRecovery(s, c, dt, previousTask) {
    if (!s.upgrades.autoRecovery) return;
    if (['dispenser', 'dispenserWait'].includes(c.goal?.intent?.type)) return;
    if (!c.autoRecovery) {
      if (c.stamina > crewMax(c) * 0.25 || c.hp <= 0 || c.exhausted || c.fleeing || c.terror ||
          !['idle', 'walk', 'waitLift'].includes(c.state) || c.goal?.intent?.type === 'flee') return;
      let resume = c.goal ? JSON.parse(JSON.stringify(c.goal)) : null;
      if (resume?.intent?.type === 'dragPatrol') {
        releasePatrolCarrier(s, c.id);
        resume = null;
      }
      const target = !resume && s.incidents.find((inc) => inc.id === (c.follow || previousTask));
      if (target) resume = { floor: target.floor, x: target.x, intent: { type: 'incident', id: target.id } };
      releaseCrewService(s, c, previousTask);
      c.follow = null;
      c.autoRecovery = { stage: 'coffee', resume, index: -1, retry: 0 };
      c.goal = null;
      c.state = 'idle';
      emit(s, 'info', c.name + ' is taking an automatic recovery break.');
    }
    const recovery = c.autoRecovery;
    if (c.exhausted || ['dead', 'down', 'hospital', 'hidden', 'sleeping'].includes(c.state)) return;
    recovery.retry = Math.max(0, recovery.retry - dt);
    if (recovery.stage === 'coffee' && c.state === 'idle' && !c.goal && recovery.retry === 0) {
      const dispenser = s.dispensers[recovery.index];
      if (dispenser && dispenser.floor === c.floor && Math.abs(dispenser.x - c.x) <= 16) {
        const carried = c.item;
        c.item = null;
        const purchase = buyItem(s, c.id, recovery.index, 'coffee');
        if (purchase.ok) {
          performAction(s, c.id, { drink: true }, true);
          c.item = carried;
          recovery.stage = 'chair';
          recovery.index = -1;
        } else {
          c.item = carried;
          recovery.index = -1;
          recovery.retry = 5;
          emit(s, 'alarm', c.name + ': ' + purchase.msg);
        }
      } else {
        const choices = s.dispensers.map((d, index) => ({ d, index }))
          .filter(({ d }) => !d.broken && d.stock.coffee > 0 && d.cooldown <= 0 && s.money >= price(s, C.ITEMS.coffee.price) &&
            !s.incidents.some((inc) => inc.type === 'fire' && inc.floor === d.floor))
          .sort((a, b) => Math.abs(c.floor - a.d.floor) * C.FLOOR_H + Math.abs(c.x - a.d.x) -
            Math.abs(c.floor - b.d.floor) * C.FLOOR_H - Math.abs(c.x - b.d.x));
        if (!choices.length) {
          recovery.retry = 5;
          emit(s, 'alarm', c.name + ' cannot find an available, affordable coffee dispenser.');
        } else {
          recovery.index = choices[0].index;
          commandCrew(s, c.id, choices[0].d.floor, choices[0].d.x, { type: 'autoCoffee' }, true);
        }
      }
    }
    if (recovery.stage === 'chair' && c.state === 'idle' && !c.goal && recovery.retry === 0) {
      const chairs = C.REST_CHAIRS.filter((seat) => loungeSafe(s, seat.floor) && !seatOccupied(s, seat, c))
        .sort((a, b) => Math.abs(c.floor - a.floor) * C.FLOOR_H + Math.abs(c.x - a.x) -
          Math.abs(c.floor - b.floor) * C.FLOOR_H - Math.abs(c.x - b.x));
      if (!chairs.length) {
        recovery.retry = 5;
        emit(s, 'alarm', c.name + ' is waiting for a safe recovery chair.');
      } else commandCrew(s, c.id, chairs[0].floor, chairs[0].x, { type: 'sit', seat: chairs[0] }, true);
    }
    if (recovery.stage === 'chair' && c.state === 'seated' && c.stamina >= crewMax(c) * 0.75) {
      const resume = recovery.resume;
      delete c.autoRecovery;
      c.state = 'idle';
      c.seat = null;
      emit(s, 'good', c.name + ' recovered and is resuming work.');
      if (resume) {
        if (!performAction(s, c.id, resume, true)) emit(s, 'alarm', c.name + ' could not resume the previous assignment.');
        else if (resume.intent?.lootLust && c.goal?.intent) c.goal.intent.lootLust = true;
      }
    }
  }

  function updateCrew(s, dt, opts) {
    for (const c of s.crew) {
      if (c.showerCooldownT > 0) {
        c.showerCooldownT = Math.max(0, c.showerCooldownT - dt);
        if (!c.showerCooldownT) delete c.showerCooldownT;
      }
      if (c.fireRefusalT > 0) {
        c.fireRefusalT = Math.max(0, c.fireRefusalT - dt);
        if (!c.fireRefusalT) { delete c.fireRefusalT; delete c.fireRefusal; }
      }
      if (c.fireInstinct && c.goal && c.goal.intent?.type !== 'finishTransit' && s.incidents.some((fire) => fire.type === 'fire' &&
          fire.floor === c.goal.floor && Math.abs(fire.x - c.goal.x) <= fireRadius(fire))) {
        releaseCrewService(s, c, c.task);
        clearCrewGoal(c);
        c.goalQueue = [];
        fireInstinctRefusal(s, c);
      }
      if (c.slimeyKnockoutT > 0) {
        c.slimeyKnockoutT = Math.max(0, c.slimeyKnockoutT - dt);
        if (!c.slimeyKnockoutT) {
          delete c.slimeyKnockoutT;
          if (c.hp > 0 && c.state === 'down') c.state = 'idle';
        }
        continue;
      }
      if (c.fireRollT > 0 || c.burning && fireHeroLevel(c) < 4) continue;
      if (c.fireJob) updateFireHero(s, c, dt);
      if (c.dumpSitT > 0) {
        c.dumpSitT = Math.max(0, c.dumpSitT - dt);
        if (!c.dumpSitT) delete c.dumpSitT;
      }
      if (c.showerVisit && c.showerVisit.phase !== 'travel' &&
          (c.state !== 'idle' || c.goal || c.exhausted || c.terror || c.hp <= 0 || heldHostage(s, c.id))) {
        delete c.showerVisit;
      }
      if (s.waste.phase === 'disembarking' && !s.waste.operatorMissing && c.id === s.waste.exitCrew) continue;
      if (heldHostage(s, c.id)) continue;
      if (c.blastRagT > 0) {
        c.blastRagT = Math.max(0, c.blastRagT - dt);
        continue;
      }
      if (c.strikeT > 0) c.strikeT = Math.max(0, c.strikeT - dt);
      updateBodilyAnimation(c, dt);
      const previousTask = c.task;
      c.task = null;
      if (c.state !== 'toilet') c.wcRemaining = 0;
      if (c.state !== 'meal') c.mealRemaining = 0;
      if (c.terrified > 0) c.terrified = Math.max(0, c.terrified - dt);
      if (c.hurt > 0) c.hurt -= dt;
      if (c.buff > 0) c.buff -= dt;
      if (c.speedBurst > 0) c.speedBurst = Math.max(0, c.speedBurst - dt);
      if (c.state === 'hospital') {
        continue;
      }
      if (c.state === 'dead' || c.state === 'down') continue;
      if (s.upgrades.passiveStamina && c.hp > 0 &&
          !(c.state === 'riding' && s.elevators.some((e) => e.broken && e.riders.includes(c.id)))) {
        c.stamina = Math.min(crewMax(c), c.stamina + 5 * dt * T.gameMinutesPerSecond / 60);
      }
      if (updateTerror(s, c, dt)) continue;
      if (c.state === 'hidden') {
        const hours = dt * T.gameMinutesPerSecond / 60;
        if (s.upgrades.refreshments) c.stamina = Math.min(crewMax(c), c.stamina + T.hideoutStaminaPerHour * hours);
        if (s.upgrades.recovery) c.hp = Math.min(crewMax(c), c.hp + T.hideoutHealthPerHour * hours);
        if (s.upgrades.hideoutUpgrade) {
          c.stamina = Math.min(crewMax(c), c.stamina + T.improvedHideoutStaminaPerHour * hours);
          c.hp = Math.min(crewMax(c), c.hp + T.improvedHideoutHealthPerHour * hours);
        }
        if (c.hp === crewMax(c)) c.hurt = 0;
        continue;
      }
      const trappedLift = c.state === 'riding' && s.elevators.find((e) => e.broken && e.riders.includes(c.id));
      if (trappedLift) {
        c.hp = Math.max(0, c.hp - T.trappedCrewHealthPerSecond * dt);
        c.stamina = Math.max(0, c.stamina - T.trappedCrewStaminaPerSecond * dt);
        if (c.hp === 0 && c.stamina === 0 && !c.trappedHeartAttackRolled) {
          c.trappedHeartAttackRolled = true;
          if (rnd(s) < T.trappedCrewHeartAttackChance) {
            releaseCrewService(s, c, previousTask);
            recordCasualty(s, c.name, 'staff', c.floor, c.x, 'Heart attack in elevator ' + trappedLift.id, c.id, null, c.role);
            Object.assign(c, { state: 'dead', goal: null, goalQueue: [], task: null, follow: null, item: null, exhausted: false, sleepRemaining: 0 });
            emit(s, 'alarm', c.name + ' died of a heart attack trapped in elevator ' + trappedLift.id + '. Call the rescue team.');
            if (c.role === 'manager') {
              gameOver(s, 'death', 'The manager died of a heart attack trapped in elevator ' + trappedLift.id + '. The tower has no ruler.', { floor: c.floor, x: c.x });
              return;
            }
          } else {
            emit(s, 'alarm', c.name + ' collapsed in elevator ' + trappedLift.id + '. Rescue them before treating their injuries.');
          }
        }
        continue;
      }
      if (fireActive(s)) {
        if (c.state === 'walk' && c.goal && c.goal.intent && c.goal.intent.type === 'board') {
          c.goal = null;
          c.state = 'idle';
          c.liftId = null;
          emit(s, 'alarm', 'Staff must use the stairs while a fire is active.');
        } else if (c.state === 'walk' && c.goal && c.via === 'lift' && c.goal.floor !== c.floor) {
          c.via = 'stairs';
          c.liftId = null;
          c.wx = STAIRS_CX;
        }
      }
      if (!opts.noIncidents && !c.exhausted && c.state !== 'meal' && c.state !== 'toilet' && c.state !== 'seated' && c.state !== 'sleeping' && c.state !== 'riding' && c.state !== 'stairs' &&
          !(c.goal && c.goal.intent && c.goal.intent.type === 'sleep') && s.minutes >= 45) {
        const drunk = s.people.some((p) => p.kind === 'drunk' && p.state !== 'riding' && p.floor === c.floor && Math.abs(p.x - c.x) < 35);
        if (rnd(s) < dt * badLuck(s) * (drunk ? 3 : 1) * (isDark(s) ? 2 : 1) / T.staffAccidentSeconds) staffAccident(s, c);
      }
      if (c.hp <= 0) {
        c.hp = 0;
        c.state = 'down';
        c.wcRemaining = 0;
        c.mealRemaining = 0;
        c.goal = null;
        c.seat = null;
        c.socialRemaining = 0;
        c.exhausted = false;
        c.sleepRemaining = 0;
        for (const e of s.elevators) e.riders = e.riders.filter((id) => id !== c.id);
        spawnInjury(s, c.floor, c.x, c.name + ' (crew)', c.id);
        continue;
      }
      if (c.state === 'sleeping') {
        const speed = s.upgrades.restEquipment ? T.restEquipmentSpeed : 1;
        const rest = Math.min(c.sleepRemaining, dt * T.gameMinutesPerSecond * speed);
        c.sleepRemaining -= rest;
        c.stamina = Math.min(crewMax(c), c.stamina + rest * crewMax(c) / T.sleepMinutes);
        if (s.upgrades.restEquipment) {
          c.hp = Math.min(crewMax(c), c.hp + rest / speed / 60 * T.restEquipmentHealthPerHour);
          if (c.hp === crewMax(c)) c.hurt = 0;
        }
        if (c.sleepRemaining <= 1e-6) {
          c.sleepRemaining = 0;
          c.stamina = crewMax(c);
          c.exhausted = false;
          c.state = 'idle';
          emit(s, 'good', '☀ ' + c.name + ' is rested and ready for work.');
        }
        continue;
      }
      if (c.showerVisit && c.showerVisit.phase !== 'travel') {
        updateActorShower(s, c, dt);
        continue;
      }
      if ((c.stains?.poo || c.slimeyGoo) && !c.showerVisit && c.state === 'idle' && !c.goal && !c.exhausted && !c.terror) {
        startCrewShower(s, c);
      }
      if (c.state === 'toilet' || c.state === 'meal') {
        const wc = c.state === 'toilet';
        const timer = wc ? 'wcRemaining' : 'mealRemaining';
        if ((wc && toiletJammed(s, c.floor)) || s.incidents.some((inc) => inc.type === 'fire' && inc.floor === c.floor)) {
          c.state = 'idle';
          c[timer] = 0;
          emit(s, 'alarm', c.name + (wc ? ' left the WC early. No stamina gained.' : ' left the canteen early. No meal used.'));
        } else {
          if (!wc && !updateCanteenSeat(s, c, dt)) continue;
          c[timer] = Math.max(0, c[timer] - dt);
          if (c[timer] < 1e-7) {
            c[timer] = 0;
            c.state = 'idle';
            if (wc) {
              soilToilet(s, c.floor);
              if ((c.ghostGoo || c.ghostStench) && !c.slimeyGoo) {
                clearGhostFilth(c);
                delete c.stains;
              }
              c.stamina = Math.min(crewMax(c), c.stamina + C.WC.stamina);
              emit(s, 'good', c.name + ' finished the WC break: +15 stamina.');
            } else {
              c.mealDay = s.day;
              c.hp = crewMax(c);
              c.hurt = 0;
              clearHealingAssignments(s, c);
              emit(s, 'good', c.name + ' finished the canteen meal: full HP. Next meal available next shift.');
            }
          }
        }
        continue;
      }
      if (c.role === 'security') {
        const previous = c.donutT;
        c.donutT = Math.min(T.donutCravingSeconds, c.donutT + dt);
        if (previous < T.donutCravingSeconds && c.donutT >= T.donutCravingSeconds) {
          emit(s, 'info', c.name + ' is craving donuts. Movement speed reduced until a donut break.');
        }
      }
      if (!c.exhausted) {
        if (c.state === 'seated' && !loungeSafe(s, c.floor)) {
          c.state = 'idle';
          c.seat = null;
          emit(s, 'alarm', c.name + ' left the recovery chair because the floor is unsafe.');
        }
        const drain = T.staminaDrainPerHour - (c.state === 'seated' ? T.seatedStaminaPerHour : 0);
        c.stamina = clamp(c.stamina - drain * dt * T.gameMinutesPerSecond / 60, 0, crewMax(c));
        if (c.stamina <= 0) {
          if (c.autoRecovery) {
            delete c.autoRecovery;
            emit(s, 'alarm', c.name + ' became exhausted before finishing automatic recovery.');
          }
          exhaustCrew(s, c, previousTask);
        }
      }
      updateAutomaticRecovery(s, c, dt, previousTask);
      if ((!c.hurt || c.hurt <= 0) && c.hp < crewMax(c)) {
        c.hp = Math.min(crewMax(c), c.hp + T.crewRegen * dt);
        if (c.hp === crewMax(c)) clearHealingAssignments(s, c);
      }
      if (c.state === 'chatting') {
        c.socialRemaining = Math.max(0, c.socialRemaining - dt);
        if (c.socialRemaining <= 0 || !loungeSafe(s, c.floor)) {
          c.state = 'idle';
          c.seat = null;
          c.socialRemaining = 0;
          c.patrolTimer = T.patrolPauseSeconds;
        }
      }
      const foamIntent = c.goal?.intent;
      if (foamIntent?.type === 'use' && foamIntent.progress === undefined && c.item?.type === 'extinguisher') {
        const target = s.incidents.find((inc) => inc.id === foamIntent.inc && inc.type === 'burning');
        if (target && !['riding', 'stairs', 'waitLift'].includes(c.state)) {
          if (c.floor === target.floor && Math.abs(c.x - target.x) <= 64 && !firstBlockingFire(s, c, target.x)) {
            applyItem(s, c, foamIntent);
          } else steerChase(s, c, { floor: target.floor, x: fireRescueX(c, target), riding: false });
        }
      }
      const spraying = c.goal?.intent;
      if (spraying?.type === 'use' && spraying.revival && c.state === 'idle' && !c.exhausted) {
        const target = s.incidents.find((inc) => inc.id === spraying.inc && inc.type === 'injury');
        if (!target || target.floor !== c.floor || Math.abs(target.x - c.x) > 24 ||
            !['medkit', 'advancedMedkit'].includes(c.item?.type)) {
          clearCrewGoal(c);
          emit(s, 'info', 'The knockout victim or selected medikit is unavailable.');
        } else {
          spraying.progress += dt;
          if (spraying.progress >= knockoutRevivalSeconds(c) - 1e-7) {
            applyItem(s, c, spraying);
            clearCrewGoal(c);
          }
        }
      }
      const revival = c.goal?.intent;
      if (revival && ['reviveDaniel', 'reviveChildren'].includes(revival.type) &&
          revival.progress !== undefined && c.state === 'idle' && !c.exhausted) {
        const target = revival.type === 'reviveChildren' ?
          s.cryingChildren.find((group) => group.koId === revival.id && group.state === 'knockedOut') :
          danielKnockoutTarget(s, revival.kind, revival.id);
        const reach = revival.type === 'reviveChildren' ? 18 : 24;
        if (!target || target.floor !== c.floor || Math.abs(target.x - c.x) > reach ||
            (revival.useKit && !['medkit', 'advancedMedkit'].includes(c.item?.type))) {
          clearCrewGoal(c);
          emit(s, 'info', 'The knockout victim is no longer available for revival.');
        } else {
          revival.progress += dt;
          if (revival.progress >= knockoutRevivalSeconds(c) - 1e-7) {
            if (revival.type === 'reviveChildren') recoverChildren(s, target, c);
            else {
              recoverDanielKnockout(s, revival.kind, target, c);
              awardCrewXp(s, c);
              if (revival.useKit) useItem(c, c.item.type);
            }
          }
        }
      }
      if (spraying?.type === 'use' && spraying.progress !== undefined && c.item?.type === 'extinguisher') {
        const target = s.incidents.find((inc) => inc.id === spraying.inc && ['fire', 'burning'].includes(inc.type));
        if (!target || c.state !== 'idle' || c.floor !== target.floor || Math.abs(c.x - target.x) > 64) {
          emit(s, 'info', c.name + ' stopped spraying: the fire is gone or out of reach.');
          clearCrewGoal(c);
        } else {
          spraying.progress += dt;
          if (spraying.progress >= C.EXTINGUISH_SECONDS - 1e-7) {
            applyItem(s, c, spraying);
            clearCrewGoal(c);
          }
        }
      }
      const restocking = c.goal && c.goal.intent && c.goal.intent.type === 'restockDispenser' &&
        c.goal.intent.stage === 'working' ? c.goal.intent : null;
      if (restocking) {
        const target = restockTargets(s, restocking.kind)[restocking.targets[restocking.current]];
        if (needsRestock(s, target, restocking.kind)) restocking.progress += dt;
        if (!needsRestock(s, target, restocking.kind) || restocking.progress >= C.RESTOCK_SECONDS - 1e-7) {
          if (needsRestock(s, target, restocking.kind)) {
            if (restocking.kind === 'dispenser') {
              refillDispenser(s, target);
              awardCrewXp(s, c, 7);
            } else target.stock = 1;
            positiveTask(s, 0);
            emit(s, 'good', c.name + (restocking.kind === 'dispenser' ?
              ' checked and restocked the dispenser on floor ' : ' restocked the extinguisher cabinet on floor ') + floorLabel(target.floor) + '.');
          }
          restocking.current++;
          nextRestockTarget(s, c, restocking);
        }
      }
      const litter = c.goal?.intent?.type === 'litter' && c.goal.intent.stage === 'working' ? c.goal.intent : null;
      if (litter && c.state === 'idle') {
        litter.progress += dt * crewWork(s, c);
        if (litter.progress >= 3) {
          const bin = s.bins.find((b) => b.floor === c.floor);
          if (bin && litter.action === 'clean' && bin.dirty) {
            bin.dirty = false;
            positiveTask(s, 1);
            emit(s, 'good', c.name + ' cleaned the dirty bin.');
          } else if (bin && litter.action === 'empty' && bin.fill > 0 &&
              !(bin.porkBag && c.porkBag) && (c.litterLoad || 0) < (s.upgrades.litterCarrier ? 9 : 1)) {
            bin.fill = 0;
            const alien = s.invasion?.aliens.find((a) => a.inBin && a.floor === bin.floor && a.state === 'ko');
            if (alien) {
              delete alien.inBin;
              alien.state = 'arrested';
              positiveTask(s, 0);
              emit(s, 'good', c.name + ' collected the unconscious alien with the rubbish.', { floor: bin.floor, x: bin.x });
            }
            if (bin.porkBag) { c.porkBag = true; delete bin.porkBag; delete bin.porkPooed; }
            c.litterLoad = (c.litterLoad || 0) + 1;
            removeShp(s, 50);
            rewardPositiveJoy(s);
            awardCrewXp(s, c, 7);
            emit(s, 'good', c.name + ' collected a litter bag.');
          }
          nextLitterJob(s, c);
        }
      }
      // chase moving incidents (ghosts, cats, possessed cabs)
      const tgt = c.goal && c.goal.intent && ['incident', 'knockout'].includes(c.goal.intent.type) ? c.goal.intent.id : c.follow;
      if (tgt) {
        const inc = s.incidents.find((i) => i.id === tgt);
        if (!inc || (c.survivalInstinct && inc.floor === C.MIN_FLOOR)) {
          c.follow = null;
          if (c.goal && c.goal.intent && ['incident', 'knockout'].includes(c.goal.intent.type)) clearCrewGoal(c);
        } else if (c.goal) {
          steerChase(s, c, chaseSpot(s, inc));
        } else if (c.state === 'idle' && chaseSpot(s, inc).riding) {
          // the followed target boarded an elevator: meet it at its exit floor
          const spot = chaseSpot(s, inc);
          if (spot.floor !== c.floor || Math.abs(spot.x - c.x) > 18) {
            c.goal = { floor: spot.floor, x: spot.x, intent: { type: 'incident', id: inc.id } };
            routeCrew(s, c);
          }
        } else if (c.state === 'idle' && inc.floor === c.floor && Math.abs(inc.x - c.x) > 10) {
          c.goal = { floor: inc.floor, x: inc.x, intent: { type: 'incident', id: inc.id } };
          c.state = 'walk';
          c.wx = inc.x;
        }
      }
      if (c.goal?.intent?.type === 'knockoutPerson') {
        const target = scorecarderTarget(s, c.goal.intent.id);
        if (!target || (c.survivalInstinct && target.floor === C.MIN_FLOOR)) {
          clearCrewGoal(c);
          emit(s, 'info', 'Scorecarder is no longer available for knockout.');
        } else steerChase(s, c, chaseSpot(s, target));
      }
      const healIntent = c.goal?.intent && (c.goal.intent.type === 'heal' ||
        (c.goal.intent.type === 'use' && (c.goal.intent.crew !== undefined || c.goal.intent.person !== undefined))) ? c.goal.intent : null;
      const patient = healIntent && (healIntent.person !== undefined ? s.people : s.crew)
        .find((k) => k.id === (healIntent.person ?? healIntent.crew));
      if (healIntent && c.item?.type === 'bugspray') {
        if (!patient || !patient.ghostRoaches) {
          clearCrewGoal(c);
          emit(s, 'info', 'The infested person is no longer available for Bug Spray.');
          continue;
        }
        if (!['riding', 'stairs', 'waitLift'].includes(c.state) &&
            patient.floor === c.floor && Math.abs(patient.x - c.x) <= 24) {
          applyItem(s, c, healIntent);
          clearCrewGoal(c);
          continue;
        }
      }
      if (patient && patient !== c && (chaseSpot(s, patient).riding || patient.floor !== c.goal.floor ||
          (c.state === 'idle' && Math.abs(patient.x - c.x) > 20))) {
        const spot = chaseSpot(s, patient);
        steerChase(s, c, spot.riding ? spot : { ...spot, x: spot.x + 6 });
      }
      if (c.goal?.intent?.type === 'calmNpc') {
        const target = calmingTarget(s, c.goal.intent);
        if (!target) {
          clearCrewGoal(c);
          emit(s, 'info', 'The calming target is no longer available.');
        } else {
          c.goal.floor = target.floor;
          c.goal.x = target.x;
          if (c.state === 'walk' && c.floor === target.floor) c.wx = target.x;
          else if (!['riding', 'stairs'].includes(c.state)) routeCrew(s, c);
        }
      }
      const catchIntent = c.goal && c.goal.intent && c.goal.intent.type === 'catchAnimal' ? c.goal.intent : null;
      if (catchIntent) {
        const animal = s.people.find((p) => p.id === catchIntent.person && C.PERSON_KINDS[p.kind]?.animal && !p.blastDead);
        if (!animal) {
          clearCrewGoal(c);
          c.follow = null;
          emit(s, 'info', 'The animal is no longer here to catch.');
        } else if (c.state !== 'riding' && c.state !== 'stairs') {
          if (c.floor === animal.floor && Math.abs(c.x - animal.x) <= 18 && !(animal.blastKoT > 0) && !['riding', 'trapped', 'injured'].includes(animal.state)) {
            c.state = 'idle';
            c.task = 'catch:' + animal.id;
            catchIntent.progress = (catchIntent.progress || 0) + dt;
            if (catchIntent.progress >= T.animalCatchSeconds - 1e-7) {
              unlockAchievement(s, 'catch:' + animal.kind);
              emit(s, 'animalCaught', null, { animal: animal.kind, ...(animal.kind === 'dog' ? { breed: animal.breed } : {}),
                floor: animal.floor, x: animal.x, face: animal.face });
              s.people.splice(s.people.indexOf(animal), 1);
              positiveTask(s, 0);
              const xp = animalCatchXp(animal);
              awardCrewXp(s, c, xp);
              emit(s, 'good', c.name + ' caught ' + animal.name + ' and earned ' + xp + ' XP.');
              for (const worker of s.crew) {
                if (worker.task === 'catch:' + animal.id) worker.task = null;
                if (worker.goal && worker.goal.intent && worker.goal.intent.type === 'catchAnimal' &&
                    worker.goal.intent.person === animal.id) clearCrewGoal(worker);
              }
              c.patrolTimer = T.patrolPauseSeconds;
            }
          } else if (c.goal.floor !== chaseSpot(s, animal).floor || c.state === 'idle') {
            const spot = chaseSpot(s, animal);
            catchIntent.progress = 0;
            c.goal.floor = spot.floor;
            c.goal.x = spot.x;
            routeCrew(s, c);
          } else {
            catchIntent.progress = 0;
            c.goal.x = animal.x;
            if (c.state === 'walk' && c.floor === animal.floor) c.wx = animal.x;
          }
        } else catchIntent.progress = 0;
      }
      const speed = T.walkSpeed * C.ROLES[c.role].speed * (c.buff > 0 ? 1.5 : 1) * (c.fleeing ? 2 : 1) * 1.2 * crewSpeed(s, c);
      if (c.state === 'walk') {
        if (walk(c, c.wx, speed, dt, s)) {
          if (c.goal && c.floor !== c.goal.floor) {
            const se = elevById(s, c.liftId);
            if (c.via === 'lift' && se && usable(se) && !se.manualStop && !fireActive(s) &&
                !s.fireLockdown && !powerOut(s) && serves(se, c.floor) && serves(se, c.goal.floor)) {
              c.state = 'waitLift';
              c.liftFloor = c.floor;
              c.liftTarget = c.goal.floor;
              crewHallCall(se, c.floor);
            } else if (Math.abs(c.x - STAIRS_CX) < 1) {
              c.state = 'stairs';
              c.stairsT = 0;
            } else {
              c.via = 'stairs';
              c.wx = STAIRS_CX;
            }
          } else if (c.goal) {
            crewArrived(s, c);
          } else {
            c.state = 'idle';
          }
        }
      } else if (c.state === 'waitLift') {
        const se = elevById(s, c.liftId);
        if (!se || !usable(se) || se.manualStop || fireActive(s) || s.fireLockdown || powerOut(s)) {
          if (!c.goal) {
            c.state = 'idle';
            c.liftId = null;
            emit(s, 'alarm', 'That elevator cannot board here.');
            continue;
          }
          c.state = 'walk';
          c.via = 'stairs';
          c.liftId = null;
          c.liftFloor = null;
          c.liftTarget = null;
          c.wx = STAIRS_CX;
        } else crewHallCall(se, c.floor);
      } else if (c.state === 'riding') {
        // handled by elevator; when dropped off, state becomes 'walk'
        if (fireActive(s) && !s.fireLockdown) {
          const se = s.elevators.find((e) => e.riders.includes(c.id));
          if (se && !se.broken && !se.falling && !se.possessed && !powerOut(s)) {
            const safe = se.floors.filter((f) => !s.incidents.some((inc) => inc.type === 'fire' && inc.floor === f));
            if (safe.length) {
              const target = safe.reduce((best, f) => Math.abs(f - se.pos) < Math.abs(best - se.pos) ? f : best);
              c.liftTarget = target;
              addStop(se, target);
              if (se.phase === 'moving') {
                se.dir = Math.sign(target - se.pos);
                if (!se.dir) se.phase = 'idle';
              }
              if (se.manualStop) {
                se.manualStop = false;
                if (se.doorT > 0) se.phase = 'closing';
                else if (Math.abs(se.pos - Math.round(se.pos)) > 1e-6) {
                  se.dir = Math.sign(target - se.pos);
                  se.phase = 'moving';
                }
              }
            }
          }
        } else if (c.goal && c.goal.floor !== c.liftTarget) {
          const se = s.elevators.find((e) => e.riders.includes(c.id));
          if (se) {
            const target = serves(se, c.goal.floor) ? c.goal.floor :
              se.floors.reduce((best, f) => Math.abs(f - c.goal.floor) < Math.abs(best - c.goal.floor) ? f : best, se.floors[0]);
            c.liftTarget = target;
            addStop(se, target);
          }
        }
      } else if (c.state === 'stairs') {
        if (!c.goal) {
          c.state = 'idle';
          continue;
        }
        c.stairsT += dt * (c.buff > 0 ? 1.5 : 1) * (c.fleeing ? 2 : 1) * crewSpeed(s, c) *
          (c.role === 'security' ? C.ROLES.security.speed : 1);
        if (c.stairsT >= T.stairsSecondsPerFloor) {
          c.stairsT = 0;
          c.floor += Math.sign(c.goal.floor - c.floor);
        }
        if (c.floor === c.goal.floor) {
          c.state = 'walk';
          c.wx = c.goal.x;
        }
      } else if (c.state === 'walk' && !c.goal) {
        c.state = 'idle';
      }
    }
    // medics heal hurt crew mates standing next to them
    for (const m of s.crew) {
      if (m.role !== 'medic' || m.state !== 'idle' || m.exhausted || m.awaitingOrders ||
          m.fireRollT > 0 || m.burning && fireHeroLevel(m) < 4) continue;
      for (const k of s.crew) {
        if (k === m || k.burning || k.floor !== m.floor || Math.abs(k.x - m.x) > 24 || k.hp >= crewMax(k)) continue;
        if (k.state === 'dead' || k.state === 'hidden' || k.state === 'down' || k.state === 'hospital' || k.state === 'sleeping' || k.state === 'riding') continue;
        k.hp = Math.min(crewMax(k), k.hp + 15 * dt * crewWork(s, m));
        if (k.hp === crewMax(k)) {
          awardCrewXp(s, m);
          clearHealingAssignments(s, k);
        }
        else m.task = 'heal:' + k.id;
      }
    }
    // Technicians maintain stopped elevators they stand next to.
    for (const c of s.crew) {
      if (c.role !== 'technician' || c.state !== 'idle' || c.exhausted || c.awaitingOrders ||
          c.fireRollT > 0 || c.burning && fireHeroLevel(c) < 4) continue;
      for (const e of s.elevators) {
        if (e.falling || e.possessed || e.broken || ['clean', 'tuning', 'pest'].includes(e.autoReturn)) continue;
        if (Math.abs(c.x - doorX(e.idx)) > 14) continue;
        if (Math.abs(e.pos - c.floor) > 0.05 || e.phase !== 'idle' || e.riders.length) continue;
        const limit = durabilityCap(s);
        const hot = e.temperature > 30;
        if (hot && !s.incidents.some((inc) => inc.type === 'fire' && inc.floor === c.floor)) {
          e.temperature = Math.max(21, e.temperature - 2 * dt * crewWork(s, c));
        }
        if (minPart(e) >= limit - 0.1 && e.temperature <= 30) {
          if (e.autoReturn === 'maint') {
            emit(s, 'good', '🔧 Elevator ' + e.id + ' serviced to the current durability ceiling.');
          }
          clearElevatorAssignments(s, e, 'maint');
          continue;
        }
        if (minPart(e) >= limit - 0.1) {
          e.held = true;
          c.task = 'maint:' + e.id;
          break;
        }
        const pts = Math.min(T.repairRate * dt * crewWork(s, c), limit - minPart(e));
        const cost = pts * T.repairCostPerPoint * priceFactor(s);
        if (s.money < cost) {
          if (!c.noMoneyWarned) emit(s, 'alarm', '💸 No money for spare parts!');
          c.noMoneyWarned = true;
          continue;
        }
        c.noMoneyWarned = false;
        // fix the weakest part first
        let weakest = C.PARTS[0];
        C.PARTS.forEach((p) => {
          if (e.parts[p] < e.parts[weakest]) weakest = p;
        });
        e.parts[weakest] = Math.min(limit, e.parts[weakest] + pts);
        s.money -= cost;
        const complete = C.PARTS.every((p) => e.parts[p] >= limit - 0.1) && e.temperature <= 30;
        if (complete) {
          positiveTask(s, 0);
          awardCrewXp(s, c);
        }
        if (e.autoReturn === 'maint' && complete) {
          emit(s, 'good', '🔧 Elevator ' + e.id + ' fully serviced and back in operation.');
        }
        if (complete) clearElevatorAssignments(s, e, 'maint');
        e.held = true;
        if (!complete) c.task = 'maint:' + e.id;
        break;
      }
    }
    // Janitors scrub stopped cabs they stand next to.
    for (const c of s.crew) {
      if (c.role !== 'janitor' || c.state !== 'idle' || c.exhausted || c.task || c.awaitingOrders ||
          c.fireRollT > 0 || c.burning && fireHeroLevel(c) < 4 ||
          ['restockDispenser', 'litter'].includes(c.goal?.intent?.type)) continue;
      for (const e of s.elevators) {
        if (e.falling || e.possessed || e.broken || ['maint', 'tuning', 'pest'].includes(e.autoReturn) || !(e.dirt > 0 || e.soiled)) continue;
        if (Math.abs(c.x - doorX(e.idx)) > 14) continue;
        if (Math.abs(e.pos - c.floor) > 0.05 || e.phase !== 'idle' || e.riders.length) continue;
        e.dirt = Math.max(0, e.dirt - T.cleanRate * dt * crewWork(s, c));
        if (e.dirt <= 0) {
          e.soiled = null;
          positiveTask(s, 3);
          awardCrewXp(s, c);
        }
        if (e.dirt <= 0 && e.autoReturn === 'clean') {
          emit(s, 'good', '✨ Elevator ' + e.id + ' sparkles again and is back in operation.');
          emit(s, 'sfx', null, { sfx: 'resolve' });
        }
        if (e.dirt <= 0) clearElevatorAssignments(s, e, 'clean');
        e.held = true;
        if (e.dirt > 0) c.task = 'clean:' + e.id;
        break;
      }
    }
  }

  // Plain "go there" order from a right click on the map.
  function moveCrewTo(s, crewId, floor, x) {
    const c = s.crew.find((person) => person.id === crewId);
    if (!c || s.over || s.won || s.dayEnded || !Number.isFinite(floor) || !Number.isFinite(x)) return false;
    if (c.state === 'hidden') return false;
    if (c.survivalInstinct && Math.round(floor) <= C.MIN_FLOOR) {
      emit(s, 'info', 'Survival Instinct: ' + c.name + ' avoids B2.');
      return false;
    }
    releaseCrewService(s, c, c.task);
    c.follow = null;
    const result = commandCrew(s, c.id, floor, x, null);
    if (result) c.goalQueue = [];
    return result;
  }

  function setCrewPatrol(s, crewId, enabled) {
    const c = s.crew.find((person) => person.id === crewId);
    if (!c || typeof enabled !== 'boolean') return { ok: false, msg: 'Select a staff member.' };
    if (enabled && c.role !== 'security' && (!s.upgrades.patrol || c.level < 3)) return { ok: false, msg: 'Buy Crew Auto-Patrol and select level-3+ staff first.' };
    if (enabled && (c.hp <= 0 || c.exhausted || ['dead', 'down', 'hidden', 'hospital', 'sleeping'].includes(c.state))) {
      return { ok: false, msg: 'Only active staff can start patrol.' };
    }
    c.patrol = enabled;
    if (enabled) c.awaitingOrders = false;
    c.patrolTimer = 0;
    if (!enabled && ((c.goal && ['patrol', 'social'].includes(c.goal.intent && c.goal.intent.type)) || c.state === 'chatting')) {
      commandCrew(s, c.id, c.floor, c.x);
    }
    return { ok: true, msg: c.name + (enabled ? ' is on auto-patrol. Manual orders still take priority.' : ' has stopped auto-patrol.') };
  }

  function setAnimalWatch(s, crewId, enabled) {
    const c = s.crew.find((person) => person.id === crewId);
    if (!c || c.role !== 'janitor' || typeof enabled !== 'boolean') return { ok: false, msg: 'Select a janitor.' };
    if (enabled && (!s.upgrades.cctv || !s.upgrades.animalWatch)) return { ok: false, msg: 'Buy CCTV Cameras and Animal Watch first.' };
    if (enabled && (s.over || s.won || s.dayEnded || c.hp <= 0 || c.exhausted ||
      ['dead', 'down', 'hidden', 'hospital', 'sleeping'].includes(c.state))) {
      return { ok: false, msg: 'Only an active janitor can start Animal Watch.' };
    }
    c.animalWatch = enabled;
    if (!enabled && c.goal && c.goal.intent && c.goal.intent.type === 'catchAnimal' && c.goal.intent.automatic) {
      commandCrew(s, c.id, c.floor, c.x);
    }
    return { ok: true, msg: c.name + (enabled ? ' is watching for loose animals. Manual orders still take priority.' : ' stopped watching for loose animals.') };
  }

  function updateAnimalWatch(s) {
    if (!s.upgrades.cctv || !s.upgrades.animalWatch) return;
    for (const c of s.crew) {
      if (c.role !== 'janitor' || !c.animalWatch || c.awaitingOrders || c.hp <= 0 || c.exhausted ||
          !['idle', 'walk', 'chatting'].includes(c.state) || c.task) continue;
      if (c.follow && s.incidents.some((inc) => inc.id === c.follow)) continue;
      const intent = c.goal && c.goal.intent;
      if (c.goal && (!intent || !['patrol', 'social'].includes(intent.type))) continue;
      const animals = s.people.filter((p) => C.PERSON_KINDS[p.kind]?.animal && !p.blastDead && !(p.blastKoT > 0) &&
        !p.abandoned && !['riding', 'trapped', 'injured'].includes(p.state) &&
        !s.crew.some((other) => other.goal && other.goal.intent &&
          other.goal.intent.type === 'catchAnimal' && other.goal.intent.person === p.id));
      animals.sort((a, b) => (Math.abs(c.floor - a.floor) * C.FLOOR_H + Math.abs(c.x - a.x)) -
        (Math.abs(c.floor - b.floor) * C.FLOOR_H + Math.abs(c.x - b.x)));
      const animal = animals[0];
      if (animal) commandCrew(s, c.id, animal.floor, animal.x, { type: 'catchAnimal', person: animal.id, progress: 0, automatic: true });
    }
  }

  const FLOOR_CARE_TYPES = ['mess', 'toiletjam', 'injury', 'cat', 'malfunction', 'dispenserfault', 'overheat', 'lightsout'];

  function setFloorCare(s, crewId, floor) {
    const c = s.crew.find((person) => person.id === crewId);
    if (!c) return { ok: false, msg: 'Select a staff member.' };
    if (floor === null) {
      c.careFloor = null;
      return { ok: true, msg: c.name + ' stopped floor care.' };
    }
    if (!s.upgrades.floorCare) return { ok: false, msg: 'Buy Floor Care first.' };
    if (!Number.isInteger(floor) || floor < C.MIN_FLOOR || floor >= C.FLOORS || floor === C.STAFF_HIDEOUT_FLOOR) {
      return { ok: false, msg: 'Choose a floor to look after.' };
    }
    if (c.survivalInstinct && floor === C.MIN_FLOOR) return { ok: false, msg: 'Survival Instinct avoids B2.' };
    if (s.over || s.won || s.dayEnded || c.hp <= 0 || c.exhausted ||
      ['dead', 'down', 'hidden', 'hospital', 'sleeping'].includes(c.state)) {
      return { ok: false, msg: 'Only active staff can take care of a floor.' };
    }
    c.careFloor = floor;
    c.patrol = false;
    c.awaitingOrders = false;
    c.patrolTimer = 0;
    return { ok: true, msg: c.name + ' will look after floor ' + floorLabel(floor) + '. Manual orders still take priority.' };
  }

  function updatePestExperts(s) {
    for (const e of s.elevators) {
      if (e.autoReturn !== 'pest') continue;
      const owner = s.crew.find((c) => c.goal?.intent?.type === 'pestTreat' && c.goal.intent.elev === e.id &&
        c.hp > 0 && !c.exhausted && !c.fleeing && !c.terror && !c.burning);
      if (!owner || e.broken || e.possessed || e.falling || !s.incidents.some((inc) => inc.id === owner.goal.intent.id)) {
        e.autoReturn = false;
        e.oos = false;
        e.summon = null;
        if (owner) {
          clearCrewGoal(owner);
          emit(s, 'alarm', owner.name + ' stopped pest treatment because the elevator or infestation is unavailable.');
        }
      }
    }
    for (const c of s.crew) {
      const job = c.goal?.intent;
      if (job?.type === 'pestSupply' && !s.incidents.some((inc) => inc.id === job.id)) {
        clearCrewGoal(c);
        continue;
      }
      if (job?.type === 'pestTreat') {
        const target = s.incidents.find((inc) => inc.id === job.id);
        const cab = job.elev && elevById(s, job.elev);
        if (!target || !c.item || job.elev && (!cab || cab.autoReturn !== 'pest')) {
          clearCrewGoal(c);
          continue;
        }
        if (c.state === 'idle' && c.floor === c.goal.floor && Math.abs(c.x - c.goal.x) <= 2 &&
            !s.incidents.some((fire) => fire.type === 'fire' && fire.floor === c.floor) &&
            (!cab || !s.fireLockdown && !powerOut(s) && Math.abs(cab.pos - c.floor) < 0.05 &&
              cab.phase === 'idle' && !cab.riders.length)) {
          applyItem(s, c, { inc: target.id });
          clearCrewGoal(c);
        }
        continue;
      }
      if (!(c.bugExpert || c.ratExpert) || c.hp <= 0 || c.stamina <= 0 || c.exhausted || c.fleeing ||
          c.terror || c.burning || c.awaitingOrders || c.autoRecovery || heldHostage(s, c.id) ||
          c.state !== 'idle' || c.goal || c.task || c.follow || c.patrol || c.careFloor !== null) continue;
      const targets = s.incidents.filter((inc) => {
        const field = inc.type === 'roaches' ? 'bugExpert' : inc.type === 'ratinfestation' ? 'ratExpert' : null;
        const item = field === 'bugExpert' ? 'bugspray' : 'rattrap';
        const cab = inc.elev && elevById(s, inc.elev);
        return field && c[field] && (!c.item || c.item.type === item) &&
          (!inc.elev || c[field] >= 3 && !s.fireLockdown && !powerOut(s) && cab && !cab.oos && !cab.autoReturn && !cab.riders.length &&
            !cab.broken && !cab.possessed && !cab.falling && !cab.manualStop && !cab.held) &&
          (!c.survivalInstinct || inc.floor !== C.MIN_FLOOR) &&
          !s.incidents.some((fire) => fire.type === 'fire' && fire.floor === inc.floor) &&
          !s.crew.some((other) => other !== c && ['pestTreat', 'pestSupply'].includes(other.goal?.intent?.type) && other.goal.intent.id === inc.id);
      }).sort((a, b) => Math.abs(c.floor - a.floor) * C.FLOOR_H + Math.abs(c.x - a.x) -
        Math.abs(c.floor - b.floor) * C.FLOOR_H - Math.abs(c.x - b.x));
      const target = targets[0];
      if (!target) continue;
      const item = target.type === 'roaches' ? 'bugspray' : 'rattrap';
      if (!c.item) {
        const supply = s.dispensers.map((d, index) => ({ d, index })).filter(({ d }) =>
          !d.broken && d.stock[item] > 0 && d.cooldown <= 0 && s.money >= price(s, C.ITEMS[item].price) &&
          (!c.survivalInstinct || d.floor !== C.MIN_FLOOR) &&
          !s.incidents.some((fire) => fire.type === 'fire' && fire.floor === d.floor))
          .sort((a, b) => Math.abs(c.floor - a.d.floor) * C.FLOOR_H + Math.abs(c.x - a.d.x) -
            Math.abs(c.floor - b.d.floor) * C.FLOOR_H - Math.abs(c.x - b.d.x))[0];
        if (!supply) {
          if (!c.pestUnavailable) emit(s, 'alarm', c.name + ' cannot find an available, affordable ' + C.ITEMS[item].name + '.');
          c.pestUnavailable = true;
          continue;
        }
        delete c.pestUnavailable;
        commandCrew(s, c.id, supply.d.floor, supply.d.x, { type: 'pestSupply', id: target.id, index: supply.index, item });
      } else {
        const cab = target.elev && elevById(s, target.elev);
        const floor = cab ? cab.floors.filter((f) => !c.survivalInstinct || f !== C.MIN_FLOOR)
          .reduce((best, f) => Math.abs(f - c.floor) < Math.abs(best - c.floor) ? f : best) : target.floor;
        const x = cab ? doorX(cab.idx) : target.x;
        if (cab) {
          setOutOfService(s, cab.idx, true);
          cab.autoReturn = 'pest';
          cab.summon = floor;
        }
        if (!commandCrew(s, c.id, floor, x, { type: 'pestTreat', id: target.id, elev: target.elev || null }) && cab) {
          cab.autoReturn = false;
          setOutOfService(s, cab.idx, false);
        }
      }
    }
  }

  function updateFloorCare(s) {
    if (!s.upgrades.floorCare) return;
    for (const c of s.crew) {
      if (c.careFloor === null || c.careFloor === undefined || c.awaitingOrders || c.autoRecovery || c.hp <= 0 || c.exhausted ||
          (c.role === 'security' && c.terrified > 0) || !['idle', 'walk', 'chatting'].includes(c.state) || c.task) continue;
      if (c.follow && s.incidents.some((inc) => inc.id === c.follow)) continue;
      const intent = c.goal && c.goal.intent;
      if (c.goal && (!intent || !['patrol', 'social'].includes(intent.type))) continue;
      const jobs = s.incidents.filter((inc) => Math.round(inc.floor) === c.careFloor &&
        (FLOOR_CARE_TYPES.includes(inc.type) || (c.role === 'security' && SECURITY_TARGETS.includes(inc.type))) &&
        canHelp(c, inc) && !(inc.type === 'injury' && inc.stabilized) &&
        !s.crew.some((other) => other !== c && ((other.goal && other.goal.intent && other.goal.intent.id === inc.id) || other.follow === inc.id)));
      jobs.sort((a, b) => Math.abs(c.x - a.x) - Math.abs(c.x - b.x));
      if (jobs.length) {
        commandCrew(s, c.id, jobs[0].floor, jobs[0].x, { type: 'incident', id: jobs[0].id });
      } else if (Math.round(c.floor) !== c.careFloor && (!c.goal || c.goal.floor !== c.careFloor)) {
        commandCrew(s, c.id, c.careFloor, wingX(s), { type: 'patrol' });
      }
    }
  }

  function setLootLust(s, crewId, enabled) {
    const c = s.crew.find((person) => person.id === crewId);
    if (!c || c.role !== 'manager' || typeof enabled !== 'boolean') return { ok: false, msg: 'Select a manager.' };
    if (!c.lootLust) return { ok: false, msg: 'Buy Loot Lust training first.' };
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Loot Lust can only be changed during an active shift.' };
    if (enabled && (c.hp <= 0 || c.exhausted || ['dead', 'down', 'hidden', 'hospital', 'sleeping'].includes(c.state))) {
      return { ok: false, msg: 'Only an active manager can start Loot Lust.' };
    }
    c.lootLustOn = enabled;
    if (enabled) c.awaitingOrders = false;
    else {
      if (c.autoRecovery?.resume?.intent?.lootLust) c.autoRecovery.resume = null;
      if (c.goal?.intent?.lootLust) {
        if (c.state === 'riding') commandCrew(s, c.id, c.liftTarget, c.x);
        else clearCrewGoal(c);
      }
    }
    return { ok: true, msg: c.name + (enabled ? ' is seeking loot. Manual orders still take priority.' : ' stopped seeking loot.') };
  }

  function updateLootLust(s) {
    for (const c of s.crew) {
      const intent = c.goal?.intent;
      if (intent?.lootLust && !['riding', 'stairs'].includes(c.state)) {
        const available = intent.type === 'collectTip' ? s.cashTips.some((tip) => tip.id === intent.id) :
          intent.type === 'openGift' ? s.reindeerGifts.some((gift) => gift.id === intent.id) :
          intent.type === 'collectCelebrityBag' ? s.celebrityBags.some((bag) => bag.id === intent.id) :
          intent.type === 'openTreeGift' && s.furniture[intent.index]?.kind === 'present' &&
            !s.furniture[intent.index].stolen && !s.furniture[intent.index].flight;
        if (!available) clearCrewGoal(c);
      }
      if (c.role !== 'manager' || !c.lootLust || c.lootLustOn === false || c.awaitingOrders || c.autoRecovery || c.fleeing ||
          c.hp <= 0 || c.stamina <= 0 || c.exhausted || c.terrified > 0 || c.state !== 'idle' ||
          c.goal || c.task || c.follow || c.patrol || c.careFloor !== null) continue;
      const targets = [
        ...s.cashTips.map((tip) => ({ ...tip, intent: { type: 'collectTip', id: tip.id } })),
        ...s.reindeerGifts.map((gift) => ({ ...gift, intent: { type: 'openGift', id: gift.id } })),
        ...s.celebrityBags.map((bag) => ({ ...bag, intent: { type: 'collectCelebrityBag', id: bag.id } })),
        ...s.furniture.flatMap((gift, index) => gift.kind === 'present' && !gift.stolen && !gift.flight ?
          [{ floor: gift.floor, x: gift.x, intent: { type: 'openTreeGift', index } }] : []),
      ].filter((target) => !c.survivalInstinct || target.floor !== C.MIN_FLOOR);
      targets.sort((a, b) => Math.abs(c.floor - a.floor) * C.FLOOR_H + Math.abs(c.x - a.x) -
        Math.abs(c.floor - b.floor) * C.FLOOR_H - Math.abs(c.x - b.x));
      if (targets.length) commandCrew(s, c.id, targets[0].floor, targets[0].x, { ...targets[0].intent, lootLust: true });
    }
  }

  function updatePatrol(s, dt) {
    for (const c of s.crew) {
      const security = c.role === 'security';
      if ((!security && (!s.upgrades.patrol || c.level < 3)) || !c.patrol || c.awaitingOrders || c.autoRecovery ||
          c.hp <= 0 || c.exhausted || (security && c.terrified > 0) || !['idle', 'walk', 'chatting'].includes(c.state)) continue;
      if (c.follow && s.incidents.some((inc) => inc.id === c.follow && canHelp(c, inc) && !inc.stabilized)) continue;
      const intent = c.goal && c.goal.intent;
      if (c.goal && (!intent || !['patrol', 'social'].includes(intent.type))) continue;
      if (c.task && (typeof c.task !== 'number' || s.incidents.some((inc) => inc.id === c.task && canHelp(c, inc) && !inc.stabilized))) continue;
      const incidents = s.incidents.filter((inc) => (security && s.upgrades.cctv || Math.abs(c.floor - inc.floor) <= 1) && canHelp(c, inc) &&
        !(inc.type === 'injury' && inc.stabilized) && !s.crew.some((other) => other !== c &&
          ((other.goal && other.goal.intent && other.goal.intent.id === inc.id) || other.follow === inc.id)));
      incidents.sort((a, b) => Math.abs(c.floor - a.floor) * C.FLOOR_H + Math.abs(c.x - a.x) -
        Math.abs(c.floor - b.floor) * C.FLOOR_H - Math.abs(c.x - b.x));
      if (incidents.length) {
        const inc = incidents[0];
        commandCrew(s, c.id, inc.floor, inc.x, { type: 'incident', id: inc.id });
        continue;
      }
      if (c.goal || c.state === 'chatting') continue;
      c.patrolTimer = Math.max(0, c.patrolTimer - dt);
      if (c.patrolTimer > 0) continue;
      const seat = !security && loungeSafe(s, c.floor) && freeLoungeSeat(s, c.floor);
      if (seat && rnd(s) < 0.3) {
        commandCrew(s, c.id, seat.floor, seat.x, { type: 'social', seat });
      } else {
        const floor = clamp(c.floor + pick(s, [-1, 0, 1]), 0, C.FLOORS - 1);
        commandCrew(s, c.id, floor === C.STAFF_HIDEOUT_FLOOR ? c.floor : floor, wingX(s), { type: 'patrol' });
      }
    }
  }

  // ---------- player actions ----------
  function renameElevator(s, idx, name) {
    const e = s.elevators[idx];
    if (!e || typeof name !== 'string') return { ok: false, msg: 'Select an elevator and enter a name.' };
    name = name.trim();
    if (!name || name.length > 24 || /[\u0000-\u001f\u007f]/.test(name)) {
      return { ok: false, msg: 'Elevator names must contain 1–24 characters, without control characters.' };
    }
    e.name = name;
    e.customName = true;
    return { ok: true, msg: 'Elevator ' + e.id + ' renamed to ' + name + '.' };
  }

  function reinforcementPrice(s, e) {
    return price(s, T.elevatorReinforcementPrice * (e.reinforcement + 1));
  }

  function reinforceElevator(s, idx) {
    const e = s.elevators[idx];
    if (!s.dayEnded || s.over || s.won || !e) return { ok: false, msg: 'Reinforcement is available between shifts.' };
    if (e.reinforcement >= T.elevatorReinforcementMax) return { ok: false, msg: 'This elevator is fully reinforced.' };
    if (e.reinforcementDay === s.day) return { ok: false, msg: 'This elevator was already reinforced after this shift.' };
    const cost = reinforcementPrice(s, e);
    if (s.money < cost) return { ok: false, msg: 'Not enough money for reinforcement.' };
    s.money -= cost;
    e.reinforcement++;
    e.reinforcementDay = s.day;
    emit(s, 'good', '🔩 Elevator ' + e.id + ' reinforced to tier ' + e.reinforcement + '.');
    return { ok: true, msg: 'Elevator ' + e.id + ' reinforced.' };
  }

  function dispatchElevatorTechnician(s, idx) {
    const e = s.elevators[idx];
    if (!e || s.over || s.won) return { ok: false, msg: 'This elevator cannot be serviced now.' };
    if (e.falling) return { ok: false, msg: 'A falling elevator cannot be repaired.' };
    if (e.possessed) return { ok: false, msg: 'Clear the haunting before servicing this elevator.' };
    const trapped = s.incidents.some((inc) => inc.type === 'trapped' && inc.elev === e.id);
    if (trapped) return { ok: false, msg: 'Call the rescue team for trapped passengers before repairs.' };
    const incident = s.incidents.find((inc) => inc.type === 'malfunction' && inc.elev === e.id);
    if (e.broken && !incident) return { ok: false, msg: 'No repairable malfunction was found for this elevator.' };
    if (!e.broken && e.autoReturn) return { ok: false, msg: 'This elevator already has a service job.' };
    if (!e.broken && minPart(e) >= durabilityCap(s) - 0.1 && e.temperature <= 30) return { ok: false, msg: 'This elevator is already at its durability ceiling and is not overheated.' };
    if (incident && s.crew.some((c) => (c.goal && c.goal.intent && c.goal.intent.type === 'incident' && c.goal.intent.id === incident.id) || c.follow === incident.id || c.task === incident.id)) {
      return { ok: false, msg: 'A crew member is already responding to this malfunction.' };
    }

    const floor = incident ? incident.floor : e.floors.reduce((best, f) => Math.abs(f - e.pos) < Math.abs(best - e.pos) ? f : best);
    const x = doorX(e.idx);
    const candidates = s.crew.filter((c) => c.role === 'technician' && c.state === 'idle' && !c.exhausted && !c.goal && !c.task &&
      !(c.follow && s.incidents.some((inc) => inc.id === c.follow)));
    candidates.sort((a, b) => (Math.abs(a.floor - floor) * C.FLOOR_H + Math.abs(a.x - x)) -
      (Math.abs(b.floor - floor) * C.FLOOR_H + Math.abs(b.x - x)));
    const c = candidates[0];
    if (!c) return { ok: false, msg: 'No available technician. Release or hire one first.' };
    const intent = incident ? { type: 'incident', id: incident.id } : { type: 'maint', elev: e.id };
    if (!performAction(s, c.id, { floor, x, intent })) return { ok: false, msg: 'Unable to dispatch the technician.' };
    return { ok: true, crew: c.id, msg: c.name + ' dispatched to ' + (incident ? 'repair' : 'maintain') + ' elevator ' + e.id + '.' };
  }

  function dispatchElevatorJanitor(s, idx) {
    const e = s.elevators[idx];
    if (!e || s.over || s.won || s.dayEnded) return { ok: false, msg: 'This elevator cannot be cleaned now.' };
    if (e.falling || e.broken || e.possessed || s.fireLockdown) return { ok: false, msg: 'Repair the elevator and clear any fire lockdown or haunting before cleaning.' };
    if (e.autoReturn) return { ok: false, msg: 'This elevator already has a service job.' };
    if (!(e.dirt > 0) && !e.soiled) return { ok: false, msg: 'This elevator is already clean.' };
    const floor = e.floors.reduce((best, f) => Math.abs(f - e.pos) < Math.abs(best - e.pos) ? f : best);
    const x = doorX(e.idx);
    const candidates = s.crew.filter((c) => c.role === 'janitor' && c.state === 'idle' && !c.exhausted && !c.goal && !c.task &&
      !(c.follow && s.incidents.some((inc) => inc.id === c.follow)));
    candidates.sort((a, b) => (Math.abs(a.floor - floor) * C.FLOOR_H + Math.abs(a.x - x)) -
      (Math.abs(b.floor - floor) * C.FLOOR_H + Math.abs(b.x - x)));
    const c = candidates[0];
    if (!c) return { ok: false, msg: 'No available janitor. Release or hire one first.' };
    if (!performAction(s, c.id, { floor, x, intent: { type: 'clean', elev: e.id } })) return { ok: false, msg: 'Unable to dispatch the janitor.' };
    return { ok: true, crew: c.id, msg: c.name + ' dispatched to clean elevator ' + e.id + '.' };
  }

  function setOutOfService(s, idx, oos) {
    const e = s.elevators[idx];
    if (!e || e.falling || !oos && ['tuning', 'pest'].includes(e.autoReturn)) return false;
    e.oos = !!oos;
    if (e.oos) {
      const keep = [];
      e.riders.forEach((id) => {
        const a = getAgent(s, id);
        if (a && a.leg !== undefined && a.leg !== null) keep.push(a.leg);
        if (a?.lift?.phase === 'riding') keep.push(a.lift.leg);
        if (a && (a.role || isResponder(a)) && a.liftTarget !== null) keep.push(a.liftTarget);
      });
      e.stops = e.stops.filter((f) => keep.indexOf(f) !== -1);
      s.people.forEach((p) => {
        if (p.elev === e.id && (p.state === 'waiting' || p.state === 'walkIn')) p.replan = 0;
      });
      if (e.service) {
        s.crew.forEach((c) => {
          if (c.state === 'waitLift') {
            c.state = 'walk';
            c.via = 'stairs';
            c.wx = STAIRS_CX;
          }
        });
      }
    } else {
      e.summon = null;
      e.autoReturn = false;
    }
    return true;
  }

  function summon(s, idx, floor) {
    const e = s.elevators[idx];
    if (!e || !e.oos || ['tuning', 'pest'].includes(e.autoReturn) || !serves(e, floor)) return false;
    e.summon = floor;
    return true;
  }

  function maxCrewPerRole(s) {
    return C.MAX_PER_ROLE + ['staffing', 'staffing2', 'staffing3'].filter((key) => s.upgrades[key]).length;
  }

  function hireAvailability(s, role) {
    const basePrice = C.HIRE_PRICE[role];
    if (!basePrice) return { ok: false, msg: 'Cannot hire that' };
    if (s.over || s.won) return { ok: false, msg: 'Hiring is unavailable after the game ends.' };
    if (role === 'security' && (s.day < C.UPGRADES.securityBooth.unlock || !s.upgrades.cctv || !s.upgrades.securityBooth)) {
      return { ok: false, msg: 'Security requires shift 3, CCTV Cameras and a Security Booth.' };
    }
    const cost = price(s, basePrice);
    if (s.crew.filter((c) => c.role === role).length >= maxCrewPerRole(s)) return { ok: false, msg: 'Max ' + maxCrewPerRole(s) + ' ' + role + 's' };
    if (s.money < cost) return { ok: false, msg: 'Not enough money' };
    return { ok: true, msg: 'Ready to hire.' };
  }

  function hire(s, role) {
    const available = hireAvailability(s, role);
    if (!available.ok) return available;
    const cost = price(s, C.HIRE_PRICE[role]);
    s.money -= cost;
    const gender = role === 'security' ? (rnd(s) < T.securityMaleChance ? 'm' : 'f') : undefined;
    const free = C.CREW_NAMES.filter((n) => s.usedNames.indexOf(n) === -1 && (!gender || genderOf(n) === gender));
    const name = free.length ? pick(s, free) : 'Worker #' + s.nextId;
    s.usedNames.push(name);
    const c = newCrew(s, role, name, gender);
    s.crew.push(c);
    return { ok: true, msg: name + ' the ' + C.ROLES[role].name.toLowerCase() + ' joined the crew!', crew: c };
  }

  function installElevatorModel(s, e, modelKey) {
    e.model = modelKey;
    e.oxygen = 100;
    e.temperature = 21;
    e.temperatureBoost = null;
    e.cabinHazardT = 0;
    e.abilities = [];
    e.cabinTitle = null;
    e.repairPart = 'motor';
    C.PARTS.forEach((p) => (e.parts[p] = durabilityCap(s)));
    if (e.broken) {
      const inc = s.incidents.find((i) => i.elev === e.id && (i.type === 'malfunction' || i.type === 'trapped'));
      if (inc) resolveIncident(s, inc, 'fixed by installing a new cabin');
      e.broken = false;
    }
    e.pos = Math.round(e.pos);
    e.phase = 'idle';
    e.doorT = 0;
  }

  function elevatorAchievementIds(e) {
    const ids = ['elevatorModel:' + e.model];
    if (e.abilities.length) {
      ids.push('elevatorRarity:special');
      ids.push('elevatorRarity:' + (e.abilities.length === 3 ? 'legendary' : e.abilities.length === 2 ? 'ultraRare' : 'rare'));
      for (const ability of e.abilities) ids.push('elevatorAbility:' + ability);
    }
    return ids;
  }

  function buyModel(s, modelKey, idx) {
    const m = C.MODELS[modelKey];
    const e = s.elevators[idx];
    if (!m || !e) return { ok: false, msg: 'Invalid' };
    if (m.unlock && s.day < m.unlock) return { ok: false, msg: m.name + ' unlocks on shift ' + m.unlock };
    if (e.falling) return { ok: false, msg: 'Too late...' };
    if (['tuning', 'pest'].includes(e.autoReturn)) return { ok: false, msg: 'This elevator is reserved for service.' };
    if (e.riders.length) return { ok: false, msg: 'Elevator ' + e.id + ' has people inside!' };
    if (e.possessed) return { ok: false, msg: 'Elevator ' + e.id + ' is possessed! Exorcise it first.' };
    if (e.model === modelKey) return { ok: false, msg: 'Already installed' };
    const cost = improvementPrice(s, m.price);
    if (s.money < cost) return { ok: false, msg: 'Not enough money' };
    s.money -= cost;
    installElevatorModel(s, e, modelKey);
    unlockAchievement(s, 'elevatorModel:' + modelKey);
    return { ok: true, msg: m.name + ' installed in elevator ' + e.id + '!' };
  }

  function tuneElevator(s, idx, kind) {
    const e = s.elevators[idx];
    if (!e || !Object.prototype.hasOwnProperty.call(C.TUNING_PRICES, kind)) return { ok: false, msg: 'Invalid tuning selection.' };
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Tuning is unavailable now.' };
    if (s.fireLockdown) return { ok: false, msg: 'Tuning is unavailable during a fire lockdown.' };
    if (e.falling || e.possessed || e.broken || e.riders.length || e.oos || e.autoReturn || e.held || e.manualStop) {
      return { ok: false, msg: 'The elevator must be empty, in service, repaired and unhaunted for tuning.' };
    }
    if (s.responders.some((r) => r.kind === 'elevatorTuning')) return { ok: false, msg: 'The tuning crew is already on site.' };
    if (e.tuning[kind] >= 3) return { ok: false, msg: 'This tuning is already at maximum tier.' };
    const cost = improvementPrice(s, C.TUNING_PRICES[kind] * (e.tuning[kind] + 1));
    if (s.money < cost) return { ok: false, msg: 'Not enough money.' };
    s.money -= cost;
    setOutOfService(s, idx, true);
    e.autoReturn = 'tuning';
    e.summon = 0;
    const r = { id: s.nextId++, kind: 'elevatorTuning', cleanerRole: 'cab', cleanTarget: e.id, tuningKind: kind,
      tuningCost: cost,
      inc: null, phase: 'arriving', t: C.SERVICES.cleaning.delay, floor: C.MIN_FLOOR, x: 0,
      work: 0, state: 'idle', goal: null, liftId: null, liftTarget: null, stairsT: 0, stairsDir: 0, waitT: 0 };
    r.x = responderVehicleX(r);
    s.responders.push(r);
    emit(s, 'info', 'The elevator tuning crew is on its way to elevator ' + e.id + '. The cabin is reserved and heading to the lobby.');
    emit(s, 'sfx', null, { sfx: 'phone' });
    return { ok: true, msg: 'Elevator tuning crew dispatched to ' + e.id + '. Service starts at the lobby and takes 4 seconds.' };
  }

  function buyMysteryElevator(s, idx, repairPart) {
    const e = s.elevators[idx];
    if (!e || !C.PARTS.includes(repairPart)) return { ok: false, msg: 'Select an elevator and a repair part.' };
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'The mystery seller is unavailable now.' };
    if (['tuning', 'pest'].includes(e.autoReturn)) return { ok: false, msg: 'This elevator is reserved for service.' };
    if (e.falling || e.possessed || e.riders.length) return { ok: false, msg: 'The elevator must be empty and safe to replace.' };
    const cost = improvementPrice(s, C.MYSTERY_PRICE);
    if (s.money < cost) return { ok: false, msg: 'Not enough money.' };
    const current = model(e);
    const nextBetter = Array.from({ length: 12 }, (_, i) => i + 1).find((tier) => {
      const candidate = C.MODELS['campaign' + tier];
      return candidate.speed > current.speed && candidate.wear < current.wear &&
        candidate.breaks < current.breaks && candidate.joy > current.joy;
    }) || 12;
    const tier = Math.min(12, Math.max(Math.floor(s.day / 3) + 1, nextBetter));
    s.money -= cost;
    installElevatorModel(s, e, 'campaign' + tier);
    const roll = rnd(s);
    const count = roll < 0.05 ? 3 : roll < 0.25 ? 2 : 1;
    const pool = (count === 1 ? C.RARE_CABIN_ABILITIES :
      C.CABIN_ABILITIES.filter((ability) => count === 3 || ability !== 'unbreacable')).slice();
    for (let i = 0; i < count; i++) e.abilities.push(pool.splice(Math.floor(rnd(s) * pool.length), 1)[0]);
    e.cabinTitle = pick(s, C.MYSTERY_NAMES[count]);
    e.repairPart = repairPart;
    for (const id of elevatorAchievementIds(e)) unlockAchievement(s, id);
    const rarity = count === 3 ? 'Legendary' : count === 2 ? 'Ultra-rare' : 'Rare';
    return { ok: true, msg: rarity + ' ' + e.cabinTitle + ' installed in elevator ' + e.id + ': ' + e.abilities.join(', ') + '.' };
  }

  function buyUpgrade(s, key, crewId) {
    const u = C.UPGRADES[key];
    if (!u) return { ok: false, msg: 'Invalid' };
    if (['valeRolls', 'valeRocket', 'valeGrenades'].includes(key) && (!s.valeUnlocked || s.over || s.won || s.dayEnded))
      return { ok: false, msg: 'Marcus Vale training unlocks after his tower encounter.' };
    if (key === 'patrolSelfPreservation') return trainPatrolSelfPreservation(s, crewId);
    if (key === 'divineReset') return { ok: false, msg: 'The magic switch is already available on B1.' };
    if (key === 'vendingTraining') {
      const c = s.crew.find((member) => member.id === crewId);
      if (!c || c.role !== 'technician' || c.hp <= 0 || ['dead', 'hospital', 'down'].includes(c.state) || s.over || s.won || s.dayEnded) {
        return { ok: false, msg: 'Select a living technician during an active shift.' };
      }
      if (c.vendingTraining) return { ok: false, msg: 'Already owned' };
      const cost = improvementPrice(s, u.price);
      if (s.money < cost) return { ok: false, msg: 'Not enough money' };
      s.money -= cost;
      c.vendingTraining = true;
      unlockAchievement(s, 'upgrade:' + key);
      return { ok: true, msg: u.name + ' trained: ' + c.name + '.' };
    }
    if (key === 'fireInstinct') {
      const c = s.crew.find((member) => member.id === crewId);
      if (!c || c.hp <= 0 || ['dead', 'hospital', 'down'].includes(c.state) || s.over || s.won || s.dayEnded)
        return { ok: false, msg: 'Select a living staff member during an active shift.' };
      if (c.fireInstinct) return { ok: false, msg: 'Already owned' };
      const cost = improvementPrice(s, u.price);
      if (s.money < cost) return { ok: false, msg: 'Not enough money' };
      s.money -= cost;
      c.fireInstinct = true;
      unlockAchievement(s, 'upgrade:' + key);
      return { ok: true, msg: u.name + ' trained: ' + c.name + '.' };
    }
    if (/^(bugExpert|ratExpert)[1-3]$/.test(key)) {
      const c = s.crew.find((member) => member.id === crewId);
      if (!c || c.hp <= 0 || ['dead', 'hospital', 'down'].includes(c.state) || s.over || s.won || s.dayEnded) {
        return { ok: false, msg: 'Select a living staff member during an active shift.' };
      }
      const field = key.slice(0, -1);
      const tier = Number(key.slice(-1));
      if ((c[field] || 0) >= tier) return { ok: false, msg: 'Already owned' };
      if ((c[field] || 0) !== tier - 1) return { ok: false, msg: 'Train the previous tier first.' };
      const cost = improvementPrice(s, u.price);
      if (s.money < cost) return { ok: false, msg: 'Not enough money' };
      s.money -= cost;
      c[field] = tier;
      unlockAchievement(s, 'upgrade:' + key);
      return { ok: true, msg: u.name + ' trained: ' + c.name + '.' };
    }
    if (/^fireHero[1-4]$/.test(key)) {
      const c = s.crew.find((member) => member.id === crewId);
      if (!c || c.hp <= 0 || ['dead', 'hospital', 'down'].includes(c.state) || s.over || s.won || s.dayEnded) {
        return { ok: false, msg: 'Select a living staff member during an active shift.' };
      }
      const tier = Number(key.slice(-1));
      if (fireHeroLevel(c) >= tier) return { ok: false, msg: 'Already owned' };
      if (fireHeroLevel(c) !== tier - 1) return { ok: false, msg: 'Train the previous Fire Hero tier first.' };
      const cost = improvementPrice(s, u.price);
      if (s.money < cost) return { ok: false, msg: 'Not enough money' };
      s.money -= cost;
      c.fireHero = tier;
      unlockAchievement(s, 'upgrade:' + key);
      return { ok: true, msg: u.name + ' trained: ' + c.name + '.' };
    }
    if (/^multitasking[123]$/.test(key)) {
      const c = s.crew.find((member) => member.id === crewId);
      if (!c || !['manager', 'janitor', 'technician', 'medic', 'security'].includes(c.role) ||
          c.hp <= 0 || c.state === 'dead' || s.over || s.won || s.dayEnded) {
        return { ok: false, msg: 'Select a living staff member during an active shift.' };
      }
      const tier = Number(key.slice(-1));
      if ((c.multitasking || 0) >= tier) return { ok: false, msg: 'Already owned' };
      if ((c.multitasking || 0) !== tier - 1) return { ok: false, msg: 'Train this staff member in the previous Multitasking tier first.' };
      const cost = improvementPrice(s, u.price);
      if (s.money < cost) return { ok: false, msg: 'Not enough money' };
      s.money -= cost;
      c.multitasking = tier;
      if (tier === 1) c.multitaskingOn = true;
      unlockAchievement(s, 'upgrade:' + key);
      return { ok: true, msg: u.name + ' trained: ' + c.name + '.' };
    }
    if (['dumpAPoo', 'dumpAPee'].includes(key)) {
      const c = s.crew.find((member) => member.id === crewId);
      if (!c || c.hp <= 0 || c.state === 'dead' || s.over || s.won || s.dayEnded) return { ok: false, msg: 'Select a living staff member during an active shift.' };
      if (c[key]) return { ok: false, msg: 'Already owned' };
      const cost = improvementPrice(s, u.price);
      if (s.money < cost) return { ok: false, msg: 'Not enough money' };
      s.money -= cost;
      c[key] = true;
      unlockAchievement(s, 'upgrade:' + key);
      return { ok: true, msg: u.name + ' trained: ' + c.name + '.' };
    }
    if (key === 'toiletBlow1' || key === 'toiletBlow2') {
      const c = s.crew.find((member) => member.id === crewId);
      const tier = key === 'toiletBlow1' ? 1 : 2;
      if (!c || c.hp <= 0 || ['dead', 'hospital', 'down'].includes(c.state) || s.over || s.won || s.dayEnded)
        return { ok: false, msg: 'Select a living staff member during an active shift.' };
      if (!c.dumpAPoo || !s.upgrades.canteenConnection || !s.upgrades.pooPotion)
        return { ok: false, msg: 'Toilet Blow requires Dump-a-poo, Canteen Connection and Poo-tion.' };
      if ((c.toiletBlowTier || 0) >= tier) return { ok: false, msg: 'Already owned' };
      if ((c.toiletBlowTier || 0) !== tier - 1) return { ok: false, msg: 'Train the previous tier first.' };
      const cost = improvementPrice(s, u.price);
      if (s.money < cost) return { ok: false, msg: 'Not enough money' };
      s.money -= cost;
      c.toiletBlowTier = tier;
      unlockAchievement(s, 'upgrade:' + key);
      return { ok: true, msg: u.name + ' trained: ' + c.name + '.' };
    }
    if (['survivalInstinct', 'managerCarRespect1', 'managerCarRespect2', 'lootLust', 'recallCrew'].includes(key)) {
      const c = s.crew.find((member) => member.id === crewId);
      if (!c || c.hp <= 0 || c.state === 'dead' || s.over || s.won || s.dayEnded) return { ok: false, msg: 'Select a living staff member during an active shift.' };
      const survival = key === 'survivalInstinct';
      const loot = key === 'lootLust';
      const recall = key === 'recallCrew';
      const tier = key === 'managerCarRespect2' ? 2 : 1;
      if (!survival && c.role !== 'manager') return { ok: false, msg: recall ? 'Recall Crew requires a selected manager.' : loot ? 'Loot Lust requires a selected manager.' : 'Car Respect requires a selected manager.' };
      if (survival ? c.survivalInstinct : loot ? c.lootLust : recall ? c.recallCrew : c.carRespect >= tier) return { ok: false, msg: 'Already owned' };
      if (!survival && !loot && !recall && tier === 2 && c.carRespect !== 1) return { ok: false, msg: 'Train this manager in Car Respect Tier 1 first.' };
      const cost = improvementPrice(s, u.price);
      if (s.money < cost) return { ok: false, msg: 'Not enough money' };
      s.money -= cost;
      if (recall) {
        c.recallCrew = true;
        unlockAchievement(s, 'upgrade:' + key);
        return { ok: true, msg: 'Recall Crew trained: ' + c.name + '.' };
      }
      if (loot) {
        c.lootLust = true;
        c.lootLustOn = true;
        unlockAchievement(s, 'upgrade:' + key);
        return { ok: true, msg: 'Loot Lust trained: ' + c.name + '.' };
      }
      if (!survival) {
        c.carRespect = tier;
        return { ok: true, msg: 'Car Respect Tier ' + tier + ' trained: ' + c.name + '.' };
      }
      c.survivalInstinct = true;
      if (c.careFloor === C.MIN_FLOOR) c.careFloor = null;
      if (c.goal?.floor === C.MIN_FLOOR || c.floor === C.MIN_FLOOR) {
        releaseCrewService(s, c, c.task);
        c.follow = null;
        commandCrew(s, c.id, 0, C.STAFF_QUARTERS_X);
      }
      return { ok: true, msg: 'Survival Instinct trained: ' + c.name + '.' };
    }
    if (u.requires && !s.upgrades[u.requires]) return { ok: false, msg: 'Buy ' + C.UPGRADES[u.requires].name + ' first.' };
    if (u.unlock && s.day < u.unlock) return { ok: false, msg: u.name + ' unlocks on shift ' + u.unlock };
    if (u.crewLevel && !s.crew.some((c) => c.level >= u.crewLevel)) return { ok: false, msg: u.name + ' requires a crew member at level ' + u.crewLevel };
    if (s.upgrades[key]) return { ok: false, msg: 'Already owned' };
    const showerFloor = C.SHOWER.floors.find((floor) => key === 'shower' + floor);
    if ((['extraToiletTier1', 'extraToiletTier2'].includes(key) || showerFloor !== undefined) &&
        s.construction && s.construction.phase !== 'done') {
      return { ok: false, msg: 'Another building project is already underway.' };
    }
    const cost = improvementPrice(s, u.price);
    if (s.money < cost) return { ok: false, msg: 'Not enough money' };
    s.money -= cost;
    s.upgrades[key] = true;
    if (key === 'emergencyResponse') s.emergencyResponseOn = true;
    unlockAchievement(s, 'upgrade:' + key);
    if (key === 'extraToiletTier1' || key === 'extraToiletTier2') {
      startToiletConstruction(s, key);
      return { ok: true, msg: 'Builders are on their way to install the new WC door.' };
    }
    if (showerFloor !== undefined) {
      s.construction = { type: 'shower', upgrade: key, floor: showerFloor, phase: 'arriving', progress: 0, builders: makeBuilders(s) };
      emit(s, 'good', 'Builders are on their way to install a shower on floor ' + floorLabel(showerFloor) + '.');
      return { ok: true, msg: 'Builders are on their way to install the shower.' };
    }
    return { ok: true, msg: u.name + ' installed!' };
  }

  function constructionTargetX(job) {
    const elevatorIndex = C.ELEVATORS.findIndex((e) => e.id === job.elev);
    return job.type === 'toilet' ? C.EXTRA_TOILETS.find((toilet) => toilet.upgrade === job.upgrade).x :
      job.type === 'shower' ? C.SHOWER.x : doorX(elevatorIndex);
  }

  function makeBuilders(s) {
    return [0, 1].map(() => ({ id: s.nextId++, floor: 0, x: 8, hp: 100 }));
  }

  function startToiletConstruction(s, upgrade) {
    const floor = C.EXTRA_TOILETS.find((toilet) => toilet.upgrade === upgrade).floor;
    s.construction = { type: 'toilet', upgrade, floor, phase: 'arriving', progress: 0, builders: makeBuilders(s) };
    emit(s, 'good', '🚽 Builders are on their way to install a new WC door on floor ' + floorLabel(floor) + '.');
  }

  function startElevatorConstruction(s, idx, floor) {
    if (!s.upgrades.extraElevatorStop) return { ok: false, msg: 'Buy Extra Elevator Stop first.' };
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Construction requires an active shift.' };
    if (s.construction && s.construction.phase !== 'done') return { ok: false, msg: 'Another building project is already underway.' };
    if (!['toilet', 'shower'].includes(s.construction?.type) && s.construction?.phase === 'done') {
      return { ok: false, msg: 'This construction project has already been started.' };
    }
    const e = s.elevators[idx];
    if (!e || e.service || !Number.isInteger(floor) || floor < 2 || floor >= C.FLOORS || serves(e, floor)) {
      return { ok: false, msg: 'Choose a passenger elevator and an unserved floor.' };
    }
    if (e.floors.some((servedFloor) => !C.ELEVATORS[e.idx].floors.includes(servedFloor))) {
      return { ok: false, msg: 'This improvement can add only one elevator stop.' };
    }
    s.construction = {
      elev: e.id, floor, phase: 'arriving', progress: 0,
      builders: makeBuilders(s),
    };
    emit(s, 'good', '🚧 Builders are on their way to elevator ' + e.id + ' on floor ' + floorLabel(floor) + '.');
    return { ok: true, msg: 'Builders are on their way.' };
  }

  function updateConstruction(s, dt) {
    const job = s.construction;
    if (!job || job.phase === 'done') return;
    const e = elevById(s, job.elev);
    if (job.phase === 'replacement') {
      job.progress += dt;
      if (job.progress >= C.CONSTRUCTION.replacement) {
        job.builders.forEach((builder) => { builder.hp = 100; builder.floor = 0; builder.x = 8; });
        job.phase = 'arriving';
        job.progress = 0;
        emit(s, 'info', 'Replacement builders are on their way.');
      }
      return;
    }
    if (job.builders.every((builder) => builder.hp <= 0)) {
      job.phase = 'replacement';
      job.progress = 0;
      emit(s, 'alarm', 'The builders need help. Replacement builders have been called.');
      return;
    }
    if (s.fireLockdown || s.incidents.some((inc) => inc.type === 'fire' &&
        (inc.floor === job.floor || job.builders.some((builder) => builder.floor === inc.floor)))) {
      job.builders.forEach((builder) => { if (builder.hp > 0) walk(builder, builder.x, T.walkSpeed, dt, s); });
      return;
    }
    if (job.phase === 'arriving') {
      job.progress = Math.min(C.CONSTRUCTION.arrival, job.progress + dt);
      const progress = job.progress / C.CONSTRUCTION.arrival;
      const targetX = constructionTargetX(job);
      for (const builder of job.builders) {
        if (builder.hp <= 0) continue;
        builder.floor = Math.min(job.floor, Math.floor(progress * 1.5 * (job.floor + 1)));
        builder.x = builder.floor === job.floor ? 8 + (targetX - 8) * clamp((progress - 2 / 3) * 3, 0, 1) : 8;
      }
      if (job.progress >= C.CONSTRUCTION.arrival) {
        job.builders.forEach((builder, i) => {
          if (builder.hp > 0) { builder.floor = job.floor; builder.x = targetX + (i ? 10 : -10); }
        });
        job.phase = 'setup';
        job.progress = 0;
        emit(s, 'info', job.type === 'toilet' ? 'Builders are setting up safety signs by the new WC door.' :
          job.type === 'shower' ? 'Builders are setting up safety signs by the shower.' :
          'Builders are setting up safety signs at elevator ' + e.id + '.');
      }
      return;
    }
    job.progress += dt;
    if (job.phase === 'setup' && job.progress >= C.CONSTRUCTION.setup) {
      job.phase = 'working';
      job.progress = 0;
      emit(s, 'info', job.type === 'toilet' ? 'Builders are installing the new WC door.' :
        job.type === 'shower' ? 'Builders are installing the shower.' :
        'Builders have started drilling the new elevator landing.');
    } else if (job.phase === 'working' && job.progress >= C.CONSTRUCTION.work) {
      if (job.type === 'toilet') {
        emit(s, 'good', '🚽 The new WC door is open on floor ' + floorLabel(job.floor) + '!');
      } else if (job.type === 'shower') {
        s.showers.push({ floor: job.floor, dirt: {} });
        emit(s, 'good', 'The shower is open on floor ' + floorLabel(job.floor) + '!');
      } else {
        e.floors.push(job.floor);
        e.floors.sort((a, b) => a - b);
        emit(s, 'good', '🚪 Elevator ' + e.id + ' now serves floor ' + floorLabel(job.floor) + '!');
      }
      job.phase = 'done';
      job.progress = 0;
    }
  }

  function activateDivineReset(s, crewId) {
    const c = s.crew.find((worker) => worker.id === crewId);
    if (!c || s.over || s.won || s.dayEnded || c.hp <= 0 ||
        c.exhausted || c.state !== 'idle' || c.floor !== C.DIVINE_SWITCH.floor ||
        Math.abs(c.x - C.DIVINE_SWITCH.x) > 1) return { ok: false, msg: 'An available staff member must reach the magic switch.' };
    if (s.divineResetDay === s.day) return { ok: false, msg: 'The magic switch has already been used this shift.' };
    if (s.money < C.DIVINE_RESET_COST) return { ok: false, msg: 'The magic switch requires $3,333.' };
    s.money -= C.DIVINE_RESET_COST;
    s.divineShpOffset += s.shp;
    s.shp = 0;
    s.danielMilestone = 0;
    s.marauderMilestone = 0;
    s.divineResetDay = s.day;
    unlockAchievement(s, 'event:divineReset');
    unlockAchievement(s, 'upgrade:divineReset');
    return { ok: true, msg: c.name + ' activated Divine Reset: SHP reset to zero for $3,333.' };
  }

  function useJoyConversion(s) {
    if (!s.upgrades.joyConverter) return { ok: false, msg: 'Buy the Joy-to-SHP Converter first.' };
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Joy conversion requires an active shift.' };
    if (s.joyConversion.remaining > 0) return { ok: false, msg: 'Joy conversion is already active.' };
    if (s.joyConversion.usedDay === s.day) return { ok: false, msg: 'Joy conversion has already been used this shift.' };
    if (s.joyTotal < 10 || s.shp <= 0) return { ok: false, msg: 'Joy conversion requires at least 10 joy and some SHP.' };
    Object.assign(s.joyConversion, { remaining: 600, tick: 0, usedDay: s.day });
    emit(s, 'good', 'Joy conversion activated for ten simulation minutes.');
    return { ok: true, msg: 'Joy conversion activated for ten simulation minutes.' };
  }

  function updateJoyConversion(s, dt) {
    const conversion = s.joyConversion;
    if (conversion.remaining <= 0) return;
    const elapsed = Math.min(dt, conversion.remaining);
    conversion.remaining = Math.max(0, conversion.remaining - elapsed);
    if (conversion.remaining < 1e-7) conversion.remaining = 0;
    conversion.tick += elapsed;
    if (conversion.tick >= 1 - 1e-7 || conversion.remaining === 0) {
      const budget = conversion.remaining === 0 ? conversion.tick : Math.floor(conversion.tick + 1e-7);
      const removed = Math.min(budget, Math.max(0, s.shp), Math.max(0, s.joyTotal) / 10);
      if (removed > 0) {
        s.joyTotal = Math.max(0, s.joyTotal - removed * 10);
        s.stats.joyDay = Math.max(0, s.stats.joyDay - removed * 10);
        removeShp(s, removed);
      }
      conversion.tick = conversion.remaining === 0 ? 0 : Math.max(0, conversion.tick - budget);
      if (conversion.tick < 1e-7) conversion.tick = 0;
    }
    if (conversion.remaining === 0) emit(s, 'info', 'Joy conversion finished.');
  }

  function useInspiration(s, key) {
    if (!['inspiration1', 'inspiration2', 'inspiration3', 'inspiration4'].includes(key) || !s.upgrades[key]) {
      return { ok: false, msg: 'Buy that Inspiration tier first.' };
    }
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Inspiration requires an active shift.' };
    if (s.inspirationUsed[key] === s.day) return { ok: false, msg: 'That Inspiration tier has already been used this shift.' };
    const tier = Number(key.slice(-1));
    for (const c of s.crew) {
      if (['dead', 'down', 'hospital'].includes(c.state)) continue;
      if (tier !== 2) c.stamina = crewMax(c);
      if (tier >= 2) {
        c.hp = crewMax(c);
        c.hurt = 0;
        clearHealingAssignments(s, c);
      }
      if (tier === 4) {
        c.terrified = 0;
        c.donutT = 0;
        delete c.terror;
        delete c.panicCooldown;
        delete c.fireExposure;
      }
    }
    s.inspirationUsed[key] = s.day;
    emit(s, 'good', C.UPGRADES[key].name + ' inspired the crew!');
    return { ok: true, msg: C.UPGRADES[key].name + ' used. It recharges next shift.' };
  }

  function dispenserReach(s, c, index) {
    const d = s.dispensers[index];
    return d && !c.exhausted && c.floor === d.floor && Math.abs(c.x - d.x) <= 16 && (c.state === 'idle' || c.state === 'walk');
  }

  function updateCoffeeMachines(s, dt) {
    for (const machine of s.coffeeMachines) {
      machine.cooldown = Math.max(0, machine.cooldown - dt);
      if (!machine.service) continue;
      machine.service.progress += dt;
      if (machine.service.phase === 'arriving' && machine.service.progress >= 15) {
        machine.service = { phase: 'working', progress: 0 };
        emit(s, 'info', 'Coffee repair crew has arrived on floor ' + floorLabel(machine.floor) + '.');
      } else if (machine.service.phase === 'working' && machine.service.progress >= 10) {
        machine.broken = false;
        machine.service = null;
        positiveTask(s, 0);
        emit(s, 'good', 'Coffee repair crew fixed the machine on floor ' + floorLabel(machine.floor) + '.');
      }
    }
  }

  function buyItem(s, crewId, index, itemKey) {
    const c = s.crew.find((k) => k.id === crewId);
    const d = s.dispensers[index];
    const item = C.ITEMS[itemKey];
    if (!c || !d || !item) return { ok: false, msg: 'Invalid' };
    if (d.broken) return { ok: false, msg: 'Dispenser broken: send a technician.' };
    if (item.requires && !s.upgrades[item.requires]) return { ok: false, msg: 'Buy Advanced Medikit Supply first.' };
    if (!dispenserReach(s, c, index)) return { ok: false, msg: c.name + ' must stand at the dispenser' };
    if (d.cooldown > 0) return { ok: false, msg: 'Dispenser cooling down (' + Math.ceil(d.cooldown) + ' s)' };
    if (!d.stock || !(d.stock[itemKey] > 0)) return { ok: false, msg: 'SOLD OUT: ' + item.name + ' (send staff to restock)' };
    if (item.wearable && c.torch) return { ok: false, msg: c.name + ' is already wearing a torch.' };
    if (c.item && !item.wearable) return { ok: false, msg: c.name + ' already carries the ' + C.ITEMS[c.item.type].name + '. Use or drop it first!' };
    if (item.roles.indexOf(c.role) === -1) return { ok: false, msg: 'ACCESS DENIED: ' + C.ROLES[c.role].name + 's cannot take ' + item.name };
    const cost = price(s, item.price);
    if (s.money < cost) return { ok: false, msg: 'Not enough money' };
    s.money -= cost;
    d.cooldown = C.DISPENSER_COOLDOWN;
    d.stock[itemKey]--;
    if (item.wearable) {
      c.torch = true;
      emit(s, 'sfx', null, { sfx: 'dispense' });
      return { ok: true, msg: item.icon + ' ' + c.name + ' put on an emergency torch. The carried item is unchanged.' };
    }
    const expertTier = itemKey === 'bugspray' ? c.bugExpert : itemKey === 'rattrap' ? c.ratExpert : 0;
    c.item = { type: itemKey, uses: expertTier ? [0, 2, 3, 5][expertTier] : c.role === 'manager' ? 1 : item.uses };
    emit(s, 'sfx', null, { sfx: 'dispense' });
    return { ok: true, msg: item.icon + ' ' + c.name + ' got ' + item.name + '. Tap a target to use it!' };
  }

  function releaseDispenser(s, crewId, index) {
    const c = s.crew.find((member) => member.id === crewId);
    if (c?.goal?.intent?.type !== 'dispenserWait' || c.goal.intent.index !== index) return false;
    clearCrewGoal(c);
    return true;
  }

  // ---------- day cycle ----------
  function gameOver(s, reason, text, location) {
    if (s.over) return;
    emit(s, 'gore', null, { size: 4, words: ['GAME OVER', 'SPLAT!', 'R.I.P.'], screen: true });
    s.over = { reason, text, day: s.day, clock: clockText(s), location };
    emit(s, 'sfx', null, { sfx: 'gameover' });
  }

  function endShift(s) {
    s.vale = null;
    s.valeGrenades = [];
    if (s.day % 3 === 0) unlockAchievement(s, 'shift:' + s.day);
    if (s.responders.some((r) => r.kind === 'buildingrepair' && r.phase === 'work' && r.work >= 4 - 1e-7)) {
      s.roofScars = [];
      s.incidents.filter((inc) => inc.type === 'roofdamage').forEach((inc) => resolveIncident(s, inc, 'repaired by the overnight building crew'));
      s.responders.filter((r) => r.kind === 'buildingrepair').forEach((r) => {
        r.phase = 'leaving';
        r.goal = null;
      });
      emit(s, 'good', '🏗️ The building is repaired. Elevator durability can reach 100 again; active fires still need extinguishing.');
    }
    const bonus = Math.min(bonusCap(s.day), Math.max(0, (s.stats.joyDay - (s.stats.shpDay || 0)) / 2));
    s.money += bonus;
    s.stats.moneyDay += bonus;
    s.summary = {
      day: s.day,
      delivered: s.stats.deliveredDay,
      joy: s.stats.joyDay,
      money: Math.round(s.stats.moneyDay * 100) / 100,
      incidents: s.stats.incidentsDay,
      shp: s.stats.shpDay || 0,
      bonus,
      bestCombo: s.stats.bestCombo || 0,
    };
    if (s.day >= T.lastDay) {
      s.won = true;
      emit(s, 'sfx', null, { sfx: 'win' });
    } else {
      s.dayEnded = true;
      emit(s, 'sfx', null, { sfx: 'dayend' });
    }
  }

  function nextDay(s) {
    fadeGhostsAtDawn(s);
    s.day++;
    s.minutes = 0;
    s.dayEnded = false;
    s.summary = null;
    s.vale = null;
    s.furniture = C.FURNITURE.map((f) => ({ ...f, homeX: f.x, flight: null, spent: false, stolen: false }));
    s.cryingChildren = s.cryingChildren.filter((children) => children.state === 'knockedOut');
    s.stats.deliveredDay = 0;
    s.stats.joyDay = 0;
    s.stats.moneyDay = 0;
    s.stats.incidentsDay = 0;
    s.stats.shpDay = 0;
    s.crew.forEach((c) => {
      if (c.state !== 'hospital') return;
      c.state = 'idle';
      c.away = 0;
      c.exhausted = false;
      c.stamina = crewMax(c);
      c.floor = 0;
      c.x = 200;
      emit(s, 'good', '🏥 ' + c.name + ' is back from the hospital.');
    });
    advanceLegacyStockRolls(s);
    s.fireExtinguishers.forEach((cabinet) => { cabinet.stock = 1; });
    if (s.day === T.basementShift) emit(s, 'horror', '🚪 The basement is open. Something downstairs has been waiting for visitors...');
    if (s.day === T.lastDay) emit(s, 'horror', '🩸 SHIFT ' + s.day + ' — THE FINAL NIGHTMARE. Survive until dawn to become the King of Elevators!');
    else if (isNightmare(s)) emit(s, 'horror', '🩸 SHIFT ' + s.day + ' — THE NIGHTMARE BEGINS. The dead await midnight...');
    else emit(s, 'info', '☀ Day ' + s.day + ' begins. Tenants: ' + population(s.day) + '. Haunt level ×' + risk(s).toFixed(2));
  }

  function spawnPeople(s, dt) {
    let ambient = s.people.reduce((count, p) => count + !p.staffId, 0);
    const limit = C.MAX_AMBIENT_PEOPLE - (s.day === 1 && !s.scorecarderSpawned ? 1 : 0);
    if (ambient >= limit) {
      s.spawnAcc = 0;
      return;
    }
    const perSec = (population(s.day) * T.tripsPerPersonPerDay) / (T.shiftMinutes / T.gameMinutesPerSecond);
    s.spawnAcc += perSec * HOUR_W[clockHour(s)] * dt;
    while (s.spawnAcc >= 1 && ambient < limit) {
      s.spawnAcc -= 1;
      ambient++;
      const t = chooseTrip(s);
      const p = spawnPerson(s, t.from, t.to);
      if (['regular', 'staff', 'claustro'].includes(p.kind) &&
          (t.from === C.CANTEEN.floor || t.to === C.CANTEEN.floor ||
            [10, 13, 17, 20].includes(clockHour(s)) && rnd(s) < C.CANTEEN.visitChance)) visitCanteen(s, p);
    }
  }

  function updateFurniture(s, dt) {
    const exposed = (p) => !p.escortedBy && !p.abandoned && !policeHoldingPerson(s, p) &&
      !(p.state === 'dining' && p.dining?.phase === 'using') &&
      !['riding', 'trapped', 'stairs', 'injured', 'knockedOut'].includes(p.state);
    for (const p of s.people) {
      if (p.hitT > 0) {
        p.hitT -= dt;
        if (p.hitT < 1e-7) delete p.hitT;
      }
    }
    for (const ghost of s.incidents) {
      if (ghost.type !== 'ghost' || ghost.tier < 2 || ghost.hidden || ghost.escortedBy || ghost.detained ||
          policeHolding(s, ghost) || ghost.knockoutT > 0 || ghost.calmT > 0 ||
          Math.floor((ghost.age + 1e-7) / T.furnitureThrowSeconds) <=
          Math.floor((ghost.age - dt + 1e-7) / T.furnitureThrowSeconds)) continue;
      const target = s.people.filter((p) => exposed(p) && p.floor === ghost.floor && Math.abs(p.x - ghost.x) <= 100)
        .sort((a, b) => Math.abs(a.x - ghost.x) - Math.abs(b.x - ghost.x))[0];
      if (!target) continue;
      const available = s.furniture.filter((f) => f.floor === ghost.floor && !f.spent && !f.stolen && Math.abs(f.x - ghost.x) <= 120);
      if (!available.length) continue;
      const chair = available.length === 1 ? available[0] : pick(s, available);
      chair.spent = true;
      chair.flight = { from: chair.x, to: clamp(target.x, 16, C.WORLD_W - 8), elapsed: 0, tick: 0 };
      unlockAchievement(s, 'event:furniture');
      const itemName = { chair: 'chair', tree: 'Christmas tree', present: 'present' }[chair.kind];
      emit(s, 'alarm', 'A ghost throws a ' + itemName + ' on floor ' + floorLabel(ghost.floor) + '!', { floor: ghost.floor, x: chair.x });
    }
    for (const chair of s.furniture) {
      const flight = chair.flight;
      if (!flight) continue;
      flight.elapsed = Math.min(T.furnitureFlightSeconds, flight.elapsed + dt);
      chair.x = flight.from + (flight.to - flight.from) * flight.elapsed / T.furnitureFlightSeconds;
      while (flight.tick < Math.floor(flight.elapsed + 1e-7)) {
        flight.tick++;
        for (const p of s.people.slice()) {
          if (!exposed(p) || p.floor !== chair.floor || Math.abs(p.x - chair.x) > 16 || rnd(s) >= T.furnitureHitChance) continue;
          p.hp = Math.max(0, p.hp - T.furnitureHitDamage);
          p.hitT = 0.6;
          const itemName = { chair: 'chair', tree: 'Christmas tree', present: 'present' }[chair.kind];
          emit(s, 'alarm', p.name + ' was hit by a flying ' + itemName + ': -' + T.furnitureHitDamage + ' HP.', { floor: p.floor, x: p.x });
          if (p.hp === 0) {
            if (s.lovers?.ids.includes(p.id)) releaseLovers(s);
            p.seat = null;
            p.socialRemaining = 0;
            p.frozenBy = null;
            p.freezeT = 0;
            p.dining = null;
            const visitor = s.incidents.find((inc) => inc.type === 'drugvisitor' && inc.person === p.id);
            if (visitor) {
              visitor.mode = 'roaming';
              visitor.sitT = 0;
            }
            const injury = addIncident(s, 'injury', p.floor, p.x, {
              severity: 'serious', personVictim: p.id, victim: p.name, furnitureAttack: true,
            });
            p.state = 'injured';
            p.injury = injury.id;
          }
        }
      }
      if (flight.elapsed >= T.furnitureFlightSeconds - 1e-7) {
        chair.x = flight.to;
        chair.flight = null;
      }
    }
  }

  function updateSlips(s, dt, before) {
    const messes = s.incidents.filter(slipperyMess);
    const specials = s.incidents.filter((inc) => SLIPPERY_NPCS.includes(inc.type));
    for (const a of s.people.concat(specials, s.cryingChildren)) {
      if (a.slipAnim > 0) {
        a.slipAnim = Math.max(0, a.slipAnim - dt);
        if (a.slipAnim < 1e-7) delete a.slipAnim;
      }
      const child = !Number.isInteger(a.id);
      const special = SLIPPERY_NPCS.includes(a.type);
      const blocked = a.escortedBy || a.detained || a.hidden || a.knockoutT > 0 ||
        a.lift?.phase === 'riding' ||
        ['injured', 'knockedOut', 'stairs'].includes(a.state) || a.mode === 'stairs' ||
        a.stairsDir && child || a.state === 'dining' && a.dining?.phase === 'using' ||
        special && policeHolding(s, a);
      const old = before.get(child ? a : a.id);
      const x0 = old && old.floor === a.floor && old.state !== 'riding' && old.mode !== 'stairs' ? old.x : a.x;
      const active = [];
      const touched = [];
      let location = { floor: a.floor, x: a.x };
      if (!blocked && ['riding', 'trapped'].includes(a.state)) {
        const cab = s.elevators.find((e) => e.riders.includes(a.id));
        if (cab && ['poo', 'pee', 'vomit'].includes(cab.soiled)) {
          active.push('cab:' + cab.id);
          touched.push('cab:' + cab.id);
          location = { floor: Math.round(cab.pos), x: doorX(cab.idx) };
        }
      } else if (!blocked) {
        for (const mess of messes) {
          if (mess.floor !== a.floor) continue;
          const key = 'm:' + mess.id;
          if (Math.abs(mess.x - a.x) <= 8) active.push(key);
          if (Math.max(x0, a.x) >= mess.x - 8 && Math.min(x0, a.x) <= mess.x + 8) touched.push(key);
        }
      }
      const previous = a.slipContacts || [];
      for (const key of touched) {
        if (previous.includes(key) || rnd(s) >= 0.1) continue;
        a.slipAnim = 1;
        const name = child ? 'Children' : special ? C.INCIDENTS[a.type].name : a.name;
        shitHappens(s, 3, 'a visitor slipped on a dirty mess');
        emit(s, 'alarm', name + ' slipped on a dirty mess! +3 SHP.', location);
      }
      if (active.length) a.slipContacts = active;
      else delete a.slipContacts;
    }
  }

  function updateStains(s, before) {
    const messes = s.incidents.filter(slipperyMess).map((mess) => ({ mess, fluids: fluidStains(mess) }))
      .filter(({ fluids }) => fluids.pee || fluids.vomit);
    const specials = s.incidents.filter((inc) => STAINABLE_NPCS.includes(inc.type) || inc.sceneVictim);
    function touchFloor(target, floor, x, x0) {
      const activeContacts = [];
      const previousContacts = target.stainContacts || [];
      if (target.toiletExit && (target.toiletExit.floor !== floor ||
          Math.max(x0, x) < target.toiletExit.x - 8 || Math.min(x0, x) > target.toiletExit.x + 8)) {
        delete target.toiletExit;
      }
      for (const { mess, fluids } of messes) {
        if (mess.floor !== floor || Math.max(x0, x) < mess.x - 8 || Math.min(x0, x) > mess.x + 8) continue;
        // Do not re-stain someone on the WC doorstep immediately after washing.
        if (target.toiletExit?.floor === floor && Math.abs(mess.x - target.toiletExit.x) <= 8) continue;
        if (/^Santa (pee|vomit)$/.test(mess.kind)) {
          const key = 'm:' + mess.id;
          if (Math.abs(x - mess.x) <= 8) activeContacts.push(key);
          if (!previousContacts.includes(key) && rnd(s) < 0.1) markStains(s, target, fluids);
        } else markStains(s, target, fluids);
      }
      if (activeContacts.length) target.stainContacts = activeContacts;
      else delete target.stainContacts;
    }
    for (const a of s.people.concat(specials)) {
      const old = before.get(a.id);
      if (a.hidden || a.state === 'stairs' && old?.state === 'stairs' ||
          a.mode === 'stairs' && old?.mode === 'stairs' ||
          a.state === 'dining' && a.dining?.phase === 'using' || a.santaWcT > 0) {
        delete a.stainContacts;
        continue;
      }
      const cab = s.elevators.find((e) => e.riders.includes(a.id));
      if (cab) {
        markStains(s, a, { pee: cab.soiled === 'pee', vomit: cab.soiled === 'vomit' });
        delete a.stainContacts;
        continue;
      }
      if (a.state === 'riding' || a.state === 'trapped' || a.lift?.phase === 'riding') continue;
      if (TOWER_ACTORS.includes(a.type) && s.towerEncounter?.elapsed >= 42 && a.type === 'towerSaboteur') continue;
      const x = a.x + (['scumbag', 'marauder'].includes(a.type) && a.mode === 'stealing' ? (a.roomSide || 1) * 11 : 0);
      const x0 = old && old.floor === a.floor && old.state !== 'riding' && old.mode !== 'stairs' ?
        old.x + (['scumbag', 'marauder'].includes(a.type) && old.mode === 'stealing' ? (old.roomSide || 1) * 11 : 0) : x;
      touchFloor(a, a.floor, x, x0);
    }
    for (const group of s.cryingChildren) {
      const old = before.get(group);
      if (group.stairsDir && old?.stairsDir) continue;
      const grinch = group.state === 'scuffling' && s.incidents.find((inc) => inc.id === group.scuffleGrinch);
      const oldGrinch = old?.state === 'scuffling' ? before.get(old.scuffleGrinch) : null;
      for (let i = 0; i < 2; i++) {
        const x = grinch ? grinch.x + (i ? -10 : 10) : group.x - i * 12;
        const x0 = old && old.floor === group.floor ?
          (oldGrinch ? oldGrinch.x + (i ? -10 : 10) : old.x - i * 12) : x;
        const target = {
          stains: group.childStains?.[i] || undefined,
          stainContacts: group.childStainContacts?.[i] || undefined,
        };
        touchFloor(target, group.floor, x, x0);
        if (target.stains) {
          if (!group.childStains) group.childStains = [null, null];
          group.childStains[i] = target.stains;
        }
        if (target.stainContacts || group.childStainContacts?.[i]) {
          if (!group.childStainContacts) group.childStainContacts = [null, null];
          group.childStainContacts[i] = target.stainContacts || null;
        }
      }
    }
  }

  function damageTowerShootoutBystanders(s) {
    for (const c of s.crew) {
      if (c.floor !== 23 || c.hp <= 0 ||
          ['dead', 'hidden', 'down', 'hospital', 'sleeping', 'riding', 'stairs'].includes(c.state) || rnd(s) >= 0.2) continue;
      c.hp = Math.max(0, c.hp - 10);
      c.hurt = Math.max(c.hurt || 0, 0.5);
      emit(s, 'alarm', c.name + ' was hit by gunfire and lost 10 HP.', { floor: 23, x: c.x });
    }
    for (const person of s.people) {
      if (person.floor !== 23 || C.PERSON_KINDS[person.kind]?.animal ||
          !['walkIn', 'waiting', 'walkOut', 'visitorSpot', 'sitting', 'walkToSeat', 'chatting'].includes(person.state)) continue;
      const roll = rnd(s);
      if (roll >= 0.4) continue;
      const severity = roll < 0.3 ? 'medium' : 'serious';
      const injury = addIncident(s, 'injury', 23, person.x, {
        severity, personVictim: person.id, victim: person.name,
      });
      person.state = 'injured';
      person.injury = injury.id;
      person.seat = null;
      person.socialRemaining = 0;
      emit(s, 'alarm', person.name + ' suffered a ' + severity + ' gunshot injury in the crossfire.', { floor: 23, x: person.x });
    }
    for (const special of s.incidents) {
      if (!DANIEL_SPECIAL_INCIDENTS.includes(special.type) || special.floor !== 23 ||
          special.escortedBy || special.detained || special.knockoutT > 0 || special.hidden ||
          special.mode === 'stairs' || special.lift?.phase === 'riding' || rnd(s) >= 0.4) continue;
      special.knockoutT = T.danielKnockoutSeconds;
      special.knockoutCause = 'towerShootout';
      clearIncidentAssignments(s, special);
      emit(s, 'alarm', C.INCIDENTS[special.type].name + ' was knocked out in the tower shootout.', { floor: 23, x: special.x });
    }
  }

  // ---------- alien invasion ----------
  const INVASION_SHIP_X = 250;
  const EAGLE_X = 305;
  const TOP_FLOOR = C.FLOORS - 1;
  const aliveAlien = (a) => !['dead', 'arrested', 'departed', 'hospital'].includes(a.state);
  const liveAliens = (s) => s.invasion ? s.invasion.aliens.filter(aliveAlien) : [];
  const heldHostage = (s, id) => !!s.invasion?.aliens.some((a) =>
    a.state === 'active' && ['locked', 'negotiating', 'breach'].includes(a.hostage?.phase) && a.hostage?.hostageIds.includes(id));

  function availableHostageToilets(s, last) {
    return toiletLocations(s).map((spot, i) => ({ spot, i })).filter(({ spot, i }) => i !== last &&
      !spot.lockedBy && !toiletJammed(s, spot.floor) &&
      !s.incidents.some((inc) => inc.type === 'fire' && inc.floor === spot.floor)).map(({ i }) => i);
  }

  function toiletHostages(s, spot) {
    return s.people.filter((p) => p.floor === spot.floor && p.state === 'dining' && p.dining?.phase === 'using').map((p) => p.id)
      .concat(s.crew.filter((c) => c.floor === spot.floor && c.state === 'toilet').map((c) => c.id));
  }

  function injureHostage(s, id, fatal) {
    const person = s.people.find((p) => p.id === id);
    const crew = s.crew.find((c) => c.id === id);
    if (person) {
      if (s.lovers?.ids.includes(person.id)) releaseLovers(s);
      if (fatal) {
        if (staffDeath(s, person, person.name + ' died during the police rescue.',
          { floor: person.floor, x: person.x })) return;
        visitorDeath(s, person, person.name, person.floor, person.x, null, null, 'Police rescue');
        return;
      }
      Object.assign(person, { dining: null, seat: null, socialRemaining: 0, frozenBy: null, freezeT: 0 });
      const injury = addIncident(s, 'injury', person.floor, person.x,
        { severity: 'serious', personVictim: person.id, victim: person.name });
      Object.assign(person, { state: 'injured', injury: injury.id });
    } else if (crew) {
      Object.assign(crew, { hp: 0, state: fatal ? 'dead' : 'down', goal: null, task: null, seat: null,
        socialRemaining: 0, wcRemaining: 0, mealRemaining: 0, exhausted: false, sleepRemaining: 0 });
      if (fatal) {
        crew.item = null;
        recordCasualty(s, crew.name, 'staff', crew.floor, crew.x, 'Police rescue', crew.id, null, crew.role);
        addIncident(s, 'corpse', crew.floor, crew.x, { crewVictim: crew.id, victim: crew.name, timer: null });
        gameOver(s, 'death', crew.name + ' died during the police rescue.', { floor: crew.floor, x: crew.x });
      } else addIncident(s, 'injury', crew.floor, crew.x, { severity: 'serious', crewVictim: crew.id, victim: crew.name });
    }
  }

  function releaseHostages(s, a, outcome) {
    const h = a.hostage;
    if (!h || !['locked', 'negotiating', 'breach'].includes(h.phase)) return;
    const ids = h.hostageIds.slice();
    h.hostageIds = [];
    for (const id of ids) {
      if (outcome === 'timeout' || outcome === 'police' && rnd(s) < 0.5) {
        injureHostage(s, id, outcome === 'police' && rnd(s) < 0.1);
      }
    }
    if (outcome === 'timeout') soilToilet(s, a.floor, true);
    delete h.bombT;
    delete h.dialogueT;
    delete h.success;
    h.lastToilet = h.toiletIndex;
    const choices = availableHostageToilets(s, h.lastToilet);
    if (choices.length) h.toiletIndex = pick(s, choices);
    Object.assign(h, { phase: choices.length ? 'travel' : 'wait', remaining: 300, attempted: false });
  }

  const PERV_REPLIES = ['Get lost!', 'What a creep!', 'Someone call security!'];

  function pervConversationEligible(s, a, p) {
    return p && p.gender === 'f' && !C.PERSON_KINDS[p.kind]?.animal && p.floor === a.floor &&
      ['walkIn', 'waiting', 'walkOut'].includes(p.state) && !p.escortedBy && !p.abandoned &&
      !p.frozenBy && !p.terror && !p.dining && !(p.ratFleeT > 0) && !heldHostage(s, p.id) &&
      !policeHoldingPerson(s, p);
  }

  function updatePervConversation(s, a, dt) {
    const talk = a.pervConversation;
    const person = s.people.find((p) => p.id === talk.person);
    if (!pervConversationEligible(s, a, person)) {
      delete a.pervConversation;
      a.sayT = 0;
      return false;
    }
    talk.remaining = Math.max(0, talk.remaining - dt);
    if (talk.remaining > 0) return true;
    if (talk.stage === 'greeting') {
      talk.stage = 'reply';
      talk.remaining = 1.5;
      a.sayT = 0;
    } else if (talk.stage === 'reply' && talk.slap) {
      talk.stage = 'answer';
      talk.remaining = 1.5;
      emit(s, 'slap', null, { floor: person.floor, x: person.x, targetX: a.x });
      alienSay(a, 'Yes, do that to me', 1.5);
    } else {
      person.pervDisgustT = 3;
      delete a.pervConversation;
      return false;
    }
    return true;
  }

  function updateHostageAlien(s, a, dt) {
    const h = a.hostage;
    const spots = toiletLocations(s);
    const spot = spots[h.toiletIndex];
    if (!spot) return;
    if (a.pervConversation && updatePervConversation(s, a, dt)) return;
    if (h.phase === 'wait') {
      const choices = availableHostageToilets(s, h.lastToilet);
      if (choices.length) {
        h.toiletIndex = pick(s, choices);
        h.phase = 'travel';
      } else actorMove(s, a, TOP_FLOOR, C.WORLD_W / 2, dt, T.walkSpeed * 0.45, T.stairsSecondsPerFloor * 1.5);
      return;
    }
    if (h.phase === 'travel') {
      for (const p of s.people) {
        if (!pervConversationEligible(s, a, p) || Math.abs(p.x - a.x) > 25 || a.seen.includes(p.id)) continue;
        a.seen.push(p.id);
        p.mood = Math.max(0, p.mood - 10);
        p.patience = Math.max(0, p.patience - 10);
        emit(s, 'alarm', p.name + ' is distressed by the alien.', { floor: p.floor, x: p.x });
        if (rnd(s) < 0.3) {
          a.face = Math.sign(p.x - a.x) || a.face || 1;
          p.face = -a.face;
          a.pervConversation = { person: p.id, stage: 'greeting', remaining: 1.5,
            reply: pick(s, PERV_REPLIES), slap: rnd(s) < 0.3 };
          alienSay(a, 'Hey girl, hop on my chimney', 1.5);
          return;
        }
      }
      if (spot.lockedBy && spot.lockedBy !== a.id || toiletJammed(s, spot.floor) ||
          s.incidents.some((inc) => inc.type === 'fire' && inc.floor === spot.floor)) {
        const choices = availableHostageToilets(s, h.lastToilet);
        if (choices.length) h.toiletIndex = pick(s, choices);
        else {
          h.lastToilet = h.toiletIndex;
          h.phase = 'wait';
        }
        return;
      }
      if (actorMove(s, a, spot.floor, spot.x, dt, T.walkSpeed * 0.45, T.stairsSecondsPerFloor * 1.5)) {
        h.phase = 'locked';
        h.hostageIds = toiletHostages(s, spot);
        emit(s, 'alarm', 'Perveesaurus locked the toilet. Rescue the occupants within five minutes!', { floor: spot.floor, x: spot.x });
      }
      return;
    }
    h.hostageIds = [...new Set(h.hostageIds.concat(toiletHostages(s, spot)))];
    h.remaining = Math.max(0, h.remaining - dt);
    if (!h.remaining) {
      releaseHostages(s, a, 'timeout');
      delete h.bombT;
      delete h.dialogueT;
      delete h.success;
      return;
    }
    if (h.phase === 'negotiating') {
      h.dialogueT = Math.max(0, h.dialogueT - dt);
      if (!h.dialogueT) {
        const success = h.success;
        delete h.dialogueT;
        delete h.success;
        if (success) {
          releaseHostages(s, a, 'freed');
          emit(s, 'sfx', null, { sfx: 'gunfire', floor: a.floor, x: a.x });
          emit(s, 'blood', null, { floor: a.floor, x: a.x, dir: 1, big: true });
          const captain = s.invasion.patrol?.members[0];
          killAlien(s, a, 'was shot after negotiating', captain?.id, 'negotiation');
          if (captain) patrolKillCelebration(s.invasion.patrol, 'tepy chuj');
        } else h.phase = 'locked';
      }
    } else if (h.phase === 'breach') {
      if (h.hostageIds.length) {
        h.phase = 'locked';
        delete h.bombT;
        return;
      }
      const team = s.invasion.patrol?.members;
      if (!team) return;
      const safeX = clamp(spot.x + (spot.x < C.WORLD_W / 2 ? 110 : -110), 6, C.WORLD_W - 6);
      for (const m of team) {
        if (m.floor !== spot.floor || m.lift || Math.abs(m.x - spot.x) < 100) {
          m.order = { type: 'move', floor: spot.floor, x: safeX, stairs: false };
        }
      }
      if (team.every((m) => !m.lift && m.floor === spot.floor && Math.abs(m.x - spot.x) >= 100)) {
        h.bombT = Math.max(0, h.bombT - dt);
        if (!h.bombT) {
          const owner = team[0].id;
          delete h.bombT;
          releaseHostages(s, a, 'freed');
          alienExplosion(s, spot.floor, spot.x, 'bomb', owner);
        }
      }
    }
  }

  function makeAlien(s, type, i) {
    const a = {
      id: s.nextId++, type, actor: true, x: INVASION_SHIP_X - 20 + i * 13, floor: TOP_FLOOR, hp: type === 'grumpol' ? 200 : type === 'peselosaurus' ? 120 : type === 'raperozaurus' ? T.raperozaurusHp : type === 'suckodoodler' ? 70 : type === 'doodlosaur' ? T.curiousHp : type === 'perveesaurus' ? T.perveesaurusHp : T.alienHp, state: 'active',
      mode: 'drop', dropT: 4.6 + i * 0.8, koT: 0, face: 1, seen: [], wp: 1, look: i % 3, cap: type === 'scoorvol' ? rint(s, 0, 2) : 0,
      smell: null, smelled: [], smellCool: 4, beam: null, say: null, sayT: 0, stairsT: 0, tx: STAIRS_CX, tf: TOP_FLOOR,
      ragT: 0, ragDir: 1, flip: 0, fallen: false, cornered: false,
    };
    if (type === 'doodlosaur') a.curiosity = { kind: 'canteen', index: 0, phase: 'travel', t: 0 };
    if (type === 'perveesaurus') a.hostage = { phase: 'travel', toiletIndex: rint(s, 0, toiletLocations(s).length - 1), hostageIds: [], remaining: 300, attempted: false };
    if (type === 'suckodoodler') a.cards = { phase: 'toilet', t: 0, step: 0, partner: 0, seat: i % 2, toilet: -1 };
    return a;
  }

  function landAlienWave(s, types, shipKind = 'saucer') {
    s.alienInvasionTriggered = true;
    const aliens = types.map((type, i) => makeAlien(s, type, i));
    if (shipKind === 'rapRocket') {
      const leader = aliens[0];
      leader.rap = { phase: 'canteen', t: 0, line: 0, toilet: -1, shotT: 3 };
      for (const [i, a] of aliens.entries()) {
        a.rapLeader = leader.id;
        a.rapOffset = i * 12;
        a.cap = 2;
      }
    }
    if (types.every((type) => type === 'suckodoodler') && aliens.length === 2) {
      aliens[0].cards.partner = aliens[1].id;
      aliens[1].cards.partner = aliens[0].id;
    }
    if (shipKind === 'peselRocket') {
      aliens.forEach((a, i) => {
        a.pesel = { phase: 'servers', partner: aliens[1 - i].id, female: i === 1,
          server: 0, toilet: -1, t: 0, quoteT: 2 + i * 3, poo: false, rewarded: false };
        a.cap = i === 0 && rnd(s) < 0.5 ? 1 : 0;
      });
    }
    if (shipKind === 'grumpolRocket') {
      aliens[0].grumpol = { phase: 'canteen', t: 0, toilet: -1, angry: false, target: null, shotT: 0, poo: false, paid: false };
    }
    for (const type of new Set(types)) unlockAchievement(s, 'alien:' + type);
    const inv = s.invasion;
    if (!inv || (inv.phase === 'done' && !inv.explosives.length && !inv.aliens.some((a) => a.dynamite) &&
        !inv.patrol?.members.some((m) => m.state === 'dead' || m.state === 'reviving'))) {
      s.invasion = { day: s.day, phase: 'landing', t: 0, partyT: 0, tick: 0, chatterT: 0,
        shipKind, shipT: 0, aliens, patrol: null, police: null, explosives: [] };
    } else {
      inv.aliens.push(...aliens);
      inv.shipKind = shipKind;
      inv.shipT = 0;
      inv.phase = 'roam';
      for (const a of inv.aliens) {
        if (aliveAlien(a) && ['surrender', 'flee', 'party', 'loot'].includes(a.mode)) {
          a.mode = 'wander';
          a.fallen = false;
          a.cornered = false;
        }
      }
      const p = inv.patrol;
      if (p) {
        p.finale = null;
        p.holdFire = false;
        if (['leaving', 'takeoff', 'gone'].includes(p.phase) && !p.retreat) {
          p.phase = 'hunt';
          p.members.forEach((m) => { m.aboard = false; m.grouped = false; m.order = null; });
        }
      }
    }
    emit(s, 'alarm', shipKind === 'bus' ? 'The Starliner 86 space bus is landing with six Doodlosaurs!' :
      'An alien craft is landing with ' + aliens.length + ' visitors!', { floor: TOP_FLOOR, x: INVASION_SHIP_X, towerSceneFocus: true });
  }

  function startInvasion(s) {
    landAlienWave(s, ['curvinox', 'curvinox', 'scoorvol', 'scoorvol']);
    emit(s, 'alarm', '🛸 ALIEN INVASION! A cringy craft is landing on the roof!', { floor: TOP_FLOOR, x: INVASION_SHIP_X, towerSceneFocus: true });
  }

  function tryAlienWaves(s) {
    if (s.day < 3) return;
    const total = s.shp + s.divineShpOffset;
    while (s.alienWaveMilestone < Math.floor(total / T.alienWaveMilestone)) {
      s.alienWaveMilestone++;
      if (rnd(s) >= T.alienWaveChance) continue;
      if (rnd(s) < 0.15 && !s.invasion?.aliens.some((a) => a.rapLeader && aliveAlien(a))) {
        landAlienWave(s, ['raperozaurus', ...Array(rint(s, 0, 2)).fill('scoorvol')], 'rapRocket');
        continue;
      }
      if (rnd(s) < 0.25 && !s.invasion?.aliens.some((a) => a.type === 'peselosaurus' && aliveAlien(a))) {
        landAlienWave(s, ['peselosaurus', 'peselosaurus'], 'peselRocket');
        continue;
      }
      const count = rint(s, 1, 3);
      landAlienWave(s, Array.from({ length: count }, () => pick(s, Object.keys(ALIEN_NAMES).filter((type) =>
        !['suckodoodler', 'raperozaurus', 'peselosaurus', 'grumpol'].includes(type) && (type !== 'perveesaurus' || s.day >= 6)))));
    }
    if (s.day < 4) return;
    while (s.macaoWaveMilestone < Math.floor(total / 7777)) {
      s.macaoWaveMilestone++;
      if (rnd(s) < 0.75) landAlienWave(s, ['suckodoodler', 'suckodoodler'], 'macaoRocket');
    }
    if (!s.curiousBusTriggered && s.minutes >= T.invasionStartSeconds * T.gameMinutesPerSecond) {
      s.curiousBusTriggered = true;
      landAlienWave(s, Array(6).fill('doodlosaur'), 'bus');
    }
    while (s.curiousWaveMilestone < Math.floor(total / T.curiousWaveMilestone)) {
      s.curiousWaveMilestone++;
      if (rnd(s) < T.alienWaveChance) landAlienWave(s, Array(6).fill('doodlosaur'), 'bus');
    }
  }

  function alienSay(a, text, secs) {
    a.say = text;
    a.sayT = secs || 1.5;
  }

  function patrolLevel(xp) {
    let level = 1;
    while (level < T.patrolXpThresholds.length && xp >= T.patrolXpThresholds[level]) level++;
    return level;
  }

  function awardPatrolXp(s, memberId) {
    const m = s.invasion?.patrol?.members.find((member) => member.id === memberId);
    if (!m) return;
    const previous = m.level;
    m.xp += T.patrolKillXp;
    s.patrolXp[m.rank] = m.xp;
    m.level = patrolLevel(m.xp);
    const gained = (m.level - previous) * T.patrolLevelBonus;
    m.maxHp += gained;
    m.maxStamina += gained;
    m.hp = Math.min(m.maxHp, m.hp + gained);
    m.stamina = Math.min(m.maxStamina, m.stamina + gained);
    if (gained) emit(s, 'good', m.name + ' reached Star Patrol level ' + m.level + '!', { floor: m.floor, x: m.x });
  }

  function killAlien(s, a, why, memberId, method) {
    delete a.inBin;
    delete a.shaftDrop;
    for (const job of s.bodySnatches.slice()) {
      if (job.kind === 'alien' && job.target === a.id) releasePatrolCarrier(s, job.carrier);
    }
    if (!aliveAlien(a)) return;
    releaseHostages(s, a, 'freed');
    if (a.lift?.phase === 'riding') {
      const e = elevById(s, a.lift.id);
      if (e) {
        e.riders = e.riders.filter((id) => id !== a.id);
        a.floor = Math.round(e.pos);
        a.x = doorX(e.idx);
      }
    }
    delete a.lift;
    a.state = 'dead';
    recordCasualty(s, ALIEN_NAMES[a.type], 'special', a.floor, a.x, why, a.id);
    unlockAchievement(s, 'alienDefeat:' + a.type);
    if (method) unlockAchievement(s, 'alienKill:' + method);
    if (['peselosaurus', 'grumpol'].includes(a.type)) shitHappens(s, 500, 'killed an allied ' + ALIEN_NAMES[a.type]);
    else positiveTask(s, 0);
    awardPatrolXp(s, memberId);
    a.hp = 0;
    if (a.type === 'raperozaurus') {
      s.money += 2000;
      s.stats.moneyDay += 2000;
      s.joyTotal += 2000;
      s.stats.joyDay += 2000;
      removeShp(s, 300);
      emit(s, 'good', 'Raperozaurus defeated: $2000, 2000 joy and -300 SHP!', { floor: a.floor, x: a.x });
    }
    a.beam = null;
    a.heldBy = null;
    addIncident(s, 'corpse', a.floor, a.x, { victim: ALIEN_NAMES[a.type], crewVictim: null, sceneVictim: true, timer: null });
    unlockAchievement(s, 'incident:corpse');
    shitHappens(s, C.INCIDENTS.corpse.shp, 'alien corpse uncollected');
    emit(s, 'alarm', ALIEN_NAMES[a.type] + ' ' + why + '. Call the coroner!', { floor: a.floor, x: a.x });
  }

  function knockOutAlien(s, a, text) {
    releaseHostages(s, a, 'freed');
    a.state = 'ko';
    a.koT = T.danielKnockoutSeconds;
    a.smell = null;
    a.sniffing = false;
    a.searching = false;
    a.beam = null;
    emit(s, 'alarm', text, { floor: a.floor, x: a.x });
  }

  function alienReserved(s, a, exceptMember) {
    return !!a.inBin || !!a.shaftDrop || !!a.heldBy && a.heldBy !== exceptMember ||
      s.bodySnatches.some((job) => job.kind === 'alien' && job.target === a.id) ||
      (s.invasion?.patrol?.members || []).some((m) => m.id !== exceptMember &&
        ['alienBin', 'alienShaft', 'alienShaftBomb'].includes(m.order?.type) && m.order.target === a.id);
  }

  // Alien aim is awful: the beam leaves at a random angle instead of going straight at the target.
  function alienBeam(s, a, targetX, d) {
    const dir = (Math.sign(targetX - a.x) || a.face || 1) * (rnd(s) < 0.15 ? -1 : 1);
    const ang = (0.2 + rnd(s) * 0.9) * (rnd(s) < 0.5 ? -1 : 1);
    a.beam = { x: targetX, ox: a.x, floor: a.floor, t: d, d, dir, ang };
  }

  function alienShoot(s, a, targetX, floor) {
    alienBeam(s, a, targetX, 0.35);
    const beam = a.beam;
    const dx = (C.BIN_X - beam.ox) * beam.dir;
    const distance = dx / Math.cos(beam.ang);
    const height = -7 + Math.sin(beam.ang) * distance;
    if (floor === a.floor && distance >= 0 && distance <= 90 && height >= -11 && height <= 0 &&
        (s.bins.some((bin) => bin.floor === floor && bin.fill > 0) ||
          s.incidents.some((mess) => mess.floor === floor && mess.type === 'mess' && mess.kind === 'litter')) &&
        !s.incidents.some((inc) => inc.type === 'fire' && inc.floor === floor && Math.abs(inc.x - C.BIN_X) < 12)) {
      startFire(s, 'alien', floor, C.BIN_X);
    }
    if (!(a.sayT > 0)) alienSay(a, 'zapp', 0.6);
    emit(s, 'scuffle', null, { floor: a.floor, x: a.x });
  }

  function alienHitPerson(s, p) {
    if (s.lovers?.ids.includes(p.id)) releaseLovers(s);
    p.seat = null;
    p.socialRemaining = 0;
    p.frozenBy = null;
    p.freezeT = 0;
    p.dining = null;
    const injury = addIncident(s, 'injury', p.floor, p.x, {
      severity: pick(s, ['medium', 'serious']),       personVictim: p.id, victim: p.name,
    });
    p.state = 'injured';
    p.injury = injury.id;
    emit(s, 'alarm', 'An alien laser hit ' + p.name + ': -' + T.alienLaserDamage + ' HP. Send medical help.', { floor: p.floor, x: p.x });
  }

  function alienHarass(s, a) {
    const targets = s.people.filter((p) => !C.PERSON_KINDS[p.kind].animal && !p.escortedBy && !p.abandoned && !p.frozenBy &&
      p.floor === a.floor && ['walkIn', 'waiting', 'walkOut'].includes(p.state))
      .concat(s.crew.filter((c) => c.hp > 0 && !c.exhausted && c.floor === a.floor && ['idle', 'walk', 'waitLift'].includes(c.state)))
      .concat(s.vale?.phase === 'active' && s.vale.floor === a.floor && s.vale.hp > 0 ? [s.vale] : [])
      .concat(s.construction && !['done', 'replacement'].includes(s.construction.phase) ?
        s.construction.builders.filter((builder) => builder.hp > 0 && builder.floor === a.floor) : []);
    a.seen = a.seen.filter((id) => targets.some((t) => t.id === id && Math.abs(t.x - a.x) < 60));
    for (const t of targets) {
      if (Math.abs(t.x - a.x) > 25 || a.seen.includes(t.id)) continue;
      a.seen.push(t.id);
      const crew = s.crew.includes(t);
      const builder = s.construction?.builders.includes(t);
      if (crew && t.role !== 'manager' && crewArrestAlien(s, a, t)) return;
      if (crew && t.role === 'manager' && rnd(s) < 0.5) {
        // the manager tries to knock the alien out
        if (rnd(s) < 0.8) knockOutAlien(s, a, t.name + ' knocked out ' + ALIEN_NAMES[a.type] + '!');
        else {
          t.stamina = 0;
          emit(s, 'alarm', t.name + ' knocked themselves out trying to stop an alien!', { floor: t.floor, x: t.x });
        }
        return;
      }
      alienSay(a, pick(s, ['BLORP!', 'ZZRT?', 'HEE-HEE!']));
      if (rnd(s) >= 0.1) continue;
      alienShoot(s, a, t.x, a.floor);
      if (rnd(s) < 0.5) {
        a.hp -= T.alienLaserDamage;
        emit(s, 'alarm', ALIEN_NAMES[a.type] + ' shot itself in the foot: -' + T.alienLaserDamage + ' HP.', { floor: a.floor, x: a.x });
        if (a.hp <= 0) killAlien(s, a, 'died of its own laser', null, 'selfLaser');
        return;
      }
      const hit = rnd(s) < 0.1;
      if (t === s.vale) {
        slimeyDamageActor(s, t, hit ? T.alienLaserDamage : 0);
        continue;
      }
      if (!hit) continue;
      if (builder) {
        t.hp = Math.max(0, t.hp - T.alienLaserDamage);
        emit(s, 'alarm', 'An alien laser hit a builder: -' + T.alienLaserDamage + ' HP.', { floor: t.floor, x: t.x });
      } else if (crew) {
        t.hp = Math.max(0, t.hp - T.alienLaserDamage);
        emit(s, 'alarm', 'An alien laser hit ' + t.name + ': -' + T.alienLaserDamage + ' HP.', { floor: t.floor, x: t.x });
      } else alienHitPerson(s, t);
    }
  }

  function alienDanielStrike(s, a) {
    const daniel = s.incidents.find((i) => i.type === 'daniel' && i.floor === a.floor && i.mode !== 'stairs' &&
      !(i.knockoutT > 0) && Math.abs(i.x - a.x) <= 14);
    if (!daniel || a.seen.includes(daniel.id)) return;
    a.seen.push(daniel.id);
    if (rnd(s) >= T.danielSpecialChance) return;
    daniel.strikeT = 0.8;
    daniel.strikeFace = Math.sign(a.x - daniel.x) || 1;
    knockOutAlien(s, a, 'Daniel S. knocked out ' + ALIEN_NAMES[a.type] + ' in a clash!');
  }

  const invasionActors = (s) => s.invasion ?
    [...s.invasion.aliens, ...(s.invasion.patrol?.members || []), ...(s.invasion.police?.officers || [])] : [];

  // Patrol members who travel together: the whole squad when leaving, otherwise the team they were ordered as.
  function patrolTeam(s, a) {
    const p = s.invasion?.patrol;
    if (!p || !p.members.includes(a)) return [a];
    if (a.grouped) return p.members.filter((m) => m.state === 'active');
    if (a.team && a.team.length > 1) {
      const team = p.members.filter((m) => m.state === 'active' && a.team.includes(m.id) &&
        m.team?.includes(a.id));
      if (team.includes(a)) return team;
    }
    return [a];
  }

  const FINALE_LINES = new Set(['My sis steals', 'alien icecream', 'do alien trick', 'crappy', 'Napier..']);

  // A patrol member says several lines in a row.
  function patrolSpeak(m, lines) {
    m.say = lines[0][0];
    m.sayT = lines[0][1];
    m.sayQ = lines.slice(1);
  }

  function patrolNoRoom(s) {
    const captain = s.invasion.patrol.members[0];
    if (!(captain.sayT > 0)) {
      captain.say = 'no room dumbasses';
      captain.sayT = 2;
    }
  }

  // The captain complains when the patrol gives up on a slow elevator and takes the stairs.
  function patrolStairsSay(s, a) {
    const captain = s.invasion?.patrol?.members[0];
    if (!a.rank || !captain || captain.sayT > 0) return;
    captain.say = 'stairs dumbasses';
    captain.sayT = 2;
  }

  // Moves an invasion actor toward a floor/x, using an elevator for longer trips and the stairs otherwise.
  function actorMove(s, a, floor, x, dt, speed, stairsSecs) {
    if (a.floor === floor) {
      a.stairsOnly = false;
      a.busyWait = 0;
      return walk(a, x, speed, dt, s);
    }
    if (a.lift?.phase === 'riding') return false;
    if (a.liftCool > 0) a.liftCool = Math.max(0, a.liftCool - dt);
    const blocked = fireActive(s) || s.fireLockdown || powerOut(s);
    const longTrip = Math.abs(floor - a.floor) >= 3;
    const team = patrolTeam(s, a);
    // a team waits for a cab with room for all of them; after waitMax seconds it gives up and takes the stairs
    if (team.length > 1 && !a.lift && !a.stairsOnly && a.liftCool > 0 && !blocked && longTrip) {
      a.busyWait = (a.busyWait || 0) + dt;
      if (a.busyWait >= (a.waitMax || 14)) {
        a.busyWait = 0;
        a.stairsOnly = true;
        a.liftFailed = true;
        patrolStairsSay(s, a);
      }
      return false;
    }
    if (!a.lift && !a.stairsOnly && !a.liftCool && !blocked && longTrip) {
      const direct = s.elevators.filter((el) => !el.service && usable(el) && serves(el, a.floor) && serves(el, floor))
        .sort((m, n) => legCost(s, m, a.floor, floor) - legCost(s, n, a.floor, floor))[0];
      const e = direct || null;
      const need = team.filter((m) => m.lift?.phase !== 'riding').length;
      if (e && !e.manualStop && e.riders.length + need <= capacity(e)) a.lift = { id: e.id, leg: floor, phase: 'walking', wait: 0 };
      else {
        a.liftCool = 6;
        if (e && team.length > 1) patrolNoRoom(s);
      }
    }
    if (a.lift) {
      const e = elevById(s, a.lift.id);
      const timedOut = a.lift.wait >= (a.waitMax || 14);
      if (e && a.lift.leg !== floor && usable(e)) {
        delete a.lift;
        a.liftCool = 0;
        return false;
      }
      if (!e || !usable(e) || e.manualStop || blocked || timedOut || a.lift.leg !== floor) {
        delete a.lift;
        a.liftCool = 15;
        if (timedOut) {
          a.stairsOnly = true;
          a.liftFailed = true;
          patrolStairsSay(s, a);
        }
      } else {
        if (a.lift.phase === 'walking' && walk(a, doorX(e.idx), speed, dt, s)) {
          a.lift.phase = 'waiting';
          crewHallCall(e, a.floor);
        } else if (a.lift.phase === 'waiting') {
          a.lift.wait += dt;
          crewHallCall(e, a.floor);
        }
        return false;
      }
    }
    if (walk(a, STAIRS_CX, speed, dt, s)) {
      a.stairsT = (a.stairsT || 0) + dt;
      if (a.stairsT >= stairsSecs) {
        a.stairsT = 0;
        a.floor += Math.sign(floor - a.floor);
      }
    }
    return false;
  }

  // While riding the actor is frozen; a broken cab frees them after a while.
  function actorRiding(s, a, dt) {
    if (a.lift?.phase !== 'riding') return false;
    const e = elevById(s, a.lift.id);
    // trapped in a broken cab: stay put until the rescue team frees everybody
    const awaitingRescue = e && e.broken && s.incidents.some((inc) => inc.type === 'trapped' && inc.elev === e.id);
    if (awaitingRescue) a.lift.stuck = 0;
    else if (!e || !usable(e)) {
      a.lift.stuck = (a.lift.stuck || 0) + dt;
      if (a.lift.stuck > 8) {
        if (e) {
          e.riders = e.riders.filter((id) => id !== a.id);
          a.floor = Math.round(e.pos);
          a.x = doorX(e.idx);
        }
        delete a.lift;
        a.liftCool = 15;
      }
    }
    return true;
  }

  function alienMove(s, a, floor, x, dt) {
    if (a.dynamite && !a.lift) a.stairsOnly = true;
    return actorMove(s, a, floor, x, dt, T.walkSpeed * (a.mode === 'flee' ? 1.2 : 1.4), T.stairsSecondsPerFloor * 0.5);
  }

  function updateAlienDining(s, a, dt) {
    const now = (s.day - 1) * T.shiftMinutes + s.minutes;
    if (!a.alienMeal) {
      const rng = { seed: (s.seed ^ Math.imul(a.id, 0x9e3779b9)) >>> 0 };
      a.alienMeal = { phase: 'waiting', nextDue: now + rint(rng, 30, 180), timer: 0, x: C.CANTEEN.x };
    }
    const meal = a.alienMeal;
    if (a.showerVisit) {
      const visit = a.showerVisit;
      if (visit.phase === 'travel') {
        if (alienMove(s, a, visit.floor, C.SHOWER.x - 12, dt)) {
          visit.phase = 'queue';
          visit.order = s.nextId++;
        }
      } else updateActorShower(s, a, dt);
      return true;
    }
    if (meal.phase === 'waiting') {
      if (now < meal.nextDue || s.invasion.phase !== 'roam' ||
          a.mode === 'flee' || a.mode === 'surrender' || a.lift ||
          a.type === 'perveesaurus' && !['travel', 'wait'].includes(a.hostage.phase) ||
          a.type === 'doodlosaur' && a.curiosity.phase !== 'travel' ||
          a.type === 'suckodoodler' && !['toilet', 'canteen'].includes(a.cards.phase)) return false;
      meal.phase = 'travel';
      meal.x = pick(s, [43, C.CANTEEN.x]);
      meal.nextDue = now + rint(s, 120, 300);
    }
    if (meal.phase === 'travel') {
      if (alienMove(s, a, C.CANTEEN.floor, meal.x, dt)) {
        meal.phase = 'eating';
        meal.timer = canteenMealDuration(s);
        requestCanteenSeat(s, a);
      }
    } else if (meal.phase === 'eating') {
      if (s.incidents.some((inc) => inc.type === 'fire' && inc.floor === a.floor)) {
        meal.phase = 'waiting';
        meal.timer = 0;
        return true;
      }
      if (!updateCanteenSeat(s, a, dt)) return true;
      meal.timer = Math.max(0, meal.timer - dt);
      if (meal.timer <= 1e-7) {
        meal.phase = 'waiting';
        meal.timer = 0;
      }
    }
    return true;
  }

  const CURIOUS_KINDS = ['canteen', 'tree', 'bin', 'dispenser', 'elevator', 'server'];
  const CABIN_COMPLAINTS = ['co tu tak śmierdzi??', 'Aaa, to on!', 'Wali jak nie myta dupa',
    'Skąd wiesz jak wali niemyta dupa?', 'Yyyy, spierdalaj', 'Niech ktoś wezwie pomoc', 'duszę się od tego smrodu'];

  function curiousPlaces(s, kind) {
    if (kind === 'canteen') return [{ floor: C.CANTEEN.floor, x: 43 }];
    if (kind === 'tree') return s.furniture.map((item, index) => ({ ...item, index })).filter((item) => item.kind === 'tree');
    if (kind === 'bin') return s.bins;
    if (kind === 'dispenser') return s.dispensers;
    if (kind === 'server') return C.FLOOR_TYPES.flatMap((type, floor) => type === 'servers' ? [{ floor, x: 54 }] : []);
    return s.elevators.map((e, index) => ({ floor: Math.round(e.pos), x: doorX(e.idx), index }));
  }

  function nextCuriosity(s, a) {
    const kind = CURIOUS_KINDS[(CURIOUS_KINDS.indexOf(a.curiosity.kind) + 1) % CURIOUS_KINDS.length];
    const places = curiousPlaces(s, kind);
    a.curiosity = { kind, index: rint(s, 0, places.length - 1), phase: 'travel', t: 0 };
  }

  function curiousAccident(s, a) {
    if (rnd(s) >= T.curiousAccidentChance) return;
    a.accidentT = 1;
    a.accidentKind = pick(s, ['shock', 'burn', 'bump', 'dirty']);
    a.hp = Math.max(0, a.hp - 5);
    if (a.accidentKind === 'dirty') markStains(s, a, { pee: true });
    emit(s, 'alarm', 'Doodlosaur had a curiosity accident: -5 HP.', { floor: a.floor, x: a.x });
    if (a.hp <= 0) killAlien(s, a, 'had one curiosity accident too many', null, 'accident');
  }

  function curiousInteraction(s, a) {
    const q = a.curiosity;
    if (q.kind === 'tree') {
      alienSay(a, 'la la la... drogi pamiętniczku...', 3);
      if (!s.incidents.some((inc) => inc.type === 'mess' && inc.floor === a.floor && Math.abs(inc.x - a.x) < 12)) {
        addIncident(s, 'mess', a.floor, a.x, { kind: 'alien pee', foul: true });
      }
      const gift = s.furniture.find((item) => item.kind === 'present' && item.floor === a.floor && Math.abs(item.x - a.x) <= 24);
      if (gift) gift.soiled = true;
      shitHappens(s, 5, 'Doodlosaur sang to a tree and peed on its presents');
      const roll = rnd(s);
      if (roll < T.curiousTreeFireChance) startFire(s, 'alien', a.floor, a.x);
      else if (roll < T.curiousTreeFireChance + T.curiousTreeKoChance) knockOutAlien(s, a, 'Doodlosaur knocked itself out while singing.');
    } else if (q.kind === 'bin') {
      const bin = s.bins[q.index];
      bin.dirty = true;
      shitHappens(s, 3, 'Doodlosaur peed in a litter bin');
    } else if (q.kind === 'dispenser') {
      const d = s.dispensers[q.index];
      if (!d.broken && rnd(s) < T.curiousDispenserBreakChance * (s.upgrades.dispenserBios ? 0.5 : 1)) {
        d.broken = true;
        addIncident(s, 'dispenserfault', d.floor, d.x, { dispenser: q.index });
      } else {
        for (const key of Object.keys(d.stock)) d.stock[key] = Math.max(0, d.stock[key] - 1);
        shitHappens(s, 3, 'Doodlosaur emptied dispenser stock');
      }
    } else if (q.kind === 'server') {
      alienSay(a, 'Hmmm, a cóż to pamiętniczku', 3);
      if (!s.incidents.some((inc) => inc.type === 'overheat' && inc.floor === a.floor)) addIncident(s, 'overheat', a.floor, a.x);
    } else if (q.kind === 'elevator') {
      const e = s.elevators[q.index];
      if (!a.dynamite && usable(e) && !e.manualStop && e.phase === 'idle' && e.riders.length < capacity(e) &&
          Math.abs(e.pos - a.floor) < 0.05 && !s.incidents.some((inc) => inc.elev === e.id && inc.type === 'trapped')) {
        a.lift = { id: e.id, leg: a.floor, phase: 'riding', wait: 0 };
        e.riders.push(a.id);
        e.soiled = 'pee';
        e.dirt = Math.min(100, e.dirt + 25);
        a.rescued = false;
        a.cabinSayT = 0;
        a.complaintT = 0;
        breakdown(s, e, e.pos);
        emit(s, 'alarm', 'Doodlosaur is stuck in elevator ' + e.id + '. Star Patrol must wait for rescue.', { floor: a.floor, x: a.x });
      }
    }
    curiousAccident(s, a);
  }

  function updateCuriousAlien(s, a, dt) {
    const q = a.curiosity;
    if (q.kind === 'canteen' && q.phase === 'sit' && a.floor !== C.CANTEEN.floor) {
      q.phase = 'travel';
      q.t = 0;
      delete a.canteenSeat;
    }
    const places = curiousPlaces(s, q.kind);
    const spot = places[q.index];
    if (!spot) { nextCuriosity(s, a); return; }
    if (q.phase === 'travel') {
      if (alienMove(s, a, spot.floor, spot.x, dt)) {
        q.phase = q.kind === 'canteen' ? 'sit' : 'inspect';
        q.t = 0;
        if (q.kind === 'canteen') requestCanteenSeat(s, a);
        alienSay(a, q.kind === 'server' ? 'Hmmm, a cóż to pamiętniczku' : 'drogi pamiętniczku...', 3);
      }
      return;
    }
    if (q.kind === 'canteen' && q.phase === 'sit' && !updateCanteenSeat(s, a, dt)) return;
    q.t += dt;
    if (q.kind === 'tree' && q.t > 1 && !(a.sayT > 0)) alienSay(a, 'la la la...', 2);
    if (q.t < (q.phase === 'sit' ? 10 : T.curiousInspectSeconds)) return;
    if (['bin', 'dispenser', 'elevator'].includes(q.kind)) alienSay(a, 'interesujące', 3);
    curiousInteraction(s, a);
    nextCuriosity(s, a);
  }

  function alienNeedsRescue(s, a) {
    return a.lift?.phase === 'riding' && s.incidents.some((inc) => inc.type === 'trapped' && inc.elev === a.lift.id);
  }

  function fleeX() {
    return C.WORLD_W / 2;
  }

  function crewArrestAlien(s, a, c) {
    if (!a.tried) a.tried = [];
    if (a.tried.includes(c.id)) return false;
    a.tried.push(c.id);
    if (rnd(s) >= T.crewArrestChance) return false;
    if (a.state === 'ko') {
      a.state = 'arrested';
      positiveTask(s, 0);
      a.beam = null;
      emit(s, 'good', c.name + ' arrested the knocked-out ' + ALIEN_NAMES[a.type] + '.', { floor: a.floor, x: a.x });
      return true;
    }
    if (rnd(s) < 0.4) {
      knockOutAlien(s, a, c.name + ' tackled ' + ALIEN_NAMES[a.type] + ' and knocked it out!');
      return true;
    }
    alienShoot(s, a, c.x, a.floor);
    if (rnd(s) < 0.5) {
      c.hp = Math.max(0, c.hp - T.alienLaserDamage);
      emit(s, 'alarm', ALIEN_NAMES[a.type] + ' shot ' + c.name + ' while resisting arrest: -' + T.alienLaserDamage + ' HP.', { floor: c.floor, x: c.x });
    } else emit(s, 'info', c.name + ' tried to arrest ' + ALIEN_NAMES[a.type] + ' but it got away.', { floor: c.floor, x: c.x });
    return true;
  }

  function randomAlienWaypoint(s, from) {
    const lo = Math.max(0, (from ?? 12) - 8);
    const hi = Math.min(TOP_FLOOR, (from ?? 12) + 8);
    return { floor: rint(s, lo, hi), x: pick(s, [...C.LEFT_DOORS, ...C.RIGHT_DOORS]) };
  }

  const MACAO_LINES = ['makao', 'spierdalaj mam piki', 'to ty spierdalaj, ja mam wszystkie piki',
    'oddawaj dwa złote', 'celujesz we mnie zdrajco?', 'bleeeee',
    'a nie chciałeś pożyczyć zdrajco', 'będzie na korek do pryty'];

  function updateMacaoAlien(s, a, dt) {
    const scene = a.cards;
    const partner = s.invasion.aliens.find((other) => other.id === scene.partner);
    if (scene.phase === 'cards' && a.floor !== C.CANTEEN.floor) {
      scene.phase = 'canteen';
      scene.t = 0;
      delete a.canteenSeat;
    }
    a.retaliationT = Math.max(0, (a.retaliationT || 0) - dt);
    const target = (s.invasion.patrol?.phase === 'hunt' && s.invasion.patrol.members.find((m) =>
      m.hp > 0 && !m.aboard && !m.lift && m.floor === a.floor && Math.abs(m.x - a.x) < 90)) ||
      (s.vale?.phase === 'active' && s.vale.floor === a.floor && s.vale.hp > 0 &&
        Math.abs(s.vale.x - a.x) < 90 ? s.vale : null);
    if (target && a.retaliationT === 0 && scene.phase !== 'using') {
      a.retaliationT = 3;
      if (target.selfPreservation && target.state === 'active') {
        target.defenseTarget = a.id;
        target.defenseT = 3;
      }
      a.beam = { ox: a.x, x: target.x, floor: a.floor, t: 0.35, d: 0.35, target: target.id };
      const hit = rnd(s) < 0.05;
      if (target === s.vale) slimeyDamageActor(s, target, hit ? 6 : 0);
      else if (hit) {
        target.hp = Math.max(0, target.hp - 6);
        emit(s, 'alarm', 'Suckodoodler shot ' + target.name + ': -6 HP.', { floor: a.floor, x: a.x });
      }
    }
    if (scene.phase === 'toilet') {
      const spots = toiletLocations(s);
      let spot = spots[scene.toilet];
      if (!spot || !toiletAvailable(s, spot.floor)) {
        const available = spots.map((toilet, index) => ({ toilet, index })).filter(({ toilet }) =>
          toiletAvailable(s, toilet.floor)).sort((m, n) => Math.abs(m.toilet.floor - a.floor) - Math.abs(n.toilet.floor - a.floor));
        if (!available.length) {
          scene.t += dt;
          if (scene.t >= 30) scene.phase = 'canteen';
          return;
        }
        scene.toilet = available[0].index;
        spot = available[0].toilet;
      }
      if (alienMove(s, a, spot.floor, spot.x, dt) && toiletAvailable(s, spot.floor)) {
        scene.phase = 'using';
        scene.t = 15;
      }
      return;
    }
    if (scene.phase === 'using') {
      scene.t = Math.max(0, scene.t - dt);
      if (scene.t === 0) {
        if (!toiletJammed(s, a.floor) && rnd(s) < C.CANTEEN.jamChance) addIncident(s, 'toiletjam', a.floor, a.x);
        scene.phase = 'canteen';
      }
      return;
    }
    if (scene.phase === 'canteen') {
      if (alienMove(s, a, C.CANTEEN.floor, C.CANTEEN.x + (scene.seat ? 14 : -14), dt)) {
        scene.phase = 'cards';
        scene.t = 0;
        requestCanteenSeat(s, a);
      }
      return;
    }
    if (scene.phase === 'cards') {
      if (!partner || (scene.step < 6 && !aliveAlien(partner))) { scene.phase = 'roof'; return; }
      if (!updateCanteenSeat(s, a, dt)) return;
      if (scene.seat !== 0 || (scene.step < 6 && (partner.cards.phase !== 'cards' ||
          partner.canteenSeat?.seat == null || partner.x !== partner.canteenSeat.seat))) return;
      scene.t += dt;
      if (scene.t < 60 + scene.step * 3) return;
      const speaker = [1, 0, 1, 0, 1, 1, 0, 0][scene.step] ? partner : a;
      alienSay(speaker, MACAO_LINES[scene.step], 3);
      emit(s, 'info', 'Suckodoodler: ' + MACAO_LINES[scene.step], { floor: speaker.floor, x: speaker.x });
      scene.step++;
      if (scene.step === 6) {
        a.beam = { ox: a.x, x: partner.x, floor: a.floor, t: 0.35, d: 0.35 };
        killAlien(s, partner, 'was shot during Macao', null, 'alienLaser');
        partner.ragT = 2;
        partner.ragDir = 1;
        emit(s, 'blood', null, { floor: partner.floor, x: partner.x, size: 2 });
      }
      if (scene.step === 8) { scene.phase = 'roof'; scene.t = 0; }
      return;
    }
    if (scene.phase === 'roof' && alienMove(s, a, TOP_FLOOR, INVASION_SHIP_X, dt)) {
      scene.phase = 'pickup';
      scene.t = 0;
    } else if (scene.phase === 'pickup') {
      scene.t += dt;
      if (scene.t >= 4) {
        a.state = 'departed';
        emit(s, 'info', 'The Macao rocket picked up the surviving Suckodoodler.', { floor: TOP_FLOOR, x: a.x });
      }
    }
  }

  const RAP_LINES = ['yo yo yo madafakas', 'the king is here', 'uff ufff cyk', 'yo yo yo',
    'Elo na rejonie', 'Yo yo yo', 'Ósma mila czekaj chwila', 'Hwdp', 'Prosto z ulicy wieśki'];
  const RAP_TAGS = ['HWDP', 'manager sucks', 'Rapazaur bitches'];

  function updateRapLaser(s, a, dt) {
    const scene = a.rap;
    scene.shotT = Math.max(0, scene.shotT - dt);
    if (scene.shotT > 0) return;
    const targets = slimeyTargets(s, a).filter((target) => Math.abs(target.x - a.x) <= 90);
    if (!targets.length) return;
    scene.shotT = 3;
    const target = pick(s, targets);
    a.beam = { ox: a.x, x: target.x, floor: a.floor, t: 0.35, d: 0.35 };
    if (target.selfPreservation && target.state === 'active') {
      target.defenseTarget = a.id;
      target.defenseT = 3;
    }
    if (rnd(s) >= T.raperozaurusLaserChance) return;
    slimeyDamageActor(s, target, T.raperozaurusLaserDamage);
    if (s.crew.includes(target) && target.hp === 0 && target.state !== 'down') {
      releaseCrewService(s, target, target.task);
      Object.assign(target, { state: 'down', goal: null, goalQueue: [], task: null, follow: null,
        seat: null, socialRemaining: 0, wcRemaining: 0, mealRemaining: 0, exhausted: false, sleepRemaining: 0 });
      addIncident(s, 'injury', target.floor, target.x,
        { severity: 'serious', crewVictim: target.id, victim: target.name });
    }
    emit(s, 'alarm', 'Raperozaurus hit ' + (target.name || 'a target') + ': -7 HP.', { floor: target.floor, x: target.x });
  }

  function updateRapAlien(s, a, dt) {
    const leader = s.invasion.aliens.find((other) => other.id === a.rapLeader);
    if (a !== leader) {
      if (!leader || !aliveAlien(leader)) {
        if (actorMove(s, a, TOP_FLOOR, INVASION_SHIP_X, dt, T.walkSpeed * 0.7, T.stairsSecondsPerFloor)) {
          a.state = 'departed';
        }
      } else if (leader.rap.phase === 'pickup') {
        if (actorMove(s, a, TOP_FLOOR, INVASION_SHIP_X, dt, T.walkSpeed * 0.7, T.stairsSecondsPerFloor)) a.rapReady = true;
        else delete a.rapReady;
      } else {
        actorMove(s, a, leader.floor, clamp(leader.x + a.rapOffset, 6, C.WORLD_W - 6),
          dt, T.walkSpeed * 1.4, T.stairsSecondsPerFloor * 0.5);
      }
      return;
    }
    const scene = a.rap;
    updateRapLaser(s, a, dt);
    if (scene.phase === 'canteen') {
      if (alienMove(s, a, C.CANTEEN.floor, C.CANTEEN.x, dt)) {
        scene.phase = 'concert';
        scene.t = 0;
        alienSay(a, RAP_LINES[scene.line++], 3);
      }
    } else if (scene.phase === 'concert') {
      scene.t += dt;
      const joy = 5 * dt;
      s.joyTotal += joy;
      s.stats.joyDay += joy;
      if (scene.line < RAP_LINES.length && scene.t >= scene.line * 3) alienSay(a, RAP_LINES[scene.line++], 3);
      if (scene.t >= RAP_LINES.length * 3) {
        scene.phase = 'toilet';
        scene.t = 0;
        const toilets = toiletLocations(s);
        scene.toilet = toilets.reduce((best, spot, i) =>
          Math.abs(spot.floor - a.floor) < Math.abs(toilets[best].floor - a.floor) ? i : best, 0);
      }
    } else if (scene.phase === 'toilet') {
      const toilet = toiletLocations(s)[scene.toilet];
      if (alienMove(s, a, toilet.floor, toilet.x, dt)) {
        scene.phase = 'tagging';
        scene.t = 0;
        if (rnd(s) < 0.35) {
          addIncident(s, 'mess', a.floor, a.x, { kind: 'alien poo', foul: true });
          alienSay(a, 'Check my shit', 3);
        }
      }
    } else if (scene.phase === 'tagging') {
      scene.t += dt;
      if (scene.t >= 4) {
        addIncident(s, 'mess', a.floor, a.x, { kind: 'graffiti', tag: pick(s, RAP_TAGS) });
        scene.phase = 'return';
        scene.t = 0;
      }
    } else if (scene.phase === 'return') {
      if (actorMove(s, a, TOP_FLOOR, INVASION_SHIP_X, dt, T.walkSpeed * 0.7, T.stairsSecondsPerFloor)) {
        scene.phase = 'pickup';
        scene.t = 0;
      }
    } else if (scene.phase === 'pickup') {
      scene.t = Math.min(180, scene.t + dt);
      const companions = s.invasion.aliens.filter((other) => other !== a && other.rapLeader === a.id && other.state === 'active');
      if (scene.t >= 4 && (companions.every((other) => other.rapReady && other.floor === TOP_FLOOR &&
          other.x === INVASION_SHIP_X) || scene.t >= 180)) {
        companions.filter((other) => other.rapReady && other.floor === TOP_FLOOR &&
          other.x === INVASION_SHIP_X).forEach((other) => { other.state = 'departed'; });
        a.state = 'departed';
        emit(s, 'info', 'Raperozaurus escaped in the rocket. No defeat reward.', { floor: a.floor, x: a.x });
      }
    }
  }

  const PESELOSAURUS_LINES = [
    'My back has its own pension plan.',
    'My knee predicts tax increases.',
    'In my day the soup had flavour!',
    'They tax the bitcoin and the vitamins!',
    'I remember when my joints were quiet.',
    'The food was better before the asteroid.',
    'Is this a server or my blood pressure?',
    'We came for bitcoin, not a medical bill!',
  ];

  function visitorMoney(s, a) {
    s.money += 20;
    s.stats.moneyDay += 20;
    emit(s, 'good', ALIEN_NAMES[a.type] + ' left $20 for the tower!', { floor: a.floor, x: a.x });
    emit(s, 'float', '+$20', { floor: a.floor, x: a.x, color: '#9cff9c' });
  }

  function grumpolAttacked(a, attackerId) {
    if (!a.grumpol || a.state !== 'active') return;
    a.grumpol.angry = true;
    a.grumpol.target = attackerId ?? null;
    delete a.canteenSeat;
    if (!a.grumpol.poo) {
      a.grumpol.phase = 'canteen';
      a.grumpol.t = 0;
    }
  }

  function updateGrumpol(s, a, dt) {
    const visit = a.grumpol;
    visit.shotT = Math.max(0, visit.shotT - dt);
    if (visit.angry && visit.target !== null && visit.phase !== 'return' && visit.phase !== 'pickup') {
      const target = s.invasion.patrol?.members.find((m) => m.id === visit.target);
      if (!target || target.state !== 'active' || target.hp <= 0) {
        alienSay(a, 'Whaaa bitch', 3);
        visit.target = null;
        visit.phase = 'return';
      } else if (target.floor !== a.floor || Math.abs(target.x - a.x) > 90 || target.lift) {
        alienMove(s, a, target.floor, target.x, dt);
        return;
      } else {
        a.face = Math.sign(target.x - a.x) || a.face;
        if (visit.shotT === 0) {
          visit.shotT = 3;
          a.beam = { ox: a.x, x: target.x, floor: a.floor, t: 0.35, d: 0.35, target: target.id };
          if (target.selfPreservation) { target.defenseTarget = a.id; target.defenseT = 3; }
          if (rnd(s) < 0.3) {
            slimeyDamageActor(s, target, 7);
            emit(s, 'alarm', 'Grumpol hit ' + target.name + ': -7 HP.', { floor: target.floor, x: target.x });
            if (target.hp <= 0 || target.state !== 'active') {
              alienSay(a, 'Whaaa bitch', 3);
              visit.target = null;
              visit.phase = 'return';
            }
          }
        }
        return;
      }
    }
    if (visit.phase === 'canteen') {
      if (alienMove(s, a, C.CANTEEN.floor, C.CANTEEN.x, dt)) {
        visit.phase = 'eating';
        visit.t = canteenMealDuration(s);
        requestCanteenSeat(s, a);
      }
    } else if (visit.phase === 'eating') {
      if (a.floor !== C.CANTEEN.floor) {
        visit.phase = 'canteen';
        visit.t = 0;
        delete a.canteenSeat;
      } else if (updateCanteenSeat(s, a, dt)) {
        visit.t = Math.max(0, visit.t - dt);
        if (visit.t === 0) { visit.phase = 'toilet'; delete a.canteenSeat; }
      }
    } else if (visit.phase === 'toilet') {
      const spots = toiletLocations(s);
      let toilet = spots[visit.toilet];
      if (!toilet || !toiletAvailable(s, toilet.floor)) {
        const available = spots.map((spot, index) => ({ spot, index }))
          .filter(({ spot }) => toiletAvailable(s, spot.floor))
          .sort((left, right) => Math.abs(left.spot.floor - a.floor) - Math.abs(right.spot.floor - a.floor));
        if (!available.length) return;
        visit.toilet = available[0].index;
        toilet = available[0].spot;
      }
      if (alienMove(s, a, toilet.floor, toilet.x, dt) && toiletAvailable(s, toilet.floor)) {
        visit.phase = 'using';
        visit.t = 15;
      }
    } else if (visit.phase === 'using') {
      visit.t = Math.max(0, visit.t - dt);
      if (visit.t === 0) visit.phase = 'return';
    } else if (visit.phase === 'return') {
      if (!visit.paid) {
        visit.paid = true;
        visitorMoney(s, a);
        if (visit.poo) {
          startBodilyAnimation(a, 'poo');
          emit(s, 'alienExplosion', null, { floor: a.floor, x: a.x, big: true, poo: true });
        }
      }
      if (alienMove(s, a, TOP_FLOOR, INVASION_SHIP_X, dt)) {
        visit.phase = 'pickup';
        visit.t = 0;
      }
    } else if (visit.phase === 'pickup') {
      visit.t = Math.min(4, visit.t + dt);
      if (visit.t >= 4) a.state = 'departed';
    }
  }

  function updatePeselosaurus(s, a, dt) {
    const visit = a.pesel;
    const partner = s.invasion.aliens.find((other) => other.id === visit.partner);
    visit.quoteT = Math.max(0, visit.quoteT - dt);
    if (visit.quoteT === 0) {
      alienSay(a, pick(s, PESELOSAURUS_LINES), 3);
      visit.quoteT = 8 + rnd(s) * 8;
    }
    if (visit.female && partner?.state === 'active' && !partner.fallen && !partner.heldBy &&
        !partner.lift && partner.mode !== 'drop' && visit.phase === partner.pesel.phase &&
        ['servers', 'canteen', 'return'].includes(visit.phase) &&
        (visit.phase !== 'servers' || visit.server === partner.pesel.server) &&
        (a.floor !== partner.floor || Math.abs(a.x - partner.x) > 22)) {
      actorMove(s, a, partner.floor, clamp(partner.x - 8, 6, C.WORLD_W - 6), dt,
        T.walkSpeed * (visit.poo ? 2.2 : 1.4), T.stairsSecondsPerFloor * 0.5);
      return;
    }
    if (visit.phase === 'servers') {
      const servers = curiousPlaces(s, 'server');
      const server = servers[visit.server];
      if (!server) {
        visit.phase = 'canteen';
      } else if (alienMove(s, a, server.floor, server.x, dt)) {
        if (!s.incidents.some((inc) => inc.type === 'overheat' && inc.floor === server.floor)) {
          addIncident(s, 'overheat', server.floor, server.x);
        }
        visit.server++;
      }
    } else if (visit.phase === 'canteen') {
      if (alienMove(s, a, C.CANTEEN.floor, C.CANTEEN.x, dt)) {
        visit.phase = 'eating';
        visit.t = 90;
        requestCanteenSeat(s, a);
      }
    } else if (visit.phase === 'eating') {
      if (a.floor !== C.CANTEEN.floor) {
        visit.phase = 'canteen';
        visit.t = 0;
        delete a.canteenSeat;
      } else if (updateCanteenSeat(s, a, dt)) {
        visit.t = Math.max(0, visit.t - dt);
        if (visit.t === 0) {
          visit.phase = 'toilet';
          delete a.canteenSeat;
        }
      }
    } else if (visit.phase === 'toilet') {
      const spots = toiletLocations(s);
      let toilet = spots[visit.toilet];
      if (!toilet || !toiletAvailable(s, toilet.floor)) {
        const available = spots.map((spot, index) => ({ spot, index }))
          .filter(({ spot }) => toiletAvailable(s, spot.floor))
          .sort((left, right) => Math.abs(left.spot.floor - a.floor) - Math.abs(right.spot.floor - a.floor));
        if (!available.length) return;
        visit.toilet = available[0].index;
        toilet = available[0].spot;
      }
      if (alienMove(s, a, toilet.floor, toilet.x, dt) && toiletAvailable(s, toilet.floor)) {
        visit.phase = 'using';
        visit.t = 15;
      }
    } else if (visit.phase === 'using') {
      visit.t = Math.max(0, visit.t - dt);
      if (visit.t === 0) visit.phase = 'return';
    } else if (visit.phase === 'return') {
      const arrived = visit.poo ?
        actorMove(s, a, TOP_FLOOR, INVASION_SHIP_X, dt, T.walkSpeed * 2.2, T.stairsSecondsPerFloor * 0.35) :
        alienMove(s, a, TOP_FLOOR, INVASION_SHIP_X, dt);
      if (arrived) {
        visit.phase = 'pickup';
        visit.t = 0;
        if (!visit.paid) {
          visit.paid = true;
          visitorMoney(s, a);
        }
        if (visit.poo) {
          startBodilyAnimation(a, 'poo');
          emit(s, 'alienExplosion', null, { floor: a.floor, x: a.x, big: true, poo: true });
        }
        if (visit.poo && !visit.rewarded) {
          visit.rewarded = true;
          if (partner?.pesel) partner.pesel.rewarded = true;
          s.joyTotal += 2000;
          s.stats.joyDay += 2000;
          emit(s, 'good', 'Peselosaurus made it to the rocket: 2000 joy!', { floor: a.floor, x: a.x });
        }
      }
    } else if (visit.phase === 'pickup') {
      visit.t = Math.min(90, visit.t + dt);
      if (visit.t >= 4 && (!partner || partner.state !== 'active' || partner.pesel.phase === 'pickup' || visit.t >= 90)) {
        a.state = 'departed';
      }
    }
  }

  function updateAlien(s, a, dt) {
    const inv = s.invasion;
    if (a.burning || a.burnInjury) return;
    if (a.state === 'active' && !a.heldBy && !a.inBin && !a.shaftDrop && a.lift?.phase !== 'riding' &&
        s.incidents.some((fire) => fire.type === 'fire' && fire.floor === a.floor &&
          Math.abs(a.x - fire.x) <= fireRadius(fire))) {
      walk(a, a.x, T.walkSpeed, dt, s);
      return;
    }
    updateBodilyAnimation(a, dt);
    if (a.state !== 'active' || a.fallen || a.heldBy || ['drop', 'surrender', 'flee'].includes(a.mode)) {
      if (a.showerVisit && a.showerVisit.phase !== 'travel') {
        a.showerVisit.phase = 'travel';
        a.showerVisit.order = null;
        a.showerVisit.timer = 0;
      }
      if (a.alienMeal?.phase === 'eating') {
        a.alienMeal.phase = 'waiting';
        a.alienMeal.timer = 0;
      }
    }
    if (a.pervConversation && (a.state !== 'active' || a.heldBy || a.lift || a.hostage?.phase !== 'travel')) {
      delete a.pervConversation;
    }
    if (a.sayT > 0) a.sayT = Math.max(0, a.sayT - dt);
    if (a.beam) {
      a.beam.t -= dt;
      if (a.beam.t <= 0) a.beam = null;
    }
    if (a.flip > 0) a.flip = Math.max(0, a.flip - dt);
    if (a.accidentT > 0) a.accidentT = Math.max(0, a.accidentT - dt);
    if (a.cabinSayT > 0) a.cabinSayT = Math.max(0, a.cabinSayT - dt);
    if (a.shaftDrop) {
      const drop = a.shaftDrop;
      drop.t = Math.min(4, drop.t + dt);
      a.floor = Math.round(drop.from + (C.MIN_FLOOR - drop.from) * drop.t / 4);
      if (drop.t >= 4) {
        delete a.shaftDrop;
        if (drop.bomb) alienExplosion(s, a.floor, a.x, 'bomb', drop.owner);
        else killAlien(s, a, 'fell down the service shaft', drop.owner, 'shaft');
      }
      return;
    }
    if (a.inBin || a.heldBy && (s.invasion.patrol?.members || []).some((m) =>
        m.id === a.heldBy && ['alienBin', 'alienShaft', 'alienShaftBomb'].includes(m.order?.type))) {
      a.koT = Math.max(0, a.koT - dt);
      if (a.koT <= 0) {
        if (a.inBin) {
          delete a.inBin;
          emit(s, 'info', ALIEN_NAMES[a.type] + ' woke up and climbed out of the bin.', { floor: a.floor, x: a.x });
        }
        a.heldBy = null;
        a.state = 'active';
      }
      return;
    }
    if (a.heldBy) return;
    if (a.type === 'doodlosaur' && alienNeedsRescue(s, a)) {
      a.complaintT = (a.complaintT || 0) - dt;
      const e = elevById(s, a.lift.id);
      if (a.complaintT <= 0 && e.riders.some((id) => s.people.some((p) => p.id === id && !C.PERSON_KINDS[p.kind].animal))) {
        a.complaintT = 4;
        a.cabinSay = pick(s, CABIN_COMPLAINTS);
        a.cabinSayT = 3;
        emit(s, 'info', a.cabinSay, { floor: a.floor, x: doorX(e.idx) });
      }
    }
    if (actorRiding(s, a, dt)) return;
    if (a.ragT > 0) {
      a.ragT = Math.max(0, a.ragT - dt);
      if (a.state === 'active') return;
    }
    if (a.state === 'ko') {
      if (a.heldBy) return;
      const cop = !['peselosaurus', 'grumpol'].includes(a.type) && !alienReserved(s, a) && s.crew.find((c) => c.role !== 'manager' && c.hp > 0 && !c.exhausted && c.floor === a.floor &&
        ['idle', 'walk'].includes(c.state) && Math.abs(c.x - a.x) <= 16);
      if (cop && crewArrestAlien(s, a, cop)) return;
      a.koT -= dt;
      if (a.koT <= 0) {
        a.state = 'active';
        a.koT = 0;
        emit(s, 'info', ALIEN_NAMES[a.type] + ' woke up and is angrier than before.', { floor: a.floor, x: a.x });
      }
      return;
    }
    if (a.state !== 'active' || a.fallen) return;
    if (inv.explosives.some((charge) => charge.carrier === a.id)) return;
    if (a.mode === 'drop') {
      a.dropT -= dt;
      if (a.dropT <= 0) {
        a.mode = 'wander';
        const wp = randomAlienWaypoint(s, a.floor);
        a.tf = wp.floor;
        a.tx = wp.x;
      }
      return;
    }
    if (a.type === 'grumpol') {
      updateGrumpol(s, a, dt);
      return;
    }
    if (a.type === 'peselosaurus') {
      updatePeselosaurus(s, a, dt);
      return;
    }
    if (a.rapLeader) {
      updateRapAlien(s, a, dt);
      return;
    }
    if (a.mode === 'surrender') return;
    if (a.mode === 'flee') {
      if (a.floor !== TOP_FLOOR && !a.lift) a.stairsOnly = true;
      if (alienMove(s, a, TOP_FLOOR, fleeX(), dt)) a.cornered = true;
      return;
    }
    if (updateAlienDining(s, a, dt)) return;
    if (a.type === 'suckodoodler') {
      updateMacaoAlien(s, a, dt);
      return;
    }
    if (a.type === 'perveesaurus') {
      updateHostageAlien(s, a, dt);
      return;
    }
    const mine = s.invasion.explosives.find((item) => item.type === 'mine' && item.armed && Math.abs(item.floor - a.floor) <= 3);
    if (mine) {
      a.sniffing = a.floor === mine.floor && Math.abs(a.x - mine.x) <= 10;
      alienMove(s, a, mine.floor, mine.x, dt);
      if (a.sniffing && !(a.sayT > 0)) alienSay(a, 'SNIFF...', 2);
      return;
    }
    if (a.type === 'doodlosaur') {
      alienDanielStrike(s, a);
      if (a.state === 'active') updateCuriousAlien(s, a, dt);
      return;
    }
    if (inv.phase !== 'brawl') {
      alienDanielStrike(s, a);
      if (a.state !== 'active') return;
      alienHarass(s, a);
      if (a.state !== 'active') return;
    }
    if (a.mode === 'loot') {
      const L = a.loot;
      if (L.sitT > 0) {
        L.sitT -= dt;
        a.searching = L.sitT > 0;
        if (L.sitT <= 0) {
          L.done.push(L.id);
          L.id = null;
        }
        return;
      }
      let body = inv.aliens.find((o) => o.id === L.id && o.state === 'ko' && !alienReserved(s, o));
      if (!body) {
        const cand = inv.aliens.filter((o) => o.state === 'ko' && !alienReserved(s, o) && !L.done.includes(o.id))
          .sort((m, n) => Math.abs(m.floor - a.floor) * 100 + Math.abs(m.x - a.x) - Math.abs(n.floor - a.floor) * 100 - Math.abs(n.x - a.x));
        body = cand[0];
        L.id = body ? body.id : null;
      }
      if (body) {
        if (alienMove(s, a, body.floor, body.x + 8, dt)) {
          a.face = Math.sign(body.x - a.x) || a.face;
          L.sitT = 3;
          a.searching = true;
          alienSay(a, 'all mine!', 3);
        }
      } else alienMove(s, a, C.CANTEEN.floor, C.CANTEEN.x + Math.sin(inv.t * 0.8 + a.id) * 20, dt);
      return;
    }
    if (a.mode === 'party') {
      a.x = clamp(C.CANTEEN.x + Math.sin(inv.t * 2 + a.id) * 18, 10, C.WORLD_W - 10);
      a.face = Math.cos(inv.t * 2 + a.id) > 0 ? 1 : -1;
      return;
    }
    if (a.type === 'curvinox' && inv.phase !== 'brawl') {
      if (a.smell) {
        const mess = s.incidents.find((i) => i.id === a.smell.id);
        if (!mess) a.smell = null;
        else if (a.floor === mess.floor && alienMove(s, a, mess.floor, mess.x, dt)) {
          a.smell.t -= dt;
          a.sniffing = true;
          if (!a.sniffSaid) {
            a.sniffSaid = true;
            alienSay(a, 'SNIFF...', 2.5);
          }
          if (a.smell.t <= 0) {
            if (rnd(s) < 0.35) {
              a.smell.t = 3;
              a.sniffSaid = false;
            } else {
              a.smell = null;
              a.sniffing = false;
              a.smellCool = 12;
            }
          }
          return;
        } else if (a.floor !== mess.floor) {
          a.sniffing = false;
          alienMove(s, a, mess.floor, mess.x, dt);
          return;
        } else {
          a.sniffing = false;
          return;
        }
      } else {
        a.smellCool -= dt;
        if (a.smellCool <= 0) {
          a.smellCool = 5;
          const poo = s.incidents.filter((i) => i.type === 'mess' && /poo/.test(i.kind || '') &&
            !a.smelled.includes(i.id) && Math.abs(i.floor - a.floor) <= 8);
          if (poo.length && rnd(s) < 0.6) {
            poo.sort((m, n) => Math.abs(m.floor - a.floor) * 100 + Math.abs(m.x - a.x) - Math.abs(n.floor - a.floor) * 100 - Math.abs(n.x - a.x));
            a.smell = { id: poo[0].id, t: 3 };
            a.smelled.push(poo[0].id);
            a.sniffSaid = false;
            return;
          }
          if (rnd(s) < 0.12 && !s.incidents.some((i) => i.type === 'mess' && i.floor === a.floor && Math.abs(i.x - a.x) < 20)) {
            addIncident(s, 'mess', a.floor, a.x, { kind: 'alien poo', foul: true });
            alienSay(a, 'PLOP!');
          }
        }
      }
    }
    if (a.mode === 'canteen') {
      if (a.type === 'curvinox' && !a.wcDone) {
        // a dirty WC is paradise: visit it first, sniff, and walk out covered in poo
        const wc = s.incidents.filter((i) => i.type === 'mess' && i.kind === 'dirty toilet')
          .sort((m, n) => Math.abs(m.floor - a.floor) - Math.abs(n.floor - a.floor))[0];
        if (!wc) a.wcDone = true;
        else {
          if (alienMove(s, a, wc.floor, wc.x, dt)) {
            a.wcT = (a.wcT || 0) + dt;
            if (!a.wcSaid) {
              a.wcSaid = true;
              alienSay(a, 'paradise', 2);
            }
            if (a.wcT > 2 && !a.wcSniffed) {
              a.wcSniffed = true;
              alienSay(a, 'SNIFF...', 3);
            }
            a.sniffing = a.wcT > 2;
            if (a.wcT >= 5) {
              a.stained = true;
              a.wcDone = true;
              a.sniffing = false;
            }
          }
          return;
        }
      }
      if (alienMove(s, a, C.CANTEEN.floor, C.CANTEEN.x + (a.id % 5) * 6 - 12, dt)) a.mode = 'party';
      return;
    }
    if (alienMove(s, a, a.tf, a.tx, dt)) {
      if (a.mode === 'wander' && inv.phase !== 'roam') {
        a.wp--;
        if (a.wp <= 0) {
          a.mode = 'canteen';
          return;
        }
      }
      const wp = randomAlienWaypoint(s, a.floor);
      a.tf = wp.floor;
      a.tx = wp.x;
    }
  }

  function updateAlienBrawl(s, dt) {
    const inv = s.invasion;
    inv.tick += dt;
    if (inv.tick < 1) return;
    inv.tick = 0;
    const fighters = inv.aliens.filter((a) => a.state === 'active' && a.mode === 'party');
    for (const a of fighters) {
      if (a.state !== 'active') continue;
      const others = fighters.filter((o) => o !== a && o.state === 'active');
      if (!others.length) break;
      const o = pick(s, others);
      alienShoot(s, a, o.x + (rnd(s) < 0.5 ? 0 : 14), a.floor);
      alienSay(a, 'ZAP!', 0.8);
      if (rnd(s) < 0.5) {
        o.hp -= T.alienLaserDamage;
        if (o.hp <= 0) killAlien(s, o, 'was shot dead by another alien', null, 'alienLaser');
      }
    }
  }

  const PATROL_SIGHT = 110;
  const PATROL_INTIMIDATE_STAMINA = 20;
  const SHOOTABLE_NPC_HP = { santa: 45, grinch: 75, porkhead: 50, blobfish: 35, dick: 35,
    slimey: T.slimeyHp, bastard: 350, voss: 500 };
  const PATROL_PERSON_KINDS = ['regular', 'claustro', 'ceo', 'celebrity', 'bigot', 'drunk', 'drugvisitor'];
  const PATROL_LINKED_INCIDENTS = ['drunk', 'drugvisitor', 'furious'];

  function patrolNpcTarget(s, kind, id, allowTransit = false, allowKnockedOut = false) {
    if (kind === 'person') return s.people.find((person) => person.id === id &&
      PATROL_PERSON_KINDS.includes(person.kind) && !person.abandoned && !person.escortedBy &&
      !person.frozenBy && !person.terror && !person.dining && !heldHostage(s, person.id) &&
      !policeHoldingPerson(s, person) &&
      (['walkIn', 'waiting', 'walkOut', 'chatting', 'walkToSeat', 'sitting', 'visitorSpot'].includes(person.state) ||
        allowTransit && ['riding', 'trapped', 'stairs'].includes(person.state)));
    if (kind === 'incident') {
      const inc = s.incidents.find((item) => item.id === id &&
        [...DANIEL_SPECIAL_INCIDENTS, ...PATROL_LINKED_INCIDENTS, 'slimey', 'bastard', 'voss'].includes(item.type) &&
        !(item.type === 'slimey' && item.mode === 'landing') &&
        !item.hidden && !item.detained && !item.escortedBy && !item.terror && !item.frozenBy &&
        !item.patrolFlee && !item.porkShaft && !item.porkCarrier &&
        (!(item.knockoutT > 0) || allowKnockedOut && item.type === 'porkhead') && !policeHolding(s, item));
      if (!inc) return null;
      if (PATROL_LINKED_INCIDENTS.includes(inc.type)) {
        return patrolNpcTarget(s, 'person', inc.person, allowTransit);
      }
      return inc.person === undefined ? inc : null;
    }
    return null;
  }

  function patrolNpcKnockout(s, target, kind) {
    if (kind === 'person') {
      delete target.ratFleeT;
      delete target.ratFleeX;
      knockOutPerson(s, target, 'patrol');
      if (['chatting', 'walkToSeat', 'sitting', 'visitorSpot'].includes(target.knockoutState)) {
        target.knockoutState = 'walkOut';
        target.tx = roomDoorX(s);
      }
      const incident = s.incidents.find((inc) => inc.type === 'drugvisitor' && inc.person === target.id);
      if (incident && target.knockoutState === 'walkOut') {
        incident.mode = 'roaming';
        incident.sitT = 0;
      }
    } else {
      target.knockoutT = T.danielKnockoutSeconds;
      target.knockoutCause = 'patrol';
      target.progress = 0;
      if (target.type === 'grinch') dropGrinchPresents(s, target);
      if (target.type === 'santa') {
        target.santaWcT = 0;
        target.antic = null;
        target.anticT = 0;
        delete target.binVisit;
      }
      if (HARASSER_TYPES.includes(target.type) && target.routine === 'using') {
        target.routine = 'toilet';
        target.routineT = 0;
      }
      clearIncidentAssignments(s, target);
    }
    emit(s, 'alarm', 'Star Patrol knocked out an NPC.', { floor: target.floor, x: target.x });
  }

  function patrolNpcFlee(s, target, kind, source = 'Tytus') {
    if (kind === 'person') {
      if (s.lovers?.ids.includes(target.id)) releaseLovers(s);
      delete target.ratFleeT;
      delete target.ratFleeX;
      Object.assign(target, { frozenBy: null, freezeT: 0, seat: null, socialRemaining: 0,
        abandoned: true, elev: null, dest: 0, state: 'fleeLobby', fleeStairs: 0 });
      for (const inc of s.incidents.slice()) {
        if (PATROL_LINKED_INCIDENTS.includes(inc.type) && inc.person === target.id) {
          clearIncidentAssignments(s, inc);
          s.incidents.splice(s.incidents.indexOf(inc), 1);
        }
      }
    } else {
      if (target.lift) delete target.lift;
      if (target.type === 'santa') {
        target.santaWcT = 0;
        target.antic = null;
        target.anticT = 0;
        delete target.binVisit;
      }
      if (HARASSER_TYPES.includes(target.type) && target.routine === 'using') {
        target.routine = 'toilet';
        target.routineT = 0;
      }
      if (['scumbag', 'marauder'].includes(target.type)) target.mode = 'roaming';
      target.patrolFlee = { from: target.floor, stairs: 0 };
      clearIncidentAssignments(s, target);
    }
    emit(s, 'alarm', 'An NPC fled from ' + source + '.', { floor: target.floor, x: target.x });
  }

  function retargetAttachedDynamite(s, from, to) {
    for (const charge of s.invasion?.explosives || []) {
      if (charge.type === 'dynamite' && charge.target === from.id) charge.target = to.id;
    }
  }

  function killShootableNpc(s, target) {
    if (target.type === 'slimey') { defeatSlimey(s, target); return; }
    if (target.type === 'bastard' || target.type === 'voss') {
      defeatBastard(s, target, 'Star Patrol gunfire');
      return;
    }
    if (target.type === 'grinch') dropGrinchPresents(s, target);
    const floor = target.floor, x = target.x, victim = C.INCIDENTS[target.type].name;
    recordCasualty(s, victim, 'special', floor, x, 'Shot', target.id, target.type);
    resolveIncident(s, target, 'fled after being shot');
    const corpse = addIncident(s, 'corpse', floor, x, { victim, crewVictim: null, sceneVictim: true, timer: null });
    retargetAttachedDynamite(s, target, corpse);
    unlockAchievement(s, 'incident:corpse');
    shitHappens(s, C.INCIDENTS.corpse.shp, 'corpse uncollected');
    emit(s, 'alarm', target.type === 'porkhead' ? 'Star Patrol shot Porkhead. Call the coroner!' :
      BULLY_PAIR.includes(target.type) ? 'Star Patrol shot ' + victim + '. Call the coroner!' :
        'Star Patrol shot a holiday visitor. Call the coroner!', { floor, x });
  }

  const BASTARD_WAVES = [13, 21, 33];
  const BASTARD_NAMES = [
    ['Black Suit: Renz', 'Black Suit: Malk', 'Black Suit: Davor', 'Black Suit: Kres', 'Black Suit: Niko', 'Black Suit: Havel', 'Black Suit: Brix'],
    ['Blue Uniform: Orlov', 'Blue Uniform: Sarek', 'Blue Uniform: Jarek', 'Blue Uniform: Miro', 'Red Uniform: Koval', 'Red Uniform: Draz'],
    ['White Suit: Arno', 'White Suit: Lenz', 'White Suit: Marko', 'White Suit: Varek', 'White Suit: Tomas', 'White Suit: Bork', 'Ditrich Voss'],
  ];

  function activeBastards(s, wave) {
    return s.incidents.filter((inc) => ['bastard', 'voss'].includes(inc.type) &&
      inc.wave === wave && inc.hp > 0 && !inc.defeated);
  }

  function spawnBastardWave(s, day) {
    const wave = BASTARD_WAVES.indexOf(day) + 1;
    if (wave < 1 || s.bastardSaga.triggered.includes(day)) return;
    s.bastardSaga.triggered.push(day);
    s.bastardSaga.helicopter = { day, t: 0 };
    const names = BASTARD_NAMES[wave - 1];
    names.forEach((name, index) => {
      const voss = wave === 3 && index === 6;
      const weapon = wave === 2 ? index < 4 ? 'shotgun' : 'machinegun' :
        voss ? 'rocket' : index < (wave === 3 ? 3 : 5) ? 'pistol' : 'shotgun';
      const hp = voss ? 500 : wave === 1 ? 250 : wave === 2 ? index < 4 ? 250 : 300 : index < 3 ? 300 : 350;
      addIncident(s, voss ? 'voss' : 'bastard', C.FLOORS - 1,
        330 + index * 6, {
          name, wave, weapon, hp, maxHp: hp,
          mode: 'arrival', arrivalT: 3, waitT: 0, targetFloor: C.FLOORS - 1,
          stairsT: 0, shotT: 0, face: -1,
        });
    });
    const line = wave === 3 ? 'Ditrich Voss: Finally Ya will alles gonna die. My bruda will be proud!' :
      'The ' + (wave === 1 ? 'black-suited' : 'blue-and-red-uniformed') + ' Bastards have arrived by helicopter.';
    emit(s, 'alarm', line, { floor: C.FLOORS - 1, x: 350, towerSceneFocus: true });
    unlockAchievement(s, 'saga:wave' + wave);
  }

  function finishBastard(s, target, cause) {
    const floor = target.floor, x = target.x;
    const reward = target.wave === 1 ? 250 : target.wave === 2 ? 500 : 1000;
    const joy = target.wave === 1 ? 250 : target.wave === 2 ? 500 : 1500;
    const identity = target.type === 'voss' ? 'voss' : 'bastard' + target.wave;
    target.defeated = true;
    recordCasualty(s, target.name, 'special', floor, x, cause, target.id, identity, identity);
    clearIncidentAssignments(s, target);
    s.incidents.splice(s.incidents.indexOf(target), 1);
    const corpse = addIncident(s, 'corpse', floor, x, { victim: target.name, crewVictim: null, sceneVictim: true, timer: null });
    retargetAttachedDynamite(s, target, corpse);
    s.money += reward;
    s.stats.moneyDay += reward;
    s.joyTotal += joy;
    s.stats.joyDay += joy;
    emit(s, 'good', target.name + ' defeated: +$' + reward + ', +' + joy + ' joy.', { floor, x });
    emit(s, 'float', '+$' + reward, { floor, x, color: '#ffd700' });
    if (target.type === 'voss') {
      s.shp = Math.round(s.shp * 0.3);
      s.divineShpOffset = Math.round((s.divineShpOffset || 0) * 0.3);
      unlockAchievement(s, 'saga:voss');
      emit(s, 'good', 'Ditrich Voss defeated. SHP reduced by 70%.', { floor, x, towerSceneFocus: true });
    }
    const waveLeft = activeBastards(s, target.wave).length;
    if (!waveLeft) unlockAchievement(s, 'saga:wave' + target.wave + ':clear');
    return corpse;
  }

  function defeatBastard(s, target, cause) {
    if (target.type === 'voss') {
      target.hp = 0;
      target.mode = 'down';
      target.knockoutT = 30;
      target.knockoutCause = 'voss';
      target.vossWakeT = 30;
      emit(s, 'alarm', 'Ditrich Voss is down. Finish him before he wakes!', {
        floor: target.floor, x: target.x, towerSceneFocus: true,
      });
      return;
    }
    finishBastard(s, target, cause);
  }

  function applyBastardDamage(s, target, damage, cause) {
    if (target.hp <= 0) {
      if (target.type === 'voss') finishBastard(s, target, cause);
      return;
    }
    target.hp = Math.max(0, target.hp - damage);
    target.hurt = 0.35;
    delete target.retaliationT;
    delete target.retaliationCrew;
    if (target.hp <= 0) defeatBastard(s, target, cause);
  }

  function sagaTarget(s, bastard) {
    const candidates = [];
    for (const p of s.people) {
      if (p.floor !== bastard.floor || p.hp <= 0 || p.abandoned || p.escortedBy ||
          ['riding', 'trapped', 'stairs', 'injured', 'knockedOut', 'fleeLobby'].includes(p.state) ||
          C.PERSON_KINDS[p.kind]?.animal) continue;
      candidates.push({ target: p, kind: 'person' });
    }
    for (const c of s.crew) if (c.floor === bastard.floor && c.hp > 0 &&
        !['hidden', 'hospital', 'sleeping', 'dead', 'down', 'riding', 'stairs'].includes(c.state)) {
      candidates.push({ target: c, kind: 'crew' });
    }
    for (const r of s.responders) if (r.floor === bastard.floor &&
        !['departing', 'leaving', 'knockedOut'].includes(r.phase)) candidates.push({ target: r, kind: 'responder' });
    for (const m of s.invasion?.patrol?.members || []) if (m.floor === bastard.floor &&
        m.state === 'active' && m.hp > 0 && !m.aboard) candidates.push({ target: m, kind: 'patrol' });
    if (s.vale && s.vale.phase === 'active' && s.vale.hp > 0 && s.vale.floor === bastard.floor) {
      candidates.push({ target: s.vale, kind: 'vale' });
    }
    if (bastard.wave >= 2) for (const alien of liveAliens(s)) {
      if (alien.floor === bastard.floor && alien.state === 'active' && alien.hp > 0 && !alien.lift) {
        candidates.push({ target: alien, kind: 'alien' });
      }
    }
    const priority = candidates.filter(({ target }) =>
      target.role === 'manager' || target.kind === 'manager' || target.name === 'Marcus Vale');
    const pool = priority.length ? priority : candidates;
    return pool.sort((a, b) => Math.abs(a.target.x - bastard.x) - Math.abs(b.target.x - bastard.x))[0] || null;
  }

  function hitByBastard(s, shooter, entry) {
    const { target, kind } = entry;
    const damage = shooter.type === 'voss' ? 3 : shooter.weapon === 'machinegun' ? T.patrolDamage :
      shooter.weapon === 'shotgun' ? 12 : 6;
    if (kind === 'person') {
      target.hp = Math.max(0, target.hp - damage);
      target.hurt = Math.max(target.hurt || 0, 0.6);
      if (target.hp <= 0) {
        if (target.staffId !== undefined) staffDeath(s, target, 'was shot by ' + shooter.name, { floor: target.floor, x: target.x });
        else visitorDeath(s, target, target.name, target.floor, target.x, null, null, 'Shot by ' + shooter.name);
      } else if (target.staffId !== undefined) {
        const crew = s.crew.find((member) => member.id === target.staffId);
        if (crew) crew.hp = Math.max(1, crew.hp - damage);
      }
    } else if (kind === 'crew') {
      target.hp = Math.max(1, target.hp - damage);
      target.hurt = Math.max(target.hurt || 0, 0.6);
    } else if (kind === 'responder' || kind === 'patrol') {
      target.hp = Math.max(0, (target.hp ?? 100) - damage);
      if (target.hp === 0) target.phase = 'knockedOut';
    } else if (kind === 'vale') slimeyDamageActor(s, target, damage, true);
    else if (kind === 'alien') {
      target.hp = Math.max(0, target.hp - damage);
      if (shooter.weapon === 'machinegun') {
        target.ragT = 0.4;
        target.ragDir = Math.sign(target.x - shooter.x) || 1;
        if (!target.heldBy) target.x = clamp(target.x + target.ragDir, 6, C.WORLD_W - 6);
        emit(s, 'blood', null, { floor: target.floor, x: target.x, dir: target.ragDir, big: target.hp <= 0 });
      }
      if (!target.hp) killAlien(s, target, 'was shot by ' + shooter.name, shooter.id, 'patrolGun');
    }
  }

  function updateBastardSaga(s, dt, opts) {
    if (!opts.noIncidents && BASTARD_WAVES.includes(s.day) &&
        s.minutes >= 120 - 1e-7 && !s.bastardSaga.triggered.includes(s.day)) spawnBastardWave(s, s.day);
    if (s.bastardSaga.helicopter) {
      s.bastardSaga.helicopter.t += dt;
      if (s.bastardSaga.helicopter.t >= 4) s.bastardSaga.helicopter = null;
    }
    for (const actor of s.incidents.filter((inc) => inc.type === 'bastard' || inc.type === 'voss')) {
      actor.hurt = Math.max(0, (actor.hurt || 0) - dt);
      actor.moving = false;
      if (actor.beam) actor.beam.t = Math.max(0, actor.beam.t - dt);
      if (actor.toiletBlowJustHit) {
        delete actor.toiletBlowJustHit;
        continue;
      }
      if (actor.type === 'voss' && actor.vossWakeT > 0) {
        actor.vossWakeT = Math.max(0, actor.vossWakeT - dt);
        if (!actor.vossWakeT) {
          actor.hp = 1;
          actor.mode = 'roaming';
          delete actor.vossWakeT;
          delete actor.knockoutT;
          delete actor.knockoutCause;
          emit(s, 'alarm', 'Ditrich Voss wakes with 1 HP!', { floor: actor.floor, x: actor.x, towerSceneFocus: true });
        }
        continue;
      }
      if (actor.retaliationT > 0) {
        actor.retaliationT = Math.max(0, actor.retaliationT - dt);
        if (!actor.retaliationT) {
          const victim = s.crew.find((c) => c.id === actor.retaliationCrew && c.hp > 0);
          if (victim) hitByBastard(s, actor, { target: victim, kind: 'crew' });
          delete actor.retaliationCrew;
        }
      }
      if (actor.knockoutT > 0) {
        actor.knockoutT = Math.max(0, actor.knockoutT - dt);
        if (!actor.knockoutT) {
          actor.mode = 'roaming';
          delete actor.knockoutT;
          delete actor.knockoutCause;
        }
      }
      if (actor.mode === 'toilet') {
        if (s.toiletBlow?.floor === actor.floor && s.toiletBlow.x === actor.x &&
            (s.toiletBlow.victimId === null || s.toiletBlow.victimId === actor.id)) continue;
        actor.toiletT = Math.max(0, (actor.toiletT || 30) - dt);
        if (!actor.toiletT) {
          actor.mode = 'roaming';
          actor.x = Math.min(C.WORLD_W - 8, actor.x + 14);
        }
        continue;
      }
      if (actor.mode === 'arrival') {
        actor.arrivalT = Math.max(0, actor.arrivalT - dt);
        if (!actor.arrivalT) {
          actor.mode = 'stairs';
          actor.targetFloor = Math.max(C.MIN_FLOOR, actor.floor - 1);
          actor.stairsT = 0;
        }
        continue;
      }
      if (actor.hp <= 0 || actor.knockoutT > 0 || actor.mode === 'down') continue;
      if (actor.floor > C.MIN_FLOOR) {
        actor.moving = true;
        actor.mode = 'stairs';
        actor.stairsT += dt;
        if (actor.stairsT >= 1 - 1e-7) {
          actor.floor--;
          actor.stairsT = 0;
          actor.targetFloor = Math.max(C.MIN_FLOOR, actor.floor - 1);
        }
        continue;
      }
      actor.mode = 'roaming';
      const prey = sagaTarget(s, actor);
      if (!prey) {
        actor.targetId = null;
        actor.targetKind = null;
        actor.roamT = Math.max(0, (actor.roamT || 0) - dt);
        if (!actor.roamT) {
          actor.roamT = 2;
          actor.targetX = rint(s, 30, C.WORLD_W - 30);
        }
        actor.moving = Math.abs(actor.targetX - actor.x) > 1;
        walk(actor, actor.targetX, T.walkSpeed * 0.55, dt, s);
        continue;
      }
      actor.targetId = prey.target.id;
      actor.targetKind = prey.kind;
      const shotgun = actor.weapon === 'shotgun';
      const machinegun = actor.weapon === 'machinegun';
      const range = shotgun ? 48 : machinegun ? T.patrolRange : actor.type === 'voss' ? 210 : 160;
      actor.face = Math.sign(prey.target.x - actor.x) || actor.face || 1;
      if (Math.abs(prey.target.x - actor.x) > range) {
        actor.moving = true;
        walk(actor, prey.target.x, T.walkSpeed * 0.65, dt, s);
        continue;
      }
      actor.shotT = Math.max(0, actor.shotT - dt);
      if (actor.shotT <= 1e-7) {
        actor.shotT = machinegun ? T.patrolFireInterval : actor.type === 'voss' ? 0.12 : 0.8;
        const hit = rnd(s) < (actor.type === 'voss' ? 0.05 :
          machinegun ? T.patrolHitChance : shotgun ? 0.2 : 0.3);
        emit(s, 'sfx', null, { sfx: 'gunfire', floor: actor.floor, x: actor.x });
        actor.beam = { x: prey.target.x + (hit ? 0 : rint(s, 10, 25)) * (rnd(s) < 0.5 ? -1 : 1),
          ox: actor.x + actor.face * 9, floor: actor.floor, t: 0.18, hit };
        if (hit) hitByBastard(s, actor, prey);
      }
    }
    if (s.minutes >= T.shiftMinutes - 1e-7 &&
        s.incidents.some((inc) => ['bastard', 'voss'].includes(inc.type))) {
      s.bastardSaga.overtime = true;
    }
    if (s.bastardSaga.overtime && !s.incidents.some((inc) => ['bastard', 'voss'].includes(inc.type))) {
      s.bastardSaga.overtime = false;
      emit(s, 'good', 'The assassin threat is over. The shift can end.');
    }
  }

  const PATROL_WEAPONS = {
    grenade: { upgrade: 'patrolGrenades', stamina: 10, cooldown: 15, fuse: 3, damage: 25, radius: 30, range: 60, deploySeconds: 0.65 },
    bomb: { upgrade: 'patrolBomb', stamina: 20, cooldown: 30, fuse: 6, damage: 50, radius: 55, range: 16, deploySeconds: 0.6 },
    dynamite: { upgrade: 'patrolDynamite', stamina: 15, cooldown: 20, damage: 50, radius: 35, range: 14 },
    mine: { upgrade: 'patrolPooMine', stamina: 10, cooldown: 15, fuse: 300, damage: 35, radius: 30, range: 0 },
  };

  function blastFountain(s, floor, x) {
    emit(s, 'blood', null, { floor, x, dir: -1, big: true });
    emit(s, 'blood', null, { floor, x, dir: 1, big: true });
  }

  function blastCasualty(s, floor, x, type, animal) {
    emit(s, 'blastCasualty', null, { floor, x, actorType: type, animal: !!animal, alien: type === 'alien' });
    blastFountain(s, floor, x);
    if (!s.incidents.some((inc) => inc.type === 'mess' && inc.kind === 'blood stain' &&
        inc.floor === floor && Math.abs(inc.x - x) < 8)) {
      addIncident(s, 'mess', floor, x, { kind: 'blood stain', seenBlood: [] });
    }
  }

  function killAnimal(s, animal) {
    if (!animal || !s.people.includes(animal) || !C.PERSON_KINDS[animal.kind]?.animal || animal.blastDead) return false;
    animal.blastDead = true;
    recordCasualty(s, animal.name, 'npc', animal.floor, animal.x, 'Died', animal.id);
    animal.blastRagT = 0.6;
    delete animal.blastKoT;
    addIncident(s, 'petcorpse', animal.floor, animal.x, { animal: animal.kind, animalId: animal.id });
    return true;
  }

  function alienExplosion(s, floor, x, type, owner, carrier, source = 'Star Patrol') {
    const weapon = PATROL_WEAPONS[type];
    emit(s, 'alienExplosion', null, { floor, x, dir: 1, big: true });
    for (const a of liveAliens(s)) {
      if (a.floor !== floor || a.lift?.phase === 'riding' || Math.abs(a.x - x) > weapon.radius) continue;
      grumpolAttacked(a, owner);
      const directHit = a.id === carrier;
      if (type === 'bomb' || directHit) {
        blastCasualty(s, a.floor, a.x, 'alien', false);
        emit(s, 'alienExplosion', null, { floor: a.floor, x: a.x, dir: 1, big: true, dismember: true });
      } else blastFountain(s, a.floor, a.x);
      a.hp = type === 'bomb' || directHit ? 0 : Math.max(0, a.hp - weapon.damage);
      a.ragT = 1.5;
      a.blastRagT = 0.6;
      a.ragDir = Math.sign(a.x - x) || 1;
      if (!['locked', 'negotiating', 'breach'].includes(a.hostage?.phase)) {
        a.x = clamp(a.x + a.ragDir * 12, 6, C.WORLD_W - 6);
      }
      if (a.hp === 0) killAlien(s, a, 'was caught in a ' + source + ' explosion', owner, type);
    }
    {
      const inBlast = (actor) => actor.floor === floor && Math.abs(actor.x - x) <= weapon.radius;
      for (const person of s.people.slice()) {
        if (!inBlast(person) || heldHostage(s, person.id) || person.escortedBy ||
            ['riding', 'trapped', 'stairs', 'injured'].includes(person.state) || person.blastDead) continue;
        if (C.PERSON_KINDS[person.kind]?.animal) {
          person.blastRagT = 0.6;
          person.blastKoT = 3;
          blastCasualty(s, floor, person.x, 'person', true);
        } else if (['walkIn', 'waiting', 'walkOut', 'chatting', 'walkToSeat', 'sitting', 'visitorSpot', 'dining'].includes(person.state)) {
          if (s.lovers?.ids.includes(person.id)) releaseLovers(s);
          Object.assign(person, { dining: null, seat: null, socialRemaining: 0, frozenBy: null, freezeT: 0 });
          const inc = addIncident(s, 'injury', floor, person.x, { severity: rnd(s) < 0.5 ? 'light' : 'medium', blastRagT: 0.6,
            personVictim: person.id, victim: person.name });
          Object.assign(person, { state: 'injured', injury: inc.id });
          blastCasualty(s, floor, person.x, 'person', false);
        }
      }
      for (const c of s.crew) {
        if (!inBlast(c) || heldHostage(s, c.id) || c.hp <= 0 ||
            ['hidden', 'riding', 'stairs', 'hospital', 'dead', 'down'].includes(c.state)) continue;
        c.hp = Math.max(1, c.hp - weapon.damage);
        c.hurt = Math.max(c.hurt || 0, 0.6);
        c.blastRagT = 0.6;
        blastCasualty(s, floor, c.x, 'crew', false);
      }
      for (const member of s.invasion?.patrol?.members || []) {
        if (!inBlast(member) || member.lift?.phase === 'riding' || member.aboard) continue;
        if (member.hp <= 0) continue;
        member.hp = Math.max(1, member.hp - weapon.damage);
        member.blastRagT = 0.6;
        blastCasualty(s, floor, member.x, 'patrol', false);
      }
      if (s.vale && inBlast(s.vale) && s.vale.phase !== 'leaving' &&
          !(s.vale.phase === 'hiding' && s.vale.floor === C.STAFF_HIDEOUT_FLOOR && s.vale.x === C.STAFF_HIDEOUT_X)) {
        slimeyDamageActor(s, s.vale, weapon.damage, true);
      }
      for (const inc of s.incidents.slice()) {
        if (!inBlast(inc) || inc.escortedBy || inc.hidden || inc.lift?.phase === 'riding') continue;
        if (inc.type === 'cat') {
          inc.blastKoT = 3;
          inc.blastRagT = 0.6;
          blastCasualty(s, floor, inc.x, 'cat', true);
        } else if (DANIEL_SPECIAL_INCIDENTS.includes(inc.type) && !inc.detained && !(inc.knockoutT > 0)) {
          inc.knockoutT = T.danielKnockoutSeconds;
          inc.knockoutCause = 'towerShootout';
          inc.blastRagT = 0.6;
          blastCasualty(s, floor, inc.x, 'special', false);
          clearIncidentAssignments(s, inc);
        }
      }
    }
    if (rnd(s) < 0.03) startFire(s, 'explosion', floor, x);
    if (type === 'mine' && s.invasion.patrol) {
      s.invasion.patrol.members[0].say = 'tepe chuje';
      s.invasion.patrol.members[0].sayT = 3;
    }
  }

  function deployPatrolWeapon(s, m, type, target, fuse) {
    const weapon = PATROL_WEAPONS[type];
    if (!s.upgrades[weapon.upgrade] || m.stamina < weapon.stamina || m.cooldowns[type] > 0) return false;
    if (type === 'dynamite') {
      if (s.incidents.includes(target)) {
        if (s.invasion.explosives.some((charge) => charge.type === 'dynamite' && charge.target === target.id)) return false;
        s.invasion.explosives.push({ id: s.nextId++, type, floor: target.floor, x: target.x,
          remaining: fuse, owner: m.id, armed: false, sniffT: 0, target: target.id });
      } else {
        if (target.dynamite) return false;
        target.dynamite = { remaining: fuse, owner: m.id };
      }
    } else {
      s.invasion.explosives.push({ id: s.nextId++, type, floor: m.floor,
        x: target ? target.x : m.x, remaining: weapon.fuse, owner: m.id, armed: type === 'mine', sniffT: 0,
        ...(weapon.deploySeconds ? { motion: { fromX: m.x, elapsed: 0, duration: weapon.deploySeconds } } : {}) });
    }
    m.stamina -= weapon.stamina;
    m.cooldowns[type] = weapon.cooldown;
    emit(s, 'good', m.name + ' deployed ' + type + '.', { floor: m.floor, x: m.x });
    return true;
  }

  function updatePatrolExplosives(s, dt) {
    const inv = s.invasion;
    for (const a of inv.aliens) {
      if (!a.dynamite) continue;
      const charge = a.dynamite;
      charge.remaining = Math.max(0, charge.remaining - dt);
      if (charge.remaining > 0 && charge.remaining <= 3 && inv.patrol) {
        const second = Math.ceil(charge.remaining);
        const cap = inv.patrol.members[0];
        if (charge.count !== second) {
          charge.count = second;
          cap.say = String(second) + '...';
          cap.sayT = 1;
        }
        inv.patrol.members.forEach((m) => { m.coverEarsT = 1; });
      }
      if (charge.remaining === 0) {
        delete a.dynamite;
        alienExplosion(s, a.floor, a.x, 'dynamite', charge.owner);
      }
    }
    for (let i = inv.explosives.length - 1; i >= 0; i--) {
      const charge = inv.explosives[i];
      if (charge.motion) charge.motion.elapsed = Math.min(charge.motion.duration + 0.25, charge.motion.elapsed + dt);
      if (charge.carrier !== undefined) {
        const holder = inv.aliens.find((a) => a.id === charge.carrier);
        if (holder?.state === 'active' && !holder.lift && !holder.heldBy && !holder.fallen) {
          charge.floor = holder.floor;
          charge.x = holder.x;
        } else delete charge.carrier;
      }
      if (charge.type === 'dynamite' && charge.target !== undefined) {
        const target = s.incidents.find((inc) => inc.id === charge.target);
        if (target) {
          charge.floor = Math.round(target.floor);
          charge.x = target.x;
        } else delete charge.target;
      }
      charge.remaining -= dt;
      if (charge.type === 'grenade' && charge.remaining > 0 && !charge.pickupChecked &&
          (!charge.motion || charge.motion.elapsed >= charge.motion.duration)) {
        charge.pickupChecked = true;
        const curious = inv.aliens.filter((a) => a.state === 'active' && !a.lift && !a.heldBy &&
          !a.fallen && !(a.ragT > 0) && a.mode !== 'drop' &&
          !['locked', 'negotiating', 'breach'].includes(a.hostage?.phase) &&
          !inv.explosives.some((other) => other.carrier === a.id) &&
          a.floor === charge.floor && Math.abs(a.x - charge.x) <= 12)
          .sort((a, b) => Math.abs(a.x - charge.x) - Math.abs(b.x - charge.x))[0];
        if (curious && rnd(s) < 0.2) {
          charge.carrier = curious.id;
          charge.x = curious.x;
          alienSay(curious, 'o, pieniążek', charge.remaining + 0.1);
        }
      }
      if (charge.type === 'dynamite' && charge.remaining > 0 && charge.remaining <= 3 && inv.patrol) {
        const second = Math.ceil(charge.remaining);
        if (charge.count !== second) {
          charge.count = second;
          inv.patrol.members[0].say = String(second) + '...';
          inv.patrol.members[0].sayT = 1;
        }
        inv.patrol.members.forEach((m) => { m.coverEarsT = 1; });
      }
      if (charge.type === 'mine') {
        const sniffing = liveAliens(s).some((a) => a.state === 'active' && !a.lift &&
          a.floor === charge.floor && Math.abs(a.x - charge.x) <= 10 && a.mode !== 'drop');
        charge.sniffT = sniffing ? charge.sniffT + dt : 0;
        if (charge.sniffT < 3) {
          if (charge.remaining <= 0) inv.explosives.splice(i, 1);
          continue;
        }
      } else if (charge.remaining > 0) continue;
      inv.explosives.splice(i, 1);
      alienExplosion(s, charge.floor, charge.x, charge.type, charge.owner, charge.carrier);
    }
  }

  function patrolMoveTo(s, m, floor, x, dt) {
    const boost = s.invasion?.patrol?.retreat && s.invasion.patrol.phase === 'leaving' ? 1.2 : 1;
    const res = actorMove(s, m, floor, x, dt, T.walkSpeed * 1.8 * boost, T.stairsSecondsPerFloor * 0.55 / boost);
    const p = s.invasion?.patrol;
    if (p && m.liftFailed) {
      m.liftFailed = false;
      if (patrolTeam(s, m).length > 1) {
        // the whole team gives up on the elevator together and takes the stairs
        const cap = p.members[0];
        if (!p.queued && !(cap.sayT > 0)) {
          cap.say = 'dumb phucks';
          cap.sayT = 2;
          p.queued = { t: 2, text: 'lets use stairs' };
        }
        patrolTeam(s, m).forEach((o) => {
          if (o.lift?.phase === 'riding') return;
          delete o.lift;
          o.stairsOnly = true;
          o.liftCool = 15;
        });
      } else if (m.rank === 'captain') {
        m.say = 'dumb phucks';
        m.sayT = 2;
      }
    }
    return res;
  }

  // One patrol member shoots at 5 bullets a second; each bullet has patrolHitChance to hit and a hit ragdolls the alien.
  function patrolShootOne(s, m, target, dt) {
    grumpolAttacked(target, m.id);
    m.firing = true;
    m.face = Math.sign(target.x - m.x) || m.face || 1;
    m.fireT = (m.fireT || 0) - dt;
    let killed = false;
    while (m.fireT <= 0 && !killed) {
      m.minigun = !!s.upgrades.patrolMinigun;
      m.fireT += T.patrolFireInterval / (m.minigun ? 2 : 1);
      m.recoil = 0.12;
      m.zapN = (m.zapN || 0) + 1;
      const hit = (s.invasion.patrol.finale && s.invasion.patrol.finale.stage === 'shoot') || rnd(s) < T.patrolHitChance;
      const missX = target.x + (rnd(s) < 0.5 ? -1 : 1) * (10 + rint(s, 0, 20));
      m.beam = { x: hit ? target.x : missX, ox: m.x + m.face * 10, floor: target.floor, t: 0.18, d: 0.18, hit };
      if (!hit) continue;
      target.hp -= T.patrolDamage;
      target.ragT = 0.4;
      target.ragDir = Math.sign(target.x - m.x) || 1;
      if (!target.heldBy) target.x = clamp(target.x + target.ragDir, 6, C.WORLD_W - 6);
      emit(s, 'blood', null, { floor: target.floor, x: target.x, dir: target.ragDir, big: target.hp <= 0 });
      if (!(s.invasion.patrol?.finale)) alienSay(target, pick(s, ['OUCH!', 'BLRGH!', 'ZZT!']), 0.7);
      if (target.hp <= 0 && s.invasion.patrol.finale?.stage === 'shoot') {
        // the squad keeps pumping bullets into the corpse before it is finally counted dead
        target.hp = 0;
        s.invasion.patrol.finale.overkill = true;
        continue;
      }
      if (target.hp <= 0) {
        killAlien(s, target, 'was gunned down by the Star Patrol', m.id, 'patrolGun');
        killed = true;
      }
    }
    return killed;
  }

  // Everyone fires at once (the scripted finale).
  function patrolFire(s, p, target, dt) {
    let killed = false;
    for (const m of p.members) if (m.state === 'active' && !killed && patrolShootOne(s, m, target, dt)) killed = true;
    return killed;
  }

  function patrolKillCelebration(p, line) {
    const cap = p.members[0];
    cap.spitT = 1.3;
    cap.say = line;
    cap.sayT = 2;
    p.members.forEach((m) => { m.firing = false; });
  }

  function updateFinale(s, p, dt) {
    const inv = s.invasion;
    const f = p.finale;
    const a = inv.aliens.find((al) => al.id === f.id);
    if (p.members.some((m) => m.state !== 'active')) {
      p.finale = null;
      p.members.forEach((m) => { m.firing = false; });
      if (a && a.state === 'active') { a.mode = 'wander'; a.fallen = false; }
      return;
    }
    if (!a || !aliveAlien(a) || (a.state !== 'active' && f.stage !== 'shoot')) {
      p.members.forEach((m) => { m.firing = false; });
      return;
    }
    f.t += dt;
    if (a.sayT > 0 && !['please dont shoot me', 'i am a moron'].includes(a.say)) a.sayT = 0;
    const dir = Math.sign(a.x - p.members[0].x) || 1;
    const cap = p.members[0];
    const go = (stage) => { f.stage = stage; f.t = 0; };
    const speak = (m, text, secs) => { m.say = text; m.sayT = secs; };
    p.members.forEach((m) => {
      if (f.stage !== 'shoot') m.firing = false;
      m.face = Math.sign(a.x - m.x) || -dir;
    });
    if (f.stage === 'back') {
      walk(a, f.tx, T.walkSpeed * 1.2, dt, s);
      a.face = Math.sign(cap.x - a.x) || 1;
      if (Math.abs(f.tx - a.x) < 0.5 || f.t > 4) go('plead');
    } else if (f.stage === 'plead') {
      if (!f.beg && !(a.sayT > 0)) {
        f.beg = true;
        alienSay(a, 'please dont shoot me', 1.4);
      }
      if (!f.moron && f.t >= 1.5) {
        f.moron = true;
        alienSay(a, 'i am a moron', 1.2);
      }
      if (!p.icecream && f.t >= 0.4) {
        p.icecream = true;
        patrolSpeak(p.members[1], [['My sis steals', 1.2], ['alien icecream', 1.2]]);
      }
      if (f.t >= 2.8) {
        speak(cap, 'do alien trick', 2);
        go('trick');
      }
    } else if (f.stage === 'trick') {
      // one second of silence after the order before the alien starts
      if (f.t >= 1 && a.flip <= 0 && f.t < 2.4) a.flip = 1;
      if (f.t >= 3.2) {
        a.flip = 1;
        go('flip');
      }
    } else if (f.stage === 'flip') {
      if (f.t >= 1) {
        a.fallen = true;
        speak(cap, 'crappy', 1.6);
        go('crappy');
      }
    } else if (f.stage === 'crappy') {
      if (f.t >= 1.8) {
        speak(cap, 'Napier..', 1.2);
        go('aim');
      }
    } else if (f.stage === 'aim') {
      if (f.t >= 1.3) go('shoot');
    } else {
      patrolFire(s, p, a, dt);
      if (f.overkill) {
        f.deadT = (f.deadT || 0) + dt;
        if (f.deadT >= 2.2) {
          killAlien(s, a, 'was gunned down by the Star Patrol', cap.id, 'patrolGun');
          patrolKillCelebration(p, 'tepy ch...');
          p.finale = null;
        }
      }
    }
  }

  function updatePatrolMember(s, m, dt) {
    if (m.maxHp === undefined) {
      const max = m.rank === 'captain' ? 200 : 100;
      Object.assign(m, { name: m.name || ({ captain: 'Tytus', slim: 'Piotrek', fat: 'Michal' })[m.rank], hp: max, maxHp: max, stamina: max, maxStamina: max, eatT: 0, order: null });
    }
    if (m.state !== 'active') { m.firing = false; m.sayT = 0; return; }
    if (m.sayT > 0) m.sayT = Math.max(0, m.sayT - dt);
    if (m.blastRagT > 0) m.blastRagT = Math.max(0, m.blastRagT - dt);
    if (m.strikeT > 0) m.strikeT = Math.max(0, m.strikeT - dt);
    // the trick scene is scripted: no other quotes from the squad
    if (s.invasion?.patrol?.finale && m.sayT > 0 && !FINALE_LINES.has(m.say)) m.sayT = 0;
    if (!(m.sayT > 0) && m.sayQ?.length) {
      const [text, secs] = m.sayQ.shift();
      m.say = text;
      m.sayT = secs;
    }
    if (m.spitT > 0) m.spitT = Math.max(0, m.spitT - dt);
    if (m.highFiveT > 0) m.highFiveT = Math.max(0, m.highFiveT - dt);
    if (m.coverEarsT > 0) m.coverEarsT = Math.max(0, m.coverEarsT - dt);
    if (m.defenseT > 0) m.defenseT = Math.max(0, m.defenseT - dt);
    if (m.rollT > 0) m.rollT = Math.max(0, m.rollT - dt);
    if (m.rollCooldown > 0) m.rollCooldown = Math.max(0, m.rollCooldown - dt);
    for (const type of Object.keys(m.cooldowns)) m.cooldowns[type] = Math.max(0, m.cooldowns[type] - dt);
    if (m.recoil > 0) m.recoil = Math.max(0, m.recoil - dt);
    if (m.beam) {
      m.beam.t -= dt;
      if (m.beam.t <= 0) m.beam = null;
    }
  }

  const patrolLone = (s) => {
    const live = liveAliens(s).filter((a) => !['peselosaurus', 'grumpol'].includes(a.type));
    return live.length === 1 && live[0].state === 'active' && !alienNeedsRescue(s, live[0]) &&
      !['perveesaurus', 'suckodoodler'].includes(live[0].type) ? live[0] : null;
  };

  function patrolDropHeld(s, m) {
    for (const a of s.invasion.aliens) if (a.heldBy === m.id) a.heldBy = null;
  }

  function startPatrolTrick(s, p, m, a) {
    if (a.lift?.phase !== 'riding') delete a.lift;
    p.holdFire = false;
    p.finale = { stage: 'plead', t: 0, id: a.id };
    if (m.floor === a.floor && Math.abs(a.x - m.x) < 24) {
      // too close: the alien steps away a few tiles before the show starts
      const away = a.x >= m.x && m.x < C.WORLD_W - 60 ? 1 : -1;
      p.finale.stage = 'back';
      p.finale.tx = clamp(m.x + away * 40, 12, C.WORLD_W - 12);
    }
    a.mode = 'surrender';
    a.cornered = true;
    a.face = Math.sign(m.x - a.x) || 1;
    alienSay(a, 'please dont shoot me', 1.4);
    // wherever the squad was, it gathers around the captain for the shootout
    p.members.forEach((o, i) => {
      o.order = null;
      patrolDropHeld(s, o);
      delete o.lift;
      s.elevators.forEach((e) => { if (e.riders.includes(o.id)) e.riders = e.riders.filter((id) => id !== o.id); });

      if (o !== m) o.x = clamp(m.x + (m.x < a.x ? -1 : 1) * (i * 11), 6, C.WORLD_W - 6);
    });
  }

  function patrolAutoTargetAvailable(s, m, a) {
    return !['peselosaurus', 'grumpol'].includes(a?.type) && a?.state === 'active' && a.mode !== 'drop' && a.mode !== 'surrender' && !a.fallen &&
      a.lift?.phase !== 'riding' &&
      !['locked', 'negotiating', 'breach'].includes(a.hostage?.phase) &&
      a.floor === m.floor && Math.abs(a.x - m.x) <= T.patrolRange;
  }

  function updatePatrolOrders(s, p, dt) {
    const inv = s.invasion;
    const candidate = patrolLone(s);
    const lone = candidate?.rapLeader ? null : candidate;
    if (lone && !p.holdFire) {
      p.holdFire = true;
      if (lone.type !== 'doodlosaur') lone.mode = 'flee';
      lone.cornered = false;
      alienSay(lone, 'AAAH!', 2);
      p.members.forEach((m) => { m.firing = false; if (!['drag', 'bodySnatch'].includes(m.order?.type)) m.order = null; patrolDropHeld(s, m); });
      p.members[0].say = 'wstrzymac ogien!';
      p.members[0].sayT = 2.4;
      emit(s, 'good', 'Last alien left! Tytus can now ask it for a trick when he is close enough.');
    } else if (!lone && p.holdFire) p.holdFire = false;
    p.members.forEach((m) => {
      m.firing = false;
      if (m.state !== 'active' || m.hp <= 0) { m.order = null; return; }
      if (m.fireRollT > 0) return;
      if (m.fireJob) { updateFireHero(s, m, dt); return; }
      if (m.blastRagT > 0) return;
      if (m.eatT > 0) {
        m.eatT = Math.max(0, m.eatT - dt);
        m.stamina = Math.min(m.maxStamina, m.stamina + T.patrolBurgerRate * dt);
        return;
      }
      if (m.order?.autoBoss && !m.autoAttack) m.order = null;
      if (m.autoAttack && !m.order && slimeyBoss(s)?.mode !== 'landing' && slimeyBoss(s) && m.stamina > 0) {
        m.order = { type: 'npcShoot', kind: 'incident', target: slimeyBoss(s).id, autoBoss: true };
      }
      const attacker = m.selfPreservation && m.defenseT > 0 &&
        inv.aliens.find((a) => a.type !== 'peselosaurus' && (a.type !== 'grumpol' || a.grumpol.angry) && a.id === m.defenseTarget && a.state === 'active' && a.floor === m.floor &&
          a.mode !== 'surrender' && !a.fallen && a.lift?.phase !== 'riding' &&
          !['locked', 'negotiating', 'breach'].includes(a.hostage?.phase) && Math.abs(a.x - m.x) <= 90);
      if (attacker && !m.lift && !m.aboard && m.stamina > 0 &&
          (!m.order || m.order.autoAttack || m.order.defensive)) {
        m.order = { type: 'shoot', target: attacker.id, defensive: true };
      }
      if (m.order?.defensive && !attacker) m.order = null;
      if (m.order?.autoAttack && (!m.autoAttack || p.holdFire || m.lift || m.aboard ||
          !patrolAutoTargetAvailable(s, m, inv.aliens.find((a) => a.id === m.order.target)))) {
        m.order = null;
      }
      if (m.autoAttack && !m.order && !p.holdFire && !m.lift && !m.aboard && m.stamina > 0) {
        const target = inv.aliens.filter((a) => patrolAutoTargetAvailable(s, m, a))
          .sort((a, b) => Math.abs(a.x - m.x) - Math.abs(b.x - m.x))[0];
        if (target) m.order = { type: 'shoot', target: target.id, autoAttack: true };
      }
      const o = m.order;
      if (!o) return;
      if (attacker && Math.abs(attacker.x - m.x) <= T.patrolRange && o.type === 'shoot' && o.target === attacker.id && !m.lift) {
        const away = m.x < attacker.x ? -1 : 1;
        const dodge = clamp(attacker.x + away * (26 + 8 * Math.sin(s.minutes * 0.5 + m.id)), 6, C.WORLD_W - 6);
        walk(m, dodge, T.walkSpeed * 1.1, dt, s);
        if (!(m.rollCooldown > 0) && rnd(s) < dt * 0.4) {
          m.rollT = 0.6;
          m.rollCooldown = 3;
        }
      }
      if (o.type === 'drag' || o.type === 'bodySnatch') return;
      if (m.stamina <= 0) {
        m.order = null;
        patrolDropHeld(s, m);
        emit(s, 'alarm', m.name + ' is out of stamina. Use a hamburger.');
        return;
      }
      if (o.type === 'move') {
        const before = m.x + m.floor * 1000;
        if (o.stairs && m.floor !== o.floor && !m.lift) m.stairsOnly = true;
        if (patrolMoveTo(s, m, o.floor, o.x, dt)) m.order = null;
        if (before !== m.x + m.floor * 1000) m.stamina = Math.max(0, m.stamina - T.patrolWalkStamina * dt);
        return;
      }
      if (o.type === 'trick') {
        const a = patrolLone(s);
        if (!a || !p.holdFire || p.members.some((member) => member.state !== 'active')) {
          m.order = null;
          return;
        }
        if (a.lift?.phase === 'riding') return;
        if (m.floor === a.floor && !m.lift && Math.abs(a.x - m.x) <= T.patrolTrickRange) {
          startPatrolTrick(s, p, m, a);
          return;
        }
        const before = m.x + m.floor * 1000;
        patrolMoveTo(s, m, a.floor, a.x + (m.x < a.x ? -1 : 1) * T.patrolTrickRange * 0.6, dt);
        if (before !== m.x + m.floor * 1000) m.stamina = Math.max(0, m.stamina - T.patrolWalkStamina * dt);
        return;
      }
      if (o.type === 'dynamite' && o.kind === 'incident') {
        const target = patrolNpcTarget(s, 'incident', o.target, true, true);
        if (!target || target.type !== 'porkhead' ||
            inv.explosives.some((charge) => charge.type === 'dynamite' && charge.target === target.id)) {
          m.order = null;
          return;
        }
        if (target.lift?.phase === 'riding' || target.mode === 'stairs') return;
        if (m.floor !== target.floor || m.lift || Math.abs(target.x - m.x) > PATROL_WEAPONS.dynamite.range) {
          patrolMoveTo(s, m, target.floor, target.x, dt);
          m.stamina = Math.max(0, m.stamina - T.patrolWalkStamina * dt);
        } else {
          if (!deployPatrolWeapon(s, m, 'dynamite', target, o.fuse)) {
            emit(s, 'alarm', m.name + ' could not deploy dynamite. Check stamina, cooldown and target.');
          }
          m.order = null;
        }
        return;
      }
      if (['npcKnockout', 'npcIntimidate', 'npcShoot'].includes(o.type)) {
        const target = patrolNpcTarget(s, o.kind, o.target, true);
        if (!target || target.type === 'slimey' && o.type !== 'npcShoot' ||
            o.type === 'npcShoot' && !Object.hasOwn(SHOOTABLE_NPC_HP, target.type) ||
            o.type === 'npcIntimidate' && (m.rank !== 'captain' || m.level < 3 || m.stamina < PATROL_INTIMIDATE_STAMINA)) {
          m.order = null;
          return;
        }
        if (o.kind === 'incident' && s.people.includes(target)) {
          o.kind = 'person';
          o.target = target.id;
        }
        if (target.lift?.phase === 'riding' || target.mode === 'stairs' ||
            ['riding', 'trapped', 'stairs'].includes(target.state)) return;
        const reach = o.type === 'npcShoot' ? T.patrolRange : 12;
        if (m.floor !== target.floor || m.lift || Math.abs(target.x - m.x) > reach) {
          patrolMoveTo(s, m, target.floor, target.x, dt);
          m.stamina = Math.max(0, m.stamina - T.patrolWalkStamina * dt);
          return;
        }
        m.face = Math.sign(target.x - m.x) || m.face || 1;
        if (o.type === 'npcKnockout') {
          m.strikeT = 0.8;
          patrolNpcKnockout(s, target, o.kind);
          m.order = null;
        } else if (o.type === 'npcIntimidate') {
          m.stamina -= PATROL_INTIMIDATE_STAMINA;
          m.say = rnd(s) < 0.5 ? 'no co?' : 'wypierdalać';
          m.sayT = 3;
          patrolNpcFlee(s, target, o.kind);
          m.order = null;
        } else {
          m.firing = true;
          m.stamina = Math.max(0, m.stamina - T.patrolFireStamina * (s.upgrades.patrolMinigun ? 2 : 1) * dt);
          m.fireT = (m.fireT || 0) - dt;
          while (m.fireT <= 0) {
            m.fireT += T.patrolFireInterval / (s.upgrades.patrolMinigun ? 2 : 1);
            const hit = rnd(s) < T.patrolHitChance;
            m.recoil = 0.12;
            emit(s, 'sfx', null, { sfx: 'gunfire', floor: m.floor, x: m.x });
            m.beam = { x: target.x + (hit ? 0 : 20), ox: m.x + m.face * 10, floor: target.floor, t: 0.18, d: 0.18, hit };
            if (hit) {
              if (['bastard', 'voss'].includes(target.type)) {
                applyBastardDamage(s, target, T.patrolDamage, 'Star Patrol fire');
              } else target.hp = Math.max(0, target.hp - T.patrolDamage);
              emit(s, 'blood', null, { floor: target.floor, x: target.x, dir: m.face, big: target.hp === 0 });
              if (!target.hp && !['bastard', 'voss'].includes(target.type)) {
                killShootableNpc(s, target);
                m.order = null;
                break;
              }
            }
          }
        }
        return;
      }
      const t = inv.aliens.find((a) => a.id === o.target);
      if (!t || !aliveAlien(t) || (p.holdFire && t.state === 'active' && !['peselosaurus', 'grumpol'].includes(t.type) && o.type !== 'goto' && !o.defensive)) {
        m.order = null;
        patrolDropHeld(s, m);
        return;
      }
      if (t.lift?.phase === 'riding') return;
      if (o.type === 'alienKnockout') {
        if (t.state !== 'active' || alienReserved(s, t, m.id) ||
            ['locked', 'negotiating', 'breach'].includes(t.hostage?.phase)) { m.order = null; return; }
        if (m.floor !== t.floor || m.lift || Math.abs(t.x - m.x) > 12) {
          patrolMoveTo(s, m, t.floor, t.x, dt);
          m.stamina = Math.max(0, m.stamina - T.patrolWalkStamina * dt);
          return;
        }
        grumpolAttacked(t, m.id);
        m.order = null;
        if (rnd(s) < (s.upgrades.patrolMartialArts ? 0.75 : 0.5))
          knockOutAlien(s, t, m.name + ' knocked out ' + ALIEN_NAMES[t.type] + '.');
        else emit(s, 'alarm', m.name + ' failed to knock out ' + ALIEN_NAMES[t.type] + '.', { floor: t.floor, x: t.x });
        return;
      }
      if (['alienBin', 'alienShaft', 'alienShaftBomb'].includes(o.type)) {
        if (t.state !== 'ko' || alienReserved(s, t, m.id) || t.heldBy && t.heldBy !== m.id) {
          patrolDropHeld(s, m); m.order = null; return;
        }
        if (!t.heldBy) {
          if (m.floor !== t.floor || m.lift || Math.abs(t.x - m.x) > 12) {
            patrolMoveTo(s, m, t.floor, t.x, dt);
            m.stamina = Math.max(0, m.stamina - T.patrolWalkStamina * dt);
            return;
          }
          t.heldBy = m.id;
        }
        const floor = o.type === 'alienBin' ? t.floor : Math.max(C.MIN_FLOOR + 1, t.floor);
        const x = o.type === 'alienBin' ? C.BIN_X : doorX(C.ELEVATORS.findIndex((e) => e.service));
        if (m.floor !== floor && !m.lift) m.stairsOnly = true;
        if (m.floor !== floor || m.lift || Math.abs(m.x - x) > 2) {
          patrolMoveTo(s, m, floor, x, dt);
          t.floor = m.floor; t.x = m.x;
          m.stamina = Math.max(0, m.stamina - T.patrolWalkStamina * dt);
          return;
        }
        t.floor = m.floor; t.x = x; t.heldBy = null;
        if (o.type === 'alienBin') {
          const bin = s.bins.find((b) => b.floor === floor);
          if (!bin || inv.aliens.some((a) => a !== t && a.inBin && a.floor === floor)) {
            m.order = null; return;
          }
          t.inBin = true;
          bin.fill = Math.max(1, bin.fill);
          emit(s, 'good', m.name + ' put the unconscious alien in the rubbish bin.', { floor, x });
        } else {
          if (o.type === 'alienShaftBomb') {
            if (!s.upgrades.patrolBomb || m.stamina < PATROL_WEAPONS.bomb.stamina || m.cooldowns.bomb > 0) {
              m.order = null; return;
            }
            m.stamina -= PATROL_WEAPONS.bomb.stamina;
            m.cooldowns.bomb = PATROL_WEAPONS.bomb.cooldown;
          }
          t.shaftDrop = { from: floor, t: 0, bomb: o.type === 'alienShaftBomb', owner: m.id };
          emit(s, 'alarm', m.name + ' dropped the alien down the service shaft.', { floor, x });
        }
        m.order = null;
        return;
      }
      if (o.type === 'execution') {
        if (['locked', 'negotiating', 'breach'].includes(t.hostage?.phase) ||
            (t.heldBy && t.heldBy !== m.id)) {
          m.order = null;
          patrolDropHeld(s, m);
          return;
        }
        if (t.heldBy !== m.id) {
          if (m.floor !== t.floor || m.lift || Math.abs(t.x - m.x) > 10) {
            patrolMoveTo(s, m, t.floor, t.x, dt);
            m.stamina = Math.max(0, m.stamina - T.patrolWalkStamina * dt);
            return;
          }
          m.face = Math.sign(t.x - m.x) || m.face || 1;
          t.heldBy = m.id;
          t.ragT = 0;
          o.shots = 0;
          o.shotTimer = 0;
        }
        t.floor = m.floor;
        t.x = clamp(m.x + (m.face || 1) * 9, 6, C.WORLD_W - 6);
        o.shotTimer -= dt;
        while (o.shotTimer <= 0 && o.shots < 9) {
          o.shots++;
          o.shotTimer += T.patrolFireInterval;
          m.firing = true;
          m.recoil = 0.12;
          m.beam = { x: t.x, ox: m.x, floor: m.floor, t: 0.18, d: 0.18, hit: true };
          emit(s, 'sfx', null, { sfx: 'gunfire', floor: m.floor, x: m.x });
          emit(s, 'blood', null, { floor: t.floor, x: t.x, dir: m.face || 1, big: true });
        }
        if (o.shots === 9) {
          killAlien(s, t, 'was executed by the Star Patrol', m.id, 'cqc');
          unlockAchievement(s, 'alienKill:patrolGun');
          m.order = null;
          const captain = p.members.find((member) => member.rank === 'captain' && member.state === 'active');
          if (captain) patrolKillCelebration(p, 'tepy chuj');
          else m.firing = false;
        }
        return;
      }
      if (o.type === 'negotiate' || o.type === 'doorBomb') {
        const h = t.hostage;
        if (!h || h.phase !== 'locked' || o.type === 'negotiate' && h.attempted ||
            o.type === 'doorBomb' && (h.hostageIds.length || toiletHostages(s, toiletLocations(s)[h.toiletIndex]).length)) {
          m.order = null;
          return;
        }
        if (m.floor !== t.floor || m.lift || Math.abs(t.x - m.x) > 16) {
          patrolMoveTo(s, m, t.floor, t.x, dt);
          m.stamina = Math.max(0, m.stamina - T.patrolWalkStamina * dt);
          return;
        }
        m.order = null;
        if (o.type === 'negotiate') {
          h.attempted = true;
          h.phase = 'negotiating';
          h.dialogueT = 3;
          h.success = rnd(s) < 0.5;
          m.say = 'wyłaź mamy helikopter';
          m.sayT = 3;
          alienSay(t, 'za mądry na to jestem', 3);
        } else if (s.upgrades.patrolBomb && m.stamina >= PATROL_WEAPONS.bomb.stamina && m.cooldowns.bomb <= 0) {
          m.stamina -= PATROL_WEAPONS.bomb.stamina;
          m.cooldowns.bomb = PATROL_WEAPONS.bomb.cooldown;
          h.phase = 'breach';
          h.bombT = PATROL_WEAPONS.bomb.fuse;
        }
        return;
      }
      const weapon = PATROL_WEAPONS[o.type];
      if (weapon) {
        if (m.floor !== t.floor || m.lift || Math.abs(t.x - m.x) > weapon.range) {
          patrolMoveTo(s, m, t.floor, t.x, dt);
          m.stamina = Math.max(0, m.stamina - T.patrolWalkStamina * dt);
        } else {
          if (!deployPatrolWeapon(s, m, o.type, t, o.fuse)) {
            emit(s, 'alarm', m.name + ' could not deploy ' + o.type + '. Check stamina, cooldown and target.');
          }
          m.order = null;
        }
        return;
      }
      if (o.type === 'goto') {
        if (m.floor === t.floor && !m.lift && Math.abs(t.x - m.x) <= T.patrolTrickRange) {
          m.order = null;
          return;
        }
        const before = m.x + m.floor * 1000;
        patrolMoveTo(s, m, t.floor, t.x + (m.x < t.x ? -1 : 1) * T.patrolTrickRange * 0.6, dt);
        if (before !== m.x + m.floor * 1000) m.stamina = Math.max(0, m.stamina - T.patrolWalkStamina * dt);
        return;
      }
      if (o.type === 'finish' && t.state === 'active') o.type = 'shoot';
      if (t.heldBy === m.id) {
        t.floor = m.floor;
        t.x = m.x + (m.face || 1) * 9;
      }
      const reach = o.type === 'finish' ? 14 : T.patrolRange;
      if (m.floor !== t.floor || m.lift || Math.abs(t.x - m.x) > reach) {
        const before = m.x + m.floor * 1000;
        patrolMoveTo(s, m, t.floor, t.x + (m.x < t.x ? -1 : 1) * reach * 0.6, dt);
        if (before !== m.x + m.floor * 1000) m.stamina = Math.max(0, m.stamina - T.patrolWalkStamina * dt);
        return;
      }
      if (o.type === 'finish' && t.state === 'ko' && !t.heldBy) {
        // the soldier hoists the knocked-out alien onto his gun barrel
        t.heldBy = m.id;
        m.face = Math.sign(t.x - m.x) || m.face || 1;
      }
      m.stamina = Math.max(0, m.stamina - T.patrolFireStamina * (s.upgrades.patrolMinigun ? 2 : 1) * dt);
      if (patrolShootOne(s, m, t, dt)) {
        m.order = null;
        patrolKillCelebration(p, 'tepy chooj');
      }
    });
  }

  // Player orders and per-member automatic targeting for the Star Patrol.
  function patrolCommand(s, id, cmd) {
    const p = s.invasion?.patrol;
    if (!p || p.phase !== 'hunt') return { ok: false, msg: 'The Star Patrol is not ready for orders.' };
    const m = p.members.find((member) => member.id === id);
    if (!m || !cmd) return { ok: false, msg: 'Select a Star Patrol member.' };
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'The Star Patrol requires an active shift.' };
    if (m.state !== 'active' || m.hp <= 0) return { ok: false, msg: 'That Star Patrol member is not alive.' };
    delete m.fireJob;
    if (cmd.type === 'removeElevatorRider') {
      if (m.lift?.phase !== 'riding') return { ok: false, msg: 'Star Patrol must be riding the elevator to remove a rider.' };
      const e = elevById(s, m.lift.id);
      if (!e) return { ok: false, msg: 'That elevator is no longer available.' };
      const result = removeElevatorRider(s, s.elevators.indexOf(e), cmd.target, m.id);
      if (result.ok) {
        m.order = null;
        patrolDropHeld(s, m);
      }
      return result;
    }
    if (cmd.type === 'autoAttack') {
      if (typeof cmd.enabled !== 'boolean') return { ok: false, msg: 'Choose whether auto attack is enabled.' };
      m.autoAttack = cmd.enabled;
      if (!cmd.enabled && (m.order?.autoAttack || m.order?.autoBoss)) {
        m.order = null;
        m.firing = false;
      }
      return { ok: true, msg: m.name + (cmd.enabled ? ' enabled auto attack.' : ' disabled auto attack.') };
    }
    if (cmd.type === 'drag') return dragPatrolMember(s, id, cmd.target);
    if (cmd.type === 'burger') {
      if (m.stamina > 0 || m.eatT > 0) return { ok: false, msg: m.name + ' can only eat a hamburger at 0 stamina.' };
      releasePatrolCarrier(s, id);
      m.order = null;
      patrolDropHeld(s, m);
      m.eatT = T.patrolBurgerSeconds;
      if (m.rank !== 'captain') {
        p.members[0].say = 'tluste chuje';
        p.members[0].sayT = 2.2;
      }
      return { ok: true, msg: m.name + ' is eating a hamburger.' };
    }
    if (p.finale) return { ok: false, msg: 'The squad is busy with the last alien.' };
    if (m.eatT > 0) return { ok: false, msg: m.name + ' is eating.' };
    m.team = Array.isArray(cmd.team) ? cmd.team : null;
    if (cmd.type === 'trick') {
      const a = patrolLone(s);
      if (m.rank !== 'captain') return { ok: false, msg: 'Only Tytus can ask for a trick.' };
      if (p.members.some((member) => member.state !== 'active')) return { ok: false, msg: 'The whole squad must be alive for the trick.' };
      if (!p.holdFire || !a) return { ok: false, msg: 'There must be exactly one active alien left.' };
      if (m.stamina <= 0) return { ok: false, msg: m.name + ' is out of stamina. Use a hamburger.' };
      releasePatrolCarrier(s, id);
      patrolDropHeld(s, m);
      if (a.lift?.phase !== 'riding' && a.floor === m.floor && Math.abs(a.x - m.x) <= T.patrolTrickRange) {
        startPatrolTrick(s, p, m, a);
        return { ok: true, msg: 'Tytus asks the alien for a trick.' };
      }
      // the captain walks to the alien first
      m.order = { type: 'trick' };
      return { ok: true, msg: 'Tytus is going to ask the alien for a trick.' };
    }
    if (m.stamina <= 0) return { ok: false, msg: m.name + ' is out of stamina. Use a hamburger.' };
    if (['npcKnockout', 'npcIntimidate', 'npcShoot'].includes(cmd.type)) {
      const target = patrolNpcTarget(s, cmd.kind, cmd.target);
      if (!target || target.type === 'slimey' && cmd.type !== 'npcShoot' ||
          cmd.type === 'npcShoot' && !Object.hasOwn(SHOOTABLE_NPC_HP, target.type)) {
        return { ok: false, msg: 'That NPC is not available for this action.' };
      }
      if (cmd.type === 'npcIntimidate' &&
          (m.rank !== 'captain' || m.level < 3 || m.stamina < PATROL_INTIMIDATE_STAMINA)) {
        return { ok: false, msg: 'Intimidation requires level-3 Tytus and 20 stamina.' };
      }
      releasePatrolCarrier(s, id);
      patrolDropHeld(s, m);
      m.order = { type: cmd.type, target: target.id, kind: s.people.includes(target) ? 'person' : 'incident' };
      return { ok: true, msg: 'Star Patrol is approaching the NPC.' };
    }
    if (cmd.type === 'negotiate' || cmd.type === 'doorBomb') {
      if (m.rank !== 'captain') return { ok: false, msg: 'Only Tytus can issue that order.' };
      const a = s.invasion.aliens.find((alien) => alien.id === cmd.target && alien.state === 'active');
      if (!a?.hostage || a.hostage.phase !== 'locked') return { ok: false, msg: 'Choose an alien locked in a toilet.' };
      if (alienNeedsRescue(s, a)) return { ok: false, msg: 'Wait for the rescue team to free that alien.' };
      if (cmd.type === 'negotiate' && a.hostage.attempted) return { ok: false, msg: 'Negotiation has already been attempted.' };
      if (cmd.type === 'doorBomb' && (a.hostage.hostageIds.length || toiletHostages(s, toiletLocations(s)[a.hostage.toiletIndex]).length || !s.upgrades.patrolBomb ||
          m.stamina < PATROL_WEAPONS.bomb.stamina || m.cooldowns.bomb > 0)) {
        return { ok: false, msg: 'A bomb requires an empty toilet, the upgrade, stamina and a ready weapon.' };
      }
      releasePatrolCarrier(s, id);
      patrolDropHeld(s, m);
      m.order = { type: cmd.type, target: a.id };
      return { ok: true, msg: 'Tytus is approaching the toilet.' };
    }
    const weapon = PATROL_WEAPONS[cmd.type];
    if (weapon) {
      if (!s.upgrades[weapon.upgrade]) return { ok: false, msg: 'Purchase ' + C.UPGRADES[weapon.upgrade].name + ' first.' };
      if (m.lift?.phase === 'riding') return { ok: false, msg: 'Leave the elevator before using special weapons.' };
      if (m.cooldowns[cmd.type] > 0) return { ok: false, msg: 'That weapon is cooling down.' };
      if (m.stamina < weapon.stamina) return { ok: false, msg: 'Not enough stamina for that weapon.' };
      if (cmd.type === 'dynamite' && (!Number.isInteger(cmd.fuse) || cmd.fuse < 3 || cmd.fuse > 120)) {
        return { ok: false, msg: 'Choose a whole-number fuse from 3 to 120 seconds.' };
      }
      if (cmd.type === 'mine') {
        if (s.invasion.explosives.filter((item) => item.type === 'mine').length >= 8) return { ok: false, msg: 'Eight mines are already deployed.' };
        deployPatrolWeapon(s, m, 'mine');
        return { ok: true, msg: 'Artificial poo mine deployed.' };
      }
      if (cmd.type === 'dynamite' && cmd.kind === 'incident') {
        const target = patrolNpcTarget(s, 'incident', cmd.target, false, true);
        if (!target || target.type !== 'porkhead') return { ok: false, msg: 'That NPC is not available for this action.' };
        if (s.invasion.explosives.some((charge) => charge.type === 'dynamite' && charge.target === target.id)) {
          return { ok: false, msg: 'Porkhead already has dynamite attached.' };
        }
        releasePatrolCarrier(s, id);
        patrolDropHeld(s, m);
        m.order = { type: 'dynamite', kind: 'incident', target: target.id, fuse: cmd.fuse };
        return { ok: true, msg: m.name + ' is preparing dynamite.' };
      }
      const a = s.invasion.aliens.find((al) => al.id === cmd.target && aliveAlien(al));
      if (!a) return { ok: false, msg: 'Choose a living alien.' };
      if (alienNeedsRescue(s, a)) return { ok: false, msg: 'Wait for the rescue team to free that alien.' };
      if (alienReserved(s, a, id)) return { ok: false, msg: 'That alien is already being moved or disposed of.' };
      if (p.holdFire && a.state === 'active' && !['peselosaurus', 'grumpol'].includes(a.type)) return { ok: false, msg: 'Hold fire! Ask the last alien for a trick.' };
      if (cmd.type === 'dynamite' && a.dynamite) return { ok: false, msg: 'That alien already has dynamite attached.' };
      releasePatrolCarrier(s, id);
      patrolDropHeld(s, m);
      m.order = { type: cmd.type, target: a.id, ...(cmd.type === 'dynamite' ? { fuse: cmd.fuse } : {}) };
      return { ok: true, msg: m.name + ' is preparing ' + cmd.type + '.' };
    }
    if (cmd.type === 'goto') {
      const a = s.invasion.aliens.find((al) => al.id === cmd.target && aliveAlien(al));
      if (!a) return { ok: false, msg: 'Choose a living alien.' };
      releasePatrolCarrier(s, id);
      patrolDropHeld(s, m);
      m.order = { type: 'goto', target: a.id };
      return { ok: true, msg: m.name + ' is moving up to the alien.' };
    }
    if (cmd.type === 'move') {
      if (!Number.isFinite(cmd.floor) || !Number.isFinite(cmd.x)) return { ok: false, msg: 'Choose a place to go.' };
      releasePatrolCarrier(s, id);
      patrolDropHeld(s, m);
      m.order = { type: 'move', floor: cmd.floor, x: cmd.x, stairs: !!cmd.stairs };
      return { ok: true, msg: m.name + ' is on the way.' };
    }
    if (['shoot', 'finish', 'execution', 'alienKnockout', 'alienBin', 'alienShaft', 'alienShaftBomb'].includes(cmd.type)) {
      const a = s.invasion.aliens.find((al) => al.id === cmd.target && aliveAlien(al));
      if (!a) return { ok: false, msg: 'Choose a living alien.' };
      if (alienNeedsRescue(s, a)) return { ok: false, msg: 'Wait for the rescue team to free that alien.' };
      if (alienReserved(s, a, id)) return { ok: false, msg: 'That alien is already being moved or disposed of.' };
      if (['shoot', 'execution', 'alienKnockout'].includes(cmd.type) && p.holdFire && a.state === 'active' && !['peselosaurus', 'grumpol'].includes(a.type)) return { ok: false, msg: 'Hold fire! Ask the last alien for a trick.' };
      if (cmd.type === 'alienKnockout' && (a.state !== 'active' || a.fallen || a.lift ||
          ['locked', 'negotiating', 'breach'].includes(a.hostage?.phase)))
        return { ok: false, msg: 'Choose an available active alien.' };
      if (['alienBin', 'alienShaft', 'alienShaftBomb'].includes(cmd.type)) {
        if (a.state !== 'ko' || a.lift || a.fallen || a.heldBy && a.heldBy !== id)
          return { ok: false, msg: 'Choose an available knocked-out alien.' };
        if (cmd.type === 'alienBin' && s.invasion.aliens.some((other) => other.inBin && other.floor === a.floor))
          return { ok: false, msg: 'That rubbish bin already contains an alien.' };
        if (cmd.type === 'alienShaftBomb' && (!s.upgrades.patrolBomb ||
            m.stamina < PATROL_WEAPONS.bomb.stamina || m.cooldowns.bomb > 0))
          return { ok: false, msg: 'A ready Patrol Bomb and enough stamina are required.' };
      }
      if (cmd.type === 'finish' && a.state !== 'ko') return { ok: false, msg: 'Only knocked-out aliens can be finished off.' };
      if (cmd.type === 'execution' && (m.level < 3 || a.heldBy ||
          ['locked', 'negotiating', 'breach'].includes(a.hostage?.phase))) {
        return { ok: false, msg: 'CQC execution requires level 3 and an available alien.' };
      }
      releasePatrolCarrier(s, id);
      patrolDropHeld(s, m);
      m.order = { type: cmd.type, target: a.id };
      return { ok: true, msg: m.name + (cmd.type === 'shoot' ? ' opens fire.' :
        cmd.type === 'execution' ? ' is approaching for a CQC execution.' :
        cmd.type === 'finish' ? ' goes to finish the alien.' : ' is approaching the alien.') };
    }
    return { ok: false, msg: 'Unknown order.' };
  }

  function updateStarPatrol(s, dt) {
    const inv = s.invasion;
    const p = inv.patrol;
    p.t += dt;
    p.members.forEach((m) => {
      updatePatrolMember(s, m, dt);
      if (m.state === 'active') actorRiding(s, m, dt);
      if (p.phase === 'hunt' && m.state === 'active' && m.selfPreservation) {
        const shooter = inv.aliens.find((a) => a.state === 'active' && a.beam?.t > 0 && a.beam.target === m.id);
        if (shooter) { m.defenseTarget = shooter.id; m.defenseT = 3; }
      }
    });
    if (p.queued && (p.queued.t -= dt) <= 0) {
      p.members[0].say = p.queued.text;
      p.members[0].sayT = 2;
      p.queued = null;
    }
    if (p.phase === 'landing') {
      if (p.t >= 4) {
        p.phase = 'deploy';
        p.members.forEach((m, i) => {
          if (m.state === 'active' && (!p.recallLanding || m.aboard)) {
            m.x = EAGLE_X - 14 + i * 14; m.floor = TOP_FLOOR;
          }
          m.aboard = false;
        });
        p.recallLanding = false;
        emit(s, 'good', '🛸 Eagle 5 has landed. The Star Patrol drops into the tower!', { floor: TOP_FLOOR, x: EAGLE_X });
      }
      return;
    }
    if (p.phase === 'deploy') {
      // the squad walks to the elevator area by itself, then the player takes over
      let arrived = true;
      p.members.forEach((m, i) => {
        if (m.state !== 'active') return;
        if (!patrolMoveTo(s, m, TOP_FLOOR, doorX(0) + 8 + i * 12, dt)) arrived = false;
      });
      if (arrived) {
        p.phase = 'hunt';
        p.members[0].say = 'cleanup time';
        p.members[0].sayT = 2.6;
        emit(s, 'good', 'Tytus, Piotrek and Michal are ready. Select them in the crew list to give orders.', { floor: TOP_FLOOR, x: doorX(0) });
      }
      return;
    }
    if (p.phase === 'hunt') {
      const captain = p.members[0];
      if (captain.selfPreservation && captain.state === 'active' && captain.hp <= captain.maxHp * 0.1 &&
          (captain.defenseT > 0 || captain.firing || captain.order?.type === 'shoot' || p.finale)) {
        const alien = inv.aliens.find((a) => a.id === p.finale?.id);
        if (alien && alien.state === 'active') { alien.mode = 'wander'; alien.fallen = false; alien.cornered = false; }
        p.finale = null;
        p.holdFire = false;
        p.queued = null;
        p.retreat = true;
        p.phase = 'leaving';
        p.t = 0;
        p.members.forEach((m) => {
          releasePatrolCarrier(s, m.id);
          patrolDropHeld(s, m);
          m.order = null; m.firing = false; m.grouped = true; m.eatT = 0;
        });
        captain.say = 'spierdalamy tepe huje';
        captain.sayT = 4;
        captain.sayQ = [];
        emit(s, 'alarm', 'Star Patrol retreating to Eagle 5. Recall available in 60 seconds after takeoff.');
        return;
      }
      if (p.finale) {
        updateFinale(s, p, dt);
        return;
      }
      if (!liveAliens(s).length && !slimeyBoss(s)) {
        if (p.members.some((m) => m.state !== 'active' || m.burning || m.burnInjury || m.fireJob ||
            ['drag', 'bodySnatch'].includes(m.order?.type))) {
          updatePatrolOrders(s, p, dt);
          return;
        }
        p.members.forEach((m) => { m.order = null; m.firing = false; m.grouped = true; m.eatT = 0; patrolDropHeld(s, m); });
        p.phase = 'leaving';
        p.t = 0;
        return;
      }
      updatePatrolOrders(s, p, dt);
      return;
    }
    if (p.phase === 'leaving') {
      if (!p.retreat && !p.icecream) {
        p.icecream = true;
        patrolSpeak(p.members[1], [['My sis steals', 1.2], ['alien icecream', 1.2]]);
      }
      let home = true;
      for (const m of p.members) {
        m.firing = false;
        if (m.state !== 'active') continue;
        if (m.aboard) continue;
        if (!p.retreat && m === p.members[0] && !p.lecimy && m.floor === TOP_FLOOR && Math.abs(m.x - EAGLE_X) < 30) {
          p.lecimy = true;
          m.say = 'lets go dumbasses';
          m.sayT = 2;
        }
        if (patrolMoveTo(s, m, TOP_FLOOR, EAGLE_X, dt)) m.aboard = true;
        else if (p.t > 120) {
          // a straggler that cannot get back in time is beamed up so Eagle 5 never leaves without him
          delete m.lift;
          s.elevators.forEach((e) => { if (e.riders.includes(m.id)) e.riders = e.riders.filter((id) => id !== m.id); });
          m.floor = TOP_FLOOR;
          m.x = EAGLE_X;
          m.aboard = true;
        }
        if (!m.aboard) home = false;
      }
      if (home && p.t > 0) {
        p.phase = 'takeoff';
        p.t = 0;
        if (!p.retreat) emit(s, 'good', '🛸 Eagle 5 is flying away. The Star Patrol saved the day!', { floor: TOP_FLOOR, x: EAGLE_X });
      }
      return;
    }
    if (p.phase === 'takeoff' && p.t >= 4) {
      p.phase = 'gone';
      p.t = 0;
      if ((!p.retreat || !liveAliens(s).length) &&
          !liveAliens(s).some((a) => ['peselosaurus', 'grumpol'].includes(a.type))) inv.phase = 'done';
    }
    if (p.phase === 'gone' && !liveAliens(s).length && !slimeyBoss(s)) inv.phase = 'done';
  }

  function trainPatrolSelfPreservation(s, id) {
    const p = s.invasion?.patrol;
    const m = p?.members.find((member) => member.id === id);
    if (!m || m.state !== 'active' || m.hp <= 0 || p.phase !== 'hunt' || s.over || s.won || s.dayEnded)
      return { ok: false, msg: 'Select one living Star Patrol member during an active shift.' };
    if (!s.upgrades.starPatrol) return { ok: false, msg: 'Purchase the Star Patrol improvement first.' };
    if (m.selfPreservation) return { ok: false, msg: 'Already owned' };
    const cost = improvementPrice(s, C.UPGRADES.patrolSelfPreservation.price);
    if (s.money < cost) return { ok: false, msg: 'Not enough money' };
    s.money -= cost;
    m.selfPreservation = true;
    s.patrolTraining[m.rank] = true;
    unlockAchievement(s, 'upgrade:patrolSelfPreservation');
    return { ok: true, msg: 'Star Patrol self-preservation training complete.' };
  }

  function callStarPatrol(s, managerId) {
    const manager = s.crew.find((c) => c.id === managerId && c.role === 'manager');
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'The Star Patrol requires an active shift.' };
    if (!s.upgrades.starPatrol) return { ok: false, msg: 'Purchase the Star Patrol improvement first.' };
    if (!manager || manager.hp <= 0 || manager.exhausted || manager.terror ||
        ['dead', 'hidden', 'down', 'hospital', 'sleeping', 'riding', 'stairs'].includes(manager.state)) {
      return { ok: false, msg: 'Select an available manager to call the Star Patrol.' };
    }
    if ((!s.invasion || s.invasion.phase === 'done' || !liveAliens(s).length) && !slimeyBoss(s))
      return { ok: false, msg: 'There are no aliens to fight.' };
    const previous = s.invasion?.patrol;
    if (previous) {
      if ((!previous.retreat && !slimeyBoss(s)) || previous.phase !== 'gone') return { ok: false, msg: 'The Star Patrol is already on its way.' };
      if (previous.retreat && previous.t < 60) return { ok: false, msg: 'The Star Patrol is recovering.' };
      if (s.money < T.starPatrolCost) return { ok: false, msg: 'Not enough money for the Star Patrol.' };
      s.money -= T.starPatrolCost;
      if (slimeyBoss(s)) s.invasion.phase = 'roam';
      previous.phase = 'landing';
      previous.t = 0;
      previous.retreat = false;
      previous.recallLanding = true;
      previous.icecream = false;
      previous.lecimy = false;
      previous.members.forEach((m) => {
        if (m.state === 'active') {
          m.grouped = false;
          m.defenseT = 0;
          if (slimeyBoss(s)) m.autoAttack = true;
        }
      });
      return { ok: true, msg: 'Star Patrol recalled.' };
    }
    if (s.money < T.starPatrolCost) return { ok: false, msg: 'Not enough money for the Star Patrol.' };
    s.money -= T.starPatrolCost;
    if (slimeyBoss(s) && !s.invasion) {
      s.alienInvasionTriggered = true;
      s.invasion = { day: s.day, bossOnly: true, phase: 'roam', t: 0, shipT: 100,
        shipKind: 'saucer', partyT: 0, tick: 0, chatterT: 0, aliens: [], explosives: [], patrol: null, police: null };
    }
    if (slimeyBoss(s)) s.invasion.phase = 'roam';
    s.invasion.patrol = {
      phase: 'landing', t: 0, target: null, shootT: 0, pauseT: 0, holdFire: false, retreat: false,
      members: [['captain', 'Tytus', 200], ['slim', 'Piotrek', 100], ['fat', 'Michal', 100]].map(([rank, name, max]) => ({
        id: s.nextId++, rank, name, level: patrolLevel(s.patrolXp[rank]), xp: s.patrolXp[rank],
        hp: max + (patrolLevel(s.patrolXp[rank]) - 1) * T.patrolLevelBonus,
        maxHp: max + (patrolLevel(s.patrolXp[rank]) - 1) * T.patrolLevelBonus,
        stamina: max + (patrolLevel(s.patrolXp[rank]) - 1) * T.patrolLevelBonus,
        maxStamina: max + (patrolLevel(s.patrolXp[rank]) - 1) * T.patrolLevelBonus, eatT: 0, order: null,
        cooldowns: { grenade: 0, bomb: 0, dynamite: 0, mine: 0 },
        actor: true, waitMax: 30, x: EAGLE_X, floor: TOP_FLOOR, face: 1, stairsT: 0, say: null, sayT: 0,
        spitT: 0, recoil: 0, firing: false, autoAttack: !!slimeyBoss(s), selfPreservation: s.patrolTraining[rank], state: 'active', draggedBy: null, rescueCarrier: null,
      })),
    };
    emit(s, 'good', '🛸 The Star Patrol is landing Eagle 5 on the roof!', { floor: TOP_FLOOR, x: EAGLE_X, towerSceneFocus: true });
    return { ok: true, msg: 'Star Patrol called' };
  }

  const AMBULANCE_QUOTES = [
    'juz nic sie nie da zrobić!', 'wstrzykuję substancję pozakosmiczną', 'udało się',
    'będziesz miał kutasa zamiast kciuka', 'albo nosa, heehee', 'spowrotem na front żołnieżu',
  ];
  const patrolMember = (s, id) => s.invasion?.patrol?.members.find((m) => m.id === id);

  function bodySnatchTarget(s, kind, id) {
    let target, incident;
    if (kind === 'person') {
      target = s.people.find((p) => p.id === id && (p.state === 'knockedOut' || p.state === 'injured' || p.blastKoT > 0) &&
        !p.escortedBy && !p.frozenBy && !p.abandoned && !heldHostage(s, p.id) && !policeHoldingPerson(s, p));
      incident = target && s.incidents.find((i) => i.type === 'injury' && i.personVictim === target.id);
    } else if (kind === 'crew') {
      target = s.crew.find((c) => c.id === id && ['dead', 'down'].includes(c.state));
      incident = target && s.incidents.find((i) => ['injury', 'corpse'].includes(i.type) && i.crewVictim === target.id);
    } else if (kind === 'responder') {
      target = s.responders.find((r) => r.id === id && r.phase === 'knockedOut');
    } else if (kind === 'children') {
      target = s.cryingChildren.find((group) => group.koId === id && group.state === 'knockedOut');
    } else if (kind === 'incident') {
      target = s.incidents.find((i) => i.id === id && (['corpse', 'petcorpse'].includes(i.type) ||
        DANIEL_SPECIAL_INCIDENTS.includes(i.type) && i.knockoutT > 0) && !i.hidden && !i.escortedBy &&
        !i.detained && !i.porkCarrier && !i.porkShaft && !policeHolding(s, i) &&
        !(i.type === 'corpse' && Number.isInteger(i.crewVictim)));
      incident = target;
    } else if (kind === 'alien') {
      target = s.invasion?.aliens.find((a) => a.id === id && a.state === 'ko' && !a.heldBy &&
        !a.lift && !a.fallen && !a.inBin && !a.shaftDrop &&
        !(s.invasion?.patrol?.members || []).some((m) =>
          ['alienBin', 'alienShaft', 'alienShaftBomb'].includes(m.order?.type) && m.order.target === a.id) &&
        !['locked', 'negotiating', 'breach'].includes(a.hostage?.phase));
    } else if (kind === 'patrol') {
      target = patrolMember(s, id);
      if (!target || target.state !== 'dead' || target.rescueCarrier !== null ||
          s.spaceAmbulance.patientId === id || s.spaceAmbulance.queue.includes(id)) target = null;
    }
    if (!target || target.lift || !Number.isInteger(target.floor) ||
        s.elevators.some((e) => e.riders.includes(target.id)) ||
        incident && (incident.responder !== null && incident.responder !== undefined)) return null;
    if (kind === 'crew' && !incident) return null;
    if (s.crew.some((c) => {
      const intent = c.goal?.intent;
      return c.state === 'idle' && intent?.progress !== undefined &&
        (intent.type === 'reviveDaniel' && intent.kind === kind && intent.id === id ||
         intent.type === 'reviveChildren' && kind === 'children' && intent.id === id ||
         intent.type === 'use' && intent.revival && incident && intent.inc === incident.id);
    })) return null;
    return target;
  }

  function bodySnatchTargets(s) {
    const candidates = [
      ...s.people.map((p) => ({ kind: 'person', id: p.id })),
      ...s.crew.map((c) => ({ kind: 'crew', id: c.id })),
      ...s.responders.map((r) => ({ kind: 'responder', id: r.id })),
      ...s.cryingChildren.filter((group) => group.koId !== undefined).map((group) => ({ kind: 'children', id: group.koId })),
      ...s.incidents.map((i) => ({ kind: 'incident', id: i.id })),
      ...(s.invasion?.aliens || []).map((a) => ({ kind: 'alien', id: a.id })),
      ...(s.invasion?.patrol?.members || []).map((m) => ({ kind: 'patrol', id: m.id })),
    ];
    return candidates.flatMap((candidate) => {
      const target = bodySnatchTarget(s, candidate.kind, candidate.id);
      if (!target || s.bodySnatches.some((job) => job.kind === candidate.kind && job.target === candidate.id)) return [];
      return [{ ...candidate, floor: target.floor, x: target.x,
        name: target.name || target.victim || C.INCIDENTS[target.type]?.name || ALIEN_NAMES[target.type] ||
          (candidate.kind === 'children' ? 'Children' : 'Character') }];
    });
  }

  function startBodySnatch(s, carrierId, kind, targetId, floor, x) {
    if (!s.upgrades.bodySnatch) return { ok: false, msg: 'Buy Body Snatch first.' };
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Body Snatch requires an active shift.' };
    if (!Number.isInteger(floor) || floor < C.MIN_FLOOR || floor >= C.FLOORS ||
        !Number.isFinite(x) || x < 6 || x > C.WORLD_W - 6) return { ok: false, msg: 'Choose a destination inside the building.' };
    if (kind === 'children' && floor < 0) return { ok: false, msg: 'Children must stay above ground.' };
    const body = bodySnatchTarget(s, kind, targetId);
    if (!body || s.bodySnatches.some((job) => job.kind === kind && job.target === targetId) || carrierId === targetId)
      return { ok: false, msg: 'That character is unavailable.' };
    if (s.bodySnatches.some((job) => job.carrier === carrierId)) return { ok: false, msg: 'That carrier is already moving a character.' };
    const crew = s.crew.find((c) => c.id === carrierId);
    const soldier = patrolMember(s, carrierId);
    if (crew) {
      if (crew.survivalInstinct && (body.floor === C.MIN_FLOOR || floor === C.MIN_FLOOR))
        return { ok: false, msg: 'Survival Instinct prevents this trip to B2.' };
      if (!commandCrew(s, carrierId, body.floor, body.x, { type: 'bodySnatch', kind, id: targetId }))
        return { ok: false, msg: 'That staff member is unavailable.' };
      crew.goalQueue = [];
    } else if (soldier) {
      if (s.invasion.patrol.phase !== 'hunt' || soldier.state !== 'active' || soldier.hp <= 0 ||
          soldier.stamina <= 0 || soldier.eatT > 0 || soldier.aboard || soldier.lift ||
          s.invasion.patrol.finale || s.invasion.patrol.retreat)
        return { ok: false, msg: 'That patrol member is unavailable.' };
      releasePatrolCarrier(s, carrierId);
      patrolDropHeld(s, soldier);
      soldier.team = null;
      soldier.grouped = false;
      soldier.order = { type: 'bodySnatch', target: targetId, kind };
    } else return { ok: false, msg: 'Choose an available staff or Star Patrol member.' };
    s.bodySnatches.push({ carrier: carrierId, kind, target: targetId, floor, x, stage: 'pickup' });
    return { ok: true, msg: (crew || soldier).name + ' is going to move the character.' };
  }

  function moveSnatchedBody(s, job, body, carrier, dropped = false) {
    body.floor = dropped ? job.floor : carrier.floor;
    body.x = dropped ? job.x : clamp(carrier.x - (carrier.face || 1) * 8, 6, C.WORLD_W - 6);
    const inc = job.kind === 'person' ? s.incidents.find((i) => i.type === 'injury' && i.personVictim === body.id) :
      job.kind === 'crew' ? s.incidents.find((i) => ['injury', 'corpse'].includes(i.type) && i.crewVictim === body.id) : null;
    if (inc) { inc.floor = body.floor; inc.x = body.x; }
    if (job.kind === 'incident' && body.type === 'petcorpse' && body.animalId !== null) {
      const animal = s.people.find((p) => p.id === body.animalId);
      if (animal) { animal.floor = body.floor; animal.x = body.x; }
    }
  }

  function updateBodySnatches(s, dt) {
    for (const job of s.bodySnatches.slice()) {
      const body = bodySnatchTarget(s, job.kind, job.target);
      const crew = s.crew.find((c) => c.id === job.carrier);
      const soldier = patrolMember(s, job.carrier);
      const active = crew ? crew.hp > 0 && !crew.exhausted && !['dead', 'down', 'hidden', 'hospital', 'sleeping'].includes(crew.state) &&
        crew.goal?.intent?.type === 'bodySnatch' && crew.goal.intent.id === job.target && crew.goal.intent.kind === job.kind :
        soldier && soldier.state === 'active' && soldier.hp > 0 && soldier.stamina > 0 &&
        soldier.order?.type === 'bodySnatch' && soldier.order.target === job.target && soldier.order.kind === job.kind &&
        s.invasion.patrol.phase === 'hunt';
      if (!body || !active) {
        s.bodySnatches.splice(s.bodySnatches.indexOf(job), 1);
        if (crew?.goal?.intent?.type === 'bodySnatch') clearCrewGoal(crew);
        if (soldier?.order?.type === 'bodySnatch') soldier.order = null;
        emit(s, 'alarm', 'Body Snatch interrupted: carrier or character is unavailable.');
        continue;
      }
      const carrier = crew || soldier;
      if (job.stage === 'pickup') {
        if (carrier.floor === body.floor && Math.abs(carrier.x - body.x) <= 2 &&
            !(crew && ['stairs', 'riding', 'waitLift'].includes(crew.state)) && !soldier?.lift) {
          job.stage = 'carrying';
          if (crew) commandCrew(s, crew.id, job.floor, job.x, crew.goal.intent);
        } else if (crew && (crew.goal.floor !== body.floor || Math.abs(crew.goal.x - body.x) > 2)) {
          commandCrew(s, crew.id, body.floor, body.x, crew.goal.intent);
        } else if (soldier && dt > 0) patrolMoveTo(s, soldier, body.floor, body.x, dt);
      } else {
        if (soldier && dt > 0) {
          if (soldier.floor !== job.floor && !soldier.lift) soldier.stairsOnly = true;
          patrolMoveTo(s, soldier, job.floor, job.x, dt);
        }
        moveSnatchedBody(s, job, body, carrier);
        if (carrier.floor === job.floor && Math.abs(carrier.x - job.x) <= 2 &&
            !(crew && ['stairs', 'riding', 'waitLift'].includes(crew.state)) && !soldier?.lift) {
          moveSnatchedBody(s, job, body, carrier, true);
          s.bodySnatches.splice(s.bodySnatches.indexOf(job), 1);
          if (crew) clearCrewGoal(crew);
          else soldier.order = null;
          emit(s, 'good', carrier.name + ' placed the character on floor ' + floorLabel(job.floor) + '.', { floor: job.floor, x: job.x });
        }
      }
    }
  }

  function releasePatrolCarrier(s, id) {
    const job = s.bodySnatches.find((entry) => entry.carrier === id);
    if (job) {
      s.bodySnatches.splice(s.bodySnatches.indexOf(job), 1);
      const crew = s.crew.find((c) => c.id === id);
      const soldier = patrolMember(s, id);
      if (crew?.goal?.intent?.type === 'bodySnatch') clearCrewGoal(crew);
      if (soldier?.order?.type === 'bodySnatch') soldier.order = null;
      emit(s, 'info', 'Body Snatch interrupted; the character was left in place.');
    }

    for (const body of s.invasion?.patrol?.members || []) {
      if (body.rescueCarrier !== id && body.draggedBy !== id) continue;
      body.rescueCarrier = null;
      body.draggedBy = null;
    }
  }

  function releaseSnatchForIncident(s, inc) {
    for (const job of s.bodySnatches.slice()) {
      if (job.kind === 'incident' && job.target === inc.id ||
          job.kind === 'crew' && job.target === inc.crewVictim ||
          job.kind === 'person' && job.target === inc.personVictim) releasePatrolCarrier(s, job.carrier);
    }
  }

  function killPatrolMember(s, m) {
    if (m.state !== 'active') return;
    recordCasualty(s, m.name, 'patrol', m.floor, m.x, 'Fell in action', m.id);
    releasePatrolCarrier(s, m.id);
    if (m.lift?.phase === 'riding') {
      const e = elevById(s, m.lift.id);
      if (e) m.floor = clamp(Math.round(e.pos), C.MIN_FLOOR, C.FLOORS - 1);
    }
    s.elevators.forEach((e) => { e.riders = e.riders.filter((id) => id !== m.id); });
    delete m.lift;
    Object.assign(m, { hp: 0, state: 'dead', draggedBy: null, rescueCarrier: null,
      order: null, firing: false, beam: null, eatT: 0, aboard: false, grouped: false });
    patrolDropHeld(s, m);
    if (s.invasion.patrol.finale) {
      const a = s.invasion.aliens.find((alien) => alien.id === s.invasion.patrol.finale.id);
      if (a && a.state === 'active') { a.mode = 'wander'; a.fallen = false; }
      s.invasion.patrol.finale = null;
      s.invasion.patrol.members.forEach((member) => { member.firing = false; });
    }
    emit(s, 'alarm', m.name + ' has fallen. Bring them to the waste lift for the space ambulance.', { floor: m.floor, x: m.x });
  }

  function dragPatrolMember(s, carrierId, memberId) {
    const body = patrolMember(s, memberId);
    const crew = s.crew.find((c) => c.id === carrierId);
    const soldier = patrolMember(s, carrierId);
    if (s.over || s.won || s.dayEnded) return { ok: false, msg: 'Rescue requires an active shift.' };
    if (!body || body.state !== 'dead' || body.rescueCarrier !== null ||
        s.bodySnatches.some((job) => job.kind === 'patrol' && job.target === memberId) ||
        s.spaceAmbulance.patientId === memberId || s.spaceAmbulance.queue.includes(memberId)) return { ok: false, msg: 'That body is unavailable.' };
    if (carrierId === memberId || (!crew && !soldier)) return { ok: false, msg: 'Choose an available carrier.' };
    if (soldier) {
      if (soldier.state !== 'active' || soldier.hp <= 0 || soldier.stamina <= 0 || soldier.eatT > 0 ||
          soldier.aboard || s.invasion.patrol.finale || s.invasion.patrol.retreat) return { ok: false, msg: 'That patrol member is unavailable.' };
      releasePatrolCarrier(s, carrierId);
      patrolDropHeld(s, soldier);
      if (soldier.lift?.phase !== 'riding') delete soldier.lift;
      soldier.team = null;
      soldier.grouped = false;
      soldier.order = { type: 'drag', target: memberId };
    } else {
      if (!commandCrew(s, carrierId, body.floor, body.x, { type: 'dragPatrol', id: memberId }))
        return { ok: false, msg: 'That staff member is unavailable.' };
      crew.goalQueue = [];
    }
    body.rescueCarrier = carrierId;
    return { ok: true, msg: (crew || soldier).name + ' is going to recover ' + body.name + '.' };
  }

  function deliverPatrolBody(s, body) {
    body.floor = -1;
    body.x = C.LITTER_LIFT_X;
    body.draggedBy = null;
    body.rescueCarrier = null;
    if (!s.spaceAmbulance.queue.includes(body.id)) s.spaceAmbulance.queue.push(body.id);
    emit(s, 'info', body.name + ' is waiting for the space ambulance.', { floor: -1, x: body.x });
  }

  function updatePatrolRescue(s, dt) {
    const members = s.invasion?.patrol?.members || [];
    for (const body of members) {
      if (body.state !== 'dead' || body.rescueCarrier === null) continue;
      const crew = s.crew.find((c) => c.id === body.rescueCarrier);
      const soldier = members.find((m) => m.id === body.rescueCarrier);
      const carrier = crew || soldier;
      const assigned = crew ? crew.hp > 0 && !crew.exhausted && !['dead', 'down', 'hospital', 'hidden', 'sleeping'].includes(crew.state) &&
        crew.goal?.intent?.type === 'dragPatrol' && crew.goal.intent.id === body.id :
        soldier && soldier.state === 'active' && soldier.hp > 0 && soldier.order?.type === 'drag' && soldier.order.target === body.id;
      if (!carrier || !assigned) { releasePatrolCarrier(s, body.rescueCarrier); continue; }
      if (soldier) {
        if (s.invasion.phase === 'done') actorRiding(s, soldier, dt);
        if (soldier.lift?.phase === 'riding') continue;
        if (body.draggedBy === soldier.id) {
          if (soldier.floor !== -1 && !soldier.lift) soldier.stairsOnly = true;
          if (patrolMoveTo(s, soldier, -1, C.LITTER_LIFT_X, dt)) {
            deliverPatrolBody(s, body);
            soldier.order = null;
            continue;
          }
        } else if (patrolMoveTo(s, soldier, body.floor, body.x, dt)) {
          body.draggedBy = soldier.id;
        }
      }
      if (body.draggedBy === carrier.id) {
        body.floor = carrier.floor;
        body.x = carrier.x;
      }
    }
    const amb = s.spaceAmbulance;
    if (amb.phase === 'idle' && amb.queue.length) {
      amb.patientId = amb.queue.shift();
      amb.phase = 'arriving';
      amb.timer = 0;
      amb.quote = null;
      amb.quoteIndex = -1;
    }
    if (amb.phase === 'idle') return;
    const patient = patrolMember(s, amb.patientId);
    if (!patient) return;
    let remaining = dt;
    if (amb.phase === 'arriving') {
      const amount = Math.min(remaining, Math.max(0, T.spaceAmbulanceArrival - amb.timer));
      amb.timer += amount;
      remaining -= amount;
      if (amb.timer + 1e-9 < T.spaceAmbulanceArrival) return;
      amb.phase = 'treating';
      amb.timer = 0;
      patient.state = 'reviving';
    }
    amb.timer = Math.min(T.spaceAmbulanceTreatment, amb.timer + remaining);
    const index = Math.min(5, Math.floor(amb.timer / (T.spaceAmbulanceTreatment / 6)));
    while (amb.quoteIndex < index) {
      amb.quoteIndex++;
      amb.quote = AMBULANCE_QUOTES[amb.quoteIndex];
      emit(s, 'info', amb.quote, { floor: -2, x: C.LITTER_LIFT_X });
    }
    if (amb.timer + 1e-9 < T.spaceAmbulanceTreatment) return;
    const casualty = s.casualties.findLast((entry) => entry.category === 'patrol' && entry.actorId === patient.id && entry.ghost === 'pending');
    if (casualty) casualty.ghost = 'cancelled';
    Object.assign(patient, { state: 'active', hp: patient.maxHp, stamina: patient.maxStamina,
      floor: -1, x: C.LITTER_LIFT_X, draggedBy: null, rescueCarrier: null, order: null, aboard: false });
    Object.assign(amb, { phase: 'idle', patientId: null, timer: 0, quote: null, quoteIndex: -1 });
    emit(s, 'good', patient.name + ' has been revived by the space ambulance.', { floor: -1, x: C.LITTER_LIFT_X });
  }

  function updateCurvinoxRetaliation(s, dt) {
    const p = s.invasion?.patrol;
    if (!p && !s.vale) return;
    for (const a of s.invasion.aliens) {
      if (a.type !== 'curvinox' || a.state !== 'active' || a.mode === 'drop' || a.mode === 'surrender' ||
          a.lift || a.fallen || a.hostage?.phase === 'locked') continue;
      const target = p?.members.find((m) => m.state === 'active' && m.hp > 0 && !m.lift && !m.aboard &&
        m.floor === a.floor && Math.abs(m.x - a.x) <= 110 &&
        ((m.order?.type === 'shoot' && m.order.target === a.id) || (p.finale?.id === a.id && m.firing))) ||
        (s.vale?.phase === 'active' && s.vale.hp > 0 && s.vale.floor === a.floor &&
          s.vale.target === a.id && Math.abs(s.vale.x - a.x) <= 110 ? s.vale : null);
      if (!target) continue;
      a.retaliationT = (a.retaliationT || 0) + dt;
      if (a.retaliationT < T.curvinoxRetaliationInterval) continue;
      a.retaliationT -= T.curvinoxRetaliationInterval;
      if (rnd(s) >= T.curvinoxRetaliationChance) continue;
      if (target.selfPreservation && target.state === 'active') {
        target.defenseTarget = a.id;
        target.defenseT = 3;
      }
      const hit = rnd(s) < T.curvinoxRetaliationHitChance;
      alienBeam(s, a, hit ? target.x : target.x + 18, 0.35);
      if (target === s.vale) {
        slimeyDamageActor(s, target, hit ? T.curvinoxPatrolDamage : 0);
        continue;
      }
      if (!hit) continue;
      target.hp = Math.max(0, target.hp - T.curvinoxPatrolDamage);
      emit(s, 'blood', null, { floor: target.floor, x: target.x, dir: Math.sign(target.x - a.x) || 1, big: target.hp <= 0 });
      if (target.hp <= 0) killPatrolMember(s, target);
    }
  }

  function callAlienPolice(s) {
    const inv = s.invasion;
    if (!inv || inv.phase === 'done' || !liveAliens(s).some((a) => !['peselosaurus', 'grumpol'].includes(a.type)) || inv.police) return null;
    const cost = servicePrice(s, 'police');
    if (s.money < cost) return { ok: false, msg: 'Not enough money (price rounded for display: ' + formatMoney(cost) + ')' };
    s.money -= cost;
    inv.police = {
      phase: 'arriving', t: C.SERVICES.police.delay * (s.upgrades.contract ? 0.6 : 1), target: null, tickT: 0, arrestT: 0,
      officers: [0, 1].map((i) => ({ id: s.nextId++, actor: true, x: 40 + i * 12, floor: 0, hp: 50, face: 1, stairsT: 0, beam: null })),
    };
    emit(s, 'info', C.SERVICES.police.icon + ' Police are on the way to deal with the aliens.');
    emit(s, 'sfx', null, { sfx: 'phone' });
    return { ok: true, msg: 'Police called' };
  }

  function updateAlienPolice(s, dt) {
    const inv = s.invasion;
    const pol = inv.police;
    pol.officers.forEach((o) => {
      if (o.beam && (o.beam.t -= dt) <= 0) o.beam = null;
    });
    if (pol.phase === 'arriving') {
      pol.t -= dt;
      if (pol.t <= 0) {
        pol.phase = 'hunt';
        emit(s, 'good', 'Police arrived and are heading for the aliens.');
      }
      return;
    }
    const officers = pol.officers.filter((o) => o.hp > 0);
    const live = liveAliens(s).filter((a) => !['peselosaurus', 'grumpol'].includes(a.type));
    if (!officers.length || !live.length) {
      if (officers.length) emit(s, 'good', 'The police have cleared the aliens and are leaving.');
      else emit(s, 'alarm', 'All the police officers were shot by aliens.');
      inv.police = null;
      return;
    }
    let target = live.find((a) => a.id === pol.target && !alienReserved(s, a));
    if (!target) {
      const lead = officers[0];
      const available = live.filter((a) => !alienReserved(s, a));
      if (!available.length) { pol.target = null; pol.arrestT = 0; return; }
      available.sort((a, b) => (b.hostage?.phase === 'locked') - (a.hostage?.phase === 'locked') ||
        (b.state === 'ko') - (a.state === 'ko') ||
        Math.abs(a.floor - lead.floor) * 100 + Math.abs(a.x - lead.x) - Math.abs(b.floor - lead.floor) * 100 - Math.abs(b.x - lead.x));
      target = available[0];
      pol.target = target.id;
      pol.arrestT = 0;
    }
    let ready = true;
    officers.forEach((o, i) => {
      if (actorRiding(s, o, dt)) {
        ready = false;
      } else if (o.floor !== target.floor || o.lift) {
        actorMove(s, o, target.floor, target.x, dt, T.walkSpeed * 1.3, T.stairsSecondsPerFloor * 0.6);
        ready = false;
      } else if (Math.abs(target.x - o.x) > 22) {
        walk(o, target.x - Math.sign(target.x - o.x) * (14 + i * 6), T.walkSpeed * 1.3, dt, s);
        ready = false;
      } else o.face = Math.sign(target.x - o.x) || o.face;
    });
    if (!ready) return;
    if (['locked', 'negotiating', 'breach'].includes(target.hostage?.phase)) {
      pol.arrestT += dt;
      if (pol.arrestT >= T.policeCatchSeconds) {
        alienSay(target, 'o kurwa', 3);
        emit(s, 'sfx', null, { sfx: 'gunfire', floor: target.floor, x: target.x });
        releaseHostages(s, target, 'police');
        if (rnd(s) < 0.5) knockOutAlien(s, target, 'Police knocked out Perveesaurus.');
        else killAlien(s, target, 'was shot by police', null, 'police');
        pol.target = null;
        pol.arrestT = 0;
      }
      return;
    }
    if (target.state === 'ko') {
      pol.arrestT += dt;
      if (pol.arrestT >= T.policeCatchSeconds) {
        target.state = 'arrested';
        positiveTask(s, 0);
        target.beam = null;
        pol.target = null;
        emit(s, 'good', 'Police arrested the knocked-out ' + ALIEN_NAMES[target.type] + ' and took it away.', { floor: target.floor, x: target.x });
      }
      return;
    }
    pol.arrestT = 0;
    pol.tickT += dt;
    if (pol.tickT < 1) return;
    pol.tickT = 0;
    for (const o of officers) {
      if (target.state !== 'active') break;
      if (rnd(s) < 0.5) {
        // officer tries a knockout; a failed attempt gets him shot at
        if (rnd(s) < 0.6) {
          knockOutAlien(s, target, 'Police knocked out ' + ALIEN_NAMES[target.type] + '.');
        } else {
          target.beam = { x: o.x, floor: o.floor, t: 0.35 };
          alienBeam(s, target, o.x, 0.35);
          if (rnd(s) < 0.5) {
            target.hp -= T.alienLaserDamage;
            if (target.hp <= 0) killAlien(s, target, 'shot itself dead while fighting the police', null, 'selfLaser');
          } else if (rnd(s) < 0.1) {
            o.hp -= T.alienLaserDamage;
            emit(s, 'alarm', 'An alien laser hit a police officer: -' + T.alienLaserDamage + ' HP.', { floor: o.floor, x: o.x });
          }
        }
      } else {
        o.beam = { x: target.x, floor: target.floor, t: 0.3 };
        if (rnd(s) < 0.5) {
          target.hp -= T.alienLaserDamage;
          if (target.hp <= 0) killAlien(s, target, 'was shot dead by the police', null, 'police');
        }
      }
    }
  }

  function updateInvasion(s, dt, opts) {
    if ((!s.alienInvasionTriggered || s.grumpolBeforeInvasion) && s.day === 2 && s.minutes >= T.invasionStartSeconds * T.gameMinutesPerSecond && !opts.noIncidents) {
      delete s.grumpolBeforeInvasion;
      startInvasion(s);
    }
    if (!opts.noIncidents) tryAlienWaves(s);
    const inv = s.invasion;
    if (!inv) return;
    for (const a of inv.aliens) {
      if (a.blastRagT > 0) a.blastRagT = Math.max(0, a.blastRagT - dt);
    }
    updatePatrolExplosives(s, dt);
    if (inv.phase === 'done' && !slimeyBoss(s)) return;
    if (slimeyBoss(s) && inv.phase === 'done') inv.phase = 'roam';
    inv.t += dt;
    inv.shipT += dt;
    for (const a of inv.aliens) updateAlien(s, a, dt);
    if (inv.police) updateAlienPolice(s, dt);
    const live = liveAliens(s);
    if (inv.patrol) {
      updateStarPatrol(s, dt);
      updateCurvinoxRetaliation(s, dt);
      if (inv.phase === 'done') return;
    } else if (!live.length && !slimeyBoss(s)) {
      inv.phase = 'done';
      emit(s, 'good', 'The alien invasion is over.');
      return;
    }
    if (!inv.patrol && s.vale) updateCurvinoxRetaliation(s, dt);
    if (inv.aliens.some((a) => ['doodlosaur', 'perveesaurus', 'suckodoodler', 'raperozaurus', 'peselosaurus', 'grumpol'].includes(a.type))) {
      if (inv.phase === 'landing' && inv.t >= 4) inv.phase = 'roam';
      return;
    }
    if (inv.phase === 'landing' && inv.t >= 4) inv.phase = 'spread';
    else if (inv.phase === 'spread' && live.every((a) => a.mode === 'party' || a.state === 'ko') &&
        live.some((a) => a.mode === 'party')) {
      inv.phase = 'party';
      inv.partyT = 0;
      emit(s, 'alarm', 'The aliens are partying in the canteen!', { floor: C.CANTEEN.floor, x: C.CANTEEN.x });
    } else if (inv.phase === 'party') {
      inv.partyT += dt;
      inv.chatterT += dt;
      if (inv.chatterT >= 5) {
        inv.chatterT = 0;
        const a = pick(s, live.filter((al) => al.mode === 'party'));
        if (a) {
          alienSay(a, pick(s, ['BLEEP BLORP!', 'ZZZ-HA-HA!', 'KRRRT!', '4 x vodkao x 4', 'where hores at', 'I want sniff line of shit']), 2.5);
          if (s.incidents.filter((i) => i.type === 'mess' && i.floor === C.CANTEEN.floor).length < 4) {
            addIncident(s, 'mess', C.CANTEEN.floor, C.CANTEEN.x + rint(s, -30, 30),
              { kind: rnd(s) < 0.5 ? 'canteen poo' : 'panic pee', foul: true });
            emit(s, 'alarm', 'The aliens are pooing and peeing in the canteen.', { floor: C.CANTEEN.floor, x: C.CANTEEN.x });
          }
        }
      }
      if (inv.partyT >= T.alienPartySeconds) {
        inv.phase = 'argue';
        inv.partyT = 0;
        emit(s, 'alarm', 'The aliens are starting to argue...', { floor: C.CANTEEN.floor, x: C.CANTEEN.x });
      }
    } else if (inv.phase === 'argue') {
      inv.partyT += dt;
      if (inv.partyT >= 8) {
        inv.phase = 'brawl';
        inv.tick = 0;
        emit(s, 'alarm', 'The aliens are shooting each other!', { floor: C.CANTEEN.floor, x: C.CANTEEN.x });
      }
    } else if (inv.phase === 'brawl') updateAlienBrawl(s, dt);
    else if (inv.phase === 'loot' && live.filter((a) => a.state === 'active').length >= 2) {
      inv.phase = 'brawl';
      inv.tick = 0;
      for (const a of live) {
        if (a.mode === 'loot') {
          a.mode = 'party';
          a.searching = false;
        }
      }
    }
    if (['spread', 'party', 'argue', 'brawl', 'loot'].includes(inv.phase) && live.length <= 1) {
      inv.phase = 'roam';
      for (const a of live) {
        if (a.mode === 'party' || a.mode === 'canteen' || a.mode === 'loot') {
          a.mode = 'roam';
          a.searching = false;
          const wp = randomAlienWaypoint(s, a.floor);
          a.tf = wp.floor;
          a.tx = wp.x;
        }
      }
      if (live.length) emit(s, 'alarm', 'The last alien is roaming the building and harassing everyone!');
    } else if (inv.phase === 'brawl' && live.filter((a) => a.state === 'active').length <= 1) {
      inv.phase = 'loot';
      emit(s, 'alarm', 'Only one alien is left standing and it is robbing its knocked-out friends!', { floor: C.CANTEEN.floor, x: C.CANTEEN.x });
    }
    if (inv.phase === 'loot') {
      // the lone survivor robs its knocked-out friends and stays in the canteen until they are really dead
      const lone = live.filter((a) => a.state === 'active');
      if (lone.length === 1 && lone[0].mode !== 'loot') {
        lone[0].mode = 'loot';
        lone[0].loot = { id: null, sitT: 0, done: [] };
      }
    }
  }

  function makeTowerCorpse(s, saboteur, floor, x, cause) {
    recordCasualty(s, 'Silas Voss', 'special', floor, x, cause, saboteur.id, 'towerSaboteur');
    Object.assign(saboteur, { type: 'corpse', floor, x, age: 0, victim: 'Silas Voss',
      crewVictim: null, sceneVictim: true, timer: null, progress: 0 });
    ['mode', 'targetFloor', 'targetX', 'stairsT', 'stairsDir', 'seenCrew', 'seenPeople', 'seenSpecial',
      'knockoutT', 'knockoutCause', 'lift', 'harassT', 'target'].forEach((key) => delete saboteur[key]);
    unlockAchievement(s, 'incident:corpse');
    shitHappens(s, C.INCIDENTS.corpse.shp, cause);
  }

  const slimeyBoss = (s) => s.incidents.find((inc) => inc.type === 'slimey' && inc.hp > 0);
  const slimeyTier = (boss) => boss.tier || 1;
  const slimeyMaxHp = (boss) => Math.round(T.slimeyHp * 1.07 ** (slimeyTier(boss) - 1));
  const slimeySpeed = (boss) => 1.03 ** (slimeyTier(boss) - 1);
  const slimeyDamage = (boss, damage) => damage * 1.07 ** (slimeyTier(boss) - 1);
  const slimeyExposed = (a) => !a.escortedBy && !a.frozenBy && !a.terror && !a.dining &&
    !(a.slimeyKnockoutT > 0) && !a.aboard && a.lift?.phase !== 'riding' &&
    !['hidden', 'riding', 'trapped', 'stairs', 'hospital', 'dead', 'down', 'sleeping', 'injured', 'knockedOut'].includes(a.state);

  function defeatSlimey(s, boss) {
    resolveIncident(s, boss, 'defeated');
    s.slimeyDefeated = true;
    unlockAchievement(s, 'alienDefeat:slimey');
    const remaining = !!slimeyBoss(s);
    if (s.vale?.bossVisit && !remaining) s.vale.phase = 'leaving';
    emit(s, 'good', remaining ? 'One Slimey is defeated; the others remain!' :
      'Slimey is defeated! Marcus Vale can now be called once per shift.', { floor: boss.floor, x: boss.x });
  }

  function damageSlimey(s, boss, damage) {
    boss.hp = Math.max(0, boss.hp - damage);
    boss.hurt = 0.35;
    if (!boss.hp) defeatSlimey(s, boss);
  }

  function slimeyDamageActor(s, actor, damage, explosion = false) {
    if (actor === s.vale) {
      if (explosion && s.upgrades.valeRolls && actor.stamina >= 6) {
        actor.stamina -= 6;
        actor.rollT = 0.6;
        damage *= 0.2;
      } else if (!explosion && actor.stamina >= 1) {
        actor.stamina--;
        if (rnd(s) < 0.75) { actor.duckT = 0.4; return; }
      }
    }
    actor.hp = Math.max(0, (actor.hp ?? 100) - damage);
    if (damage > 0 && s.crew.includes(actor)) actor.hurt = Math.max(actor.hurt || 0, 0.6);
    if (s.people.includes(actor) && actor.hp === 0 && actor.state !== 'injured') {
      actor.dining = null;
      actor.seat = null;
      actor.socialRemaining = 0;
      const injury = addIncident(s, 'injury', actor.floor, actor.x,
        { severity: 'serious', personVictim: actor.id, victim: actor.name });
      Object.assign(actor, { state: 'injured', injury: injury.id });
      delete actor.knockoutT;
      delete actor.knockoutState;
      delete actor.knockoutCause;
    }
    if (s.invasion?.patrol?.members.includes(actor) && !actor.hp) killPatrolMember(s, actor);
    if (s.responders.includes(actor) && !actor.hp) {
      Object.assign(actor, { phase: 'knockedOut', knockoutT: 30, hp: 100 });
    }
    if (actor === s.vale && !actor.hp) {
      actor.phase = 'leaving';
      emit(s, 'alarm', 'Marcus Vale is wounded and retreating to the lobby.', { floor: actor.floor, x: actor.x });
    }
  }

  function slimeyTargets(s, boss) {
    return [...s.people.filter((p) => !C.PERSON_KINDS[p.kind]?.animal && p.hp > 0 && !p.abandoned),
      ...s.crew.filter((c) => c.hp > 0),
      ...(s.invasion?.patrol?.members || []).filter((m) => m.state === 'active' && m.hp > 0),
      ...s.responders.filter((r) => r.kind === 'police' && ['travel', 'work'].includes(r.phase)),
      ...(s.vale?.phase === 'active' ? [s.vale] : [])]
      .filter((a) => slimeyExposed(a) && a.floor === boss.floor && !heldHostage(s, a.id));
  }

  function returnSlimeyGrenade(s, memberId, grenadeId) {
    const m = s.invasion?.patrol?.members.find((member) => member.id === memberId);
    const grenade = s.slimeyGrenades.find((item) => (grenadeId === undefined || item.id === grenadeId) &&
      m && item.floor === m.floor && Math.abs(item.x - m.x) <= 12 &&
      (item.bossId === undefined || s.incidents.some((inc) =>
        inc.id === item.bossId && inc.type === 'slimey' && inc.hp > 0 && inc.mode !== 'landing')));
    const boss = grenade?.bossId === undefined ? slimeyBoss(s) :
      s.incidents.find((inc) => inc.id === grenade.bossId && inc.type === 'slimey' && inc.hp > 0);
    if (s.over || s.won || s.dayEnded || !m || m.state !== 'active' || m.hp <= 0 ||
        m.aboard || m.lift || m.eatT > 0 || m.blastRagT > 0 || !grenade || grenade.remaining <= 0 ||
        !boss || boss.mode === 'landing' || m.floor !== grenade.floor || Math.abs(m.x - grenade.x) > 12)
      return { ok: false, msg: 'Move a Star Patrol member next to the poo grenade before its three-second fuse expires.' };
    s.slimeyGrenades.splice(s.slimeyGrenades.indexOf(grenade), 1);
    emit(s, 'slimeyReturn', null, { floor: boss.floor, x: boss.x, fromX: m.x, fromFloor: m.floor });
    emit(s, 'alienExplosion', null, { floor: boss.floor, x: boss.x, big: true });
    damageSlimey(s, boss, T.slimeyGrenadeReturnDamage);
    return { ok: true, msg: 'Poo grenade returned: 300 boss damage!' };
  }

  function callMarcusVale(s, managerId) {
    const manager = s.crew.find((c) => c.id === managerId && c.role === 'manager');
    if (s.over || s.won || s.dayEnded || !manager || manager.hp <= 0 || manager.exhausted ||
        !slimeyExposed(manager)) return { ok: false, msg: 'Select an available manager during an active shift.' };
    if (!s.valeUnlocked) return { ok: false, msg: 'Marcus Vale unlocks after his tower encounter.' };
    if (s.vale || s.valeCallDay === s.day) return { ok: false, msg: 'Marcus Vale can be called only once per shift.' };
    if (s.money < T.valeCost) return { ok: false, msg: 'Not enough money for Marcus Vale.' };
    s.money -= T.valeCost;
    s.valeCallDay = s.day;
    s.vale = { id: s.nextId++, name: 'Marcus Vale', phase: 'active', bossVisit: !!slimeyBoss(s) || !s.slimeyDefeated,
      hp: 200, stamina: 200, floor: 0, x: 10, face: 1, stairsT: 0, fireT: 0, rocketT: 0,
      duckT: 0, rollT: 0, grenadeT: 0, rockets: [] };
    emit(s, 'good', 'Marcus Vale has arrived at the lobby.', { floor: 0, x: 10 });
    return { ok: true, msg: 'Marcus Vale called: $1000.' };
  }

  function throwValeGrenade(s, kind, id) {
    const m = s.vale;
    const target = kind === 'incident' ? s.incidents.find((inc) =>
      inc.id === id && ['slimey', 'bastard', 'voss'].includes(inc.type) && inc.hp > 0 && inc.mode !== 'landing') :
      kind === 'alien' ? liveAliens(s).find((alien) =>
        alien.id === id && alien.state === 'active' && !alien.lift && !alien.heldBy &&
        !alien.fallen && !['peselosaurus', 'grumpol'].includes(alien.type)) : null;
    const weapon = PATROL_WEAPONS.grenade;
    if (s.over || s.won || s.dayEnded || !m || m.phase !== 'active' || m.hp <= 0 ||
        !s.upgrades.valeGrenades || m.grenadeT > 0 || m.stamina < weapon.stamina ||
        !target || target.floor !== m.floor || Math.abs(target.x - m.x) > weapon.range) {
      return { ok: false, msg: 'Marcus cannot throw: check the upgrade, target, range, stamina and cooldown.' };
    }
    m.stamina -= weapon.stamina;
    m.grenadeT = weapon.cooldown;
    s.valeGrenades.push({ floor: m.floor, x: target.x, fromX: m.x, remaining: weapon.fuse });
    emit(s, 'good', 'Marcus Vale threw a grenade.', { floor: m.floor, x: m.x });
    return { ok: true, msg: 'Marcus Vale threw a grenade.' };
  }

  function updateMarcusVale(s, dt) {
    const m = s.vale;
    if (!m) return;
    m.duckT = Math.max(0, m.duckT - dt);
    m.rollT = Math.max(0, m.rollT - dt);
    m.rocketT = Math.max(0, m.rocketT - dt);
    m.grenadeT = Math.max(0, m.grenadeT - dt);
    for (const rocket of m.rockets.slice()) {
      rocket.remaining -= dt;
      if (rocket.remaining > 1e-7) continue;
      m.rockets.splice(m.rockets.indexOf(rocket), 1);
      emit(s, 'alienExplosion', null, { floor: rocket.floor, x: rocket.x, big: true });
      const boss = s.incidents.find((inc) => inc.id === rocket.target && inc.type === 'slimey' && inc.hp > 0);
      const alien = s.invasion?.aliens.find((a) => a.id === rocket.target && a.state === 'active');
      const target = boss?.id === rocket.target ? boss : alien;
      if (target && target.floor === rocket.floor && Math.abs(target.x - rocket.x) <= 16) {
        if (target === boss) damageSlimey(s, target, 100);
        else {
          target.hp = Math.max(0, target.hp - 100);
          if (!target.hp) killAlien(s, target, 'was hit by Marcus Vale', null, 'patrolGun');
        }
      }
    }
    m.stairsOnly = true;
    if (m.phase === 'leaving') {
      if (actorMove(s, m, 0, 10, dt, T.walkSpeed * 1.8, T.stairsSecondsPerFloor * 0.55)) s.vale = null;
      return;
    }
    const boss = slimeyBoss(s);
    const target = boss?.mode !== 'landing' ? boss : null;
    const alien = !target && liveAliens(s).filter((a) => !['peselosaurus', 'grumpol'].includes(a.type) && a.state === 'active' && !a.lift &&
      !a.hostage && !a.heldBy && !a.fallen).sort((a, b) =>
      Math.abs(a.floor - m.floor) - Math.abs(b.floor - m.floor))[0];
    const enemy = target || alien;
    if (!enemy) {
      m.target = null;
      m.phase = 'hiding';
      m.stamina = Math.min(200, m.stamina + dt * 3);
      actorMove(s, m, C.STAFF_HIDEOUT_FLOOR, C.STAFF_HIDEOUT_X, dt, T.walkSpeed * 1.8, T.stairsSecondsPerFloor * 0.55);
      return;
    }
    m.phase = 'active';
    m.target = enemy.id;
    m.face = Math.sign(enemy.x - m.x) || m.face;
    if (m.floor !== enemy.floor || Math.abs(m.x - enemy.x) > T.patrolRange) {
      actorMove(s, m, enemy.floor, clamp(enemy.x - m.face * 28, 8, C.WORLD_W - 8),
        dt, T.walkSpeed * 1.8, T.stairsSecondsPerFloor * 0.55);
      return;
    }
    if (s.upgrades.valeRocket && !m.rocketT) {
      m.rocketT = 3;
      m.rockets.push({ floor: enemy.floor, x: enemy.x, fromX: m.x, target: enemy.id, remaining: 0.6 });
    } else if (!s.upgrades.valeRocket) {
      m.fireT -= dt;
      while (m.fireT <= 0) {
        m.fireT += T.patrolFireInterval;
        const hit = rnd(s) < T.patrolHitChance;
        m.beam = { floor: enemy.floor, x: enemy.x + (hit ? 0 : 20), ox: m.x, t: 0.18 };
        if (!hit) continue;
        if (enemy === boss) damageSlimey(s, enemy, T.patrolDamage);
        else {
          enemy.hp = Math.max(0, enemy.hp - T.patrolDamage);
          if (!enemy.hp) killAlien(s, enemy, 'was shot by Marcus Vale', null, 'patrolGun');
        }
        if (enemy.hp <= 0) break;
      }
    }
    if (m.beam) m.beam.t = Math.max(0, m.beam.t - dt);
  }

  function updateSlimey(s, dt, opts) {
    for (const grenade of s.valeGrenades.slice()) {
      grenade.remaining -= dt;
      if (grenade.remaining > 1e-7) continue;
      s.valeGrenades.splice(s.valeGrenades.indexOf(grenade), 1);
      for (const boss of s.incidents.filter((inc) => inc.type === 'slimey' && inc.hp > 0 &&
          inc.mode !== 'landing' && inc.floor === grenade.floor &&
          Math.abs(inc.x - grenade.x) <= PATROL_WEAPONS.grenade.radius)) {
        damageSlimey(s, boss, PATROL_WEAPONS.grenade.damage);
      }
      for (const target of s.incidents.filter((inc) => ['bastard', 'voss'].includes(inc.type) &&
          inc.hp > 0 && inc.floor === grenade.floor && Math.abs(inc.x - grenade.x) <= PATROL_WEAPONS.grenade.radius)) {
        applyBastardDamage(s, target, PATROL_WEAPONS.grenade.damage, 'Marcus Vale grenade');
      }
      alienExplosion(s, grenade.floor, grenade.x, 'grenade', null, undefined, 'Marcus Vale');
    }
    const scheduledDay = s.slimeyLastDay + 7;
    if (scheduledDay <= T.lastDay && scheduledDay <= s.day &&
        (scheduledDay < s.day || s.minutes >= T.shiftMinutes / 2) && !opts.noIncidents &&
        !slimeyBoss(s) && !s.slimeyGrenades.some((grenade) => grenade.bossId === undefined)) {
      s.slimeyTriggered = true;
      s.slimeyLastDay = scheduledDay;
      if (s.vale && s.vale.phase !== 'leaving') s.vale.bossVisit = true;
      const tiers = [[1], [2], [3], [4, 4], [4, 4, 2]][scheduledDay / 7 - 1];
      tiers.forEach((tier, index) => {
        const x = 340 + (index - (tiers.length - 1) / 2) * 24;
        addIncident(s, 'slimey', TOP_FLOOR, x, {
          tier, landingX: x, hp: slimeyMaxHp({ tier }),
        });
      });
      emit(s, 'alarm', 'Slimey arrives in a huge rusty sausage-can rocket!', { floor: TOP_FLOOR, x: 340, towerSceneFocus: true });
    }
    for (const grenade of s.slimeyGrenades.slice()) {
      grenade.remaining = Math.max(0, grenade.remaining - dt);
      if (grenade.remaining > 1e-7) continue;
      s.slimeyGrenades.splice(s.slimeyGrenades.indexOf(grenade), 1);
      emit(s, 'alienExplosion', null, { floor: grenade.floor, x: grenade.x, big: true });
      const blast = { floor: grenade.floor };
      for (const actor of slimeyTargets(s, blast)) {
        if (Math.abs(actor.x - grenade.x) > T.slimeyGrenadeRadius) continue;
        slimeyDamageActor(s, actor, grenade.damage ?? T.slimeyGrenadeDamage, true);
        if (s.people.includes(actor) && actor.hp > 0 && actor.state !== 'injured') {
          delete actor.ratFleeT;
          delete actor.ratFleeX;
          knockOutPerson(s, actor, 'slimey');
          actor.blastRagT = 0.6;
        }
      }
    }
    for (const boss of s.incidents.filter((inc) => inc.type === 'slimey' && inc.hp > 0)) {
      boss.hurt = Math.max(0, (boss.hurt || 0) - dt);
      const floor = boss.floor, x = boss.x;
      updateSlimeyBoss(s, boss, dt);
      boss.moving = boss.floor !== floor || Math.abs(boss.x - x) > 0.01;
    }
    updateMarcusVale(s, dt);
  }

  function updateSlimeyBoss(s, boss, dt) {
    boss.phaseT += dt;
    boss.meleeT = Math.max(0, boss.meleeT - dt);
    boss.grenadeT = Math.max(0, boss.grenadeT - dt);
    if (boss.beam) boss.beam.t = Math.max(0, boss.beam.t - dt);
    if (boss.mode === 'landing') {
      if (boss.phaseT >= 4) Object.assign(boss, { mode: 'inspecting', phaseT: 0, x: boss.landingX ?? 340 });
      return;
    }
    let victims = slimeyTargets(s, boss);
    const food = boss.hp < slimeyMaxHp(boss) / 2 && victims.find((p) => s.people.includes(p) &&
      p.staffId === undefined && ['regular', 'claustro', 'ceo', 'celebrity', 'bigot'].includes(p.kind));
    if (food) {
      boss.face = Math.sign(food.x - boss.x) || boss.face;
      walk(boss, food.x, T.walkSpeed * 0.45 * slimeySpeed(boss), dt, s);
      if (Math.abs(food.x - boss.x) <= 10 && !boss.meleeT) {
        if (s.lovers?.ids.includes(food.id)) releaseLovers(s);
        for (const inc of s.incidents.filter((i) => i.person === food.id)) {
          clearIncidentAssignments(s, inc);
          s.incidents.splice(s.incidents.indexOf(inc), 1);
        }
        recordCasualty(s, food.name, food.scorecarder ? 'special' : 'npc', food.floor, food.x,
          'Devoured by Slimey', food.id, food.scorecarder ? 'scorecarder' : null,
          food.scorecarder ? 'scorecarder' : food.kind, food.look);
        s.people.splice(s.people.indexOf(food), 1);
        boss.hp = Math.min(slimeyMaxHp(boss), boss.hp + 100);
        boss.meleeT = 3;
        emit(s, 'alarm', 'Slimey devoured an NPC and regained 100 HP!', { floor: boss.floor, x: boss.x });
      }
    } else if (boss.mode === 'eating') {
      if (boss.phaseT >= C.CANTEEN.mealSeconds) Object.assign(boss, { mode: 'roaming', phaseT: 0, targetX: 340 });
    } else {
      const destination = boss.mode === 'inspecting' ? boss.targetX : boss.mode === 'canteen' ? C.CANTEEN.x : boss.targetX;
      boss.face = Math.sign(destination - boss.x) || boss.face;
      if (boss.mode === 'canteen' && boss.floor !== C.CANTEEN.floor) {
        boss.stairsOnly = true;
        actorMove(s, boss, C.CANTEEN.floor, C.CANTEEN.x, dt, T.walkSpeed * 0.45 * slimeySpeed(boss),
          T.stairsSecondsPerFloor * 1.5 / slimeySpeed(boss));
      } else if (walk(boss, destination, T.walkSpeed * 0.45 * slimeySpeed(boss), dt, s)) {
        if (boss.mode === 'canteen') Object.assign(boss, { mode: 'eating', phaseT: 0 });
        else if (destination === 340) boss.targetX = STAIRS_CX;
        else {
          boss.stairsT += dt;
          if (boss.stairsT >= T.stairsSecondsPerFloor * 1.5 / slimeySpeed(boss)) {
            boss.stairsT = 0;
            if (boss.mode === 'inspecting' && boss.floor > 0) boss.floor--;
            else if (boss.mode === 'inspecting') boss.mode = 'canteen';
            else boss.floor = boss.floor === TOP_FLOOR ? boss.floor - 1 :
              boss.floor === 0 ? 1 : boss.floor + (rnd(s) < 0.5 ? -1 : 1);
            boss.targetX = 340;
          }
        }
      }
    }
    boss.messT += dt;
    if (boss.messT >= 15) {
      boss.messT = 0;
      addIncident(s, 'mess', boss.floor, boss.x, { kind: 'alien poo', spooky: true });
    }
    victims = slimeyTargets(s, boss);
    const nearby = victims.find((a) => Math.abs(a.x - boss.x) <= 12 && (s.people.includes(a) || s.crew.includes(a)));
    if (nearby && !boss.meleeT && nearby !== food) {
      boss.meleeT = 3;
      if (s.people.includes(nearby)) knockOutPerson(s, nearby, 'slimey');
      else {
        nearby.goal = null;
        nearby.goalQueue = [];
        nearby.task = null;
        nearby.state = 'down';
        nearby.slimeyKnockoutT = 30;
      }
      emit(s, 'alarm', 'Slimey knocked someone out for 30 seconds!', { floor: boss.floor, x: boss.x });
    }
    for (const p of victims.filter((a) => s.people.includes(a) && a !== food || a === food && Math.abs(a.x - boss.x) > 10)) {
      if (!slimeyExposed(p)) continue;
      p.ratFleeT = 2;
      p.ratFleeX = p.x >= boss.x ? C.WORLD_W - 10 : 10;
    }
    const target = victims.filter((a) => slimeyExposed(a) && Math.abs(a.x - boss.x) <= T.slimeyLaserRange)
      .sort((a, b) => Math.abs(a.x - boss.x) - Math.abs(b.x - boss.x))[0];
    boss.laserT -= dt;
    if (target && boss.laserT <= 0) {
      boss.laserT = 1 / rint(s, 1, 3);
      const hit = rnd(s) < T.slimeyLaserHitChance;
      boss.beam = { floor: boss.floor, ox: boss.x, x: target.x + (hit ? 0 : 16), t: 0.18 };
      if (hit || target === s.vale) slimeyDamageActor(s, target, hit ? slimeyDamage(boss, T.slimeyLaserDamage) : 0);
    }
    if (target && !boss.grenadeT && !s.slimeyGrenades.some((g) => g.bossId === boss.id || g.bossId === undefined)) {
      boss.grenadeT = 12;
      const count = slimeyTier(boss) === 3 && boss.hp < slimeyMaxHp(boss) * 0.3 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        s.slimeyGrenades.push({ id: s.nextId++, bossId: boss.id, floor: target.floor,
          x: clamp(target.x + (i - (count - 1) / 2) * 12, 0, C.WORLD_W - 1),
          damage: slimeyDamage(boss, T.slimeyGrenadeDamage), remaining: 3 });
      }
      emit(s, 'alarm', 'Poo grenade! Star Patrol has three seconds to return it!', { floor: target.floor, x: target.x });
    }
  }

  function updateTowerEncounter(s, dt, opts) {
    if (!s.towerEncounterTriggered && s.day === 5 && s.minutes >= 180 * T.gameMinutesPerSecond && !opts.noIncidents) {
      s.towerEncounterTriggered = true;
      unlockAchievement(s, 'event:tower');
      const outage = s.incidents.find((inc) => inc.type === 'lightsout');
      if (outage) outage.fullBlackout = true;
      else addIncident(s, 'lightsout', C.ENGINE_PANEL.floor, C.ENGINE_PANEL.x, { fullBlackout: true });
      const engineer = addIncident(s, 'towerEngineer', 23, 352);
      const saboteur = addIncident(s, 'towerSaboteur', 23, 30);
      s.towerEncounter = { elapsed: 0, engineer: engineer.id, saboteur: saboteur.id,
        timeline: 2, shots: 0 };
      emit(s, 'alarm', 'A saboteur has cut the power! Engineer Marcus Vale confronts him on floor 23.',
        { floor: 23, x: 200, towerSceneFocus: true });
      return;
    }
    const scene = s.towerEncounter;
    if (!scene) return;
    const engineer = s.incidents.find((inc) => inc.id === scene.engineer);
    const saboteur = s.incidents.find((inc) => inc.id === scene.saboteur);
    if (scene.outcome) {
      s.valeUnlocked = true;
      scene.exitElapsed += dt;
      const exitFloor = scene.exitFloor;
      const walkToStairs = 0.75;
      if (scene.exitElapsed < walkToStairs) {
        engineer.floor = exitFloor;
        const remaining = walkToStairs - (scene.exitElapsed - dt);
        engineer.x += (STAIRS_CX - engineer.x) * Math.min(1, dt / remaining);
      } else {
        const stairsElapsed = scene.exitElapsed - walkToStairs;
        const floorsDown = Math.floor(stairsElapsed / T.stairsSecondsPerFloor);
        engineer.floor = Math.max(0, exitFloor - floorsDown);
        engineer.x = STAIRS_CX;
        if (engineer.floor === 0) {
          const lobbyElapsed = stairsElapsed - exitFloor * T.stairsSecondsPerFloor;
          engineer.x = STAIRS_CX + (10 - STAIRS_CX) * Math.min(1, lobbyElapsed);
          if (lobbyElapsed >= 1) {
            s.incidents = s.incidents.filter((inc) => inc.id !== engineer.id);
            s.towerEncounter = null;
          }
        }
      }
      return;
    }
    const previous = scene.elapsed;
    scene.elapsed = Math.min(52, scene.elapsed + dt);
    const t = scene.elapsed;
    const shaft = doorX(C.ELEVATORS.findIndex((e) => e.service));
    if (scene.timeline === 2 && t < 37) {
      if (t < 2) {
        engineer.floor = saboteur.floor = 23;
        engineer.x = 352 - 52 * t / 2;
        saboteur.x = 30 + 48 * t / 2;
      } else if (t < 12) {
        engineer.floor = saboteur.floor = 23;
        engineer.x = 300;
        saboteur.x = 78;
      } else {
        saboteur.floor = t < 15 ? 23 : t < 27 ? 23 + (t - 15) / 2 : 29;
        saboteur.x = t < 15 ? 78 - 70 * (t - 12) / 3 :
          t < 27 ? 8 : t < 32 ? 8 + (shaft + 6 - 8) * (t - 27) / 5 : shaft + 6;
        engineer.floor = t < 18 ? 23 : t < 30 ? 23 + (t - 18) / 2 : 29;
        engineer.x = t < 18 ? 300 - 292 * (t - 12) / 6 :
          t < 30 ? 8 : 8 + (shaft - 14 - 8) * (t - 30) / 7;
      }
    } else if (scene.timeline === 2) {
      engineer.floor = 29;
      engineer.x = shaft - 14;
      saboteur.x = shaft + (t < 42 ? 6 : 0);
      saboteur.floor = t < 42 ? 29 : 29 - 31 * Math.pow((t - 42) / 10, 1.6);
    } else if (t < 4) {
      engineer.floor = saboteur.floor = 23;
      engineer.x = 340 - t / 4 * 312;
      saboteur.x = 356 - t / 4 * 340;
    } else if (t < 28) {
      const trip = (t - 4) / 4;
      const floor = Math.min(5, Math.floor(trip));
      const phase = trip - floor;
      engineer.floor = saboteur.floor = 23 + floor + Math.max(0, (phase - 0.75) * 4);
      const x = phase < 0.75 ? 16 + Math.sin(Math.PI * phase / 0.75) * 324 : 16;
      engineer.x = clamp(x + 12, 16, C.WORLD_W - 16);
      saboteur.x = x;
    } else if (t < 32) {
      engineer.floor = saboteur.floor = 29;
      const p = (t - 28) / 4;
      engineer.x = 28 + (shaft - 18 - 28) * p;
      saboteur.x = 16 + (shaft + 8 - 16) * p;
    } else {
      engineer.floor = 29;
      engineer.x = shaft - 14;
      saboteur.x = shaft + (t < 42 ? 6 : 0);
      saboteur.floor = t < 42 ? 29 : 29 - 31 * Math.pow((t - 42) / 10, 1.6);
    }
    if (scene.timeline === 2) {
      while (scene.shots < 10 && t >= 3 + scene.shots) {
        scene.shots++;
        damageTowerShootoutBystanders(s);
      }
    }
    const ghost = t < 52 && s.incidents.find((inc) => inc.type === 'ghost' && !inc.hidden &&
      [engineer, saboteur].some((actor) => Math.abs(inc.floor - actor.floor) < 0.5 &&
        Math.abs(inc.x - actor.x) <= 45));
    if (ghost) {
      s.valeUnlocked = true;
      makeTowerCorpse(s, saboteur, saboteur.floor, saboteur.x, 'Silas Voss died of a heart attack');
      scene.outcome = 'ghost';
      scene.exitElapsed = 0;
      scene.exitFloor = Math.max(0, Math.round(engineer.floor));
      emit(s, 'alarm', 'Silas Voss died of a heart attack after encountering a ghost. Call the coroner.',
        { floor: saboteur.floor, x: saboteur.x });
      emit(s, 'info', 'Marcus: Call someone. He is heading to the lobby to leave the building.',
        { floor: engineer.floor, x: engineer.x });
      return;
    }
    if (previous < 42 && t >= 42) {
      emit(s, 'alarm', 'Marcus: Clear the shaft! The damaged counterweight breaks loose!', { floor: 29, x: shaft });
      emit(s, 'info', 'Silas: AAAAA!', { towerFallFocus: saboteur.id });
    }
    if (t >= 52) {
      s.valeUnlocked = true;
      makeTowerCorpse(s, saboteur, C.MIN_FLOOR, shaft, 'Silas Voss died');
      scene.outcome = 'completed';
      scene.exitElapsed = 0;
      scene.exitFloor = Math.max(0, Math.round(engineer.floor));
      emit(s, 'alarm', 'Silas Voss fell to B2. Call the coroner.', { floor: C.MIN_FLOOR, x: shaft });
      emit(s, 'info', 'Marcus Vale is heading to the lobby and leaving the building.', { floor: engineer.floor, x: engineer.x });
    }
  }

  function step(s, dt, opts) {
    opts = opts || {};
    if (s.over || s.won || s.dayEnded) return;
    if (s.minutes >= T.shiftMinutes && s.toiletBlow && !s.bastardSaga.overtime) {
      updateValveToiletBlow(s, dt);
      if (!s.toiletBlow) {
        fadeGhostsAtDawn(s);
        endShift(s);
      }
      return;
    }
    cleanupCanteenSeats(s);
    updateMultitasking(s);
    const before = new Map(s.crew.concat(s.people, s.invasion?.aliens || [], s.incidents.filter((inc) => STAINABLE_NPCS.includes(inc.type) || inc.sceneVictim))
      .map((a) => [a.id, { floor: a.floor, x: a.x, state: a.state, mode: a.mode, roomSide: a.roomSide }]));
    s.cryingChildren.forEach((a) => before.set(a, { floor: a.floor, x: a.x, state: a.state,
      stairsDir: a.stairsDir, scuffleGrinch: a.scuffleGrinch }));
    updateStains(s, before);
    s.sprayT = Math.max(0, s.sprayT - dt);
    updateValveToiletBlow(s, dt);
    syncFireLockdown(s);
    if (s.upgrades.autoFireSystems && s.upgrades.fireSystems && s.sprinklerDay !== s.day &&
        s.incidents.some((inc) => inc.type === 'fire' && C.FLOOR_TYPES[inc.floor] !== 'servers')) {
      useFireSystems(s);
    }
    for (const d of s.dispensers) if (d.cooldown > 0) d.cooldown = Math.max(0, d.cooldown - dt);
    updateCoffeeMachines(s, dt);
    updateWaste(s, dt);
    for (const c of s.crew) {
      for (const kind of Object.keys(c.abilityCooldowns)) c.abilityCooldowns[kind] = Math.max(0, c.abilityCooldowns[kind] - dt);
    }
    if (s.blackout > 0) s.blackout = Math.max(0, s.blackout - dt);
    if (s.superT > 0) s.superT = Math.max(0, s.superT - dt);
    if (s.superBoostT > 0) s.superBoostT = Math.max(0, s.superBoostT - dt);
    if (s.shpBurstT > 0) s.shpBurstT = Math.max(0, s.shpBurstT - dt);
    if (s.restT > 0) s.restT = Math.max(0, s.restT - dt);
    coolDown(s, dt);
    updateJoyConversion(s, dt);
    if (s.upgrades.superCharger) chargeSuper(s, 2 * dt);
    s.minutes = Math.min(T.shiftMinutes, s.minutes + dt * T.gameMinutesPerSecond);
    updateGhostAfflictions(s, dt);
    if (s.minutes >= T.shiftMinutes - 1e-7 &&
        s.incidents.some((inc) => ['bastard', 'voss'].includes(inc.type))) {
      s.bastardSaga.overtime = true;
    }
    if (s.minutes >= T.shiftMinutes - 1e-7 && !s.toiletBlow && !s.bastardSaga.overtime) fadeGhostsAtDawn(s);
    if (!opts.noIncidents) updateGhostSpawns(s);
    updateTowerEncounter(s, dt, opts);
    updateConstruction(s, dt);
    updateInvasion(s, dt, opts);
    updateSlimey(s, dt, opts);
    updateBastardSaga(s, dt, opts);
    if (!opts.noPeople) {
      updateStaffSchedule(s);
      spawnPeople(s, dt);
    }
    updateRoofStrike(s, dt, opts);
    if (!opts.noIncidents) {
      trySpawnStreetVisitors(s);
      trySpawnIncidents(s, dt);
      trySpawnHolidayVisitors(s);
      trySpawnMarauder(s);
      trySpawnPorkhead(s);
    }
    updatePoisoning(s);
    trySpawnDaniel(s);
    if (!opts.noPeople && !s.lovers) {
      if (s.loversDay !== s.day && rnd(s) < dt / T.loversSpawnSeconds) spawnLovers(s);
      else if (s.shp >= T.loveReliefShp && isCooling(s) && rnd(s) < dt / T.loveReliefSeconds) spawnLovers(s, true);
    }
    if (!opts.noPeople && s.day === 1 && !s.scorecarderSpawned &&
        s.people.filter((p) => !p.staffId).length < C.MAX_AMBIENT_PEOPLE) {
      const p = spawnPerson(s, 0, 0, 'regular');
      Object.assign(p, { name: 'Scorecarder', scorecarder: true, hp: 45, x: 6 });
      visitCanteen(s, p);
      s.scorecarderSpawned = true;
    }
    updateCashTips(s, dt);
    updateCelebrityBags(s, dt);
    updateLovers(s, dt);
    for (const e of s.elevators) e.held = false;
    updateCrew(s, dt, opts);
    updatePatrolRescue(s, dt);
    updateBodySnatches(s, dt);
    updateEmergencyResponse(s, dt);
    if (s.over) return;
    for (const e of s.elevators) {
      updateCabin(s, e, dt);
      updateElevator(s, e, dt);
      if (s.over) return;
    }
    updatePeople(s, dt);
    updateRoaches(s, dt);
    updateRats(s, dt);
    if (s.over) return;
    burnCrossingAgents(s, dt, before);
    updateIncidents(s, dt);
    if (s.over) return;
    updateFurniture(s, dt);
    updateCryingChildren(s, dt);
    updateSlips(s, dt, before);
    const vehicles = s.responders.filter((r) => !r.team || r.id === r.team)
      .map((r) => ({ responder: r, id: r.id, team: r.team, phase: r.phase, t: r.t }));
    updateResponders(s, dt);
    updateStains(s, before);
    carParkCollisions(s, before, vehicles);
    if (!opts.noIncidents) trySpawnHarassers(s);
    if (!opts.noPeople) {
      trySpawnDogInvasion(s);
      trySpawnBirdInvasion(s);
    }
    updateMultitasking(s);
    updateAnimalWatch(s);
    updatePestExperts(s);
    updateFloorCare(s);
    updatePatrol(s, dt);
    cleanupBurnCasualties(s);
    updateLootLust(s);
    updateBodySnatches(s, 0);
    cleanupCanteenSeats(s);
    for (const p of s.people) if (p.scorecarderPotion && !p.dining) delete p.scorecarderPotion;
    if (s.minutes >= T.shiftMinutes - 1e-7) {
      s.minutes = T.shiftMinutes;
      if (!s.toiletBlow && !s.bastardSaga.overtime) endShift(s);
    }
  }

  // Simulate in small fixed sub-steps for stability.
  function advance(s, dt, opts) {
    let left = dt;
    while (left > 1e-6) {
      const h = Math.min(0.05, left);
      step(s, h, opts);
      left -= h;
      if (s.over || s.won || s.dayEnded) break;
    }
  }

  function serialize(s) {
    const copy = Object.assign({}, s, { events: [], crew: s.crew.map((c) =>
      c.goal?.intent?.type === 'dispenserWait' ? { ...c, goal: null } : c) });
    return JSON.stringify(copy);
  }
  function deserialize(json) {
    const s = JSON.parse(json);
    const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
    const known = (table, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key);
    const numbers = (value, keys) => object(value) && keys.every((key) => Number.isFinite(value[key]));
    const position = (value) => numbers(value, ['x', 'floor']) && value.floor >= -2 && value.floor < C.FLOORS;
    const validGhostIdentity = (identity) => typeof identity === 'string' &&
      (['generic', 'npc', 'special', 'staff', 'patrol', 'scorecarder', 'bastard1', 'bastard2', 'bastard3', 'voss'].includes(identity) ||
        known(C.PERSON_KINDS, identity) || known(C.INCIDENTS, identity) ||
        known(C.ROLES, identity) || known(C.STAFF_PROFESSIONS, identity));
    const validGhostLook = (look) => look === undefined || Array.isArray(look) && look.length === 3 &&
      look.every((part) => Number.isInteger(part) && part >= 0 && part <= 7);
    const validGhostAfflictions = (actor) => ['ghostRoaches', 'ghostGoo', 'ghostStench', 'slimeyGoo'].every((key) =>
      actor[key] === undefined || typeof actor[key] === 'boolean') &&
      (actor.ghostFoulT === undefined || (actor.ghostGoo || actor.ghostStench || actor.slimeyGoo) &&
        Number.isFinite(actor.ghostFoulT) && actor.ghostFoulT >= 0 && actor.ghostFoulT < 10);
    if (object(s)) {
      s.casualties ??= [];
      s.ghostMilestones ??= Math.floor(((s.shp || 0) + (s.divineShpOffset || 0)) / 1000);
      s.ghostCredits ??= s.ghostMilestones;
      s.ghostEncounterDay ??= 0;
      if (!Array.isArray(s.casualties) || !s.casualties.every((entry) => object(entry) &&
          typeof entry.name === 'string' && ['npc', 'special', 'staff', 'patrol'].includes(entry.category) &&
          Number.isFinite(entry.floor) && Number.isFinite(entry.x) && typeof entry.cause === 'string' &&
          Number.isInteger(entry.day) && entry.day >= 1 && entry.day <= s.day &&
          Number.isFinite(entry.minute) && entry.minute >= 0 && entry.minute <= T.shiftMinutes &&
          (entry.tier === casualtyTier(entry.category, entry.identity || entry.specialType) ||
            entry.category === 'staff' && C.STAFF_PROFESSIONS[entry.identity] && entry.tier === 3 ||
            entry.identity === undefined && entry.tier === ({ npc: 1, special: 2, staff: 3, patrol: 4 })[entry.category]) &&
          (entry.identity === undefined || validGhostIdentity(entry.identity)) && validGhostLook(entry.look) &&
          ['pending', 'spawned', 'cancelled', 'purged'].includes(entry.ghost) &&
          (entry.ghostId === undefined || Number.isInteger(entry.ghostId) && entry.ghostId > 0 && entry.ghostId < s.nextId) &&
          (entry.actorId === null || Number.isInteger(entry.actorId) && entry.actorId > 0 ||
            typeof entry.actorId === 'string' && entry.actorId.length > 0) &&
          (entry.specialType === null || typeof entry.specialType === 'string')) ||
          !Number.isInteger(s.ghostMilestones) || s.ghostMilestones < 0 ||
          !Number.isInteger(s.ghostCredits) || s.ghostCredits < 0 || s.ghostCredits > s.ghostMilestones ||
          !Number.isInteger(s.ghostEncounterDay) || s.ghostEncounterDay < 0 || s.ghostEncounterDay > s.day) {
        throw new Error('Invalid or incompatible save file');
      }
      for (const entry of s.casualties) {
        if (!entry.identity && entry.specialType) {
          entry.identity = entry.specialType;
          entry.tier = casualtyTier(entry.category, entry.identity);
          const ghost = Array.isArray(s.incidents) && s.incidents.find((inc) =>
            inc.type === 'ghost' && inc.id === entry.ghostId);
          if (ghost) {
            ghost.identity = entry.identity;
            ghost.tier = entry.tier;
            ghost.attackKind = ghostAttackKind(ghost.identity, ghost.tier);
          }
        }
        const profession = entry.category === 'staff' && C.STAFF_PROFESSIONS[entry.identity];
        if (profession) {
          entry.tier = 1;
          const ghost = Array.isArray(s.incidents) && s.incidents.find((inc) =>
            inc.type === 'ghost' && inc.id === entry.ghostId);
          if (ghost) {
            const employee = s.staff.find((member) => member.id === entry.actorId);
            ghost.identity = entry.identity;
            ghost.tier = 1;
            ghost.staffGhost = true;
            ghost.staffFloors = profession.floors.slice();
            delete ghost.basement;
            delete ghost.hidden;
            delete ghost.moveT;
            delete ghost.mode;
            ghost.floor = employee && profession.floors.includes(employee.workFloor) ?
              employee.workFloor : profession.floors[0];
            ghost.x = Number.isFinite(employee?.workX) ? employee.workX : ghost.x;
            ghost.home = ghost.x;
            ghost.staffTargetFloor = ghost.floor;
            ghost.staffHomeX = ghost.x;
            ghost.staffTargetX = ghost.x;
            ghost.staffRoamT ??= 6;
            ghost.staffStepT ??= 0;
            ghost.attackKind = 'fright';
          }
        }
      }
      s.slimeyTriggered ??= s.day > 7;
      s.slimeyDefeated ??= false;
      s.slimeyLastDay ??= s.slimeyTriggered && s.day >= 7 ?
        Math.max(7, Math.floor((s.day - 1) / 7) * 7) : 0;
      s.slimeyGrenades ??= [];
      s.valeUnlocked ??= !!s.towerEncounterTriggered && (s.day > 5 || !!s.towerEncounter?.outcome);
      s.valeCallDay ??= 0;
      s.vale ??= null;
      s.valeGrenades ??= [];
      s.toiletBlow ??= null;
      if (s.toiletBlowCooldown === undefined) s.toiletBlowCooldown = 0;
      if (s.toiletBlow && s.toiletBlow.victimId === undefined) s.toiletBlow.victimId = null;
      if (s.bastardSaga === undefined) {
        s.bastardSaga = {
          triggered: BASTARD_WAVES.filter((day) => day < s.day || day === s.day && s.minutes >= 120),
          overtime: false, helicopter: null,
        };
      }
      if (object(s.vale)) s.vale.grenadeT ??= 0;
      const validPoint = (a) => position(a) && Number.isInteger(a.floor) &&
        a.floor >= 0 && a.x >= 0 && a.x < C.WORLD_W;
      const timer = (value, max) => Number.isFinite(value) && value >= 0 && value <= max;
      const validVale = s.vale === null || object(s.vale) && validPoint(s.vale) &&
        Number.isInteger(s.vale.id) && s.vale.id > 0 && s.vale.id < s.nextId &&
        ['active', 'hiding', 'leaving'].includes(s.vale.phase) && typeof s.vale.bossVisit === 'boolean' &&
        timer(s.vale.hp, 200) && timer(s.vale.stamina, 200) &&
        timer(s.vale.stairsT, T.stairsSecondsPerFloor) && timer(s.vale.rocketT, 3) && timer(s.vale.grenadeT, 15) &&
        Number.isFinite(s.vale.fireT) && timer(s.vale.duckT, 0.4) && timer(s.vale.rollT, 0.6) &&
        Array.isArray(s.vale.rockets) && s.vale.rockets.length <= 1 &&
        s.vale.rockets.every((r) => validPoint(r) && timer(r.remaining, 0.6) && r.remaining > 0 &&
          Number.isInteger(r.target) && r.target > 0 && r.target < s.nextId && Number.isFinite(r.fromX));
      if (typeof s.slimeyTriggered !== 'boolean' || typeof s.slimeyDefeated !== 'boolean' ||
          !Number.isInteger(s.slimeyLastDay) || s.slimeyLastDay < 0 ||
          s.slimeyLastDay > s.day || s.slimeyLastDay % 7 !== 0 ||
          typeof s.valeUnlocked !== 'boolean' || !Number.isInteger(s.valeCallDay) ||
          s.valeCallDay < 0 || s.valeCallDay > s.day || !validVale ||
          !timer(s.toiletBlowCooldown, 10) ||
          s.toiletBlow !== null && (!object(s.toiletBlow) ||
            s.won || s.dayEnded ||
            !C.TOILETS.concat(C.EXTRA_TOILETS.filter((spot) => s.upgrades?.[spot.upgrade] &&
              !(s.construction?.type === 'toilet' && s.construction.upgrade === spot.upgrade && s.construction.phase !== 'done')))
              .some((spot) => spot.floor === s.toiletBlow.floor && spot.x === s.toiletBlow.x) ||
            !['shake', 'leak'].includes(s.toiletBlow.phase) || !timer(s.toiletBlow.t, 6) ||
            s.toiletBlow.t >= 6 || (s.toiletBlow.phase === 'shake') !== (s.toiletBlow.t < 3) ||
            !(s.toiletBlow.victimId === null || Number.isInteger(s.toiletBlow.victimId) &&
              s.toiletBlow.victimId > 0 && s.toiletBlow.victimId < s.nextId)) ||
          !object(s.bastardSaga) || !Array.isArray(s.bastardSaga.triggered) ||
          s.bastardSaga.triggered.some((day) => !BASTARD_WAVES.includes(day) || day > s.day) ||
          new Set(s.bastardSaga.triggered).size !== s.bastardSaga.triggered.length ||
          typeof s.bastardSaga.overtime !== 'boolean' ||
          !(s.bastardSaga.helicopter === null || object(s.bastardSaga.helicopter) &&
            BASTARD_WAVES.includes(s.bastardSaga.helicopter.day) &&
            s.bastardSaga.triggered.includes(s.bastardSaga.helicopter.day) &&
            timer(s.bastardSaga.helicopter.t, 4) && s.bastardSaga.helicopter.t < 4) ||
          !Array.isArray(s.valeGrenades) || s.valeGrenades.length > 1 ||
          !s.valeGrenades.every((g) => validPoint(g) && Number.isFinite(g.fromX) &&
            g.fromX >= 0 && g.fromX < C.WORLD_W && timer(g.remaining, 3) && g.remaining > 0) ||
          !Array.isArray(s.slimeyGrenades) || s.slimeyGrenades.length > 6 ||
          !s.slimeyGrenades.every((g) => validPoint(g) && Number.isInteger(g.id) && g.id > 0 &&
            g.id < s.nextId && timer(g.remaining, 3) && g.remaining > 0 &&
            (g.bossId === undefined || Number.isInteger(g.bossId) && g.bossId > 0 && g.bossId < s.nextId) &&
            (g.damage === undefined || Number.isFinite(g.damage) && g.damage >= T.slimeyGrenadeDamage &&
              g.damage <= slimeyDamage({ tier: 4 }, T.slimeyGrenadeDamage))) ||
          s.slimeyDefeated && !s.slimeyTriggered ||
          s.vale !== null && (!s.valeUnlocked || s.valeCallDay !== s.day) ||
          Array.isArray(s.incidents) && (s.incidents.filter((i) => i?.type === 'slimey').length > 3 ||
            s.incidents.some((i) => i?.type === 'slimey' && (!s.slimeyTriggered ||
              (i.tier !== undefined && (!Number.isInteger(i.tier) || i.tier < 1 || i.tier > 4)) ||
              (i.landingX !== undefined && (!Number.isFinite(i.landingX) || i.landingX < 0 || i.landingX >= C.WORLD_W)) ||
              !validPoint(i) || !['landing', 'inspecting', 'canteen', 'eating', 'roaming'].includes(i.mode) ||
              !numbers(i, ['phaseT', 'targetX', 'stairsT', 'laserT', 'grenadeT', 'messT', 'meleeT']) ||
              i.phaseT < 0 || !timer(i.grenadeT, 12) || !timer(i.messT, 15) ||
              !timer(i.meleeT, 3) || !timer(i.stairsT, T.stairsSecondsPerFloor * 1.5))))) {
        throw new Error('Invalid or incompatible save file');
      }
    }
    if (object(s) && s.spaceAmbulance === undefined) s.spaceAmbulance = { phase: 'idle', patientId: null, queue: [], timer: 0, quote: null, quoteIndex: -1 };
    if (object(s) && s.difficulty === undefined) s.difficulty = 'hardcore';
    if (object(s) && s.construction === undefined) s.construction = null;
    if (object(s) && s.showers === undefined) s.showers = [];
    if (object(s) && s.pooPotionShopVersion === undefined) {
      if (object(s.upgrades) && s.upgrades.canteenConnection === true) s.upgrades.pooPotion = true;
      s.pooPotionShopVersion = 1;
    }
    if (object(s) && s.bodySnatches === undefined) s.bodySnatches = [];
    if (object(s) && s.staff === undefined) s.staff = createStaffRoster();
    if (object(s) && Array.isArray(s.staff) && s.staff.length === 52 &&
        !s.staff.some((member) => member?.profession === 'canteenService')) {
      s.staff.push(...createStaffRoster().filter((member) => member.profession === 'canteenService'));
    }
    if (object(s) && s.staffScheduleMinute === undefined) s.staffScheduleMinute = -1;
    if (object(s) && s.bullySchedule === undefined) s.bullySchedule = null;
    if (object(s) && s.superBoostT === undefined) s.superBoostT = 0;
    if (object(s) && s.shpBurstT === undefined) s.shpBurstT = 0;
    if (object(s) && s.coffeeMachines === undefined) {
      s.coffeeMachines = C.COFFEE_MACHINES.map((spot) => ({ ...spot, cooldown: 0, broken: false, service: null }));
    }
    if (object(s) && s.bins === undefined) {
      s.bins = Array.from({ length: C.FLOORS - C.MIN_FLOOR }, (_, i) => ({ floor: i + C.MIN_FLOOR, x: C.BIN_X, fill: 0, dirty: false }));
    }
    if (object(s) && s.waste === undefined) s.waste = { phase: 'idle', progress: 0, bags: 0, queued: 0 };
    if (object(s?.waste) && s.waste.queued === undefined) s.waste.queued = 0;
    if (object(s) && s.version === 1) {
      if (Array.isArray(s.crew)) s.crew.forEach((c) => {
        if (!object(c)) return;
        if (c.stamina === undefined) c.stamina = 100;
        if (c.exhausted === undefined) c.exhausted = false;
        if (c.sleepRemaining === undefined) c.sleepRemaining = 0;
      });
      if (Array.isArray(s.dispensers)) {
        s.dispensers.forEach((d) => {
          if (object(d) && object(d.stock) && d.stock.food === undefined) d.stock.food = C.ITEMS.food.stock;
        });
      }
      s.version = 2;
    }
    if (object(s) && Array.isArray(s.crew)) s.crew.forEach((c) => {
      if (object(c) && c.level === undefined && c.xp === undefined) { c.level = 1; c.xp = 0; }
      if (!object(c)) return;
      if (c.multitasking === undefined) c.multitasking = 0;
      if (c.multitaskingOn === undefined) c.multitaskingOn = false;
      if (c.goalQueue === undefined) c.goalQueue = [];
      if (c.bonusXp === undefined) c.bonusXp = 0;
      if (c.bonusLevels === undefined) c.bonusLevels = 0;
      if (c.abilityCooldowns === undefined) c.abilityCooldowns = { rescue: 0, ambulance: 0, revive: 0, speed: 0 };
      if (c.speedBurst === undefined) c.speedBurst = 0;
      if (c.exorcismDay === undefined) c.exorcismDay = 0;
      if (c.patrol === undefined) c.patrol = false;
      if (c.torch === undefined) c.torch = false;
      if (c.animalWatch === undefined) c.animalWatch = false;
      if (c.careFloor === undefined) c.careFloor = null;
      if (c.donutT === undefined) c.donutT = 0;
      if (c.wcRemaining === undefined) c.wcRemaining = 0;
      if (c.mealRemaining === undefined) c.mealRemaining = 0;
      if (c.mealDay === undefined) c.mealDay = 0;
      if (typeof c.task === 'string' && c.task.startsWith('catch:') &&
          !(c.goal && c.goal.intent && c.goal.intent.type === 'catchAnimal' && c.task === 'catch:' + c.goal.intent.person)) c.task = null;
      if (c.patrolTimer === undefined) c.patrolTimer = 0;
      if (c.socialRemaining === undefined) c.socialRemaining = 0;
      if (c.seat === undefined) c.seat = null;
      if (c.awaitingOrders === undefined) c.awaitingOrders = false;
      if (c.fleeing === undefined) c.fleeing = false;
      if (c.preferredLift === undefined) c.preferredLift = 'S';
      if (c.liftId === undefined) c.liftId = ['riding', 'waitLift'].includes(c.state) || c.via === 'lift' ? 'S' : null;
      if (c.trappedHeartAttackRolled === undefined) c.trappedHeartAttackRolled = false;
      if (object(c.goal) && object(c.goal.intent) && c.goal.intent.type === 'restockDispenser') {
        if (c.goal.intent.kind === undefined) c.goal.intent.kind = 'dispenser';
        if (c.goal.intent.progress === undefined) c.goal.intent.progress = 0;
      }
    });
    if (object(s) && Array.isArray(s.people)) s.people.forEach((p) => {
      if (object(p) && p.hp === undefined) p.hp = 100;
      if (object(p) && p.invasionEntry === 282) p.invasionEntry = C.WORLD_W - 102;
      if (object(p) && p.floor > 0 && p.state === 'walkOut' && !p.dining && p.tx === 455) p.tx = 352;
      if (object(p) && p.kind === 'dog' && p.breed === undefined) p.breed = 'mixed';
      if (object(p) && object(p.dining) && p.dining.triedToilets === undefined) {
        p.dining.triedToilets = p.dining.phase === 'using' ? [p.dining.toilet] : [];
      }
    });
    if (object(s) && Array.isArray(s.responders)) s.responders.forEach((r) => {
      if (!object(r) || r.state !== undefined) return;
      if (r.phase === 'climb') r.phase = 'travel';
      if (Number.isFinite(r.work) && r.work > 4) r.work = 4;
      Object.assign(r, { state: 'idle', goal: null, liftId: null, liftTarget: null,
        stairsT: 0, stairsDir: 0, waitT: 0 });
    });
    if (object(s)) {
      if (s.achievements === undefined) {
        s.achievements = newAchievements();
        s.achievements.upgradesIndexed = false;
        s.achievements.collectionIndexed = false;
      } else if (object(s.achievements) && s.achievements.upgradesIndexed === undefined) {
        s.achievements.upgradesIndexed = false;
      }
      if (object(s.achievements) && s.achievements.collectionIndexed === undefined) s.achievements.collectionIndexed = false;
      if (s.towerEncounterTriggered === undefined) s.towerEncounterTriggered = s.day > 5 || (s.day === 5 && s.minutes >= 180 * T.gameMinutesPerSecond);
      if (s.porkArrivalDay === undefined) s.porkArrivalDay = s.day === 1 ||
        s.minutes >= (9 - T.shiftStartHour) * 60 ? s.day : 0;
      if (s.porkLunchDay === undefined) s.porkLunchDay = s.minutes >= (13 - T.shiftStartHour) * 60 ? s.day : 0;
      if (s.towerEncounter === undefined) s.towerEncounter = null;
      if (s.alienInvasionTriggered === undefined) s.alienInvasionTriggered = s.day > 2;
      if (s.invasion === undefined) s.invasion = null;
      if (s.alienWaveMilestone === undefined) s.alienWaveMilestone = Math.floor(((s.shp || 0) + (s.divineShpOffset || 0)) / T.alienWaveMilestone);
      if (s.curiousWaveMilestone === undefined) s.curiousWaveMilestone = Math.floor(((s.shp || 0) + (s.divineShpOffset || 0)) / T.curiousWaveMilestone);
      if (s.macaoWaveMilestone === undefined) s.macaoWaveMilestone = Math.floor(((s.shp || 0) + (s.divineShpOffset || 0)) / 7777);
      if (s.curiousBusTriggered === undefined) s.curiousBusTriggered = s.day > 4;
      if (s.patrolXp === undefined) s.patrolXp = { captain: 0, slim: 0, fat: 0 };
      if (s.patrolTraining === undefined) s.patrolTraining = { captain: false, slim: false, fat: false };
      if (object(s.invasion)) {
        const inv = s.invasion;
        if (object(inv.patrol) && inv.patrol.retreat === undefined) inv.patrol.retreat = false;
        if (inv.shipKind === undefined) inv.shipKind = 'saucer';
        if (inv.shipT === undefined) inv.shipT = inv.t;
        if (inv.explosives === undefined) inv.explosives = [];
        if (Array.isArray(inv.patrol?.members)) inv.patrol.members.forEach((m) => {
          if (!object(m)) return;
          if (m.state === undefined) m.state = m.hp <= 0 ? 'dead' : 'active';
          if (m.draggedBy === undefined) m.draggedBy = null;
          if (m.rescueCarrier === undefined) m.rescueCarrier = null;
          if (m.autoAttack === undefined) m.autoAttack = false;
          if (m.selfPreservation === undefined) m.selfPreservation = s.patrolTraining?.[m.rank] === true;
          if (object(m.order) && ['npcKnockout', 'npcIntimidate'].includes(m.order.type) &&
              m.order.kind === 'incident' && Array.isArray(s.incidents) && Array.isArray(s.people)) {
            const incident = s.incidents.find((inc) => object(inc) && inc.id === m.order.target &&
              PATROL_LINKED_INCIDENTS.includes(inc.type) &&
              Number.isInteger(inc.person));
            if (incident) {
              const person = s.people.find((p) => object(p) && p.id === incident.person);
              if (person) Object.assign(m.order, { kind: 'person', target: person.id });
              else m.order = null;
            }
          }
          if (m.xp === undefined) m.xp = 0;
          if (m.level === undefined) m.level = patrolLevel(m.xp);
          if (m.cooldowns === undefined) m.cooldowns = { grenade: 0, bomb: 0, dynamite: 0, mine: 0 };
          if (m.maxHp === undefined) {
            const max = (m.rank === 'captain' ? 200 : 100) + (m.level - 1) * T.patrolLevelBonus;
            Object.assign(m, { name: m.name || ({ captain: 'Tytus', slim: 'Piotrek', fat: 'Michal' })[m.rank],
              hp: max, maxHp: max, stamina: max, maxStamina: max, eatT: 0, order: null });
          }
        });
      }
      if (object(s.towerEncounter) && s.towerEncounter.shots === undefined) {
        s.towerEncounter.shots = Math.max(0, Math.min(10, Math.floor(s.towerEncounter.elapsed - 2)));
      }
      if (s.furniture === undefined) s.furniture = C.FURNITURE.map((f) => ({ ...f, homeX: f.x, flight: null, spent: false, stolen: false }));
      if (Array.isArray(s.furniture)) s.furniture.forEach((f) => {
        if (object(f) && f.stolen === undefined) f.stolen = false;
      });
      if (s.holidayRollDay === undefined) s.holidayRollDay = s.day;
      if (s.scorecarderSpawned === undefined) s.scorecarderSpawned = s.day > 1;
      if (s.reindeerGifts === undefined) s.reindeerGifts = [];
      if (s.cashTips === undefined) s.cashTips = [];
      if (s.celebrityBags === undefined) s.celebrityBags = [];
      if (s.cryingChildren === undefined) s.cryingChildren = [];
      if (Array.isArray(s.cryingChildren)) s.cryingChildren.forEach((children) => {
        if (object(children) && children.state === undefined) {
          Object.assign(children, { state: 'crying', stairsT: 0, stairsDir: 0 });
        }
        if (object(children) && children.state === 'knockedOut' && children.knockoutT === undefined && children.koId === undefined) {
          children.knockoutT = children.remaining;
          children.remaining = T.childrenCrySeconds;
          children.koId = s.nextId++;
        }
      });
      if (Array.isArray(s.incidents)) s.incidents.forEach((inc) => {
        if (!object(inc)) return;
        if (inc.type === 'fire') inc.timer = null;
        if (Object.hasOwn(SHOOTABLE_NPC_HP, inc.type) && inc.hp === undefined) inc.hp = SHOOTABLE_NPC_HP[inc.type];
        if (inc.type === 'santa' && inc.giftT === undefined) inc.giftT = 0;
        if (inc.type === 'santa' && inc.visitedTrees === undefined) inc.visitedTrees = [];
        if (inc.type === 'santa' && inc.visitedToilets === undefined) inc.visitedToilets = [];
        if (inc.type === 'santa' && inc.santaWcT === undefined) inc.santaWcT = 0;
        if (inc.type === 'santa' && inc.ignoredVictim === undefined) inc.ignoredVictim = null;
        if (HARASSER_TYPES.includes(inc.type) && inc.routine === undefined) {
          Object.assign(inc, { routine: 'waiting', routineT: 0, wcFloor: null });
        }
        if (inc.type === 'mess' && inc.kind === 'dirty toilet' && inc.dirt === undefined) {
          inc.dirt = { poo: 25, pee: 0, vomit: 0 };
        }
        if (inc.type === 'grinch') {
          if (inc.presents === undefined && Number.isInteger(inc.loot) && inc.loot >= 0 && inc.loot <= 1000) {
            inc.presents = Array(inc.loot).fill(10);
          }
          if (inc.stealTarget === undefined) inc.stealTarget = null;
          if (inc.exiting === undefined) inc.exiting = inc.mode === 'leaving';
        }
      });
      if (s.engineOverrideActive === undefined) s.engineOverrideActive = false;
      if (s.emergencyLightsActive === undefined) s.emergencyLightsActive = false;
      if (s.poisoningMilestone === undefined) s.poisoningMilestone = Math.floor(s.shp / 500);
      if (s.danielMilestone === undefined) s.danielMilestone = Math.floor(s.shp / T.danielMilestone);
      if (s.marauderMilestone === undefined) s.marauderMilestone = Math.floor(s.shp / T.marauderMilestone);
      if (s.milestoneRulesV2 === undefined) {
        s.danielMilestone = Math.min(s.danielMilestone, Math.floor(s.shp / T.danielMilestone));
        s.milestoneRulesV2 = true;
      }
      if (s.lovers === undefined) s.lovers = null;
      if (s.loversDay === undefined) s.loversDay = 0;
      if (s.harassersSpawned === undefined) s.harassersSpawned = Array.isArray(s.incidents) &&
        s.incidents.some((inc) => object(inc) && BULLY_PAIR.includes(inc.type));
      if (s.dogInvasionSpawned === undefined) s.dogInvasionSpawned = false;
      if (s.birdInvasionSpawned === undefined) s.birdInvasionSpawned = false;
      if (s.inspirationUsed === undefined) s.inspirationUsed = {};
      if (s.joyConversion === undefined) s.joyConversion = { remaining: 0, tick: 0, usedDay: 0 };
      if (s.divineResetDay === undefined) s.divineResetDay = 0;
      if (s.divineShpOffset === undefined) s.divineShpOffset = 0;
      if (s.streetVisitorMilestone === undefined) s.streetVisitorMilestone = Math.floor((s.shp + s.divineShpOffset) / 500);
      if (s.cleaningCallDay === undefined) s.cleaningCallDay = 0;
      if (s.elevatorServiceCallDay === undefined) s.elevatorServiceCallDay = 0;
      if (s.elevatorServiceCrewCallDay === undefined) s.elevatorServiceCrewCallDay = 0;
      if (s.fireExtinguishers === undefined) s.fireExtinguishers = C.FIRE_EXTINGUISHERS.map((cabinet) => ({ ...cabinet, stock: 1 }));
      if (s.fireLockdown === undefined) s.fireLockdown = Array.isArray(s.incidents) && new Set(s.incidents.filter((inc) => object(inc) && inc.type === 'fire').map((inc) => inc.floor)).size >= 2;
      if (s.sprinklerDay === undefined) s.sprinklerDay = 0;
      if (s.sprayT === undefined) s.sprayT = 0;
      if (Array.isArray(s.dispensers)) s.dispensers.forEach((d) => {
        if (object(d) && object(d.stock) && d.stock.extinguisher === undefined) d.stock.extinguisher = 0;
        if (object(d) && object(d.stock) && d.stock.donut === undefined) d.stock.donut = C.ITEMS.donut.stock;
        if (object(d) && object(d.stock) && d.stock.advancedMedkit === undefined) d.stock.advancedMedkit = C.ITEMS.advancedMedkit.stock;
        if (object(d) && object(d.stock) && d.stock.torch === undefined) d.stock.torch = C.ITEMS.torch.stock;
        if (object(d) && object(d.stock) && d.stock.ghosttrap === undefined) d.stock.ghosttrap = C.ITEMS.ghosttrap.stock;
        if (object(d) && object(d.stock) && d.stock.bugspray === undefined) d.stock.bugspray = C.ITEMS.bugspray.stock;
        if (object(d) && object(d.stock) && d.stock.rattrap === undefined) d.stock.rattrap = C.ITEMS.rattrap.stock;
        if (object(d) && object(d.stock)) Object.keys(C.ITEMS).forEach((key) => {
          if (Number.isFinite(d.stock[key]) && d.stock[key] >= 0) d.stock[key] = Math.min(d.stock[key], dispenserCapacity(s, key));
        });
      });
      if (Array.isArray(s.incidents)) s.incidents.forEach((inc) => {
        if (object(inc) && inc.type === 'daniel' && inc.seenSpecial === undefined) inc.seenSpecial = [];
        if (object(inc) && inc.type === 'ghost' && inc.tier === undefined) inc.tier = 1;
        if (object(inc) && inc.type === 'ghost') {
          inc.haunting ??= false;
          inc.hauntTarget ??= null;
          inc.hauntAttached ??= false;
          inc.hauntStep ??= 0;
        }
        if (!object(inc) || inc.type !== 'fire') return;
        if (inc.intensity === undefined) inc.intensity = 1;
        if (inc.growT === undefined) inc.growT = 0;
        if (inc.spreadT === undefined) inc.spreadT = 0;
        if (inc.foamT === undefined) inc.foamT = 0;
      });
    }
    if (object(s) && Array.isArray(s.elevators)) s.elevators.forEach((e) => {
      if (object(e) && e.reinforcement === undefined && e.reinforcementDay === undefined) { e.reinforcement = 0; e.reinforcementDay = 0; }
      if (!object(e)) return;
      if (e.lovePairs === undefined) e.lovePairs = [];
      if (e.loveT === undefined) e.loveT = 0;
      if (e.dateT === undefined) e.dateT = 0;
      if (e.manualStop === undefined) e.manualStop = false;
      if (e.buildingStop === undefined) e.buildingStop = false;
      if (e.oxygen === undefined) e.oxygen = 100;
      if (e.temperature === undefined) e.temperature = 21;
      if (e.temperatureBoost === undefined) e.temperatureBoost = null;
      if (e.cabinHazardT === undefined) e.cabinHazardT = 0;
      if (e.tuning === undefined) e.tuning = Object.fromEntries(Object.keys(C.TUNING_PRICES).map((key) => [key, 0]));
      if (e.abilities === undefined) e.abilities = [];
      if (e.cabinTitle === undefined) e.cabinTitle = null;
      if (e.repairPart === undefined) e.repairPart = 'motor';
      if (['A', 'B', 'S'].includes(e.id) && Array.isArray(e.floors)) {
        for (const floor of [-2, -1]) if (!e.floors.includes(floor)) e.floors.push(floor);
        e.floors.sort((a, b) => a - b);
      }
    });
    const validElevator = (e, i) => object(e) && e.id === C.ELEVATORS[i].id && e.idx === i &&
      Number.isFinite(e.oxygen) && e.oxygen >= 0 && e.oxygen <= 100 &&
      Number.isFinite(e.temperature) && e.temperature >= -8 && e.temperature <= 150 &&
      (e.temperatureBoost === null || (object(e.temperatureBoost) &&
        Object.keys(e.temperatureBoost).length === 2 && ['heat', 'cool'].includes(e.temperatureBoost.mode) &&
        Number.isFinite(e.temperatureBoost.remaining) && e.temperatureBoost.remaining > 0 &&
        e.temperatureBoost.remaining <= 30 &&
        !!s.upgrades?.[e.temperatureBoost.mode === 'heat' ? 'cabinHeaters' : 'cabinCooling'] &&
        (e.temperatureBoost.remaining <= 15 || !!s.upgrades?.[e.temperatureBoost.mode === 'heat' ? 'cabinHeaters2' : 'cabinCooling2']))) &&
      Number.isFinite(e.cabinHazardT) && e.cabinHazardT >= 0 && e.cabinHazardT < 10 &&
      object(e.tuning) && Object.keys(e.tuning).length === Object.keys(C.TUNING_PRICES).length &&
      Object.keys(C.TUNING_PRICES).every((key) => Number.isInteger(e.tuning[key]) && e.tuning[key] >= 0 && e.tuning[key] <= 3) &&
      Array.isArray(e.abilities) && e.abilities.length <= 3 && new Set(e.abilities).size === e.abilities.length &&
      e.abilities.every((ability) => C.CABIN_ABILITIES.includes(ability)) && C.PARTS.includes(e.repairPart) &&
      (e.cabinTitle === null || (e.abilities.length > 0 && C.MYSTERY_NAMES[e.abilities.length].includes(e.cabinTitle))) &&
      Number.isFinite(e.dateT) && e.dateT >= 0 && e.dateT <= T.loversJamSeconds &&
      (e.customName === undefined || typeof e.customName === 'boolean') &&
      typeof e.name === 'string' && e.name.trim().length > 0 && e.name.length <= 24 && !/[\u0000-\u001f\u007f]/.test(e.name) &&
      Number.isInteger(e.reinforcement) && e.reinforcement >= 0 && e.reinforcement <= T.elevatorReinforcementMax &&
      Number.isInteger(e.reinforcementDay) && e.reinforcementDay >= 0 && e.reinforcementDay <= s.day &&
      (e.reinforcement > 0 || e.reinforcementDay === 0) &&
      (e.managerOverride === undefined || (object(e.managerOverride) &&
        Number.isInteger(e.managerOverride.manager) && ['pickup', 'ride'].includes(e.managerOverride.stage) &&
        Array.isArray(e.floors) && Number.isInteger(e.managerOverride.pickup) && e.floors.includes(e.managerOverride.pickup) &&
        (e.managerOverride.destination === null || (Number.isInteger(e.managerOverride.destination) && e.floors.includes(e.managerOverride.destination))) &&
        Array.isArray(s.crew) && s.crew.some((c) => object(c) && c.id === e.managerOverride.manager &&
          (c.role === 'manager' ? s.upgrades?.managerOverride1 && (e.managerOverride.stage !== 'ride' || s.upgrades.managerOverride2) :
            s.upgrades?.staffOverride && c.level >= 4 && e.managerOverride.stage === 'pickup')))) &&
      known(C.MODELS, e.model) && numbers(e, ['pos', 'dir', 'doorT', 'timer', 'fallV', 'odometer']) &&
      Number.isFinite(e.loveT) && e.loveT >= 0 && e.loveT <= T.emergencyLoveSeconds &&
      typeof e.manualStop === 'boolean' && typeof e.buildingStop === 'boolean' &&
      Array.isArray(e.lovePairs) && e.lovePairs.length <= 15 &&
      e.lovePairs.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every(Number.isInteger) && pair[0] !== pair[1]) &&
      numbers(e.parts, C.PARTS) && Array.isArray(e.floors) && e.floors.every(Number.isFinite) &&
      Array.isArray(e.stops) && e.stops.every(Number.isFinite) && Array.isArray(e.riders) && e.riders.every(Number.isFinite);
    const validConstruction = (job) => {
      if (job === null) return true;
      if (!object(job)) return false;
      const toiletProject = job.type === 'toilet';
      const validTarget = toiletProject ?
        C.EXTRA_TOILETS.some((toilet) => toilet.upgrade === job.upgrade && toilet.floor === job.floor) &&
          s.upgrades?.[job.upgrade] === true :
        job.type === 'shower' ? C.SHOWER.floors.includes(job.floor) && job.upgrade === 'shower' + job.floor &&
          s.upgrades?.[job.upgrade] === true && s.showers.some((shower) => shower.floor === job.floor) === (job.phase === 'done') :
        job.type === undefined && s.upgrades?.extraElevatorStop === true &&
          Array.isArray(s.elevators) && s.elevators.some((e) => object(e) && !e.service && e.id === job.elev &&
            Array.isArray(e.floors) && e.floors.includes(job.floor) === (job.phase === 'done'));
      return validTarget && Number.isInteger(job.floor) && job.floor >= 2 && job.floor < C.FLOORS &&
        ['arriving', 'setup', 'working', 'replacement', 'done'].includes(job.phase) &&
        Number.isFinite(job.progress) && job.progress >= 0 &&
        job.progress < (job.phase === 'arriving' ? C.CONSTRUCTION.arrival : job.phase === 'setup' ? C.CONSTRUCTION.setup :
          job.phase === 'working' ? C.CONSTRUCTION.work : job.phase === 'replacement' ? C.CONSTRUCTION.replacement : 1) &&
        (job.phase !== 'done' || job.progress === 0) &&
        Array.isArray(job.builders) && job.builders.length === 2 &&
        job.builders.every((b) => position(b) && Number.isInteger(b.id) && b.id > 0 && b.id < s.nextId &&
          Number.isFinite(b.hp) && b.hp >= 0 && b.hp <= 100 && b.x >= 0 && b.x <= C.WORLD_W) &&
        job.builders[0].id !== job.builders[1].id;
    };
    const validSeat = (seat) => seat === null || (position(seat) && (C.LOUNGES.some((spot) => spot.floor === seat.floor && spot.seats.includes(seat.x)) ||
      C.REST_CHAIRS.some((chair) => chair.floor === seat.floor && chair.x === seat.x)));
    const validRestock = (c) => {
      if (!c.goal || !c.goal.intent || c.goal.intent.type !== 'restockDispenser') return true;
      const task = c.goal.intent;
      if (!['dispenser', 'extinguisher'].includes(task.kind)) return false;
      const locations = task.kind === 'dispenser' ?
        C.DISPENSER_FLOORS.map((floor) => ({ floor, x: C.DISPENSER_X })) : C.FIRE_EXTINGUISHERS;
      if (!Array.isArray(task.targets) || !task.targets.length || task.targets.length > locations.length ||
          !task.targets.every((i) => Number.isInteger(i) && i >= 0 && i < locations.length) ||
          new Set(task.targets).size !== task.targets.length || !Number.isInteger(task.current) ||
          task.current < 0 || task.current >= task.targets.length ||
          !Number.isFinite(task.progress) || task.progress < 0 || task.progress >= C.RESTOCK_SECONDS) return false;
      if (task.stage === 'collect') return task.current === 0 && task.progress === 0 &&
        c.goal.floor === C.STAFF_STORE.floor && c.goal.x === C.STAFF_STORE.x;
      const target = locations[task.targets[task.current]];
      if (c.goal.floor !== target.floor || c.goal.x !== target.x) return false;
      if (task.stage === 'deliver') return task.progress === 0;
      return task.stage === 'working' && c.state === 'idle' && c.floor === target.floor && c.x === target.x;
    };
    const validTerror = (a) => (a.panicCooldown === undefined || (Number.isFinite(a.panicCooldown) &&
      a.panicCooldown > 0 && a.panicCooldown <= 30)) &&
      (a.terror === undefined || (object(a.terror) &&
      (a.terror.kind === undefined || a.terror.kind === 'panic') &&
      Number.isFinite(a.terror.remaining) && a.terror.remaining > 0 &&
      a.terror.remaining <= (a.terror.kind === 'panic' ? T.darknessPanicSeconds : T.ghostTerrorSeconds) &&
      typeof a.terror.fleeing === 'boolean' && Number.isFinite(a.terror.destination) &&
      a.terror.destination >= 22 && a.terror.destination <= C.WORLD_W - 22));
    const validShowerVisit = (visit) => visit === undefined || object(visit) &&
      ['travel', 'queue', 'washing'].includes(visit.phase) &&
      s.showers.some((shower) => shower.floor === visit.floor) &&
      (visit.recovery === undefined || typeof visit.recovery === 'boolean') &&
      (visit.phase === 'queue' ? Number.isInteger(visit.order) && visit.order > 0 && visit.order < s.nextId :
        visit.order === null) &&
      Number.isFinite(visit.timer) && (visit.phase === 'washing' ?
        visit.timer > 0 && visit.timer <= C.SHOWER.seconds : visit.timer === 0);
    const validCanteenSeat = (seat) => seat === undefined || object(seat) &&
      Object.keys(seat).length === 3 && Number.isInteger(seat.order) && seat.order > 0 &&
      seat.order < s.nextId && (seat.seat === null || C.CANTEEN.seats.includes(seat.seat)) &&
      ['left', 'right'].includes(seat.side);
    const validBurnRef = (ref) => object(ref) && ['person', 'alien', 'incident', 'crew', 'patrol'].includes(ref.kind) &&
      Number.isInteger(ref.id) && ref.id > 0 && ref.id < s.nextId &&
      (ref.kind === 'person' ? Array.isArray(s.people) && s.people.some((a) => a.id === ref.id) :
        ref.kind === 'alien' ? Array.isArray(s.invasion?.aliens) && s.invasion.aliens.some((a) => a.id === ref.id && aliveAlien(a)) :
          ref.kind === 'crew' ? s.crew.some((a) => a.id === ref.id && !['dead', 'hospital'].includes(a.state)) :
            ref.kind === 'patrol' ? s.invasion?.patrol?.members.some((a) => a.id === ref.id && a.state === 'active') :
          Array.isArray(s.incidents) && s.incidents.some((a) => a.id === ref.id && FIRE_NPCS.includes(a.type)));
    const validBurnFields = (a) => (a.fireRollT === undefined || Number.isFinite(a.fireRollT) && a.fireRollT >= 0 && a.fireRollT <= 0.6) &&
      (a.burning === undefined || a.burning === true &&
      s.incidents.some((inc) => inc.type === 'burning' && inc.burnVictim?.id === a.id)) &&
      (a.burnInjury === undefined || Number.isInteger(a.burnInjury) &&
        s.incidents.some((inc) => inc.id === a.burnInjury && inc.type === 'injury' && inc.burnVictim?.id === a.id));
    const validFireJob = (job) => job === undefined || position(job) &&
      Number.isFinite(job.progress) && job.progress >= 0 && job.progress < C.EXTINGUISH_SECONDS &&
      (job.target === undefined || Number.isInteger(job.target) && job.target > 0 && job.target < s.nextId);
    const validCrew = (c) => position(c) && validGhostAfflictions(c) && validTerror(c) && validBodilyAnimation(c) && validBurnFields(c) &&
      (c.slimeyKnockoutT === undefined || Number.isFinite(c.slimeyKnockoutT) &&
        c.slimeyKnockoutT > 0 && c.slimeyKnockoutT <= 30 && c.state === 'down') &&
      (c.showerCooldownT === undefined || Number.isFinite(c.showerCooldownT) &&
        c.showerCooldownT > 0 && c.showerCooldownT <= T.staffShowerCooldown) &&
      (c.fireHero === undefined || Number.isInteger(c.fireHero) && c.fireHero >= 0 && c.fireHero <= 4) &&
      (c.toiletBlowTier === undefined || Number.isInteger(c.toiletBlowTier) && c.toiletBlowTier >= 1 &&
        c.toiletBlowTier <= 2 && c.dumpAPoo === true) &&
      (c.vendingTraining === undefined || c.vendingTraining === true && c.role === 'technician') &&
      (c.bugExpert === undefined || Number.isInteger(c.bugExpert) && c.bugExpert >= 1 && c.bugExpert <= 3) &&
      (c.ratExpert === undefined || Number.isInteger(c.ratExpert) && c.ratExpert >= 1 && c.ratExpert <= 3) &&
      validFireJob(c.fireJob) && (c.fireJob === undefined || fireHeroLevel(c) >= 1) &&
      validShowerVisit(c.showerVisit) && validStains(c.stains) && validCanteenSeat(c.canteenSeat) &&
      Number.isInteger(c.multitasking) && c.multitasking >= 0 && c.multitasking <= 3 &&
      typeof c.multitaskingOn === 'boolean' && (!c.multitaskingOn || c.multitasking > 0) &&
      Array.isArray(c.goalQueue) && c.goalQueue.length <= c.multitasking * 3 &&
      (c.multitaskingOn || c.goalQueue.length === 0) && c.goalQueue.every(validQueuedAction) &&
      (c.blastRagT === undefined || (Number.isFinite(c.blastRagT) && c.blastRagT >= 0 && c.blastRagT <= 0.6)) &&
      (c.survivalInstinct === undefined || typeof c.survivalInstinct === 'boolean') &&
      (c.fireInstinct === undefined || typeof c.fireInstinct === 'boolean') &&
      (c.fireRefusalT === undefined ? c.fireRefusal === undefined :
        c.fireInstinct === true && Number.isFinite(c.fireRefusalT) && c.fireRefusalT > 0 && c.fireRefusalT <= 3 &&
        ['You go first moron', 'You kidding me?'].includes(c.fireRefusal)) &&
      (c.dumpAPoo === undefined || typeof c.dumpAPoo === 'boolean') &&
      (c.dumpAPee === undefined || typeof c.dumpAPee === 'boolean') &&
      (c.dumpSitT === undefined || Number.isFinite(c.dumpSitT) && c.dumpSitT > 0 && c.dumpSitT <= 1.5) &&
      (c.lootLust === undefined || (c.role === 'manager' && typeof c.lootLust === 'boolean')) &&
      (c.recallCrew === undefined || (c.role === 'manager' && typeof c.recallCrew === 'boolean')) &&
      (c.lootLustOn === undefined || (c.lootLust === true && typeof c.lootLustOn === 'boolean')) &&
      (c.carRespect === undefined || (c.role === 'manager' && [1, 2].includes(c.carRespect))) &&
      numbers(c, ['id', 'hp', 'buff', 'stairsT', 'away', 'stamina', 'sleepRemaining']) &&
      (c.litterLoad === undefined || (c.role === 'janitor' && Number.isInteger(c.litterLoad) &&
        c.litterLoad >= 0 && c.litterLoad <= (s.upgrades?.litterCarrier ? 9 : 1))) &&
      (c.porkBag === undefined || (c.porkBag === true && c.role === 'janitor' && c.litterLoad > 0)) &&
      (c.goal?.intent?.type !== 'litter' || (c.role === 'janitor' &&
        ['empty', 'clean', 'deliver'].includes(c.goal.intent.action) &&
        ['travel', 'working'].includes(c.goal.intent.stage) &&
        Number.isFinite(c.goal.intent.progress) && c.goal.intent.progress >= 0 && c.goal.intent.progress < 3 &&
        (c.goal.intent.action === 'deliver' ?
          c.goal.floor === -1 && c.goal.x === C.LITTER_LIFT_X && c.goal.intent.stage === 'travel' :
          c.goal.x === C.BIN_X && (c.goal.intent.stage !== 'working' ||
            c.state === 'idle' && c.floor === c.goal.floor && c.x === c.goal.x)))) &&
      (c.autoRecovery === undefined || (object(c.autoRecovery) && ['coffee', 'chair'].includes(c.autoRecovery.stage) &&
        Number.isInteger(c.autoRecovery.index) && c.autoRecovery.index >= -1 && c.autoRecovery.index < C.DISPENSER_FLOORS.length &&
        Number.isFinite(c.autoRecovery.retry) && c.autoRecovery.retry >= 0 && c.autoRecovery.retry <= 5 &&
        (c.autoRecovery.resume === null || (position(c.autoRecovery.resume) &&
          (c.autoRecovery.resume.intent === null || object(c.autoRecovery.resume.intent)))))) &&
      (c.strikeT === undefined || (Number.isFinite(c.strikeT) && c.strikeT >= 0 && c.strikeT <= 0.8)) &&
      (c.strikeFace === undefined || c.strikeFace === -1 || c.strikeFace === 1) &&
      Number.isFinite(c.wcRemaining) && c.wcRemaining >= 0 && c.wcRemaining <= C.WC.seconds &&
      Number.isFinite(c.mealRemaining) && c.mealRemaining >= 0 && c.mealRemaining <= C.CANTEEN.crewSeconds &&
      Number.isInteger(c.mealDay) && c.mealDay >= 0 && c.mealDay <= s.day &&
      (c.state !== 'toilet' || (c.wcRemaining > 0 && c.hp > 0 && !c.exhausted && c.goal === null && c.task === null &&
        toiletLocations(s).some((spot) => spot.floor === c.floor && spot.x === c.x))) &&
      (c.state !== 'meal' || (c.mealRemaining > 0 && c.mealDay !== s.day && c.hp > 0 && !c.exhausted &&
        c.goal === null && c.task === null && c.floor === C.CANTEEN.floor &&
        (c.canteenSeat !== undefined || c.x === C.CANTEEN.x))) &&
      Number.isFinite(c.donutT) && c.donutT >= 0 && c.donutT <= T.donutCravingSeconds &&
      typeof c.trappedHeartAttackRolled === 'boolean' &&
      typeof c.torch === 'boolean' &&
      (c.burned === undefined || typeof c.burned === 'boolean') &&
      C.ELEVATORS.some((e) => e.id === c.preferredLift) &&
      (c.liftId === null || C.ELEVATORS.some((e) => e.id === c.liftId)) &&
      typeof c.awaitingOrders === 'boolean' && typeof c.fleeing === 'boolean' &&
      typeof c.patrol === 'boolean' && Number.isFinite(c.patrolTimer) && c.patrolTimer >= 0 && c.patrolTimer <= T.patrolPauseSeconds &&
      typeof c.animalWatch === 'boolean' && (!c.animalWatch || c.role === 'janitor') &&
      (c.careFloor === null || (Number.isInteger(c.careFloor) && c.careFloor >= C.MIN_FLOOR && c.careFloor < C.FLOORS && c.careFloor !== C.STAFF_HIDEOUT_FLOOR)) &&
      Number.isFinite(c.socialRemaining) && c.socialRemaining >= 0 && c.socialRemaining <= 8 && validSeat(c.seat) &&
      (c.state !== 'chatting' || (c.seat && c.floor === c.seat.floor && c.x === c.seat.x && c.socialRemaining > 0)) &&
      (c.state !== 'seated' || (c.seat && c.floor === c.seat.floor && c.x === c.seat.x &&
        C.REST_CHAIRS.some((chair) => chair.floor === c.floor && chair.x === c.x))) &&
      numbers(c.abilityCooldowns, ['rescue', 'ambulance', 'revive', 'speed']) &&
      ['rescue', 'ambulance', 'revive', 'speed'].every((kind) => c.abilityCooldowns[kind] >= 0 && c.abilityCooldowns[kind] <= T.crewAbilityCooldown) &&
      Number.isFinite(c.speedBurst) && c.speedBurst >= 0 && c.speedBurst <= T.janitorSpeedDuration &&
      Number.isInteger(c.exorcismDay) && c.exorcismDay >= 0 && c.exorcismDay <= s.day &&
      Number.isInteger(c.level) && c.level >= 1 && c.level <= crewLevelCap(c) &&
      Number.isInteger(c.xp) && c.xp >= T.crewXpThresholds[c.level - 1] &&
      (c.level === crewLevelCap(c) || c.xp < T.crewXpThresholds[c.level]) &&
      Number.isSafeInteger(c.bonusXp) && c.bonusXp >= 0 && c.bonusXp < crewBonusXpRequired(c) &&
      Number.isSafeInteger(c.bonusLevels) && c.bonusLevels >= 0 &&
      (c.level === crewLevelCap(c) ?
        c.xp >= T.crewXpThresholds[c.level - 1] + c.bonusXp + c.bonusLevels * crewBonusXpRequired(c) :
        c.bonusXp === 0 && c.bonusLevels === 0) &&
      (c.state !== 'hidden' || (c.floor === C.STAFF_HIDEOUT_FLOOR && c.x === C.STAFF_HIDEOUT_X &&
        c.hp > 0 && !c.exhausted && c.sleepRemaining === 0 && c.goal === null && c.task === null)) &&
      (c.terrified === undefined || (Number.isFinite(c.terrified) && c.terrified >= 0 && c.terrified <= T.ghostFearSeconds)) &&
      (c.state !== 'dead' || (c.hp === 0 && c.goal === null && c.item === null)) &&
      c.stamina >= 0 && c.stamina <= crewMax(c) && c.hp <= crewMax(c) && c.sleepRemaining >= 0 && c.sleepRemaining <= T.sleepMinutes &&
      typeof c.exhausted === 'boolean' &&
      (c.state === 'sleeping' ? c.exhausted && c.floor === (s.version === 2 ? 1 : C.STAFF_QUARTERS_FLOOR) &&
        (s.version === 2 || c.x === C.STAFF_QUARTERS_X) && c.sleepRemaining > 0 && c.goal === null :
        c.sleepRemaining === 0 && (!c.exhausted || (c.goal && c.goal.intent && c.goal.intent.type === 'sleep' &&
          (s.version === 2 || (c.goal.floor === C.STAFF_QUARTERS_FLOOR && c.goal.x === C.STAFF_QUARTERS_X))))) &&
      known(C.ROLES, c.role) && typeof c.name === 'string' && typeof c.state === 'string' &&
      (c.task === null || typeof c.task === 'string' || Number.isFinite(c.task)) &&
      (c.goal === null || (position(c.goal) && (c.goal.intent === null || object(c.goal.intent)))) &&
      (!['reviveDaniel', 'reviveChildren'].includes(c.goal?.intent?.type) || c.goal.intent.progress === undefined ||
        (Number.isFinite(c.goal.intent.progress) && c.goal.intent.progress >= 0 &&
          c.goal.intent.progress < knockoutRevivalSeconds(c) && c.state === 'idle')) &&
      (!(c.goal?.intent?.type === 'use' && c.goal.intent.progress !== undefined) ||
        (c.state === 'idle' && c.floor === c.goal.floor && c.x === c.goal.x &&
          Number.isFinite(c.goal.intent.progress) && c.goal.intent.progress >= 0 &&
          (c.goal.intent.revival === true ? ['medkit', 'advancedMedkit'].includes(c.item?.type) &&
            c.goal.intent.progress < knockoutRevivalSeconds(c) :
            c.item?.type === 'extinguisher' && c.goal.intent.progress < C.EXTINGUISH_SECONDS))) &&
      validRestock(c) &&
      (c.item === null || (object(c.item) && known(C.ITEMS, c.item.type) && Number.isFinite(c.item.uses)));
    const validDining = (d) => object(d) && ['canteen', 'eating', 'toilet', 'queue', 'using', 'potionFall', 'cab', 'cabRide', 'leaving',
      'shower', 'showerQueue', 'showering'].includes(d.phase) &&
      Number.isInteger(d.returnDest) && d.returnDest >= 0 && d.returnDest < C.FLOORS &&
      Array.isArray(d.triedToilets) && d.triedToilets.length <= 2 && new Set(d.triedToilets).size === d.triedToilets.length &&
      d.triedToilets.every((floor) => toiletLocations(s).some((spot) => spot.floor === floor)) &&
      (d.toilet === null || toiletLocations(s).some((spot) => spot.floor === d.toilet)) &&
      (d.cab === null || C.ELEVATORS.some((cab) => cab.id === d.cab)) &&
      typeof d.sick === 'boolean' && typeof d.vomitNext === 'boolean' &&
      (d.queueVisited === undefined || Array.isArray(d.queueVisited) &&
        d.queueVisited.length <= toiletLocations(s).length &&
        new Set(d.queueVisited).size === d.queueVisited.length &&
        d.queueVisited.every((floor) => toiletLocations(s).some((spot) => spot.floor === floor))) &&
      (d.shower === undefined || d.washing === true && s.showers.some((shower) => shower.floor === d.shower) &&
        ['shower', 'showerQueue', 'showering'].includes(d.phase)) &&
      (!['shower', 'showerQueue', 'showering'].includes(d.phase) || d.shower !== undefined) &&
      (d.queueOrder === undefined || ['queue', 'showerQueue'].includes(d.phase) && Number.isInteger(d.queueOrder) &&
        d.queueOrder > 0 && d.queueOrder < s.nextId) &&
      (d.phase !== 'showerQueue' || d.queueOrder !== undefined) &&
      Number.isFinite(d.timer) && d.timer >= 0 && d.timer <= 30 &&
      Number.isFinite(d.messT) && d.messT >= 0 && d.messT <= 5 &&
      (d.washing === undefined || d.washing === true &&
        ['toilet', 'queue', 'using', 'shower', 'showerQueue', 'showering'].includes(d.phase) && !d.sick) &&
      (!['toilet', 'queue', 'using', 'cab', 'cabRide'].includes(d.phase) || d.toilet !== null);
    const validSkidmarks = (a) => a.skidT === undefined ? a.skidMarkT === undefined :
      Number.isFinite(a.skidT) && a.skidT > 0 && a.skidT <= 8 &&
      Number.isFinite(a.skidMarkT) && a.skidMarkT >= 0 && a.skidMarkT <= 2;
    const validSlip = (a) => (a.slipAnim === undefined ||
        Number.isFinite(a.slipAnim) && a.slipAnim > 0 && a.slipAnim <= 1) &&
      (a.slipContacts === undefined || (Array.isArray(a.slipContacts) &&
        a.slipContacts.every((key) => typeof key === 'string' && /^(m:\d+|cab:[A-FS])$/.test(key)) &&
        new Set(a.slipContacts).size === a.slipContacts.length));
    const validStainContactList = (contacts) => Array.isArray(contacts) &&
      contacts.every((key) => typeof key === 'string' && /^m:\d+$/.test(key)) &&
      new Set(contacts).size === contacts.length;
    const validStainContacts = (a) => a.stainContacts === undefined || validStainContactList(a.stainContacts);
    const validStains = (stains) => stains === undefined || (object(stains) &&
      Object.keys(stains).length > 0 && Object.keys(stains).every((key) => ['pee', 'vomit', 'poo'].includes(key) && stains[key] === true));
    const validBodilyAnimation = (a) => a.bodilyT === undefined ? a.bodilyKind === undefined :
      Number.isFinite(a.bodilyT) && a.bodilyT > 0 && a.bodilyT <= T.bodilyAnimationSeconds &&
      ['pee', 'poo', 'vomit'].includes(a.bodilyKind);
    const expectedStaff = createStaffRoster();
    const validStaff = Array.isArray(s.staff) && s.staff.length === expectedStaff.length &&
      s.staff.every((member, index) => object(member) &&
        ['id', 'profession', 'shift', 'workFloor', 'workX', 'arrivalOffset', 'breakOffset']
          .every((key) => member[key] === expectedStaff[index][key]) &&
        typeof member.name === 'string' && typeof member.dead === 'boolean' &&
        Number.isInteger(member.attendedDay) && member.attendedDay >= 0 && member.attendedDay <= s.day) &&
      Number.isInteger(s.staffScheduleMinute) && s.staffScheduleMinute >= -1 &&
      s.staffScheduleMinute <= (s.day - 1) * T.shiftMinutes + Math.floor(s.minutes);
    const validPerson = (p) => position(p) && validBurnFields(p) && validCanteenSeat(p.canteenSeat) &&
      numbers(p, ['id', 'dest', 'patience', 'mood', 'waited', 'replan']) &&
      (p.staffId === undefined || validStaff &&
        s.staff.some((m) => m.id === p.staffId && !m.dead && m.attendedDay > 0 && m.attendedDay <= s.day &&
          p.kind === (m.profession === 'board' ? 'ceo' : 'staff')) &&
        ['work', 'coffee', 'leaving'].includes(p.staffActivity) &&
        Number.isFinite(p.staffTargetX) && p.staffTargetX >= 0 && p.staffTargetX < C.WORLD_W &&
        Number.isInteger(p.staffTripFrom) && p.staffTripFrom >= 0 && p.staffTripFrom < C.FLOORS &&
        Array.isArray(p.staffBreaks) && p.staffBreaks.every((h) =>
          [10, 11, 14, 16, 19, 21, 'meal:10', 'meal:11', 'meal:13', 'meal:14',
            'meal:17', 'meal:18', 'meal:20', 'meal:21'].includes(h)) &&
        new Set(p.staffBreaks).size === p.staffBreaks.length &&
        (p.staffTimer === undefined || Number.isFinite(p.staffTimer) && p.staffTimer >= 0 && p.staffTimer <= 16) &&
        (p.state !== 'visitorSpot' || Number.isFinite(p.staffTimer))) &&
      (p.milestoneVisit === undefined || (p.kind === 'drugvisitor' && p.milestoneVisit === true && s.streetVisitorMilestone > 0)) &&
      (p.blastKoT === undefined || (C.PERSON_KINDS[p.kind]?.animal && Number.isFinite(p.blastKoT) && p.blastKoT > 0 && p.blastKoT <= 3 && !p.blastDead)) &&
      (p.blastRagT === undefined || (Number.isFinite(p.blastRagT) && p.blastRagT >= 0 && p.blastRagT <= 0.6)) &&
      (p.blastDead === undefined || (p.blastDead === true && C.PERSON_KINDS[p.kind]?.animal &&
        s.incidents.some((inc) => inc.type === 'petcorpse' && inc.animalId === p.id))) &&
      (p.kind === 'celebrity' ? typeof p.carryingBag === 'boolean' : p.carryingBag === undefined) &&
      (p.litterT === undefined || (Number.isFinite(p.litterT) && p.litterT > 0 && p.litterT <= 0.8)) &&
      (p.coldT === undefined || (Number.isFinite(p.coldT) && p.coldT > 0 && p.coldT <= 30)) &&
      (p.roachReactionT === undefined || (Number.isFinite(p.roachReactionT) && p.roachReactionT > 0 && p.roachReactionT <= 10)) &&
      (p.pervDisgustT === undefined || (Number.isFinite(p.pervDisgustT) && p.pervDisgustT > 0 && p.pervDisgustT <= 3)) &&
      (p.ratReactionT === undefined || (Number.isFinite(p.ratReactionT) && p.ratReactionT > 0 && p.ratReactionT <= 12)) &&
      (p.ratScreamT === undefined || (Number.isFinite(p.ratScreamT) && p.ratScreamT > 0 && p.ratScreamT <= 1)) &&
      (p.ratFleeT === undefined ? p.ratFleeX === undefined :
        Number.isFinite(p.ratFleeT) && p.ratFleeT > 0 && p.ratFleeT <= 2 &&
        Number.isFinite(p.ratFleeX) && p.ratFleeX >= 0 && p.ratFleeX < C.WORLD_W) &&
      (p.cabinExposure === undefined || (object(p.cabinExposure) && typeof p.cabinExposure.cold === 'boolean' &&
        typeof p.cabinExposure.fainted === 'boolean' && [null, 'light', 'medium', 'serious'].includes(p.cabinExposure.injury) &&
        (p.cabinExposure.airChecked === undefined || typeof p.cabinExposure.airChecked === 'boolean') &&
        (p.cabinExposure.roaches === undefined || p.cabinExposure.roaches === true) &&
        ['riding', 'trapped'].includes(p.state) && s.elevators.some((e) => e.riders.includes(p.id)))) &&
      (p.avoidedElev === undefined || C.ELEVATORS.some((e) => !e.service && e.id === p.avoidedElev)) &&
      (p.kind === 'dog' ? known(C.DOG_BREEDS, p.breed) : p.breed === undefined) &&
      (p.invasionEntry === undefined ? p.invasionDelay === undefined :
        ['dog', 'chicken', 'duck', 'goose'].includes(p.kind) &&
        [100, C.WORLD_W - 102].includes(p.invasionEntry) &&
        Number.isFinite(p.invasionDelay) && p.invasionDelay >= 0 && p.invasionDelay <= 4) &&
      validGhostAfflictions(p) && validSkidmarks(p) && validSlip(p) && validStains(p.stains) && validStainContacts(p) &&
      (p.toiletExit === undefined || object(p.toiletExit) &&
        toiletLocations(s).some((spot) => spot.floor === p.toiletExit.floor && spot.x === p.toiletExit.x)) &&
      validBodilyAnimation(p) && validTerror(p) &&
      (p.animalAction === undefined || (C.PERSON_KINDS[p.kind]?.animal && object(p.animalAction) &&
        ['sit', 'lie', 'jump', 'chase', 'bite'].includes(p.animalAction.kind) &&
        Number.isFinite(p.animalAction.timer) && p.animalAction.timer > 0 && p.animalAction.timer <= 6 &&
        (p.animalAction.kind !== 'chase' || Number.isInteger(p.animalAction.target)))) &&
      Number.isFinite(p.hp) && p.hp >= 0 && p.hp <= 100 &&
      (p.scorecarder === undefined || (p.scorecarder === true && p.kind === 'regular' && p.hp <= 45)) &&
      (p.scorecarderCarrier === undefined || (p.scorecarder && p.state === 'knockedOut' && !p.scorecarderShaft &&
        Number.isInteger(p.scorecarderCarrier) && s.crew.some((c) => c.id === p.scorecarderCarrier))) &&
      (p.scorecarderShaft === undefined || (p.scorecarder && p.state === 'knockedOut' && !p.scorecarderCarrier &&
        object(p.scorecarderShaft) && Number.isFinite(p.scorecarderShaft.t) &&
        p.scorecarderShaft.t >= 0 && p.scorecarderShaft.t < 4 &&
        (p.scorecarderShaft.dropper === undefined || Number.isInteger(p.scorecarderShaft.dropper) &&
          p.scorecarderShaft.dropper > 0 && p.scorecarderShaft.dropper < s.nextId))) &&
      (p.scorecarderPotion === undefined || (p.scorecarder && object(p.scorecarderPotion) && p.dining &&
        ['toilet', 'fall'].includes(p.scorecarderPotion.phase) && typeof p.scorecarderPotion.burst === 'boolean' &&
        Number.isFinite(p.scorecarderPotion.trailT) && p.scorecarderPotion.trailT >= 0 && p.scorecarderPotion.trailT <= 1.2 &&
        (p.scorecarderPotion.phase !== 'fall' || p.dining.phase === 'potionFall'))) &&
      (p.hitT === undefined || (Number.isFinite(p.hitT) && p.hitT > 0 && p.hitT <= 0.6)) &&
      (p.vomitT === undefined || (Number.isFinite(p.vomitT) && p.vomitT > 0 && p.vomitT <= T.vomitAnimationSeconds)) &&
      (p.burned === undefined || typeof p.burned === 'boolean') &&
      (p.fireExposure === undefined || (Number.isFinite(p.fireExposure) && p.fireExposure >= 0 && p.fireExposure <= 5)) &&
      (p.state !== 'escorted' || p.escortedBy !== undefined) &&
      (p.state !== 'knockedOut' || (Number.isFinite(p.knockoutT) && p.knockoutT > 0 && p.knockoutT <= T.danielKnockoutSeconds &&
        (['walkIn', 'waiting', 'walkOut', 'chatting', 'walkToSeat', 'sitting', 'visitorSpot'].includes(p.knockoutState) ||
          p.scorecarder && p.knockoutState === 'dining') &&
        ['ceo', 'bigot', 'drunk', 'drugvisitor', 'regular', 'staff', 'claustro', 'celebrity'].includes(p.kind))) &&
      (p.knockoutCause === undefined || (p.state === 'knockedOut' &&
        (        ['santa', 'slimey', 'darkness', 'furious', 'patrol', 'toiletBrawl', 'ghost'].includes(p.knockoutCause) ||
          p.scorecarder && p.knockoutCause === 'manager'))) &&
      (p.dining === undefined || p.dining === null || (validDining(p.dining) &&
        (p.dining.washing ? !C.PERSON_KINDS[p.kind]?.animal : p.staffId !== undefined || ['regular', 'staff', 'claustro'].includes(p.kind)) &&
        !s.lovers?.ids?.includes(p.id))) &&
      (p.state !== 'dining' || (p.dining && ['eating', 'queue', 'using', 'potionFall', 'cab', 'showerQueue', 'showering'].includes(p.dining.phase) &&
        (p.dining.phase === 'eating' ? p.floor === C.CANTEEN.floor :
          ['showerQueue', 'showering'].includes(p.dining.phase) ? p.floor === p.dining.shower : p.floor === p.dining.toilet))) &&
      (p.state !== 'stairs' || ((p.dining || p.blackoutEvac) && Number.isFinite(p.stairsT) && p.stairsT >= 0 &&
        p.stairsT < T.stairsSecondsPerFloor && [-1, 1].includes(p.stairsDir))) &&
      (p.serviceRide === undefined || (typeof p.serviceRide === 'boolean' &&
        (!p.serviceRide || (p.kind === 'dog' && ['S'].includes(p.elev) &&
          ['serviceWalk', 'serviceWait', 'riding', 'trapped', 'walkOut', 'injured'].includes(p.state) &&
          Number.isInteger(p.leg) && p.leg >= 2 && p.leg < C.FLOORS)))) &&
      (p.abandoned === undefined || typeof p.abandoned === 'boolean') &&
      (p.blackoutEvac === undefined || p.blackoutEvac === true) &&
      (p.state !== 'fleeLobby' || (p.abandoned === true && Number.isFinite(p.fleeStairs) && p.fleeStairs >= 0 && p.fleeStairs < T.stairsSecondsPerFloor)) &&
      (p.chatted === undefined || typeof p.chatted === 'boolean') &&
      (p.socialRemaining === undefined || (Number.isFinite(p.socialRemaining) && p.socialRemaining >= 0 && p.socialRemaining <= 16)) &&
      (p.seat === undefined || validSeat(p.seat)) &&
      (!['chatting', 'walkToSeat'].includes(p.state) || (p.seat && p.seat.floor === p.floor && p.socialRemaining > 0)) &&
      (p.state !== 'injured' || Number.isInteger(p.injury)) &&
      (p.frozenBy === undefined || p.frozenBy === null || (Number.isInteger(p.frozenBy) && Number.isFinite(p.freezeT) && p.freezeT >= 0)) &&
      (p.disgustedT === undefined || Number.isFinite(p.disgustedT) && p.disgustedT > 0 && p.disgustedT <= 3) &&
      known(C.PERSON_KINDS, p.kind) && typeof p.name === 'string' && typeof p.state === 'string' &&
      Array.isArray(p.look) && p.look.length === 3 && p.look.every(Number.isFinite);
    const validIncident = (i) => position(i) && validBurnFields(i) && validCanteenSeat(i.canteenSeat) && numbers(i, ['id', 'age', 'progress']) &&
      (!['bastard', 'voss', 'slimey'].includes(i.type) ||
        (i.hurt === undefined || Number.isFinite(i.hurt) && i.hurt >= 0 && i.hurt <= 0.35) &&
        (i.moving === undefined || typeof i.moving === 'boolean')) &&
      (i.burnVictim === undefined || ['burning', 'injury'].includes(i.type) && validBurnRef(i.burnVictim)) &&
      (i.type !== 'burning' || validBurnRef(i.burnVictim) &&
        (i.rollElapsed === undefined || Number.isFinite(i.rollElapsed) && i.rollElapsed >= 0 && i.rollElapsed < 3) &&
        Number.isFinite(i.panicX) && i.panicX >= 0 && i.panicX <= C.WORLD_W &&
        Number.isFinite(i.contactT) && i.contactT >= 0 && i.contactT < T.burningContactSeconds &&
        Number.isFinite(i.spreadT) && i.spreadT >= 0 && i.spreadT < T.burningSpreadSeconds &&
        burnVictim(s, i.burnVictim)?.burning === true) &&
      (!Object.hasOwn(SHOOTABLE_NPC_HP, i.type) || Number.isFinite(i.hp) &&
        (i.hp > 0 || i.hp === 0 && (i.burnInjury !== undefined || i.type === 'voss' && i.vossWakeT > 0)) &&
        i.hp <= (i.type === 'slimey' ? slimeyMaxHp(i) : SHOOTABLE_NPC_HP[i.type])) &&
      (i.patrolFlee === undefined || (DANIEL_SPECIAL_INCIDENTS.includes(i.type) && object(i.patrolFlee) &&
        Number.isInteger(i.patrolFlee.from) && i.patrolFlee.from === i.floor &&
        Number.isFinite(i.patrolFlee.stairs) && i.patrolFlee.stairs >= 0 && i.patrolFlee.stairs < T.stairsSecondsPerFloor)) &&
      (i.type !== 'roaches' || (Number.isFinite(i.spreadT) && i.spreadT >= 0 && i.spreadT < 180 &&
        Number.isFinite(i.pulseT) && i.pulseT >= 0 && i.pulseT < 10 &&
        (i.elev === null || s.elevators.some((e) => e.id === i.elev)))) &&
      (i.type !== 'ratinfestation' || (Number.isFinite(i.spreadT) && i.spreadT >= 0 && i.spreadT < 180 &&
        Number.isFinite(i.pulseT) && i.pulseT >= 0 && i.pulseT < 15 &&
        Number.isFinite(i.spawnT) && i.spawnT > 0 && i.spawnT <= 35 &&
        i.x >= 0 && i.x < C.WORLD_W &&
        (i.elev === null || s.elevators.some((e) => e.id === i.elev)))) &&
      (i.type !== 'rat' || (Number.isInteger(i.nestId) &&
        s.incidents.some((nest) => nest.id === i.nestId && nest.type === 'ratinfestation') &&
        Number.isFinite(i.roamT) && i.roamT > 0 && i.roamT <= 5 &&
        [-1, 1].includes(i.roamDir) &&
        i.x >= 0 && i.x < C.WORLD_W &&
        (i.elev === null || s.elevators.some((e) => e.id === i.elev)))) &&
      (i.kind === 'blood stain' ? i.type === 'mess' && Array.isArray(i.seenBlood) &&
        i.seenBlood.every((id) => Number.isInteger(id) && id > 0 && id < s.nextId) &&
        new Set(i.seenBlood).size === i.seenBlood.length : i.seenBlood === undefined) &&
      (i.kind === 'graffiti' ? i.type === 'mess' && RAP_TAGS.includes(i.tag) : i.tag === undefined) &&
      (i.kind !== 'poo burst' || (i.type === 'mess' && Array.isArray(i.seenPeople) &&
        i.seenPeople.every((id) => Number.isInteger(id) && id > 0 && id < s.nextId) &&
        new Set(i.seenPeople).size === i.seenPeople.length)) &&
      (i.blastKoT === undefined || (i.type === 'cat' && Number.isFinite(i.blastKoT) && i.blastKoT > 0 && i.blastKoT <= 3)) &&
      (i.blastRagT === undefined || (['cat', 'injury', ...DANIEL_SPECIAL_INCIDENTS].includes(i.type) && Number.isFinite(i.blastRagT) && i.blastRagT >= 0 && i.blastRagT <= 0.6)) &&
      (i.fireExposure === undefined || (['cat', ...FIRE_NPCS].includes(i.type) && Number.isFinite(i.fireExposure) && i.fireExposure >= 0 && i.fireExposure <= 5)) &&
      (i.type !== 'petcorpse' || (['dog', 'chicken', 'duck', 'goose', 'reindeer', 'cat'].includes(i.animal) &&
        (i.animal === 'cat' ? i.animalId === null : Number.isInteger(i.animalId) &&
          s.people.some((p) => p.id === i.animalId && p.kind === i.animal && p.blastDead === true)))) &&
      validSkidmarks(i) && validSlip(i) && validStains(i.stains) && validStainContacts(i) &&
      (i.stains === undefined || STAINABLE_NPCS.includes(i.type) || i.sceneVictim === true) &&
      validBodilyAnimation(i) && validTerror(i) &&
      (i.toiletBlowUsed === undefined || i.toiletBlowUsed === true &&
        ['blobfish', 'dick', 'porkhead', 'disruptor'].includes(i.type)) &&
      (i.vomitT === undefined || (DANIEL_SPECIAL_INCIDENTS.includes(i.type) &&
        Number.isFinite(i.vomitT) && i.vomitT > 0 && i.vomitT <= T.vomitAnimationSeconds)) &&
      (i.bodilyT === undefined || DANIEL_SPECIAL_INCIDENTS.includes(i.type)) &&
      (i.type !== 'lightsout' || (i.floor === C.ENGINE_PANEL.floor && i.x === C.ENGINE_PANEL.x &&
        typeof i.fullBlackout === 'boolean')) &&
      (i.seenTerror === undefined || (i.type === 'ghost' && Array.isArray(i.seenTerror) &&
        i.seenTerror.every(Number.isInteger) && new Set(i.seenTerror).size === i.seenTerror.length)) &&
      (i.santaEncounters === undefined || (i.type === 'ghost' && Array.isArray(i.santaEncounters) &&
        i.santaEncounters.every(Number.isInteger) && new Set(i.santaEncounters).size === i.santaEncounters.length)) &&
      (i.liftCooldown === undefined || (HARASSER_TYPES.includes(i.type) &&
        Number.isFinite(i.liftCooldown) && i.liftCooldown > 0 && i.liftCooldown <= 20)) &&
      (i.lift === undefined || (HARASSER_TYPES.includes(i.type) && object(i.lift) &&
        ['walking', 'waiting', 'riding'].includes(i.lift.phase) &&
        Number.isFinite(i.lift.wait) && i.lift.wait >= 0 && i.lift.wait <= 15 + 1e-6 &&
        Number.isInteger(i.lift.leg) && i.lift.leg >= 0 && i.lift.leg < C.FLOORS &&
        s.elevators.some((e) => e.id === i.lift.id && !e.service && e.floors.includes(i.lift.leg) &&
          (i.lift.phase === 'riding' ? e.riders.includes(i.id) : !e.riders.includes(i.id))))) &&
      known(C.INCIDENTS, i.type) && (i.timer === null || Number.isFinite(i.timer)) &&
      (i.knockoutCause === undefined || (i.knockoutT > 0 &&
        (i.knockoutCause === 'towerShootout' && DANIEL_SPECIAL_INCIDENTS.includes(i.type) ||
          i.knockoutCause === 'crew' && [...HARASSER_TYPES, ...HOLIDAY_TYPES, 'bastard', 'voss'].includes(i.type) ||
          i.knockoutCause === 'patrol' && [...DANIEL_SPECIAL_INCIDENTS, 'bastard', 'voss'].includes(i.type) ||
          i.knockoutCause === 'police' && ['bastard', 'voss'].includes(i.type) ||
          i.knockoutCause === 'voss' && i.type === 'voss' ||
          i.knockoutCause === 'victim' && i.type === 'porkhead' ||
          i.knockoutCause === 'ghost' && i.type === 'santa' ||
          i.knockoutCause === 'santa' && i.type === 'ghost' ||
          i.knockoutCause === 'darkness' && DANIEL_SPECIAL_INCIDENTS.includes(i.type) && !HOLIDAY_TYPES.includes(i.type) ||
          ['children', 'police'].includes(i.knockoutCause) && i.type === 'grinch'))) &&
      (i.furnitureAttack === undefined || (i.type === 'injury' && i.furnitureAttack === true && Number.isInteger(i.personVictim))) &&
      (i.securityEscort === undefined || (i.type === 'santa' && i.detained === true &&
        Number.isInteger(i.securityEscort) && s.crew.some((c) => c.id === i.securityEscort && c.role === 'security'))) &&
      (i.detained === undefined || (i.detained === true && SECURITY_TARGETS.includes(i.type) && i.timer === null &&
        (i.securityEscort !== undefined && i.responder === null ||
          Number.isInteger(i.responder) && Array.isArray(s.responders) &&
          s.responders.some((r) => r.id === i.responder && r.kind === 'police' && r.inc === i.id &&
            ['arriving', 'travel', 'work', 'escort'].includes(r.phase))))) &&
      (i.knockoutT === undefined || ((DANIEL_SPECIAL_INCIDENTS.includes(i.type) || i.type === 'ghost' ||
        i.type === 'bastard' || i.type === 'voss') &&
        Number.isFinite(i.knockoutT) && i.knockoutT > 0 &&
        i.knockoutT <= (i.type === 'ghost' ? T.danielGhostKnockoutSeconds : T.danielKnockoutSeconds) &&
        (i.type !== 'ghost' || (!i.hidden && i.progress >= 0 && i.progress < C.INCIDENTS.ghost.work)))) &&
      (i.type !== 'bastard' && i.type !== 'voss' || (
        Number.isInteger(i.wave) && i.wave >= 1 && i.wave <= 3 &&
        (i.type === 'voss' ? i.wave === 3 && i.weapon === 'rocket' :
          ['pistol', 'shotgun', 'machinegun'].includes(i.weapon)) &&
        typeof i.name === 'string' && i.name.length > 0 &&
        Number.isFinite(i.maxHp) && i.maxHp > 0 &&
        Number.isFinite(i.hp) && i.hp >= 0 && i.hp <= i.maxHp &&
        ['arrival', 'stairs', 'roaming', 'toilet', 'down'].includes(i.mode) &&
        Number.isFinite(i.arrivalT) && i.arrivalT >= 0 && i.arrivalT <= 3 &&
        Number.isFinite(i.waitT) && i.waitT >= 0 && i.waitT <= 1 &&
        Number.isInteger(i.targetFloor) && i.targetFloor >= C.MIN_FLOOR && i.targetFloor < C.FLOORS &&
        Number.isFinite(i.stairsT) && i.stairsT >= 0 && i.stairsT < 1 &&
        Number.isFinite(i.shotT) && i.shotT >= 0 && i.shotT <= 1 &&
        (i.targetId === undefined || i.targetId === null || Number.isInteger(i.targetId) &&
          i.targetId > 0 && i.targetId < s.nextId) &&
        (i.targetKind === undefined || i.targetKind === null || ['person', 'crew', 'responder', 'patrol', 'vale', 'alien'].includes(i.targetKind)) &&
        (i.toiletBlowSoiled === undefined || i.toiletBlowSoiled === true) &&
        (i.toiletBlowJustHit === undefined || i.toiletBlowJustHit === true && i.knockoutT > 0) &&
        (i.policeAttempted === undefined || typeof i.policeAttempted === 'boolean') &&
        (i.retaliationT === undefined || timer(i.retaliationT, 6) && i.retaliationT > 0 &&
          Number.isInteger(i.retaliationCrew) && s.crew.some((c) => c.id === i.retaliationCrew)) &&
        (i.retaliationT !== undefined || i.retaliationCrew === undefined) &&
        (i.toiletT === undefined || i.mode === 'toilet' && Number.isFinite(i.toiletT) &&
          i.toiletT >= 0 && i.toiletT <= 30) &&
        (i.vossWakeT === undefined || i.type === 'voss' && Number.isFinite(i.vossWakeT) &&
          i.vossWakeT > 0 && i.vossWakeT <= 30 && i.hp === 0 && i.mode === 'down') &&
        (i.mode !== 'down' || i.knockoutT > 0 || i.type === 'voss' && i.vossWakeT > 0))) &&
      (i.danielKnockoutT === undefined || (i.type === 'injury' && Number.isInteger(i.personVictim) &&
        ['light', 'medium'].includes(i.severity) && Number.isFinite(i.danielKnockoutT) &&
        i.danielKnockoutT > 0 && i.danielKnockoutT <= T.danielKnockoutSeconds)) &&
      (i.guardProgress === undefined || (Number.isFinite(i.guardProgress) && i.guardProgress >= 0 &&
        SECURITY_TARGETS.includes(i.type) && i.guardProgress <= Math.max(4, C.INCIDENTS[i.type].work))) &&
      (i.foul === undefined || (i.type === 'mess' && typeof i.foul === 'boolean')) &&
      (i.kind !== 'dirty toilet' || (i.type === 'mess' && i.foul === true &&
        toiletLocations(s).some((spot) => spot.floor === i.floor && spot.x === i.x) &&
        numbers(i.dirt, ['poo', 'pee', 'vomit']) && ['poo', 'pee', 'vomit'].every((kind) =>
          Number.isInteger(i.dirt[kind]) && i.dirt[kind] >= 0 && i.dirt[kind] <= 100) &&
        i.dirt.poo + i.dirt.pee + i.dirt.vomit > 0)) &&
      (i.kind !== 'poo burst' || i.type === 'mess' && i.foul === true) &&
      (i.type !== 'toiletjam' || toiletLocations(s).some((spot) => spot.floor === i.floor && spot.x === i.x)) &&
      (i.type !== 'showerjam' || i.x === C.SHOWER.x && s.showers.some((shower) => shower.floor === i.floor)) &&
      (i.kind !== 'dirty shower' || i.type === 'mess' && i.x === C.SHOWER.x &&
        s.showers.some((shower) => shower.floor === i.floor)) &&
      (i.bumShower === undefined || i.type === 'bum' && object(i.bumShower) &&
        ['canteen', 'eating', 'shower', 'queue', 'washing', 'done'].includes(i.bumShower.phase) &&
        s.showers.some((shower) => shower.floor === i.bumShower.floor) &&
        Number.isFinite(i.bumShower.timer) && i.bumShower.timer >= 0 &&
        i.bumShower.timer <= C.CANTEEN.mealSeconds &&
        (['eating', 'washing'].includes(i.bumShower.phase) ? i.bumShower.timer > 0 : i.bumShower.timer === 0) &&
        (i.bumShower.phase === 'queue' ? Number.isInteger(i.bumShower.queueOrder) &&
          i.bumShower.queueOrder > 0 && i.bumShower.queueOrder < s.nextId : i.bumShower.queueOrder === null) &&
        typeof i.bumShower.pooed === 'boolean') &&
      (i.type !== 'daniel' || (numbers(i, ['targetFloor', 'targetX', 'stairsT', 'stamina']) &&
        (i.seenPatrol === undefined || Array.isArray(i.seenPatrol) && i.seenPatrol.every(Number.isInteger) &&
          new Set(i.seenPatrol).size === i.seenPatrol.length) &&
        (i.highFiveT === undefined || Number.isFinite(i.highFiveT) && i.highFiveT >= 0 && i.highFiveT <= 0.8) &&
        (i.highFiveFace === undefined || [-1, 1].includes(i.highFiveFace)) &&
        (i.strikeT === undefined || (Number.isFinite(i.strikeT) && i.strikeT >= 0 && i.strikeT <= 0.8)) &&
        (i.strikeFace === undefined || i.strikeFace === -1 || i.strikeFace === 1) &&
        Number.isInteger(i.floor) && Number.isInteger(i.targetFloor) && i.targetFloor >= 0 && i.targetFloor < C.FLOORS &&
        i.targetX >= 0 && i.targetX < C.WORLD_W && ['roaming', 'stairs'].includes(i.mode) &&
        i.stairsT >= 0 && i.stairsT < T.stairsSecondsPerFloor && i.stamina >= 0 && i.stamina <= 100 &&
        i.age >= 0 && i.age < T.danielVisitSeconds && Array.isArray(i.seenPeople) && Array.isArray(i.seenCrew) && Array.isArray(i.seenSpecial) &&
        i.seenPeople.every(Number.isInteger) && i.seenCrew.every(Number.isInteger) && i.seenSpecial.every(Number.isInteger) &&
        new Set(i.seenPeople).size === i.seenPeople.length && new Set(i.seenCrew).size === i.seenCrew.length &&
        new Set(i.seenSpecial).size === i.seenSpecial.length)) &&
      (i.departureMinute === undefined || BULLY_PAIR.includes(i.type) &&
        Number.isInteger(i.departureMinute) && i.departureMinute >= 480 && i.departureMinute <= 780) &&
      (i.canteenX === undefined || BULLY_PAIR.includes(i.type) && [43, C.CANTEEN.x].includes(i.canteenX)) &&
      (!(HARASSER_TYPES.includes(i.type) || i.type === 'santa') || ((
        i.type === 'santa' || i.type === 'porkhead' || s.harassersSpawned) &&
        numbers(i, ['targetFloor', 'targetX', 'stairsT', 'harassT']) &&
        Number.isInteger(i.floor) && Number.isInteger(i.targetFloor) && i.targetFloor >= 0 && i.targetFloor < C.FLOORS &&
        i.targetX >= 0 && i.targetX < C.WORLD_W && ['roaming', 'harassing', 'stairs'].includes(i.mode) &&
        i.stairsT >= 0 && i.stairsT < T.stairsSecondsPerFloor &&
        i.harassT >= 0 && i.harassT < T.harassmentSeconds && Number.isInteger(i.harassed) && i.harassed >= 0 &&
        (i.target === null || Number.isInteger(i.target)) && i.age >= 0 &&
        (i.type === 'santa' || i.type === 'porkhead' || i.departureMinute !== undefined || i.age < T.harasserVisitSeconds ||
          i.knockoutT > 0 && i.knockoutCause === undefined) &&
        (i.togetherT === undefined || (Number.isFinite(i.togetherT) && i.togetherT >= 0 && i.togetherT <= T.harasserSpreadSeconds)) &&
        (i.spread === undefined || typeof i.spread === 'boolean'))) &&
      (i.porkLastMess === undefined || (i.type === 'porkhead' && Number.isInteger(i.porkLastMess) && i.porkLastMess > 0 && i.porkLastMess < s.nextId)) &&
      (i.porkMeals === undefined || i.type === 'porkhead' && object(i.porkMeals) &&
        Number.isInteger(i.porkMeals.day) && i.porkMeals.day > 0 && i.porkMeals.day <= s.day &&
        typeof i.porkMeals.morning === 'boolean' && typeof i.porkMeals.lunch === 'boolean' &&
        Number.isInteger(i.porkMeals.randomMinute) && i.porkMeals.randomMinute >= 255 && i.porkMeals.randomMinute <= 630 &&
        typeof i.porkMeals.randomDone === 'boolean') &&
      (i.porkCarrier === undefined || ((i.type === 'porkhead' && i.knockoutT > 0 || isPorkCorpse(i)) &&
        Number.isInteger(i.porkCarrier) && s.crew.some((c) => c.id === i.porkCarrier))) &&
      (i.porkShaft === undefined || ((i.type === 'porkhead' && i.knockoutT > 0 || isPorkCorpse(i)) && !i.porkCarrier &&
        object(i.porkShaft) && Number.isFinite(i.porkShaft.t) && i.porkShaft.t >= 0 && i.porkShaft.t < 4 &&
        (i.porkShaft.dropper === undefined || Number.isInteger(i.porkShaft.dropper) &&
          i.porkShaft.dropper > 0 && i.porkShaft.dropper < s.nextId))) &&
      (i.porkShaftDropped === undefined || (i.porkShaftDropped === true && i.type === 'corpse' &&
        i.sceneVictim && i.victim === C.INCIDENTS.porkhead.name)) &&
      (i.shaftDropper === undefined || (i.type === 'corpse' && Number.isInteger(i.shaftDropper) && i.shaftDropper > 0 && i.shaftDropper < s.nextId)) &&
      (i.dumpDone === undefined || (i.type === 'corpse' && i.shaftDropper && i.dumpDone === true)) &&
      (i.dumpFlight === undefined || (i.type === 'corpse' && i.shaftDropper && !i.dumpDone &&
        object(i.dumpFlight) && Number.isFinite(i.dumpFlight.t) && i.dumpFlight.t >= 0 && i.dumpFlight.t < 4)) &&
      (i.dumpSplashT === undefined || (i.dumpDone && Number.isFinite(i.dumpSplashT) && i.dumpSplashT > 0 && i.dumpSplashT <= 1)) &&
      (i.peeDone === undefined || (i.type === 'corpse' && i.shaftDropper && i.peeDone === true)) &&
      (i.peeFlight === undefined || (i.type === 'corpse' && i.shaftDropper && !i.peeDone &&
        object(i.peeFlight) && Number.isFinite(i.peeFlight.t) && i.peeFlight.t >= 0 && i.peeFlight.t < 4)) &&
      (i.peeSplashT === undefined || (i.peeDone && Number.isFinite(i.peeSplashT) && i.peeSplashT > 0 && i.peeSplashT <= 1)) &&
      (i.dumpFlight === undefined || i.peeFlight === undefined) &&
      (i.porkInspect === undefined || (i.type === 'porkhead' && object(i.porkInspect) &&
        Object.keys(i.porkInspect).length === 3 && Number.isInteger(i.porkInspect.id) && i.porkInspect.id > 0 &&
        i.porkInspect.id < s.nextId && typeof i.porkInspect.vegan === 'boolean' &&
        Number.isFinite(i.porkInspect.remaining) && i.porkInspect.remaining > 0 && i.porkInspect.remaining <= 5)) &&
      (i.santaMeal === undefined || (i.type === 'santa' && object(i.santaMeal) &&
        ['waiting', 'travel', 'eating'].includes(i.santaMeal.phase) &&
        Number.isFinite(i.santaMeal.nextDue) && i.santaMeal.nextDue >= 0 &&
        Number.isFinite(i.santaMeal.nextRandom) && i.santaMeal.nextRandom >= 0 &&
        Number.isFinite(i.santaMeal.timer) && i.santaMeal.timer >= 0 &&
        i.santaMeal.timer <= C.CANTEEN.mealSeconds &&
        (i.santaMeal.phase === 'eating' ? i.santaMeal.timer > 0 : i.santaMeal.timer === 0) &&
        Number.isInteger(i.santaMeal.floor) && i.santaMeal.floor >= 0 && i.santaMeal.floor < C.FLOORS &&
        Number.isFinite(i.santaMeal.x) && i.santaMeal.x >= 0 && i.santaMeal.x < C.WORLD_W &&
        Number.isInteger(i.santaMeal.seed) && i.santaMeal.seed >= -0x80000000 && i.santaMeal.seed <= 0x7fffffff)) &&
      (i.pooPotion === undefined || ((HARASSER_TYPES.includes(i.type) || i.type === 'santa') && object(i.pooPotion) &&
        Object.keys(i.pooPotion).length === 6 &&
        ['toilet', 'bin', 'shake', 'fall', 'flee'].includes(i.pooPotion.phase) &&
        Number.isInteger(i.pooPotion.targetFloor) && i.pooPotion.targetFloor >= C.MIN_FLOOR &&
        i.pooPotion.targetFloor < C.FLOORS &&
        Number.isFinite(i.pooPotion.targetX) && i.pooPotion.targetX >= 0 && i.pooPotion.targetX < C.WORLD_W &&
        Number.isFinite(i.pooPotion.timer) && i.pooPotion.timer >= 0 &&
        i.pooPotion.timer <= (i.pooPotion.phase === 'shake' ? 3 : 1.2) &&
        (i.pooPotion.phase === 'shake' || i.pooPotion.phase === 'fall' ?
          i.pooPotion.timer > 0 : i.pooPotion.timer === 0) &&
        typeof i.pooPotion.burst === 'boolean' && Number.isFinite(i.pooPotion.trailT) &&
        i.pooPotion.trailT >= 0 && i.pooPotion.trailT <= 1.2)) &&
      (!HARASSER_TYPES.includes(i.type) || ((['waiting', 'canteen', 'eating', 'toilet', 'using', 'done'].includes(i.routine) ||
        i.type === 'porkhead' && ['entering', 'coffee', 'drinking'].includes(i.routine)) &&
        Number.isFinite(i.routineT) && i.routineT >= 0 && i.routineT <= C.CANTEEN.mealSeconds &&
        (['eating', 'using', 'drinking'].includes(i.routine) ? i.routineT > 0 : i.routineT === 0) &&
        (i.wcFloor === null || toiletLocations(s).some((spot) => spot.floor === i.wcFloor)) &&
        (i.routine !== 'using' || i.wcFloor === i.floor))) &&
      (i.type !== 'santa' || (numbers(i, ['mischiefT', 'giftT', 'anticT', 'strikeT', 'strikeFace']) &&
        (i.binVisit === undefined || i.binVisit === true && !i.santaWcT && !i.anticT && i.mode !== 'stairs') &&
        (i.shoutT === undefined || (Number.isFinite(i.shoutT) && i.shoutT > 0 && i.shoutT <= 3)) &&
        Array.isArray(i.visitedTrees) && new Set(i.visitedTrees).size === i.visitedTrees.length &&
        i.visitedTrees.every((index) => Number.isInteger(index) && C.FURNITURE[index]?.kind === 'tree') &&
        Array.isArray(i.visitedToilets) && new Set(i.visitedToilets).size === i.visitedToilets.length &&
        i.visitedToilets.every((floor) => toiletLocations(s).some((spot) => spot.floor === floor)) &&
        Number.isFinite(i.santaWcT) && i.santaWcT >= 0 && i.santaWcT <= C.WC.seconds &&
        (i.santaWcT === 0 || toiletLocations(s).some((spot) => spot.floor === i.floor && spot.x === i.x) &&
          !i.visitedToilets.includes(i.floor) && i.mode === 'roaming') &&
        (i.ignoredVictim === null || Number.isInteger(i.ignoredVictim)) &&
        i.giftT >= 0 && i.giftT < T.santaGiftSeconds &&
        i.mischiefT >= 0 && i.mischiefT < T.santaMischiefSeconds && i.anticT >= 0 && i.anticT <= 3 &&
        (i.anticT === 0 ? i.antic === null : ['pee', 'vomit', 'binPoo'].includes(i.antic)) &&
        i.strikeT >= 0 && i.strikeT <= 0.8 && [-1, 1].includes(i.strikeFace))) &&
      (i.type !== 'grinch' || (numbers(i, ['targetFloor', 'targetX', 'stairsT', 'stealT', 'loot', 'fleeT']) &&
        Number.isInteger(i.floor) && Number.isInteger(i.targetFloor) && i.targetFloor >= 0 && i.targetFloor < C.FLOORS &&
        i.targetX >= 0 && i.targetX < C.WORLD_W && ['roaming', 'stairs', 'stealing', 'fleeing', 'leaving'].includes(i.mode) &&
        i.stairsT >= 0 && i.stairsT < T.stairsSecondsPerFloor &&
        i.stealT >= 0 && i.stealT < T.grinchStealSeconds && Number.isInteger(i.loot) && i.loot >= 0 &&
        (i.stealTarget === null || typeof i.stealTarget === 'string') &&
        typeof i.exiting === 'boolean' &&
        Array.isArray(i.presents) && i.presents.length === i.loot &&
        i.presents.every((money) => Number.isInteger(money) && money >= 10 && money <= 100) &&
        i.fleeT >= 0 && i.fleeT <= 5 && i.age >= 0)) &&
      (!['scumbag', 'marauder'].includes(i.type) || (
        numbers(i, ['targetFloor', 'targetX', 'stairsT', 'shpT', 'theftT', 'messT', 'fireT', 'stamina']) &&
        Number.isInteger(i.floor) && Number.isInteger(i.targetFloor) && i.targetFloor >= 0 && i.targetFloor < C.FLOORS &&
        i.targetX >= 0 && i.targetX < C.WORLD_W && ['roaming', 'stealing', 'stairs'].includes(i.mode) &&
        (i.mode !== 'stealing' || C.FLOOR_TYPES[i.floor] === 'office') &&
        i.stairsT >= 0 && i.stairsT < T.stairsSecondsPerFloor &&
        i.shpT >= 0 && i.shpT < 15 && i.theftT >= 0 && i.theftT < 3 &&
        i.messT >= 0 && i.fireT >= 0 && Number.isInteger(i.loot) && i.loot >= 0 &&
        i.stamina >= 0 && i.stamina <= 100 && (i.roomSide === -1 || i.roomSide === 1) &&
        i.age >= 0 && (i.type !== 'marauder' || i.age < T.marauderVisitSeconds ||
          i.knockoutT > 0 && i.knockoutCause === undefined))) &&
      (i.type !== 'fire' || (Number.isInteger(i.intensity) && i.intensity >= 1 && i.intensity <= 3 &&
        numbers(i, ['growT', 'spreadT', 'foamT']) && i.growT >= 0 && i.growT <= T.fireGrowSeconds &&
        i.spreadT >= 0 && i.spreadT < T.fireSpreadSeconds && i.foamT >= 0 && i.foamT <= 3)) &&
      (i.type !== 'disruptor' || (numbers(i, ['targetFloor', 'targetX', 'stairsT', 'shpT', 'messT']) &&
        i.targetFloor >= 0 && i.targetFloor < C.FLOORS && ['walk', 'stairs'].includes(i.mode) &&
        Array.isArray(i.seen) && i.seen.every(Number.isInteger))) &&
      (i.type !== 'fire' || i.source === undefined || (known(C.FIRE_CAUSES, i.source) && typeof i.cause === 'string' &&
        (i.source !== 'funny' || s.day >= 10))) &&
      (i.personVictim === undefined || (i.type === 'injury' && Number.isInteger(i.personVictim) && i.crewVictim === null)) &&
      (i.carAccident === undefined || (i.carAccident === true && i.type === 'injury' && i.floor === C.MIN_FLOOR &&
        i.severity === 'serious' && Number.isInteger(i.crewVictim) && !i.stabilized && Number.isFinite(i.timer))) &&
      (i.policeVictim === undefined || (i.policeVictim === true && i.sceneVictim === true && i.type === 'corpse')) &&
      (i.visitorDeath === undefined || (i.visitorDeath === true && i.sceneVictim === true && i.type === 'corpse')) &&
      (i.sceneSecured === undefined || (i.visitorDeath === true && i.sceneSecured === true && i.escortedBy === undefined)) &&
      (i.staffId === undefined || (validStaff && i.type === 'corpse' && i.sceneVictim === true &&
        s.staff.some((m) => m.id === i.staffId && m.dead && m.name === i.victim))) &&
      (i.sceneVictim === undefined || (i.sceneVictim === true && i.type === 'corpse' && i.crewVictim === null &&
        (i.staffId !== undefined || i.policeVictim === true || i.visitorDeath === true || ['Silas Voss', 'Scorecarder', ...BASTARD_NAMES.flat(), ...['blobfish', 'dick', 'porkhead', ...HOLIDAY_TYPES].map((type) => C.INCIDENTS[type].name), ...Object.values(ALIEN_NAMES)].includes(i.victim)))) &&
      (i.type !== 'dispenserfault' || (Number.isInteger(i.dispenser) && s.dispensers?.[i.dispenser]?.broken === true &&
        s.dispensers[i.dispenser].floor === i.floor && s.dispensers[i.dispenser].x === i.x)) &&
      (i.type !== 'corpse' || ((Number.isInteger(i.crewVictim) || i.sceneVictim === true) && typeof i.victim === 'string' && i.timer === null && i.age >= 0)) &&
      (i.type !== 'injury' || i.severity === undefined || ['light', 'medium', 'serious'].indexOf(i.severity) !== -1) &&
      (i.type !== 'ghost' || (Number.isInteger(i.tier) && i.tier >= 1 && i.tier <= 4 &&
        (i.identity === undefined || validGhostIdentity(i.identity)) && validGhostLook(i.look) &&
        (i.attackKind === undefined || ['fright', 'strike', 'goo', 'stink', 'roaches', 'slimeyGoo'].includes(i.attackKind)) &&
        (i.staffGhost === undefined || i.staffGhost === true &&
          Object.prototype.hasOwnProperty.call(C.STAFF_PROFESSIONS, i.identity) && i.tier === 1 &&
          Array.isArray(i.staffFloors) &&
          JSON.stringify(i.staffFloors) === JSON.stringify(C.STAFF_PROFESSIONS[i.identity].floors) &&
          Number.isFinite(i.staffHomeX) && i.staffHomeX >= 0 && i.staffHomeX < C.WORLD_W &&
          Number.isInteger(i.staffTargetFloor) && i.staffFloors.includes(i.staffTargetFloor) &&
          Number.isFinite(i.staffTargetX) && i.staffTargetX >= 0 && i.staffTargetX < C.WORLD_W &&
          Number.isFinite(i.staffRoamT) && i.staffRoamT >= 0 && i.staffRoamT <= 14 &&
          Number.isFinite(i.staffStepT) && i.staffStepT >= 0 && i.staffStepT < T.ghostFloatSeconds) &&
        (i.slimeyGooGhost === undefined || i.slimeyGooGhost === true &&
          (i.identity === 'slimey' && i.tier === 4 || i.identity === 'bastard2' && i.tier === 2) &&
          i.attackKind === 'slimeyGoo' &&
          Number.isInteger(i.slimeyBossId) && i.slimeyBossId > 0 && i.slimeyBossId < s.nextId) &&
        (i.attackCooldown === undefined || Number.isFinite(i.attackCooldown) &&
          i.attackCooldown >= 0 && i.attackCooldown <= T.ghostAttackInterval) &&
        (i.attackT === undefined || Number.isFinite(i.attackT) && i.attackT >= 0 && i.attackT <= 0.8) &&
        (!(i.attackT > 0) || Number.isFinite(i.attackX) && i.attackX >= 0 && i.attackX < C.WORLD_W &&
          Number.isInteger(i.attackFloor) && i.attackFloor >= C.MIN_FLOOR && i.attackFloor < C.FLOORS) &&
        typeof i.haunting === 'boolean' &&
        (i.hauntTarget === null || Number.isInteger(i.hauntTarget) && i.hauntTarget > 0 && i.hauntTarget < s.nextId) &&
        typeof i.hauntAttached === 'boolean' && (!i.hauntAttached || i.hauntTarget !== null) &&
        Number.isFinite(i.hauntStep) && i.hauntStep >= 0 && i.hauntStep < T.ghostFloatSeconds + 1e-6 &&
        (i.calmT === undefined || (Number.isFinite(i.calmT) && i.calmT > 0 && i.calmT <= T.ghostCalmSeconds &&
          Number.isFinite(i.calmStepT) && i.calmStepT >= 0 && i.calmStepT < T.ghostFloatSeconds + 1e-6 &&
          object(i.calmFrom) && Number.isInteger(i.calmFrom.floor) && i.calmFrom.floor >= C.MIN_FLOOR && i.calmFrom.floor < C.FLOORS &&
          Number.isFinite(i.calmFrom.x) && typeof i.calmFrom.hidden === 'boolean' && !i.hidden &&
          Number.isInteger(i.floor) && i.floor >= C.MIN_FLOOR && i.floor < C.FLOORS)) &&
        (i.seenCrew === undefined || (Array.isArray(i.seenCrew) && i.seenCrew.every(Number.isInteger))) &&
        (i.basement === undefined || (i.basement === true && s.day >= T.basementShift && typeof i.hidden === 'boolean' &&
          ['hidden', 'idle', 'chase'].indexOf(i.mode) !== -1 && Number.isFinite(i.moveT))))) &&
      (i.hauntFlee === undefined || ([...DANIEL_SPECIAL_INCIDENTS, 'daniel'].includes(i.type) &&
        object(i.hauntFlee) && Number.isFinite(i.hauntFlee.stairs) && i.hauntFlee.stairs >= 0 &&
        i.hauntFlee.stairs < T.stairsSecondsPerFloor)) &&
      (i.type !== 'drunk' || Number.isFinite(i.person)) &&
      (i.type !== 'furious' || (Number.isFinite(i.person) && (i.contacts === undefined || (Array.isArray(i.contacts) && i.contacts.every((key) => typeof key === 'string'))))) &&
      (i.type !== 'drugvisitor' || ((s.day >= 11 || s.people.some((p) => p.id === i.person && p.milestoneVisit === true)) &&
        numbers(i, ['person', 'overdoseT', 'shpT', 'activityT', 'sitT']) &&
        ['roaming', 'sitting', 'seeking'].includes(i.mode) && i.shpT >= 0 && i.sitT >= 0 &&
        (i.mode !== 'seeking' || (Number.isFinite(i.spotX) && i.spotX >= 12 && i.spotX <= C.WORLD_W - 12))));
    const validResponder = (r) => position(r) && validTerror(r) && validBodilyAnimation(r) &&
      (r.pestVisit === undefined || (['bugpatrol', 'rodentcontrol'].includes(r.kind) &&
        ['arriving', 'travel', 'work'].includes(r.phase) && object(r.pestVisit) &&
        (r.pestVisit.pending === undefined || r.pestVisit.pending === true) &&
        (r.pestVisit.pending ? Number.isInteger(r.pestVisit.anchorId) && r.pestVisit.anchorId > 0 && r.pestVisit.anchorId < s.nextId :
          r.pestVisit.anchorId === undefined) &&
        Number.isInteger(r.pestVisit.floor) && r.pestVisit.floor >= C.MIN_FLOOR && r.pestVisit.floor < C.FLOORS &&
        Number.isFinite(r.pestVisit.x) && r.pestVisit.x >= 0 && r.pestVisit.x <= C.WORLD_W &&
        Number.isFinite(r.pestVisit.remaining) && r.pestVisit.remaining > 0 && r.pestVisit.remaining <= 90)) &&
      (r.visitorResponse === undefined || (r.visitorResponse === true && ['police', 'coroner'].includes(r.kind))) &&
      (r.trafficHold === undefined || s.crew.some((c) => c.role === 'manager' && c.id === r.trafficHold && c.carRespect > 0)) &&
      numbers(r, ['id', 't', 'work', 'stairsT', 'stairsDir', 'waitT']) &&
      (Number.isFinite(r.inc) || (['vending', 'cleaning', 'elevatorCleaning', 'elevatorCleaningCrew', 'elevatorTuning'].includes(r.kind) && r.inc === null) ||
        (['bugpatrol', 'rodentcontrol'].includes(r.kind) && r.inc === null &&
          (!!r.pestVisit || ['leaving', 'departing'].includes(r.phase))) ||
        (r.team && r.inc === null && ['arriving', 'standby', 'departing'].includes(r.phase))) &&
      (!['cleaning', 'elevatorCleaning', 'elevatorCleaningCrew'].includes(r.kind) || (['all', 'floor', 'toilet', 'cab'].includes(r.cleanerRole) &&
        ['arriving', 'travel', 'work', 'leaving', 'departing'].includes(r.phase) &&
        (r.cleanTarget === null || (r.cleanerRole === 'cab' ? C.ELEVATORS.some((cab) => cab.id === r.cleanTarget) :
          Number.isInteger(r.cleanTarget) && r.cleanTarget > 0)))) &&
      (r.kind !== 'elevatorTuning' || (['arriving', 'travel', 'work', 'leaving', 'departing'].includes(r.phase) &&
        Object.prototype.hasOwnProperty.call(C.TUNING_PRICES, r.tuningKind) && r.cleanerRole === 'cab' &&
        Number.isFinite(r.tuningCost) && r.tuningCost >= 0 &&
        (r.cleanTarget === null ? r.tuningCost === 0 : r.tuningCost > 0) &&
        (r.cleanTarget === null || C.ELEVATORS.some((cab, index) => cab.id === r.cleanTarget &&
          s.elevators[index]?.autoReturn === 'tuning')))) &&
      (r.kind !== 'vending' || (r.name === 'Vending technician' && Number.isInteger(r.vendingIndex) &&
        r.vendingIndex >= 0 && r.vendingIndex <= s.dispensers.length &&
        ['arriving', 'travel', 'work', 'leaving', 'departing', 'knockedOut'].includes(r.phase))) &&
      (r.vomitT === undefined || (r.kind === 'vending' && Number.isFinite(r.vomitT) && r.vomitT > 0 && r.vomitT <= T.vomitAnimationSeconds)) &&
      (r.vehicleHits === undefined || (Array.isArray(r.vehicleHits) && r.vehicleHits.every(Number.isInteger) &&
        ['arriving', 'departing'].includes(r.vehicleHitsPhase))) &&
      (known(C.SERVICES, r.kind) || r.kind === 'elevatorTuning') &&
      ['arriving', 'travel', 'work', 'escort', 'leaving', 'box', 'standby', 'departing', 'knockedOut'].includes(r.phase) &&
      (r.phase === 'knockedOut' ? ['police', 'vending'].includes(r.kind) && r.state === 'idle' && r.goal === null &&
        Number.isFinite(r.knockoutT) && r.knockoutT > 0 && r.knockoutT <= T.danielKnockoutSeconds : r.knockoutT === undefined) &&
      (r.dragging === undefined || (r.dragging === true && r.kind === 'police' && r.phase === 'escort' &&
        s.incidents.some((inc) => inc.id === r.inc && inc.type === 'grinch' && inc.knockoutT > 0))) &&
      (r.porkDrop === undefined || (r.kind === 'coroner' && r.phase === 'escort' && object(r.porkDrop) &&
        ['roof', 'fall', 'retrieve', 'delivery'].includes(r.porkDrop.stage) &&
        Number.isFinite(r.porkDrop.t) && r.porkDrop.t >= 0 &&
        (r.porkDrop.stage === 'fall' ? r.porkDrop.t < 4 : r.porkDrop.t === 0) &&
        s.incidents.some((inc) => inc.id === r.inc && inc.type === 'corpse' &&
          inc.sceneVictim && inc.victim === C.INCIDENTS.porkhead.name && inc.escortedBy === r.id))) &&
      (r.loaded === undefined ? r.kind !== 'morguepatrol' :
        r.kind === 'morguepatrol' && Number.isInteger(r.loaded) && r.loaded >= 0) &&
      (r.loadT === undefined || r.kind === 'morguepatrol' && Number.isFinite(r.loadT) && r.loadT >= 0 && r.loadT <= 0.7) &&
      (r.team === undefined ? r.phase !== 'standby' && r.kind !== 'morguepatrol' :
        ['ghostbusters', 'morguepatrol'].includes(r.kind) && Number.isInteger(r.team) && r.team > 0 &&
        s.responders.some((other) => other.id === r.team && other.team === r.team) &&
        (r.kind === 'morguepatrol' ? s.responders.filter((other) => other.team === r.team && other.kind === r.kind).length === 3 :
          s.responders.filter((other) => other.team === r.team).length <= 4) &&
        (r.phase !== 'standby' || (r.floor === C.MIN_FLOOR && r.x === responderVehicleX(r) && r.state === 'idle' && r.inc === null))) &&
      (r.phase !== 'departing' || (r.floor === C.MIN_FLOOR && r.t > 0 && r.t <= 2 && r.state === 'idle')) &&
      (r.phase === 'box' ? r.kind === 'ghostbusters' && Number.isInteger(r.boxTier) && r.boxTier >= 1 && r.boxTier <= 4 :
        r.boxTier === undefined) &&
      (r.scared === undefined || (typeof r.scared === 'boolean' && r.kind === 'ghostbusters' &&
        (!r.scared || ['leaving', 'standby', 'departing'].includes(r.phase)))) &&
      (r.ghostFight === undefined || (r.kind === 'ghostbusters' && Number.isInteger(r.ghostFight) && r.ghostFight > 0)) &&
      ['idle', 'walk', 'waitLift', 'riding', 'stairs'].includes(r.state) &&
      r.t >= 0 && r.work >= 0 && r.work <= (r.kind === 'vending' ? 5 : 4) + 1e-7 && r.waitT >= 0 && r.waitT <= T.priorityResponderLiftWaitSeconds + 1e-7 &&
      Number.isInteger(r.floor) && r.floor >= C.MIN_FLOOR && r.stairsT >= 0 && r.stairsT < T.stairsSecondsPerFloor &&
      [-1, 0, 1].includes(r.stairsDir) &&
      (r.goal === null || (position(r.goal) && Number.isInteger(r.goal.floor) && r.goal.floor >= C.MIN_FLOOR &&
        r.goal.x >= 0 && r.goal.x <= C.WORLD_W)) &&
      (r.state !== 'walk' || (r.goal && Number.isFinite(r.wx) && r.wx >= 0 && r.wx <= C.WORLD_W)) &&
      (r.state !== 'stairs' || (r.goal && r.stairsDir !== 0 && r.floor + r.stairsDir >= C.MIN_FLOOR && r.floor + r.stairsDir < C.FLOORS)) &&
      (r.liftId === null || C.ELEVATORS.some((e) => e.id === r.liftId)) &&
      (r.liftTarget === null || (Number.isInteger(r.liftTarget) && r.liftTarget >= C.MIN_FLOOR && r.liftTarget < C.FLOORS)) &&
      (!['waitLift', 'riding'].includes(r.state) || (r.goal && r.liftId !== null && r.liftTarget !== null)) &&
      (r.state !== 'riding' || s.elevators.some((e) => e.id === r.liftId && e.riders.includes(r.id))) &&
      (r.phase !== 'escort' || (['police', 'ambulance', 'coroner', 'morguepatrol'].includes(r.kind) &&
        s.incidents.some((inc) => inc.id === r.inc && inc.escortedBy === r.id && inc.responder === r.id &&
          (C.SERVICES[r.kind].handles.includes(inc.type) || (r.kind === 'police' && inc.detained)))));
    const validEscort = (a) => a.escortedBy === undefined || (Number.isInteger(a.escortedBy) &&
      s.responders.some((r) => r.id === a.escortedBy && ['police', 'ambulance', 'coroner', 'morguepatrol'].includes(r.kind) && r.phase === 'escort' &&
        s.incidents.some((inc) => inc.id === r.inc && inc.escortedBy === r.id &&
          (inc.id === a.id || inc.person === a.id))) &&
      (a.state === 'escorted' || a.state === 'riding'));
    const validDispenser = (d, i) => position(d) && d.floor === C.DISPENSER_FLOORS[i] &&
      (d.broken === undefined || typeof d.broken === 'boolean') &&
      (!d.broken || s.incidents.some((inc) => inc.type === 'dispenserfault' && inc.dispenser === i)) &&
      Number.isFinite(d.cooldown) && object(d.stock) && Object.keys(C.ITEMS).every((key) =>
        Number.isInteger(d.stock[key]) && d.stock[key] >= 0 && d.stock[key] <= dispenserCapacity(s, key));
    const validCoffeeMachine = (machine, i) => position(machine) && machine.floor === C.COFFEE_MACHINES[i].floor &&
      machine.x === C.COFFEE_MACHINES[i].x && Number.isFinite(machine.cooldown) &&
      machine.cooldown >= 0 && machine.cooldown <= 10 && typeof machine.broken === 'boolean' &&
      (machine.service === null ? !machine.broken : machine.broken && object(machine.service) &&
        ['arriving', 'working'].includes(machine.service.phase) && Number.isFinite(machine.service.progress) &&
        machine.service.progress >= 0 && machine.service.progress < (machine.service.phase === 'arriving' ? 15 : 10));
    const validAlien = (a) => position(a) && validBurnFields(a) && Object.hasOwn(ALIEN_NAMES, a.type) && Number.isInteger(a.id) && a.id > 0 && a.id < s.nextId &&
      validShowerVisit(a.showerVisit) && validStains(a.stains) && validBodilyAnimation(a) && validCanteenSeat(a.canteenSeat) &&
      (a.alienMeal === undefined || object(a.alienMeal) &&
        ['waiting', 'travel', 'eating'].includes(a.alienMeal.phase) &&
        Number.isFinite(a.alienMeal.nextDue) && a.alienMeal.nextDue >= 0 &&
        [43, C.CANTEEN.x].includes(a.alienMeal.x) &&
        Number.isFinite(a.alienMeal.timer) && (a.alienMeal.phase === 'eating' ?
          a.alienMeal.timer > 0 && a.alienMeal.timer <= C.CANTEEN.mealSeconds &&
            a.floor === C.CANTEEN.floor && (a.canteenSeat !== undefined || a.x === a.alienMeal.x) : a.alienMeal.timer === 0)) &&
      (a.inBin === undefined || a.inBin === true && a.state === 'ko' && a.koT > 0 && !a.heldBy && !a.shaftDrop &&
        a.x === C.BIN_X && s.bins.some((bin) => bin.floor === a.floor && bin.fill > 0) &&
        s.invasion.aliens.filter((other) => other.inBin && other.floor === a.floor).length === 1) &&
      (a.shaftDrop === undefined || object(a.shaftDrop) && a.state === 'ko' && !a.inBin && !a.heldBy &&
        Number.isInteger(a.shaftDrop.from) && a.shaftDrop.from > C.MIN_FLOOR && a.shaftDrop.from < C.FLOORS &&
        Number.isFinite(a.shaftDrop.t) && a.shaftDrop.t >= 0 && a.shaftDrop.t < 4 &&
        a.floor === Math.round(a.shaftDrop.from + (C.MIN_FLOOR - a.shaftDrop.from) * a.shaftDrop.t / 4) &&
        a.x === doorX(C.ELEVATORS.findIndex((e) => e.service)) && typeof a.shaftDrop.bomb === 'boolean' &&
        s.invasion.patrol?.members.some((m) => m.id === a.shaftDrop.owner)) &&
      (a.blastRagT === undefined || Number.isFinite(a.blastRagT) && a.blastRagT >= 0 && a.blastRagT <= 0.6) &&
      (a.pervConversation === undefined || (a.type === 'perveesaurus' && object(a.pervConversation) &&
        Number.isInteger(a.pervConversation.person) && a.pervConversation.person > 0 && a.pervConversation.person < s.nextId &&
        ['greeting', 'reply', 'answer'].includes(a.pervConversation.stage) &&
        Number.isFinite(a.pervConversation.remaining) && a.pervConversation.remaining > 0 && a.pervConversation.remaining <= 1.5 &&
        PERV_REPLIES.includes(a.pervConversation.reply) && typeof a.pervConversation.slap === 'boolean' &&
        (a.pervConversation.stage !== 'answer' || a.pervConversation.slap))) &&
      Number.isInteger(a.floor) && a.x >= 0 && a.x <= C.WORLD_W &&
      Number.isFinite(a.hp) && a.hp >= 0 && a.hp <= (a.type === 'grumpol' ? 200 : a.type === 'peselosaurus' ? 120 : a.type === 'raperozaurus' ? T.raperozaurusHp : a.type === 'suckodoodler' ? 70 : a.type === 'doodlosaur' ? T.curiousHp : a.type === 'perveesaurus' ? T.perveesaurusHp : T.alienHp) &&
      (a.retaliationT === undefined || Number.isFinite(a.retaliationT) && a.retaliationT >= 0) &&
      ['active', 'ko', 'dead', 'arrested', 'departed', 'hospital'].includes(a.state) && Array.isArray(a.seen) &&
      (a.state !== 'departed' || a.type === 'suckodoodler' && a.cards?.phase === 'pickup' || a.rapLeader !== undefined ||
        a.type === 'peselosaurus' && a.pesel?.phase === 'pickup' || a.type === 'grumpol' && a.grumpol?.phase === 'pickup') &&
      (a.type === 'grumpol' ? object(a.grumpol) &&
        ['canteen', 'eating', 'toilet', 'using', 'return', 'pickup'].includes(a.grumpol.phase) &&
        Number.isFinite(a.grumpol.t) && a.grumpol.t >= 0 && a.grumpol.t <= C.CANTEEN.mealSeconds &&
        Number.isInteger(a.grumpol.toilet) && a.grumpol.toilet >= -1 && a.grumpol.toilet < toiletLocations(s).length &&
        typeof a.grumpol.angry === 'boolean' &&
        (a.grumpol.target === null || Number.isInteger(a.grumpol.target) && s.invasion.patrol?.members.some((m) => m.id === a.grumpol.target)) &&
        Number.isFinite(a.grumpol.shotT) && a.grumpol.shotT >= 0 && a.grumpol.shotT <= 3 &&
        typeof a.grumpol.poo === 'boolean' && typeof a.grumpol.paid === 'boolean' : a.grumpol === undefined) &&
      (a.type === 'peselosaurus' ? object(a.pesel) &&
        ['servers', 'canteen', 'eating', 'toilet', 'using', 'return', 'pickup'].includes(a.pesel.phase) &&
        Number.isInteger(a.pesel.partner) && a.pesel.partner !== a.id &&
        s.invasion.aliens.some((other) => other.id === a.pesel.partner && other.type === 'peselosaurus' && other.pesel?.partner === a.id) &&
        typeof a.pesel.female === 'boolean' &&
        Number.isInteger(a.pesel.server) && a.pesel.server >= 0 && a.pesel.server <= curiousPlaces(s, 'server').length &&
        Number.isInteger(a.pesel.toilet) && a.pesel.toilet >= -1 && a.pesel.toilet < toiletLocations(s).length &&
        Number.isFinite(a.pesel.t) && a.pesel.t >= 0 && a.pesel.t <= 90 &&
        Number.isFinite(a.pesel.quoteT) && a.pesel.quoteT >= 0 && a.pesel.quoteT <= 16 &&
        (a.pesel.paid === undefined || typeof a.pesel.paid === 'boolean') &&
        typeof a.pesel.poo === 'boolean' && typeof a.pesel.rewarded === 'boolean' :
        a.pesel === undefined) &&
      (a.rapLeader === undefined ? a.rap === undefined && a.rapOffset === undefined && a.type !== 'raperozaurus' :
        Number.isInteger(a.rapLeader) && [0, 12, 24].includes(a.rapOffset) &&
        s.invasion.aliens.some((leader) => leader.id === a.rapLeader && leader.type === 'raperozaurus') &&
        (a.type === 'raperozaurus' ? a.rapLeader === a.id && a.rapOffset === 0 && object(a.rap) &&
          ['canteen', 'concert', 'toilet', 'tagging', 'return', 'pickup'].includes(a.rap.phase) &&
          Number.isFinite(a.rap.t) && a.rap.t >= 0 && a.rap.t <= (a.rap.phase === 'pickup' ? 180 : RAP_LINES.length * 3 + 1) &&
          Number.isInteger(a.rap.line) && a.rap.line >= 0 && a.rap.line <= RAP_LINES.length &&
          Number.isInteger(a.rap.toilet) && a.rap.toilet >= -1 && a.rap.toilet < toiletLocations(s).length &&
          (!['toilet', 'tagging', 'return', 'pickup'].includes(a.rap.phase) || a.rap.toilet >= 0) &&
          Number.isFinite(a.rap.shotT) && a.rap.shotT >= 0 && a.rap.shotT <= 3 :
          a.type === 'scoorvol' && a.rap === undefined && a.rapOffset > 0 &&
            (a.rapReady === undefined || a.rapReady === true))) &&
      (a.type !== 'suckodoodler' || (object(a.cards) &&
        ['toilet', 'using', 'canteen', 'cards', 'roof', 'pickup'].includes(a.cards.phase) &&
        Number.isFinite(a.cards.t) && a.cards.t >= 0 && a.cards.t <= 90 &&
        Number.isInteger(a.cards.step) && a.cards.step >= 0 && a.cards.step <= 8 &&
        [0, 1].includes(a.cards.seat) && Number.isInteger(a.cards.partner) && a.cards.partner > 0 &&
        s.invasion.aliens.some((other) => other.id === a.cards.partner && other.type === 'suckodoodler') &&
        Number.isInteger(a.cards.toilet) && a.cards.toilet >= -1 && a.cards.toilet < toiletLocations(s).length)) &&
      (a.type === 'perveesaurus' ? (object(a.hostage) &&
        ['travel', 'wait', 'locked', 'negotiating', 'breach'].includes(a.hostage.phase) &&
        Number.isInteger(a.hostage.toiletIndex) && a.hostage.toiletIndex >= 0 && a.hostage.toiletIndex < toiletLocations(s).length &&
        (a.hostage.lastToilet === undefined || Number.isInteger(a.hostage.lastToilet) &&
          a.hostage.lastToilet >= 0 && a.hostage.lastToilet < toiletLocations(s).length) &&
        Number.isFinite(a.hostage.remaining) && a.hostage.remaining > 0 && a.hostage.remaining <= 300 &&
        typeof a.hostage.attempted === 'boolean' && Array.isArray(a.hostage.hostageIds) &&
        new Set(a.hostage.hostageIds).size === a.hostage.hostageIds.length &&
        a.hostage.hostageIds.every((id) => Number.isInteger(id) &&
          toiletHostages(s, toiletLocations(s)[a.hostage.toiletIndex]).includes(id)) &&
        (a.hostage.phase !== 'wait' || Number.isInteger(a.hostage.lastToilet)) &&
        (!['travel', 'wait'].includes(a.hostage.phase) || !a.hostage.hostageIds.length) &&
        (!['locked', 'negotiating', 'breach'].includes(a.hostage.phase) || (a.state === 'active' &&
          a.floor === toiletLocations(s)[a.hostage.toiletIndex].floor &&
          s.invasion.aliens.filter((other) => other !== a && other.state === 'active' &&
            ['locked', 'negotiating', 'breach'].includes(other.hostage?.phase) &&
            other.hostage.toiletIndex === a.hostage.toiletIndex).length === 0)) &&
        (a.hostage.phase === 'negotiating' ? Number.isFinite(a.hostage.dialogueT) && a.hostage.dialogueT > 0 &&
          a.hostage.dialogueT <= 3 && typeof a.hostage.success === 'boolean' && a.hostage.attempted :
          a.hostage.dialogueT === undefined && a.hostage.success === undefined) &&
        (a.hostage.phase === 'breach' ? Number.isFinite(a.hostage.bombT) && a.hostage.bombT > 0 &&
          a.hostage.bombT <= PATROL_WEAPONS.bomb.fuse && a.hostage.hostageIds.length === 0 :
          a.hostage.bombT === undefined)) : a.hostage === undefined) &&
      (a.type !== 'doodlosaur' || (object(a.curiosity) && CURIOUS_KINDS.includes(a.curiosity.kind) &&
        Number.isInteger(a.curiosity.index) && a.curiosity.index >= 0 &&
        a.curiosity.index < curiousPlaces(s, a.curiosity.kind).length &&
        ['travel', 'inspect', 'sit'].includes(a.curiosity.phase) && Number.isFinite(a.curiosity.t) && a.curiosity.t >= 0)) &&
      (a.dynamite === undefined || (object(a.dynamite) && Number.isFinite(a.dynamite.remaining) &&
        a.dynamite.remaining > 0 && a.dynamite.remaining <= 120 && Number.isInteger(a.dynamite.owner) &&
        s.invasion.patrol?.members.some((m) => m.id === a.dynamite.owner))) &&
      (a.accidentT === undefined || (Number.isFinite(a.accidentT) && a.accidentT >= 0 && a.accidentT <= 1 &&
        ['shock', 'burn', 'bump', 'dirty'].includes(a.accidentKind)));
    const validPatrolMember = (m) => position(m) && validBurnFields(m) && validFireJob(m.fireJob) &&
      (m.foamCharges === undefined || Number.isInteger(m.foamCharges) && m.foamCharges >= 0 && m.foamCharges <= C.ITEMS.extinguisher.uses) &&
      Number.isInteger(m.floor) && ['captain', 'slim', 'fat'].includes(m.rank) &&
      ['active', 'dead', 'reviving'].includes(m.state) && typeof m.autoAttack === 'boolean' &&
      (m.highFiveT === undefined || Number.isFinite(m.highFiveT) && m.highFiveT >= 0 && m.highFiveT <= 0.8) &&
      (m.highFiveFace === undefined || [-1, 1].includes(m.highFiveFace)) &&
      typeof m.selfPreservation === 'boolean' && m.selfPreservation === s.patrolTraining[m.rank] &&
      (m.defenseT === undefined || Number.isFinite(m.defenseT) && m.defenseT >= 0 && m.defenseT <= 3) &&
      (m.defenseTarget === undefined || Number.isInteger(m.defenseTarget) && s.invasion.aliens.some((a) => a.id === m.defenseTarget)) &&
      (m.rollT === undefined || Number.isFinite(m.rollT) && m.rollT >= 0 && m.rollT <= 0.6) &&
      (m.rollCooldown === undefined || Number.isFinite(m.rollCooldown) && m.rollCooldown >= 0 && m.rollCooldown <= 3) &&
      (m.strikeT === undefined || Number.isFinite(m.strikeT) && m.strikeT >= 0 && m.strikeT <= 0.8) &&
      (!['alienKnockout', 'alienBin', 'alienShaft', 'alienShaftBomb'].includes(m.order?.type) ||
        m.state === 'active' && Number.isInteger(m.order.target) &&
        s.invasion.aliens.some((a) => a.id === m.order.target)) &&
      (!(m.order?.type === 'dynamite' && m.order.kind === 'incident') ||
        (m.state === 'active' && Number.isInteger(m.order.target) && m.order.target > 0 && m.order.target < s.nextId &&
          Number.isInteger(m.order.fuse) && m.order.fuse >= 3 && m.order.fuse <= 120 &&
          !s.incidents.some((inc) => inc.id === m.order.target && inc.type !== 'porkhead'))) &&
      (!['npcKnockout', 'npcIntimidate', 'npcShoot'].includes(m.order?.type) ||
        (m.state === 'active' && ['person', 'incident'].includes(m.order.kind) &&
          Number.isInteger(m.order.target) && m.order.target > 0 && m.order.target < s.nextId &&
          (m.order.type !== 'npcIntimidate' || m.rank === 'captain' && m.level >= 3) &&
          (m.order.type !== 'npcShoot' || m.order.kind === 'incident') &&
          (m.order.kind !== 'person' || !s.people.some((p) => p.id === m.order.target && !PATROL_PERSON_KINDS.includes(p.kind))) &&
          (m.order.kind !== 'incident' || !s.incidents.some((inc) => inc.id === m.order.target &&
            (!(DANIEL_SPECIAL_INCIDENTS.includes(inc.type) || ['slimey', 'bastard', 'voss'].includes(inc.type)) || inc.person !== undefined ||
              m.order.type === 'npcShoot' && !Object.hasOwn(SHOOTABLE_NPC_HP, inc.type)))))) &&
      (m.order?.type !== 'execution' || (m.state === 'active' && m.level >= 3 &&
        Number.isInteger(m.order.target) && s.invasion.aliens.some((a) => a.id === m.order.target && aliveAlien(a)) &&
        (m.order.shots === undefined ? m.order.shotTimer === undefined :
          Number.isInteger(m.order.shots) && m.order.shots >= 1 && m.order.shots < 9 &&
          Number.isFinite(m.order.shotTimer) && m.order.shotTimer > 0 && m.order.shotTimer <= T.patrolFireInterval + 1e-7 &&
          s.invasion.aliens.some((a) => a.id === m.order.target && a.heldBy === m.id)))) &&
      (m.state === 'active' ? (m.hp > 0 || m.hp === 0 && m.burnInjury !== undefined) &&
        m.draggedBy === null && m.rescueCarrier === null : m.hp === 0) &&
      (m.draggedBy === null || Number.isInteger(m.draggedBy) && m.draggedBy === m.rescueCarrier) &&
      (m.rescueCarrier === null || Number.isInteger(m.rescueCarrier) &&
        (s.crew.some((c) => c.id === m.rescueCarrier && c.goal?.intent?.type === 'dragPatrol' && c.goal.intent.id === m.id) ||
        s.invasion.patrol.members.some((carrier) => carrier.id === m.rescueCarrier && carrier.state === 'active' &&
          carrier.order?.type === 'drag' && carrier.order.target === m.id))) &&
      (m.blastRagT === undefined || (Number.isFinite(m.blastRagT) && m.blastRagT >= 0 && m.blastRagT <= 0.6)) &&
      Number.isInteger(m.xp) && m.xp >= 0 && m.level === patrolLevel(m.xp) && s.patrolXp[m.rank] === m.xp &&
      Number.isFinite(m.hp) && m.hp >= 0 && m.hp <= m.maxHp && Number.isFinite(m.stamina) && m.stamina >= 0 && m.stamina <= m.maxStamina &&
      m.maxHp === (m.rank === 'captain' ? 200 : 100) + (m.level - 1) * T.patrolLevelBonus && m.maxStamina === m.maxHp &&
      object(m.cooldowns) && Object.entries(PATROL_WEAPONS).every(([key, weapon]) =>
        Number.isFinite(m.cooldowns[key]) && m.cooldowns[key] >= 0 && m.cooldowns[key] <= weapon.cooldown);
    const validExplosive = (charge) => position(charge) && ['grenade', 'bomb', 'mine', 'dynamite'].includes(charge.type) &&
      (charge.motion === undefined || (['grenade', 'bomb'].includes(charge.type) && object(charge.motion) &&
        Number.isFinite(charge.motion.fromX) && charge.motion.fromX >= 0 && charge.motion.fromX <= C.WORLD_W &&
        charge.motion.duration === PATROL_WEAPONS[charge.type].deploySeconds &&
        Number.isFinite(charge.motion.elapsed) && charge.motion.elapsed >= 0 &&
        charge.motion.elapsed <= charge.motion.duration + 0.25)) &&
      (charge.pickupChecked === undefined || charge.type === 'grenade' && typeof charge.pickupChecked === 'boolean') &&
      (charge.carrier === undefined || (charge.type === 'grenade' && charge.pickupChecked === true &&
        Number.isInteger(charge.carrier) && s.invasion.aliens.some((a) => a.id === charge.carrier))) &&
      Number.isInteger(charge.id) && charge.id > 0 && charge.id < s.nextId && Number.isInteger(charge.floor) &&
      charge.x >= 0 && charge.x <= C.WORLD_W && Number.isFinite(charge.remaining) && charge.remaining > 0 &&
      charge.remaining <= (charge.type === 'dynamite' ? 120 : PATROL_WEAPONS[charge.type].fuse) && Number.isInteger(charge.owner) &&
      s.invasion.patrol?.members.some((m) => m.id === charge.owner) && typeof charge.armed === 'boolean' &&
      (charge.target === undefined || (charge.type === 'dynamite' && Number.isInteger(charge.target) &&
        charge.target > 0 && charge.target < s.nextId && !s.incidents.some((inc) => inc.id === charge.target &&
          inc.type !== 'porkhead' && !(inc.type === 'corpse' && inc.victim === C.INCIDENTS.porkhead.name)))) &&
      Number.isFinite(charge.sniffT) && charge.sniffT >= 0 && charge.sniffT < 3;
    const validAmbulance = () => {
      const a = s.spaceAmbulance;
      if (!object(a) || !['idle', 'arriving', 'treating'].includes(a.phase) || !Array.isArray(a.queue) ||
          new Set(a.queue).size !== a.queue.length || !Number.isFinite(a.timer) || a.timer < 0 ||
          !Number.isInteger(a.quoteIndex) || a.quoteIndex < -1 || a.quoteIndex > 5 ||
          (a.quoteIndex === -1 ? a.quote !== null : a.quote !== AMBULANCE_QUOTES[a.quoteIndex])) return false;
      const members = s.invasion?.patrol?.members || [];
      if (members.some((m) => m.state === 'reviving' && (a.phase !== 'treating' || a.patientId !== m.id))) return false;
      const reservations = members.filter((m) => m.rescueCarrier !== null).map((m) => m.rescueCarrier);
      if (new Set(reservations).size !== reservations.length) return false;
      if (!a.queue.every((id) => members.some((m) => m.id === id && m.state === 'dead' && m.rescueCarrier === null &&
          m.floor === -1 && m.x === C.LITTER_LIFT_X))) return false;
      if (a.phase === 'idle') return a.patientId === null && a.timer === 0 && a.quoteIndex === -1;
      const patient = members.find((m) => m.id === a.patientId);
      return !!patient && !a.queue.includes(a.patientId) && patient.rescueCarrier === null &&
        patient.floor === -1 && patient.x === C.LITTER_LIFT_X &&
        (a.phase === 'arriving' ? patient.state === 'dead' && a.timer < T.spaceAmbulanceArrival && a.quoteIndex === -1 :
          patient.state === 'reviving' && a.timer < T.spaceAmbulanceTreatment &&
          a.quoteIndex === Math.min(5, Math.floor(a.timer / (T.spaceAmbulanceTreatment / 6))));
    };
    const validBodySnatches = () => {
      if (!Array.isArray(s.bodySnatches) || !Array.isArray(s.people) || !Array.isArray(s.crew) || !Array.isArray(s.responders) ||
          !Array.isArray(s.incidents) || !Array.isArray(s.elevators) || !Array.isArray(s.cryingChildren) || !object(s.upgrades)) return false;
      if (s.bodySnatches.length && !s.upgrades.bodySnatch) return false;
      const carriers = new Set(), targets = new Set();
      for (const job of s.bodySnatches) {
        if (!object(job) || !['person', 'crew', 'responder', 'children', 'incident', 'alien', 'patrol'].includes(job.kind) ||
            !Number.isInteger(job.target) || !Number.isInteger(job.carrier) || job.target === job.carrier ||
            !Number.isInteger(job.floor) || job.floor < (job.kind === 'children' ? 0 : C.MIN_FLOOR) || job.floor >= C.FLOORS ||
            !Number.isFinite(job.x) || job.x < 6 || job.x > C.WORLD_W - 6 ||
            !['pickup', 'carrying'].includes(job.stage) || carriers.has(job.carrier) ||
            targets.has(job.kind + ':' + job.target)) return false;
        const crew = s.crew.find((c) => c.id === job.carrier);
        const soldier = patrolMember(s, job.carrier);
        const intent = crew ? crew.goal?.intent : soldier?.order;
        if (!bodySnatchTarget(s, job.kind, job.target) || !intent || intent.type !== 'bodySnatch' ||
            intent.kind !== job.kind || (crew ? intent.id : intent.target) !== job.target) return false;
        carriers.add(job.carrier);
        targets.add(job.kind + ':' + job.target);
      }
      return s.crew.every((c) => c.goal?.intent?.type !== 'bodySnatch' || carriers.has(c.id)) &&
        (s.invasion?.patrol?.members || []).every((m) => m.order?.type !== 'bodySnatch' || carriers.has(m.id));
    };
    if (!object(s) || (s.canteenSeatingVersion !== undefined && s.canteenSeatingVersion !== 1) ||
        (s.version !== 2 && s.version !== 3) || !validAmbulance() ||
        !validBodySnatches() ||
        !object(s.achievements) || !object(s.achievements.unlocked) ||
        typeof s.achievements.upgradesIndexed !== 'boolean' || typeof s.achievements.collectionIndexed !== 'boolean' ||
        !Object.entries(s.achievements.unlocked).every(([id, value]) => Object.prototype.hasOwnProperty.call(ACHIEVEMENT_BY_ID, id) && value === true) ||
        !Number.isInteger(s.achievements.toilets) || s.achievements.toilets < 0 || s.achievements.toilets > 10 ||
        !Number.isInteger(s.achievements.presents) || s.achievements.presents < 0 || s.achievements.presents > 50 ||
        typeof s.scorecarderSpawned !== 'boolean' ||
        typeof s.engineOverrideActive !== 'boolean' || (s.engineOverrideActive && (!s.upgrades || !s.upgrades.engineRoom || !s.upgrades.engineOverride1)) ||
        !Number.isInteger(s.loversDay) || s.loversDay < 0 || s.loversDay > s.day ||
        (s.lovers !== null && (!object(s.lovers) || !Array.isArray(s.lovers.ids) || s.lovers.ids.length !== 2 ||
          !s.lovers.ids.every(Number.isInteger) || s.lovers.ids[0] === s.lovers.ids[1] ||
          !['seeking', 'riding', 'celebrating'].includes(s.lovers.phase) ||
          !Number.isFinite(s.lovers.age) || s.lovers.age < 0 || s.lovers.age >= T.loversWaitSeconds ||
          (s.loversDay === 0 && s.lovers.relief !== true) || (s.lovers.relief !== undefined && s.lovers.relief !== true) ||
          !Array.isArray(s.people) ||
          !s.lovers.ids.every((id) => s.people.some((p) => object(p) && p.id === id && p.kind === 'regular')) ||
          (s.lovers.lift !== null && !C.ELEVATORS.some((e) => e.id === s.lovers.lift && !e.service && e.floors.includes(0))) ||
          (s.lovers.phase !== 'seeking' && (!Number.isInteger(s.lovers.destination) ||
            s.lovers.destination < 2 || !Array.isArray(s.elevators) || !s.elevators.some((e) =>
              object(e) && e.id === s.lovers.lift && Array.isArray(e.floors) && e.floors.includes(s.lovers.destination) &&
              (s.lovers.phase !== 'celebrating' || (e.dateT > 0 && e.pos === s.lovers.destination)) &&
              Array.isArray(e.riders) && e.riders.length === 2 && s.lovers.ids.every((id) => e.riders.includes(id))))))) ||
        (Array.isArray(s.elevators) && s.elevators.some((e) => object(e) && e.dateT > 0 &&
          (!s.lovers || s.lovers.lift !== e.id || s.lovers.phase !== 'celebrating'))) ||
        typeof s.towerEncounterTriggered !== 'boolean' ||
        typeof s.alienInvasionTriggered !== 'boolean' ||
        (s.grumpolBeforeInvasion !== undefined && s.grumpolBeforeInvasion !== true) ||
        typeof s.curiousBusTriggered !== 'boolean' ||
        !Number.isInteger(s.alienWaveMilestone) || s.alienWaveMilestone < 0 ||
        s.alienWaveMilestone > Math.floor((s.shp + s.divineShpOffset) / T.alienWaveMilestone) ||
        !Number.isInteger(s.curiousWaveMilestone) || s.curiousWaveMilestone < 0 ||
        !Number.isInteger(s.macaoWaveMilestone) || s.macaoWaveMilestone < 0 ||
        s.macaoWaveMilestone > Math.floor((s.shp + s.divineShpOffset) / 7777) ||
        s.curiousWaveMilestone > Math.floor((s.shp + s.divineShpOffset) / T.curiousWaveMilestone) ||
        !object(s.patrolXp) || !['captain', 'slim', 'fat'].every((rank) => Number.isInteger(s.patrolXp[rank]) && s.patrolXp[rank] >= 0) ||
        !object(s.patrolTraining) || !['captain', 'slim', 'fat'].every((rank) => typeof s.patrolTraining[rank] === 'boolean') ||
        (s.invasion !== null && (!object(s.invasion) || !s.alienInvasionTriggered || !Array.isArray(s.invasion.aliens) ||
          s.invasion.aliens.length < 1 && !(s.invasion.bossOnly === true && s.slimeyTriggered) ||
          !numbers(s.invasion, ['t', 'shipT']) || s.invasion.t < 0 || s.invasion.shipT < 0 ||
          !['saucer', 'bus', 'macaoRocket', 'rapRocket', 'peselRocket', 'grumpolRocket'].includes(s.invasion.shipKind) || !Array.isArray(s.invasion.explosives) ||
          !s.invasion.explosives.every(validExplosive) ||
          new Set(s.invasion.explosives.map((charge) => charge.id)).size !== s.invasion.explosives.length ||
          (s.invasion.police !== undefined && s.invasion.police !== null && (!object(s.invasion.police) ||
            !Array.isArray(s.invasion.police.officers) || !['arriving', 'hunt'].includes(s.invasion.police.phase) ||
            !s.invasion.police.officers.every((o) => object(o) && Number.isInteger(o.floor) && Number.isFinite(o.x) && Number.isFinite(o.hp)))) ||
          !['landing', 'spread', 'party', 'argue', 'brawl', 'loot', 'roam', 'done'].includes(s.invasion.phase) ||
          !s.invasion.aliens.every(validAlien) ||
          new Set(s.invasion.aliens.map((a) => a.id)).size !== s.invasion.aliens.length ||
          (s.invasion.patrol !== null && (!object(s.invasion.patrol) || !Array.isArray(s.invasion.patrol.members) ||
            typeof s.invasion.patrol.retreat !== 'boolean' || (s.invasion.patrol.retreat && !['leaving', 'takeoff', 'gone'].includes(s.invasion.patrol.phase)) ||
            (s.invasion.patrol.recallLanding !== undefined && (typeof s.invasion.patrol.recallLanding !== 'boolean' ||
              (s.invasion.patrol.recallLanding && s.invasion.patrol.phase !== 'landing'))) ||
            !Number.isFinite(s.invasion.patrol.t) || s.invasion.patrol.t < 0 ||
            s.invasion.patrol.members.length !== 3 || !['landing', 'deploy', 'hunt', 'leaving', 'takeoff', 'gone'].includes(s.invasion.patrol.phase) ||
            !s.invasion.patrol.members.every(validPatrolMember))))) ||
        (s.towerEncounter !== null && (!numbers(s.towerEncounter, ['elapsed', 'engineer', 'saboteur', 'shots']) ||
          !s.towerEncounterTriggered || s.day < 5 || s.towerEncounter.elapsed < 0 || s.towerEncounter.elapsed > 52 ||
          (s.towerEncounter.timeline !== undefined && s.towerEncounter.timeline !== 2) ||
          !Number.isInteger(s.towerEncounter.engineer) || !Number.isInteger(s.towerEncounter.saboteur) ||
          !Number.isInteger(s.towerEncounter.shots) || s.towerEncounter.shots < 0 || s.towerEncounter.shots > 10 ||
          (s.towerEncounter.outcome !== undefined &&
            (!['ghost', 'completed'].includes(s.towerEncounter.outcome) ||
              !numbers(s.towerEncounter, ['exitElapsed', 'exitFloor']) ||
              s.towerEncounter.exitElapsed < 0 || s.towerEncounter.exitElapsed > 100 ||
              !Number.isInteger(s.towerEncounter.exitFloor) || s.towerEncounter.exitFloor < 0 || s.towerEncounter.exitFloor >= C.FLOORS)) ||
          !Array.isArray(s.incidents) ||
          !s.incidents.some((inc) => inc.id === s.towerEncounter.engineer && inc.type === 'towerEngineer') ||
          !s.incidents.some((inc) => inc.id === s.towerEncounter.saboteur &&
            (s.towerEncounter.outcome ? inc.type === 'corpse' && inc.sceneVictim : inc.type === 'towerSaboteur')))) ||
        (Array.isArray(s.incidents) && s.incidents.some((inc) => TOWER_ACTORS.includes(inc.type) &&
          (!s.towerEncounter || ![s.towerEncounter.engineer, s.towerEncounter.saboteur].includes(inc.id)))) ||
        typeof s.harassersSpawned !== 'boolean' ||
        (s.bullySchedule !== null && (!object(s.bullySchedule) || !Number.isInteger(s.bullySchedule.day) ||
          s.bullySchedule.day < 2 || s.bullySchedule.day > s.day || s.bullySchedule.day % 2 !== 0 ||
          !Number.isInteger(s.bullySchedule.arrival) || s.bullySchedule.arrival < 0 || s.bullySchedule.arrival > 180 ||
          !Number.isInteger(s.bullySchedule.departure) || s.bullySchedule.departure < 480 || s.bullySchedule.departure > 780 ||
          !Array.isArray(s.bullySchedule.visitors) || !s.bullySchedule.visitors.length ||
          s.bullySchedule.visitors.length > 2 || s.bullySchedule.visitors.some((type) => !BULLY_PAIR.includes(type)) ||
          new Set(s.bullySchedule.visitors).size !== s.bullySchedule.visitors.length ||
          typeof s.bullySchedule.arrived !== 'boolean')) ||
        !Number.isInteger(s.divineResetDay) || s.divineResetDay < 0 || s.divineResetDay > s.day ||
        !Number.isInteger(s.cleaningCallDay) || s.cleaningCallDay < 0 || s.cleaningCallDay > s.day ||
        !Number.isInteger(s.elevatorServiceCallDay) || s.elevatorServiceCallDay < 0 || s.elevatorServiceCallDay > s.day ||
        !Number.isInteger(s.elevatorServiceCrewCallDay) || s.elevatorServiceCrewCallDay < 0 || s.elevatorServiceCrewCallDay > s.day ||
        !object(s.joyConversion) || !numbers(s.joyConversion, ['remaining', 'tick', 'usedDay']) ||
        s.joyConversion.remaining < 0 || s.joyConversion.remaining > 600 ||
        s.joyConversion.tick < 0 || s.joyConversion.tick >= 1 ||
        (s.joyConversion.remaining === 0 && s.joyConversion.tick !== 0) ||
        !Number.isInteger(s.joyConversion.usedDay) || s.joyConversion.usedDay < 0 || s.joyConversion.usedDay > s.day ||
        (s.joyConversion.usedDay > 0 && !s.upgrades.joyConverter) ||
        (s.joyConversion.remaining > 0 && s.joyConversion.usedDay === 0) ||
        !Number.isFinite(s.divineShpOffset) || s.divineShpOffset < 0 ||
        typeof s.dogInvasionSpawned !== 'boolean' || (s.dogInvasionSpawned && s.shp + s.divineShpOffset < 2000) ||
        typeof s.birdInvasionSpawned !== 'boolean' || (s.birdInvasionSpawned && s.shp + s.divineShpOffset < T.birdInvasionShp) ||
        !object(s.inspirationUsed) || Object.entries(s.inspirationUsed).some(([key, day]) =>
          !['inspiration1', 'inspiration2', 'inspiration3', 'inspiration4'].includes(key) ||
          !s.upgrades[key] || !Number.isInteger(day) || day < 1 || day > s.day) ||
        !Number.isInteger(s.holidayRollDay) || s.holidayRollDay < 0 || s.holidayRollDay > s.day ||
        !Number.isInteger(s.porkArrivalDay) || s.porkArrivalDay < 0 || s.porkArrivalDay > s.day ||
        !Number.isInteger(s.porkLunchDay) || s.porkLunchDay < 0 || s.porkLunchDay > s.day ||
        s.pooPotionShopVersion !== 1 || s.upgrades?.pooPotion && !s.upgrades.canteenConnection ||
        (Array.isArray(s.incidents) && HOLIDAY_TYPES.some((type) => s.incidents.filter((inc) => inc?.type === type).length > 1)) ||
        !Array.isArray(s.cashTips) || s.cashTips.length > T.tipMax ||
        !s.cashTips.every((tip) => position(tip) && Number.isInteger(tip.floor) && tip.floor >= 0 && tip.floor < C.FLOORS &&
          tip.x >= 0 && tip.x <= C.WORLD_W && Number.isInteger(tip.id) && tip.id > 0 && tip.id < s.nextId &&
          Number.isInteger(tip.money) && tip.money >= 10 && tip.money <= 50 &&
          Number.isFinite(tip.age) && tip.age >= 0 && tip.age < T.tipSeconds) ||
        new Set(s.cashTips.map((tip) => tip.id)).size !== s.cashTips.length ||
        !Array.isArray(s.celebrityBags) || s.celebrityBags.length > T.celebrityBagMax ||
        !s.celebrityBags.every((bag) => position(bag) && Number.isInteger(bag.floor) && bag.floor >= 0 && bag.floor < C.FLOORS &&
          bag.x >= 0 && bag.x <= C.WORLD_W && Number.isInteger(bag.id) && bag.id > 0 && bag.id < s.nextId &&
          Number.isFinite(bag.age) && bag.age >= 0 && bag.age < T.celebrityBagSeconds) ||
        new Set(s.celebrityBags.map((bag) => bag.id)).size !== s.celebrityBags.length ||
        !Array.isArray(s.reindeerGifts) ||
        !s.reindeerGifts.every((gift) => position(gift) && Number.isInteger(gift.floor) && gift.floor >= 0 &&
          gift.x >= 0 && gift.x <= C.WORLD_W && Number.isInteger(gift.id) && gift.id > 0 && gift.id < s.nextId &&
          Number.isInteger(gift.money) && gift.money >= 10 && gift.money <= 100 &&
          (gift.source === undefined || ['santa', 'recovered'].includes(gift.source))) ||
        new Set(s.reindeerGifts.map((gift) => gift.id)).size !== s.reindeerGifts.length ||
        (Array.isArray(s.people) && Array.isArray(s.crew) && Array.isArray(s.incidents) && Array.isArray(s.responders) &&
          s.reindeerGifts.some((gift) => [...s.people, ...s.crew, ...s.incidents, ...s.responders].some((a) => a?.id === gift.id))) ||
        !Array.isArray(s.cryingChildren) ||
        new Set(s.cryingChildren.filter((children) => children?.koId !== undefined).map((children) => children.koId)).size !==
          s.cryingChildren.filter((children) => children?.koId !== undefined).length ||
        (Array.isArray(s.people) && Array.isArray(s.crew) && Array.isArray(s.incidents) && Array.isArray(s.responders) &&
          s.cryingChildren.some((children) => children?.koId !== undefined &&
            [...s.people, ...s.crew, ...s.incidents, ...s.responders, ...s.reindeerGifts].some((a) => a?.id === children.koId))) ||
        !s.cryingChildren.every((children) => position(children) && Number.isInteger(children.floor) &&
          children.floor >= 0 && children.floor < C.FLOORS &&
          validSlip(children) &&
          (children.childStains === undefined || (Array.isArray(children.childStains) && children.childStains.length === 2 &&
            children.childStains.some((stains) => stains !== null) &&
            children.childStains.every((stains) => stains === null || (stains !== undefined && validStains(stains))))) &&
          (children.childStainContacts === undefined ||
            (Array.isArray(children.childStainContacts) && children.childStainContacts.length === 2 &&
              children.childStainContacts.every((contacts) => contacts === null || validStainContactList(contacts)))) &&
          children.x >= 0 && children.x < C.WORLD_W && Number.isFinite(children.remaining) &&
          children.remaining > 0 && children.remaining <= T.childrenCrySeconds &&
          Number.isFinite(children.shpT) && children.shpT >= 0 && children.shpT < 5 &&
          ['crying', 'chasing', 'scuffling', 'knockedOut'].includes(children.state) &&
          (children.state === 'knockedOut' ?
            Number.isInteger(children.koId) && children.koId > 0 && children.koId < s.nextId &&
            Number.isFinite(children.knockoutT) && children.knockoutT > 0 && children.knockoutT <= T.danielKnockoutSeconds :
            children.koId === undefined && children.knockoutT === undefined) &&
          (children.state === 'scuffling' ?
            Number.isFinite(children.scuffleT) && children.scuffleT > 0 && children.scuffleT <= T.childrenScuffleSeconds &&
            Number.isInteger(children.scuffleGrinch) && children.scuffleGrinch > 0 && children.scuffleGrinch < s.nextId &&
            typeof children.scuffleWin === 'boolean' && children.stairsDir === 0 :
            children.scuffleT === undefined && children.scuffleGrinch === undefined && children.scuffleWin === undefined) &&
          Number.isFinite(children.stairsT) && children.stairsT >= 0 && children.stairsT < T.stairsSecondsPerFloor &&
          [-1, 0, 1].includes(children.stairsDir) &&
          (children.stairsDir !== 0 || children.stairsT === 0) &&
          children.floor + children.stairsDir >= 0 && children.floor + children.stairsDir < C.FLOORS) ||
        !Number.isInteger(s.poisoningMilestone) || s.poisoningMilestone < 0 || s.poisoningMilestone > Math.floor((s.shp + s.divineShpOffset) / 500) ||
        s.milestoneRulesV2 !== true ||
        !Number.isInteger(s.danielMilestone) || s.danielMilestone < 0 || s.danielMilestone > Math.floor((s.shp + s.divineShpOffset) / 700) ||
        !Number.isInteger(s.marauderMilestone) || s.marauderMilestone < 0 || s.marauderMilestone > Math.floor((s.shp + s.divineShpOffset) / T.marauderMilestone) ||
        !Number.isInteger(s.streetVisitorMilestone) || s.streetVisitorMilestone < 0 ||
        s.streetVisitorMilestone > Math.floor((s.shp + s.divineShpOffset) / 500) ||
        (Array.isArray(s.incidents) && s.incidents.filter((inc) => inc?.type === 'scumbag').length > T.scumbagGroupMax) ||
        (Array.isArray(s.incidents) && s.incidents.filter((inc) => inc?.type === 'daniel').length > 1) ||
        typeof s.fireLockdown !== 'boolean' || typeof s.emergencyLightsActive !== 'boolean' ||
        (s.emergencyLightsActive && !s.fireLockdown) || !Number.isInteger(s.sprinklerDay) || s.sprinklerDay < 0 || s.sprinklerDay > s.day ||
        !Number.isFinite(s.sprayT) || s.sprayT < 0 || s.sprayT > T.fireSpraySeconds ||
        !Array.isArray(s.fireExtinguishers) || s.fireExtinguishers.length !== C.FIRE_EXTINGUISHERS.length ||
        !s.fireExtinguishers.every((cabinet, i) => position(cabinet) && cabinet.floor === C.FIRE_EXTINGUISHERS[i].floor &&
          cabinet.x === C.FIRE_EXTINGUISHERS[i].x && (cabinet.stock === 0 || cabinet.stock === 1)) ||
        !['casual', 'normal', 'hard', 'hardcore'].includes(s.difficulty) ||
        !numbers(s, ['seed', 'day', 'minutes', 'money', 'joyTotal', 'shp', 'combo', 'superBar', 'superT', 'superBoostT', 'shpBurstT', 'restT', 'idleT', 'comboCoolT', 'nextId', 'blackout', 'spawnAcc']) ||
        s.superBoostT < 0 || s.superBoostT > 60 || s.shpBurstT < 0 || s.shpBurstT > 5 ||
        !Number.isInteger(s.day) || s.day < 1 || s.day > T.lastDay ||
        (s.disruptorAttemptDay !== undefined && (!Number.isInteger(s.disruptorAttemptDay) || s.disruptorAttemptDay < 0 || s.disruptorAttemptDay > s.day)) ||
        !numbers(s.stats, ['delivered', 'resolved', 'deliveredDay', 'joyDay', 'moneyDay', 'incidentsDay', 'shpDay', 'bestCombo']) ||
        !Array.isArray(s.showers) || s.showers.length > C.SHOWER.floors.length ||
        new Set(s.showers.map((shower) => shower?.floor)).size !== s.showers.length ||
        !s.showers.every((shower) => object(shower) && C.SHOWER.floors.includes(shower.floor) &&
          s.upgrades?.['shower' + shower.floor] === true && object(shower.dirt) &&
          Object.keys(shower.dirt).every((key) => ['pee', 'vomit', 'poo'].includes(key) && shower.dirt[key] === true)) ||
        C.SHOWER.floors.some((floor) => s.upgrades?.['shower' + floor] &&
          !s.showers.some((shower) => shower.floor === floor) &&
          !(s.construction?.type === 'shower' && s.construction.floor === floor && s.construction.phase !== 'done')) ||
        !Array.isArray(s.elevators) || s.elevators.length !== C.ELEVATORS.length || !s.elevators.every(validElevator) || !validConstruction(s.construction) ||
        !Array.isArray(s.crew) || !s.crew.length || !s.crew.every(validCrew) ||
        !validStaff ||
        !Array.isArray(s.people) || !s.people.every(validPerson) ||
        new Set(s.people.filter((p) => p.staffId).map((p) => p.staffId)).size !== s.people.filter((p) => p.staffId).length ||
        !Array.isArray(s.furniture) || s.furniture.length !== C.FURNITURE.length ||
        !s.furniture.every((f, index) => position(f) && f.floor === C.FURNITURE[index].floor &&
          f.homeX === C.FURNITURE[index].x && f.kind === C.FURNITURE[index].kind && f.x >= 16 && f.x <= C.WORLD_W - 8 &&
          typeof f.spent === 'boolean' && (f.spent || (f.flight === null && f.x === f.homeX)) &&
          typeof f.stolen === 'boolean' && (!f.stolen || f.kind === 'present' && f.flight === null) &&
          (f.flight === null || f.spent) &&
          (f.flight === null || (numbers(f.flight, ['from', 'to', 'elapsed', 'tick']) &&
            f.flight.from >= 16 && f.flight.from <= C.WORLD_W - 8 && f.flight.to >= 16 && f.flight.to <= C.WORLD_W - 8 &&
            f.flight.elapsed >= 0 && f.flight.elapsed < T.furnitureFlightSeconds &&
            Number.isInteger(f.flight.tick) && f.flight.tick === Math.floor(f.flight.elapsed + 1e-7) &&
            Math.abs(f.x - (f.flight.from + (f.flight.to - f.flight.from) * f.flight.elapsed / T.furnitureFlightSeconds)) < 1e-6))) ||
        toiletLocations(s).some((spot) => toiletOccupancy(s, spot.floor) > C.WC.capacity ||
          s.incidents.filter((inc) => inc?.kind === 'dirty toilet' && inc.floor === spot.floor).length > 1) ||
        s.people.some((p) => ['loverWalk', 'loverWait'].includes(p.state) &&
          (!s.lovers || s.lovers.phase !== 'seeking' || !s.lovers.ids.includes(p.id) || p.floor !== 0)) ||
        !Array.isArray(s.incidents) || !s.incidents.every(validIncident) ||
        s.incidents.filter((inc) => inc.type === 'lightsout').length > 1 ||
        (s.roofStrike !== undefined && s.roofStrike !== null && (!numbers(s.roofStrike, ['x', 'age', 'day']) ||
          !known(C.ROOF_EVENTS, s.roofStrike.kind) || s.roofStrike.x < 60 || s.roofStrike.x > 340 ||
          s.roofStrike.age < 0 || s.roofStrike.age > 8 || !Number.isInteger(s.roofStrike.day) ||
          s.roofStrike.day < T.roofStrikeShift || s.roofStrike.day > s.day)) ||
        (s.roofScars !== undefined && (!Array.isArray(s.roofScars) || s.roofScars.length > T.lastDay - T.roofStrikeShift + 1 ||
          (s.roofScars.length > 0 && s.day < T.roofStrikeShift) ||
          !s.roofScars.every((scar) => object(scar) && known(C.ROOF_EVENTS, scar.kind) &&
            Number.isFinite(scar.x) && scar.x >= 60 && scar.x <= 340))) ||
        s.people.some((p) => p.state === 'injured' && !s.incidents.some((inc) => inc.id === p.injury &&
          inc.type === 'injury' && inc.personVictim === p.id)) ||
        s.incidents.some((inc) => inc.personVictim !== undefined && !s.people.some((p) =>
          p.id === inc.personVictim && p.state === 'injured' && p.injury === inc.id)) ||
        s.people.some((p) => p.kind === 'drugvisitor' && ((s.day < 11 && p.milestoneVisit !== true) || (!p.abandoned && p.state !== 'injured' &&
          !s.incidents.some((inc) => inc.type === 'drugvisitor' && inc.person === p.id)))) ||
        s.incidents.some((inc) => inc.type === 'drugvisitor' && !s.people.some((p) => p.id === inc.person &&
          p.kind === 'drugvisitor' && (p.state === 'injured' || p.state === 'knockedOut' || (inc.mode === 'sitting' ? p.state === 'sitting' :
            inc.mode === 'seeking' ? p.state === 'visitorSpot' : ['walkIn', 'waiting', 'walkOut', 'riding', 'trapped', 'escorted'].includes(p.state))))) ||
        s.crew.some((c) => c.state === 'dead' && !s.incidents.some((inc) => inc.type === 'corpse' && inc.crewVictim === c.id) &&
          !s.elevators.some((e) => e.broken && e.riders.includes(c.id) && s.incidents.some((inc) => inc.type === 'trapped' && inc.elev === e.id))) ||
        s.incidents.some((inc) => inc.type === 'corpse' && !inc.sceneVictim && !s.crew.some((c) => c.id === inc.crewVictim && c.state === 'dead')) ||
        s.people.some((p) => p.frozenBy && (!['waiting', 'walkIn', 'walkOut'].includes(p.state) ||
          !s.incidents.some((inc) => inc.id === p.frozenBy && inc.type === 'ghost' && inc.basement))) ||
        !Array.isArray(s.responders) || !s.responders.every(validResponder) ||
        !s.people.every(validEscort) || !s.incidents.every(validEscort) ||
        !Array.isArray(s.dispensers) || s.dispensers.length !== C.DISPENSER_FLOORS.length || !s.dispensers.every(validDispenser) ||
        !Array.isArray(s.coffeeMachines) || s.coffeeMachines.length !== C.COFFEE_MACHINES.length || !s.coffeeMachines.every(validCoffeeMachine) ||
        !Array.isArray(s.bins) || s.bins.length !== C.FLOORS - C.MIN_FLOOR ||
        !s.bins.every((bin, i) => position(bin) && bin.floor === i + C.MIN_FLOOR && bin.x === C.BIN_X &&
          Number.isInteger(bin.fill) && bin.fill >= 0 && bin.fill <= C.BIN_CAPACITY && typeof bin.dirty === 'boolean' &&
          (bin.porkBag === undefined || bin.porkBag === true && bin.fill > 0) &&
          (bin.porkPooed === undefined || bin.porkPooed === true && bin.porkBag === true) &&
          (bin.stinkT === undefined || Number.isFinite(bin.stinkT) && bin.stinkT > 0 && bin.stinkT <= 30)) ||
        !object(s.waste) || !['idle', 'disembarking', 'descending', 'arriving', 'collecting', 'ascending'].includes(s.waste.phase) ||
        !Number.isInteger(s.waste.bags) || s.waste.bags < 0 ||
        !Number.isInteger(s.waste.queued) || s.waste.queued < 0 ||
        (s.waste.phase === 'disembarking' ? (!Number.isInteger(s.waste.exitCrew) ||
          !s.crew.some((c) => c.id === s.waste.exitCrew && c.role === 'janitor')) : s.waste.exitCrew !== undefined) ||
        (s.waste.operatorMissing !== undefined &&
          (s.waste.operatorMissing !== true || s.waste.phase !== 'disembarking')) ||
        (s.waste.porkBags !== undefined && (!Number.isInteger(s.waste.porkBags) || s.waste.porkBags < 0 || s.waste.porkBags > s.waste.bags)) ||
        (s.waste.porkQueued !== undefined && (!Number.isInteger(s.waste.porkQueued) || s.waste.porkQueued < 0 || s.waste.porkQueued > s.waste.queued)) ||
        !Number.isFinite(s.waste.progress) || s.waste.progress < 0 ||
        s.waste.progress >= (s.waste.phase === 'collecting' ? C.WASTE_BAG_SECONDS * Math.max(1, s.waste.bags) :
          s.waste.phase === 'disembarking' ? 1.5 : s.waste.phase === 'idle' ? 1 : 5) ||
        (s.waste.phase === 'idle' && s.waste.progress !== 0) ||
        (s.waste.phase === 'idle' && s.waste.queued !== 0) ||
        !Array.isArray(s.usedNames) || !s.usedNames.every((name) => typeof name === 'string') || !object(s.upgrades) ||
        (s.upgrades.patrolMartialArts !== undefined && typeof s.upgrades.patrolMartialArts !== 'boolean') ||
        typeof s.won !== 'boolean' || typeof s.dayEnded !== 'boolean' ||
        (s.over !== null && (!object(s.over) || typeof s.over.text !== 'string' || typeof s.over.clock !== 'string' ||
          !Number.isFinite(s.over.day) || (s.over.location !== undefined &&
            (!numbers(s.over.location, ['x', 'floor']) || s.over.location.floor < C.MIN_FLOOR - 2 || s.over.location.floor >= C.FLOORS)))) ||
        ((s.dayEnded || s.won) && !numbers(s.summary, ['day', 'delivered', 'joy', 'money', 'shp', 'bonus']))) {
      throw new Error('Invalid or incompatible save file');
    }
    const seating = canteenDiners(s).filter((actor) => actor.canteenSeat).map((actor) => actor.canteenSeat);
    const seats = seating.filter((visit) => visit.seat !== null).map((visit) => visit.seat);
    if (new Set(seats).size !== seats.length ||
        new Set(seating.map((visit) => visit.order)).size !== seating.length) {
      throw new Error('Invalid or incompatible save file');
    }
    if (s.version === 2) {
      s.crew.forEach((c) => {
        if (c.state === 'sleeping') {
          c.floor = C.STAFF_QUARTERS_FLOOR;
          c.x = C.STAFF_QUARTERS_X;
        } else if (c.exhausted) {
          c.goal.floor = C.STAFF_QUARTERS_FLOOR;
          c.goal.x = C.STAFF_QUARTERS_X;
          if (c.state === 'waitLift') {
            c.state = 'idle';
            c.liftFloor = null;
          }
          if (c.state === 'idle' || c.state === 'walk') routeCrew(s, c);
        }
      });
      s.version = 3;
    }
    if (s.roofStrike === undefined) s.roofStrike = null;
    if (s.roofScars === undefined) s.roofScars = [];
    if (s.roofScars.length && !s.incidents.some((inc) => inc.type === 'roofdamage')) {
      addIncident(s, 'roofdamage', C.FLOORS - 1, s.roofScars[s.roofScars.length - 1].x);
    }
    const limit = durabilityCap(s);
    s.elevators.forEach((e) => C.PARTS.forEach((part) => { e.parts[part] = Math.min(limit, e.parts[part]); }));
    s.crew.forEach((c) => {
      const activeIncident = (id) => s.incidents.some((inc) => inc.id === id && !(inc.type === 'injury' && inc.stabilized));
      if (typeof c.task === 'number' && !activeIncident(c.task)) c.task = null;
      if (c.follow && !activeIncident(c.follow)) c.follow = null;
      if (typeof c.task === 'string') {
        const [type, id] = c.task.split(':');
        const e = elevById(s, id);
        const patient = s.crew.find((person) => String(person.id) === id);
        if ((type === 'clean' && (!e || (!(e.dirt > 0) && !e.soiled))) ||
            (type === 'maint' && (!e || (minPart(e) >= limit - 0.1 && e.temperature <= 30))) ||
            (type === 'heal' && (!patient || patient.hp >= crewMax(patient))) ||
            (type === 'catch' && !s.people.some((animal) => String(animal.id) === id))) c.task = null;
      }
      const intent = c.goal && c.goal.intent;
      const targetLift = intent && intent.elev !== undefined ? elevById(s, intent.elev) : null;
      const patient = intent && intent.crew !== undefined ? s.crew.find((person) => person.id === intent.crew) : null;
      const cleanGoal = intent && (intent.type === 'clean' || (intent.type === 'use' && c.item && c.item.type === 'mop'));
      const maintGoal = intent && (intent.type === 'maint' || (intent.type === 'use' && c.item && c.item.type === 'toolbox'));
      const healGoal = intent && (intent.type === 'heal' || (intent.type === 'use' && c.item && c.item.type === 'medkit'));
      if (intent && ((['incident', 'revive', 'knockout'].includes(intent.type) && !activeIncident(intent.id)) ||
          (intent.type === 'knockoutPerson' && !scorecarderTarget(s, intent.id)) ||
          (intent.type === 'scorecarderShaft' && !s.people.some((p) => p.id === intent.id && p.scorecarder &&
            p.state === 'knockedOut' && !p.scorecarderShaft)) ||
          (intent.type === 'reviveDaniel' && !danielKnockoutTarget(s, intent.kind, intent.id)) ||
          (intent.type === 'reviveChildren' && !s.cryingChildren.some((group) => group.state === 'knockedOut' && group.koId === intent.id)) ||
          (intent.type === 'openGift' && !s.reindeerGifts.some((gift) => gift.id === intent.id)) ||
          (intent.type === 'collectTip' && !s.cashTips.some((tip) => tip.id === intent.id)) ||
          (intent.type === 'collectCelebrityBag' && !s.celebrityBags.some((bag) => bag.id === intent.id)) ||
          (intent.type === 'calmNpc' && !calmingTarget(s, intent)) ||
          (intent.type === 'openTreeGift' && (!s.furniture[intent.index] ||
            s.furniture[intent.index].kind !== 'present' || s.furniture[intent.index].stolen)) ||
          (intent.type === 'use' && intent.inc !== undefined && !activeIncident(intent.inc) &&
            !(c.item?.type === 'advancedMedkit' && s.incidents.some((i) => i.id === intent.inc && advancedMedkitTarget(s, i) && !i.escortedBy))) ||
          (intent.type === 'catchAnimal' && !s.people.some((animal) => animal.id === intent.person)) ||
          (intent.type === 'use' && c.item?.type === 'bugspray' &&
            (intent.person !== undefined || intent.crew !== undefined) &&
            !(intent.person !== undefined ? s.people : s.crew).some((actor) =>
              actor.id === (intent.person ?? intent.crew) && actor.ghostRoaches)) ||
          (targetLift && cleanGoal && !(targetLift.dirt > 0) && !targetLift.soiled) ||
          (targetLift && maintGoal && minPart(targetLift) >= limit - 0.1 && targetLift.temperature <= 30) ||
          (patient && healGoal && patient.hp >= crewMax(patient)))) clearCrewGoal(c);
    });
    s.crew.forEach((c) => { if (c.terrified === undefined) c.terrified = 0; });
    s.events = [];
    const restockingKinds = new Set();
    let cancelledRestocking = false;
    for (const c of s.crew) {
      const intent = c.goal?.intent;
      if (intent?.type !== 'restockDispenser') continue;
      if (restockingKinds.has(intent.kind)) {
        clearCrewGoal(c);
        cancelledRestocking = true;
      } else restockingKinds.add(intent.kind);
    }
    if (cancelledRestocking) emit(s, 'alarm', 'Older save: extra restocking routes were cancelled; only one worker per supply type can restock.');
    for (const e of s.elevators) {
      const incident = s.incidents.find((inc) => inc.type === 'malfunction' && inc.elev === e.id);
      if (e.broken && incident && e.riders.some((id) => s.crew.some((c) => c.id === id && c.state === 'riding'))) {
        incident.type = 'trapped';
      }
    }
    syncFireLockdown(s);
    for (const e of s.elevators) {
      if (e.riders.length <= capacity(e)) continue;
      const floor = e.floors.reduce((best, f) => Math.abs(f - e.pos) < Math.abs(best - e.pos) ? f : best, e.floors[0]);
      for (const id of e.riders.splice(capacity(e))) {
        const a = getAgent(s, id);
        if (!a) continue;
        a.floor = floor;
        a.x = doorX(e.idx);
        if (a.lift?.phase === 'riding') {
          delete a.lift;
          a.mode = 'roaming';
          a.target = null;
          a.harassT = 0;
          a.liftCooldown = 20;
        } else if (a.role) {
          a.liftId = null;
          a.liftTarget = null;
          routeCrew(s, a);
        } else {
          if (a.floor === C.STAFF_HIDEOUT_FLOOR) {
            const floors = e.floors.filter((f) => f !== C.STAFF_HIDEOUT_FLOOR);
            a.floor = floors.reduce((best, f) => Math.abs(f - e.pos) < Math.abs(best - e.pos) ? f : best, floors[0]);
          }
          a.state = 'walkIn';
          a.elev = null;
          a.replan = 0;
        }
      }
      emit(s, 'alarm', 'Older save: extra occupants moved to the nearest served floor. Elevators now hold six people.');
    }
    if (!s.achievements.upgradesIndexed) {
      for (const key of Object.keys(C.UPGRADES)) {
        if (s.upgrades[key]) s.achievements.unlocked['upgrade:' + key] = true;
      }
      for (const c of s.crew) {
        for (let tier = 1; tier <= c.multitasking; tier++) s.achievements.unlocked['upgrade:multitasking' + tier] = true;
      }
      s.achievements.upgradesIndexed = true;
    }
    if (!s.achievements.collectionIndexed) {
      for (const e of s.elevators) {
        for (const id of elevatorAchievementIds(e)) s.achievements.unlocked[id] = true;
      }
      for (const a of s.invasion?.aliens || []) s.achievements.unlocked['alien:' + a.type] = true;
      for (const key of ['patrolMinigun', 'patrolGrenades', 'patrolBomb', 'patrolDynamite', 'patrolPooMine']) {
        if (s.upgrades[key]) s.achievements.unlocked['upgrade:' + key] = true;
      }
      s.achievements.collectionIndexed = true;
    }
    if (s.slimeyDefeated) s.achievements.unlocked['alienDefeat:slimey'] = true;
    if (s.canteenSeatingVersion === undefined) {
      s.canteenSeatingVersion = 1;
      canteenDiners(s).forEach((actor) => requestCanteenSeat(s, actor));
    }
    return s;
  }

  KOE.sim = {
    callMarcusVale, throwValeGrenade, returnSlimeyGrenade, slimeyMaxHp,
    ACHIEVEMENTS, porkShaftFloor, incidentName,
    useJoyConversion,
    createState, step, advance, nextDay, serialize, deserialize, setDifficulty,
    commandCrew: (s, id, floor, x, intent) => {
      const ok = commandCrew(s, id, floor, x, intent);
      if (ok) s.crew.find((c) => c.id === id).goalQueue = [];
      return ok;
    }, purgeCoffin, moveCrewTo, patrolCommand, patrolNpcTarget, dragPatrolMember, bodySnatchTargets, startBodySnatch, trainPatrolSelfPreservation, crewActions, crewContextActions, incidentAssignments, dispatchIncident, performAction, canHelp, crewAidHelpers, dispatchCrewAid, setOutOfService, summon, hire, buyModel, buyUpgrade, useInspiration, buyItem, releaseDispenser, callService, callVendingService, callStarPatrol, callAlienPolice: (s) => callAlienPolice(s) || { ok: false, msg: 'Police are already dealing with the aliens.' }, callCleaningCrew,
    callElevatorService, callElevatorServiceCrew,
    reinforceElevator, reinforcementPrice, crewMax, crewLevelCap, crewBonusXpRequired, securityPower, hireAvailability, maxCrewPerRole, dispatchElevatorTechnician, dispatchElevatorJanitor,
    crewAbilityStatus, useCrewAbility, recallCrewStatus, recallCrew,
    setCrewPatrol, setAnimalWatch, setFloorCare, setLootLust, setMultitasking, queueCrewAction, loungeSafe, startFire, hasChatPartner, battleWorkers,
    renameElevator, tuneElevator, buyMysteryElevator, startElevatorConstruction,
    sitCrew, visitToilet, visitCrewCanteen, toiletOccupancy, toiletLocations, setCrewElevator, occupyCrewElevator, requestManagerOverride, requestStaffOverride,
    useFireSystems, pickFireExtinguisher, fightFire, startFireHero, fireHeroLevel, fireRadius, igniteActor,
    controlOccupiedElevator, removeElevatorRider, ejectElevatorRider: removeElevatorRider,
    fixEmergencyStop, controlAllElevators, stopAllElevators: (s) => controlAllElevators(s, 'stop'),
    releaseAllElevators: (s) => controlAllElevators(s, 'release'), spectralChance,
    engineFaults, enginePanelReach, temperaturePanelReach, setTemperatureBoost, emergencyPanelReach, activateEmergencyLights, fireDark, isDark, powerOut, lightsOut,
    setEngineOverride, setEmergencyResponse, restockDispensers, dispatchRestock, dispatchDispenserTechnician, restockActions,
    planRoute, spawnPerson, spawnLovers, shpCashPenalty, positiveTask, updateCashTips, makeFurious, furiousTrouble, visitCanteen, addIncident, removeOldestMesses, spawnRandomIncident, breakdown, startFall,
    overload, _capacity: capacity, genderOf, joyMultiplier, shitHappens, superEvent, isCooling, applyItem, restock, ITEM_TARGETS,
    clockText, clockHour, isNight, isNightmare, risk, progress, haunt, population, floorLabel,
    doorX, shaftX, responderCarX, patrolBlocksTraffic, carWaiting, priceFactor, price, improvementPrice, formatMoney, servicePrice, bonusCap, usable, serves, minPart, getAgent, dispenserReach, dispenserCapacity,
    HALL_X, STAIRS_CX, badLuck, staffAccident, startRoofStrike, durabilityCap, _rnd: rnd,
  };
})(typeof window !== 'undefined' ? window : globalThis);
