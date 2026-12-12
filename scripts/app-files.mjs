// Builds the HTML file each app's hub page offers ("Download HTML file"): the whole app as one
// page that opens in a browser with no connection (scripts/offline.mjs).
//
//   node scripts/app-files.mjs <out folder> [--previous <fingerprints.json>] [--present <names.txt>] [--plan] [app folder…]
//
// Run by the deploy, which uploads what it writes to the release the hub's buttons point at
// (BRAND.urls.appFiles). The apps are the live entries of generators.json with an "offlineFile",
// which is <app folder>.html. The release keeps fingerprints.json, what each file was built from
// (scripts/lib/app-fingerprint.mjs): given it (--previous) and the names of the files the release
// holds (--present), only an app whose fingerprint moved, or whose file is missing, is built. Each
// runs the app's own `build:offline` (the same mode as its site build) and lands in
// <out>/<offlineFile>, and <out>/fingerprints.json lists every app as it now is. With --plan it
// builds nothing: it names the files out of date and, in a GitHub Actions step, sets the output
// `count`. Each file carries the app's own fonts, so it is built for no shared font folder whatever
// VITE_SITE_FONTS says. Folders named after <out> consider only those. It stops at the first app
// that does not build.
import { execFileSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, appFingerprint, tracked } from './lib/app-fingerprint.mjs';

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const plan = args.includes('--plan');
const previousFile = option('--previous');
const presentFile = option('--present');
const [out, ...only] = args.filter((a, i) => !a.startsWith('--') && !['--previous', '--present'].includes(args[i - 1]));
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

// What the release holds: a file absent from it, or built from other inputs, is out of date.
const previous = previousFile && existsSync(previousFile) ? JSON.parse(readFileSync(previousFile, 'utf8')) : {};
const present = presentFile && existsSync(presentFile) ? new Set(readFileSync(presentFile, 'utf8').split(/\r?\n/).filter(Boolean)) : null;
const files = tracked();
for (const a of apps) a.fingerprint = appFingerprint(a.folder, 'html', files).hash;
const stale = apps.filter((a) => previous[a.file] !== a.fingerprint || (present && !present.has(a.file)));
console.log(`app files: ${stale.length} of ${apps.length} out of date${stale.length ? ': ' + stale.map((a) => a.file).join(', ') : ''}`);

if (plan) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `count=${stale.length}\n`);
  process.exit(0);
}

mkdirSync(out, { recursive: true });
for (const { folder, file } of stale) {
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
writeFileSync(join(out, 'fingerprints.json'), JSON.stringify({ ...previous, ...Object.fromEntries(apps.map((a) => [a.file, a.fingerprint])) }, null, 2) + '\n');
