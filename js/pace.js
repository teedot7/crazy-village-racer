// Lets long loading loops share the main thread, so the menu stays responsive while the village is built.
//   if (due()) await rest();
let last = performance.now(), slice = 12;
const waiting = []; // several builders can be resting at once
const channel = globalThis.MessageChannel ? new MessageChannel() : null;
if (channel) channel.port1.onmessage = () => waiting.shift()?.();
/** true once the loop has had its turn */
export const due = () => performance.now() - last > slice;
/** hands the thread back to the browser for a moment */
export async function rest() {
  // timers are held back to 4 ms or more, so they are only the last resort
  await (globalThis.scheduler?.yield ? scheduler.yield() : new Promise(ok => { if (channel) { waiting.push(ok); channel.port2.postMessage(0); } else setTimeout(ok); }));
  last = performance.now();
}
/** once the player is waiting on a progress bar there is no menu to keep smooth */
export const hurry = on => { slice = on ? 50 : 12; };
