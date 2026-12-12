// Builds the HTML file each app's hub page offers ("Download HTML file"): the whole app as one
// page that opens in a browser with no connection (scripts/offline.mjs).
//
//   node scripts/app-files.mjs <out folder> [app folder…]
//
// Run by the deploy, which uploads what it writes to the release the hub's buttons point at
// (BRAND.urls.appFiles). The apps are the live entries of generators.json with an "offlineFile",
// which is <app folder>.html: for each, it runs the app's own `build:offline` (the same mode as
// its site build) and copies apps/<folder>/offline/<folder>-offline.html to <out>/<offlineFile>.
// Each file carries the app's own fonts, so it is built for no shared font folder whatever
// VITE_SITE_FONTS says. Folders named after <out> build only those. It stops at the first app
// that does not build.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const [out, ...only] = process.argv.slice(2);
const fail = (msg) => {
  console.error(`app files: ${msg}`);
  process.exit(1);
};
if (!out) fail('no output folder given');

const registry = JSON.parse(readFileSync(join(ROOT, 'generators.json'), 'utf8'));
const apps = registry.generators
  .filter((g) => g.status === 'live' && g.offlineFile)
  .map((g) => {
    const m = /^([\w-]+)\.html$/.exec(g.offlineFile);
    if (!m) fail(`${g.id}: offlineFile must be <app folder>.html (got ${g.offlineFile})`);
    const pkg = join(ROOT, 'apps', m[1], 'package.json');
    if (!existsSync(pkg)) fail(`${g.id}: no app at apps/${m[1]}`);
    if (!JSON.parse(readFileSync(pkg, 'utf8')).scripts?.['build:offline']) fail(`${g.id}: apps/${m[1]} has no build:offline script`);
    return { id: g.id, folder: m[1], file: g.offlineFile };
  })
  .filter((a) => !only.length || only.includes(a.folder));
if (only.length && apps.length !== only.length) fail(`not a live app with an offlineFile: ${only.filter((f) => !apps.some((a) => a.folder === f)).join(', ')}`);

mkdirSync(out, { recursive: true });
for (const { folder, file } of apps) {
  console.log(`app files: building ${folder}`);
  execFileSync('pnpm', ['--filter', `./apps/${folder}`, 'build:offline'], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, VITE_SITE_FONTS: '' },
  });
  const built = join(ROOT, 'apps', folder, 'offline', `${folder}-offline.html`);
  if (!existsSync(built)) fail(`${folder}: build:offline wrote no ${built}`);
  const to = join(out, file);
  copyFileSync(built, to);
  console.log(`app files: ${file} (${(statSync(to).size / 1e6).toFixed(1)} MB)`);
}
