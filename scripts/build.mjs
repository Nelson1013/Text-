// Bundles the app-voices engine into www/ and copies the speech runtime files next to it.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const stub = path.resolve('src/empty.js');

/* Node-only imports inside the speech libraries are replaced with an empty module. */
const stubNodeModules = {
  name: 'stub-node-modules',
  setup(b) {
    b.onResolve(
      { filter: /^(node:)?(fs|fs\/promises|path|os|url|crypto|stream|worker_threads)$|^(sharp|onnxruntime-node)$/ },
      () => ({ path: stub })
    );
  }
};

const common = { bundle: true, format: 'esm', platform: 'browser', target: 'es2020', minify: true, logLevel: 'info' };

/* The speech model runs in a background worker, so the screen never freezes. */
await build({ ...common, entryPoints: ['src/kokoro-worker.js'], plugins: [stubNodeModules], outfile: 'www/kokoro-worker.js' });
/* The small page-side proxy that talks to the worker. */
await build({ ...common, entryPoints: ['src/kokoro-engine.js'], outfile: 'www/kokoro-engine.js' });

const candidates = [
  'node_modules/onnxruntime-web/dist',
  'node_modules/@huggingface/transformers/node_modules/onnxruntime-web/dist'
].map((p) => path.resolve(p));
const ortDir = candidates.find((p) => fs.existsSync(p));
if (!ortDir) {
  console.error('Could not find onnxruntime-web in node_modules. Run npm install first.');
  process.exit(1);
}

fs.mkdirSync('www/ort', { recursive: true });
let bytes = 0;
const copied = [];
for (const f of fs.readdirSync(ortDir)) {
  if (/^ort-wasm-simd-threaded.*\.(wasm|mjs)$/.test(f) && !/asyncify/.test(f)) {
    const dest = path.join('www/ort', f);
    fs.copyFileSync(path.join(ortDir, f), dest);
    bytes += fs.statSync(dest).size;
    copied.push(f);
  }
}
if (!copied.length) {
  console.error('No speech runtime files found in ' + ortDir);
  process.exit(1);
}
console.log(`Copied ${copied.length} runtime files (${(bytes / 1048576).toFixed(1)} MB): ${copied.join(', ')}`);
