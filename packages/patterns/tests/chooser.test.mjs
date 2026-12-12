// The pattern chooser: what goes in the scroll box, the box's height rule, and the heading line
// with "All patterns", built in the kit's stand-in document (ui-kit/tests/support/mini-dom.ts).
//   node tests/chooser.test.mjs
import { build as esbuild } from 'esbuild';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)).split('\\').join('/');
mkdirSync(`${here}.cache`, { recursive: true });
const bundle = `${here}.cache/chooser-${process.pid}.mjs`;
process.on('exit', () => rmSync(bundle, { force: true }));
// The stand-in document goes in before any kit module loads.
await esbuild({
  stdin: {
    contents: [
      `import '../../ui-kit/tests/support/install-mini-dom';`,
      `export { html, miniDocument } from '../../ui-kit/tests/support/mini-dom';`,
      `export * from '../src/ui/chooser';`,
    ].join('\n'),
    resolveDir: here,
    loader: 'ts',
  },
  outfile: bundle, bundle: true, platform: 'node', format: 'esm',
  logLevel: 'error', loader: { '.json': 'json', '.css': 'empty' },
});

/* A stand-in IntersectionObserver that never reports: no tile is painted, so no test waits on
   the tile library's geometry. */
globalThis.IntersectionObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
const C = await import(`file://${bundle}?t=${Date.now()}`);
const index = JSON.parse(readFileSync(`${here}../data/pattern-monster-index.json`, 'utf8'));

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) pass++;
  else {
    fail++;
    console.error('  FAIL', msg);
  }
};

const curated = ['honeycomb', 'triangles', 'asanoha', 'cubes', 'dots'];
const all = C.chooserIds(curated, true, 'honeycomb');

// "None" first, then the curated ids in their order.
ok(all[0] === C.NO_PATTERN, 'None leads');
ok(curated.every((id, i) => all[i + 1] === id), 'curated ids follow None, in order');
ok(new Set(all).size === all.length, 'no pattern listed twice');

// Every library tile the gallery lists is in the box (hidden tiles are not), and procedural ones too.
const tuning = readFileSync(`${here}../src/library/tuning.ts`, 'utf8');
const hidden = new Set([...tuning.matchAll(/'([\w-]+)':\s*\{[^}]*hidden:\s*true/g)].map((m) => m[1]));
const tiles = index.tiles.filter((t) => !hidden.has(t.id)).map((t) => `pm-${t.id}`);
ok(tiles.every((id) => all.includes(id)), 'every listed library tile is in the box');
ok(hidden.size > 0 && [...hidden].every((id) => !all.includes(`pm-${id}`)), 'hidden tiles are left out');
ok(all.includes('living-hinge') && all.includes('moire'), 'procedural patterns are in the box');
ok(all.length > 400, `several hundred tiles (${all.length})`);

// Without allowNone there is no None tile.
ok(!C.chooserIds(curated, false, 'dots').includes(C.NO_PATTERN), 'no None without allowNone');

// A chosen pattern the lists leave out still appears, straight after the curated ones.
const oneHidden = `pm-${[...hidden][0]}`;
const withHidden = C.chooserIds(curated, true, oneHidden);
ok(withHidden[curated.length + 1] === oneHidden, 'a chosen hidden tile follows the curated ones');
ok(!C.chooserIds(curated, true, 'no-such-pattern').includes('no-such-pattern'), 'an unknown id is not drawn');

// The box's height is rows plus half a row, from the stylesheet alone: no value goes into it.
const css = readFileSync(`${here}../src/ui/chooser.css`, 'utf8');
const box = css.match(/\.vp-chooser__box \{([\s\S]*?)\n\}/)?.[1] ?? '';
ok(/--vp-chooser-rows:\s*3;/.test(box), 'default rows is 3');
ok(/\(var\(--vp-chooser-rows\) \+ 0\.5\) \* var\(--vp-chooser-tile-h\)/.test(box), 'height is rows + half a row of tiles');
ok(/overflow-y:\s*auto/.test(box) && /scrollbar-gutter:\s*stable/.test(box) && /overscroll-behavior:\s*contain/.test(box), 'scroll box recipe');
ok(/\[aria-pressed='true'\][^{]*\{[^}]*inset 0 0 0 1px var\(--accent\)/.test(css), 'chosen tile has the inset accent ring');

// ---- the heading line ----
const heard = [];
const build = (extra = {}) => C.patternChooser({ value: 'dots', curated, allowNone: true, rows: 4, onChange: (id) => heard.push(id), ...extra });

// Without caption or library: the box alone, as before the heading line existed.
const plain = build();
const plainBox = plain.children[0];
ok(plain.className === 'vp-chooser' && plain.children.length === 1 && plainBox.classList.contains('vp-chooser__box'), 'without the new options: the box alone in the root');
ok(plainBox.getAttribute('aria-label') === 'Patterns' && !plainBox.hasAttribute('aria-labelledby'), 'without the new options: the box keeps its own label');
ok(!plain.querySelector('.vl-pick-scroll__head') && !plain.querySelector('.vl-label') && !plain.querySelector('.vl-btn'), 'without the new options: no heading, no caption, no button');
ok(C.html(plain) === C.html(build({ caption: undefined, library: undefined })), 'options set to undefined build the same markup');

// With library: caption on the left, "All patterns" on the right, over the box.
const withLib = build({ library: {} });
const section = withLib.children[0];
const head = withLib.querySelector('.vl-pick-scroll__head');
const box2 = withLib.querySelector('.vp-chooser__box');
ok(withLib.children.length === 1 && section.classList.contains('vl-pick-scroll__section') && section.children[0] === head && section.children[1] === box2, 'with library: one section, the heading line over the box');
ok(head.children.length === 2 && head.children[0].classList.contains('vl-label') && head.children[0].textContent === 'Pattern', 'the caption defaults to "Pattern", on the left');
const allBtn = head.children[1];
ok(allBtn.classList.contains('vl-btn') && allBtn.textContent === 'All patterns' && allBtn.getAttribute('type') === 'button', '"All patterns" is a kit button, on the right');
ok(box2.getAttribute('aria-labelledby') === head.children[0].getAttribute('id') && !box2.hasAttribute('aria-label'), 'the caption names the box');
ok(C.html(box2).length > 0 && box2.querySelectorAll('.vp-chooser__tile').length === plainBox.querySelectorAll('.vp-chooser__tile').length, 'the box holds the same tiles');

const custom = build({ caption: 'Lid pattern', library: { label: 'Browse' } });
ok(custom.querySelector('.vl-label').textContent === 'Lid pattern' && custom.querySelector('.vl-pick-scroll__head .vl-btn').textContent === 'Browse', 'caption and button label can be set');
const captionOnly = build({ caption: 'Pattern' });
ok(captionOnly.querySelector('.vl-pick-scroll__head') && !captionOnly.querySelector('.vl-btn'), 'a caption alone: the heading line with no button');

// "All patterns" opens the library window under the button; a pick there is chosen here.
const body = C.miniDocument.body;
body.replaceChildren(withLib);
allBtn.click();
const win = body.querySelector('.vl-symbol-library');
ok(!!win, '"All patterns" opens the library window');
ok(!!body.querySelector('.vl-symbol-library--dropdown'), 'it drops down under the button on a wide screen');
await new Promise((r) => setTimeout(r, 0));
const tile = [...body.querySelectorAll('.vl-symbol-library__tile')].find((t) => t.getAttribute('aria-label') === 'Honeycomb' || t.getAttribute('aria-label')?.startsWith('Honeycomb'));
ok(!!tile, 'the window opens on Popular, holding the curated patterns');
heard.length = 0;
tile?.click();
ok(!body.querySelector('.vl-symbol-library'), 'a pick closes the window');
await new Promise((r) => setTimeout(r, 0));
ok(heard.join() === 'honeycomb' && withLib.getValue() === 'honeycomb', `a pick there tells the app once and is chosen here (${heard.join()})`);
const pressed = [...withLib.querySelectorAll('.vp-chooser__tile')].filter((t) => t.getAttribute('aria-pressed') === 'true');
ok(pressed.length === 1 && pressed[0].getAttribute('aria-label') === 'Honeycomb', `the picked tile is the pressed one in the box (${pressed.map((t) => t.getAttribute('aria-label')).join()})`);
body.replaceChildren();

console.log(`chooser: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
