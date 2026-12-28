# Dining, Poo-tion and showers: continuation

The web implementation is present on `main`; README.md documents its player
behavior. This file records integration details and balancing decisions for
follow-up changes. The brown Poo-tion burst and drip animation is part of the
saved actor state and fades without changing the existing bodily-fluid effects.

## Confirmed requirements

- Blobfish and Dick visit every even shift, arriving between 06:00 and 09:00
  and leaving between 14:00 and 19:00. Sometimes either arrives alone. They
  each have 35 HP and may eat at either canteen on floor 2.
- Normal NPC meals are around 10:00–11:00, 13:00–14:00, 17:00–18:00 and
  20:00–21:00. Santa eats every three game hours and sometimes at other random
  times. Aliens eat at random. Porkhead eats randomly, usually visiting around
  09:00–10:00 and 13:00–14:00, and sometimes accompanies Blobfish or Dick.
  At most one Porkhead may be in the building at a time.
- Eating actors, including Santa, aliens and staff, have a visible seated
  animation and state. The manager can activate Poo-tion on eligible NPCs,
  including Santa and aliens, only while they are eating; it adds laxatives to
  their food.
- Santa runs straight to a toilet rather than leaving the building. His
  explosion awards 1,000 joy and shakes the door with bursts of poo. Add
  distinct brown burst animations and drips for affected NPCs and aliens.
- Add inexpensive, separately purchased shower cabins built on a chosen floor
  among 10, 11, 12, 14, 15, 23, 24 and 25. Place them in unused right-hand wall
  space behind the bin/board. Soiled NPCs can wash inside with a blurred
  animation; sliding doors become visibly dirty with the types of mess washed
  off. Cabins can break and require repair.
- If a shower is installed, the bum also visits the canteen and targets a
  shower. When Poo-tion sends him there, the cabin develops a roach infestation.

## Integration notes

- Santa's scheduled and occasional random meals, seated pose, and WC explosion
  are implemented. His meal is on his current floor (floor 2 uses either
  canteen); Poo-tion awards 250 joy plus 1,000 for the explosion.
- Porkhead spawn checks include his corpse and bin, janitor, and rubbish-lift
  bags. He arrives at 09:00 and 13:00 if absent, may accompany the office
  visitors, and visits the canteen during both meal windows plus a randomly
  timed extra meal when available. His existing 17:00 departure remains.
- Rostered staff passenger meals and ordinary ambient passenger detours use the
  four requested time windows. Canteen meals last 15–60 game minutes.
- Twelve shared seats serve both canteen sides, including extra right-hand
  tables. Diners reserve free seats, overflow to the other side and queue FIFO
  when full; meal timers begin after seating. Reservations survive saves and
  interrupted diners release their places.
- Four canteen-service employees have been added to the persistent roster.
  Two staff each shift, work at the new right-hand counter, and stagger their
  own meals outside regular dining windows when a colleague can cover. Fires,
  injuries and other interruptions can still disrupt coverage.
- Showers are now separate $600 improvements on the eight requested floors,
  using the extra-WC builder lifecycle. Poo-tion requires a finished cabin.
  Stained passengers and the bum use FIFO shower queues; dirt, cleaning, jams,
  technician repair, sliding doors and the Poo-tioned bum's roaches are present.
  Ordinary seated passengers, player-controlled crew and eating aliens can be
  Poo-tioned and use the shared shower queue. Aliens take random meals while
  roaming; scripted hostage, card and invasion scenes retain their priority.
- Canteen Connection enables staff favors; Poo-tion is a separate $150
  improvement requiring it and an installed shower. Old saves with Canteen
  Connection retain Poo-tion access. Activation grants 250 joy, a short brown
  burst and trailing drips; the visual timer survives saving and loading.
- `js/sim.js`: visitor schedule and `updateHarasserRoutine` handle Blobfish and
  Dick; `updateSanta` handles Santa's meals and Poo-tion; person dining, crew
  meals and alien behaviors are separate state machines. The existing action
  handles Blobfish, Dick, Porkhead, Santa, the bum, crew, aliens and ordinary
  seated passengers. Extend actor lifecycles without bypassing interruption rules.
- `js/render.js`: diners, crew, aliens, harassers and Santa have sitting
  support; showers and Santa's WC have their own animations.
- Balance and fallback decisions: Canteen Connection costs $900, Poo-tion $150,
  and each shower $600. Eligible ordinary passenger detours occur 18% of the
  time during meal windows; shower jams occur on 10% of completed uses; meals
  last 15–60 game minutes. A finished shower is required before Poo-tion can be
  activated. Busy or jammed showers use FIFO queues; technicians repair jams
  and janitors clean shower dirt. Ordinary NPCs without a shower wash at a WC.
  If all WCs are unavailable, Santa waits; other Poo-tioned harassers use the
  nearest bin. Stained aliens and staff with a shower visit wait for an
  available cabin.
