// The parts behind the screen: what is typed, the plates, the project file and the 3MF.
import assert from 'node:assert/strict';
import { buildThreeMF, readModel } from '@vostok/export';
import { carveSphere, triangulate, withScope } from '@vostok/manifold';
import { isSymbolChar } from '@vostok/ui-kit/symbol-rules';
import { markExport } from '@vostok/watermark';
import { builds } from '../src/builds';
import { fillSample, holdSymbol, keepSymbols, loadGift, openGift, ownIn, remember, rememberColours, restoreSymbols, setSymbol, stepOf, symbolOf, takeIdea, takeStep, takeSymbols, typeWord } from '../src/carry';
import type { Built } from '../src/engine';
import { fileParts } from '../src/file';
import { Writer, roomOf } from '../src/engines/stationery';
import { gift as bookmark } from '../src/gifts/bookmark';
import { gift as classCards } from '../src/gifts/class-cards';
import { gift as coupons } from '../src/gifts/coupons';
import { gift as fidgetHeart } from '../src/gifts/fidget-heart';
import { gift as loveYouMore } from '../src/gifts/love-you-more';
import { gift as nameHeart } from '../src/gifts/name-heart';
import { gift as ourDate } from '../src/gifts/our-date';
import { gift as ourSong } from '../src/gifts/our-song';
import { gift as puzzleHeart } from '../src/gifts/puzzle-heart';
import { gift as ringDish } from '../src/gifts/ring-dish';
import { gift as storyBook } from '../src/gifts/story-book';
import { buildGift, type BuildOut } from '../src/kit/build';
import { Kit } from '../src/kit/kit';
import { smoothSurface } from '../src/kit/surface';
import { Written } from '../src/kit/written';
import { layOut } from '../src/plate';
import { coerceValues, fileBase } from '../src/project';
import { TEXT_SYMBOLS, readSymbols, withoutSymbols } from '../src/text-symbols';
import { firstLetter, fits, lengthOf, plainText } from '../src/words';
import { ON_PLATE, plateSpots, sceneOf, viewsOf } from '../src/scene';
import { describe, wordsStop } from '../src/status';
import { face, kernel, symbols } from '../tools/lib.mjs';

let failed = 0;
async function test(name: string, run: () => void | Promise<void>) {
  try {
    await run();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}\n     ${(e as Error).message}`);
  }
}

const wasm = await kernel();
const on = { wasm, face };
const library = await symbols(['fluent:cat-face', 'fluent:rose', 'material:key']);
const built = (...sets: BuildOut[]): Built => ({
  kind: 'built',
  sets,
  surfaces: sets.flatMap((s) => s.pieces.flatMap((p) => p.bodies.map((b) => smoothSurface(b.positions, b.indices, b.crease)))),
  props: sets.flatMap((s) => s.props.map((p) => smoothSurface(p.positions, p.indices))),
});
const block = (w: number, d: number): BuildOut => ({ pieces: [{ id: 'a', name: 'A', bodies: [], main: '', min: [0, 0, 0], max: [w, d, 2] }], props: [], problems: [] });
const A1: [number, number] = [256, 256];

const them = puzzleHeart.words.find((w) => w.role === 'them')!;
const name = nameHeart.words.find((w) => w.role === 'name')!;

await test('names typed on one gift open on the next, samples do not travel', () => {
  assert.equal(openGift(nameHeart).values[name.key], name.sample);
  remember(them, 'Zoë');
  assert.equal(openGift(puzzleHeart).values[them.key], 'Zoë');
  const o = openGift(nameHeart);
  assert.equal(o.values[name.key], 'Zoë', 'the name keychain opens with it too');
  assert.ok(o.own.has(name.key));
  assert.equal(fillSample('For {them|Ben}'), 'For Zoë');
  remember(them, '  ');
  assert.equal(openGift(nameHeart).values[name.key], name.sample);
  assert.equal(fillSample('For {them|Ben}'), 'For Ben');
});

await test('a gift comes back as it was left, with the newest names, and never opens on a word too long for it', () => {
  const o = openGift(nameHeart);
  o.values.size = 60;
  remember(name, 'Ana');
  const again = openGift(nameHeart, o);
  assert.equal(again.values.size, 60);
  assert.equal(again.values[name.key], 'Ana');
  remember(name, 'x'.repeat(name.max + 1));
  assert.equal(openGift(nameHeart, again).values[name.key], 'Ana');
  assert.equal(openGift(nameHeart).values[name.key], name.sample);
  remember(name, '');
});

await test('a date travels as three fields', () => {
  for (const w of ourDate.words) if (w.role === 'date') remember(w, { day: '3', month: '4', year: '1999' }[w.kind as 'day']);
  const { values } = openGift(ourDate);
  assert.deepEqual([values.day, values.month, values.year], ['3', '4', '1999']);
});

await test('picked colours travel, but not a weak pair to a gift a phone reads', () => {
  const [a, b] = puzzleHeart.slots;
  rememberColours(['#f2c4c9', '#c8102e']);
  assert.equal(openGift(puzzleHeart).values[a!.key], '#f2c4c9');
  const strict = { ...puzzleHeart, contrast: 4 };
  assert.notEqual(openGift(strict).values[a!.key], '#f2c4c9');
  rememberColours(['#161616', '#f7f7f5']);
  assert.equal(openGift(strict).values[b!.key], '#f7f7f5');
});

await test('the status line says the size, the pieces and one note', () => {
  const v = openGift(puzzleHeart).values;
  const b = built(buildGift(on, puzzleHeart, v));
  const colour = (s: string) => String(v[s]);
  const laid = layOut(b.sets, A1, colour);
  const line = describe(puzzleHeart, [v], b, laid, { fonts: {} }, colour);
  assert.match(line, /^Size \d+ × \d+ × [\d.]+ mm together · 2 pieces · 2 colors on 2 plates · 2 key rings, not included$/);
  const many = openGift(nameHeart).values;
  const bags = ['Ana', 'Leo'].map((n) => ({ ...many, [name.key]: n }));
  const two = built(...bags.map((x) => buildGift(on, nameHeart, x)));
  assert.match(describe(nameHeart, bags, two, layOut(two.sets, A1, (s) => String(many[s])), { fonts: {} }, (s) => String(many[s])), /^2 keychains on 1 plate · .*2 colors · Key rings not included$/);
  assert.deepEqual(wordsStop(nameHeart, { ...many, many: true, names: Array(43).fill('Ana').join('\n') }), ['43 names. One file takes 40.']);
});

await test('a pack whose list is its own words is built again when they change', async () => {
  let asked = 0;
  const make = builds(async () => (asked++, built(buildGift(on, nameHeart, {}))));
  const ask = { gift: 'any', fonts: {}, symbols: {} };
  await make(ask, [{ names: 'Ana' }]);
  await make(ask, [{ names: 'Leo' }]);
  assert.equal(asked, 2);
});

await test('a list builds only the names that are new', async () => {
  const asked: number[] = [];
  const make = builds(async (r) => {
    assert.ok(r.kind === 'build');
    asked.push(r.values.length);
    return built(...r.values.map((v) => buildGift(on, nameHeart, v)));
  });
  const ask = { gift: nameHeart.id, fonts: {}, symbols: {} };
  const bag = (n: string, names: string) => ({ ...openGift(nameHeart).values, [name.key]: n, names, many: true });
  await make(ask, ['Ana', 'Leo', 'Ana'].map((n) => bag(n, 'Ana Leo Ana')));
  const b = await make(ask, ['Ana', 'Leon', 'Ana'].map((n) => bag(n, 'Ana Leon Ana')));
  assert.deepEqual(asked, [2, 1], 'the same name twice is built once');
  assert.equal(b.sets.length, 3);
  assert.equal(b.surfaces.length, b.sets.flatMap((s) => s.pieces.flatMap((p) => p.bodies)).length);
  assert.equal(b.sets[0], b.sets[2]);
});

await test('a hand-edited project cannot hold a value the screen cannot show', () => {
  const v = coerceValues(nameHeart, { size: 9999, font: '../x', ring: 'sideways', spot: 'under', slide: -400, hole: 'big', textSize: 0, color: 'red', name: 'Ana' });
  const size = nameHeart.settings.find((s) => s.kind === 'size') as { max: number };
  assert.equal(v.size, size.max);
  assert.equal(v.font, nameHeart.defaults.font);
  assert.deepEqual([v.ring, v.spot, v.slide, v.hole, v.textSize], [nameHeart.defaults.ring, 'top', -20, 5, 50]);
  assert.equal(coerceValues(nameHeart, null).size, nameHeart.defaults.size);
  const list = coerceValues(nameHeart, { many: true, names: 'Ana\nBen' });
  assert.deepEqual([list.many, list.names], [true, 'Ana\nBen'], 'a saved list comes back as a list');
  assert.equal(coerceValues(nameHeart, { many: 'yes' }).many, undefined);
  const [day, month] = ['day', 'month'].map((kind) => ourDate.words.find((w) => w.kind === kind)!);
  assert.deepEqual([coerceValues(ourDate, { [day!.key]: '99' })[day!.key], coerceValues(ourDate, { [month!.key]: '13' })[month!.key]], [day!.sample, month!.sample]);
});

await test('words are printed as letters, and what no font draws is left out and said', () => {
  assert.equal(plainText('Zoe\u0308'), 'Zoë', 'a loose accent joins its letter');
  assert.equal(plainText('ＭＩＡ'), 'MIA');
  assert.equal(plainText('Mia\u200b\u200e\t& Leo\r\nx'), 'Mia & Leo \nx');
  const wide = (text: string) => { const b = buildGift(on, nameHeart, { [name.key]: text }); return { left: b.left, pieces: JSON.stringify(b.pieces.map((p) => [p.min, p.max])), problems: b.problems }; };
  const plain = wide('Mia');
  assert.equal(plain.left, undefined);
  for (const odd of ['Mia🇺🇸', 'Mia✓', 'Mia😍', 'Mia👨‍👩‍👧']) {
    const got = wide(plainText(odd));
    assert.equal(got.left, 'some', odd);
    assert.equal(got.pieces, plain.pieces, `${odd} prints as Mia`);
  }
  assert.equal(wide('Mia❤').left, undefined, 'a heart is drawn');
  assert.equal(wide('😍🎉').left, 'all');
});

await test('file names', () => {
  const [a, b] = puzzleHeart.words;
  assert.equal(fileBase(puzzleHeart, { [a!.key]: 'Léo', [b!.key]: 'Mia!' }), 'puzzle-heart-leo-mia');
  assert.equal(fileBase(nameHeart, { [nameHeart.words[0]!.key]: '愛' }), fileBase(nameHeart, {}));
  assert.ok(fileBase(nameHeart, { [name.key]: 'Łukasz Sørensen' }).endsWith('-lukasz-sorensen'));
  const list = (n: string[]) => ({ [name.key]: 'Emma', many: true, names: n.join('\n') });
  assert.ok(fileBase(nameHeart, list(Array(25).fill('Ana'))).endsWith('-25-names'));
  assert.ok(fileBase(nameHeart, list(['Zed', ''])).endsWith('-zed'), 'a list of one is named after it, not after the field it replaced');
});

await test('plates: together when they fit, packed apart when they do not, none off the plate', () => {
  const one = () => 'red';
  assert.equal(layOut([block(100, 60)], A1, one).plates, 1);
  const many = Array.from({ length: 40 }, () => block(60, 40));
  const laid = layOut(many, A1, one);
  assert.ok(laid.plates > 1);
  for (let p = 0; p < laid.plates; p++) {
    const on = laid.at.flatMap((a) => (a.plate === p ? [a] : []));
    on.forEach((a, i) => {
      assert.ok(Math.abs(a.x) <= 128 && Math.abs(a.x + 60) <= 128 && Math.abs(a.y) <= 128 && Math.abs(a.y + 40) <= 128, 'on the plate');
      for (const b of on.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) >= 60 || Math.abs(a.y - b.y) >= 40, 'apart');
    });
  }
  assert.equal(layOut([block(300, 20)], A1, one).tooBig?.w, 300);
});

await test('plates: colors that meet in a layer are kept apart, or said to need an AMS', () => {
  const colour = (s: string) => s;
  /** A piece of bodies, each a colour from one height to another. */
  const piece = (...bodies: [string, number, number][]) => ({
    ...block(40, 40).pieces[0]!,
    main: bodies[0]![0],
    bodies: bodies.map(([slot, lo, hi]) => ({ slot, name: slot, positions: new Float32Array([0, 0, lo, 40, 0, lo, 0, 40, hi]), indices: new Uint32Array([0, 1, 2]) })),
  });
  const lay = (...pieces: ReturnType<typeof piece>[]) => layOut([{ ...block(1, 1), pieces }], A1, colour);
  const tag = piece(['white', 0, 1.6], ['red', 1.6, 2.4]);
  assert.deepEqual([lay(tag).plates, lay(tag).ams], [1, false], 'words on top');
  assert.deepEqual([lay(tag, piece(['white', 0, 1.6])).plates, lay(tag, piece(['white', 0, 13])).plates], [1, 2], 'a taller piece would change color with the words');
  assert.deepEqual([lay(tag, piece(['white', 0, 13], ['red', 2, 2.8])).plates, lay(piece(['white', 0, 13], ['red', 2, 2.8])).ams], [1, true], 'words on a floor between walls');
});

await test('every gift can be seen on its plate, and with its key ring and its back when it has them', () => {
  const ids = (g: typeof nameHeart, v: object, sets = 1) => {
    const b = built(...Array.from({ length: sets }, () => buildGift(on, g, v as Record<string, string>)));
    return viewsOf(g, b, layOut(b.sets, A1, () => 'red')).map((x) => x.id);
  };
  assert.deepEqual(ids(nameHeart, {}), ['plate', 'card']);
  assert.deepEqual(ids(nameHeart, { ring: 'none' }), ['plate']);
  assert.deepEqual(ids(nameHeart, { back: 'Always', ring: 'none' }), ['plate', 'back']);
  assert.deepEqual(ids(nameHeart, {}, 3), ['plate'], 'a list is only seen as it prints');
  assert.deepEqual(ids(puzzleHeart, {}), ['together', 'plate', 'card']);
  assert.deepEqual(plateSpots(5, [100, 100]), [[-120, 60], [0, 60], [120, 60], [-120, -60], [0, -60]]);
});

await test('the file is what the plate view shows, marked, with an object a piece', () => {
  const out = buildGift(on, puzzleHeart, {});
  const b = built(out);
  const colours = (slot: string) => (slot === puzzleHeart.slots[0]!.key ? '#cc0000' : '#ffffff');
  const laid = layOut(b.sets, A1, colours);
  assert.deepEqual(laid.at.map((a) => a.plate), [0, 1], 'two colors, two plates');
  assert.equal(layOut(b.sets, A1, () => '#cc0000').plates, 1, 'one color, one plate');
  const parts = fileParts(b, laid, colours);
  const spots = plateSpots(laid.plates, A1);
  assert.deepEqual(spots, [[-138, 0], [138, 0]], 'two plates side by side, their middle at 0');
  const seen = sceneOf(b, laid, colours, ON_PLATE, spots);
  const range = (p: ArrayLike<number>[], axis: number) => {
    let [lo, hi] = [Infinity, -Infinity];
    for (const a of p) for (let i = axis; i < a.length; i += 3) [lo, hi] = [Math.min(lo, a[i]!), Math.max(hi, a[i]!)];
    return [lo, hi];
  };
  for (const axis of [0, 1, 2]) {
    parts.forEach((part, i) => {
      // The view lays the second plate beside the first.
      const off = axis > 1 ? 0 : spots[(part.plate ?? 1) - 1]![axis]!;
      const [f, s] = [range([part.positions], axis), range([seen[i]!.positions], axis)];
      assert.ok(Math.abs(f[0]! + off - s[0]!) < 1e-3 && Math.abs(f[1]! + off - s[1]!) < 1e-3, `${part.name}, axis ${axis}`);
    });
  }
  assert.equal(new Set(parts.map((p) => p.group)).size, out.pieces.length);

  const raw = parts.map((p) => ({ vertProperties: Float32Array.from(p.positions), triVerts: p.indices }));
  const marked = markExport(raw, {
    seed: 'test',
    triangulate: (rings, eps) => triangulate(wasm, rings, eps),
    carve: (m, v) => carveSphere(wasm, m, [v.x, v.y, v.z], v.d),
  });
  assert.ok(marked.voidIn >= 0, 'the void is in');
  assert.ok(marked.vIn >= 0, 'the V is in');
  const file = buildThreeMF(
    parts.map((p, i) => ({ ...p, positions: marked.meshes[i]!.vertProperties, indices: marked.meshes[i]!.triVerts })),
    { title: 'Puzzle heart', generator: 'love-gifts', application: 'Vostok Labs Love Gift Studio', plateSize: A1 },
  );
  const back = readModel(file, 'gift.3mf');
  const triangles = marked.meshes.reduce((n, m) => n + m.triVerts.length / 3, 0);
  assert.equal(back.indices.length / 3, triangles, 'every triangle is in the file');
  for (const axis of [0, 1]) {
    // Bambu Studio lays plates out a fifth of a plate apart.
    const there = parts.map((p) => Array.from(p.positions, (n, i) => (i % 3 ? n : n + ((p.plate ?? 1) - 1) * A1[0] * 1.2)));
    const [a, b] = [range([back.positions], axis), range(there, axis)];
    assert.ok(Math.abs(a[1]! - a[0]! - (b[1]! - b[0]!)) < 0.01, 'and it is the same size');
  }
});

// ---- symbols among the words -----------------------------------------------------------------
const cat = holdSymbol({ id: 'fluent:cat-face', size: 100, turn: 0 });
const rose = holdSymbol({ id: 'fluent:rose', size: 120, turn: -30 });
const inside = loveYouMore.words.find((w) => w.kind === 'lines')!;
/** A line drawn as a gift draws it, and how wide each island of it is, left to right. */
const drawn = (text: string, picked = readSymbols({ [TEXT_SYMBOLS]: `${cat.codePointAt(0)!.toString(16)} fluent:cat-face 100 0` }), cap = 10, font = 'fredoka') =>
  withScope((keep: any) => {
    const k = new Kit(wasm, keep, face, library);
    k.picked = picked;
    const s = k.line(text, font, cap);
    const letters = s.islands().map((i) => i.box()).sort((a, b) => a.x0 - b.x0);
    return { ...s.box(), letters, area: s.area() };
  });

await test('a symbol stands in a line like a letter: on the line, as high as a capital, with air round it', () => {
  const [with_, less] = [drawn(`A${cat}B`), drawn('AB')];
  assert.ok(with_.w > less.w + 10, 'it takes a place of its own');
  assert.ok(with_.y0 > -0.6 && with_.y1 < 10.6 && with_.h > 10, 'on the line, as high as a capital');
  const [a, b] = [with_.letters[0]!, with_.letters.at(-1)!];
  const face = with_.letters.slice(1, -1);
  assert.ok(Math.min(...face.map((f) => f.x0)) - a.x1 > 1.4 && b.x0 - Math.max(...face.map((f) => f.x1)) > 1.4, 'air on both sides');
  // Handwriting reaches past its own letters: the symbol stays off that too.
  const script = drawn(`Emma${cat}`, undefined, 10, 'pacifico');
  assert.ok(script.letters.length > 1, 'not run into the last letter');
  const big = drawn(cat, new Map([[cat, { id: 'fluent:cat-face', size: 150, turn: 0 }]]));
  assert.ok(Math.abs(big.h / drawn(cat).h - 1.5) < 0.02 && Math.abs((big.y0 + big.y1) / 2 - 5) < 0.05, 'larger about the middle of the line');
  const [level, turned] = [drawn(rose, new Map([[rose, { id: 'fluent:rose', size: 100, turn: 0 }]])), drawn(rose, new Map([[rose, { id: 'fluent:rose', size: 100, turn: 90 }]]))];
  assert.ok(Math.abs(level.h - turned.w) < 0.1 && Math.abs(level.w - turned.h) < 0.1, 'turned');
});

await test('a gift prints a symbol in one line, in several, and in a list', () => {
  const built = (g: typeof nameHeart, v: Record<string, string>) => buildGift({ ...on, symbol: library }, g, { ...openGift(g).values, ...v, [TEXT_SYMBOLS]: `${cat.codePointAt(0)!.toString(16)} fluent:cat-face 100 0` });
  const ink = (b: BuildOut) => b.pieces.flatMap((p) => p.bodies).reduce((n, x) => n + x.indices.length, 0);
  for (const [g, key, text] of [
    [nameHeart, name.key, 'Mia'],
    [loveYouMore, inside.key, 'I love\nyou'],
    [classCards, 'names', 'Mia\nLeo'],
  ] as const) {
    const b = built(g, { [key]: text.replace('Mia', `Mia ${cat}`).replace('you', `${cat} you`) });
    assert.deepEqual([b.problems, b.left], [[], undefined], g.id);
    assert.ok(ink(b) > ink(built(g, { [key]: text })) + 300, `${g.id}: the cat is drawn`);
    assert.ok(b.pieces.every((p) => !p.name.includes(cat)), `${g.id}: the parts keep plain names`);
  }
  // The words stay in the font picked: the letters are the ones drawn without it.
  const [plain, beside] = [drawn('Mia'), drawn(`Mia ${cat}`)];
  assert.deepEqual(beside.letters.slice(0, 4).map((l) => l.w.toFixed(3)), plain.letters.map((l) => l.w.toFixed(3)));
  // Outlines that never came, or a character that is no symbol here: left out, as a letter no font has is.
  const lost = buildGift(on, nameHeart, { ...openGift(nameHeart).values, [name.key]: `Mia${cat}`, [TEXT_SYMBOLS]: '' });
  assert.equal(lost.left, 'some');
});

await test('a symbol counts as one letter, and never changes the file name', () => {
  assert.equal(lengthOf(`Mia ${cat}`), 5);
  assert.ok(fits(name, 'x'.repeat(name.max - 1) + cat) && !fits(name, 'x'.repeat(name.max) + cat));
  assert.ok(wordsStop(nameHeart, { [name.key]: cat.repeat(name.max * 4 + 1) }).length, 'too many are too long');
  assert.equal(plainText(`Mia ${cat}`), `Mia ${cat}`);
  assert.equal(withoutSymbols(`I love ${cat} you`), 'I love you');
  assert.equal(fileBase(nameHeart, { [name.key]: `Mia${cat}` }), fileBase(nameHeart, { [name.key]: 'Mia' }));
});

await test('symbols travel with the words, and one resized is resized everywhere', () => {
  remember(name, `Mia ${cat}`);
  const there = openGift(puzzleHeart);
  const at = puzzleHeart.words.find((w) => w.role === 'them')!.key;
  assert.equal(there.values[at], `Mia ${cat}`);
  assert.deepEqual([...readSymbols(there.values)], [[cat, { id: 'fluent:cat-face', size: 100, turn: 0 }]]);
  setSymbol(cat, { id: 'fluent:cat-face', size: 80, turn: 15 });
  assert.equal(readSymbols(openGift(puzzleHeart, there).values).get(cat)!.size, 80);
  // Taken out of the words, it is taken out of what is kept beside them.
  there.values[at] = 'Mia';
  keepSymbols(puzzleHeart, there.values);
  assert.equal(there.values[TEXT_SYMBOLS], '');
  restoreSymbols({ [TEXT_SYMBOLS]: `${cat.codePointAt(0)!.toString(16)} fluent:cat-face 100 0` });
  assert.equal(symbolOf(cat)!.size, 100, 'an undo step brings the size back');
  remember(name, '');
});

await test('a symbol that is copied is one of its own', () => {
  const two = (text: unknown) => [...String(text)].filter(isSymbolChar);
  const { values: v } = openGift(loveYouMore);
  // Pasted again in the same words: the first keeps its character.
  v.front = ownIn(loveYouMore, v, 'front', `I ${cat} you ${cat}`);
  const [first, copy] = two(v.front);
  assert.ok(first === cat && copy !== cat && v.front === `I ${cat} you ${copy}`);
  assert.deepEqual(symbolOf(copy!), symbolOf(cat));
  setSymbol(copy!, { id: 'fluent:cat-face', size: 150, turn: 20 });
  assert.equal(symbolOf(cat)!.size, 100, 'the size of one is not the size of the other');
  assert.equal(ownIn(loveYouMore, v, 'front', v.front), v.front, 'nothing changes twice');
  // In another field, as large as the one it was copied from.
  v.top = ownIn(loveYouMore, v, 'top', `More ${copy}`);
  const [there] = two(v.top);
  assert.ok(there !== copy && there !== cat && symbolOf(there!)!.size === 150);
  // Cut out and pasted elsewhere, it is still itself.
  v.front = 'I you';
  assert.equal(ownIn(loveYouMore, v, 'bottom', `So ${cat}`), `So ${cat}`);

  // A name that is carried to two places, in words that write themselves.
  remember({ role: 'you' }, `Leo${cat}`);
  remember({ role: 'them' }, 'Mia');
  const book = openGift(storyBook);
  const stands = () => [...two(book.values.names), ...two(book.values.inside)];
  const at = stands();
  assert.ok(at.length === 2 && at[0] !== at[1] && at.includes(cat), String(at));
  assert.equal(readSymbols(book.values).size, 2);
  openGift(storyBook, book);
  assert.deepEqual(stands(), at, 'and opened again each is the one it was');
  remember({ role: 'you' }, '');
  remember({ role: 'them' }, '');

  // A file from before.
  const code = cat.codePointAt(0)!.toString(16);
  const old = coerceValues(loveYouMore, { ...openGift(loveYouMore).values, front: `A${cat}`, top: `B${cat}${cat}`, [TEXT_SYMBOLS]: `${code} fluent:cat-face 100 0` });
  takeSymbols(loveYouMore, old);
  assert.equal(new Set([...two(old.front), ...two(old.top)]).size, 3);
  assert.equal(readSymbols(old).size, 3);
  assert.equal(two(old.front)[0], cat);
});

await test('a symbol is never too small to be recognized, and keeps off the lines beside it', () => {
  const size = (n: number) => ({ [TEXT_SYMBOLS]: `${cat.codePointAt(0)!.toString(16)} fluent:cat-face ${n} 0` });
  /** How high it prints alone, where the letters are `cap` mm. */
  const high = (cap: number, n: number) => {
    const g = { ...nameHeart, build: (k: Kit) => ({ pieces: [{ id: 'a', name: 'A', bodies: [{ slot: 'text', name: 'A', solid: k.prism(k.words(cat, 'fredoka', k.rect(60, 60), { y0: 0, y1: 0, max: cap, min: cap })!.shape, 0, 1) }] }] }) };
    const [p] = buildGift({ ...on, symbol: library }, g as unknown as typeof nameHeart, { ...openGift(nameHeart).values, [name.key]: cat, ...size(n) }).pieces;
    return p!.max[1] - p!.min[1];
  };
  for (const [cap, n, mm] of [[5, 70, 6], [5, 100, 6.6], [4, 70, 6], [8, 70, 6], [5, 150, 7.9], [10, 70, 7.4], [10, 100, 10.5]] as const) {
    const is = high(cap, n);
    assert.ok(is > mm - 0.15 && is < mm * 1.1, `${n} % beside ${cap} mm letters: ${is}`);
  }
  assert.ok(high(5, 70) < high(5, 85) && high(5, 85) < high(5, 100) && high(5, 100) < high(5, 120), 'every size is another one, beside small letters too');
  assert.equal(readSymbols(size(50)).get(cat)!.size, 70, 'a smaller size in a file is the smallest there is');

  withScope((keep: any) => {
    const k = new Kit(wasm, keep, face, library);
    k.picked = readSymbols(size(100));
    k.beside = new Map([[cat, 5]]);
    const line = k.line(cat, 'fredoka', 5);
    assert.ok(Math.abs(k.printable(line, 3).area() - line.area()) < 1e-6 && Math.abs(line.grow(0.3).area() - line.area()) < 1e-6, 'not made bolder with the letters');
    for (const [rows, over] of [[['ggg', cat], (y: number) => y > 0], [[cat, 'lll'], (y: number) => y > 0]] as const) {
      const boxes = k.stack([...rows], 'fredoka', 5, 1.2).islands().map((i) => i.box());
      const mid = Math.min(...boxes.filter((b) => over(b.y0)).map((b) => b.y0)) - Math.max(...boxes.filter((b) => !over(b.y0)).map((b) => b.y1));
      assert.ok(mid > 1, `${mid} mm between the lines`);
    }
  });
  // The same in the small rows of cards and tags, whatever size the symbols are.
  withScope((keep: any) => {
    for (const n of [70, 100, 150]) {
      const k = new Kit(wasm, keep, face, library);
      k.picked = readSymbols(size(n));
      k.beside = new Map([[cat, 5]]);
      const wide = roomOf(k.rect(80, 80));
      for (const text of [`gg${cat} ${cat}ll`, `MY ${cat}${cat}`]) {
        const o = { y: 0, lines: 2, max: 5, min: 5, leading: 1.18 };
        const made = new Writer(k, 'fredoka').written(text.split(' '), wide, o, 5);
        assert.ok(made.shape.islands().length >= [...text].length - 1, `${text} at ${n} %: a symbol runs into the row beside it`);
        const plain = new Writer(k, 'fredoka').written(['MY', 'TEA'], wide, o, 5);
        assert.ok(made.down > plain.down && Math.abs(plain.down - 5.9) < 1e-9, 'only rows with a symbol move apart');
      }
    }
  });
  // The smallest letters of a gift: each symbol was drawn for the letters it stands beside.
  const v = { ...openGift(classCards).values, size: 48, textSize: 50, names: `Mia${cat}`, message: 'You rock!', ...size(100) };
  let ok = false;
  buildGift({ ...on, symbol: library }, classCards, v, (_, k) => { ok = k.found.get(cat)! < 5.1 && k.beside.has(cat) && !k.tooSmall().size; });
  assert.ok(ok);
});

await test('a symbol turned upright stays in its row, leaves the letters as they are, and may be a title by itself', () => {
  const key = String.fromCodePoint(0xf0000 + 9);
  const turned = (n: number, by: number) => `${key.codePointAt(0)!.toString(16)} material:key ${n} ${by}`;
  withScope((keep: any) => {
    for (const n of [70, 100, 150]) for (const by of [0, 45, 90]) {
      const k = new Kit(wasm, keep, face, library);
      k.picked = readSymbols({ [TEXT_SYMBOLS]: turned(n, by) });
      const most = n === 150 ? 1.575 : 1.05;
      assert.ok(k.line(key, 'fredoka', 10).box().h <= 10 * most * 1.05, `${n} % turned ${by}`);
      const wide = roomOf(k.rect(80, 80));
      const o = { y: 0, max: 6, min: 6 };
      const plain = new Writer(k, 'dancing-script').written(['HUG ME'], wide, o, 6).shape.area();
      const set = new Writer(k, 'dancing-script');
      set.written([`${key}${key}`], wide, o, 6);
      assert.ok(Math.abs(set.written(['HUG ME'], wide, o, 6).shape.area() - plain) < 0.01, 'the letters after a line of symbols are as bold as ever');
      const beside = new Writer(k, 'dancing-script').written([`HUG ME${key}`], wide, o, 6).shape as Written;
      assert.ok(Math.abs(beside.letters.area() - plain) < 0.02 * plain, 'and so are those beside one');
    }
  });
  for (const n of [100, 150]) for (const by of [0, 90]) assert.deepEqual(buildGift({ ...on, symbol: library }, ourDate, { ...openGift(ourDate).values, top: key, [TEXT_SYMBOLS]: turned(n, by) }).problems, []);
});

const who = { role: 'them' as const };
const to = coupons.words.find((w) => w.key === 'who')!;
await test('a name an idea brings stays on its gift until another is typed', () => {
  remember(who, 'Nina');
  const open = openGift(coupons);
  takeIdea(coupons, open, { who: 'Mom', title: 'Thank-you coupons' });
  assert.equal(openGift(coupons, open).values.who, 'Mom');
  assert.equal(openGift(nameHeart).values[name.key], 'Nina', 'and does not travel');
  remember(who, 'Ella');
  assert.equal(openGift(coupons, open).values.who, 'Ella');
  // Typed over the idea's name here, and a newer one elsewhere: the newest counts, also when it is the
  // one from before the idea.
  takeIdea(coupons, open, { who: 'Mom' });
  typeWord(open, to, 'Zed');
  assert.equal(openGift(nameHeart).values[name.key], 'Zed');
  remember(who, 'Ella');
  assert.equal(openGift(coupons, open).values.who, 'Ella');
  remember(who, '');
});

await test('undo, redo, a reset and a file leave the names on the other gifts as the customer typed them', () => {
  const elsewhere = () => openGift(bookmark).values.name;
  // Too long for the coupons, so they show the sample: undoing there must not lose it.
  const long = 'Maximiliana R';
  assert.ok(long.length > to.max && long.length <= bookmark.words.find((w) => w.key === 'name')!.max);
  remember(name, long);
  let open = openGift(coupons);
  const before = stepOf(open);
  takeIdea(coupons, open, { who: 'Mom' });
  const after = stepOf(open);
  open = takeStep(before);
  assert.deepEqual([open.values.who, elsewhere()], ['Mia', long], 'undo');
  open = takeStep(after);
  assert.deepEqual([open.values.who, elsewhere()], ['Mom', long], 'redo');
  // The step still knows where the name came from: it stays, as it does without an undo.
  remember(name, 'Ann');
  open = openGift(coupons);
  takeIdea(coupons, open, { who: 'Mom' });
  open = openGift(coupons, takeStep(stepOf(open)));
  assert.deepEqual([open.values.who, elsewhere()], ['Mom', 'Ann'], 'a step, then away and back');
  // A name borrowed from another field is not made this field's own by an undo.
  open = takeStep(stepOf(openGift(coupons)));
  remember(name, 'Bea');
  assert.equal(openGift(coupons, open).values.who, 'Bea');
  // A saved gift: the idea's name stays on it, a typed one travels.
  const file = (words: Record<string, string>) => coerceValues(coupons, JSON.parse(JSON.stringify({ ...openGift(coupons).values, ...words })));
  open = loadGift(coupons, file({ who: 'Mom' }));
  assert.deepEqual([openGift(coupons, open).values.who, elsewhere()], ['Mom', 'Bea'], 'an idea in a file');
  open = loadGift(coupons, file({ who: 'Olga' }));
  assert.deepEqual([open.values.who, openGift(puzzleHeart).values[puzzleHeart.words.find((w) => w.role === 'them')!.key]], ['Olga', 'Olga'], 'a typed name in a file');
  remember({ role: 'them' }, '');
  remember(name, '');
  rememberColours(['#161616', '#f7f7f5']);
  const dark = stepOf(openGift(nameHeart));
  rememberColours(['#f2c4c9', '#c8102e']);
  takeStep(dark);
  assert.deepEqual(Object.values(openGift(coupons).values).filter((x) => x === '#161616').length > 0, true, 'colors go back too');
});

await test('two rows of a date title keep a symbol in one off the other', () => {
  const cat = String.fromCodePoint(0xf0000 + 21), rose = String.fromCodePoint(0xf0000 + 22);
  const of = (top: string, size: number) => {
    const v = { ...openGift(ourDate).values, top, [TEXT_SYMBOLS]: `${cat.codePointAt(0)!.toString(16)} fluent:cat-face ${size} 0\n${rose.codePointAt(0)!.toString(16)} fluent:rose ${size} 0` };
    const built = buildGift({ ...on, symbol: library }, ourDate, v);
    assert.deepEqual(built.problems, [], `${top} ${size}`);
    return Math.max(...built.pieces.map((p) => p.max[1]! - p.min[1]!));
  };
  const plain = of('Summer Winter Autumn', 100);
  assert.ok(of(`Summer ${cat} Winter ${rose}`, 150) > plain + 0.5, 'the band gets deeper for them');
});

await test('a symbol is no letter: not the first of a name, and no reason for another font', () => {
  assert.deepEqual([`${cat} mia`, cat, '♥ émile', ' leo ', '', `${cat}${rose}`].map(firstLetter), ['M', cat, 'É', 'L', '', cat]);
  const names = { you: `${cat}leo`, them: `${rose} mia` } as Record<string, string>;
  const typed = (role: string) => names[role];
  assert.equal(ringDish.fill!({}, typed).inside, 'L ♥ M');
  assert.equal(fidgetHeart.fill!({}, typed).letter, 'M');
  // 16 letters, one of them a symbol.
  assert.equal(storyBook.fill!({}, (role) => (role === 'you' ? `Valentina${cat}` : 'Leo')).names, `Valentina${cat} & Leo`);
  assert.deepEqual(storyBook.fill!({}, (role) => (role === 'you' ? `Valentina${cat}!` : 'Leo')), {});

  const lines: [string, string][] = [];
  const line = Kit.prototype.line;
  Kit.prototype.line = function (this: Kit, text, font, ...rest) {
    lines.push([text, font]);
    return line.call(this, text, font, ...rest);
  };
  try {
    const picked = { [TEXT_SYMBOLS]: `${cat.codePointAt(0)!.toString(16)} fluent:cat-face 100 0` };
    buildGift({ ...on, symbol: library }, ourSong, { ...openGift(ourSong).values, font: 'pacifico', artist: `Leo ${cat}`, ...picked });
    assert.deepEqual([...new Set(lines.filter(([t]) => t.includes(cat)).map(([, f]) => f))], ['bebas-neue'], 'the artist stays in small capitals');
    lines.length = 0;
    buildGift({ ...on, symbol: library }, classCards, { ...openGift(classCards).values, names: `${cat}mia`, ...picked });
    assert.ok(lines.some(([t]) => t === 'M') && !lines.some(([t]) => t === cat), 'the card snaps out an M');
  } finally {
    Kit.prototype.line = line;
  }
});

await test('a project saved with symbols comes back with them, and a broken one without', () => {
  const { values } = openGift(nameHeart);
  Object.assign(values, { [name.key]: `Mia${cat}${rose}`, many: true, names: `Ana ${cat}\nBen` });
  keepSymbols(nameHeart, values);
  const file = JSON.parse(JSON.stringify(values));
  const back = coerceValues(nameHeart, file);
  assert.deepEqual(back, values);
  takeSymbols(nameHeart, back);
  assert.deepEqual(back, values, 'the same symbols keep their characters');

  // The same character is another symbol in this file.
  const other = coerceValues(nameHeart, { ...file, [TEXT_SYMBOLS]: String(file[TEXT_SYMBOLS]).replace('cat-face', 'dog-face') });
  takeSymbols(nameHeart, other);
  const [dog, still] = [...String(other[name.key]).slice(3)];
  assert.ok(dog !== cat && still === rose && other.names === `Ana ${dog}\nBen`);
  assert.deepEqual([symbolOf(dog!)!.id, symbolOf(cat)!.id], ['fluent:dog-face', 'fluent:cat-face']);

  for (const bad of [undefined, 7, {}, 'f0000', 'zzzzz a b c', String(file[TEXT_SYMBOLS]).replaceAll('fluent:', 'nowhere:')]) {
    const v = coerceValues(nameHeart, { ...file, [TEXT_SYMBOLS]: bad });
    assert.deepEqual([v[name.key], v.names, TEXT_SYMBOLS in v], ['Mia', 'Ana \nBen', false], String(bad));
  }
  const wild = readSymbols({ [TEXT_SYMBOLS]: 'f0000 fluent:rose 999 -999, 110000 fluent:rose 100 0, 00041 fluent:rose 100 0' });
  assert.deepEqual([...wild.values()], [{ id: 'fluent:rose', size: 150, turn: -180 }]);
});

if (failed) process.exit(1);
