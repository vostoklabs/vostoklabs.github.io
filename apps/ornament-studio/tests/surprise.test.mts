// Surprise me (`src/surprise.ts`), with no browser: from each kind's opening and from a design the
// customer has made their own, a thousand draws each, held to what a press may and may not change.
//
//   - the kind, the words, the names and the year (samples too), the symbols, the added texts,
//     every size, how it prints and a face the customer picked never change;
//   - every draw is a state the controls can show (`coerceSettings` leaves it as it is);
//   - a draw is another look than the one on screen;
//   - over the draws, every choice a kind offers comes up (styles, patterns, hanger types, outlines,
//     tree styles and toppers, both crossword shapes).
// The browser drive presses it twenty times on each kind and builds every result.
//
// Run: pnpm --filter ornament-studio test
import { coerceSettings, CROSSWORD_SHAPE_TILES, FLAT_SHAPE_TILES, PATTERN_TILES, STYLE_TILES, TREE_STYLE_TILES, type OrnamentKind, type OrnamentSettings } from '../src/state';
import { kindOpening } from '../src/openings';
import { lookKey, surpriseState } from '../src/surprise';

let failures = 0;
let checks = 0;
function check(ok: boolean, what: string) {
  checks++;
  if (!ok) {
    failures++;
    if (failures < 20) console.log(`FAIL ${what}`);
  } else if (process.env.VERBOSE) console.log(`ok   ${what}`);
}

/** A seeded generator, so a failure can be run again. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What a press must leave as it was. */
const KEPT: (keyof OrnamentSettings)[] = [
  'kind', 'line1', 'names', 'year', 'symbols', 'flatSymbols', 'flatTexts', 'baubleTexts',
  'size', 'flatSize', 'thickness', 'treeWidth', 'ringSize', 'crosswordSize', 'tagWidth', 'tagHeight',
  'printMode', 'flatPrint', 'textSize', 'flatTextSize', 'around', 'upDown', 'backdrop',
];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const KINDS: OrnamentKind[] = ['bauble', 'flat', 'tree', 'ring', 'crossword'];
const DRAWS = 1000;
for (const kind of KINDS) {
  // The kind as it opens, and as a customer made it their own: their words, a face of their own.
  const opening = kindOpening(kind);
  const own: OrnamentSettings = { ...opening, line1: 'Our first Christmas', names: 'Ann\nBen\nCleo', font: 'lobster' };
  for (const [label, start] of [['opening', opening], ['their own', own]] as const) {
    const rand = seeded(kind.length * 7919 + label.length);
    const seen = new Map<string, Set<string>>();
    const note = (k: string, v: string) => (seen.get(k) ?? seen.set(k, new Set()).get(k)!).add(v);
    let s = start;
    let keptAll = true;
    let typedKept = true;
    let showable = true;
    let changedLook = 0;
    for (let i = 0; i < DRAWS; i++) {
      const next = surpriseState(s, rand);
      for (const k of KEPT) if (!same(next[k], start[k])) keptAll = false;
      // Words the customer typed and a face they picked stay; samples may follow the design.
      if (label === 'their own' && (next.line1 !== own.line1 || next.names !== own.names || next.font !== own.font)) typedKept = false;
      if (!same(coerceSettings(JSON.parse(JSON.stringify(next))), next)) showable = false;
      if (lookKey(next) !== lookKey(s)) changedLook++;
      note('style', next.style);
      note('pattern', next.pattern);
      note('hangerType', next.hangerType);
      note('flatShape', next.flatShape);
      note('treeStyle', next.treeStyle);
      note('crosswordShape', next.crosswordShape);
      s = next;
    }
    check(keptAll, `${kind} (${label}): kind, words, names, year, symbols, texts, sizes, print mode and placement never change`);
    check(typedKept, `${kind} (${label}): typed words, names and a picked face stay`);
    check(showable, `${kind} (${label}): every draw is a state the controls can show`);
    check(changedLook >= DRAWS * 0.99, `${kind} (${label}): a press shows another look (${changedLook}/${DRAWS})`);
    const all = (k: string, values: string[]) => check(values.every((v) => seen.get(k)?.has(v)), `${kind} (${label}): every ${k} comes up`);
    if (kind === 'bauble') {
      all('style', STYLE_TILES.map((t) => t.value));
      all('pattern', PATTERN_TILES.map((t) => t.value).filter((v) => v !== 'custom'));
      all('hangerType', ['screw', 'loop', 'hole']);
      check(!seen.get('pattern')!.has('custom'), `${kind} (${label}): never the customer's own rib`);
    }
    if (kind === 'flat') all('flatShape', FLAT_SHAPE_TILES.map((t) => t.value));
    if (kind === 'tree') all('treeStyle', TREE_STYLE_TILES.map((t) => t.value));
    if (kind === 'crossword') all('crosswordShape', CROSSWORD_SHAPE_TILES.map((t) => t.value));
  }
}

// The Icicle, which prints on its neck, only ever gets the screw-in.
{
  const rand = seeded(42);
  let ok = true;
  let s = kindOpening('bauble');
  for (let i = 0; i < 2000; i++) {
    s = surpriseState(s, rand);
    if (s.style === 'icicle' && s.hangerType !== 'screw') ok = false;
  }
  check(ok, 'bauble: the Icicle always gets the screw-in');
}

console.log(`\nornament-studio surprise: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
