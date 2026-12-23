// Packs data/*.json and data/*.bin into the two small files the game downloads: data/core.pack and data/land.pack.
// Run `node tools/pack-data.mjs` after changing anything in data/.
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { fileURLToPath } from 'url';
import { readLand } from '../js/pack.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data/'), read = f => fs.readFileSync(dir + f), json = f => JSON.parse(read(f));
const { trees, hedges, ...world } = json('world.json');
const zig = v => (v << 1 ^ v >> 31) & 65535, int16 = v => v << 16 >> 16;
const split = a => { const o = Buffer.alloc(a.length * 2); a.forEach((v, i) => { o[i] = v & 255; o[i + a.length] = v >> 8 & 255; }); return o; };

const raw = read(world.terrain.file), { nx, nz } = world.terrain, T = new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), D = new Uint16Array(T.length);
if (T.length !== nx * nz) throw Error('terrain size');
for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) D[k] = zig(int16(T[k] - (j ? i ? T[k - 1] + T[k - nx] - T[k - nx - 1] : T[k - nx] : i ? T[k - 1] : 0)));

// The game only asks how tall the growth is beside a road, and treats everything over 4 m alike: drop the rest.
const C = world.canopy, tall = Math.floor(4 / C.scale) + 1, src = read(C.file), canopy = Buffer.alloc(src.length), REACH = 24;
if (src.length !== C.nx * C.nz) throw Error('canopy size');
for (const r of world.roads) for (let s = 1; s < r.pts.length; s++) {
  const [ax, az] = r.pts[s - 1], [bx, bz] = r.pts[s], m = r.width / 2 + REACH, l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1, cell = (v, o) => (v - o) / C.cell;
  for (let j = Math.max(0, Math.floor(cell(Math.min(az, bz) - m, world.bounds.z0))); j <= Math.min(C.nz - 1, cell(Math.max(az, bz) + m, world.bounds.z0)); j++)
    for (let i = Math.max(0, Math.floor(cell(Math.min(ax, bx) - m, world.bounds.x0))); i <= Math.min(C.nx - 1, cell(Math.max(ax, bx) + m, world.bounds.x0)); i++) {
      const x = world.bounds.x0 + (i + .5) * C.cell, z = world.bounds.z0 + (j + .5) * C.cell, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2));
      if (Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t) <= m) canopy[j * C.nx + i] = Math.min(tall, src[j * C.nx + i]);
    }
}

const table = (a, delta) => {
  const c = delta.length, rows = a.length / c, o = new Uint16Array(a.length);
  for (let q = 0; q < c; q++) for (let i = 0; i < rows; i++) o[q * rows + i] = zig(a[i * c + q] - (delta[q] && i ? a[(i - 1) * c + q] : 0));
  return [{ rows, delta }, split(o)];
};
const [th, tb] = table(trees, [0, 0, 1, 0]), [hh, hb] = table(hedges, [1, 1, 0, 0]);
const head = Buffer.from(JSON.stringify({ terrain: { nx, nz }, canopy: canopy.length, trees: th, hedges: hh })), size = Buffer.from([head.length & 255, head.length >> 8]);
const land = Buffer.concat([size, head, split(D), canopy, tb, hb]);

// read it back before trusting it
const back = readLand(land), same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
if (!same(back.terrain, T) || !same(back.canopy, canopy) || !same(back.trees, trees) || !same(back.hedges, hedges)) throw Error('land.pack does not read back');

const core = Buffer.from(JSON.stringify({ ...world, shapes: json('houses.json').houses, looks: json('looks.json') }));
for (const [f, b] of [['core.pack', core], ['land.pack', land]]) { const z = zlib.gzipSync(b, { level: 9 }); fs.writeFileSync(dir + f, z); console.log(f, Math.round(z.length / 1024) + ' KB'); }
