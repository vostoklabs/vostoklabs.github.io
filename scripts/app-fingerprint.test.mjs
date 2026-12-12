// The app fingerprint (scripts/lib/app-fingerprint.mjs): a deploy keeps an app's last build while
// it holds, so it has to move whenever anything the build reads moves, and only then.
//
//   node scripts/app-fingerprint.test.mjs
import { appFingerprint, appFolders, tracked } from './lib/app-fingerprint.mjs';

let pass = 0;
const fails = [];
const check = (name, ok, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` (${detail})`}`);
};

const files = tracked();
const pegboard = appFingerprint('pegboard', 'site', files);
const stl = appFingerprint('stl-to-step', 'site', files);

check('the same app gives the same fingerprint', appFingerprint('pegboard', 'site', files).hash === pegboard.hash);
check('two apps differ', pegboard.hash !== stl.hash);
check('the site build and the HTML file differ', appFingerprint('pegboard', 'html', files).hash !== pegboard.hash);

// What the build reads.
check('its own folder', pegboard.inputs.includes('apps/pegboard/package.json'));
check('the packages it imports', pegboard.packages.includes('packages/ui-kit') && pegboard.packages.includes('packages/pegboard'));
check('the brand config', pegboard.packages.includes('config'));
check('a Vite alias outside every package', pegboard.inputs.some((p) => p.startsWith('packages/manifold-noeval/')));
check('the lockfile', pegboard.inputs.includes('pnpm-lock.yaml'));
check('a package only another app uses is not an input', !pegboard.packages.includes('packages/mesh-to-cad') && stl.packages.includes('packages/mesh-to-cad'));
check('no other app is an input', pegboard.packages.every((d) => !d.startsWith('apps/') || d === 'apps/pegboard'), pegboard.packages.join(', '));
check('no test is an input', !pegboard.inputs.some((p) => /(^|\/)tests?\/|\.test\./.test(p)));
check('no catalogue is an input', !pegboard.inputs.some((p) => p.endsWith('catalogue.json')));

// It moves with its inputs, and only with them.
const edited = (path) => new Map([...files].map(([p, blob]) => [p, p === path ? '0'.repeat(40) : blob]));
check('a change in the app moves it', appFingerprint('pegboard', 'site', edited('apps/pegboard/package.json')).hash !== pegboard.hash);
check('a change in a package it uses moves it', appFingerprint('pegboard', 'site', edited(pegboard.inputs.find((p) => p.startsWith('packages/ui-kit/src/')))).hash !== pegboard.hash);
check('a change in another app leaves it', appFingerprint('pegboard', 'site', edited('apps/stl-to-step/package.json')).hash === pegboard.hash);
check('a change in a test leaves it', appFingerprint('pegboard', 'site', edited([...files.keys()].find((p) => p.startsWith('apps/pegboard/tests/')) ?? 'none')).hash === pegboard.hash);

// The shared font folder is part of the site build, not of the HTML file.
const fonts = process.env.VITE_SITE_FONTS;
process.env.VITE_SITE_FONTS = 'shared/fonts/';
const withFonts = appFingerprint('pegboard', 'site', files).hash;
const htmlWithFonts = appFingerprint('pegboard', 'html', files).hash;
process.env.VITE_SITE_FONTS = '';
check('VITE_SITE_FONTS moves the site build', withFonts !== appFingerprint('pegboard', 'site', files).hash);
check('VITE_SITE_FONTS leaves the HTML file', htmlWithFonts === appFingerprint('pegboard', 'html', files).hash);
if (fonts === undefined) delete process.env.VITE_SITE_FONTS;
else process.env.VITE_SITE_FONTS = fonts;

check('every building app has one', appFolders(files).every((f) => /^[0-9a-f]{32}$/.test(appFingerprint(f, 'site', files).hash)));

console.log(`\napp fingerprint: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
