// The "All patterns" window (src/ui/library.ts): its categories, its search, that every pattern
// can be reached past the kit window's tile cap, and the window itself opening, listing,
// searching and picking, in the kit's stand-in document (ui-kit/tests/support/mini-dom.ts).
//   node tests/library.test.mjs   (also run at the end of chooser.test.mjs)
import { build as esbuild } from 'esbuild';
import { mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)).split('\\').join('/');
mkdirSync(`${here}.cache`, { recursive: true });
const bundle = `${here}.cache/library-${process.pid}.mjs`;
process.on('exit', () => rmSync(bundle, { force: true }));
// The stand-in document goes in before any kit module loads.
await esbuild({
  stdin: {
    contents: [
      `import '../../ui-kit/tests/support/install-mini-dom';`,
      `export { miniDocument } from '../../ui-kit/tests/support/mini-dom';`,
      `export * from '../src/ui/library';`,
      `export { chooserIds, NO_PATTERN } from '../src/ui/chooser';`,
      `export { patternTitle } from '../src/ui/gallery';`,
      `export { FAMILY_LABELS, PATTERNS } from '../src/index';`,
    ].join('\n'),
    resolveDir: here,
    loader: 'ts',
  },
  outfile: bundle, bundle: true, platform: 'node', format: 'esm',
  logLevel: 'error', loader: { '.json': 'json', '.css': 'empty' },
});

/* A stand-in IntersectionObserver: the test says which tiles have come into view. */
const observers = [];
globalThis.IntersectionObserver = class {
  constructor(cb) {
    this.o = { cb, seen: new Set() };
    observers.push(this.o);
  }
  observe(t) { this.o.seen.add(t); }
  unobserve(t) { this.o.seen.delete(t); }
  disconnect() { this.o.seen.clear(); }
};
const comeIntoView = (targets) => {
  for (const o of observers) {
    const hit = targets.filter((t) => o.seen.has(t));
    if (hit.length) o.cb(hit.map((target) => ({ isIntersecting: true, target })));
  }
};

const L = await import(`file://${bundle}?t=${Date.now()}`);

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) pass++;
  else {
    fail++;
    console.error('  FAIL', msg);
  }
};
const tick = () => new Promise((r) => setTimeout(r, 0));

/** The kit window's cap on the tiles one category or one search draws (SHOWN). */
const SHOWN = 120;
const curated = ['honeycomb', 'triangles', 'asanoha', 'cubes', 'dots'];

// ---- the categories ----
const cats = L.patternLibraryCategories(curated);
ok(cats[0].id === 'popular' && cats[0].label === 'Popular' && cats[0].ids.join() === curated.join(), 'Popular first, the curated ids in order');
ok(L.patternLibraryCategories([])[0].id !== 'popular' && L.patternLibraryCategories(['no-such'])[0].id !== 'popular', 'no Popular without curated ids it can draw');
ok(cats[cats.length - 1].label === L.FAMILY_LABELS.library, 'the tile library last');
const familyCats = cats.slice(1, -1);
ok(familyCats.length > 3 && familyCats.every((c) => L.FAMILY_LABELS[c.id] === c.label && c.ids.length > 0), 'one category per pattern family, under its own label, none empty');
ok(familyCats.every((c) => c.ids.every((id) => L.PATTERNS.find((p) => p.id === id)?.family === c.id)), 'each family lists its own patterns');

// Every pattern the chooser offers is in a category.
const offered = L.chooserIds(curated, false, 'dots');
const listed = new Set(cats.flatMap((c) => c.ids));
ok(offered.every((id) => listed.has(id)) && offered.length === listed.size, `the window lists exactly the patterns the chooser offers (${listed.size} / ${offered.length})`);

// Every pattern can be reached: in the first SHOWN of a category, or by searching its name.
const inReach = new Set(cats.flatMap((c) => c.ids.slice(0, SHOWN)));
const unreached = offered.filter((id) => !inReach.has(id) && !L.searchPatterns(L.patternTitle(id), curated).slice(0, SHOWN).includes(id));
ok(unreached.length === 0, `every pattern is in reach of a category or a search of its name (${unreached.slice(0, 5).join()})`);
ok(cats.some((c) => c.ids.length > SHOWN), 'the tile library is longer than the cap, so the search check above is the one doing the work');

// ---- the search ----
ok(L.searchPatterns('HONEY').includes('honeycomb'), 'search ignores case');
ok(L.searchPatterns('  ').length === 0, 'an empty search lists nothing');
const waves = L.searchPatterns('wave');
ok(waves.length > 0 && waves.every((id) => L.patternTitle(id).toLowerCase().includes('wave')), 'search matches the name');
ok(new Set(L.searchPatterns('a', curated)).size === L.searchPatterns('a', curated).length, 'search lists each pattern once');

// ---- the window ----
const body = L.miniDocument.body;
const anchor = L.miniDocument.createElement('button');
body.append(anchor);
const picked = [];
L.openPatternLibrary({ value: 'cubes', anchor, curated, onPick: (id) => picked.push(id) });
await tick();
const win = () => body.querySelector('.vl-symbol-library');
const tiles = () => [...body.querySelectorAll('.vl-symbol-library__tile')];
const navButtons = () => [...body.querySelector('.vl-symbol-library__nav').children];
const pressedNav = () => navButtons().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);
ok(!!win(), 'it opens');
ok(body.querySelector('.vl-dialog__title')?.textContent === 'Choose a pattern', 'titled "Choose a pattern"');
ok(!!body.querySelector('.vl-symbol-library--dropdown'), 'a dropdown under its anchor on a wide screen');
ok(navButtons().map((b) => b.textContent).join('|') === cats.map((c) => c.label).join('|'), 'the categories down the left');
ok(pressedNav().join() === 'Popular' && tiles().map((t) => t.getAttribute('aria-label')).join() === curated.map(L.patternTitle).join(), 'a curated value opens on Popular, its tiles in order');
ok(body.querySelector('.vl-symbol-library__count').textContent === '5 patterns', 'the count in pattern words');
ok(body.querySelector('.vl-symbol-library__grid').getAttribute('aria-label') === 'Patterns' && body.querySelector('.vl-symbol-library__nav').getAttribute('aria-label') === 'Pattern categories', 'its labels in pattern words');

// Painted only when near.
const arts = () => tiles().map((t) => t.querySelector('.vp-chooser__art'));
ok(arts().every((a) => a && a.children.length === 0), 'no tile is painted before it comes near the visible part');
comeIntoView(arts().slice(0, 2));
ok(arts().map((a) => a.children.length).join() === '1,1,0,0,0', 'tiles that come near are painted, and only they');

// A category.
const geo = navButtons().find((b) => b.textContent === L.FAMILY_LABELS.geometric);
geo.click();
await tick();
const geoIds = cats.find((c) => c.id === 'geometric').ids;
ok(tiles().length === geoIds.length && pressedNav().join() === L.FAMILY_LABELS.geometric, 'a category lists its patterns');

// The search.
const input = body.querySelector('.vl-symbol-library__search input');
ok(input.getAttribute('placeholder')?.startsWith('Try ') && body.querySelector('.vl-symbol-library__search label').textContent === 'Search patterns', 'the search in pattern words');
input.value = 'honeyc';
input.dispatchEvent({ type: 'input' });
await tick();
ok(tiles().some((t) => t.getAttribute('aria-label') === 'Honeycomb') && tiles().every((t) => t.getAttribute('aria-label').toLowerCase().includes('honeyc')), 'search lists the matching patterns');

// A pick.
tiles().find((t) => t.getAttribute('aria-label') === 'Honeycomb').click();
await tick();
ok(!win(), 'a pick closes the window');
ok(picked.join() === 'honeycomb', `onPick once, with the id (${picked.join()})`);

// A value outside Popular opens on its own family.
L.openPatternLibrary({ value: 'living-hinge', curated, onPick() {} });
await tick();
ok(pressedNav().join() === L.FAMILY_LABELS[L.PATTERNS.find((p) => p.id === 'living-hinge').family], 'a value outside Popular opens on its family');
ok(!body.querySelector('.vl-symbol-library--dropdown'), 'without an anchor, a centred window');
body.querySelector('.vl-dialog__actions .vl-btn').click();
ok(!win(), 'Cancel closes it');

// A library tile opens on the tile library; no curated list means no Popular.
const tileId = cats[cats.length - 1].ids[0];
L.openPatternLibrary({ value: tileId, onPick() {} });
await tick();
ok(pressedNav().join() === L.FAMILY_LABELS.library && !navButtons().some((b) => b.textContent === 'Popular'), 'a library tile opens on the tile library, with no Popular');
ok(body.querySelector('.vl-symbol-library__count').textContent.includes(`showing first ${SHOWN}, search to narrow`), 'past the cap, the count line asks for a search');
body.querySelector('.vl-dialog__actions .vl-btn').click();

console.log(`pattern library: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
