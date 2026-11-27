// Runs every tests/*.test.mts in this package: each is bundled by esbuild (manifold-3d left out,
// the tests load the vendored no-eval build themselves) and run with node, one after another.
//
// Run: node packages/turned/tests/run.mjs [name…]   (no names = every test)
import { build } from 'esbuild';
import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)).split('\\').join('/');
const want = process.argv.slice(2);
const files = readdirSync(here).filter((f) => f.endsWith('.test.mts') && (!want.length || want.some((w) => f.includes(w))));
let failed = 0;
for (const f of files) {
  // Beside the test, as a dot-file, so the test's own relative paths hold in the bundle.
  const outfile = `${here}.${f.replace(/\.mts$/, '.mjs')}`;
  await build({ entryPoints: [`${here}${f}`], outfile, bundle: true, platform: 'node', format: 'esm', external: ['manifold-3d'], logLevel: 'error' });
  try {
    execFileSync(process.execPath, [outfile], { stdio: 'inherit' });
  } catch {
    failed++;
  }
}
if (failed) {
  console.error(`\n${failed} of ${files.length} test files failed`);
  process.exit(1);
}
console.log(`\nturned: ${files.length} test files passed`);
