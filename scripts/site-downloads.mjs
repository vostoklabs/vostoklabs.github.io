// Builds the HTML file each app's hub page offers ("Download HTML file"): the whole app as one
// page that opens in a browser with no connection (scripts/offline.mjs).
//
//   node scripts/site-downloads.mjs <site> [app folder…]
//
// Run by the Pages deploy once the site is in place. The apps are the live entries of
// generators.json with an "offlineUrl", which is /downloads/<app folder>.html: for each, it runs the
// app's own `build:offline` (the same mode as its site build) and copies
// apps/<folder>/offline/<folder>-offline.html there. Each file carries the app's own fonts, so it is
// built for no shared font folder whatever VITE_SITE_FONTS says, and /downloads/ sits outside
// every app's folder, so an installed app never stores the files. Folders named after <site> build
// only those. It stops at the first app that does not build.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const [site, ...only] = process.argv.slice(2);
const fail = (msg) => {
  console.error(`site downloads: ${msg}`);
  process.exit(1);
};
if (!site || !existsSync(site)) fail(`no site folder at ${site ?? '(none given)'}`);

const registry = JSON.parse(readFileSync(join(ROOT, 'generators.json'), 'utf8'));
const apps = registry.generators
  .filter((g) => g.status === 'live' && g.offlineUrl)
  .map((g) => {
    const m = /^\/downloads\/([\w-]+)\.html$/.exec(g.offlineUrl);
    if (!m) fail(`${g.id}: offlineUrl must be /downloads/<app folder>.html (got ${g.offlineUrl})`);
    const pkg = join(ROOT, 'apps', m[1], 'package.json');
    if (!existsSync(pkg)) fail(`${g.id}: no app at apps/${m[1]}`);
    if (!JSON.parse(readFileSync(pkg, 'utf8')).scripts?.['build:offline']) fail(`${g.id}: apps/${m[1]} has no build:offline script`);
    return { id: g.id, folder: m[1], url: g.offlineUrl };
  })
  .filter((a) => !only.length || only.includes(a.folder));
if (only.length && apps.length !== only.length) fail(`not a live app with an offlineUrl: ${only.filter((f) => !apps.some((a) => a.folder === f)).join(', ')}`);

for (const { folder, url } of apps) {
  console.log(`site downloads: building ${folder}`);
  execFileSync('pnpm', ['--filter', `./apps/${folder}`, 'build:offline'], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, VITE_SITE_FONTS: '' },
  });
  const built = join(ROOT, 'apps', folder, 'offline', `${folder}-offline.html`);
  if (!existsSync(built)) fail(`${folder}: build:offline wrote no ${built}`);
  const to = join(site, url);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(built, to);
  console.log(`site downloads: ${url} (${(statSync(to).size / 1e6).toFixed(1)} MB)`);
}
