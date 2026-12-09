// Runs every tests/*.test.mts: each bundled for node, then run, stopping at the first that fails.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const app = join(import.meta.dirname, '..');
const out = join(app, 'node_modules', '.cache');
mkdirSync(out, { recursive: true });
const bin = process.platform === 'win32' ? 'esbuild.CMD' : 'esbuild';
const localBin = join(app, 'node_modules', '.bin', bin);
const esbuild = existsSync(localBin) ? localBin : join(app, '..', '..', 'node_modules', '.bin', bin);
const only = process.argv[2];
const files = readdirSync(join(app, 'tests')).filter((f) => f.endsWith('.test.mts') && (!only || f.startsWith(only))).sort();

for (const file of files) {
  const bundle = join(out, file.replace(/\.mts$/, '.mjs'));
  execFileSync(esbuild, [join('tests', file), '--bundle', '--platform=node', '--format=esm', '--external:manifold-3d', `--outfile=${bundle}`, '--log-level=error', '--loader:.css=empty'], { cwd: app, stdio: 'inherit', shell: true });
  execFileSync(process.execPath, [bundle], { cwd: app, stdio: 'inherit' });
}
