# Web-to-desktop agent handoff

Source: `wojtek0126/Elevator-action-game`.
Target: `wojtek0126/Elevator-king-desktop`.
Desktop task: https://github.com/copilot/tasks/62bad460-2d51-49d6-825d-0d5e2e02f7f1

This document is for that task's agents and future synchronization work. The
desktop task remains independent: no desktop files, builds or releases were
changed by this handoff. Do not assume its current branch, code layout or last
synced revision; inspect the desktop checkout before applying a patch.

## Source ledger

| Source revision | Feature | Source status | Desktop status |
| --- | --- | --- | --- |
| `5f5a271` | Elevator tuning crew reserves an empty cabin, brings it to the lobby, excludes all boarding and services it for four simulation seconds. | Published web commit. | Not verified here. |
| `3488fb9` | Individual Bug Expert and Rat Catcher training, automatic supply purchase and treatment, tiers I/II/III with 2/3/5 charges; tier III handles empty elevator infestations. | Published web commit. | Not verified here. |
| `90b6e29` | Staff remain at dispensers while the item menu is open; selection, dismissal or interruption releases them; concurrent visitors queue. | Published web commit. | Not verified here. |
| `f39f025` | Bug Patrol II/III and Rodent Control II/III send two/three agents to handle separate nearby infestations, retaining one call fee and the existing visit duration. | Published web commit; includes the preceding changes in its history. | Not verified here. |
| `8f2b5e2` | Slimey/Oślizg, Marcus Vale service and training, related visuals, UI, localization and save validation. | Deployed web feature. | Not verified here. |
| `0fa1eff` | Slimey grenade visitor knockouts, ragdoll and damage-state visuals. | Deployed web feature. | Not verified here. |
| `feat/slimey-encounter-tiers` | Recurring colored groups and tier-scaled combat. | Follow-up branch; check its current commit and deployment status before porting. | Not verified here. |
| `c8f736c` | Persistent fires, individual Fire Instinct and last-profession fire deaths. | Deployed web feature. | Not verified here. |
| `feat/raperozaurus` | Raperozaurus encounter, companions, concert, graffiti, laser and escape. | Follow-up branch; resolve its commit and deployment status before porting. | Not verified here. |
| `feat/collapsible-game-panels` | Responsive panel chevrons, desktop log placement and seven-card incident scrolling. | Follow-up branch; resolve its commit and deployment status before porting. | Not verified here. |

The published baseline for the boss feature is `f39f025`. A source revision being
published or deployed does **not** mean the desktop edition already contains it.
The exact boss implementation SHA is
`8f2b5e208afb5489f4174c1c6095fbb40b0e7304`; this handoff is a later documentation
commit on the same branch.
When the desktop agent ports a row, record its exact source SHA, desktop SHA,
checks performed and release tag, if released. Use `not released` otherwise.
Keep these facts separate from assumptions about the task's progress.

## Safe incremental port

1. In the desktop repository, read its applicable agent instructions and inspect
   the working tree, existing features, entry point, runtime and packaging.
   Preserve work already owned by the desktop task.
2. Fetch the web repository into a separate named remote or a separate checkout.
   Identify the desktop's last verified source SHA; compare from that SHA, not
   simply from whichever web branch happens to be checked out.
3. Inspect each coherent feature's full diff, including tests, HTML IDs,
   translations and save changes. If the desktop game still shares these source
   files, apply the feature diff; otherwise adapt the same state machines and
   contracts to its layout. Do not blindly overwrite desktop files.
4. Port the core, renderer, controls, localization and save changes together.
   Keep existing desktop resolution improvements, sprites, intro/title screens,
   native window controls, bundled assets and packaging.
5. Run the relevant source tests against the desktop implementation, adapting
   imports and the browser fixture to the desktop entry point if necessary.
   Exercise the feature in the desktop runtime, including an older save.
6. Record the verified source and desktop SHAs in the ledger. Build/release only
   through the desktop repository's own documented process; a web Pages deploy
   is not a desktop build.

Example read-only comparison, **from the desktop checkout after its own
instructions have been read**:

```sh
git remote add web-source https://github.com/wojtek0126/Elevator-action-game.git
git fetch web-source main feat/slimey-boss
git rev-parse web-source/feat/slimey-boss
git diff f39f025..8f2b5e208afb5489f4174c1c6095fbb40b0e7304 -- \
  js/config.js js/sim.js js/render.js js/app.js js/locale.js index.html \
  tests/slimey.test.js tests/patrol-ui.test.js README.md
```

If `web-source` already exists, inspect its URL rather than adding it again.
The example baseline covers the boss feature only: older unsynced features need
their own comparison. Record the resolved branch SHA before applying anything,
since a branch can move.

## Porting map

| Web location | What must travel with the feature |
| --- | --- |
| `js/config.js` | Incident/service definitions, upgrade dependencies, prices and combat constants. Police must handle `slimey`. |
| `js/sim.js` | `updateSlimey`, `slimeyBoss`, `damageSlimey`, `defeatSlimey`, `returnSlimeyGrenade`, `callMarcusVale`, `updateMarcusVale`, `slimeyDamageActor`; integration with police, Patrol, alien retaliation, shift transitions and save validation. |
| `js/render.js` | `drawSlimeyEncounter`, the `slimey` ground sprite, staff knockout pose, sausage-can rocket, grenade fuse, returned-grenade flight, Vale duck/roll poses, launcher/projectile and shared explosion effects. |
| `js/app.js` | Manager call availability and handler, Vale's roster status, Patrol grenade-return buttons, boss shooting menu, HP display, training locks, translated statuses and `slimeyReturn` event handling. |
| `js/locale.js` | English `Slimey` / Polish `Oślizg`, action/status/error text, training and event translations. Preserve Unicode names. |
| `index.html` | `#call-marcus-vale` and the matching script cache versions. Adapt to desktop markup instead of replacing its whole entry point. |
| `tests/slimey.test.js` | Trigger timing, movement/meal, combat thresholds, hunger, grenade return, service lifecycle, training, older saves and malformed-save rejection. |
| `tests/patrol-ui.test.js` | Manager call and grenade-return browser exercise; Special Forces now includes the two Vale improvements. |

The web edition uses classic scripts, no package manifest/build step and no new
dependencies for this feature. Keep load order: config, locale, simulation,
renderer, performance, application. Adapt relative paths to the desktop runtime.
The boss art is procedural in the renderer; there are no new image files to copy.

## Vale–Voss saga recovery

**The saga is incomplete and must not be deployed as finished.** The recovery
branch has an experimental implementation of the three wave rosters and
partial combat, save/load, rendering and overtime. It is not a complete
encounter. The existing special-NPC Toilet Blow remains separate from the
engine-room valve. Do not mark the saga as synced to desktop until the
completed source revision and desktop port have been verified.

The recovery branch adds Marcus's player-ordered grenade upgrade. Its simulation
accepts Bastard and Voss targets, but the complete controls and combat
integration still need verification. See README for the established behavior.

The recovery branch also contains an initial standalone engine-room valve:
individual training, random or selected installed toilets, a ten-second
cooldown, shake/leak/burst effects, toilet damage and save restoration.
Its provisional prices are $150 and $300, and a burst awards 1,000 joy.
If the sequence crosses shift end, the remaining scene finishes before the
shift summary; the rest of the simulation is paused during that brief delay.
If a Bastard or Voss is already using the affected toilet, the burst ejects
them unconscious and soiled; their ordinary health is preserved. Tests cover
the blast, save/load, and Voss's recovery. Normal assassin toilet visits,
friendly fire and the ghost interaction are not implemented. Initial tests
cover the wave rosters, Patrol/police fire, Voss's zero-HP recovery and one
overtime scenario; these do not establish full saga correctness.

Remaining work includes correct floor-by-floor searching and evacuation,
natural toilet visits, friendly-fire dialogue and combat, Voss's full weapons
and finishers, tiered ghosts, vehicle interactions, cover training, complete
controls/localization, and full save/load and gameplay validation. The desktop
port and installer for this saga have not been produced.

The latest requested design supersedes earlier conflicting details:

- Shift 13 at 08:00: seven assassins arrive by black helicopter, descend from
  the roof and look for Marcus Vale or the manager. Five carry pistols
  (6 damage, 30% hit) and two shotguns (12 damage, 20% hit, short range);
  each has 250 HP. Focus the arrival and the initial dialogue. They wait three
  minutes per floor while descending to B1, then spread out. The encounter
  persists past shift end. They shoot people on sight; staff, visitors and
  noncombat services attempt to flee to the basement. Police, Star Patrol and
  Marcus can fight them, and cars can hit them. A defeated assassin produces a
  tier-1 ghost and cash and joy rewards.
- Shift 21: six assassins: four blue-uniformed shotgun users with 250 HP,
  and two red-uniformed machine-gunners with 300 HP. Their machine guns use
  Star Patrol's base fire rate, accuracy and damage (5 shots/second, 30%, 5 HP).
  Their tier-2 ghosts use Slimey's crawling animal appearance and stinky-goo
  attacks. This supersedes the earlier seven-red-assassin roster.
  When not fighting, they sometimes visit toilets
  for 30 seconds with their requested dialogue. They fight laser-equipped
  aliens. The wave follows the same roof-to-basement search pattern.
- Shift 33: three white-suited pistol users have 300 HP, three shotgun users
  have 350 HP, and Ditrich Voss leads them. Voss has a rocket launcher
  (seven-tile range, 35 damage on the impact tile, 15 on the next tile and
  ragdoll), grenades and fast machine-gun bursts (5% hit, 3 damage per hit).
  Focus his arrival dialogue: “Finally Ya will alles gonna die” and “My bruda
  will be proud!”. The other six produce tier-3 ghosts; Voss produces his
  special tier-4 ghost, which can use toxic vomit, cause rat infestations and
  haunt toilets. A toilet burst can finish the haunting ghost.
- At zero HP, Voss is incapacitated rather than immediately dead and wakes
  after 30 seconds with 1 HP unless finished. The requested shaft drop and
  Dump-a-poo/pee actions must work with this state. The finale awards substantial
  money and joy and reduces SHP by 70%; exact unspecified rewards need
  balancing. Add saga achievements and retain the established character
  appearance, helicopter and focused cinematic effects.
- Police can shoot with revolvers (30% hit, 5 damage) or attempt a 50% knockout.
  Staff can attempt a 60% base knockout; a failed attempt exposes the attacker
  to retaliation after six seconds unless the assailant is hit and refocuses.
  Marcus and Star Patrol need their requested Hide-and-shoot cover training.
  Marcus's grenade improvement must be integrated with the new enemies.
  Maintain existing combat and interruption rules rather than bypassing them.
- Toilet Blow requires individual training, Dump-a-poo, Canteen Connection and
  Poo-tion. A trained staff member operates the engine-room pipe valve, with a
  10-second cooldown. Tier 1 selects a random toilet; tier 2 selects a chosen
  toilet. Focus the toilet: shake for three seconds, leak and show “Shit door
  have stuck”, then burst after three more seconds, leaving it dirty and blocked
  with surrounding splatter. Award a large amount of joy; the exact amount was
  not specified.
- A Bastard or Voss in the affected toilet becomes soiled and approaches his
  colleagues. They say “Shit lives” and “Kill it”; he replies “It is me you
  idiots”, and they answer “shit talks” and “kill it”. They exchange fire until
  the soiled character or all the other Bastards are defeated. Preserve
  Voss's special zero-HP and finishing rules in this confrontation.

Implement and validate each complete encounter across simulation, controls,
rendering, localization and save/load, including an active encounter at shift
end and save/load during the valve sequence and friendly fire. The recovered
tests are references only: in particular, an earlier test assumed a manager
and targeted a Bastard directly, whereas the later requirement permits a trained
staff member and uses the valve with tier-based toilet selection.

### Recovery starting point and implementation checklist

- The recovery handoff was written against web main `08e99f01e7005cdc8228368c652d204ed8d13bcc`.
  Fetch and inspect current main before starting; do not overwrite intervening
  work. The previous host's worktree was unavailable and the recovered fragments
  are incomplete. Do not copy them as a tested patch.
- `js/config.js` defines incidents, police service targets, upgrades and tuning.
  `js/sim.js` contains `createState`, `addIncident`, `updateSlimey`,
  `updateMarcusVale`, `patrolNpcTarget`, `killShootableNpc`, `toiletLocations`,
  `soilToilet`, `crewActions`, `performAction`, `buyUpgrade`, `step`, `serialize`
  and `deserialize`. Use existing actor, toilet, injury, ghost, patrol and
  responder machinery where appropriate. Avoid a disconnected encounter that
  looks complete but cannot be targeted, saved or resolved.
- `step` normally ends the shift once `minutes` reaches `T.shiftMinutes`; it
  returns immediately after `dayEnded`. Overtime must defer end-of-shift cleanup
  while the encounter is unresolved, keep combat and player controls usable,
  and finish the shift once, without repeatedly running dawn effects. Check
  `endShift`, `nextDay`, the final campaign day and existing game-over rules.
- The game clock advances by `T.gameMinutesPerSecond` per simulation second;
  animation and cooldown timers often use simulation seconds. The requested
  three-minute wait on each floor uses **in-game time**. Trigger 08:00 using
  the existing clock convention, not a
  presumed absolute minute. Decide separately how save/load and time skips
  handle arrivals so each wave appears at most once.
- Saves have explicit validation and legacy migration. Define and validate
  every new encounter, toilet, projectile, cooldown and character state,
  including IDs and references; migrate old saves without spawning duplicate
  waves. Test saves during the helicopter arrival, descent, knockout, Voss's
  recovery, toilet shake/leak, friendly fire and overtime. Do not use a
  success-shaped fallback for malformed new state.
- `js/render.js` owns the in-game actors and effects; `js/app.js` owns action
  menus, incident cards and improvement displays; `js/locale.js` owns Polish
  text. Include selection of an actual installed WC for tier 2, visible
  cooldown and unavailable-state feedback, and accessible controls. Preserve
  the current special-NPC Toilet Blow unless its replacement and saved-game
  behavior are explicitly decided.
- Start with focused `node --test` runs such as `tests/slimey.test.js`,
  `tests/patrol-npc-combat.test.js` and `tests/dump-a-poo.test.js`, plus new
  saga and UI tests. Then run the applicable complete web suite. Record actual
  results and baseline failures; do not describe an untested branch as deployed.
  Once the feature is verified, port the coherent changes to desktop with its
  own tests, source/target revision ledger and installer build.

The recovery renderer now includes Bastard and Slimey idle, directional moving
and hit poses, an animated helicopter with cockpit, tail and landing skids, and
short travelling Bastard bullets instead of full-length shot beams. Bullet
motion is visual; hit resolution still uses the existing simulation rolls.
Existing active wave-two saves keep their roster; newly spawned waves use the
revised six-person composition.

## Raperozaurus port notes

Port `makeAlien`, `landAlienWave`, `tryAlienWaves`, `updateRapAlien`,
`updateRapLaser`, the `killAlien` reward, validation, `drawRapRocket`,
`drawAlien`, the graffiti rendering and incident list localization together.
Preserve the 500 HP, 30% accurate 7 HP laser, 15% replacement chance on
successful shift-3+ alien-wave rolls, zero to two companions, concert, toilet,
graffiti, group pickup and once-only kill reward. Escape does not pay it.
Graffiti currently uses the existing cleanable-mess system; persistent fire
damage and the requested level-6 janitor wall-cleaning upgrade are not part of
this branch. Exercise encounter progress, interruption, combat, group departure,
legacy saves and mid-encounter save/load with `tests/raperozaurus.test.js`.

## Management panels

Port the panel toggle controls and their `aria-expanded`/`hidden` behavior,
including the native Elevators, Improvements and nested Elevator shop
disclosures. Keep the desktop log below Achievements and retain the mobile
order. The desktop incident list measures the first seven rendered cards,
including alien cards, and scrolls only when more exist. Preserve scroll
position on live updates, remeasure on resizing or reopening, and keep mobile
unconstrained. Mobile section jumps and the fullscreen drawer must open the
requested panel; returning from the drawer restores its previous state.
The browser checks live in `tests/patrol-ui.test.js`, `tests/mobile-menu-ui.test.js`
and `tests/staff-layout-ui.test.js`.

## Boss behavior contract

- At the midpoint of each seventh shift. The web shift is 1,440 game minutes,
  so this is minute 720, **not** seven floors or seven real minutes. Spawn on
  the roof with a four-second landing; do not overlap an unfinished encounter.
- The five campaign encounters are tier `[1]`, `[2]`, `[3]`, `[4, 4]`, and
  `[4, 4, 2]`, colored green, yellow, red and blue respectively. Tier-four blue
  bosses use tier-four stats; the final yellow uses tier-two stats.
- From tier one, speed compounds by 3% per tier; maximum HP and attack damage
  compound by 7% per tier, with maximum HP rounded to the nearest integer.
  Red Slimey throws two independently returnable grenades below 30% maximum HP.
- Name: **Slimey** in English, **Oślizg** in Polish. Santa-height, twice the
  body width, ugly green alien; huge rusty sausage-can rocket with engines.
- The first boss has 1,000 HP. Inspect each floor down to the lobby, visit the floor-two
  canteen, eat, then roam using stairs rather than teleporting.
- Knock out exposed people and crew for 30 seconds; no work or new staff orders
  during the knockout. Leave cleanable `mess` incidents with `kind: 'alien poo'`.
- Laser range 48 world pixels, 1-3 shots/second, 15% accuracy, base 15 HP per hit.
  The Patrol firing range is 40 pixels. Preserve world-coordinate ranges when
  changing desktop display scale or resolution.
- Poo grenade: three-second fuse, base 30 HP, 32-pixel/two-tile radius. A living,
  available Patrol member within 12 pixels can return it through their Crew
  card for **immediate 300 boss damage**. Remove the grenade so it cannot also
  explode or be returned twice. Exposed visitors who survive a blast are knocked
  out and briefly ragdoll; lethal damage keeps the normal injury flow. Preserve
  the visitor's ragdoll timer across saves.
- The boss sprite gains damage marks at 50% HP and a distressed expression at
  20% HP. Both change back if he regains health.
- Police shoot rather than arrest/auto-resolve this incident: 3 HP on a hit,
  60% accuracy. Patrol can shoot the boss without an ordinary invasion; ordinary
  last-alien cease-fire must not stop boss combat.
- Hunger begins **strictly below** half of that boss's maximum HP. Visitors flee;
  catching and devouring an eligible NPC restores 100 HP, capped at its maximum.
  Remove linked assignments
  safely instead of leaving references to a consumed person.

## Marcus Vale contract

- Unlock only after the shift-five tower scene has an outcome, including its
  ghost outcome. An available manager calls through `callMarcusVale`.
- Exactly $1,000 per call, **at most once per shift**. Reject an unavailable
  manager, insufficient funds, an existing visit or a repeat call without
  charging or changing the scene.
- Arrive through the lobby; autonomously pursue the boss or active aliens.
  Wait in hiding when no target is available.
- A boss-service visit ends when the last active Slimey is defeated. Calls
  outside a boss encounter remain until shift end.
  A wounded Vale retreats; this does not grant another call that shift.
- Tier I: 75% shot dodge, 1 stamina per attempt; no stamina means no dodge.
- Tier II (`valeRolls`, base $300): passive combat roll reduces explosion damage
  by 80% for 6 stamina; insufficient stamina means full damage.
- Tier III (`valeRocket`, base $600, requires `valeRolls`): visible rocket,
  giant explosion, 100 HP on a direct hit. Preserve projectile flight and
  target validation if the target moves, dies or changes floor.
- Training is campaign-wide in `upgrades`, not attached to a temporary Vale
  visit or to the selected ordinary staff member.

## Save compatibility

Do not strip these new serialized fields when adapting desktop saves:

- Root: `slimeyTriggered`, `slimeyDefeated`, `slimeyLastDay`, `slimeyGrenades`, `valeUnlocked`,
  `valeCallDay`, `vale`.
- Boss incident: `type: 'slimey'`, `tier`, `landingX`, `hp`, `mode`, movement/phase/combat timers,
  targeting and temporary beam data.
- Grenade: `id`, `bossId`, `damage`, `floor`, `x`, `remaining`. Resume the saved
  fuse; return a grenade to its own boss and do not reset it on load.
- Vale: identity, phase, `bossVisit`, HP/stamina, floor/position, stair state,
  cooldowns, duck/roll timers, target, beam and in-flight rockets.
- Staff: `slimeyKnockoutT` with `state: 'down'`; regain duty when the timer ends.
  People reuse the existing knockout lifecycle with `knockoutCause: 'slimey'`.
- Patrol: boss shooting targets are incidents, not ordinary invasion aliens;
  automatic boss orders carry `autoBoss` so the toggle can cancel them.
- Empty boss-only Patrol missions use `invasion.bossOnly`; validation permits
  an empty alien list only for a recorded boss encounter.

Use the source `deserialize` migration and validation, not defaults applied
after loading an unchecked object. Old saves need defaults for missing fields,
without retroactively spawning a shift-seven boss on later campaign days.
Validate HP limits, enum values, floor bounds, finite timers, IDs, call day and
projectiles. Verify that a saved simulation and its reloaded copy evolve
identically under the same seed.

## Acceptance checks

Run the source checks from the web checkout, or adapt them to desktop imports:

```sh
node --check js/sim.js
node --check js/app.js
node --check js/render.js
node --test tests/slimey.test.js tests/tower-encounter.test.js \
  tests/patrol-npc-combat.test.js tests/patrol-self-preservation.test.js \
  tests/macao-aliens.test.js tests/alien-expansion.test.js tests/save-load.test.js
node --test --test-name-pattern='Slimey UI|Star Patrol UI focuses' \
  tests/patrol-ui.test.js
```

The browser test uses `CHROME_BIN` or `/usr/bin/google-chrome`; do not report a
skipped browser check as passed. Also verify the desktop renderer and controls
in its native window: rocket arrival, sprite proportions, laser/rocket effects,
grenade countdown and return, Polish/English switch, call lockout, shift end and
load/resume during a grenade or rocket flight.

The web baseline already has failures in two `tests/economy.test.js` cases and
one `tests/fire-systems.test.js` case. Compare failures to the exact baseline
instead of treating every full-suite failure as a desktop-port regression.
Do not use that note to excuse new failures.

Recorded for the implementation above: 15 boss simulation checks and the
desktop-width/mobile-width browser control checks passed. The full web run had
1,015 passing checks and those three existing failures. Native desktop runtime,
packaging and release checks were not run here. Dedicated review, CodeQL and
secret-scanning tools were unavailable; do not record them as passed.

## Scope exclusions

The paused request concerning a cemetery intro, ghosts, falling dots, horror
title and incident collapse/expand was **not implemented in this source
branch**. This web checkout did not contain the named intro shops. Do not
invent a source patch for it or overwrite the desktop task's intro work.
Web GitHub Pages deployment and desktop release publication remain separate.
