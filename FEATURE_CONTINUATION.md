# Dining, Poo-tion and showers: continuation

This feature is **incomplete**. Do not treat this document as a description of
currently implemented behavior. The implemented visitor schedule and existing
Poo-tion are documented in README.md.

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
  including Santa and aliens, only while they are eating.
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
  bags. The requested 09:00–10:00 and 13:00–14:00 visits, random extras and
  accompaniment are not yet implemented.
- Rostered staff passenger meals use the four requested time windows; ordinary
  ambient passenger meal timing and player-controlled crew still need review.
- `js/sim.js`: visitor schedule and `updateHarasserRoutine` handle Blobfish and
  Dick; `updateSanta` handles Santa's meals and Poo-tion; person dining, crew
  meals and alien behaviors are separate state machines. The existing action
  handles Blobfish, Dick, Porkhead and Santa. Extend each actor's lifecycle rather
  than changing its type or bypassing existing interruption rules.
- `js/config.js`, `js/app.js` and `js/sim.js`: reuse the existing selectable
  construction and repair/cleaning patterns for showers. Update save validation
  and migration for new state, and cover mid-journey, interruptions and
  save/load round trips.
- `js/render.js`: normal diners, crew, harassers and Santa have sitting
  support. Alien seating, shower doors and cleaning animations still need
  integration; Santa's WC has a shaking and poo-burst effect.
- Decide and document balanced prices, random probabilities, repair behavior,
  and unavailable-shower fallback while preserving the confirmed requirements.
