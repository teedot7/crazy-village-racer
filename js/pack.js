// Reads the packed world: data/core.pack (what the menu needs) and data/land.pack (heights, trees and hedges).
// tools/pack-data.mjs makes both from the plain files beside them. Works in the browser and in node.

export async function gunzip(res) {
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
/** low bytes first, then high bytes */
const u16 = (b, at, n) => { const o = new Uint16Array(n); for (let i = 0; i < n; i++) o[i] = b[at + i] | b[at + n + i] << 8; return o; };
const unzig = v => v >>> 1 ^ -(v & 1);

/** land.pack -> {terrain: Uint16Array, canopy: Uint8Array, trees, hedges} */
export function readLand(buffer) {
  const b = new Uint8Array(buffer), hl = b[0] | b[1] << 8, h = JSON.parse(new TextDecoder().decode(b.subarray(2, 2 + hl)));
  let at = 2 + hl;
  const { nx, nz } = h.terrain, n = nx * nz, t = u16(b, at, n); at += n * 2;
  // each height is stored as its difference from what its three neighbours suggest
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) t[k] = unzig(t[k]) + (j ? i ? t[k - 1] + t[k - nx] - t[k - nx - 1] : t[k - nx] : i ? t[k - 1] : 0);
  const canopy = b.slice(at, at + h.canopy); at += h.canopy;
  const table = ({ rows, delta }) => {
    const c = delta.length, o = new Int16Array(rows * c), v = u16(b, at, rows * c); at += rows * c * 2;
    for (let q = 0; q < c; q++) for (let i = 0, p = 0; i < rows; i++) { const x = unzig(v[q * rows + i]) + (delta[q] ? p : 0); o[i * c + q] = p = x; }
    return o;
  };
  return { terrain: t, canopy, trees: table(h.trees), hedges: table(h.hedges) };
}
