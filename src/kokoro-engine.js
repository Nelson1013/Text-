/*
 * App voices for Read It Out (page side). The speech model itself lives in
 * kokoro-worker.js on a background thread, so the screen stays responsive.
 * Exposes window.KokoroEngine and announces itself with "kokoro-engine-ready".
 */
let worker = null;
let loaded = false;
let nextId = 1;
const pending = new Map();
let stage = 'not started';
const TIMEOUT_MS = 150000;

const start = () => {
  if (worker) return worker;
  worker = new Worker(new URL('./kokoro-worker.js', document.baseURI).href, { type: 'module' });
  worker.onmessage = (ev) => {
    const m = ev.data;
    if (m.id === -1) { stage = m.log; return; }
    const p = pending.get(m.id);
    if (!p) return;
    if (m.progress !== undefined) { if (p.onProgress) p.onProgress(m.progress); return; }
    pending.delete(m.id);
    if (m.error) p.reject(new Error(m.error)); else p.resolve(m);
  };
  const fail = (msg) => {
    pending.forEach((p) => p.reject(new Error(msg)));
    pending.clear();
    worker = null;
    loaded = false;
  };
  worker.onerror = (e) => fail('The app voices could not start' + (e && e.message ? ': ' + e.message : ''));
  worker.onmessageerror = () => fail('The app voices sent an unreadable message');
  return worker;
};

const call = (msg, onProgress, transfer) => new Promise((resolve, reject) => {
  const id = nextId++;
  const timer = setTimeout(() => {
    if (pending.delete(id)) reject(new Error('timed out while: ' + stage));
  }, TIMEOUT_MS);
  pending.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); }, onProgress });
  try { start().postMessage(Object.assign({ id }, msg), transfer || []); } catch (e) { pending.delete(id); reject(e); }
});

const load = (onProgress) => call({ cmd: 'load' }, onProgress).then(() => { loaded = true; });

const generate = async (text, voice, speed) => {
  const r = await call({ cmd: 'generate', text, voice, speed });
  loaded = true;
  return { samples: r.samples, rate: r.rate };
};

/* Download the model, then touch every voice once so each voice file is cached for offline use. */
const install = async (voiceIds, onProgress) => {
  await load((fraction) => onProgress({ phase: 'model', fraction }));
  for (let i = 0; i < voiceIds.length; i++) {
    onProgress({ phase: 'voices', done: i, total: voiceIds.length });
    await generate('Okay.', voiceIds[i], 1);
  }
  onProgress({ phase: 'voices', done: voiceIds.length, total: voiceIds.length });
  try {
    if (navigator.storage && navigator.storage.persist) await navigator.storage.persist();
  } catch (e) { /* best effort */ }
};

const remove = async () => {
  try { await call({ cmd: 'remove' }); } catch (e) { /* nothing to remove */ }
  if (worker) { worker.terminate(); worker = null; }
  loaded = false;
};

window.KokoroEngine = { install, load, generate, remove, isLoaded: () => loaded, stage: () => stage };
window.dispatchEvent(new Event('kokoro-engine-ready'));
