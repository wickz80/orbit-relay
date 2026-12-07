# Orbit Relay

Private source for the five-level maze chase in Wix Lab. The game ships as part
of the lab dashboard container and is playable at `/lab/orbit-relay/`.

`public/engine.mjs` defines the seeded levels and deterministic game loop.
`public/game.mjs` renders the canvas and turns swipes, tilt, and keyboard input
into movement commands. `record.mjs` replays submitted inputs, then persists
the fastest completed run in `DATA_DIR/orbit-relay-record.json`.

Run locally with Node.js 24 using `node server.mjs`. Run `node --test` to
verify all five sectors, record validation, and persistence after restart.
The store expects one writer process per data directory.

Wix Lab imports a pinned copy of this repository into its dashboard image.
Make game changes here, then use the dashboard’s import script and open a
release PR. The dashboard records the imported source commit.
