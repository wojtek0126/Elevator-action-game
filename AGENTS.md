Start with [`HANDOFF.md`](HANDOFF.md) for current status and pending work.

# Desktop synchronization

This repository is the web game, not the desktop application.

Before porting changes to `wojtek0126/Elevator-king-desktop`, read
[`DESKTOP_SYNC.md`](DESKTOP_SYNC.md). It records source commits, implementation
locations, save compatibility and acceptance checks for the separate desktop task.

Keep desktop packaging, platform integration and desktop-only artwork intact.
Port coherent features rather than replacing the desktop tree with the web tree.
Update the sync ledger when a source feature is ported; do not mark a feature
synced or released without the desktop commit and verification.
