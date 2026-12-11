// Makes apps on the website installable: their own window and icon, and working with no connection.
//
//   VITE_SITE_FONTS=shared/fonts/ node scripts/site-install.mjs <site>
//
// Run by the Pages deploy after "Share the fonts", once every app is in place under <site>/<route>/.
// The apps are the live entries of generators.json marked "installable" (the hub gives their pages
// an Install app button from the same mark). For each it writes <route>/manifest.webmanifest (name
// and description from generators.json, icons from <site>/app-icons/<route>-192.png and -512.png,
// and its "projectFile" type as a file the installed app opens) and <route>/sw.js (site-install.sw.js with the list of files it keeps), and links both from
// <route>/index.html. The worker keeps every file in <route>/ and every font in the shared font
// folder that the app's code or stylesheets name.
//
// It checks everything before it writes anything, and fails, leaving the site as it was.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, posix, relative, sep } from 'node:path';

const [siteArg] = process.argv.slice(2);
const fontDir = process.env.VITE_SITE_FONTS;
const fail = (...msgs) => {
  for (const msg of msgs) console.error(`site install: ${msg}`);
  process.exit(1);
};

if (!siteArg || !existsSync(siteArg)) fail(`no site folder at ${siteArg ?? '(none given)'}`);
if (!fontDir || !/^(?:[\w-]+\/)+$/.test(fontDir)) fail(`VITE_SITE_FONTS must be the site's shared font folder, like "shared/fonts/" (got "${fontDir ?? ''}")`);

const site = siteArg;
const registry = JSON.parse(readFileSync(new URL('../generators.json', import.meta.url), 'utf8'));
const listed = [...registry.generators, ...(registry.sellerTools ?? [])];
// The hub's rule for an app's address (appHref): its appUrl, else /<id>/.
const routeOf = (g) => (g.appUrl ?? `/${g.id}/`).replace(/^\/|\/$/g, '');
const routes = listed.filter((g) => g.installable && g.status === 'live' && !g.external).map(routeOf);
if (!routes.length) fail('no live entry in generators.json is marked "installable"');
const worker = readFileSync(new URL('./site-install.sw.js', import.meta.url), 'utf8');
const rev = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 16);
const MB = (n) => `${(n / 1e6).toFixed(1)} MB`;

/** Every file under `root`, as paths relative to it with forward slashes. */
function filesUnder(root) {
  const out = [];
  (function walk(d) {
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else out.push(relative(root, full).split(sep).join('/'));
    }
  })(root);
  return out;
}

const ADDED = /<link rel="manifest"[^>]*>|<script>navigator\.serviceWorker[^<]*<\/script>/g;
const URL_IN_CSS = /url\(\s*(['"]?)([^'")\s]+)\1\s*\)/g;
// The keys of @vostok/fonts' globs, which src/site.ts turns into <site>/<fontDir><path>.
const FONT_IN_CODE = /["']\.\/fonts\/([\w./-]+?\.(?:ttf|otf))["']/g;

const problems = [];
const plans = [];
for (const route of routes) {
  const before = problems.length;
  const root = join(site, route);
  const app = listed.find((g) => g.installable && routeOf(g) === route);
  const icons = [192, 512].map((size) => ({ size, file: `app-icons/${route}-${size}.png` }));
  if (!existsSync(join(root, 'index.html'))) problems.push(`${route}: no index.html at ${root}`);
  for (const { file } of icons) if (!existsSync(join(site, file))) problems.push(`${route}: no icon at ${file}`);
  if (problems.length > before) continue;

  const files = filesUnder(root).filter((f) => f !== 'sw.js' && f !== 'manifest.webmanifest' && !f.endsWith('.map'));

  // The fonts it uses: what its code asks the shared folder for, and what its stylesheets point at.
  const fonts = new Set();
  for (const f of files.filter((q) => q.endsWith('.js'))) {
    for (const m of readFileSync(join(root, f), 'utf8').matchAll(FONT_IN_CODE)) fonts.add(fontDir + m[1]);
  }
  for (const f of files.filter((q) => q.endsWith('.css'))) {
    for (const m of readFileSync(join(root, f), 'utf8').matchAll(URL_IN_CSS)) {
      const at = posix.normalize(posix.join(route, posix.dirname(f), m[2].split(/[?#]/)[0]));
      if (at.startsWith(fontDir)) fonts.add(at);
    }
  }
  const missing = [...fonts].filter((f) => !existsSync(join(site, f)));
  if (missing.length) problems.push(`${route}: uses ${missing[0]}${missing.length > 1 ? ` and ${missing.length - 1} more` : ''}, not in the site`);

  // Its own project file type ("projectFile"), which the installed app opens on a double-click.
  // The app saves it under the same name (ProjectShape.fileType), so its code must name it.
  const type = app.projectFile;
  if (type !== undefined && !/^[a-z0-9]+$/.test(type)) problems.push(`${route}: projectFile "${type}" must be letters and digits, no dot`);
  else if (type && !files.some((f) => f.endsWith('.js') && readFileSync(join(root, f), 'utf8').includes(`"${type}"`))) {
    problems.push(`${route}: generators.json says it saves .${type} files, but its code never names "${type}"`);
  }

  const iconList = icons.map(({ size, file }) => ({ src: `../${file}`, sizes: `${size}x${size}`, type: 'image/png' }));
  const manifest = {
    id: `/${route}/`,
    name: app.name,
    description: app.blurb,
    start_url: './',
    scope: './',
    display: 'standalone',
    icons: iconList,
    ...(type ? { file_handlers: [{ action: './', accept: { [`application/vnd.vostoklabs.${type}+json`]: [`.${type}`] }, icons: iconList }] } : {}),
  };
  const head =
    '<link rel="manifest" href="manifest.webmanifest">' +
    "<script>navigator.serviceWorker?.register('sw.js').catch((e) => console.warn('No offline copy:', e))</script>";
  const page = readFileSync(join(root, 'index.html'), 'utf8').replace(ADDED, '');
  if (!page.includes('</head>')) problems.push(`${route}: index.html has no </head>`);
  plans.push({ route, root, files, fonts: [...fonts].sort(), manifest, page: page.replace('</head>', `${head}</head>`) });
}

if (problems.length) fail(...problems, 'nothing was changed');

for (const { route, root, files, fonts, manifest, page } of plans) {
  writeFileSync(join(root, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));
  writeFileSync(join(root, 'index.html'), page);
  const own = [...files, 'manifest.webmanifest'].map((f) => [f, readFileSync(join(root, f))]);
  const shared = fonts.map((f) => [`../${f}`, readFileSync(join(site, f))]);
  const list = {
    route,
    files: own.map(([f, bytes]) => [f, rev(bytes)]),
    fonts: shared.map(([f, bytes]) => [f, rev(bytes)]),
  };
  writeFileSync(join(root, 'sw.js'), `const LIST = ${JSON.stringify(list)};\n${worker}`);
  const size = (pairs) => MB(pairs.reduce((n, [, bytes]) => n + bytes.length, 0));
  console.log(`site install: ${route}: ${own.length} files (${size(own)}) and ${shared.length} fonts (${size(shared)}) kept offline`);
}
