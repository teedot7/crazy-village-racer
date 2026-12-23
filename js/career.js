// Championship, achievements, car shop and stats. Coins are pretend: no real money anywhere.
// note(type,value): 'drift' score | 'speed' m/s (or {mph}) | 'garage' id (or {id,total}) |
// 'token' tokens found so far (or a token id string, or {found,total}) | 'track' | 'distance' metres since last call | 'photo'
import { rivalName } from './bots.js';

const KEY = 'villageRacer.career', VERSION = 1;
export const STARTERS = ['hatch', 'rally', 'classic', 'tractor', 'van', 'f1', 'wrc'];
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
const COINS = [120, 80, 60, 45, 35, 25, 20, 15];
const CUP_BONUS = [300, 200, 120];
const GARAGES = 9, TOKENS = 30, TON = 44.704, MILE = 1609.344;

// circuit = index into the built-in circuits (wraps if there are fewer)
const ev = (id, name, circuit, laps, rivals, level, time, weather) => ({ id, name, circuit, laps, rivals, level, time, weather });
export const CUPS = [
  { id: 'fete', name: 'Village Fête Cup', blurb: 'Bunting, tombola and a gentle scrap.', events: [
    ev('fete1', 'Coconut Shy Sprint', 0, 2, 3, 0, 'day', 'clear'),
    ev('fete2', 'Tombola Trophy', 2, 2, 4, 0, 'day', 'clear'),
    ev('fete3', 'Cream Tea Run', 3, 3, 4, 1, 'sunset', 'clear'),
    ev('fete4', 'Fête Grand Prix', 1, 1, 5, 1, 'sunset', 'fog'),
  ] },
  { id: 'harvest', name: 'Harvest Rally', blurb: 'Mud on the road and a tractor somewhere.', events: [
    ev('harvest1', 'Stubble Dash', 3, 3, 4, 1, 'day', 'rain'),
    ev('harvest2', 'Combine Chase', 4, 3, 5, 2, 'day', 'fog'),
    ev('harvest3', 'Conker Classic', 2, 3, 5, 2, 'sunset', 'rain'),
    ev('harvest4', 'Harvest Moon Rally', 1, 2, 6, 2, 'night', 'clear'),
  ] },
  { id: 'legends', name: 'Legends Night', blurb: 'Headlights on. No favours.', events: [
    ev('legends1', 'Lantern Lap', 4, 4, 5, 3, 'night', 'clear'),
    ev('legends2', 'Owl Hoot Challenge', 5, 4, 6, 3, 'night', 'fog'),
    ev('legends3', 'Midnight Downpour', 0, 5, 7, 4, 'night', 'rain'),
    ev('legends4', 'The Legends Final', 1, 2, 7, 4, 'night', 'rain'),
  ] },
];
const EVENTS = CUPS.flatMap(c => c.events);

const ach = (id, name, desc, coins) => ({ id, name, desc, coins });
export const ACHIEVEMENTS = [
  ach('firstwin', 'First Past the Post', 'Win a race.', 100),
  ach('podium', 'Rosette Winner', 'Finish in the top three.', 50),
  ach('tenraces', 'Regular Fixture', 'Finish 10 races.', 100),
  ach('tenwins', 'Parish Champion', 'Win 10 races.', 250),
  ach('drift', 'Sideways Past the Hedge', 'Score 2,000 in one drift.', 75),
  ach('bigdrift', 'Hedge Trimmer', 'Score 10,000 in one drift.', 200),
  ach('ton', 'The Ton', 'Reach 100 mph.', 100),
  ach('wrongpub', 'Wrong Pub', 'Pull in at a pub that is not The Horns.', 50),
  ach('slowwin', 'Slow and Steady', 'Win in the tractor or the milk float.', 200),
  ach('builder', 'Parish Surveyor', 'Build a custom track.', 100),
  ach('garages', 'Grand Tour', 'Visit every garage.', 200),
  ach('tokens10', 'Treasure Hunter', 'Find 10 hidden tokens.', 75),
  ach('tokens', 'Nothing Left Unturned', 'Find all the hidden tokens.', 300),
  ach('photo', 'Say Cheese', 'Take a photo.', 25),
  ach('miles10', 'Sunday Drive', 'Drive 10 miles.', 75),
  ach('miles100', 'Lane Veteran', 'Drive 100 miles.', 300),
  ach('night', 'Night Owl', 'Win a championship event at night.', 100),
  ach('rain', 'Puddle Master', 'Win a championship event in the rain.', 100),
  ach('legend', 'Giant Slayer', 'Win against Legend bots.', 250),
  ach('shopper', 'New Set of Wheels', 'Buy a car.', 50),
  ach('cup_fete', 'Fête Trophy', 'Win the Village Fête Cup.', 150),
  ach('cup_harvest', 'Harvest Trophy', 'Win the Harvest Rally.', 250),
  ach('cup_legends', 'Legend of the Lanes', 'Win Legends Night.', 500),
  ach('sweep', 'Clean Sweep', 'Win all twelve championship events.', 500),
];

/* ---------- save ---------- */
const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
const num = v => Number.isFinite(v) && v > 0 ? v : 0;
const strs = v => Array.isArray(v) ? [...new Set(v.filter(s => typeof s === 'string'))] : [];
const STATS = ['races', 'wins', 'podiums', 'distance', 'topSpeed', 'bestDrift', 'photos', 'tracks', 'tokens', 'earned'];

function load() {
  let d = {};
  try { d = obj(JSON.parse(localStorage.getItem(KEY))); } catch {}
  if (d.version !== VERSION) d = {};
  const s = { version: VERSION, coins: Math.floor(num(d.coins)), owned: strs(d.owned), got: strs(d.got), wonCircuits: strs(d.wonCircuits), garages: strs(d.garages), tokenIds: strs(d.tokenIds), stats: {}, events: {}, bonus: strs(d.bonus) };
  for (const k of STATS) s.stats[k] = num(obj(d.stats)[k]);
  for (const e of EVENTS) {
    const r = obj(obj(d.events)[e.id]);
    if (Number.isInteger(r.position) && r.position > 0 && Array.isArray(r.rivals))
      s.events[e.id] = { position: r.position, rivals: r.rivals.slice(0, 8).map(num) };
  }
  return s;
}

const pointsFor = p => POINTS[p - 1] || 0;
const eventRivals = i => rivalName(i);
function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

const CSS = `
.vc{--green:#14402a;--cream:#f4eedc;--red:#c4161c;--ink:#1c1c18;position:fixed;inset:0;z-index:20;background:var(--green);color:var(--ink);display:flex;flex-direction:column;gap:8px;padding:10px;pointer-events:auto;font:14px/1.35 "Segoe UI",system-ui,sans-serif}
.vc[hidden]{display:none}
.vc *{box-sizing:border-box}
.vc h1,.vc h2,.vc h3{margin:0;font-family:"Gill Sans","Gill Sans MT","Trebuchet MS",sans-serif;text-transform:uppercase;letter-spacing:.04em}
.vc button{font:inherit;cursor:pointer;color:var(--ink);background:var(--cream);border:2px solid var(--green);border-radius:8px;padding:8px 14px;font-weight:700;touch-action:manipulation}
.vc button:disabled{opacity:.45;cursor:default}
.vc button:focus-visible{outline:4px solid #f2c200;outline-offset:2px}
.vc-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;color:var(--cream);border:3px solid var(--cream);border-radius:12px;box-shadow:0 0 0 3px var(--red);padding:6px 12px;margin:3px}
.vc-coins{font-weight:800;font-size:18px;color:#f2c200}
.vc-tabs{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}
.vc .vc-tabs button[aria-selected=true]{background:var(--red);color:#fff;border-color:#fff}
.vc-body{flex:1;min-height:0;overflow:auto;display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(min(290px,100%),1fr));align-content:start;padding:2px}
.vc-card{background:var(--cream);border:3px solid var(--ink);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:6px}
.vc-card h2{font-size:16px;color:var(--green);border-bottom:3px double var(--green)}
.vc-card p{margin:0}
.vc .vc-event{text-align:left;background:#fffaf0;display:flex;flex-direction:column;font-weight:400}
.vc-card table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
.vc-card td{padding:1px 6px;border-bottom:1px solid #14402a44}
.vc-card tr.me{background:#f2c20066;font-weight:700}
.vc-done{box-shadow:inset 0 0 0 3px #f2c200}
.vc-locked{opacity:.6}
.vc-toasts{position:fixed;top:64px;left:0;right:0;z-index:30;display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none;font:700 14px "Segoe UI",system-ui,sans-serif}
.vc-toasts div{background:#14402a;color:#f4eedc;border:3px solid #f2c200;border-radius:8px;padding:6px 16px}
body.touch .vc{padding:calc(8px + env(safe-area-inset-top)) calc(8px + env(safe-area-inset-right)) env(safe-area-inset-bottom) calc(8px + env(safe-area-inset-left));-webkit-user-select:none;user-select:none}
body.touch .vc button{min-height:44px}
body.touch .vc-body{overscroll-behavior:contain;padding-bottom:8px}
body.touch .vc-toasts{top:calc(64px + env(safe-area-inset-top))}
@media (max-height:500px){body.touch .vc{gap:6px}body.touch .vc-head{padding:2px 10px}body.touch .vc h1{font-size:18px}body.touch .vc .vc-tabs button{padding:4px 12px}}
@media (max-width:420px){body.touch .vc .vc-tabs button{padding:6px 10px}}
`;

export function createCareer(root, { world, carTypes = [], botLevels = [] } = {}) {
  const save = load(), handlers = {}, stats = save.stats;
  const emit = (t, v) => (handlers[t] || []).forEach(f => f(v));
  let tab = 'Championship', isOpen = false, unsavedDistance = 0, lastFocus = null;

  const persist = () => { unsavedDistance = 0; try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };
  const addCoins = n => { save.coins += n; stats.earned += n; };
  const isUnlocked = id => STARTERS.includes(id) || save.owned.includes(id);
  const carName = id => carTypes.find(c => c.id === id)?.name || id;
  const price = c => c.price > 0 ? Math.round(c.price) : Math.max(300, Math.round(((c.topSpeed || 40) * 20 + (c.accel || 10) * 30 - 400) / 50) * 50);

  /* ---------- DOM ---------- */
  const el = (tag, cls, text, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e; };
  const button = (cls, text, parent, fn) => { const b = el('button', cls, text, parent); b.type = 'button'; b.addEventListener('click', fn); return b; };
  el('style', null, CSS, document.head);
  const view = el('section', 'vc', null, root);
  view.hidden = true; view.setAttribute('role', 'dialog'); view.setAttribute('aria-modal', 'true'); view.setAttribute('aria-label', 'Career');
  const head = el('header', 'vc-head', null, view);
  el('h1', null, 'Career', head);
  const coinEl = el('span', 'vc-coins', '', head);
  const closeBtn = button('', 'Close (Esc)', head, () => close());
  const tabBar = el('nav', 'vc-tabs', null, view); tabBar.setAttribute('role', 'tablist');
  const body = el('div', 'vc-body', null, view);
  const tabs = ['Championship', 'Achievements', 'Car shop', 'Stats'].map(name => {
    const b = button('', name, tabBar, () => { tab = name; render(); });
    b.setAttribute('role', 'tab');
    return { name, b };
  });
  const toasts = el('div', 'vc-toasts', null, root); toasts.setAttribute('role', 'status');
  function toast(text) {
    const t = el('div', null, text, toasts);
    setTimeout(() => t.remove(), 3500);
  }

  /* ---------- rules ---------- */
  function grant(id, out) {
    if (save.got.includes(id)) return;
    const a = ACHIEVEMENTS.find(x => x.id === id);
    save.got.push(id); addCoins(a.coins); out.push(a.name);
    toast('Achievement: ' + a.name + ' (+' + a.coins + ' coins)');
  }

  function circuitFor(event) {
    const all = world?.circuits || [], built = all.filter(c => !c.custom), list = built.length ? built : all;
    return list.length ? list[event.circuit % list.length] : null;
  }

  const cupDone = cup => cup.events.every(e => save.events[e.id]);
  const cupOpen = i => i === 0 || cupDone(CUPS[i - 1]);
  const eventOpen = (ci, ei) => cupOpen(ci) && (ei === 0 || !!save.events[CUPS[ci].events[ei - 1].id]);

  /** table rows sorted by points; ties go to the player */
  function standings(cup) {
    const count = Math.max(...cup.events.map(e => e.rivals));
    const rows = [{ name: 'You', points: 0, isPlayer: true }];
    for (let i = 0; i < count; i++) rows.push({ name: eventRivals(i), points: 0, isPlayer: false });
    for (const e of cup.events) {
      const r = save.events[e.id];
      if (!r) continue;
      rows[0].points += pointsFor(r.position);
      r.rivals.forEach((p, i) => { if (rows[i + 1]) rows[i + 1].points += p; });
    }
    return rows.sort((a, b) => b.points - a.points || b.isPlayer - a.isPlayer);
  }
  const cupPlace = cup => cupDone(cup) ? standings(cup).findIndex(r => r.isPlayer) + 1 : 0;

  /** hand the other finishing places to the named rivals, earlier names tending to do better */
  function rivalPoints(event, position, total) {
    const n = Math.min(event.rivals, Math.max(0, total - 1));
    const order = Array.from({ length: n }, (_, i) => ({ i, k: i + (hash(event.id + ':' + i + ':' + stats.races) % 1000) / 250 })).sort((a, b) => a.k - b.k);
    const out = new Array(n).fill(0);
    let place = 1;
    for (const r of order) { if (place === position) place++; out[r.i] = pointsFor(place++); }
    return out;
  }

  function raceFinished({ circuitId, mode, position, total, carId, levelId, eventId } = {}) {
    const result = { coins: 0, unlocks: [], achievements: [] };
    const before = save.coins;
    const racing = mode === 'race' && total > 1 && position >= 1;
    const won = racing && position === 1;
    stats.races++;
    if (racing) {
      if (won) stats.wins++;
      if (position <= 3) stats.podiums++;
      addCoins(COINS[position - 1] || 10);
    } else addCoins(20);

    if (won && circuitId != null && !save.wonCircuits.includes(String(circuitId))) {
      save.wonCircuits.push(String(circuitId)); addCoins(150);
    }

    let ci = -1, ei = -1;
    CUPS.forEach((c, i) => c.events.forEach((e, j) => { if (e.id === eventId) { ci = i; ei = j; } }));
    // career events only score in a car you have in career
    if (ci >= 0 && racing && eventOpen(ci, ei) && (carId == null || isUnlocked(carId))) {
      const cup = CUPS[ci], event = cup.events[ei], old = save.events[event.id], wasDone = cupDone(cup);
      if (!old || position < old.position) save.events[event.id] = { position, rivals: rivalPoints(event, position, total) };
      if (!wasDone && cupDone(cup) && cupOpen(ci + 1) && CUPS[ci + 1]) result.unlocks.push(CUPS[ci + 1].name);
      else if (!old && cup.events[ei + 1]) result.unlocks.push(cup.events[ei + 1].name);
      const place = cupPlace(cup);
      if (place >= 1 && place <= 3) {
        // trophy money: paid once per cup, topped up if you later do better
        const paid = CUP_BONUS.findIndex((_, i) => save.bonus.includes(cup.id + (i + 1)));
        if (paid < 0 || place < paid + 1) {
          addCoins(CUP_BONUS[place - 1] - (paid < 0 ? 0 : CUP_BONUS[paid]));
          save.bonus = save.bonus.filter(b => !b.startsWith(cup.id)).concat(cup.id + place);
          result.unlocks.push(['Gold', 'Silver', 'Bronze'][place - 1] + ' trophy: ' + cup.name);
        }
      }
      if (place === 1) grant('cup_' + cup.id, result.achievements);
      if (won && event.time === 'night') grant('night', result.achievements);
      if (won && event.weather === 'rain') grant('rain', result.achievements);
      if (EVENTS.every(e => save.events[e.id]?.position === 1)) grant('sweep', result.achievements);
    }

    if (won) {
      grant('firstwin', result.achievements);
      if (/tractor|milk|float/i.test(carId + ' ' + carName(carId))) grant('slowwin', result.achievements);
      if (levelId === 'legend') grant('legend', result.achievements);
    }
    if (racing && position <= 3) grant('podium', result.achievements);
    if (stats.races >= 10) grant('tenraces', result.achievements);
    if (stats.wins >= 10) grant('tenwins', result.achievements);
    result.coins = save.coins - before;
    persist();
    if (isOpen) render();
    return result;
  }

  function note(type, value) {
    const out = [], o = obj(value);
    if (type === 'distance') {
      const d = num(value);
      stats.distance += d; unsavedDistance += d;
      if (stats.distance >= 10 * MILE) grant('miles10', out);
      if (stats.distance >= 100 * MILE) grant('miles100', out);
      if (!out.length && unsavedDistance < 500) return out; // called often: don't write every frame
    } else if (type === 'speed') {
      const v = num(o.mph) ? o.mph * MILE / 3600 : num(value);
      const better = v > stats.topSpeed;
      if (better) stats.topSpeed = v;
      if (v >= TON - 0.01) grant('ton', out);
      if (!out.length && !(better && v > 10)) return out;
      if (!out.length) { unsavedDistance += 20; if (unsavedDistance < 500) return out; }
    } else if (type === 'drift') {
      const v = num(o.score ?? value);
      stats.bestDrift = Math.max(stats.bestDrift, v);
      if (v >= 2000) grant('drift', out);
      if (v >= 10000) grant('bigdrift', out);
    } else if (type === 'garage') {
      const id = typeof value === 'string' ? value : o.id;
      if (!id) return out;
      if (!save.garages.includes(id)) save.garages.push(id);
      if (id === 'dewdrop' || id === 'royaloak') grant('wrongpub', out);
      if (save.garages.length >= (num(o.total) || GARAGES)) grant('garages', out);
    } else if (type === 'token') {
      const id = typeof value === 'string' ? value : typeof o.id === 'string' ? o.id : null;
      if (id && !save.tokenIds.includes(id)) save.tokenIds.push(id);
      stats.tokens = Math.max(stats.tokens, save.tokenIds.length, num(o.found ?? value));
      if (stats.tokens >= 10) grant('tokens10', out);
      if (stats.tokens >= (num(o.total) || TOKENS)) grant('tokens', out);
    } else if (type === 'track') { stats.tracks++; grant('builder', out); }
    else if (type === 'photo') { stats.photos++; grant('photo', out); }
    else return out;
    persist();
    return out;
  }

  function buy(carId) {
    const car = carTypes.find(c => c.id === carId);
    if (!car || isUnlocked(carId) || save.coins < price(car)) return false;
    save.coins -= price(car); save.owned.push(carId);
    grant('shopper', []);
    persist();
    if (isOpen) render();
    return true;
  }

  function startEvent(ci, ei) {
    const e = CUPS[ci].events[ei], c = circuitFor(e);
    if (!c || !eventOpen(ci, ei)) return;
    const level = botLevels[Math.min(e.level, botLevels.length - 1)];
    hide();
    emit('startEvent', { eventId: e.id, circuitId: c.id, laps: e.laps, rivals: e.rivals, levelId: level?.id, time: e.time, weather: e.weather });
  }

  /* ---------- tabs ---------- */
  const card = (title, cls) => { const c = el('div', 'vc-card' + (cls ? ' ' + cls : ''), null, body); el('h2', null, title, c); return c; };
  const RENDER = {
    Championship() {
      CUPS.forEach((cup, ci) => {
        const place = cupPlace(cup);
        const c = card(cup.name, (cupOpen(ci) ? '' : 'vc-locked') + (place && place <= 3 ? ' vc-done' : ''));
        el('p', null, !cupOpen(ci) ? 'Finish the ' + CUPS[ci - 1].name + ' to unlock.' : place ? (place <= 3 ? ['🏆 Gold', '🥈 Silver', '🥉 Bronze'][place - 1] + ' trophy' : 'Finished ' + place + 'th. Retry events to improve.') : cup.blurb, c);
        cup.events.forEach((e, ei) => {
          const track = circuitFor(e), r = save.events[e.id];
          const b = button('vc-event', '', c, () => startEvent(ci, ei));
          b.disabled = !track || !eventOpen(ci, ei);
          el('strong', null, e.name + (r ? ' · P' + r.position + ', ' + pointsFor(r.position) + ' pts' : ''), b);
          const level = botLevels[Math.min(e.level, botLevels.length - 1)];
          el('small', null, [track?.name || 'No circuit', e.laps + (e.laps > 1 ? ' laps' : ' lap'), e.rivals + ' rivals', level?.name, e.time, e.weather].filter(Boolean).join(' · '), b);
        });
        if (cup.events.some(e => save.events[e.id])) {
          const t = el('table', null, null, c);
          standings(cup).forEach((row, i) => {
            const tr = el('tr', row.isPlayer ? 'me' : null, null, t);
            el('td', null, i + 1, tr); el('td', null, row.name, tr); el('td', null, row.points, tr);
          });
        }
      });
    },
    Achievements() {
      for (const a of ACHIEVEMENTS) {
        const got = save.got.includes(a.id), c = card((got ? '★ ' : '☆ ') + a.name, got ? 'vc-done' : 'vc-locked');
        el('p', null, a.desc, c);
        el('small', null, got ? 'Earned' : a.coins + ' coins', c);
      }
    },
    'Car shop'() {
      el('p', null, 'Coins are won by racing. Cars bought here are for your career.', card('Village forecourt'));
      for (const car of carTypes) {
        const own = isUnlocked(car.id), c = card(car.name, own ? 'vc-done' : '');
        if (car.blurb) el('p', null, car.blurb, c);
        el('small', null, 'Top speed ' + Math.round((car.topSpeed || 0) * 2.237) + ' mph', c);
        const b = button('', own ? 'In your shed' : 'Buy for ' + price(car) + ' coins', c, () => { if (buy(car.id)) toast(car.name + ' is yours!'); });
        b.disabled = own || save.coins < price(car);
      }
    },
    Stats() {
      const t = el('table', null, null, card('Your record'));
      for (const [k, v] of [
        ['Races finished', stats.races], ['Wins', stats.wins], ['Podiums', stats.podiums],
        ['Miles driven', (stats.distance / MILE).toFixed(1)], ['Top speed', Math.round(stats.topSpeed * 2.23694) + ' mph'],
        ['Best drift', Math.round(stats.bestDrift)], ['Garages visited', save.garages.length], ['Tokens found', stats.tokens],
        ['Tracks built', stats.tracks], ['Photos taken', stats.photos], ['Coins earned', stats.earned],
        ['Achievements', save.got.length + ' of ' + ACHIEVEMENTS.length],
      ]) { const tr = el('tr', null, null, t); el('td', null, k, tr); el('td', null, v, tr); }
    },
  };

  function render() {
    coinEl.textContent = save.coins + ' coins';
    for (const t of tabs) { t.b.setAttribute('aria-selected', t.name === tab); }
    body.textContent = '';
    RENDER[tab]();
  }

  // capture phase so the game's own key handlers don't also act while this is up
  function onKey(e) {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const i = (tabs.findIndex(t => t.name === tab) + (e.key === 'ArrowLeft' ? 3 : 1)) % 4;
      tab = tabs[i].name; render(); tabs[i].b.focus?.();
    }
  }
  function open() {
    if (!isOpen) { lastFocus = document.activeElement; window.addEventListener('keydown', onKey, true); }
    isOpen = true; view.hidden = false;
    closeBtn.textContent = document.body?.classList?.contains('touch') ? 'Close' : 'Close (Esc)';
    render();
    closeBtn.focus?.();
  }
  function hide() {
    if (!isOpen) return false;
    isOpen = false; view.hidden = true;
    window.removeEventListener('keydown', onKey, true);
    persist();
    lastFocus?.focus?.();
    return true;
  }
  function close() { if (hide()) emit('close'); }

  return {
    open, close, raceFinished, note, buy, isUnlocked,
    on(type, fn) { (handlers[type] ||= []).push(fn); },
    get isOpen() { return isOpen; },
    get coins() { return save.coins; },
  };
}
