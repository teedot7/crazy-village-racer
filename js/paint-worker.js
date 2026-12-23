// Runs paint.js away from the main thread. See painting.js.
import * as painters from './paint.js';
const buffers = (v, out = new Set()) => { if (ArrayBuffer.isView(v)) out.add(v.buffer); else if (v && typeof v === 'object') for (const k in v) buffers(v[k], out); return out; };
onmessage = ({ data: { job, args } }) => {
  try { const result = painters[job](...args); postMessage({ result }, [...buffers(result)]); }
  catch (e) { postMessage({ error: String(e) }); }
};
