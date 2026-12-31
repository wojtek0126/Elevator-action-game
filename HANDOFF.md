# Project handoff

Read this first if the previous thread or host is gone. The current recovery
instructions, active branches, preview installer and next steps are at the top
of [`CONTINUATION.md`](CONTINUATION.md). They supersede the historical status,
branch names and pending-work claims below. The original finale requirements
remain in the Endless Night section of this file.

## Goal

Finish the Vale–Voss saga web-first in `wojtek0126/Elevator-action-game`, then
port it to `wojtek0126/Elevator-king-desktop` and produce an installable build.

Owner's desktop decision: back up the latest desktop version first, build the new
desktop version from the web game, and list dropped desktop-only features in the
docs so they can be added back later.

Previous conversations:

- https://github.com/copilot/tasks/7de7b216-078b-4716-9623-3a1a9dcd6cb3
- https://github.com/copilot/tasks/62bad460-2d51-49d6-825d-0d5e2e02f7f1 (desktop)

## Historical status (2026-12-28)

| Item | State |
| --- | --- |
| Toilet Blow valve, Marcus grenades, Poo-tion splash | Deployed |
| Bastard waves on shifts 13 and 21 | Deployed |
| Shift 33 (Dietrich Voss) | Deployed |
| Shift 35 (Papa and Helmut Voss) | Deployed |
| Endless Night finale | Not implemented; spec below |
| Desktop port and installer | Web changes through `eced1d2` ported to desktop `4059383`; installer built, not released |
| Marcus and Star Patrol follow-up | Duck animation and shotgun projectiles implemented; Marcus progression, abilities and expanded Patrol explosives remain |

## Historical Marcus and Star Patrol follow-up

The ducking render fix is implemented in web commit `80b8fda` and desktop
commit `d59c5d4`. Shotgun slugs now travel to their stored hit or miss
destination and apply damage on impact; in-flight shots survive saves and
shooter removal. The remaining work below is **not implemented**. Implement
on the web first, then port and verify on desktop using `DESKTOP_SYNC.md`;
do not replace desktop-specific files.

- Star Patrol: allow grenades and planted bombs against bosses and humans, and
  allow dynamite attachment to them. Preserve the existing fuse, movement,
  friendly-fire and save/load behavior.
- Poo mines: selected Patrol members should travel to a player-chosen planting
  location, and aliens within three floors should be attracted. Existing
  attraction excludes some scripted alien states and types; complete and test
  those interactions without breaking their encounters. Bombs and existing
  attached dynamite are rendered; check visibility for each newly supported
  target.
- Marcus Vale: put him in the crew section with crew-like appearance and
  controls. Give him seven levels, persistent XP across saves and later calls,
  Star Patrol's XP thresholds and XP for defeating enemies. Maximum HP and
  stamina increase by 20 each per level; pistol damage increases by 1 and
  rocket and grenade damage by 5 each per level. Marcus grenades and the
  rocket upgrade already exist.
- Level 3: **Kungfuriior**, costs 25 stamina and knocks out one selected
  target, including ghosts, with 100% chance for 30 seconds; Marcus looks
  angry. Level 5: **Hide**, costs 20 stamina, restores 30 HP and 30 stamina,
  hides at a door until ordered out, and causes attackers to stop targeting
  him. Level 7: **Revival**, costs 50 stamina, restores all HP and has a
  three-minute simulation-time cooldown. Hide also has a three-minute cooldown;
  restoration happens once on arrival.

The agreed XP award is 5 per defeated enemy, with thresholds
`[0, 10, 25, 45, 70, 100, 140]`. Boss and ghost knockouts are temporary and
must not count as kills or bypass Voss finishing. Patrol bombs deal 50 damage
to bosses; humans use existing injury behavior. Preserve alien behavior.
Keep old saves loadable, and test mid-action saves, target loss, interrupted
actions, level caps, all three abilities, and web/desktop UI parity.

## Medic XP loop report

A reported desktop blackout caused an idle level-36 medic to repeatedly level
up. A matching loop was reproduced when a Shadow continuously damaged a nearby
patient: automatic healing awarded XP whenever the patient returned to full
HP, including every simulation tick. The work-in-progress fix limits those
awards during the same recent-damage episode and preserves the marker in saves.
The original report did not identify a Shadow, so other causes remain possible;
retain a save and note nearby incidents if it happens again.

## Changes shipped in this effort

Base: `08e99f0`. Use `git log 08e99f0..main` for full diffs.

| Commit | Change |
| --- | --- |
| `35c3bef`, `fa07583`, `d68cd17` | Saga requirements and recovery guidance. |
| `ea14414` | Poo-tion splash and unique ghost achievements. |
| `1b45d7c` | Toilet Blow valve and Marcus grenade training. |
| `f88bf95` | Shift 13 Bastard encounter, ghost abilities, shift 7 and 13 saves. |
| `f7b05c2` | Shift 21 Bastards (4 shotgun 250 HP, 2 machine gun 300 HP), idle/move/hit animations for Bastards and Slimey, better helicopter, flying bullets, toilet-blast knockout. |
| `a22d60e` | "Bon voyage to Scoorvoala" ($1,000; $750 per Slimey companion ghost) and toilet-blown firing penalty. |
| `7fc1b9c` | Bastard friendly fire; Marcus grenades target Bastards. |
| `8eb46ee` | Shift 21 starter save with $30,000 (`saves/`). |
| `224f328` | Shift 33/35 decisions recorded in `DESKTOP_SYNC.md`. |

## Branches

- `main`: deployed game. `feat/vale-voss-live-integration` tracks it.
- `wip/vale-voss-recovery-snapshot` (`8959343`): superseded, untested experiment.
  Reference only; do not merge.
- `feat/vale-voss-saga-recovery` (web): older attempt, also superseded.
- Desktop repository: `main` holds only the initial commit. The latest desktop
  development branch is `feat/vale-voss-saga-recovery`; check its remote head
  before starting. The pre-sync backup is
  `backup/pre-vale-voss-web-sync-20261229` (`2e88c9c`). Older backups:
  `backup/christmas-desktop-20261225` and `backup/pre-new-year-migration-20261225`.
  Take a new backup of `2e88c9c` before porting. No GitHub release exists.

## Build, test, deploy

- No build step or `package.json`. Test with `node --test tests/<file>`;
  `tests/patrol-ui.test.js` needs Chrome.
- Key files: `js/sim.js` (simulation and save validation), `js/config.js`,
  `js/render.js`, `js/app.js`, `js/locale.js` (Polish).
- Check `git ls-remote origin refs/heads/main` before pushing; others push too.
- After pushing `main`, the automatic Pages run ends `action_required`. Run
  `gh workflow run pages.yml --ref main`, then `gh run watch`.
- Site: https://wojtek0126.github.io/Elevator-action-game/

## Verification

- At the last gameplay change: 131 related tests and 3 targeted browser tests
  passed.
- Last full run (earlier): 1,140 passed, 4 failed (two in `economy`, one
  `fire-systems`, one `structural-damage`); they also fail on unmodified main.
- Secret scanning, automated code review and CodeQL were not available.
- The desktop Windows installer workflow succeeded for `4059383`:
  https://github.com/wojtek0126/Elevator-king-desktop/actions/runs/52428634416.
  Windows installation and uninstallation were not manually verified.

## Shifts 33 and 35

Requirements are in `DESKTOP_SYNC.md`, section "Vale–Voss saga recovery".
Tests: `tests/voss-waves.test.js`.

- Shift 35 stage two starts as soon as stage one falls.
- Downed bosses (0 HP) get up after 30 s with 1 HP unless finished from the
  context menu: throw down the shaft, or Dump-a-poo/pee (trained staff).
- Bosses visit the canteen after 5 in-game minutes; the manager can Poo-tion an
  eating boss (+10,000 joy), then the toilet valve turns him into the poo yeti.
- "Break the shower" is offered at any shower while a boss is alive.
- Assumed values (not specified): grenade Bastard 250 HP and 25 damage; clear
  rewards $/joy 5,000 (shift 33) and 10,000 (shift 35); Papa and Helmut leave
  Ditrich-type ghosts; shift 33/35 white-suit and red ghosts are tier III.
- Not implemented: police revolvers, staff knockouts, Hide-and-shoot training.

## Endless Night finale (owner's words, spelling kept)

> When shift 36 is over there will be final event called endless night. Shift 37
> normally goes and then at 1 am clock stops. Time stops The night and constant
> ghost appearances will continue until all graves are purged. Ghost imperator
> will appear who is humanoid with profile and front and idd moving animations.
> Appears on top floor. Throws plasma grenades 30hp damage into staff members
> star patrol and marcus vale and instant KO of npcs with , Sucks up NPCs twists
> them and spits causing them flee in terror covered in green ugly stinky goo.
> after defeating it will turn into ugly rotten smelly malformed werewolf who
> will say "i was the janitor of the very fround I see my cemetery grew". 6666hp
> will roam around the tower(it ragdolls npcs into KO or random injury, sits,
> leaps, walks, runs. when it sits it spits venom goo for 4 tiles 60% hit rate
> and 20hp damage). Way to kill it fast. You throw someone down the shaft dump a
> piss and dump a poo on it, then monster will run down the stairs to eat the
> corpse ("sniff sniff", "yummy" "my first roastbeef since 1649" and will get
> covered in poo and will sit there for 2 minutes and eat the corpse. There will
> be improvement "Roadworks" available from stage 36. manager will call
> roadworks on Suczygonov who is eating and engineer with with road roller will
> enter from left side of B2 and will roll over Suczygonov into bloody pulp and
> go back to do it again "Opps I forgot to fix over there" says roller operator.
> There will be script: people are all happy and female and male npcs including
> staff members are going to do elevator love, this lasts for 2 minutes then
> game over and credits screen emerges

### Reading of the spec (assumptions, not confirmed)

"idd" is idle, "fround" is ground, and Suczygonov is the werewolf. "KO of npcs
with ," is read as instant knockout. Elevator love reuses the existing
non-explicit lovers feature (`spawnLovers`) and involves adults only.

### Open questions

Ghost Imperator HP; what can damage the Imperator and werewolf; Roadworks price;
whether "2 minutes" is real or in-game time; whether only casualty graves count.
The owner authorized choosing balanced defaults for these unspecified details,
including Imperator HP. Record the chosen values and test their interactions
when implementing the finale; they have not yet been selected.

### Implementation notes

- `C.TUNING.lastDay` is 36 and `endShift` sets `s.won` there. Save validation
  rejects later days, and shift achievements and roof scars derive from it.
  Add shift 37 without breaking those or existing saves. Also provide a safe,
  explicit continuation for saves that already won at the end of shift 36;
  do not silently reset or overwrite a player's completed save.
- Shifts start at 06:00, so 1 AM is shift minute 1140.
- Graves are purged with `purgeCoffin` ($10,000 each); decide how the player
  affords this if money runs short.
- The desktop version has an existing outro and credits sequence. Integrate
  the finale with it rather than replacing desktop-specific presentation.
