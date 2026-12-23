// Village landmarks: hand-laid pubs, churches, hall, school and lodge, in the HOUSES format of ashley.js.
// Layouts come from the laser scan and the mapped outlines; materials and openings were matched by eye.
//
// `ids`: mapped buildings each one replaces. Everything the ashley.js builder does not know is optional, so an
// unextended builder still draws a sound (plainer) building:
//   wing.roof / wing.slate   this wing's own roof colour / slates (or 'tin' = corrugated) instead of tiles
//   wing.flat                flat roof behind a low parapet (r is just above e)
//   wing.paint               wall colour laid over the wall material (painted brick, green corrugated iron)
//   wing.studs               [[side, [positions]], ...] black posts from ground to eaves
//   wing.timberGab           black framing on the white gable
//   wing.lancets             [[side, position, sill, width, height], ...] pointed-arch windows, metres above floor
//   wing.rooflights          [[side, position], ...]
//   win storey 2             window up in the gable, sill just above the eaves line
//   turret                   {u, v, w, y0, y1, top, sides, wall, roof, open}: shaft y0..y1, then a spire or cap to `top`
//   sign                     {side, pos, y, w, h, text, bg, fg}: board on a wall, y = its middle
//   post                     {x, z, face, h, text, bg, fg, legs}: free-standing sign, world position, `face` = direction [x, z]
//   piers                    [{x, z, w, h}]: white gate piers on a dark brick plinth, niche, stone cap and ball

const WHITE = 0xf1efe8, BLACK = 0x1d1b1a, SLATE = 0x6c7075, TARMAC = 0x6b6a67;

export const LANDMARKS = [
  { // The Horns: low white timber-framed inn, two dormers, slate-roofed bar wrapped round the right-hand end
    id: 'horns', name: 'The Horns', ids: [916476619], c: [-1135.94, -21.3], v: [.8221, .5693],
    roof: 0x7b4632, hung: 0x8a4d36, trim: 0x25211f, door: 0x1c1a19,
    wings: [
      { b: [-1.8, 6.6, 4.5, 9.4], e: 3.4, r: 6.5, ax: 'u', ends: ['gable', 'gable'], low: 'render', up: 'render', gab: 'render',
        win: [['f', .3, 0, .7, 1], ['f', 4.3, 0, 1.4, 3]], doors: [['f', 2.6, 1]], dormer: [[.2, .8], [4.2, .8]], studs: [['f', [-1.7, -.6, 1.2, 1.8, 3.4, 5.4, 6.5]], ['r', [4.6, 9.3]]] },
      { b: [-10.4, -1.7, 4.8, 9.2], e: 3.2, r: 5.8, ax: 'u', ends: ['gable', 'gable'], low: 'render', up: 'render', gab: 'render',
        win: [['f', -3.9, 0, 1.8, 4], ['f', -7.4, 0, 1.3, 3], ['l', 7, 0, 1, 2]], studs: [['f', [-10.3, -8.6, -6.2, -5.1, -2.7]]] },
      { b: [-1.8, 6.6, -.8, 4.9], e: 3.4, r: 6, ax: 'u', ends: ['gable', 'gable'], low: 'render', up: 'render', gab: 'render', win: [['b', 0, 0, 1.4, 3], ['b', 4, 0, 1.4, 3]], doors: [['b', 2.1, 1]] },
      { b: [6.2, 9.2, 2.9, 7.7], e: 4.4, r: 5.9, ax: 'v', ends: ['hip', 'hip'], low: 'render', up: 'render', gab: 'render', win: [['r', 4.2, 1, .8, 2]] },
      { b: [6.4, 10.6, 1.2, 9], e: 2.6, r: 4.1, ax: 'v', ends: ['hip', 'hip'], low: 'render', up: 'render', gab: 'render', roof: SLATE, slate: true,
        win: [['f', 9, 0, 1.4, 3], ['r', 7.3, 0, 1.4, 3], ['r', 4.7, 0, 1.4, 3]], doors: [['f', 7.4, 1]] },
      { b: [-9.7, -5.2, -9.2, 5], e: 2.4, r: 3.9, ax: 'v', ends: ['gable', 'gable'], low: 'render', up: 'render', gab: 'render', win: [['r', -2, 0, 1.4, 3], ['r', -6, 0, 1.4, 3], ['l', -4, 0, 1, 2]] },
    ],
    stacks: [[-1.4, 8.3, .55, .55, 7.3], [7, 6.5, 1.1, 1.1, 7.9], [5.4, 1.5, .6, .6, 7.2], [6.7, 2.1, .85, .85, 7.4]],
    sign: { side: 'f', pos: -9.2, y: 2.55, w: 1.5, h: .7, text: 'THE HORNS', bg: BLACK, fg: 0xd9c48a },
  },
  { // The Dew Drop Inn: flint front with brick corners, great end chimney, dormered brick wing behind
    id: 'dewdrop', name: 'The Dew Drop Inn', ids: [1127848352], c: [1206.72, -547.26], v: [-.9986, .0533],
    roof: 0x6f4c3a, hung: 0x6d4a39, trim: WHITE, door: 0x2a2a26,
    wings: [
      { b: [-5, 10.4, .6, 6.1], e: 4.1, r: 6.3, ax: 'u', ends: ['gable', 'gable'], low: 'flint', up: 'flint', gab: 'brick',
        win: [['f', -3.8, 1, 1, 2], ['f', -.6, 1, 1, 2], ['f', 5, 1, 1.1, 2], ['f', 8.4, 1, 1.1, 2], ['f', -.4, 0, 1.2, 2], ['f', 5.4, 0, 1.2, 2], ['f', 8.4, 0, 1.2, 2], ['b', -2.6, 0, 1.4, 3], ['b', -2.6, 1, 1.1, 2]], doors: [['f', 2.4, 1]] },
      { b: [10.3, 11.1, .55, 6.15], e: 4.1, r: 6.3, ax: 'u', ends: ['gable', 'gable'], low: 'brick', up: 'brick', gab: 'brick' },
      { b: [-10, -4.9, 1.1, 5.6], e: 2.7, r: 4.4, ax: 'u', ends: ['gable', 'gable'], low: 'brick', up: 'brick', gab: 'brick', win: [['f', -7.4, 0, 1.3, 3], ['l', 3.3, 0, 1, 2]] },
      { b: [-4.6, -2.2, 5.6, 7.1], e: 2.2, r: 3, ax: 'u', ends: ['hip', 'hip'], low: 'brick', up: 'brick', gab: 'brick', win: [['f', -3.4, 0, 1.2, 2]] },
      { b: [1.2, 6.4, -6.7, 1.2], e: 4.1, r: 6, ax: 'v', ends: ['gable', 'gable'], low: 'brick', up: 'brick', gab: 'brick', win: [['r', -4.6, 0, 1.2, 2], ['l', -4.8, 1, 1, 2], ['l', -4.8, 0, 1.2, 2]] },
      ...[-5, -2.4].map(v => ({ b: [4.4, 6.46, v - .75, v + .75], e: 4.35, r: 5.2, ax: 'u', ends: ['gable', 'gable'], low: 'brick', up: 'brick', gab: 'hung', win: [['r', v, 1, .9, 2]] })),
      { b: [6.3, 11.3, -3, .7], e: 2.1, r: 2.8, ax: 'u', ends: ['gable', 'gable'], low: 'board', up: 'board', gab: 'board', doors: [['b', 8.6, 2]] },
    ],
    stacks: [[11.25, 3.35, .8, 1.3, 8.3], [11.2, 3.35, .95, 2.3, 3.1], [-1, 3.35, .6, .9, 7.6], [.4, 3.35, .85, .9, 7.7], [3.8, -6.4, .8, .8, 7.2]],
    sign: { side: 'r', pos: 5.1, y: 3.1, w: 1.5, h: 1.2, text: 'THE DEW DROP INN', bg: 0x17243a, fg: 0xe0c878 },
  },
  { // Royal Oak: white-painted brick, gable to the lane, flat-roofed bar and porch on the car-park side
    id: 'royaloak', name: 'Royal Oak', ids: [807822003], c: [1363.94, 1471.34], v: [-.9206, .3904],
    roof: 0x5f473a, hung: 0x74432f, trim: BLACK, door: BLACK, sashes: true,
    wings: [
      { b: [-3.1, 1.7, -4.2, 3.95], e: 4.2, r: 6.7, ax: 'v', ends: ['gable', 'gable'], low: 'render', up: 'render', gab: 'render', win: [['l', -1.3, 1, 1, 2], ['l', 2.2, 0, 1.2, 1], ['b', -.8, 1, 1.1, 2]] },
      { b: [1, 4.4, -4.1, 3.9], e: 4.2, r: 5.9, ax: 'u', ends: ['gable', 'hip'], low: 'render', up: 'render', gab: 'render', win: [['f', 2.8, 1, 1.1, 2], ['f', 2.8, 0, .9, 1], ['r', 0, 1, 1, 2], ['b', 2.6, 0, 1.2, 2]] },
      { b: [4.3, 5.8, -3, 2.7], e: 2.6, r: 4, ax: 'u', ends: ['gable', 'gable'], low: 'render', up: 'render', gab: 'render' },
      { b: [-6.3, -3, -4.1, .3], e: 2.95, r: 3, ax: 'v', ends: ['gable', 'gable'], low: 'render', up: 'render', gab: 'render', roof: TARMAC, flat: true, win: [['l', -2, 0, 1.4, 1]], doors: [['f', -4.65, 1]], hood: true },
    ],
    stacks: [[-5.3, -3.4, .7, .7, 4]],
    sign: { side: 'l', pos: 1.7, y: 3.45, w: 2.7, h: .85, text: 'THE ROYAL OAK', bg: 0xa3242b, fg: 0xf0dca6 },
    post: { x: 1355, z: 1462, face: [-.91, -.41], h: 4.4, text: 'THE ROYAL OAK', bg: 0xe6e2c6, fg: 0x23452e, legs: 1 },
  },
  { // Knowl Hill Village Hall: tile-hung gabled front block, long roof sweeping down to the entrance, hall behind
    id: 'hall', name: 'Knowl Hill Village Hall', ids: [722876090], c: [1208.92, 1394.05], v: [.6127, .7903],
    roof: 0x5d4537, hung: 0x7a4432, trim: WHITE, door: WHITE,
    wings: [
      { b: [-5.8, 5.8, 3, 10.9], e: 4.9, r: 8.7, ax: 'u', ends: ['gable', 'gable'], low: 'brick', up: 'hung', gab: 'hung',
        win: [['f', 3.2, 1, 2.2, 3], ['l', 6, 1, 1.5, 2], ['l', 5.2, 0, 1.2, 2], ['r', 7, 1, 1.4, 2]], doors: [['l', 6.7, 1], ['l', 8.2, 1]] },
      { b: [-5.7, -.6, 6, 13.9], e: 2.5, r: 5.9, ax: 'u', ends: ['gable', 'gable'], low: 'brick', up: 'brick', gab: 'hung', win: [['f', -2.9, 0, 1.8, 3]], doors: [['l', 12.4, 1]], dormer: [[-3.2, 2.4]] },
      { b: [-5.1, 5.1, -12.4, 3.4], e: 2.9, r: 7.3, ax: 'v', ends: ['half', 'gable'], low: 'brick', up: 'brick', gab: 'brick',
        win: [['l', .3, 0, 2.6, 4], ['l', -3.6, 0, 2, 3], ['l', -7, 0, 2, 3], ['l', -10.2, 0, 2, 3], ['r', -1, 0, 2, 3], ['r', -5, 0, 2, 3], ['r', -9, 0, 2, 3]], rooflights: [['l', -.6], ['l', -2.4], ['l', -4.2]] },
      { b: [-4.6, 4.8, -14.3, -12.3], e: 2.4, r: 3.2, ax: 'u', ends: ['gable', 'gable'], low: 'brick', up: 'brick', gab: 'brick', win: [['b', 0, 0, 1.2, 2]] },
    ],
    stacks: [[-5.95, 10.3, .65, 1.1, 9.5]],
    post: { x: 1224.3, z: 1399.9, face: [.6127, .7903], h: 2.1, text: 'KNOWL HILL VILLAGE HALL', bg: 0xf4f3ee, fg: 0x1d2a3a, legs: 2 },
  },
  { // Saint Peter: red brick and stone, slate roofs, octagonal belfry and stone spire over the west gable
    id: 'stpeter', name: 'Saint Peter', ids: [807822006], c: [1338.73, 1354.89], v: [-.6265, -.7794],
    roof: SLATE, hung: SLATE, trim: 0xb7ab92, door: 0x4a3222, quoins: true,
    wings: [
      { b: [-6.7, 12.9, -5.5, 5.5], e: 6.3, r: 11.8, ax: 'u', ends: ['gable', 'gable'], low: 'brick', up: 'brick', gab: 'brick', slate: true,
        doors: [['r', 0, 2]], lancets: [...[-5, -1.6, 1.8, 5.2, 8.6].flatMap(u => [['f', u, 2, .8, 3], ['b', u, 2, .8, 3]]), ['r', 0, 3.6, 1.7, 4.2]] },
      { b: [-13.2, -6.5, -2.8, 2.7], e: 5.6, r: 9.1, ax: 'u', ends: ['gable', 'gable'], low: 'brick', up: 'brick', gab: 'brick', slate: true,
        lancets: [['f', -10.2, 1.9, .8, 2.8], ['b', -10.2, 1.9, .8, 2.8], ['l', 0, 2.4, 1.6, 3.6]] },
    ],
    turret: { u: 12.1, v: 0, w: 2.3, y0: 10, y1: 17.6, top: 25.4, sides: 8, wall: 'brick', roof: 0xa99c84, open: false },
  },
  { // St Paul's Mission Church: green corrugated-iron chapel with white pointed windows and a little bellcote
    id: 'stpaul', name: "St Paul's Mission Church", ids: [858929134], c: [76.5, 234.7], v: [.5812, -.8137],
    roof: 0x4b423e, hung: 0x1f4a3c, trim: 0x1a332b, door: 0x1f4a3c,
    wings: [
      { b: [-5.9, 5.9, -2.8, 2.8], e: 2.9, r: 5.5, ax: 'u', ends: ['gable', 'gable'], low: 'board', up: 'board', gab: 'board', slate: 'tin', paint: 0x1f4a3c,
        lancets: [-4.6, -2.1, 1, 4.2].flatMap(u => [['f', u, .95, .95, 1.75], ['b', u, .95, .95, 1.75]]) },
    ],
    turret: { u: 4.9, v: 0, w: .75, y0: 5.2, y1: 6.5, top: 7.2, sides: 4, wall: 'board', roof: 0x3a3533, open: true },
  },
  { // Sip and Spoke: brick below, scalloped tiles above, black-and-white gables, slate-roofed bay room at the end
    id: 'sipspoke', name: 'Sip and Spoke', ids: [486468012], c: [-27.33, 130.59], v: [-.4792, .8777],
    roof: 0x5e4636, hung: 0xa9532f, trim: 0xe9e2cd, door: 0x2c2723,
    wings: [
      { b: [-6.6, 5.6, -3.9, 3.4], e: 4.9, r: 7.9, ax: 'u', ends: ['half', 'gable'], low: 'brick', up: 'hung', gab: 'render', timberGab: true,
        win: [['f', -2.5, 1, 1.5, 3], ['f', 1.95, 0, .8, 1], ['l', 0, 1, 1.8, 3], ['b', -3, 0, 1.6, 3], ['b', 1, 0, 1.6, 3], ['b', -3, 1, 1.2, 2], ['b', 1, 1, 1.2, 2]], doors: [['f', -2.5, 1]] },
      ...[[-4.9, 1.5, 7.2], [-.1, 1.5, 7.2], [3.9, 1.7, 7.6]].map(([u, w, r]) => ({ b: [u - w, u + w, .6, 3.8], e: 4.9, r, ax: 'v', ends: ['gable', 'gable'], low: 'brick', up: 'hung', gab: 'render', timberGab: true, win: [['f', u, 1, 1.4, 2], ['f', u, 0, 2, 3]], hood: true })),
      { b: [-8.1, -6.4, -3.7, 3.5], e: 2.5, r: 3.5, ax: 'v', ends: ['hip', 'hip'], low: 'brick', up: 'brick', gab: 'brick', roof: SLATE, slate: true, win: [['f', -7.3, 0, 1.2, 2], ['l', 1.9, 0, 2.4, 4], ['l', -2.2, 0, 1.8, 3]], doors: [['l', -.2, 1]] },
      { b: [5.5, 8.2, -3.7, 2.6], e: 2.75, r: 2.8, ax: 'v', ends: ['gable', 'gable'], low: 'brick', up: 'brick', gab: 'brick', roof: TARMAC, flat: true, win: [['f', 6.5, 0, .9, 1]] },
    ],
    stacks: [[5.1, -.9, .7, 1.1, 9.5], [-4.6, -1.4, .7, 1, 9.1]],
  },
  { // white gate lodge: broad front gable, steep red roofs, clustered brick chimney, ball-topped gate piers
    id: 'lodge', name: 'Gate lodge', ids: [1283417507], c: [-866.2, 123.47], v: [-.9639, -.2664],
    roof: 0x97503b, hung: 0xa0553c, trim: 0x33281f, door: 0x6b4527,
    wings: [
      { b: [-5.2, 5.2, -4.7, 2.9], e: 3.9, r: 7.8, ax: 'u', ends: ['gable', 'gable'], low: 'render', up: 'render', gab: 'render',
        win: [['l', .3, 2, .9, 2], ['l', -2.1, 2, 1.2, 3], ['r', -.9, 2, 1.3, 3], ['l', -1, 0, 1.4, 3], ['r', -2.4, 0, 1.2, 2], ['f', 3.7, 0, 1.2, 2], ['b', -2.6, 0, 1.4, 3], ['b', 2.4, 0, 1.4, 3]], doors: [['r', .8, 1]] },
      { b: [-5.1, 2.1, -.5, 5.2], e: 3.2, r: 6.9, ax: 'v', ends: ['gable', 'gable'], low: 'render', up: 'render', gab: 'render', win: [['f', -1.5, 2, 1.9, 4], ['f', -1.5, 0, 1.8, 3]] },
    ],
    stacks: [[.4, -.9, 1.25, 1.05, 10.4]],
    piers: [{ x: -871.1, z: 113, w: 1.9, h: 6 }, { x: -874.1, z: 128.6, w: 1.9, h: 6 }],
  },
  { // Crazies Hill school: low, flat-roofed, well back behind the playground; openings are a reasonable guess
    id: 'school', name: 'Crazies Hill Primary School', ids: [916476635], c: [-1257.27, 45.65], v: [.7778, .6285],
    roof: TARMAC, hung: 0x7c6a5a, trim: WHITE, door: 0x1f4f9a,
    wings: [
      { b: [-10.8, 4.6, -6.6, 14.8], e: 3.25, r: 3.3, ax: 'v', ends: ['gable', 'gable'], low: 'brick', up: 'brick', gab: 'brick', flat: true, win: [['l', 11, 0, 2.6, 4], ['l', 6, 0, 2.6, 4], ['l', 1, 0, 2.6, 4], ['l', -4, 0, 2.6, 4], ['r', 3, 0, 2.4, 4], ['f', -8.4, 0, 2.6, 4]] },
      { b: [5.9, 14.8, -17.9, -1.4], e: 3.95, r: 4, ax: 'v', ends: ['gable', 'gable'], low: 'brick', up: 'brick', gab: 'brick', flat: true, win: [['r', -4.5, 0, 2.6, 4], ['r', -9.5, 0, 2.6, 4], ['r', -14.5, 0, 2.6, 4], ['f', 10.6, 0, 2.8, 4], ['b', 9.6, 0, 2.8, 4]], doors: [['f', 7, 2]] },
      { b: [-14.7, 6, -13.3, -6.4], e: 3.55, r: 3.6, ax: 'u', ends: ['gable', 'gable'], low: 'brick', up: 'brick', gab: 'brick', flat: true, win: [['l', -10.5, 0, 2.6, 4], ['b', -11, 0, 2.6, 4], ['b', -6, 0, 2.6, 4], ['b', -1, 0, 2.6, 4]] },
      { b: [4.4, 9.1, 7.6, 14.9], e: 2.95, r: 3, ax: 'v', ends: ['gable', 'gable'], low: 'brick', up: 'brick', gab: 'brick', flat: true, win: [['r', 11.2, 0, 2.6, 4], ['f', 6.8, 0, 2, 3]] },
      { b: [-5.7, .9, 14.7, 17.9], e: 2.95, r: 3, ax: 'u', ends: ['gable', 'gable'], low: 'brick', up: 'brick', gab: 'brick', flat: true, win: [['f', -4.2, 0, 1.6, 3]], doors: [['f', -1.6, 2]] },
    ],
  },
];
