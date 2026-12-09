// The words and the symbols on a bauble (round 3), through the same `prepare` → `buildBauble`
// path the worker runs:
//
//   - Under the words "Smooth": a rounded patch kept clear of the pattern under the words, the
//     letters keyed into its smooth wall rather than filling the grooves; body and words close and
//     never overlap; on Ridges, Knit and Diamonds × Classic, Tree and Drop
//   - the words fill the front: a short word as big as Text size and the body's width allow, a
//     long line made smaller to stay on the front (never under what the face prints at), and the
//     sizes on every style at 50 / 70 / 120 printed for the record
//   - symbols: wrapped and pocketed like the words, in the words' part; a free spot found below
//     the words; Repeat round makes copies (as much again each); on the words, copies running
//     into each other and strokes under 0.8 mm are refused in words; off the band, moved onto it;
//     a patch under each copy; One colour puts them in the body
//
// Run: pnpm --filter ornament-studio test
import './no-vite.mts';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { symbolShapes } from '@vostok/symbols';
import { RELIEF_DEFAULTS, type BodyStyle, type ReliefPattern, type Ring } from '@vostok/turned';
import { BAUBLE_TEXT, DEFAULT_SETTINGS, FLAT_DETAILED, STYLE_TILES, coerceSettings, oneLineOf, spacingOf, type BaubleSymbol, type BaubleText, type OrnamentSettings } from '../src/state';
import { baubleTextSpot, capCeiling, cleanSymbol, cleanText, flatSpot, minCapOf, prepare, requestOf, symbolSpot, SYMBOL_SIZE, type SymbolOutlines } from '../src/prepare';
import { flatTextsOf, measureText, newTextSize, NEW_TEXT, textSpot as flatTextSpot } from '../src/flat-texts';
import { builtUpDown, dragged, dragPose, itemAt, surfaceAt, upDownRoom } from '../src/bauble-drag';
import { backdropMasks } from '../src/geometry/backdrop';
import { buildBauble, type MeshOut } from '../src/geometry/build';
import { buildFlat } from '../src/geometry/flat';
import { closeGaps, shapeLogo, LOGO_FRAME } from '../src/geometry/logo';
import { logoIdOf, logoNotes, outlineKeyOf, printableLogo, LOGO_PRINT } from '../src/logo-item';
import { logoAssetsOf, logoReady, restoreLogoAssets } from '../src/logo';
import { flatRequestOf, flatSymbolsOf, prepareFlat } from '../src/prepareFlat';
import type { Face } from '../src/words';

const ROOT = join(process.cwd(), '../..');
const FONTS_PKG = join(ROOT, 'packages/fonts');
const opentype = createRequire(join(FONTS_PKG, 'package.json'))('opentype.js');
const faceOf = (id: string): Face => {
  const file = readFileSync(join(FONTS_PKG, 'src/fonts', `${id}.ttf`));
  return opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
};
// The bold rounded face these numbers were written for (the first screen's own script is checked
// on its own below): a script's hairlines need far bigger capitals, which says nothing about the
// words engine.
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
const solidOf = (m: MeshOut) => new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: m.vertProperties, triVerts: m.triVerts }));
const build = (s: OrnamentSettings, outlines?: SymbolOutlines) => {
  const prep = prepare(s, face, supports, outlines);
  return { prep, result: buildBauble(wasm, requestOf(s, prep, NONE)) };
};
/** The innermost and outermost radius of a part. */
const radii = (m: MeshOut) => {
  let lo = Infinity;
  let hi = 0;
  for (let i = 0; i < m.vertProperties.length; i += 3) {
    const r = Math.hypot(m.vertProperties[i]!, m.vertProperties[i + 1]!);
    lo = Math.min(lo, r);
    hi = Math.max(hi, r);
  }
  return { lo, hi };
};
const minCap = minCapOf(face);

// ---- a smooth patch under the words ------------------------------------------------------------
{
  const table: string[] = [];
  for (const pattern of ['ridges', 'knit', 'diamonds'] as ReliefPattern[])
    for (const style of ['classic', 'tree', 'drop'] as BodyStyle[]) {
      const tag = `smooth under the words, ${pattern} on ${style}`;
      const base: OrnamentSettings = { ...DEFAULT_SETTINGS, style, pattern, ...RELIEF_DEFAULTS[pattern], line1: 'Joy', textSize: 14 };
      const onPattern = build({ ...base, backdrop: 'pattern' }).result;
      const { prep, result } = build({ ...base, backdrop: 'flat' });
      check(prep.diagnostics.length === 0, `${tag}: no problems (${prep.diagnostics.map((d) => d.message).join('; ')})`);
      const body = solidOf(result.body);
      const words = solidOf(result.words!);
      const both = body.intersect(words);
      check(body.status() === 'NoError' && words.status() === 'NoError', `${tag}: body and words close`);
      check(both.volume() < 1e-3, `${tag}: never overlap (${both.volume().toExponential(1)} mm³)`);
      check(result.relief.maskedShare > 0.01 && result.relief.maskedShare < 0.3, `${tag}: a patch is kept smooth (${(result.relief.maskedShare * 100).toFixed(1)} %)`);
      // On the pattern the letters' backs fill the grooves; on the patch they key 0.4 mm into its
      // smooth wall: their innermost point is about the groove's depth further out.
      const inPattern = radii(onPattern.words!).lo;
      const inPatch = radii(result.words!).lo;
      check(inPatch > inPattern + 0.5 * result.relief.depth, `${tag}: keyed into the smooth wall, not the grooves (innermost r ${inPatch.toFixed(2)} vs ${inPattern.toFixed(2)} on the pattern, depth ${result.relief.depth})`);
      table.push(`${tag.padEnd(46)} ${result.ms.toFixed(0).padStart(5)} ms (pattern ${onPattern.ms.toFixed(0)} ms)  ${String(result.body.triVerts.length / 3).padStart(7)} tris  patch ${(result.relief.maskedShare * 100).toFixed(1)} %`);
      for (const x of [body, words, both]) x.delete();
    }
  console.log(table.join('\n'));
}

// ---- the words fill the front ------------------------------------------------------------------
{
  const rows: string[] = [];
  for (const size of [50, 70, 120]) {
    const caps: string[] = [];
    for (const { value: style } of STYLE_TILES) {
      const joy = prepare({ ...DEFAULT_SETTINGS, style, size, line1: 'Joy', textSize: 30 }, face, supports);
      if (!joy.layout) {
        caps.push(`${style} -`);
        continue;
      }
      const ceiling = capCeiling(joy.outline);
      // As big as the body's width allows (its band may hold it lower), never under what prints.
      check(joy.layout.cap <= Math.max(ceiling, minCap) + 1e-6 && joy.layout.cap >= minCap - 1e-6, `"Joy" on ${style} ${size}: within the body's ceiling ${ceiling} mm and the face's least (${joy.layout.cap.toFixed(1)})`);
      if (style === 'classic') check(Math.abs(joy.layout.cap - Math.max(ceiling, minCap)) < 1e-6, `"Joy" on classic ${size}: at the ceiling (${joy.layout.cap.toFixed(1)} of ${ceiling})`);
      const long = prepare({ ...DEFAULT_SETTINGS, style, size, line1: 'Merry Christmas 2026', textSize: 30 }, face, supports);
      if (long.layout) {
        const l = long.layout.lines[0]!;
        const share = (2 * l.halfAngle) / (2 * Math.PI);
        check(long.layout.cap >= minCap - 1e-6, `"Merry Christmas 2026" on ${style} ${size}: never under the face's least (${long.layout.cap.toFixed(2)})`);
        check(share <= 0.3 + 2e-3 || long.layout.cap <= minCap + 1e-3 || long.layout.cap < capCeiling(long.outline) - 1e-6, `"Merry Christmas 2026" on ${style} ${size}: on the front (${(share * 100).toFixed(0)} % of the way round at ${long.layout.cap.toFixed(1)} mm)`);
        const two = prepare({ ...DEFAULT_SETTINGS, style, size, line1: 'Merry Christmas\n2026', textSize: 30 }, face, supports);
        caps.push(`${style} ${joy.layout.cap.toFixed(1)}/${long.layout.cap.toFixed(1)}/${two.layout ? two.layout.cap.toFixed(1) : '-'}`);
      } else caps.push(`${style} ${joy.layout.cap.toFixed(1)}/refused`);
    }
    rows.push(`${size} mm, caps "Joy" / "Merry Christmas 2026" / "Merry Christmas"+"2026", Text size at its most: ${caps.join('  ')}`);
  }
  console.log(rows.join('\n'));
  // Text size is still the most: asked smaller, they are that size.
  const small = prepare({ ...DEFAULT_SETTINGS, line1: 'Joy', textSize: 7 }, face, supports);
  check(Math.abs(small.layout!.cap - 7) < 1e-6, `Text size 7: "Joy" is 7 mm (${small.layout!.cap})`);
}

// ---- symbols ------------------------------------------------------------------------------------
{
  const TREE_ID = 'vostok:christmas-tree';
  const STAR_ID = 'tabler:star';
  const outlines = new Map<string, Ring[][]>([
    [TREE_ID, (await symbolShapes(TREE_ID)) as Ring[][]],
    [STAR_ID, (await symbolShapes(STAR_ID)) as Ring[][]],
  ]);
  const words: OrnamentSettings = { ...DEFAULT_SETTINGS, line1: 'Joy', textSize: 12 };
  const plainRun = build(words);
  const plainWords = plainRun.result.words!.volume;
  const spot = symbolSpot(plainRun.prep, outlines.get(TREE_ID)!);
  check(spot.around === 0 && spot.upDown < 0, `a new symbol goes below the words (around ${spot.around}°, up / down ${spot.upDown} mm, ${spot.size} mm)`);
  const sym = (over: Partial<BaubleSymbol> = {}): BaubleSymbol => ({ id: TREE_ID, size: spot.size, rotate: 0, around: spot.around, upDown: spot.upDown, repeat: 1, ...over });

  // One, where the spot puts it.
  const one = build({ ...words, symbols: [sym()] }, outlines);
  check(one.prep.diagnostics.length === 0 && one.result.diagnostics.length === 0 && one.prep.symbols.length === 1, `one symbol: placed, no problems (${[...one.prep.diagnostics, ...one.result.diagnostics].map((d) => d.message).join('; ')})`);
  const body = solidOf(one.result.body);
  const part = solidOf(one.result.words!);
  const both = body.intersect(part);
  check(body.status() === 'NoError' && part.status() === 'NoError' && both.volume() < 1e-3, `one symbol: body and words close, never overlap (${both.volume().toExponential(1)} mm³)`);
  check(Math.abs(body.add(part).volume() - body.volume() - part.volume()) < 1e-2, 'one symbol: pocketed, the two parts touch');
  const single = one.result.words!.volume - plainWords;
  check(single > 50, `one symbol: in the words' part (${single.toFixed(0)} mm³)`);
  for (const x of [body, part, both]) x.delete();

  // Repeat round: four copies, as much again each.
  const four = build({ ...words, symbols: [sym({ repeat: 4 })] }, outlines);
  const added = four.result.words!.volume - plainWords;
  check(four.prep.diagnostics.length === 0 && Math.abs(added / single - 4) < 0.05, `Repeat round 4: four copies (${(added / single).toFixed(2)} × one)`);
  const fourSolid = solidOf(four.result.words!);
  check(fourSolid.decompose().length >= 5, `Repeat round 4: the copies stand apart (${fourSolid.decompose().length} pieces with the words)`);
  fourSolid.delete();

  // A smooth patch under each copy.
  const patched = build({ ...words, backdrop: 'flat', symbols: [sym({ repeat: 4 })] }, outlines);
  const wordsOnly = build({ ...words, backdrop: 'flat' });
  check(patched.result.relief.maskedShare > wordsOnly.result.relief.maskedShare + 0.04, `smooth under 4 copies: four more patches (${(wordsOnly.result.relief.maskedShare * 100).toFixed(1)} → ${(patched.result.relief.maskedShare * 100).toFixed(1)} %)`);

  // On the words: a look of its own, built with them; glued in, refused (the pieces would overlap).
  const onWords = build({ ...words, symbols: [sym({ upDown: 0 })] }, outlines);
  check(!onWords.prep.diagnostics.length && !onWords.result.diagnostics.some((d) => d.level === 'error') && onWords.result.words!.volume > plainWords, `on the words: built as placed (${[...onWords.prep.diagnostics, ...onWords.result.diagnostics].map((d) => d.message).join('; ')})`);
  const gluedOn = prepare({ ...words, printMode: 'glue', symbols: [sym({ upDown: 0 })] }, face, supports, outlines);
  check(gluedOn.diagnostics.some((d) => d.code === 'symbol-words' && d.level === 'error'), `on the words, glued in: refused (${gluedOn.diagnostics.map((d) => d.message).join('; ')})`);
  const crowded = prepare({ ...words, symbols: [sym({ size: 30, repeat: 12 })] }, face, supports, outlines);
  check(crowded.diagnostics.some((d) => d.code === 'symbol-repeat'), 'twelve copies of a big one: refused, they run into each other');
  const thin = build({ ...words, symbols: [sym({ size: 6 })] }, outlines);
  const thinSay = thin.result.diagnostics.find((d) => d.code.startsWith('symbol-thin'));
  check(!!thinSay && thinSay.level === 'error' && /at least \d+ mm/.test(thinSay.fix ?? ''), `6 mm tree: strokes under 0.8 mm refused, with the size that prints (${thinSay?.fix})`);
  const star = build({ ...words, symbols: [sym({ id: STAR_ID, size: 6 })] }, outlines);
  check(!star.result.diagnostics.length, `6 mm star: bold enough to print (${star.result.diagnostics.map((d) => d.fix).join('; ')})`);
  const high = prepare({ ...words, symbols: [sym({ upDown: 30, around: 180 })] }, face, supports, outlines);
  check(!high.diagnostics.length && high.notes.includes('Symbol moved onto the printable band'), `Up / down past the band: moved onto it (${high.notes.join('; ')})`);

  // One colour: the symbols are the body's.
  const mono = build({ ...words, printMode: 'one', symbols: [sym()] }, outlines);
  const monoPlain = build({ ...words, printMode: 'one' });
  check(!mono.result.words && mono.result.body.volume > monoPlain.result.body.volume + single * 0.5, 'One colour: no words part, the symbol is the body\'s');

  // No words, a symbol: still a words part.
  const alone = build({ ...DEFAULT_SETTINGS, line1: '', symbols: [sym({ upDown: 0 })] }, outlines);
  check(!!alone.result.words && alone.prep.diagnostics.length === 0, 'a symbol and no words: printed in the words\' colour');
  console.log(`symbols: one ${one.result.ms.toFixed(0)} ms, four ${four.result.ms.toFixed(0)} ms, four on patches ${patched.result.ms.toFixed(0)} ms (words only ${plainRun.result.ms.toFixed(0)} ms)`);
}

// ---- the words as typed (fixes 1) ---------------------------------------------------------------
// The customer's own line breaks, never the engine's: "Hello world" is one line, "Hello", Enter,
// "world" two; the letters still grow to fill the front on those lines.
{
  const lay = (line1: string, over: Partial<OrnamentSettings> = {}) => prepare({ ...DEFAULT_SETTINGS, line1, textSize: 20, ...over }, face, supports);
  const one = lay('Hello world');
  const two = lay('Hello\nworld');
  check(one.layout?.lines.length === 1 && !one.diagnostics.length, `"Hello world" is one line (${one.layout?.lines.length})`);
  check(two.layout?.lines.length === 2 && !two.diagnostics.length, `"Hello" Enter "world" is two lines (${two.layout?.lines.length})`);
  check(two.layout!.cap > one.layout!.cap, `two short lines grow bigger than one long one (${two.layout!.cap.toFixed(1)} vs ${one.layout!.cap.toFixed(1)} mm)`);
  check(lay('Hello\n\n   \nworld\n').layout?.lines.length === 2, 'empty lines are left out');
  const merry = lay('Merry Christmas 2026');
  check(merry.layout?.lines.length === 1 && !merry.notes.some((n) => /put on/i.test(n)), `"Merry Christmas 2026" typed on one line stays on one (${merry.layout?.lines.length}; ${merry.notes.join('; ')})`);
  const three = lay('Merry\nChristmas\n2026', { size: 100 });
  check(three.layout?.lines.length === 3 && !three.diagnostics.length, `three lines typed: three lines (${three.diagnostics.map((d) => d.message).join('; ')})`);
  const four = lay('A\nB\nC\nD');
  check(!four.layout && four.diagnostics.some((d) => d.code === 'lines' && d.level === 'error'), `four lines on a bauble: refused in words (${four.diagnostics.map((d) => d.message).join('; ')})`);
  // The first screen: "John" in Pacifico on a round 70 mm bauble, nothing to fix.
  const script = faceOf('pacifico');
  const scriptSupports = (text: string) => [...text].every((ch) => /\s/.test(ch) || script.charToGlyph(ch).index !== 0);
  const first = prepare(DEFAULT_SETTINGS, script, scriptSupports);
  check(!!first.layout && !first.diagnostics.length && first.layout.cap >= minCapOf(script) - 1e-6, `the first screen's "${DEFAULT_SETTINGS.line1}" in Pacifico: fits, nothing to fix (${first.layout?.cap.toFixed(1)} mm, least ${minCapOf(script).toFixed(1)})`);
  // An old saved second line loads as the words' second line.
  check(coerceSettings({ line1: 'Noel', line2: '2026', twoLines: true }).line1 === 'Noel\n2026', 'an old saved Line 2 loads as the second line');
  check(coerceSettings({ line1: '', line2: '2026', twoLines: true }).line1 === '2026' && coerceSettings({ line1: 'Noel', line2: '2026' }).line1 === 'Noel', 'an old Line 2 only when it was shown and typed in');
  check(oneLineOf({ ...DEFAULT_SETTINGS, line1: 'The\nMillers ' }) === 'The Millers', 'a design that writes one name joins the lines');
}

// ---- texts added on a bauble (fixes 1) -----------------------------------------------------------
// Each its own item: a line of its own, wrapped where it is put, with its own size and turn, in the
// words' part, refused in words when it lands on something; a plate of its own under it.
{
  const base: OrnamentSettings = { ...DEFAULT_SETTINGS, line1: 'Joy', textSize: 12 };
  const plain = build(base);
  const least = minCapOf(face);
  const measure = (cap: number) => measureText(face, NEW_TEXT, cap, spacingOf(base, 'paytone-one'));
  const spot = baubleTextSpot(plain.prep, newTextSize(least), least, measure);
  check(spot.around === 0 && spot.upDown < 0 && spot.size >= least - 1e-6, `a new text goes under the words (around ${spot.around}°, up / down ${spot.upDown} mm, ${spot.size} mm)`);
  const text = (over: Partial<BaubleText> = {}): BaubleText => ({ text: 'Ava', size: spot.size, rotate: 0, around: spot.around, upDown: spot.upDown, ...over });
  const one = build({ ...base, baubleTexts: [text()] });
  check(one.prep.texts.length === 1 && !one.prep.diagnostics.length && !one.result.diagnostics.length, `one text: placed, no problems (${[...one.prep.diagnostics, ...one.result.diagnostics].map((d) => d.message).join('; ')})`);
  check(Math.abs(one.prep.texts[0]!.layout.cap - spot.size) < 1e-6, `one text: at its own size (${one.prep.texts[0]!.layout.cap.toFixed(1)} mm)`);
  const added = one.result.words!.volume - plain.result.words!.volume;
  check(added > 10, `one text: in the words' part (${added.toFixed(0)} mm³ more)`);
  const body = solidOf(one.result.body);
  const part = solidOf(one.result.words!);
  const both = body.intersect(part);
  check(body.status() === 'NoError' && part.status() === 'NoError' && both.volume() < 1e-3, `one text: body and words close, never overlap (${both.volume().toExponential(1)} mm³)`);
  for (const x of [body, part, both]) x.delete();
  const req = requestOf({ ...base, baubleTexts: [text()] }, one.prep, NONE);
  check(req.symbols?.list.length === 1 && req.symbols.list[0]!.text === true, 'one text: sent with the symbols, marked as a text');
  // Its own place: Around moves it round, as the words' Around does.
  const round = prepare({ ...base, baubleTexts: [text({ around: 90, upDown: 0 })] }, face, supports);
  const da = round.texts[0]!.layout.lines[0]!.theta - plain.prep.layout!.lines[0]!.theta;
  const turnedBy = (Math.atan2(Math.sin(da), Math.cos(da)) * 180) / Math.PI;
  check(Math.abs(turnedBy - 90) < 1e-6 && !round.diagnostics.length, `Around 90°: a quarter of the way round from the words (${turnedBy.toFixed(1)}°)`);
  // Its own turn: on its side it is narrower round the body than upright.
  const side = prepare({ ...base, baubleTexts: [text({ around: 90, upDown: 0, rotate: 90 })] }, face, supports);
  check(!side.diagnostics.length && side.texts[0]!.layout.lines[0]!.halfAngle < round.texts[0]!.layout.lines[0]!.halfAngle * 0.8, `turned 90°: stands on its side (half width ${side.texts[0]!.layout.lines[0]!.halfAngle.toFixed(3)} vs ${round.texts[0]!.layout.lines[0]!.halfAngle.toFixed(3)} rad)`);
  check(!build({ ...base, baubleTexts: [text({ around: 90, upDown: 0, rotate: 90 })] }).result.diagnostics.length, 'turned 90°: builds');
  // Refused in words: on the words, a face that cannot write it.
  const onWords = prepare({ ...base, baubleTexts: [text({ around: 0, upDown: 0 })] }, face, supports);
  check(onWords.diagnostics.some((d) => d.code === 'text-words-0' && d.level === 'error'), `on the words: refused (${onWords.diagnostics.map((d) => d.message).join('; ')})`);
  const foreign = prepare({ ...base, baubleTexts: [text({ text: '日本' })] }, face, supports);
  check(foreign.diagnostics.some((d) => d.code === 'text-glyphs-0') && !foreign.texts.length, 'letters the face cannot write: said, by the text\'s number');
  const crowded = prepare({ ...base, size: 40, baubleTexts: [text({ text: 'Merry Christmas everyone', size: 20, around: 180, upDown: 0 })] }, face, supports);
  check(crowded.diagnostics.some((d) => /^text-(room|long)-0$/.test(d.code)), `too long for a small ball: refused (${crowded.diagnostics.map((d) => d.message).join('; ')})`);
  check(!prepare({ ...base, baubleTexts: [text({ text: '   ' })] }, face, supports).texts.length, 'an empty text prints nothing');
  // A plate of its own.
  const plated = (list: BaubleText[]) => {
    const s: OrnamentSettings = { ...base, pattern: 'ridges', ...RELIEF_DEFAULTS.ridges, backdrop: 'plate', baubleTexts: list };
    const prep = prepare(s, face, supports);
    const r = requestOf(s, prep, NONE);
    return backdropMasks(r, r.words, r.symbols?.list ?? []).length;
  };
  check(plated([text()]) === plated([]) + 1, `under Plate: a plate of its own (${plated([])} → ${plated([text()])})`);
  // Two more, each where there is room: three in all, none on another.
  let s3: OrnamentSettings = { ...base, baubleTexts: [text()] };
  for (let k = 0; k < 2; k++) {
    const at = baubleTextSpot(prepare(s3, face, supports), newTextSize(least), least, measure);
    s3 = { ...s3, baubleTexts: [...s3.baubleTexts, text({ ...at })] };
  }
  const p3 = prepare(s3, face, supports);
  check(p3.texts.length === 3 && !p3.diagnostics.length, `three texts, each spot clear (${s3.baubleTexts.map((t) => `${t.around}°/${t.upDown}`).join(', ')}; ${p3.diagnostics.map((d) => d.message).join('; ')})`);
  // Saved ones are held to the rows' ranges, three at most.
  const loaded = coerceSettings({ baubleTexts: [{ text: 'A', size: 99, rotate: 500, around: -999, upDown: 99 }, { text: 5 }, text(), text(), text()] }).baubleTexts;
  check(loaded.length === BAUBLE_TEXT.max && loaded[0]!.size === BAUBLE_TEXT.sizeMax && loaded[0]!.rotate === 180 && loaded[0]!.around === -180 && loaded[0]!.upDown === 30, 'saved texts: held to their ranges, three at most');
  check(JSON.stringify(cleanText(text())) === JSON.stringify(text()), 'a text in range is left as it is');
}

// ---- dragging on the bauble: the pointer to the body and back (fixes 1, F2 and F10) -------------
{
  const TREE_ID = 'vostok:christmas-tree';
  const outlines = new Map<string, Ring[][]>([[TREE_ID, (await symbolShapes(TREE_ID)) as Ring[][]]]);
  const base: OrnamentSettings = { ...DEFAULT_SETTINGS, line1: 'Joy', textSize: 12 };
  const plain = prepare(base, face, supports);
  const symAt = symbolSpot(plain, outlines.get(TREE_ID)!);
  // A text added first takes the place under the words: a symbol added after it goes clear of it.
  {
    const least = minCapOf(face);
    const tAt = baubleTextSpot(plain, newTextSize(least), least, (cap) => measureText(face, NEW_TEXT, cap, spacingOf(base, 'paytone-one')));
    const withText: OrnamentSettings = { ...base, baubleTexts: [{ text: 'Ava', size: tAt.size, rotate: 0, around: tAt.around, upDown: tAt.upDown }] };
    const sAt = symbolSpot(prepare(withText, face, supports), outlines.get(TREE_ID)!);
    const both = prepare({ ...withText, symbols: [{ id: TREE_ID, size: sAt.size, rotate: 0, around: sAt.around, upDown: sAt.upDown, repeat: 1 }] }, face, supports, outlines);
    check(!both.diagnostics.length && both.symbols.length === 1, `a symbol added after a text goes clear of it (text ${tAt.around}°/${tAt.upDown}, symbol ${sAt.around}°/${sAt.upDown} at ${sAt.size} mm; ${both.diagnostics.map((d) => d.message).join('; ')})`);
  }
  const s: OrnamentSettings = {
    ...base,
    symbols: [{ id: TREE_ID, size: symAt.size, rotate: 0, around: symAt.around, upDown: symAt.upDown, repeat: 1 }],
    baubleTexts: [{ text: 'Ava', size: 8, rotate: 0, around: 75, upDown: 0 }],
  };
  const prep = prepare(s, face, supports, outlines);
  check(!prep.diagnostics.length && prep.texts.length === 1 && prep.symbols.length === 1, `the drag's bauble: words, a symbol and a text (${prep.diagnostics.map((d) => d.message).join('; ')})`);
  const o = prep.outline;
  // A point of the outline `s` mm along it, turned `theta`, and its outward normal.
  const on = (theta: number, sAt: number) => {
    let acc = 0;
    for (let i = 1; i < o.outer.length; i++) {
      const a = o.outer[i - 1]!;
      const b = o.outer[i]!;
      const d = Math.hypot(b.r - a.r, b.z - a.z);
      if (acc + d >= sAt) {
        const t = (sAt - acc) / d;
        const r = a.r + (b.r - a.r) * t;
        const z = a.z + (b.z - a.z) * t;
        const nr = a.nr + (b.nr - a.nr) * t;
        const nz = a.nz + (b.nz - a.nz) * t;
        const l = Math.hypot(nr, nz);
        return { p: [r * Math.cos(theta), r * Math.sin(theta), z] as [number, number, number], n: [(nr / l) * Math.cos(theta), (nr / l) * Math.sin(theta), nz / l] as [number, number, number] };
      }
      acc += d;
    }
    throw new Error('past the outline');
  };
  const straightAt = (theta: number, sAt: number) => {
    const { p, n } = on(theta, sAt);
    return surfaceAt(o, [p[0] + 150 * n[0], p[1] + 150 * n[1], p[2] + 150 * n[2]], [-n[0], -n[1], -n[2]]);
  };
  // From the stage's camera (60, −60, 45 off the body's middle), as the pointer sees it.
  const camera: [number, number, number] = [60, -60, o.height / 2 + 45];
  const seenAt = (theta: number, sAt: number) => {
    const { p } = on(theta, sAt);
    const d = p.map((c, i) => c - camera[i]!);
    const l = Math.hypot(...d);
    return surfaceAt(o, camera, d.map((c) => c / l) as [number, number, number]);
  };
  const w = prep.layout!.lines[0]!;
  const mid = (w.s0 + w.s1) / 2;
  const back = straightAt(w.theta, mid);
  check(back.hit && Math.abs(back.theta - w.theta) < 2e-3 && Math.abs(back.s - mid) < 0.3, `a point of the body found again from straight on (θ off ${(back.theta - w.theta).toExponential(1)} rad, s off ${(back.s - mid).toFixed(3)} mm)`);
  const seen = seenAt(w.theta, mid);
  check(seen.hit && Math.abs(seen.theta - w.theta) < 3e-3 && Math.abs(seen.s - mid) < 0.4, `and from the camera (θ off ${(seen.theta - w.theta).toExponential(1)} rad, s off ${(seen.s - mid).toFixed(3)} mm)`);
  const past = surfaceAt(o, [o.maxR + 15, -300, o.height / 2], [0, 1, 0]);
  check(!past.hit && Math.abs(past.theta) < 0.15, `a ray past the edge: the nearest point of the body, at its edge (θ ${past.theta.toFixed(3)} rad)`);
  // Which item a press picks up.
  const sym = prep.symbols[0]!.layout.lines[0]!;
  const txt = prep.texts[0]!.layout.lines[0]!;
  const pick = (theta: number, sAt: number) => {
    const p = straightAt(theta, sAt);
    return p.hit ? itemAt(prep, p.theta, p.s) : null;
  };
  check(pick(w.theta, mid)?.kind === 'words', 'a press on the words picks up the words');
  check(JSON.stringify(pick(sym.theta, (sym.s0 + sym.s1) / 2)) === JSON.stringify({ kind: 'symbol', index: 0 }), 'a press on a symbol picks up the symbol');
  check(JSON.stringify(pick(txt.theta, (txt.s0 + txt.s1) / 2)) === JSON.stringify({ kind: 'text', index: 0 }), 'a press on a text picks up the text');
  check(pick(w.theta + Math.PI, mid) === null, 'a press on the bare back picks up nothing (the camera turns)');
  // A drag: the words follow the pointer 25° round and 4 mm down the body (they start at the top of
  // their band, where the view from above centres them).
  const from = straightAt(w.theta, mid);
  const to = straightAt(w.theta + (25 * Math.PI) / 180, mid - 4);
  const room = upDownRoom(prep, { kind: 'words' });
  const moved = dragged({ around: s.around, upDown: builtUpDown(prep, { kind: 'words' })! }, to.theta - from.theta, to.s - from.s, room);
  check(moved.around === 25 && Math.abs(moved.upDown + 4) <= 0.25, `dragged 25° round and 4 mm down: Around ${moved.around}°, Up / down ${moved.upDown} mm`);
  const after = prepare({ ...s, ...moved }, face, supports, outlines).layout!.lines[0]!;
  check(Math.abs(after.theta - to.theta) < 0.02 && Math.abs((after.s0 + after.s1) / 2 - to.s) < 0.6, `the words land under the pointer (θ off ${(after.theta - to.theta).toFixed(3)} rad, s off ${((after.s0 + after.s1) / 2 - to.s).toFixed(2)} mm)`);
  // Round the back and past the band's ends.
  const wrapped = dragged({ around: 170, upDown: 0 }, (30 * Math.PI) / 180, 0, room);
  check(wrapped.around === -160, `Around goes on past 180° (170 + 30 → ${wrapped.around})`);
  check(room[0] < 0 && room[1] >= 0 && dragged({ around: 0, upDown: 0 }, 0, 500, room).upDown === Math.round(room[1] * 2) / 2 && dragged({ around: 0, upDown: 0 }, 0, -500, room).upDown === Math.round(room[0] * 2) / 2, `up and down stop at the band's ends (${room.map((r) => r.toFixed(1)).join(' to ')} mm)`);
  check(dragged({ around: 0, upDown: 28 }, 0, 10, [-50, 50]).upDown === 30, 'and never past the row\'s 30 mm');
  // While held, the stage moves the words without a rebuild (`dragPose`): their middle lands
  // where the rebuild then puts it.
  const pose = dragPose(prep, { kind: 'words' }, { around: s.around, upDown: builtUpDown(prep, { kind: 'words' })! }, moved)!;
  const p0 = on(w.theta, mid).p;
  const posed = [0, 1, 2].map((i) => pose[i]! * p0[0] + pose[4 + i]! * p0[1] + pose[8 + i]! * p0[2] + pose[12 + i]!);
  const p1 = on(after.theta, (after.s0 + after.s1) / 2).p;
  const miss = Math.hypot(posed[0]! - p1[0], posed[1]! - p1[1], posed[2]! - p1[2]);
  check(miss < 0.8, `held, the words are drawn where the rebuild puts them (${miss.toFixed(2)} mm off)`);
}

// ---- a new symbol on a flat ornament goes clear of the words and of the edge ---------------------
// On every outline with details (and the round one), with its own sample words: the spot the Symbols
// stop picks from the design on screen gives no warning about the words, the edge or the hole.
{
  const TREE_ID = 'vostok:christmas-tree';
  const shapesOf = (id: string) => symbolShapes(id);
  const quiet: string[] = [];
  for (const shape of ['round', ...FLAT_DETAILED] as OrnamentSettings['flatShape'][]) {
    const s: OrnamentSettings = { ...DEFAULT_SETTINGS, kind: 'flat', flatShape: shape, line1: 'Noel' };
    const prep = prepareFlat(s, face, supports);
    const first = buildFlat(wasm, { ...flatRequestOf(s, prep, NONE), resolution: 'coarse' });
    const at = flatSpot(first.design ?? null, SYMBOL_SIZE.default);
    const withSym: OrnamentSettings = { ...s, flatSymbols: [{ id: TREE_ID, size: at.size, rotate: 0, x: at.x, y: at.y }] };
    const { symbols } = await flatSymbolsOf(withSym.flatSymbols, shapesOf);
    const r = buildFlat(wasm, { ...flatRequestOf(withSym, prepareFlat(withSym, face, supports), NONE, symbols), resolution: 'coarse' });
    const said = r.diagnostics.filter((d) => /^flat-symbol-(edge|words|hole)$/.test(d.code));
    check(!said.length, `flat ${shape}: a new symbol lands clear (${at.size} mm at ${at.x}, ${at.y}; ${said.map((d) => d.message).join('; ')})`);
    quiet.push(`${shape} ${at.size}@${at.x},${at.y}`);
  }
  console.log(`flat spots: ${quiet.join('  ')}`);
  // A text added first takes the place under the words: a symbol added after it goes clear of it.
  {
    const s: OrnamentSettings = { ...DEFAULT_SETTINGS, kind: 'flat', flatShape: 'round', flatSize: 100, line1: 'Hello\nworld' };
    const least = minCapOf(face);
    const plain = buildFlat(wasm, { ...flatRequestOf(s, prepareFlat(s, face, supports), NONE), resolution: 'coarse' });
    const tAt = flatTextSpot(plain.design ?? null, newTextSize(least), least, (cap) => measureText(face, NEW_TEXT, cap, spacingOf(s, 'paytone-one')));
    const withText: OrnamentSettings = { ...s, flatTexts: [{ text: NEW_TEXT, size: tAt.size, rotate: 0, x: tAt.x, y: tAt.y }] };
    const texts = flatTextsOf(withText, face, supports).texts;
    const second = buildFlat(wasm, { ...flatRequestOf(withText, prepareFlat(withText, face, supports), NONE, [], texts), resolution: 'coarse' });
    const at = flatSpot(second.design ?? null, SYMBOL_SIZE.default);
    const both: OrnamentSettings = { ...withText, flatSymbols: [{ id: TREE_ID, size: at.size, rotate: 0, x: at.x, y: at.y }] };
    const { symbols } = await flatSymbolsOf(both.flatSymbols, shapesOf);
    const r = buildFlat(wasm, { ...flatRequestOf(both, prepareFlat(both, face, supports), NONE, symbols, texts), resolution: 'coarse' });
    const said = r.diagnostics.filter((d) => /symbol|text/i.test(d.code));
    check(!said.length, `flat: a symbol added after a text goes clear of it (text at ${tAt.x}, ${tAt.y}; symbol ${at.size} mm at ${at.x}, ${at.y}; ${said.map((d) => d.message).join('; ')})`);
  }
}

// ---- your logo (round 5) -------------------------------------------------------------------------
// A symbol whose id is `logo:<key>`: its picture lives outside the settings (`logo.ts`), its look
// (Invert, Detail) in them. Drawn here in mm as it prints 20 mm tall: a ring (R 10, r 7) with a
// bar across it, two 0.8 mm specks at the side, and two blocks 0.4 mm apart inside the ring.
{
  const sq = (x0: number, y0: number, x1: number, y1: number): Ring => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const circ = (r: number, n = 96): Ring => Array.from({ length: n }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)] as [number, number]);
  const areaOf = (islands: Ring[][]) => islands.reduce((sum, isl) => sum + isl.reduce((a, r, k) => {
    let s = 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j]![0] * r[i]![1] - r[i]![0] * r[j]![1];
    return a + (k === 0 ? 1 : -1) * Math.abs(s / 2);
  }, 0), 0);
  const drawn: Ring[][] = [
    [circ(10), circ(7).reverse()],
    [sq(-9, -1.5, 9, 1.5)],
    [sq(11.6, 8, 12.4, 8.8)],
    [sq(11.6, -8.8, 12.4, -8)],
    [sq(-3, -5, -0.2, -3)],
    [sq(0.2, -5, 3, -3)],
  ];
  const unit = shapeLogo(wasm, drawn, false);
  check(unit.length === 5 && unit.filter((isl) => isl.length === 3).length === 1, `joined: ring and bar one part with two holes, 5 parts in all (${unit.length}; rings a part ${unit.map((isl) => isl.length).join(', ')})`);
  const kept = printableLogo(unit, 20);
  check(kept.dropped === 2 && kept.islands.length === 3, `20 mm: the two 0.8 mm specks left off (${kept.dropped} dropped, ${kept.islands.length} kept)`);
  const grid = Array.from({ length: 400 }, (_, i) => [sq((i % 20) * 0.05, Math.floor(i / 20) * 0.05, (i % 20) * 0.05 + 0.03, Math.floor(i / 20) * 0.05 + 0.03)]);
  const many = printableLogo(grid, 98);
  check(many.islands.length === LOGO_PRINT.islands && many.capped === 100 && many.dropped === 0, `400 parts of 3 mm: kept to the ${LOGO_PRINT.islands} biggest (${many.islands.length}, ${many.capped} over)`);
  const mm = (u: Ring[][]) => u.map((isl) => isl.map((r) => r.map(([x, y]) => [x * 22.4, y * 22.4] as [number, number])));
  const blocks = mm(kept.islands).filter((isl) => isl.length === 1);
  check(closeGaps(wasm, blocks, LOGO_PRINT.gap).length === 1, 'blocks 0.4 mm apart: joined into one part');
  const apart = [[sq(-3, -5, -0.5, -3)], [sq(0.5, -5, 3, -3)]];
  check(closeGaps(wasm, apart, LOGO_PRINT.gap).length === 2, 'blocks 1 mm apart: kept apart');
  // Invert: a plate with the logo cut out, the two areas making up the plate.
  const inverted = shapeLogo(wasm, drawn, true);
  const side = 22.4;
  const fw = side * (1 + 2 * LOGO_FRAME.margin);
  const fh = 20 + 2 * LOGO_FRAME.margin * side;
  const plate = fw * fh - (4 - Math.PI) * (LOGO_FRAME.corner * side) ** 2;
  const sum = areaOf(inverted) * fw * fw + areaOf(unit) * side * side;
  check(Math.abs(sum - plate) / plate < 0.01 && inverted.length >= 3, `Invert: plate minus logo plus logo is the plate (${sum.toFixed(1)} of ${plate.toFixed(1)} mm², ${inverted.length} parts)`);

  // The item: its look held, its outline keyed by it, kept through undo and a file.
  const id = logoIdOf('0123456789abcd');
  check(outlineKeyOf({ id, invert: true }) !== outlineKeyOf({ id }) && outlineKeyOf({ id: 'tabler:star', invert: true }) === 'tabler:star', 'the outline is keyed by the look; a symbol by its id');
  const c = coerceSettings({
    symbols: [{ id, size: 20, rotate: 0, around: 0, upDown: -8, repeat: 1, invert: 'yes', detail: 133 }],
    flatSymbols: [{ id, size: 20, rotate: 0, x: 0, y: 0, invert: true, detail: 42 }, { id: 'tabler:star', size: 10, rotate: 0, x: 0, y: 0, invert: true }],
  });
  check(c.symbols.length === 1 && c.symbols[0]!.invert === false && c.symbols[0]!.detail === 100 && c.flatSymbols[0]!.invert === true && c.flatSymbols[0]!.detail === 40 && !('invert' in c.flatSymbols[1]!), `coerced: a logo of an unknown key kept, its look held (${JSON.stringify(c.symbols[0])}); a symbol takes none`);
  check(JSON.stringify(coerceSettings(JSON.parse(JSON.stringify(c)))) === JSON.stringify(c) && JSON.stringify(cleanSymbol(c.symbols[0]!)) === JSON.stringify(c.symbols[0]), 'an undo step and a held symbol keep the logo as it was');
  const words: OrnamentSettings = { ...DEFAULT_SETTINGS, line1: 'Joy', textSize: 12 };
  const plain = build(words);
  const spot = symbolSpot(plain.prep, unit, 20);
  const item = (over: Partial<BaubleSymbol> = {}): BaubleSymbol => ({ id, size: spot.size, rotate: 0, around: spot.around, upDown: spot.upDown, repeat: 1, invert: false, detail: 50, ...over });
  const none = build({ ...words, symbols: [item()] }, new Map());
  check(none.prep.symbols.length === 0 && !none.prep.diagnostics.length && !none.result.diagnostics.length, 'a logo whose picture is not here: builds without it');
  check((await logoReady(item())) === null, 'a key nothing brought in: no outline');

  // On a bauble: placed, raised in the words' part, its specks said, its gap sent.
  const outlines = new Map([[outlineKeyOf(item()), unit], [outlineKeyOf(item({ invert: true })), inverted]]);
  const on = build({ ...words, symbols: [item()] }, outlines);
  const said = [...on.prep.diagnostics, ...on.result.diagnostics];
  check(!said.length && on.prep.symbols[0]?.gap === LOGO_PRINT.gap && on.prep.symbols[0]?.islands.length === 3, `bauble: placed, no problems, 3 parts, gap ${on.prep.symbols[0]?.gap} mm (${said.map((d) => d.message).join('; ')})`);
  check(on.prep.notes.includes(`Specks under ${LOGO_PRINT.speck} mm left off your logo`), `bauble: the specks said (${on.prep.notes.join('; ')})`);
  const logoVol = on.result.words!.volume - plain.result.words!.volume;
  check(logoVol > 50, `bauble: raised in the words' colour (${logoVol.toFixed(0)} mm³)`);
  const inv = build({ ...words, symbols: [item({ invert: true })] }, outlines);
  const invVol = inv.result.words!.volume - plain.result.words!.volume;
  check(!inv.prep.diagnostics.length && !inv.result.diagnostics.length && invVol > logoVol, `bauble, inverted: the plate round it prints (${invVol.toFixed(0)} mm³ against ${logoVol.toFixed(0)})`);

  // On a flat ornament: its look's outline, the specks left off and said, the gap sent; built clear.
  const flat: OrnamentSettings = { ...DEFAULT_SETTINGS, kind: 'flat', flatShape: 'round', flatSize: 90, line1: 'Noel' };
  const first = buildFlat(wasm, { ...flatRequestOf(flat, prepareFlat(flat, face, supports), NONE), resolution: 'coarse' });
  const at = flatSpot(first.design ?? null, 20);
  const withLogo: OrnamentSettings = { ...flat, flatSymbols: [{ id, size: at.size, rotate: 0, x: at.x, y: at.y, invert: false, detail: 50 }] };
  const got = await flatSymbolsOf(withLogo.flatSymbols, (_id, it) => Promise.resolve(outlines.get(outlineKeyOf(it))!));
  check(got.symbols[0]?.gap === LOGO_PRINT.gap && got.symbols[0]?.shapes.length === 3 && !got.diagnostics.length && got.notes.length === 2 && got.notes.includes(`Gaps under ${LOGO_PRINT.gap} mm in your logo closed`), `flat: the specks left off, the blocks' gap closed, both said; the gap sent (${got.notes.join('; ')})`);
  const r = buildFlat(wasm, { ...flatRequestOf(withLogo, prepareFlat(withLogo, face, supports), NONE, got.symbols), resolution: 'coarse' });
  const raisedOf = (x: typeof r) => x.parts.filter((p) => p.role !== 'base').reduce((v, p) => v + p.mesh.volume, 0);
  const added = raisedOf(r) - raisedOf(first);
  const ink = r.parts.find((p) => p.role !== 'base' && p.colour.toLowerCase() === withLogo.flatWordsColor.toLowerCase());
  check(!r.diagnostics.length && added > 20 && !!ink, `flat: raised in the words' colour, nothing to fix (${added.toFixed(0)} mm³ at ${at.size} mm; ${r.diagnostics.map((d) => d.message).join('; ')})`);
  check(r.design?.symbols[0]?.shapes.length === 2, `flat: the blocks 0.4 mm apart joined in the worker (${r.design?.symbols[0]?.shapes.length} parts drawn)`);

  // A project file: what the settings place, by key; anything not a logo skipped, never a throw.
  await restoreLogoAssets({
    abcdef12: { type: 'svg', data: '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0H10V10Z"/></svg>', parts: { 0: 'fill', x: 'bad', 1: 'nope' } },
    deadbeef00: { type: 'image', data: 'data:image/png;base64,iVBORw0KGgo=' },
    cafe0001: { type: 'image', data: 'https://example.com/a.png' },
    'NOT A KEY': { type: 'svg', data: '<svg/>' },
    beef0002: 5,
  });
  for (const junk of [null, 'x', [1], 7]) await restoreLogoAssets(junk);
  const assets = logoAssetsOf({ symbols: [item({ id: logoIdOf('abcdef12') })], flatSymbols: [{ id: logoIdOf('deadbeef00'), size: 10, rotate: 0, x: 0, y: 0 }, { id: logoIdOf('cafe0001'), size: 10, rotate: 0, x: 0, y: 0 }] });
  check(Object.keys(assets).join() === 'abcdef12,deadbeef00' && JSON.stringify(assets.abcdef12!.parts) === '{"0":"fill"}', `a file: the logos placed come back, the rest skipped (${Object.keys(assets).join(', ')}; parts ${JSON.stringify(assets.abcdef12?.parts)})`);
  check(JSON.parse(JSON.stringify(assets)).deadbeef00.data === 'data:image/png;base64,iVBORw0KGgo=', 'a file: JSON-safe');
}

// ---- your logo as the import window shows it --------------------------------------------------
// A V of five slanted parts as the SVG reader hands it over (its unit box): a bar, and four strips
// as wide as the gaps between them, the last one short. The window shows five parts; the build
// keeps five, and joins them only at a size where the gaps are under `LOGO_PRINT.gap`, and says so.
{
  const lean = 0.36;
  const strip = (x: number, y0: number, y1: number, w: number): Ring => [[x + lean * y0, y0], [x + w + lean * y0, y0], [x + w + lean * y1, y1], [x + lean * y1, y1]];
  const drawn: Ring[] = [strip(0.45, 0, 1, 0.3), strip(0.27, 0, 0.55, 0.09), strip(0.09, 0.2, 0.75, 0.09), strip(-0.09, 0.4, 0.95, 0.09), strip(-0.27, 0.88, 1, 0.09)];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const r of drawn) for (const [x, y] of r) [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
  const side = Math.max(x1 - x0, y1 - y0);
  const read = drawn.map((r) => [r.map(([x, y]) => [(x - (x0 + x1) / 2) / side, (y - (y0 + y1) / 2) / side] as [number, number])]);
  const ringArea = (r: Ring) => Math.abs(r.reduce((a, p, i) => a + p[0] * r[(i + 1) % r.length]![1] - r[(i + 1) % r.length]![0] * p[1], 0) / 2);
  const unit = shapeLogo(wasm, read, false);
  check(unit.length === 5 && ringArea(read[4]![0]!) < 0.01, `the V: all five parts kept, the short strip too (${unit.length} parts; it is ${ringArea(read[4]![0]!).toFixed(4)} of the reader's unit box)`);
  const inMm = (size: number) => {
    const kept = printableLogo(unit, size);
    let lo = Infinity, hi = -Infinity;
    for (const isl of unit) for (const [, y] of isl[0]!) [lo, hi] = [Math.min(lo, y), Math.max(hi, y)];
    const k = size / (hi - lo);
    return { kept, mm: kept.islands.map((isl) => isl.map((r) => r.map(([x, y]) => [x * k, y * k] as [number, number]))) };
  };
  const big = inMm(16);
  const joinedBig = closeGaps(wasm, big.mm, LOGO_PRINT.gap).length;
  check(big.kept.joined === 0 && joinedBig === 5 && !logoNotes(big.kept).length, `the V at 16 mm (gaps 1.4 mm): five parts printed, nothing to say (${joinedBig} parts; ${logoNotes(big.kept).join('; ')})`);
  const small = inMm(6);
  const joinedSmall = closeGaps(wasm, small.mm, LOGO_PRINT.gap).length;
  check(small.kept.joined === 4 && joinedSmall === 1 && logoNotes(small.kept).includes(`Gaps under ${LOGO_PRINT.gap} mm in your logo closed`), `the V at 6 mm (gaps 0.5 mm): the four kept joined into one in the worker, and said (${small.kept.joined} counted, ${joinedSmall} printed; ${logoNotes(small.kept).join('; ')})`);
}

console.log(`\nornament-studio words & symbols: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
