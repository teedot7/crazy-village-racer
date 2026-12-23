// Bot difficulty levels and rival names. rubber = rubber-band strength (0 = none).
export const BOT_LEVELS = [
  { id: 'sunday', name: 'Sunday Driver', blurb: 'Admiring the hedges. Will wait for you.', skill: 0.1, topSpeedMul: 0.65, accelMul: 0.7, rubber: 0.6 },
  { id: 'learner', name: 'Learner', blurb: 'L-plates on, nerves showing.', skill: 0.3, topSpeedMul: 0.75, accelMul: 0.8, rubber: 0.5 },
  { id: 'local', name: 'Local', blurb: 'Knows every pothole. A fair race.', skill: 0.55, topSpeedMul: 0.86, accelMul: 0.9, rubber: 0.35 },
  { id: 'rallypro', name: 'Rally Pro', blurb: 'Sideways and very quick.', skill: 0.8, topSpeedMul: 0.95, accelMul: 1.0, rubber: 0.15 },
  { id: 'legend', name: 'Legend', blurb: 'No mercy and no waiting.', skill: 1, topSpeedMul: 1.05, accelMul: 1.1, rubber: 0 },
];

const RIVALS = [
  'Hedgerow Hattie', 'Muddy Mortimer', 'Cockpole Clem', 'Tractor Tilly', 'Flintwall Fred', 'Brambles Bea',
  'Pothole Percy', 'Lanehog Lionel', 'Dame Drizzle', 'Gravel Gus', 'Nettle Nora', 'Cider Cecil',
  'Vicarage Vera', 'Puddle Pip', 'Haybale Horace', 'Wellington Winnie',
];

export function rivalName(i) {
  const k = Math.abs(Math.trunc(i)) || 0, n = RIVALS.length, lap = Math.floor(k / n);
  return lap ? RIVALS[k % n] + ' ' + (lap + 1) : RIVALS[k % n];
}
