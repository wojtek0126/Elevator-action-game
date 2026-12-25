# Desktop synchronization handoff

## Edition and deployment

- The live Christmas web edition is `main` at
  `ff4524aedbfa4e0da77e75c626be3c7d608c4784`; the
  `backup/christmas-edition` branch points to the same revision.
- The requested New Year's Eve edition could not be located in the published
  repository branches. Do not claim it was recovered or substitute a guessed
  revision.
- GitHub Pages deploys on pushes to `main`. Keep Christmas live: do not merge
  this documentation branch into `main` or dispatch Pages as part of the
  desktop migration.

## Desktop project

The desktop repository is
<https://github.com/wojtek0126/Elevator-king-desktop>. Its actual desktop
application is on `copilot/create-installable-desktop-game` at
`293d1f65ec844c514d3281f3083eb9fcd1349805`, not on its initial-commit `main`.
The same revision is backed up as `backup/pre-new-year-migration-20261225`.
Work intended for the Christmas migration belongs on
`feat/christmas-web-migration`, based on that desktop revision.
The partial pixel-art renderer is recorded at desktop commit `246b136` on
that branch.

**Status:** desktop's human renderer has been adapted to Christmas-style
pixel sprites, with finer tower detail and additional walking poses. The
Christmas gameplay migration is not complete. A three-way preview using the documented earlier
web source `a311cfc87c9fde5e575e9335deb0b6e61f24d80f` reports conflicts
across simulation, rendering, UI, configuration and save validation.
Do not overwrite desktop files with the web files: desktop has its own
lighting, armory, toilets, saves, menus and other functionality.

## Integration checklist

1. Compare the live web revision above with the documented desktop upstream
   revision and the backed-up desktop code. Integrate the differences into
   desktop `game/` while preserving desktop-specific behavior. The owner waived
   compatibility with existing desktop saves; new saves must work.
2. Complete the pixel-art migration, including any remaining assets and
   animations. Preserve desktop weapons, bulbs, extra toilets, the desktop
   shell, options and offline security.
3. Merge rather than overwrite tests; run the web gameplay suite and desktop
   Node and browser integration suites, including save/load and installer
   checks. Validate an actual Windows installer on Windows.
4. Record the exact integrated web and desktop commits, unresolved differences,
   tests and installer status in both repositories. Publish changes on branches
   and leave Pages on the existing Christmas deployment.

Web tests: `node --test tests/*.test.js`. Desktop tests: `npm test` from the
desktop repository root. Consult the desktop README for setup and packaging.
The desktop Node suite passed 825 tests for the partial rendering work;
Christmas gameplay integration and Windows installer verification remain open.
