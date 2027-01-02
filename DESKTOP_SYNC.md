# Web-to-desktop agent handoff

## Shift-24 Scoorvivij encounter

Web `3953cc2e13d51db8cfb8702d28da77bf1bbd63c0` is ported to desktop
`f0b820c41faffadd4bd8e4a9da68d261265b2627`. The 09:00 shift-24 rocket lands
four Curvidoodlers and two 1000 HP Scoorvivijs. Their red ant-faced sprite
fits the 22-pixel floor bound, waves its tentacles, walks, and has front and
profile views. Scoorvivijs chase by stairs, never enter elevators, strike at
two-tile range for 7 damage with 30% accuracy, and throw close targets for 30
damage with a 10% visitor-knockout chance. Save state, Polish strings and a
focused rendering test are included. Related web and desktop regressions
passed, including desktop detail mode. The desktop port is included in
[`desktop-preview-2027.01.02-alien-waves`](https://github.com/wojtek0126/Elevator-king-desktop/releases/tag/desktop-preview-2027.01.02-alien-waves),
built by Windows workflow `53288952319`. Native Windows installation and a
full manual playthrough remain unverified. Shift 31 and the Sultan remain.

## Shift-10 Curvidoodler encounter

Web `c80b1e12a0b47278d68ae47ee32a41c4358c440f` is ported to desktop
`675a34b5e3d3be9e1534fd74c825e966ee56da17`. The shift-10 rocket, six
Curvidoodlers, dialogue, combat, descent, toilet blow, friendly fire and save
state are present on both development branches. See `CONTINUATION.md` for
remaining specifications and balance defaults.

## Previous Curvidoodler rendering increment

Web `fc472d4448031105f270084bc823eb34866b0491` is ported to desktop
`9b18cbe70a6f91400790d59e842b31211c3b6502`. Only the Curvidoodler sprite
exists: front idle, walking profiles, prone and corridor-bounded impact,
flip and carried poses. Normal gameplay cannot spawn it yet. The focused
floor-bound tests and alien renderer regression suites passed on both versions.
Two unrelated Marcus weapon tests in the web corridor suite also fail on its
unmodified baseline. The status of the encounter is updated above.

## Alien wave preview (2027-01-02)

Web merge `e29d4c216d45ed38c9ad2e6feba683da1be8a282` was deployed by Pages
run `53289193362`; the manually dispatched deployment succeeded after the
automatic run required action. Direct site access was blocked by DNS.
Desktop commit `ef9a3e27ef68823bbc069fd682da8349dab502fb` passed Windows
workflow `53288952319` and was released as
[`desktop-preview-2027.01.02-alien-waves`](https://github.com/wojtek0126/Elevator-king-desktop/releases/tag/desktop-preview-2027.01.02-alien-waves).
The installer is 121,069,671 bytes; SHA-256
`08dd67f6e094981dc8b7a35db6a1b850458b69797475d5e37acaf6a3bfb2cafc`.
Native Windows installation and a full manual playthrough remain unverified.

## Endless Night release (2027-01-02)

Web merge `0e00453247c9c5ae4406bb1464c9d9b1e554fa25` was deployed by Pages
run `53220309251`. Desktop commit `e5cdb6536085ea810b560d9ca698f076d0a7e38c`
passed Windows workflow `53219974362` and was released as
[`desktop-preview-2027.01.02-endless-night`](https://github.com/wojtek0126/Elevator-king-desktop/releases/tag/desktop-preview-2027.01.02-endless-night).
The installer SHA-256 is
`19c78af94ff9134c702bc107f5d05363510ab53d28045e64dc8358ba845810b3`.
Direct Pages verification was blocked by DNS; native Windows installation and
a full manual playthrough remain unverified. Older release notes below are
historical.

## Current shift-37 continuation port

Web `4e2a55073f38ceb1379dc9dfc726993e08b8f223` is ported to desktop
`bef2c2dc2ed0bf64bd224040e1aafba386869d8b`. New and legacy won shift-36
campaigns offer a completed-save download followed by explicit confirmation
and continuation on a cloned state. The original imported file is not
overwritten. The browser requests the uniquely named backup but cannot verify
that it was actually saved; the confirmation asks the player to check.
The desktop shift-36 outro still plays, then its menu retains RESUME GAME so
the victory card is reachable. The finale outro can run subsequently.

50 web and 53 desktop focused simulation/outro tests passed, as did isolated
browser checks for new and legacy saves on both versions and the desktop
outro-to-continuation flow. Browser checks intercept the download rather than
verifying a physical file. Automated secret scanning, coordinated review and
CodeQL were unavailable. A complete manual playthrough and native Windows
verification remain outstanding; no deployment or installer was made.

## Current celebration and credits port

Web `0743cbb1a6913d8b3e11402efabcf5b7502bfe70` is ported to desktop
`45885bcc7cda9119f4036de171299ced29794c91`. After the saved aftermath,
a saved 120-simulation-second in-tower celebration uses scripted render
staging for adult visitors and available staff; it does not move the underlying
actors or elevators. The world and gameplay commands are paused. Victory
follows, with localized web credits and the existing desktop outro. Desktop
can trigger the outro again after an earlier shift-36 victory.

50 focused web simulation tests and 53 desktop simulation/outro tests passed.
Isolated Chrome checks passed for the web celebration and localized credits,
the desktop celebration, and the desktop outro repeat. Chrome intermittently
stalled when the desktop celebration and outro ran in the same browser test,
so those desktop checks were separated. Dedicated secret scanning, coordinated
review and CodeQL were unavailable. No deployment or installer was made.
The explicit, save-safe shift-37 continuation UI remains unfinished.

## Previous boss-defeat aftermath port

Web `1959fd3e3496726092c3a10821c7d571dd70023d` is ported to desktop
`3173bfebc28341d4fa175280a9ce8bc91232048f`. Defeating Suczygonov enters a
saved `aftermath` after pending plasma and venom resolve and the Roadworks
roller exits. The 01:00 clock remains frozen, the Endless Night ghost cycle
stops, and older defeated-boss saves transition on their next step. This is
an intermediate state: the game does not yet start its celebration or end.
47 focused web and 48 desktop simulation tests passed. Dedicated secret
scanning, coordinated review and CodeQL were unavailable. The owner asked to
wait until the finale is playable before deploying either version.

## Previous Roadworks roller port

Web `25835fc2a24699818eb95115eb7332245bf76e98` is ported to desktop
`795da0e6314f4d802af735dd9b6fa42637f7642a` on the branches below. Roadworks
unlocks on shift 36 at a base $1,500 (normal scaling); an available selected
manager calls it in Improvements while Suczygonov eats. A saved roller enters
from the left of B2, crosses the boss, says the owner's exact line and crosses
back to defeat him, leaving blood and exiting. Loss of bait/boss causes an
explicit interruption and exit. It travels at 30 pixels per simulation second.

53 focused web and 54 desktop simulation tests passed, including upgrade,
saved roller, interruption, grave/ghost and boss regressions. The Chrome boss
UI/render test passed in both versions, including the manager call button.
Dedicated secret scanning, coordinated review and CodeQL were unavailable.
No release or deployment: the owner chose to wait until the finale is playable.
Boss-defeat completion, celebration/credits and safe continuation remain.

## Previous grave-first boss appearance port

Web `1b655ce34751ffcbab13a9397f55031fc2fa10e5` is ported to desktop
`265a06d5ec5df9ee83026cc5ffcb18e07e67e400` on the same development branches
below. The owner clarified the sequence: purge **every grave**, then the
Ghost Imperator appears and later transforms into Suczygonov. At frozen
01:00, all casualty ledger entries must be `purged`, including earlier
shifts and cancelled ghosts. Removing ghosts alone does not unlock the boss.
Empty or already fully purged ledgers allow immediate appearance at 01:00;
existing active boss saves retain their encounter.

43 focused web and 44 desktop simulation tests passed, covering grave/ghost
purges, save/load gating, existing boss saves and werewolf combat/bait.
Dedicated secret scanning, coordinated review and CodeQL tools remain
unavailable. No production deployment or installer release was made.
Roadworks, boss-defeat completion gating, celebration/credits and safe
campaign continuation remain unfinished.

## Previous werewolf combat and corpse-bait port

Web `ad331e954f09b851d17185f1a38db2ecb94f5b98` on
`copilot/endless-night-work` is ported to desktop
`753a4f65dcd39324764cfa568c39ebde177ac5aa` on
`copilot/desktop-gameplay-sync`. This adds wolf walking/running/sitting,
saved leaps, ragdoll knockouts and random NPC injuries, four-tile 60% venom
for 20 HP, completed-dump corpse bait and a saved 120-simulation-second meal.
Venom survives the boss's death, lost bait interrupts explicitly, and Voss
shaft corpses retain their dropper ID. Source/desktop save migrations, artwork,
HUD statuses and localization are ported together without replacing desktop
raster, menus, packaging or outro.

169 related web and 170 desktop simulation tests passed, plus the extended
Chrome boss-phase/artwork/meal-timer check on both versions. Dedicated secret
scanning, coordinated review and CodeQL tools were unavailable. This is
**not released**. Roadworks, complete grave/boss victory gating, celebration/
credits and safe campaign continuation remain unfinished and the normal UI
still ends at shift 36. See `CONTINUATION.md` for recovery.

## Previous Imperator and tile-style port

Web `20db0c4ddc9efff8defc5ea96f9d15bebcbe98ae` on
`copilot/endless-night-work` is ported to desktop
`3e5803eb355cd7359ee9f24c18335f32587f30fb` on
`copilot/desktop-gameplay-sync`. This adds hidden Imperator plasma and visitor
suctions, one-time Suczygonov transformation, boss combat/save/render/control
integration, and styled Marcus/Patrol buttons and dropdowns. Desktop raster,
menus, Electron packaging and the shift-36 outro are preserved.

144 related web simulation tests and 145 desktop simulation tests passed.
Mobile/desktop tile layouts, dropdowns and selection checks passed; isolated
Chrome boss health/control/render/localization checks passed on both versions.
Combined Chrome checks intermittently stalled; browser subprocesses are now
bounded to 25 seconds. Dedicated secret-scanning, coordinated review and CodeQL
tools were unavailable. The combat increment is **not released** and the
finale remains inaccessible until its remaining phases are complete.

Only finished styling from `0864460` was published to web production `main`.
The existing `desktop-preview-2026.12.31-marcus` is unchanged. See the current
recovery record in `CONTINUATION.md`; older ledger entries below are historical.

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
| `copilot/door-combat-work` | Individual Door Combat training, cover orders, handgun protection, grenade returns, goo/WC ejection, crouched sprites and saved occupancy. | Web implementation; resolve exact SHA and deployment before porting. | Not ported. |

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

## Marcus and Star Patrol follow-up

The complete pending specification and confirmed progression decisions are in
[`HANDOFF.md`](HANDOFF.md#marcus-and-star-patrol-follow-up). The floor-safe
Marcus duck animation and traveling shotgun slugs have been implemented in
both source trees. The remaining Patrol targeting, Marcus crew controls and
seven-level persistent progression and abilities are **not implemented**.

The current work branches also bound crew, Patrol and Marcus rolls and alien
trick flips to the corridor, reduce Marcus's rocket and start it at the
launcher muzzle, and add flames to ordinary explosion cues. They change only
rendering, not damage or fire simulation. The desktop port is in preview
`desktop-preview-2026.12.29-r2`; see its `WEB_SYNC.md` for revisions and checks.

Port the future web changes as a coherent unit across simulation, save
migration and validation, controls, rendering, localization and tests.
The requested poo-mine changes also require testing attraction for scripted
alien types and states, plus visible bombs and attached dynamite on new targets.
Preserve the desktop menu, outro, rendering improvements, tiered coffin prices,
installer and Electron shell. Check old and new saves and interrupted actions,
and verify the desktop UI rather than assuming web-only tests establish parity.
Record exact web and desktop commits, checks and installer artifact when the
work is actually complete. The current desktop base is
`feat/vale-voss-saga-recovery`, with pre-sync backup
`backup/pre-vale-voss-web-sync-20261229`.

## Vale–Voss saga recovery

The standalone Toilet Blow valve and Marcus's grenade upgrade were deployed
in web commit `1b45d7c`. The valve can eject Bastards, and the current source
allows Marcus's grenades to target them. Existing ghost work
adds casualty identities and sighting achievements for the three Bastard ghost
tiers and Ditrich's ghost. Shift-21 Bastard ghosts use Slimey-style goo;
Ditrich spits toxic vomit, creates rat infestations and haunts toilets, where a
valve burst can remove him.

**Web source status:** this revision includes the Shift 13 seven-character
arrival, floor and toilet behavior, combat/medical handling, visuals, UI support
and save validation, with focused tests in `tests/bastard-wave.test.js`. Check
the actual commit and Pages deployment before claiming it is deployed. The
Arrival, combat, showers and the clear rewards for shifts 33 and 35 are now
implemented in the web game (see "Shifts 33 and 35" in `HANDOFF.md`); normal
play can produce the final encounter casualties. Do not mark the saga as
synced to desktop until its source revision and desktop port have been verified.

The latest accepted Shift 13 concept supersedes the older conflicting
Shift 13 details:

- At 07:00 on shift 13, seven named Bastards arrive by helicopter: The Velvet
  Viper, Count Cringula, Doctor Dreadful, The Plot Twist, Lord Side-Eye,
  Duke Boomboom and Baron Blunderbuss. Five use pistols (200 HP; 6 damage,
  30% hit chance) and two use short-range shotguns (250 HP; 15 damage,
  30% hit chance, slow fire rate). Their arrival lines are “Where is Voss?”,
  “Where the boss?” and “Kill everyone until we find him.”
- They rappel onto the roof, roam each floor and descend by stairs after
  **three in-game minutes on each floor**. They sometimes enter toilets in
  groups of one or two, then resume their floor. The active wave keeps the
  shift open past its normal end until resolved.
- They shoot people on sight, including people panicking toward elevators or
  corridors. A hit can cause a light, medium or serious wound; 5% of hits are
  instant headshot deaths with a cartoon head-explosion effect. They exchange
  fire with aliens, called police and Star Patrol; Marcus can also attack them.
- Defeated Bastards produce tier-1 ghost casualties. The casualty ledger and
  existing ghost schedule remain authoritative for when those ghosts appear.
- Shift 21: four blue shotgun users with 250 HP and two red machine-gunners
  with 300 HP. Machine guns match base Star Patrol fire rate, hit chance and
  damage. Tier-2 ghosts use Slimey's animal-like appearance and goo attack.
  Occupants of a bursting toilet are ejected, soiled and knocked out for
  30 seconds; awake, soiled Bastards seek their colleagues and exchange fire.
- Shift 33: two machine-gunners, two shotgun users, one grenade
  user and Ditrich Voss (1,000 HP and visible armor). His rocket explodes on
  contact: 30% full damage, 10% half damage, otherwise 10% damage, with knockback
  and ragdolling. A full hit deals 35 HP, as confirmed by the user; Helmut uses
  the same rocket damage. This supersedes the earlier roster and damage model.
  Focus his arrival dialogue: “Finally Ya will alles gonna die” and “My bruda
  will be proud!”. The other five produce tier-3 ghosts; Voss produces his
  special ugly tier-4 ghost, which can use toxic vomit, cause rat infestations and
  haunt toilets. A toilet burst can finish the haunting ghost.
- Shift 35 is the final wave, not a replacement for shift 33. Stage one repeats
  the first Bastard wave; stage two follows immediately and brings Papa Voss
  (2,000 HP, shotgun and grenades), Dietrich's twin Helmut Voss (military helmet;
  Dietrich's stats, weapons and habits), and three machine-gunners. They visit
  the canteen and toilets, sometimes returning to the roof with “we have blow in
  da choppa” and “go to da choppa”; they also visit toilets to sniff cocaine.
  Toilet-blown Bastards and bosses fire only one third as often with half their
  normal hit chance until washed, as confirmed by the user. This firing penalty
  is implemented for all Bastards. If every shower is busy, they loop around, begging and crying
  while fighting back. If a boss washes, the surviving second-stage group returns
  to the roof. Only bosses become the "poo yeti" and visit showers.
- Local ghost balancing: toxic vomit deals 3 HP and leaves washable goo; the
  rat interval is 30 seconds; after 15 seconds Ditrich travels to a working WC
  and haunts it for 20 seconds. Those numbers were not specified in the recovery
  notes. His ghost follows the ordinary night-only ghost schedule and the
  casualty ledger's existing spawn-credit rules.
- At zero HP, Dietrich, Helmut and Papa Voss are incapacitated rather than
  immediately dead and wake after 30 seconds with 1 HP unless finished. The
  user confirmed that a shaft drop or Dump-a-poo/pee action finishes them.
  These actions must work with this state. The finale awards substantial
  money and joy and reduces SHP by 70%; exact unspecified rewards need
  balancing. Add achievements when Bastard ghosts and Ditrich Voss's ghost
  spawn, and achievements for the Bastards and Ditrich themselves. Retain the established character
  appearance, helicopter and focused cinematic effects.
- Voss will not shoot civilian bystanders: after five in-game minutes he goes
  to the canteen to eat.
  The user clarified that Dietrich and Helmut can shoot defenders who attack
  them, but not civilian bystanders, before the poo-yeti confrontation.
  Poo-tioning him awards 10,000 joy and sends him to the toilet; the valve then
  triggers a longer, larger burst. His colleagues mistake him for a poo yeti
  and attack; he sometimes shoots and otherwise bursts poo. After three seconds
  he flees to working showers, pursued by the others. If he washes, the group
  returns to the roof and descends again, two in-game minutes per floor. The
  player can block this by breaking all showers. If all showers are unavailable
  or none exist, the soiled bosses circle and fight until a shower becomes usable
  or they are defeated. This sequence is unimplemented.
- “Bon voyage to Scoorvoala” costs $1,000 once and purges a selected active
  Slimey companion ghost for $750. The user confirmed that Slimey-like Bastard
  ghosts are excluded. This is separate from the $10,000 coffin purge.
- Police can shoot with revolvers (30% hit, 5 damage) or attempt a 50% knockout.
  Staff can attempt a 60% base knockout; a failed attempt exposes the attacker
  to retaliation after six seconds unless the assailant is hit and refocuses.
  Marcus and Star Patrol need their requested Hide-and-shoot cover training.
  Maintain existing combat and interruption rules rather than bypassing them.
- The basic Toilet Blow valve ejects any Bastards using the affected WC; regular
  Bastards can then engage in friendly fire. Voss-specific reactions are not yet
  implemented.
  Toilet Blow requires individual training, Dump-a-poo, Canteen Connection and
  Poo-tion. A trained staff member operates the engine-room pipe valve, with a
  10-second cooldown. Tier 1 selects a random toilet; tier 2 selects a chosen
  toilet. Focus the toilet: shake for three seconds, leak and show “Shit door
  have stuck”, then burst after three more seconds, leaving it dirty and blocked
  with surrounding splatter. Award a large amount of joy; the exact amount was
  not specified.
- A Bastard in the affected toilet becomes soiled and approaches his colleagues.
  They say “Shit lives” and “Kill it”; he replies “It is me you idiots”, and
  they answer “shit talks” and “kill it”. They exchange fire until the soiled
  character or all the other Bastards are defeated. The Voss version must still
  preserve his special zero-HP, finishing and shower rules.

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

## Weapon grips, bullets and hit-reaction port

Web source `fc152c0cea80ab84414dd5c4d9e9a9833f0712ba` is ported in desktop
`8eb0c6c006b341657ea1bc6f2390ff57b33390d1`, both on the
`copilot/marcus-patrol-implementation` work branch. Connecting weapon hands,
Marcus's saved handgun projectiles with impact-time damage, and small hit
flinches/blood effects are implemented. Desktop raster and artwork are retained.
New `valeShots` state migrates from older saves; legacy beams remain visual-only.

Focused checks: web 103 passed; desktop 105 passed; desktop four-times-raster
animation suite 9 passed. Reactions are render-frame HP/knockout comparisons,
not universal damage events; see `CONTINUATION.md` for limitations.
Dedicated secret scanning, review and CodeQL tools were unavailable.
Web revision `6ce52a7256180c46317df1c2baa016e76f13a822` deployed through
Pages run `52561570948`; public HTTP verification was blocked by DNS.
Desktop revision `01c190e5c9aca52375334af594769e2b841eefa1` passed Windows
workflow `52561573063` and was published as prerelease
`desktop-preview-2026.12.29-r3`. Installer SHA-256:
`fc5a147e5b8757471227b5bf03ae83d7cd7c7b216ab8cbeb40ebdcfaaf204ccd`.
Native installation and uninstallation were not verified.
