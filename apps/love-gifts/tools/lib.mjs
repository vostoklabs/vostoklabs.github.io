// Dev only: the gifts bundled for node, manifold and the font files, so a gift can be built,
// checked and pictured without the page.
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
export const HERE = dirname(fileURLToPath(import.meta.url));
export const APP = join(HERE, '..');
export const ROOT = join(APP, '..', '..');
const req = createRequire(join(ROOT, 'packages/ui-kit/package.json'));
const viteReq = createRequire(createRequire(join(APP, 'package.json')).resolve('vite/package.json'));
export const esbuild = viteReq('esbuild');
export const CACHE = join(APP, 'node_modules', '.cache');
mkdirSync(CACHE, { recursive: true });
/** The named gifts (all when none named), each from its own file in src/gifts. */
let bundles = 0;
export async function gifts(ids = []) {
  const all = readdirSync(join(APP, 'src/gifts')).filter((f) => f.endsWith('.ts') && f !== 'index.ts').map((f) => f.slice(0, -3));
  const names = ids.length ? ids : all;
  for (const n of names) if (!all.includes(n)) throw new Error(`no gift file src/gifts/${n}.ts`);
  const file = join(CACHE, `gifts-${process.pid}-${bundles++}.mjs`);
  const contents = names.map((n, i) => `import { gift as g${i} } from './src/gifts/${n}';`).join('\n') + `\nexport const GIFTS = [${names.map((_, i) => `g${i}`).join(', ')}];\nexport { buildGift, openingValues } from './src/kit/build';\nexport { PAIRS } from './src/kit/palette';`;
  await esbuild.build({ stdin: { contents, resolveDir: APP, loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', external: ['manifold-3d', 'opentype.js'], outfile: file, logLevel: 'error', define: { 'import.meta.env': '{}', 'import.meta.glob': 'globalThis.__noGlob' }, banner: { js: 'globalThis.__noGlob=()=>({});' } });
  const m = await import(pathToFileURL(file).href);
  rmSync(file, { force: true });
  return m;
}
export async function kernel() {
  const Module = (await import(pathToFileURL(join(APP, 'node_modules/manifold-3d/manifold.js')).href)).default;
  const w = await Module(); w.setup();
  // What the worker fetches for the clickers, made when a gift first asks for it.
  let parts;
  Object.defineProperty(w, 'clicker', { get: () => (parts ??= clickerParts(w)) });
  return w;
}
function clickerParts(w) {
  const at = join(ROOT, 'packages/clicker/assets');
  const { outputFiles } = esbuild.buildSync({ stdin: { contents: "export * from '@vostok/clicker/load'; export { readModel } from '@vostok/export/read';", resolveDir: APP, loader: 'ts' }, bundle: true, write: false, platform: 'node', format: 'cjs', external: ['manifold-3d'], logLevel: 'error' });
  const m = { exports: {} };
  new Function('module', 'exports', 'require', outputFiles[0].text)(m, m.exports, req);
  const mesh = (f) => m.exports.readModel(readFileSync(join(at, f)), f);
  const caps = Object.fromEntries(['standard', 'low', 'thocky'].map((id) => [id, m.exports.toKeycapAsset(JSON.parse(readFileSync(join(at, `${id}.json`), 'utf8')))]));
  return { ...m.exports.loadClickerParts(w, { socket: mesh('mx-socket.3mf'), stem: mesh('mx-stem.3mf'), switch: mesh('mx-switch.3mf') }), caps };
}
/** A few symbols of the library, as the page loads one: `symbol(id)` for buildGift. Those a command
 *  names for its words come too: textSymbols="f0000 fluent:cat-face 100 0", with U+F0000 in them. */
export async function symbols(ids) {
  ids = [...new Set([...ids, ...process.argv.join(' ').matchAll(/\b[0-9a-f]{5,6} ([a-z]+:[\w-]+) \d/g)].map((x) => (Array.isArray(x) ? x[1] : x)))];
  const file = join(CACHE, `symbols-${process.pid}.mjs`);
  await esbuild.build({ stdin: { contents: "export { symbolShapes } from '@vostok/symbols';", resolveDir: APP, loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: file, logLevel: 'error' });
  const { symbolShapes } = await import(pathToFileURL(file).href);
  rmSync(file, { force: true });
  const all = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, (await symbolShapes(id)).flat()])));
  return (id) => all[id] ?? null;
}
const opentype = createRequire(join(ROOT, 'packages/fonts/package.json'))('opentype.js');
const cache = new Map();
export function face(id) {
  if (!cache.has(id)) { const b = readFileSync(join(ROOT, 'packages/fonts/src/fonts', `${id}.ttf`)); cache.set(id, opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))); }
  return cache.get(id);
}
export { writeFileSync, readFileSync, join, req };
