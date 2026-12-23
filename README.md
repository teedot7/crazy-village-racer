# Crazy Village Racer

A racing game around Crazies Hill and Cockpole Green, built from real map data. It runs in the browser with no build step.

## Play

You need [Node.js](https://nodejs.org). From this folder:

```
node server.mjs
```

Then open http://localhost:5174.

Street View mode is optional and needs your own Google Maps key: copy `config.example.js` to `config.local.js` and put the key in there. That file is ignored by git, so the key never gets uploaded.

## Play on a phone

Put the phone on the same Wi-Fi as your computer, then run:

```
node server.mjs --lan
```

Open one of the addresses it prints in the phone's browser, and turn the phone sideways. Windows may show a firewall prompt the first time: allow Node.js on private networks.

With `--lan`, anyone on the network can load the game. Your Google Maps key is only ever sent to this computer, so Street View is not available on the phone.

The Graphics setting is Auto by default, which picks the faster, plainer picture on phones and tablets.

## What's where

- `js/` – the game. `buildings.js` makes the houses, `ashley.js` is the hand-built Ashley Hill Place, `nature.js` the trees and hedges.
- `data/` – the village: ground heights, tree heights, roads and buildings.
  The game downloads the two small `.pack` files made from the rest. **After changing anything else in `data/`, run `node tools/pack-data.mjs`**, or the change will not show.
- `tools/` – scripts that made the files in `data/`.
- `CONTRACT.md` – how the parts of the code fit together.

## Credits

- Map data © OpenStreetMap contributors, available under the [Open Database Licence](https://www.openstreetmap.org/copyright).
- Contains OS data © Crown copyright and database right 2026.
- Ground, tree and hedge heights: Environment Agency LIDAR, under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
- [three.js](https://threejs.org), MIT licence (see `vendor/THREE-LICENSE`).
