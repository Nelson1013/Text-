/*
 * App voices for Read It Out: the Kokoro speech model running on the device.
 * Bundled by scripts/build.mjs into www/kokoro-engine.js.
 * Exposes window.KokoroEngine for the page script and announces itself with a
 * "kokoro-engine-ready" event.
 */
import { KokoroTTS } from 'kokoro-js';
import { env } from '@huggingface/transformers';

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const VOICE_CACHE = 'readitout-voices-v1';

/* Run the speech runtime from files shipped inside the app, never from a CDN. */
try {
  env.backends.onnx.wasm.wasmPaths = new URL('./ort/', document.baseURI).href;
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;
  env.allowLocalModels = false;
} catch (e) {
  console.warn('Could not configure the speech runtime', e);
}

/* Keep each voice file in our own cache so voices keep working offline. */
const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : (input && input.url) || '';
  if (/\/voices\/[^/?]+\.bin(\?|$)/.test(url)) {
    try {
      const cache = await caches.open(VOICE_CACHE);
      const hit = await cache.match(url);
      if (hit) return hit;
      const res = await realFetch(input, init);
      if (res && res.ok) {
        try { await cache.put(url, res.clone()); } catch (e) { /* cache is optional */ }
      }
      return res;
    } catch (e) {
      return realFetch(input, init);
    }
  }
  return realFetch(input, init);
};

let tts = null;
let loading = null;
let chain = Promise.resolve();

/* Load the model into memory. The first call downloads it; later calls read it from the browser cache. */
const load = (onProgress) => {
  if (tts) return Promise.resolve(tts);
  if (loading) return loading;
  const files = new Map();
  const progress = (p) => {
    if (!onProgress || !p) return;
    if (p.file && typeof p.total === 'number' && p.total > 0 && (p.status === 'progress' || p.status === 'download')) {
      files.set(p.file, { l: p.loaded || 0, t: p.total });
    }
    if (p.status === 'done' && p.file && files.has(p.file)) {
      const f = files.get(p.file);
      f.l = f.t;
    }
    let l = 0;
    let t = 0;
    files.forEach((f) => { l += f.l; t += f.t; });
    onProgress(t > 0 ? l / t : null);
  };
  loading = KokoroTTS.from_pretrained(MODEL_ID, { dtype: 'q8', device: 'wasm', progress_callback: progress })
    .then((m) => { tts = m; return m; })
    .finally(() => { loading = null; });
  return loading;
};

/* Turn text into audio samples. Calls run one at a time because the model cannot run two at once. */
const generate = (text, voice, speed) => {
  const run = async () => {
    const model = await load();
    const out = await model.generate(text, { voice, speed });
    const samples = out.audio || out.data;
    const rate = out.sampling_rate || out.sampleRate || 24000;
    if (!samples || !samples.length) throw new Error('No audio was produced');
    return { samples, rate };
  };
  const p = chain.then(run);
  chain = p.catch(() => {});
  return p;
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
  tts = null;
  loading = null;
  try {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k === VOICE_CACHE || /transformers|kokoro/i.test(k)).map((k) => caches.delete(k))
    );
  } catch (e) { /* nothing cached */ }
};

window.KokoroEngine = { install, load, generate, remove, isLoaded: () => !!tts };
window.dispatchEvent(new Event('kokoro-engine-ready'));
