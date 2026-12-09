// The Text stop's and the symbols' engine rules, each with the check that would have caught it:
//
//   - Letter spacing 0 % is the face's own: a script gets nothing added (its joins stay joined),
//     every other face the 4 % it has always had, so its letters are laid out as before
//   - the words emptied on purpose stay empty when the design changes; a sample still follows it
//   - a Symbols colour of their own gives the bauble's symbols a part of their own, the words
//     giving way where one lies over them; left as the words', the build is as it was
//   - a flat ornament reports the sizes Text size can give its words, and the top one is what
//     the words get at the most Text size asks
//   - your logo's lines too thin for two nozzle lines are thickened; lines that print are not
//
// Run: pnpm --filter ornament-studio test
import './no-vite.mts';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { csOf, withScope } from '@vostok/manifold';
import { symbolShapes } from '@vostok/symbols';
import type { Ring } from '@vostok/turned';
import { DEFAULT_SETTINGS, FLAT_RANGE, spacingOf, symbolsColourOf, type BaubleSymbol, type OrnamentSettings } from '../src/state';
import { prepare, requestOf, symbolSpot } from '../src/prepare';
import { prepareFlat, flatRequestOf } from '../src/prepareFlat';
import { buildBauble, type MeshOut } from '../src/geometry/build';
import { buildFlat } from '../src/geometry/flat';
import { thickenThinLines } from '../src/geometry/logo';
import { chooseKindState } from '../src/openings';
import type { Face } from '../src/words';

const ROOT = join(process.cwd(), '../..');
const FONTS_PKG = join(ROOT, 'packages/fonts');
const opentype = createRequire(join(FONTS_PKG, 'package.json'))('opentype.js');
const faceOf = (id: string): Face => {
  const file = readFileSync(join(FONTS_PKG, 'src/fonts', `${id}.ttf`));
  return opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
};
const face = faceOf('paytone-one');
const supports = (text: string) => [...text].every((ch) => /\s/.test(ch) || face.charToGlyph(ch).index !== 0);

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

// ---- letter spacing ------------------------------------------------------------------------------
{
  check(DEFAULT_SETTINGS.letterSpacing === 0, 'Letter spacing opens at 0 %');
  check(spacingOf(DEFAULT_SETTINGS, 'pacifico') === 0, 'a script (Pacifico) gets nothing added');
  check(spacingOf(DEFAULT_SETTINGS, 'paytone-one') === 4 && spacingOf({ letterSpacing: 4 }, 'paytone-one') === 8, 'every other face keeps its 4 % over the setting');
}
/** The area rings cover, mm² (outer rings and holes, any count of islands). */
function areaOf(rings: Ring[]): number {
  return withScope((keep) => keep(csOf(wasm, rings, 'Positive')).area());
}

// ---- words emptied on purpose -------------------------------------------------------------------
{
  const emptied: OrnamentSettings = { ...DEFAULT_SETTINGS, line1: '' };
  chooseKindState(emptied, 'flat');
  check(emptied.line1 === '', `emptied words stay empty on another kind ("${emptied.line1}")`);
  const sample: OrnamentSettings = { ...DEFAULT_SETTINGS };
  chooseKindState(sample, 'flat');
  check(sample.line1 !== '' && sample.line1 !== DEFAULT_SETTINGS.line1, `a sample still follows the design ("${sample.line1}")`);
}

// ---- the symbols' own colour ---------------------------------------------------------------------
{
  const TREE_ID = 'vostok:christmas-tree';
  const outlines = new Map<string, Ring[][]>([[TREE_ID, (await symbolShapes(TREE_ID)) as Ring[][]]]);
  const words: OrnamentSettings = { ...DEFAULT_SETTINGS, font: 'paytone-one', size: 70, line1: 'Joy', textSize: 12 };
  const spot = symbolSpot(prepare(words, face, supports), outlines.get(TREE_ID)!);
  const sym: BaubleSymbol = { id: TREE_ID, size: spot.size, rotate: 0, around: spot.around, upDown: spot.upDown, repeat: 1 };
  const build = (s: OrnamentSettings) => {
    const prep = prepare(s, face, supports, outlines);
    return buildBauble(wasm, { ...requestOf(s, prep, NONE), resolution: 'coarse' });
  };
  const same = build({ ...words, symbols: [sym] });
  check(!same.symbols && !!same.words && symbolsColourOf({ ...words, symbols: [sym] }) === words.wordsColor, 'left as the words\', the symbols are in the words\' part, as before');
  const gold = { ...words, symbols: [sym], symbolsColor: '#d4af37' };
  const own = build(gold);
  check(!!own.symbols && !!own.words && symbolsColourOf(gold) === '#d4af37', 'a Symbols colour of their own: a part of their own');
  const vol = (m: MeshOut | null | undefined) => m?.volume ?? 0;
  check(Math.abs(vol(own.words) + vol(own.symbols) - vol(same.words)) < 0.02 * vol(same.words), `split, nothing lost or doubled (${vol(own.words).toFixed(1)} + ${vol(own.symbols).toFixed(1)} vs ${vol(same.words).toFixed(1)} mm³)`);
  check(!!own.items?.some((x) => x.key.startsWith('symbol:')) && !!own.items?.some((x) => x.key === 'words'), 'the stage still has each item to drag');
  const one = build({ ...gold, printMode: 'one' });
  check(!one.symbols && !one.words, 'One colour: everything is the body\'s');
}

// ---- a flat ornament's Text size range -----------------------------------------------------------
{
  for (const shape of ['round', 'snow-crystal'] as const) {
    const s: OrnamentSettings = { ...DEFAULT_SETTINGS, kind: 'flat', font: 'paytone-one', flatShape: shape, line1: 'Noel' };
    const at = (ask: number) => {
      const t = { ...s, flatTextSize: ask };
      return buildFlat(wasm, { ...flatRequestOf(t, prepareFlat(t, face, supports), NONE), resolution: 'coarse' });
    };
    const most = at(FLAT_RANGE.textMax);
    const r = most.wordsRange;
    check(!!r && r.max > r.min && Math.abs((most.cap ?? 0) - r.max) < 0.01, `${shape}: the range's top is what the words get at the most (${JSON.stringify(r)}, cap ${most.cap})`);
    if (r) {
      const low = at(r.min);
      check((low.cap ?? 0) < r.max - 0.4, `${shape}: the least gives smaller letters (${low.cap} < ${r.max})`);
    }
  }
}

// ---- your logo's thin lines ----------------------------------------------------------------------
{
  const ring = (r: number, n = 96): Ring => Array.from({ length: n }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)] as [number, number]);
  // A 0.4 mm hairline circle (outer 10, hole 9.6), and a 4 mm square that prints as it is.
  const hair: Ring[][] = [[ring(10), ring(9.6).reverse()]];
  const t = thickenThinLines(wasm, hair, 0.8);
  const width = areaOf(t.islands.flat()) / (2 * Math.PI * 9.8);
  check(t.thickened && width >= 0.8 - 0.05, `a 0.4 mm line made ${width.toFixed(2)} mm`);
  const square: Ring[][] = [[[[-2, -2], [2, -2], [2, 2], [-2, 2]]]];
  const s = thickenThinLines(wasm, square, 0.8);
  check(!s.thickened, 'a line that prints is left as it is');
}

console.log(`designer: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
