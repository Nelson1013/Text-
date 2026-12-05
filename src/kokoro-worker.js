/*
 * App voices worker: runs the Kokoro speech model on a background thread so the
 * screen never freezes while it loads or speaks. Bundled into www/kokoro-worker.js.
 */
import { KokoroTTS } from 'kokoro-js';
import { env } from '@huggingface/transformers';

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const VOICE_CACHE = 'readitout-voices-v1';

const say = (s) => { try { self.postMessage({ id: -1, log: s }); } catch (e) { /* ignore */ } };
self.addEventListener('error', (e) => say('error: ' + (e.message || e)));
self.addEventListener('unhandledrejection', (e) => say('rejected: ' + ((e.reason && e.reason.message) || e.reason)));
say('worker started');

/* Run the speech runtime from files shipped inside the app, never from a CDN. */
try {
  env.backends.onnx.wasm.wasmPaths = new URL('./ort/', self.location.href).href;
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;
  env.allowLocalModels = false;
} catch (e) {
  say('runtime setup failed: ' + (e && e.message));
}

/* Keep each voice file in our own cache so voices keep working offline. */
const realFetch = self.fetch.bind(self);
self.fetch = async (input, init) => {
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
    if (t > 0) say('downloading model ' + Math.round((l / t) * 100) + '%');
  };
  say('loading model');
  loading = KokoroTTS.from_pretrained(MODEL_ID, { dtype: 'q8', device: 'wasm', progress_callback: progress })
    .then((m) => { tts = m; say('model ready'); return m; })
    .finally(() => { loading = null; });
  return loading;
};

/* Turn text into audio samples. Calls run one at a time because the model cannot run two at once. */
const generate = (text, voice, speed) => {
  const run = async () => {
    const model = await load();
    say('speaking');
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

const reply = (id, msg, transfer) => self.postMessage(Object.assign({ id }, msg), transfer || []);

self.onmessage = async (ev) => {
  const { id, cmd } = ev.data;
  try {
    if (cmd === 'load') {
      await load((f) => reply(id, { progress: f }));
      reply(id, { done: true });
    } else if (cmd === 'generate') {
      const r = await generate(ev.data.text, ev.data.voice, ev.data.speed);
      const samples = r.samples instanceof Float32Array ? r.samples : new Float32Array(r.samples);
      reply(id, { done: true, samples, rate: r.rate }, [samples.buffer]);
    } else if (cmd === 'remove') {
      await remove();
      reply(id, { done: true });
    }
  } catch (e) {
    reply(id, { error: String((e && e.message) || e) });
  }
};
self.postMessage({ id: 0, ready: true });
