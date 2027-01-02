# Resume after a lost host

## Next feature: alien invasion waves

**Status: shifts 10 and 24 are deployed on web and included in the desktop
preview.** Web merge `e29d4c216d45ed38c9ad2e6feba683da1be8a282` was deployed by
Pages run `53289193362`; direct site access could not be verified because DNS
resolution failed on this host. Desktop `ef9a3e27ef68823bbc069fd682da8349dab502fb`
passed Windows workflow `53288952319` and is published as
[`desktop-preview-2027.01.02-alien-waves`](https://github.com/wojtek0126/Elevator-king-desktop/releases/tag/desktop-preview-2027.01.02-alien-waves).
The installer is 121,069,671 bytes, SHA-256
`08dd67f6e094981dc8b7a35db6a1b850458b69797475d5e37acaf6a3bfb2cafc`.
Native Windows installation and a complete manual playthrough remain
unverified. Web shift-10 `c80b1e12a0b47278d68ae47ee32a41c4358c440f`
and desktop `675a34b5e3d3be9e1534fd74c825e966ee56da17` add Curvidoodler
arrival, dialogue, lasers, descent and toilet blow. Web shift-24
`3953cc2e13d51db8cfb8702d28da77bf1bbd63c0` and desktop
`f0b820c41faffadd4bd8e4a9da68d261265b2627` add the mixed Curvidoodler/
Scoorvivij wave, the red ant-faced animated sprite, tentacle strikes and
throws. Focused gameplay, save/load, overlap and corridor-bound rendering
regressions passed on both versions, including desktop detail mode. The full
encounters have not had a manual playthrough. Two unrelated Marcus weapon
tests in the web corridor suite fail on its unmodified baseline. Shift 31 and
the Sultan remain unfinished.

Balance defaults that were not specified: Curvidoodlers shoot at most once
per three simulation seconds, check for a toilet on entering each floor with
30% probability, and spend 12 simulation seconds using it. Dialogue plays
before normal descent. Existing invasions and the new rocket use separate
craft timers; overlapping craft are displayed side by side. These defaults
may need adjustment after playtesting. Scoorvivijs tentacle strikes have a
1.5-second cooldown; close throws have a 2.5-second cooldown. Throws deal
30 damage and have a 10% chance to knock out a visitor for the existing
30-second knockout duration. Their attacks target the nearest exposed human,
crew member or responder. These unspecified rates and durations may also need
adjustment after playtesting.

The owner selected shifts 10, 24 and 31 for three new alien invasion events.
All begin at 09:00 with the camera focused on a cringy battle rocket arriving
at the roof. These shifts
have no scheduled bosses, but delayed bosses and other alien arrivals can
overlap; do not assume the tower is empty. Continue web-first, then port each
coherent increment to desktop without replacing desktop-only features.

The pre-alien versions were backed up remotely:

- Web annotated tag `backup-2027-01-02-pre-alien-waves` points to deployed
  source `2a9d38c45b6c9d125d3b300f4ebdd51a15c132c5`.
- Desktop tag and backup prerelease `backup-2027-01-02-pre-alien-waves` point to
  `e5cdb6536085ea810b560d9ca698f076d0a7e38c` and include an independent copy of
  `Elevator-King-1.0.0-Setup.exe` (121,066,457 bytes, SHA-256
  `19c78af94ff9134c702bc107f5d05363510ab53d28045e64dc8358ba845810b3`).
  The existing Endless Night preview remains available.

### Agreed rules

The owner confirmed that "scurvodoodler" and "scoorvidoodler" mean the same
new alien as **Curvidoodler**. Timings below use the **in-game clock**, not
real or simulation minutes. At the default 3 game minutes per simulation
second, 2 game minutes is 2/3 simulation second and 3 game minutes is 1
simulation second. The shift begins at 06:00, so 09:00 is shift minute 180.
Both Curvidoodlers and Scoorvivijs need front and profile views, idle animation
and moving legs. The owner requested skinny Curvidoodlers and skinny-legged
red Scoorvivijs with ant-like faces and waving snake tentacles. A visual
concept preview is not an implemented game sprite.
All three new alien sprites (including the Sultan) must fit within a single
floor in all ordinary poses and animation frames, including heads, weapons,
tentacles and movement. Web and desktop both use `FLOOR_H = 24`; the rendered
floor surface starts two pixels above the next floor, leaving 22 world pixels
from corridor ceiling to the feet baseline. Keep the 22-pixel bound under
transforms, and test front, profile, walking, idle and attack poses in both
renderers. Speech bubbles, projectiles and explosion effects are separate
from the character sprite. The concept preview is not proof of game rendering.

- **Shift 10:** six Curvidoodlers, each 200 HP, 20% laser accuracy, 15 damage.
  Their appearance combines a Curvinox body with a smaller Suckodoodler head,
  combat helmet and laser. Landing lines: "what is that shithole?", "This is
  earth my friend", "where is captain ass?", "Kill everyone and find that
  bastard". They descend after two in-game minutes on each floor. Sometimes
  one goes to a toilet saying "I need shit"; a toilet blow covers it in poo,
  and its comrades attack it when it rejoins them.
- **Shift 24:** four Curvidoodlers and two **Scoorvivijs**. Each Scoorvivij
  has 1,000 HP, snakes instead of hands and a two-tile tentacle attack with
  30% accuracy and 7 damage. They chase and throw people for 30 damage with a
  10% knockout chance, cannot hit people in door cover, and cannot enter
  elevators. Landing lines: "What is this shithole I have deja vu?" and "Kill
  all humans anyway."
- **Shift 31:** six Curvidoodlers first, then six Scoorvivijs three in-game
  minutes later; the **Sultan of Cosmos** arrives immediately after the
  Scoorvivijs land. The Sultan has 3,000 HP, is very slow, looks like a fat
  and ugly djinn/blob hybrid, and uses triple laser pistols and grenades. He
  descends, visits a toilet and can be toilet-blown and covered in poo. His
  lines are "Suprise madafakas", "Fuck captain ass and shit patrol", and
  "Kill all humans". His death creates a giant blood explosion. Award 10,000
  joy **once after all three actions** have been completed on his corpse:
  throwing it down the shaft, Dump-a-poo and Dump-a-pee.

### Implementation cautions

The existing `landAlienWave` appends to `s.invasion.aliens` and overwrites the
single `shipKind`, while `updateInvasion` changes shared phases for all
aliens. Preserve simultaneous arrivals, existing patrol, active projectiles,
actors and ship presentation rather than letting an event erase or redirect
another. The current toilet valve explicitly handles Bastards, not these new
aliens. Add save validation and old-save migration for any new state; ensure
triggers are idempotent on reload and respect pause, game speed, interruption,
door cover, toilets, actor loss and shift transitions. Include rendering,
dialogue and Polish localization, focused regression tests and desktop parity.
Do not describe the waves as playable or deploy them until implemented and
verified; deployment requires a new owner request.

## Current recovery record (2027-01-02)

This section supersedes all older branch names, implementation status and
deployment claims below and in `HANDOFF.md` and `DESKTOP_SYNC.md`. Those files
retain the original owner requirements and historical implementation ledger.
Remote GitHub branches and the release below are the durable recovery source;
do not depend on a particular host's local files.

### Latest owner decision and next implementation

The owner requested deployment of both versions on 2027-01-02. Web merge
`e29d4c216d45ed38c9ad2e6feba683da1be8a282` was deployed by Pages run
`53289193362`. The automatic Pages run required action; the manually
dispatched run succeeded. Direct live-site verification was blocked by DNS.
Desktop commit `ef9a3e27ef68823bbc069fd682da8349dab502fb` passed Windows
workflow `53288952319` (`npm test` and installer packaging) and was published
as [`desktop-preview-2027.01.02-alien-waves`](https://github.com/wojtek0126/Elevator-king-desktop/releases/tag/desktop-preview-2027.01.02-alien-waves).
Its `Elevator-King-1.0.0-Setup.exe` is 121,069,671 bytes, SHA-256
`08dd67f6e094981dc8b7a35db6a1b850458b69797475d5e37acaf6a3bfb2cafc`.
Native Windows installation and a complete manual playthrough remain
unverified. The preceding Endless Night and Marcus previews remain available.

The boss now appears only after every grave is purged. Roadworks is implemented
in both versions: a shift-36 improvement (base $1,500, normal price scaling)
lets a selected available manager call the roller through its improvement
button while Suczygonov eats. It enters B2 from the left at 30 pixels per
simulation second, crosses him, says "Opps I forgot to fix over there", then
crosses back, defeats him, leaves blood and exits left. The saved roller
continues after loading; if its target or bait is lost, it leaves without
killing.

Defeating Suczygonov now enters a saved `aftermath` state once any fired
plasma/venom resolves and the Roadworks roller has exited. The transition
works for normal combat and Roadworks, occurs once, and accepts older hidden
defeated-boss saves. The frozen clock remains at 01:00 and the Endless Night
ghost cycle stops.

The owner chose to present the two-minute celebration **in the tower**, with
adult NPCs and staff using elevators, rather than as a separate montage.
The next step starts a saved, non-explicit 120-simulation-second celebration,
then credits and victory. The world and gameplay commands are paused; pause
and game speed still control the timer. The in-tower scene is scripted render
staging of selected adult visitors and available staff, not actual pathfinding
or elevator movement. If no staff are available, only visitors take part.
Desktop retains its existing outro, including after an earlier shift-36 win.

New and loaded completed shift-36 campaigns now offer an explicit
continuation. Download the completed save from the victory card and confirm
that it is saved before starting Endless Night. The game requests a separate,
uniquely named JSON download and continues from a copy; the browser cannot
verify that the user actually saved the download. If the campaign changes,
another backup is required. On desktop, let the existing shift-36 outro finish,
then select RESUME GAME from the menu to reach the victory card. The finale
still runs the existing desktop outro.

The owner's original wording remains in `HANDOFF.md`; explosive ragdoll/
ceiling bounce work also remains. Focused simulation and browser checks passed,
but a complete uninterrupted playthrough and native Windows installer/gameplay
have not been manually verified.

### Recover the work

1. Clone `wojtek0126/Elevator-action-game` and check out
   `copilot/endless-night-work` for unfinished finale development. At this
   handoff, its gameplay head was `4e2a55073f38ceb1379dc9dfc726993e08b8f223`;
   later documentation-only commits may follow it.
2. Clone `wojtek0126/Elevator-king-desktop` and check out
   `copilot/desktop-gameplay-sync`. Its development gameplay head is
   `bef2c2dc2ed0bf64bd224040e1aafba386869d8b`; later documentation-only
   commits may follow it. Desktop `main` is an initial skeleton, not the game.
3. Fetch both repositories, inspect `git status`, recent commits, remote branch
   heads and workflow results before changing anything. Do not reset another
   person's changes or copy web files wholesale over the desktop port.

Before the 2027-01-02 promotion, production web `main` contained gameplay commit
`91c922a4fe696a3489d2dcb9fec55b20b7b3e85e`. Pages deployment run
`52897310251` succeeded. Direct live-site verification was blocked by DNS on
the previous host. These are historical production details.

The previous production `main` additionally contained Marcus/Patrol tile styling in
`0864460772023aac49f3e4360b7a3a8bee058678`. The desktop port of the
Imperator combat increment is
`3e5803eb355cd7359ee9f24c18335f32587f30fb`, locally verified but not included
in the existing Windows preview.

The werewolf combat and two-minute corpse-bait follow-up is web
`ad331e954f09b851d17185f1a38db2ecb94f5b98`, ported to desktop
`753a4f65dcd39324764cfa568c39ebde177ac5aa`. The existing Marcus preview
installer does not include these finale phases.

Windows preview
[`desktop-preview-2026.12.31-marcus`](https://github.com/wojtek0126/Elevator-king-desktop/releases/tag/desktop-preview-2026.12.31-marcus)
contains `Elevator-King-1.0.0-Setup.exe` (121,057,927 bytes; SHA-256
`06d14316c5d9e11bf51713cf079d4d4bdc9c09ef9c0035884942634321bcdb27`).
It is a prerelease, built from `e15c56a`; Windows workflow `52897306896`
passed `npm test` and built the installer. Native Windows installation,
uninstallation and gameplay were not manually verified. **Endless Night is
not playable in this preview.**

### Current gameplay and remaining work

Marcus progression, weapons and explosives, Patrol explosives and left-click
mine placement, Door Combat, selection switching and dropdown fixes are
implemented in web and desktop. Clicking Marcus's tower sprite toggles his
selection; right-click or double-tap moves him, and double-click or double-tap
an eligible enemy attacks. The owner chose **hostile humans only** for his
default human targets. A manual move holds the destination until replaced.
Take Cover selects the nearest available door or WC on the actor's current
floor. Downed Voss is named in the shaft action; staff drag him to that floor's
shaft and he can recover before being dropped. These fixes are in web `91c922a`,
finale `3cd086d` and desktop `e15c56a`.

The finale branch now includes Ghost Imperator combat and its one-time
transformation into roaming Suczygonov, alongside the internal shift-37 clock,
ghost cycle and free purges. Both bosses have distinct sprites, health cards
and Marcus/Patrol combat targets. Saved orders and attached charges retain the
boss ID through transformation; held visitors are released immediately.
Plasma and held visitors survive saves, with strict boss/event validation and
migration of the earlier two-field hidden event.

Chosen defaults: Imperator 1,500 HP; plasma every eight simulation seconds with
a target within 100 pixels, three-second fuse, 30-pixel blast radius and exact
30 HP damage to crew/Patrol/Marcus (no Marcus roll reduction), instant visitor
KO. Suction range 30 pixels, two-second hold, ten-second cooldown, eight-second
visitor terror and existing green vomit stain/washing behavior. Suczygonov has
6,666 HP; both forms accept Marcus and Patrol guns and explosives. The same
boss ID transforms once, without spillover damage. Defeating Suczygonov begins
the aftermath and celebration sequence rather than immediately ending the game.

The owner clarified the order: **purge every grave, then the final boss
appears**, not an all-graves check performed only after defeating the boss.
At frozen 01:00, Imperator remains pending until every casualty ledger entry
is `purged`, including earlier shifts and cancelled ghosts. Removing a ghost
alone does not count. An empty or already fully purged ledger allows the boss
to appear immediately at 01:00. Ghost cycling and free coffin purges continue
while waiting. Existing active boss saves retain their encounter rather than
being rewound. Imperator still transforms into Suczygonov after defeat.

The victory card now exposes shift-37 continuation after the backup step;
the desktop outro still starts after shift 36. Werewolf combat and corpse bait
are now implemented: eight seconds walking, four running, six sitting; run
speed is 1.8 times normal and walk speed 0.75 times normal. Running can leap
up to 64 pixels over 0.6 seconds. Claws strike within 18 pixels every three
seconds (also a three-second initial grace), ragdoll NPCs into 50% knockout
or uniformly random light/medium/serious injury; other exposed crew/Patrol/
Marcus/police take 20 HP. Sitting venom fires every four seconds within
64 pixels, 60% accuracy, 20 HP, 0.35-second flight and green stains; it ejects
cover and is not reduced by Marcus's rolls. Flights outlive boss death.

A B2 shaft corpse must have a dropper ID and both completed dumps, with no
escort, coroner assignment or active carry/fall. The wolf follows stairs,
says "sniff sniff", then "yummy" and "my first roastbeef since 1649", sits
covered in poo and eats for 120 **simulation seconds**, respecting pause and
game speed rather than the frozen clock. It then consumes the corpse and
resumes hunting; moved, missing or collected bait interrupts explicitly.
Voss shaft drops now retain the corpse's dropper ID for the existing dump
actions. Phase, leap, venom and meal state survive saves; older combat saves
migrate to default wolf behavior and an empty venom list.

**Still missing:** explosive ragdoll/ceiling bounce work and a full manual
end-to-end playthrough. See the owner's exact wording in `HANDOFF.md`, section
“Endless Night finale,” and the design issues in this file. The owner
authorized balanced defaults for unspecified values; record and test the
choices. Ask the owner if other requirements are genuinely ambiguous.

### Resume and validate

Implement and test the finale on the web work branch first, then port it
surgically to the desktop branch. Preserve desktop four-times raster, menu,
Electron packaging, tiered normal coffin prices, save migration and outro.
Cover mid-action saves, old saves, interruptions, victory gating and desktop
integration; do not silently overwrite a completed shift-36 save. Only deploy
completed features from a clean production-based branch.

Web tests use `node --test tests/<file>.test.js`; desktop tests use
`node --test game/tests/<file>.test.js` or `npm test`. Targeted gameplay and
desktop/mobile control tests passed for the latest fixes. Two unrelated local
Patrol UI tests timed out, including on an isolated retry; Chrome/browser
availability affects UI tests. Automated secret-scanning, coordinated review
and CodeQL tools were unavailable; do not describe them as passed.

The Imperator increment passes 144 related web simulation tests and 145
desktop simulation tests, including plasma, suction/save/load, transformation,
attached dynamite, weapon damage and no premature win. Styled tile layouts,
keyboard focus and dropdown refreshes passed at mobile/desktop widths in both
languages; selection regression checks also passed. Boss health, controls,
localization and rendering passed isolated Chrome checks on both versions.
Combined Chrome runs intermittently stalled; the fixture now derives the
event from a completed campaign and bounds each browser process to 25 seconds
so a failed check cannot leave it running indefinitely. No new release was
created.

The werewolf/bait follow-up passes 169 related web and 170 desktop simulation
tests, including real dump actions, 120-second meal boundaries, interrupted
bait, saved leaps and venom, venom through cover, migration and Voss dropper
metadata. The extended Chrome check passed on both versions for sitting,
leaping, venom sprites, eating timer and localized boss cards. The event
remains hidden and neither production nor the existing installer was changed.

After a production web push, the automatic Pages run may end `action_required`:
run `gh workflow run pages.yml --repo wojtek0126/Elevator-action-game --ref main`
and check the resulting run. For Windows:

```sh
gh workflow run windows.yml --repo wojtek0126/Elevator-king-desktop --ref copilot/desktop-gameplay-sync
```

Verify the run and its artifact before publishing. Release only with the owner's
approval, and do not claim a preview completes Endless Night.

Original task threads:
https://github.com/copilot/tasks/7de7b216-078b-4716-9623-3a1a9dcd6cb3
and https://github.com/copilot/tasks/62bad460-2d51-49d6-825d-0d5e2e02f7f1.

## Historical record (2026-12-29 onward)

The remainder preserves previous decisions and ledgers. Its status and branch
claims may be outdated; use the current recovery record above.

## Recovery and owner decisions

Repositories: `wojtek0126/Elevator-action-game` (web production `main`) and
`wojtek0126/Elevator-king-desktop` (game branch `feat/vale-voss-saga-recovery`).
Desktop `main` is only an initial skeleton; do not deploy it.
Both work-in-progress branches are `copilot/marcus-patrol-implementation`;
before this deployment, heads were web `66266d6`, desktop `ee9a6c0`.
Fetch first and check current heads, Actions and Releases rather than relying
on a previous host's checkout. Preserve desktop menus, detail raster, coffin
pricing, installer, save format and platform integration. Port coherent
web-first changes; never replace the desktop tree wholesale.

Original stalled tasks:
https://github.com/copilot/tasks/62bad460-2d51-49d6-825d-0d5e2e02f7f1
and https://github.com/copilot/tasks/7de7b216-078b-4716-9623-3a1a9dcd6cb3.
The owner requested current changes deployed and this recovery record.
The owner explicitly authorized choosing balanced defaults for unspecified
Endless Night details, including Imperator HP, damage sources, Roadworks
price and timers. Values have not yet been selected; record them when implemented.

## Implemented versus pending

Starter saves in `saves/` cover shifts 21, 33, 34 and 36 with $50,000,
including `-marcus.json` variants. They were already deployed.
Implemented follow-up changes in both trees:

- Visible shotgun slugs retain hit/miss and destination across saves; damage
  happens on impact even if the shooter disappears.
- Star Patrol travels to player-selected coordinates to plant a poo mine.
  Travel cancellation and mid-action saves are covered.
- Long improvement descriptions and purchase buttons wrap on web desktop,
  mobile and desktop port. Manual geometry checks passed at 390px/1280px.
- Marcus no longer clips through the floor when ducking.
- The work branch bounds crew/Patrol fire rolls, Patrol and Marcus combat
  rolls, and alien trick flips within one corridor. Oversized rotating sprites
  scale to fit; simultaneous fire/blast rolls use the fire-roll pose. Marcus's
  smaller rocket starts at the launcher muzzle, and ordinary explosion cues
  include flames without changing fire simulation or poo-blast colors. The web
  renderer changes are deployed; see the deployment ledger below.
- Medic healing XP is awarded once per recent injury episode; the marker
  survives saves. Continuous Shadow damage reproduced an idle-medic XP loop,
  but the owner's exact shift-36 blackout occurrence remains unconfirmed.
  Preserve a save and nearby-incident details if it recurs.

Desktop-only: cast changes offscreen, incident actors receive their render
type, added party hats are removed, and the outro uses a four-times backing
canvas with aligned actor motion. Uniform hats remain. Reduced motion stays
stationary. White-outline correction needs native Windows verification.

**Still pending:** Endless Night, desktop Door Combat, further Marcus/Patrol features
and explosive ragdolls. The game still ends after shift 36. Do not advertise
pending features as shipped.

Endless Night work in progress on `copilot/endless-night-work`: an internal
explicit continuation of a completed shift-36 save starts shift 37. The clock
freezes at 01:00 while simulation continues; save validation tracks the phase
and ghost-cycle timer. During the frozen night coffin purges are free, and
unpurged graves spawn at ten-second intervals with a cap of eight concurrent
ghosts. This does not consume normal ghost credits or duplicate a living linked
ghost; a legacy unlinked grave waits while any unlinked ghost remains. The
continuation is intentionally not exposed in the UI: boss, finale, victory
gating, celebration and credits remain pending. Do not merge or deploy this
partial implementation.

This web revision implements
Marcus's persistent XP/levels, level-scaled stats and damage, Kungfuriior,
Hide, Revival, a crew-style roster card, attack-target orders, and selectable
pistol, rocket and Patrol minigun. Existing saves retain automatic weapon
selection; the minigun uses the Patrol upgrade and doubles fire rate and
stamina consumption while firing. Focused Marcus, Slimey, Voss and localization
tests pass. Web `main` commit `47bd21e` deployed these Marcus changes; Pages
run `52638695852` succeeded, but live HTTP verification was blocked by DNS.

The current web branch adds Marcus bomb, dynamite and mine orders using the
existing Patrol upgrades, including independent persistent charges and cooldowns,
save migration, target tracking, Voss downing, and roster controls. It also limits
explosive damage to elevator passengers when the cab doors are fully open.
Scripted-alien attraction to Patrol and Marcus mines is implemented on web;
the desktop port remains pending.

The owner added that Marcus should have multiple enemy-action options and
selectable weapons using the Star Patrol model. They chose the full Star Patrol
loadout (standard fire/minigun, grenades, bombs, dynamite and poo mines) in
addition to Marcus's pistol and rocket launcher. The approved web explosives step
is implemented and deployed; see the deployment ledger.

Peselosauruses now render at a reduced scale, and the female visitor has
longer hair and a more distinct bust silhouette.

Star Patrol grenades, bombs and dynamite can now target eligible human visitors
and bosses. Attached charges track people and incidents, including legacy
numeric incident targets; cabin passengers remain protected unless doors are
open. See the deployment ledger.

The owner also requested smaller firearms that visibly attach to the wielder's
hand, rifle recoil plus a small shooter knockback while firing, and explosive
ragdolls. This explicitly includes rockets, grenades, bombs, mines and dynamite:
blast targets should sometimes launch up to two tile-heights, hit and bounce off
the ceiling, then fall. This is explosive knockback, not ordinary gunfire
ragdoll. Add bounded collision-aware simulation state and visible poses;
save/load and deterministic tests must cover launch, ceiling bounce and landing.
These changes are not implemented yet.

## Door Combat improvement: implemented on web, desktop pending

The owner requested **Door Combat**, priced at $1,000, for individual Star
Patrol members and Marcus. A selected member can be ordered to take cover
behind a room door or in a WC, opening the door and hiding in a movie-style
pose. While in cover they cannot be shot and can use their handguns to attack.
The owner confirmed that enemies may also sometimes hide in doors or WCs,
including aliens and bosses where physically possible.

Grenades can roll into an occupied room. The occupant has one chance to throw
the grenade back before it explodes: 50% for Patrol/Marcus, 5% for enemies.
If the return fails, the grenade explodes inside, ejects and knocks out the
occupant, and applies the usual explosive damage. Enemies ejected from a WC
are covered in poo. Slimey's goo bomb can also explode in the room and eject
the occupant into KO with a goo blast. Preserve other blast victims and
existing friendly-fire rules.

Implementation must span simulation, saved orders/cover/room occupancy and
in-flight grenade state, rendering and animations, mouse/touch controls, Polish
text, and both web and desktop. Marcus's selectable roster and orders are
currently absent, so those need to be implemented rather than pretending his
autonomous AI already supports this. Cover must not bypass Voss boss finishing,
lock hostage/toilet or alien scripted states, permit damage through gunfire,
or let actors be trapped permanently. Roll each return chance once per grenade;
round-trip saves before and after the roll, with normal pause behavior. Test
both sides, both room types, successful and failed returns, goo bombs, multiple
occupants/nearby blast victims, interrupted travel, destroyed/missing targets,
and old saves. Do not enable or advertise the improvement until the complete
behavior is available and validated.

### Web implementation

- Individual training costs exactly $1,000 and persists per Patrol rank or
  Marcus across calls. Explicit actor-ID placement controls work with mouse
  and touch without using a stale selected crew member. Escape cancels placement.
- `doorCombatSpots` rechecks normal door occupancy, installed WCs, hostage
  locks, capacity, jams, fire and furnishings during travel and cover. Canteen
  doors are excluded because their artwork is obscured. WC cover shares
  capacity with existing users; normal door cover permits one occupant.
- Crouched bodies fit within the opening, including Michal and three WC
  occupants. Covered attacks use handguns and do not pursue targets. New
  movement/special-weapon orders exit cover. Interruptions release occupancy.
- Gunfire protection is separate from blast victims, including delayed Marcus
  bullets and shotgun hits. Grenades use one saved return roll per occupant
  (50% allies, 5% enemies). Returned grenades fly toward their stored origin.
  Blast ejection applies normal damage/collateral effects and a three-second
  knockout; WC enemies are soiled and goo blasts mark occupants with green goo.
- After training is purchased, eligible small, non-scripted aliens and human
  bosses can seek nearby cover for up to 12 seconds. Meals, hostage encounters,
  toilets, showers, departures and oversized aliens retain their existing AI.
  Blasts can down Voss but never bypass finishing.
- Focused simulation and browser tests cover the new interactions, old saves,
  round trips, invalid state, WC capacity, interruptions and sprite bounds.
  Two existing corridor-render assertions and the long Patrol browser test
  also fail/time out on the unchanged baseline; they are not Door Combat
  regressions. Automated secret scanning, review and CodeQL are unavailable.
  Desktop port remains separate and unimplemented.

### Implementation findings

- `slimeyTargets` supplies both direct targeting and grenade/shell victims.
  Excluding covered actors there globally would also make them immune to goo
  and explosives. Separate gunfire eligibility from blast victim enumeration.
- `bastardTargets` chooses targets for both firearms and grenade/rocket
  launchers. A covered actor must be protected from firearm hits without
  preventing eligible grenades from entering the occupied room. Shotgun
  projectiles resolve later in `updateBastardShots`, so check cover at impact
  as well as when an enemy chooses a target.
- Normal hallway doors are rendered only above floor 0 at `LEFT_DOORS` and
  `RIGHT_DOORS`; decorations or facilities can overlap their artwork.
  `toiletLocations` accounts for installed extra toilets and hostage locks,
  while `toiletOccupancy` and `toiletUsable` capture separate constraints.
  Do not assume every coordinate or toilet is available for cover.
- Marcus's roster card is informational, not selectable. Patrol
  selection short-circuits several canvas menus before normal crew actions;
  cover controls must account for both mouse and touch without dispatching
  commands to the previously selected crew member; the new cover controls
  capture an explicit actor ID instead.

## Endless Night: issues and proposed solutions

| Issue | Solution and acceptance |
| --- | --- |
| Shift 36 wins and later saves are rejected | Implement shift 37 coherently with `lastDay` dependencies, achievements, scheduling, roof scars and validation. Offer explicit continuation for old won saves without overwriting them. Raising the limit alone is not a finale. |
| Frozen time could stop combat or softlock | At minute 1140 (01:00), clamp only the clock. Continue fixed-step combat, stamina and cooldowns; pause remains normal. Save phase and timers. |
| Endless ghosts and grave gating are absent | Respawn ghosts for unpurged casualty graves at a bounded rate; never duplicate a living linked ghost. Handle new casualties and old unlinked graves. Temporary ghost removal must not satisfy grave purge. |
| Graves can cost more than available cash | Choose/document a finale-specific affordability mechanism, e.g. subsidized purging; preserve ordinary pre-finale pricing. Test zero cash and many graves. |
| Imperator and werewolf phases are absent | Explicit Imperator, werewolf, eating, Roadworks and celebration states. Imperator spawns on top floor, throws visible plasma grenades (30 staff/Patrol/Marcus damage, NPC KO) and sucks/twists/spits NPCs with terror/green goo. Transform once into 6,666-HP Suczygonov, retaining exact owner dialogue from `HANDOFF.md`. |
| Werewolf movement/combat and bait are absent | Idle/profile/front/sit/leap/walk/run animation; NPC ragdoll KO/injury; sitting venom four tiles, 60% hit, 20 damage. Track shaft corpse plus Dump-a-pee/poo combination explicitly, then downstairs eating for two minutes. |
| Roadworks and victory sequencing are absent | Unlock Roadworks from shift 36; call against eating werewolf; animate B2 operator entry from left, two roller passes and dialogue. Gate victory on graves and boss finish; run two-minute adult-only non-explicit lovers celebration, then credits. Reuse desktop outro. |
| Interrupted phases may duplicate bosses or rewards | Validate phase, positions, IDs, projectiles and timers; migrate optional fields. Round-trip every phase, old won saves and interruptions; make transitions/rewards idempotent. |

## Marcus: issues and proposed solutions

| Issue | Solution and acceptance |
| --- | --- |
| Summon lacks persistent XP | Store XP outside the current summon. Award 5 once per actual defeated enemy; thresholds `[0, 10, 25, 45, 70, 100, 140]`, seven-level cap. No kill XP for temporary KO, ghost respawn or Voss downing. |
| Stats and damage do not scale | Base 200 HP/stamina; +20 maxima per level above level 1, +1 pistol and +5 rocket/grenade damage. Shared calculations for UI/combat/validation; no unintended full heals. |
| Not integrated with crew controls | Crew-like roster with XP, level, HP/stamina and orders; retain separate identity, avoid crew-only job paths. Test mouse/touch/keyboard/focus and long copy. |
| Marcus has no explicit weapon/order selection | Reuse Star Patrol's target selection and explicit weapon-order model for pistol, rocket launcher, minigun, grenade, bomb, dynamite and poo mine. Show weapon availability, cost, cooldown and range before orders; retain Marcus-specific weapons/upgrades and validate target loss, movement and saves. |
| Level 3 Kungfuriior absent | 25 stamina, 100% selected-target KO for 30 seconds including ghosts; angry pose. Boss/ghost KO is temporary and cannot bypass finishing. Validate target before charging. |
| Level 5 Hide absent | 20 stamina; travel to door; restore 30 HP/stamina once on arrival, remain until ordered out; attackers drop targeting. Three-minute simulation cooldown. Save travel/hidden phases and cancellation. |
| Level 7 Revival absent | 50 stamina; full HP; three-minute simulation cooldown. Define incapacitated use explicitly; prevent spam or resets through loading/re-summoning. |
| Multiple damage paths lack consistent attribution | Preserve existing hit chances/friendly fire, share source attribution across pistol/rocket/grenade and enemy types. Test thresholds, caps, lost targets, old saves and repeat summons. |
| Weapons look detached and firing has no physical response | Scale firearm sprites down and anchor them to the wielder's hand; animate rifle recoil and small shooter displacement on shots. Cover Patrol, Marcus and other armed sprites, mirrored poses, animation and saves. |

## Star Patrol: issues and proposed solutions

| Issue | Solution and acceptance |
| --- | --- |
| Explosives primarily target aliens | Extend target resolution to eligible bosses/humans across UI, travel, charge deployment, cooldown, damage and save validation. Preserve alien behavior. Bombs: 50 boss damage; humans: existing injury behavior. |
| Attached charges may follow vanished/reused targets | Save target kind/ID and coordinates, define detachment/drop behavior explicitly. Follow stairs/floor/elevator changes; handle carrier death/KO, missing targets and saves. |
| New targets may lack visible charges | Render planted bombs, attached dynamite and fuse on each new human/boss target. Verify countdown/impact/position without mutating simulation in render. Existing supported targets already have visuals. |
| Mine attraction skips scripted branches | Attract eligible active reachable aliens within three floors at safe priority. Do not interrupt locked toilets, hostage sequences, carrying, elevators, departure, burning, dead/KO states. Resume behavior when attraction ends; test scripted types separately. |
| Commands may conflict with jobs or consume costs on failure | Check member availability, upgrade, stamina, cooldown, target and reachability before acceptance. Preserve selected-location placement and interrupted cleanup; save during travel/planting/attachment/fuse. |
| Rockets, grenades, bombs, mines and dynamite do not launch blast targets | On eligible explosion hits, sometimes apply a bounded arc up to two tile-heights; collide with the ceiling, bounce, descend and land into existing ragdoll/recovery rules. Respect walls/floors, KO/death, scripted boss immunity and blast damage. Persist motion safely; test launch/bounce/landing across targets and save/load. |

Implement and test shared behavior web-first, then port simulation, validation,
UI, renderer and localization together. Test old saves and interrupted actions
on both versions; keep desktop-specific features intact.

## Validation and deployment recovery

Latest owner addition: Fire Switch improvement, base price $1,000. Any crew
role can travel to the B1 engine-room switch and call the existing Fire Brigade.
Normal call fees, responders and firefighting behavior remain unchanged; the
upgrade does not require the separate Engine Modifications purchase.
Implemented in both source trees with saved travel and rejection coverage.

Local full suites on 2026-12-29: web 1,161 passed, 5 failed, 1 cancelled;
desktop 1,179 passed, 4 failed, 1 cancelled. Web failures reproduce on deployed
base `59d8236`: two economy, one fire-systems, one structural-damage and
Dump-a-poo/pee browser assertion; Patrol UI times out on base and current.
Desktop isolated tests reproduce Raperozaurus localization failure on base
`16b58d8`; Scorecarder and Dump flights pass isolated. Patrol UI times out
on base and current. Desktop intro test needed pixel sampling scaled for the
four-times backing canvas. Native Windows install/uninstall remain unverified.
Secret scanning, coordinated review and CodeQL tools were unavailable locally;
do not report them as passed.

Web: no build step. Push `main`, explicitly dispatch `pages.yml --ref main`
if automatic run returns `action_required`, watch to success, check live source.
Desktop: explicitly dispatch `windows.yml` on game branch; workflow installs
dependencies, tests, builds NSIS and uploads `Elevator-King-Windows-11`.
Watch completion, inspect actual artifact and publish installer with a release.
A successful build is not native install verification. Record run IDs/assets
in the deployment ledger; never infer success from a pushed commit.

### 2026-12-29 deployment

- Web production `main`: `6ef59139c052e802fc604c0f6edff0348c501c60`.
  GitHub Pages deployment workflow `52551307083` succeeded.
- Desktop game branch `feat/vale-voss-saga-recovery`:
  `eba1eb4857b587a53f039ed853fe9bca3d654d9e`.
  Windows workflow `52551310509` passed `npm test`, built NSIS and uploaded
  `Elevator-King-Windows-11/Elevator-King-1.0.0-Setup.exe` (121,041,817 bytes).
  SHA-256: `d57b35be9ea12615dc9f9e033990d78ec26ff00cb83ab628996da38e545e96aa`.
- Installer is published as prerelease `desktop-preview-2026.12.29` in the
  desktop repository. It is a preview; installation/uninstallation was not
  manually checked on Windows.
- Live Pages deployment succeeded, but this host could not resolve the public
  site hostname for a post-deploy HTTP check. Confirm from a normal network.
- The preview includes Fire Switch and wrapping Toilet Blow requirements.
  Endless Night, expanded Marcus/Patrol features and the newly approved
  Marcus loadout, weapon recoil and explosive ragdolls are still pending.

### Later animation deployment

- Web `main` commit `16c5ba47301be9304ee6c004ead869df6ef4d669` deployed
  successfully via Pages workflow `52555316518`. This host could not resolve
  the public Pages hostname for a post-deploy HTTP check.
- Desktop game commit `90a595bd9e4f152a2fa3a6630488a1b026787f77` passed
  Windows workflow `52555316908`, including `npm test` and the NSIS build.
  Prerelease `desktop-preview-2026.12.29-r2` contains
  `Elevator-King-1.0.0-Setup.exe` (121,042,255 bytes), SHA-256
  `49c91546ed8a03800f644278d5098747a707442e5f535e61d53d00ec1ea0a120`.
  Native Windows installation and uninstallation remain unverified.

### Weapon grips, Marcus bullets and hit reactions

- Web gameplay commit: `fc152c0cea80ab84414dd5c4d9e9a9833f0712ba`.
  Desktop port: `8eb0c6c006b341657ea1bc6f2390ff57b33390d1`.
  Both are also on `copilot/marcus-patrol-implementation`.
- Added visible connecting arms/hands for Marcus, Patrol, Bastards and invasion
  police. Marcus's mirrored pistol and smaller launcher remain attached while
  ducking, rolling and flinching; the rocket muzzle follows the new grip.
- Marcus fires saved, traveling handgun bullets instead of beams. Damage is
  applied after the 0.18-second flight, with existing damage, accuracy and fire
  interval retained. Misses, targets that move away or change floors, and
  elevator passengers are not hit. Bullets survive Marcus leaving and JSON
  save/load. Old saves migrate; legacy beams remain visual-only and expire.
- Added short horizontal flinches, impact flashes and small blood sprays for
  normal character drawing paths: visitors, crew, responders, builders,
  children, enemies, aliens, Patrol, police and Marcus. Alien/Slimey blood is
  green; ghost/shadow effects are cyan. Low effects quality omits blood.
- Reactions compare rendered HP and knockout/death state, without changing
  simulation RNG or saves. A character damaged before its first draw, damage
  fully healed between frames, and special carried/shaft-only poses may not
  show the new reaction. This is not a simulation-wide damage-event system.
- Focused web suite: 103 passed. Desktop counterpart: 105 passed; separate
  four-times-raster animation suite: 9 passed. The rocket test now suppresses
  incidental pistol fire to measure rocket damage alone. Browser canvas
  inspection confirmed grips and blood particles.
- Dedicated secret scanning, coordinated review and CodeQL were unavailable,
  not passed. Web revision `6ce52a7256180c46317df1c2baa016e76f13a822`
  deployed through Pages run `52561570948`; public HTTP verification was
  blocked by hostname resolution. Desktop revision
  `01c190e5c9aca52375334af594769e2b841eefa1` passed the full Windows workflow
  `52561573063`. Prerelease `desktop-preview-2026.12.29-r3` contains the
  121,043,285-byte installer (SHA-256
  `fc5a147e5b8757471227b5bf03ae83d7cd7c7b216ab8cbeb40ebdcfaaf204ccd`).
  Native Windows installation and uninstallation remain unverified.
- Door Combat, expanded Marcus progression/loadout, Endless Night and explosive
  ragdolls remain pending.

### Marcus explosives and Peselosaurus art

- Web `main` commit `1935aad80c44ee6bfc9207921fdcdbd7e010f2a5` deployed through
  Pages workflow `52651821122`, which succeeded.
- Marcus can order bombs, dynamite and mines through the existing Patrol
  upgrades. Charges and cooldowns persist across saves; Voss can be downed but
  still requires the existing finishing step. Elevator passengers take blast
  damage only when the cab doors are fully open.
- Peselosaurus sprites are smaller; the female has longer hair and a more
  distinct bust silhouette.
- Focused explosive, Voss, Peselosaurus and Marcus UI checks passed. The full
  web suite reported 1,203 passed, 6 failed and 3 cancelled; base comparison
  reproduced Marcus-render failures and multiple Patrol UI timeouts. The new
  Marcus explosive UI and standalone panel tests pass.
- Live HTTP verification remains blocked if this host cannot resolve the Pages
  hostname. Secret scanning and coordinated review/CodeQL tools were unavailable.

### Star Patrol explosives against NPCs

- Star Patrol can order grenades, bombs and dynamite against eligible human
  visitors and bosses. Blast damage uses the configured weapon damage; Voss
  bosses still require the existing finishing action.
- Attached dynamite tracks people and incidents through movement, elevator
  rides, saves and Porkhead-to-corpse transitions. Legacy numeric incident
  targets remain supported. Elevator passengers are damaged only while doors
  are open.
- Focused Patrol combat, dynamite, rendering, Voss and NPC-explosives UI tests
  passed. The longer existing Patrol UI test remains prone to its known timeout.
- Web `main` commit `79aff88dcaa5aa69a1c7d864ccac0b5bf8ff705e` deployed
  successfully through manual Pages run `52654824159`; the automatic push run
  ended `action_required` before starting jobs.
- Live HTTP verification could not resolve `wojtek0126.github.io` from this
  host. Secret scanning and coordinated review/CodeQL tools were unavailable;
  focused tests passed.

### Scripted-alien mine attraction

- Both Patrol and Marcus mines attract eligible scripted aliens within three
  floors. The nearest eligible mine is chosen; aliens travel by stairs, sniff
  for three seconds and resume their scene if the mine disappears.
- Hostage crises, toilet use, meals, showers, conversations, concerts,
  elevator journeys and departures take priority. Incapacitated, burning,
  restrained and grenade-carrying aliens are not drawn away from those states.
- Focused scripted-alien attraction, scene, elevator, fuse and save/load tests
  cover both mine owners. Desktop port and deployment are separate.
- Each active Patrol member's Crew card now has **PLACE POO MINE** when the
  upgrade is owned. Left-click or tap the destination to order that specific
  member; Escape cancels. The existing selected-member toolbar button remains.
  Desktop port remains pending.

### Marcus dropdowns

- The crew roster no longer replaces a focused Marcus select during periodic
  refreshes. Weapon, attack, explosive and Kungfuriior choices retain their
  selection and issue the chosen orders; mobile and desktop browser tests cover
  the refresh and selection behavior.
