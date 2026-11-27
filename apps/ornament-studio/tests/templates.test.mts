// The ready-made designs (src/templates.ts):
//   - every template is a design the app can show: its settings survive `coerceSettings` as they
//     are, its words fit with no problem to fix, and it builds through the app's own path into
//     closed solids (bauble: body, words, hanger; flat and tree: every part);
//   - picking one keeps the words the customer typed, and replaces sample words (the first
//     screen's, or another template's) with its own; the tree's names likewise.
//
//   pnpm --filter ornament-studio test
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { RELIEF_DEFAULTS } from '@vostok/turned';
import { DEFAULT_SETTINGS, FLAT_TEXT, coerceSettings, linesOf, type OrnamentSettings } from '../src/state';
import { TEMPLATES, applyTemplate, namesTyped, wordsTyped } from '../src/templates';
import { prepare, requestOf } from '../src/prepare';
import { flatRequestOf, prepareFlat, prepareTree, treeRequestOf } from '../src/prepareFlat';
import { buildBauble, type MeshOut } from '../src/geometry/build';
import { buildFlat } from '../src/geometry/flat';
import { buildTree } from '../src/geometry/tree';
import { portedDesignOf, portedRequestOf, preparePorted } from '../src/ported/prepare';
import { buildPorted } from '../src/ported/build';
import type { Face } from '../src/words';

const ROOT = join(process.cwd(), '../..');
const FONTS_PKG = join(ROOT, 'packages/fonts');
const opentype = createRequire(join(FONTS_PKG, 'package.json'))('opentype.js');
const faces = new Map<string, Face>();
const faceOf = (id: string): Face => {
  let f = faces.get(id);
  if (!f) {
    const file = readFileSync(join(FONTS_PKG, 'src/fonts', `${id}.ttf`));
    f = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)) as Face;
    faces.set(id, f);
  }
  return f;
};
const supportsIn = (face: Face) => (text: string) => [...text].every((ch) => /\s/.test(ch) || (face as any).charToGlyph(ch).index !== 0);

const Module = (await import(pathToFileURL(join(ROOT, 'packages/manifold-noeval/manifold.js')).href)).default;
const wasm = await Module();
wasm.setup();

let failures = 0;
let checks = 0;
function check(ok: boolean, what: string) {
  checks++;
  if (!ok) {
    failures++;
    console.log(`FAIL ${what}`);
  } else if (process.env.VERBOSE) console.log(`ok   ${what}`);
}
const NONE = { body: '', hanger: '' };
const closed = (m: MeshOut) => {
  const solid = new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: m.vertProperties, triVerts: m.triVerts }));
  const ok = solid.status() === 'NoError' && solid.volume() > 0;
  solid.delete();
  return ok;
};

// Round 3: fewer and bigger (six to eight), two across.
check(TEMPLATES.length >= 6 && TEMPLATES.length <= 8, `6 to 8 templates (${TEMPLATES.length})`);
check(new Set(TEMPLATES.map((t) => t.id)).size === TEMPLATES.length, 'every template has its own id');
check(TEMPLATES.some((t) => t.settings.kind === 'bauble') && TEMPLATES.some((t) => t.settings.kind === 'flat'), 'baubles and flat ornaments both');

// ---- every template is a design the app can show and export ----------------------------------
for (const t of TEMPLATES) {
  const s = applyTemplate(DEFAULT_SETTINGS, t);
  const keys = Object.keys(t.settings) as (keyof OrnamentSettings)[];
  check(keys.every((k) => JSON.stringify(coerceSettings(s)[k]) === JSON.stringify(t.settings[k])), `${t.id}: its settings are all valid (${keys.filter((k) => JSON.stringify(coerceSettings(s)[k]) !== JSON.stringify(t.settings[k])).join(', ')})`);
  check(s.kind === t.settings.kind, `${t.id}: makes a ${t.settings.kind}`);
  if (t.settings.pattern) {
    const own = RELIEF_DEFAULTS[t.settings.pattern];
    check(s.depth === own.depth && s.count === own.count && s.twist === own.twist, `${t.id}: ${t.settings.pattern} at its own numbers`);
  }
  const face = faceOf(s.font);
  const supports = supportsIn(face);
  const t0 = performance.now();
  if (s.kind === 'bauble') {
    const prep = prepare(s, face, supports);
    check(prep.diagnostics.length === 0 && !!prep.layout, `${t.id}: the words fit, nothing to fix (${prep.diagnostics.map((d) => d.message).join('; ')})`);
    const r = buildBauble(wasm, requestOf(s, prep, NONE));
    check(r.relief.warnings.length === 0, `${t.id}: the pattern prints (${r.relief.warnings.join('; ')})`);
    check(closed(r.body) && (!r.hanger || closed(r.hanger)) && (!r.words || closed(r.words)), `${t.id}: body, words and hanger are closed solids`);
    check(!!r.words === (linesOf(s).length > 0 && s.wordsColor.toLowerCase() !== s.bodyColor.toLowerCase()), `${t.id}: the words are their own colour`);
  } else if (portedDesignOf(s)) {
    // Laser Studio's designs, in their own faces.
    const d = portedDesignOf(s)!;
    const prep = preparePorted(d, s, faceOf, (id, text) => supportsIn(faceOf(id))(text));
    check(prep.diagnostics.length === 0, `${t.id}: the words fit (${prep.diagnostics.map((x) => x.message).join('; ')})`);
    const r = buildPorted(wasm, portedRequestOf(s, prep, NONE));
    check(r.diagnostics.filter((x) => x.level === 'error').length === 0 && r.parts.every((p) => closed(p.mesh)), `${t.id}: builds, every part closed`);
  } else if (s.kind === 'flat') {
    const prep = prepareFlat(s, face, supports);
    check(prep.diagnostics.length === 0, `${t.id}: the words fit, nothing to fix (${prep.diagnostics.map((d) => d.message).join('; ')})`);
    const r = buildFlat(wasm, flatRequestOf(s, prep, NONE));
    check(r.diagnostics.filter((d) => d.level === 'error').length === 0, `${t.id}: builds with no error (${r.diagnostics.map((d) => d.message).join('; ')})`);
    check(r.parts.length > 0 && r.parts.every((p) => closed(p.mesh)), `${t.id}: every part a closed solid`);
    check(r.parts.some((p) => p.role === 'words'), `${t.id}: the words are on it`);
  } else {
    const prep = prepareTree(s, face, supports);
    check(prep.diagnostics.length === 0, `${t.id}: the names fit (${prep.diagnostics.map((d) => d.message).join('; ')})`);
    const r = buildTree(wasm, treeRequestOf(s, prep, NONE));
    check(r.diagnostics.filter((d) => d.level === 'error').length === 0 && r.parts.every((p) => closed(p.mesh)), `${t.id}: builds, every part closed`);
  }
  console.log(`${t.id}: ${s.kind} ${s.kind === 'bauble' ? `${s.style} ${s.pattern}` : s.kind === 'flat' ? s.flatShape : ''} built in ${(performance.now() - t0).toFixed(0)} ms`);
}

// ---- words: the customer's stay, samples are replaced ----------------------------------------
{
  const [a, b] = [TEMPLATES[0]!, TEMPLATES[1]!];
  const first = applyTemplate(DEFAULT_SETTINGS, a);
  check(!wordsTyped(DEFAULT_SETTINGS), 'the first screen\'s words are a sample');
  check(first.line1 === a.words.line1, 'over the first screen, the template\'s own words');
  const second = applyTemplate(first, b);
  check(second.line1 === b.words.line1, 'over another template\'s words, this one\'s');
  check(!wordsTyped({ ...DEFAULT_SETTINGS, line1: ` ${a.words.line1.replace(/\n/g, ' \n\n')} ` }), 'a template\'s words with spaces and empty lines round them are still its sample');
  const typed: OrnamentSettings = { ...DEFAULT_SETTINGS, line1: 'Grandma Rose\n1952' };
  check(wordsTyped(typed), 'typed words are the customer\'s');
  const kept = applyTemplate(typed, b);
  check(kept.line1 === 'Grandma Rose\n1952', 'typed words stay, on their lines');
  check(kept.style === applyTemplate(DEFAULT_SETTINGS, b).style && kept.pattern === applyTemplate(DEFAULT_SETTINGS, b).pattern, 'and everything else is the template\'s');
  const blank = applyTemplate({ ...DEFAULT_SETTINGS, line1: '' }, a);
  check(blank.line1 === a.words.line1, 'blank words take the template\'s');
  const family = TEMPLATES.find((t) => t.settings.kind === 'tree');
  if (family) {
    const own: OrnamentSettings = { ...DEFAULT_SETTINGS, names: 'Ana\nBen', year: '1999' };
    check(namesTyped(own) && applyTemplate(own, family).names === 'Ana\nBen' && applyTemplate(own, family).year === '1999', 'typed names and year stay');
    check(applyTemplate(DEFAULT_SETTINGS, family).names === (family.words.names ?? DEFAULT_SETTINGS.names), 'sample names take the template\'s');
  }
  // Texts added in the 2D view were typed: they stay where they were, upright at the new size.
  const added: OrnamentSettings = { ...DEFAULT_SETTINGS, flatTexts: [{ text: 'Ava', size: 14, rotate: -16, x: 5, y: -12 }] };
  const t0 = applyTemplate(added, b).flatTexts;
  check(t0.length === 1 && t0[0]!.text === 'Ava' && t0[0]!.x === 5 && t0[0]!.y === -12 && t0[0]!.rotate === 0 && t0[0]!.size === FLAT_TEXT.sizeDefault, 'added texts stay through a template, upright at the new size');
  const onBauble: OrnamentSettings = { ...DEFAULT_SETTINGS, baubleTexts: [{ text: 'Ava', size: 14, rotate: -16, around: 40, upDown: -12 }] };
  const t1 = applyTemplate(onBauble, b).baubleTexts;
  check(t1.length === 1 && t1[0]!.text === 'Ava' && t1[0]!.around === 40 && t1[0]!.upDown === -12 && t1[0]!.rotate === 0 && t1[0]!.size === FLAT_TEXT.sizeDefault, 'a bauble\'s added texts too');
}

console.log(`\ntemplates: ${checks - failures} passed, ${failures} failed`);
if (failures) process.exit(1);
