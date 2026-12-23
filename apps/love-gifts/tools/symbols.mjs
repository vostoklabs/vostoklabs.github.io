// Dev only: node tools/symbols.mjs : the five house symbols as path data for the page's tiles
// (unit size, centred, y down) -> src/symbol-paths.json.
import { pathToFileURL } from 'node:url';
import { APP, CACHE, esbuild, join, kernel, writeFileSync } from './lib.mjs';
const file = join(CACHE, `symbols-${process.pid}.mjs`);
await esbuild.build({ stdin: { contents: "export { Kit } from './src/kit/kit'; export { HOUSE_SYMBOLS, houseSymbol } from './src/kit/symbols'; export { withScope } from '@vostok/manifold';", resolveDir: APP, loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', external: ['manifold-3d'], outfile: file, logLevel: 'error', define: { 'import.meta.env': '{}', 'import.meta.glob': 'globalThis.__noGlob' }, banner: { js: 'globalThis.__noGlob=()=>({});' } });
const { Kit, HOUSE_SYMBOLS, houseSymbol, withScope } = await import(pathToFileURL(file).href);
const wasm = await kernel();
const n = (v) => String(+v.toFixed(3));
const paths = withScope((keep) => {
  const k = new Kit(wasm, keep, () => null);
  return Object.fromEntries(HOUSE_SYMBOLS.map((id) => [id, houseSymbol(k, id, 1).simplify(0.002).rings().map((r) => `M${r.map(([x, y]) => `${n(x)} ${n(-y)}`).join('L')}Z`).join('')]));
});
writeFileSync(join(APP, 'src/symbol-paths.json'), JSON.stringify(paths, null, 1) + '\n');
console.log(Object.entries(paths).map(([id, d]) => `${id} ${d.length}`).join(', '));
