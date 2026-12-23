// Race logic: countdown, lap tracking, anti-cheat, positions, records and time-trial ghost. No DOM.
// Events: count(n), lap(entry,lapTime), finish(entry), wrongway(entry,bool), position(entry,previous), cut(entry), end(race)
import { wrap, lerp } from './geo.js';

const OFF = 25;       // m from the centreline at which progress freezes
const REJOIN = 30;    // m ahead of the last valid s that still counts as not cutting
const JUMP = 60;      // m: larger per-frame jumps are never counted
const HZ = 10;        // ghost sample rate
const MAX_SAMPLES = 6000;

const delta = (a, b, L) => { let d = (a - b) % L; if (d > L / 2) d -= L; else if (d < -L / 2) d += L; return d; };

/* ---------- records ---------- */
const mem = new Map();
const key = (id, mode) => `village-racer.rec.${id}.${mode}`;
function load(k) {
  if (mem.has(k)) return mem.get(k);
  let v = null;
  try { v = JSON.parse(globalThis.localStorage.getItem(k)); } catch { /* unavailable or corrupt */ }
  mem.set(k, v);
  return v;
}
function store(k, v) {
  mem.set(k, v);
  try { globalThis.localStorage.setItem(k, JSON.stringify(v)); } catch { /* memory only */ }
}

/** {bestLap (either mode), race:{bestLap,times:{[laps]:s}}|null, time:{bestLap,ghost}|null} */
export function getRecords(circuitId) {
  const race = load(key(circuitId, 'race')), time = load(key(circuitId, 'time'));
  const laps = [race?.bestLap, time?.bestLap].filter(v => v > 0);
  return { bestLap: laps.length ? Math.min(...laps) : null, race, time };
}

/** Keeps only improvements. data: {bestLap?, time? (race total), laps?, ghost?}. Returns {lap:bool, time:bool}. */
export function saveRecord(circuitId, mode, data) {
  const k = key(circuitId, mode), rec = { bestLap: null, times: {}, ghost: null, ...load(k) };
  const out = { lap: false, time: false };
  if (data.bestLap > 0 && (rec.bestLap == null || data.bestLap < rec.bestLap)) {
    rec.bestLap = data.bestLap; rec.ghost = data.ghost ?? null; out.lap = true;
  }
  if (data.time > 0 && !(rec.times[data.laps] <= data.time)) {
    rec.times = { ...rec.times, [data.laps]: data.time }; out.time = true;
  }
  if (out.lap || out.time) store(k, rec);
  return out;
}

export function deleteRecords(circuitId) {
  for (const mode of ['race', 'time']) {
    const k = key(circuitId, mode);
    mem.set(k, null);
    try { globalThis.localStorage.removeItem(k); } catch { /* memory only */ }
  }
}

/* ---------- grid and reset ---------- */
export function gridSlot(circuit, i) {
  return circuit.at(-(6 + Math.floor(i / 2) * 8), i % 2 ? 1.6 : -1.6);
}

export function resetPose(entry, circuit) {
  const s = entry.validS ?? entry.s ?? 0, pose = circuit.at(s), st = entry.state;
  Object.assign(st, {
    x: pose.x, z: pose.z, y: pose.y + 0.09, heading: pose.heading,
    vx: 0, vz: 0, speed: 0, yawRate: 0, steer: 0, slip: 0, pitch: 0, roll: 0,
    wheelSpin: 0, boosting: false, hit: 0,
  });
  entry.s = s;
  entry.wrongTime = 0;
  return pose;
}

/* ---------- race ---------- */
export function createRace({ circuit, laps = circuit.laps || 3, cars, mode = 'race' }) {
  const L = circuit.length, solo = mode === 'time';
  const handlers = {};
  const emit = (type, a, b) => { for (const fn of handlers[type] || []) fn(a, b); };

  const entries = (solo ? [cars.find(c => c.isPlayer) || cars[0]] : cars).map((c, i) => {
    let p = circuit.project(c.state.x, c.state.z, 0);
    if (p.dist > 10) p = circuit.project(c.state.x, c.state.z);
    return {
      id: c.id, name: c.name, isPlayer: !!c.isPlayer, state: c.state,
      s: p.s, validS: p.s, progress: p.s > L / 2 ? p.s - L : p.s,
      lap: 1, position: i + 1, lapTimes: [], bestLap: null, lapStart: 0,
      finished: false, finishTime: null, estimated: false,
      wrongWay: false, wrongTime: 0, cut: false, off: false,
      crossed: 0, // multiples of L passed (1 = lap 1 under way)
    };
  });

  let countdown = 4, nextCount = 3;
  let best = solo ? load(key(circuit.id, 'time')) : null;
  let samples = [];                       // flat [x*10, z*10, heading*100, ...] for the current lap
  const prev = { x: 0, z: 0, h: 0, t: 0 }; // player pose at the previous update

  const race = {
    circuit, mode, laps: solo ? Infinity : laps,
    phase: 'countdown', time: 0, countdown,
    standings: entries.slice(),
    entry: id => entries.find(e => e.id === id),
    on(type, fn) { (handlers[type] ||= []).push(fn); return race; },
    update, ghostAt,
  };

  function ghostAt(lapTime) {
    const g = best?.ghost;
    if (!g || g.length < 3) return null;
    const n = g.length / 3, u = Math.min(Math.max(lapTime * HZ, 0), n - 1);
    const i = u | 0, f = u - i, a = i * 3, b = Math.min(i + 1, n - 1) * 3;
    const x = lerp(g[a], g[b], f) / 10, z = lerp(g[a + 1], g[b + 1], f) / 10;
    const heading = g[a + 2] / 100 + wrap((g[b + 2] - g[a + 2]) / 100) * f;
    return { x, z, y: circuit.world.heightAt(x, z) + 0.09, heading };
  }

  // Append 10Hz samples up to race time `until`, interpolating from the previous pose.
  function record(e, until) {
    const st = e.state, span = race.time - prev.t;
    while (samples.length < MAX_SAMPLES * 3) {
      const t = e.lapStart + samples.length / 3 / HZ;
      if (t > until) break;
      const f = span > 0 ? Math.min(Math.max((t - prev.t) / span, 0), 1) : 1;
      samples.push(
        Math.round(lerp(prev.x, st.x, f) * 10),
        Math.round(lerp(prev.z, st.z, f) * 10),
        Math.round((prev.h + wrap(st.heading - prev.h) * f) * 100));
    }
  }

  function track(e) {
    const st = e.state;
    let p = circuit.project(st.x, st.z, e.validS);
    let d = delta(p.s, e.validS, L);
    if (e.off || e.cut) {
      // Prefer the stretch we left (lanes can be shared or cross), else search the whole lap.
      if (p.dist > OFF || d > REJOIN) {
        p = circuit.project(st.x, st.z);
        d = delta(p.s, e.validS, L);
      }
      e.s = p.s;
      if (p.dist > OFF) return p;
      e.off = false;
      if (d > REJOIN) {
        if (!e.cut) { e.cut = true; emit('cut', e); }
        return p;
      }
      // Back at or behind where we left: any loss counts in full, so nothing can be farmed.
      e.cut = false;
    } else {
      e.s = p.s;
      if (p.dist > OFF) { e.off = true; return p; }
      if (Math.abs(d) > JUMP) return p;
    }
    e.validS = p.s;
    e.progress += d;
    return p;
  }

  function lapCheck(e, before, dt) {
    while (!e.finished && e.progress >= e.crossed * L) {
      const moved = e.progress - before;
      const over = moved > 0 ? Math.min((e.progress - e.crossed * L) / moved, 1) : 0;
      const t = Math.max(race.time - dt * over, 0);
      const mine = solo && e === entries[0];
      if (e.crossed > 0) {
        const lapTime = t - e.lapStart;
        e.lapTimes.push(lapTime);
        if (e.bestLap == null || lapTime < e.bestLap) e.bestLap = lapTime;
        if (e.isPlayer || mine) {
          if (mine) record(e, t);
          saveRecord(circuit.id, mode, { bestLap: lapTime, ghost: mine ? samples : null });
          if (mine) best = load(key(circuit.id, 'time'));
        }
        e.lapStart = t;
        e.crossed++;
        if (!solo && e.lapTimes.length >= laps) {
          e.finished = true; e.finishTime = t; e.lap = laps;
          if (e.isPlayer) saveRecord(circuit.id, mode, { time: t, laps });
          emit('lap', e, lapTime);
          emit('finish', e);
        } else {
          e.lap = e.crossed;
          emit('lap', e, lapTime);
        }
      } else {
        e.lapStart = t;
        e.crossed = 1;
      }
      if (mine) samples = [];
    }
  }

  function rank() {
    race.standings.sort((a, b) =>
      a.finished && b.finished ? a.finishTime - b.finishTime :
      a.finished ? -1 : b.finished ? 1 : b.progress - a.progress);
    for (let i = 0; i < race.standings.length; i++) {
      const e = race.standings[i], old = e.position;
      if (old === i + 1) continue;
      e.position = i + 1;
      if (race.phase !== 'countdown') emit('position', e, old);
    }
  }

  function end() {
    for (const e of entries) {
      if (e.finished) continue;
      const pace = Math.max(e.progress > 50 ? e.progress / race.time : 15, 5);
      e.finishTime = race.time + Math.max(laps * L - e.progress, 1) / pace;
      e.finished = e.estimated = true;
    }
    rank();
    race.phase = 'finished';
    emit('end', race);
  }

  function update(dt) {
    if (race.phase === 'finished' || !(dt > 0)) return;
    let step = dt;
    if (race.phase === 'countdown') {
      countdown -= dt;
      race.countdown = Math.max(countdown, 0);
      while (nextCount >= 0 && countdown <= nextCount + 1e-9) emit('count', nextCount--);
      if (countdown <= 1e-9) { race.phase = 'racing'; step = Math.max(-countdown, 0); race.countdown = 0; }
      else step = 0;
    }
    race.time += step;
    const racing = race.phase === 'racing';
    for (const e of entries) {
      if (e.finished) continue;
      const before = e.progress, p = track(e);
      if (!racing) continue;
      lapCheck(e, before, step);
      const st = e.state;
      const against = p.dist <= OFF && Math.abs(st.speed) > 2 &&
        Math.cos(st.heading - circuit.at(p.s).heading) < -0.3;
      e.wrongTime = against ? e.wrongTime + step : 0;
      const wrong = e.wrongTime > 1;
      if (wrong !== e.wrongWay) { e.wrongWay = wrong; emit('wrongway', e, wrong); }
    }
    if (solo) {
      const e = entries[0];
      if (racing && e.crossed > 0) record(e, race.time);
      prev.x = e.state.x; prev.z = e.state.z; prev.h = e.state.heading; prev.t = race.time;
    }
    rank();
    if (!solo && racing) {
      const player = entries.find(e => e.isPlayer);
      if (player ? player.finished : entries.every(e => e.finished)) end();
    }
  }

  rank();
  return race;
}
