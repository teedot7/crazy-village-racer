// Hands painting jobs to background workers, so textures are ready while the page downloads data and builds the village.
//   const pixels = await paint('wall', 'brick', 11);
// Where workers cannot run, the same painters run here instead.
const done = new Map(), queue = [], idle = [], busy = new Map(); // busy: worker -> the job it is on
let hired = false, broken = false;

const here = async ({ job, args, ok, no }) => { try { ok((await import('./paint.js'))[job](...args)); } catch (e) { no(e); } };
function giveUp() {
  if (broken) return;
  broken = true;
  const left = [...busy.values(), ...queue]; queue.length = 0; dismiss();
  for (const job of left) here(job);
}
function hire() {
  hired = true;
  // leave a core for the game itself
  const n = (navigator.hardwareConcurrency || 2) > 3 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const w = new Worker(new URL('./paint-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => { if (data.error) return giveUp(); const job = busy.get(w); busy.delete(w); idle.push(w); next(); job?.ok(data.result); };
    w.onerror = w.onmessageerror = giveUp;
    idle.push(w);
  }
}
function next() { while (idle.length && queue.length) { const w = idle.pop(), job = queue.shift(); busy.set(w, job); w.postMessage({ job: job.job, args: job.args }); } }
function send(job, args, urgent) {
  if (!hired && !broken) try { hire(); } catch { broken = true; }
  return new Promise((ok, no) => {
    const q = { job, args, ok, no };
    if (broken) return here(q);
    urgent ? queue.unshift(q) : queue.push(q); next();
  });
}
/** the result of one painting job; a job asked for ahead of time with `prepare` is not done twice */
export function paint(job, ...args) {
  const key = job + (typeof args[0] === 'string' ? args : ''), early = done.get(key);
  done.delete(key);
  return early || send(job, args, true);
}
/** start a job now and keep its result for the `paint` call that wants it */
export function prepare(job, ...args) { const p = send(job, args); p.catch(() => {}); done.set(job + (typeof args[0] === 'string' ? args : ''), p); }
/** no more painting to come */
export function dismiss() { for (const w of [...idle, ...busy.keys()]) w.terminate(); idle.length = 0; busy.clear(); hired = false; }
/** every building material and the seed it is painted from */
export const WALLS = { brick: 11, flint: 12, render: 13, board: 14, tiles: 15, thatch: 16, stock: 17, paving: 18, gravel: 19, stone: 20 };
/** start on everything that needs no map data. `skip` 2 paints the walls at half size, a quarter of the work and memory */
export function prepareAll(skip) {
  prepare('ground'); prepare('foliage'); // in the order they are wanted
  for (const [name, seed] of Object.entries(WALLS)) prepare('wall', name, seed, skip);
}
