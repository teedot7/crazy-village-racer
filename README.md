# Village Racer

A racing game around Crazies Hill and Cockpole Green, built from real map data. It runs in the browser with no build step.

## Play

You need [Node.js](https://nodejs.org). From this folder:

```
node server.mjs
```

Then open http://localhost:5174.

Street View mode is optional and needs your own Google Maps key: copy `config.example.js` to `config.local.js` and put the key in there. That file is ignored by git, so the key never gets uploaded.

## What's where

- `js/` – the game. `buildings.js` makes the houses, `ashley.js` is the hand-built Ashley Hill Place, `nature.js` the trees and hedges.
- `data/` – the village: ground heights, tree heights, roads and buildings.
- `tools/` – scripts that made the files in `data/`.
- `CONTRACT.md` – how the parts of the code fit together.

## Credits

- Map data © OpenStreetMap contributors, available under the [Open Database Licence](https://www.openstreetmap.org/copyright).
- Contains OS data © Crown copyright and database right 2026.
- Ground, tree and hedge heights: Environment Agency LIDAR, under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
- [three.js](https://threejs.org), MIT licence (see `vendor/THREE-LICENSE`).
