// Every gift, held to the same promises: it opens printable, its message ideas fit it, its texts
// fit their places on the page, and its picture is of the gift as it is today.
//   pnpm --filter love-gifts test
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import CARDS from '../src/cards.json';
import { coerceValues } from '../src/project';
import { openGift } from '../src/carry';
import { GIFTS } from '../src/gifts/index';
import type { Values } from '../src/gift';
import { IDEAS } from '../src/ideas';
import { fillSample } from '../src/carry';
import { buildGift, openingValues, openingsOf } from '../src/kit/build';
import { checkModel, moved } from '../src/kit/check';
import { layOut } from '../src/plate';
import { viewsOf } from '../src/scene';
import { contrastRatio } from '@vostok/ui-kit';
import { APP, face, join, kernel } from '../tools/lib.mjs';
import { cardKey } from '../tools/look.mjs';

let failed = 0;
// `node tools/test.mjs gifts 1/2`: every second test, so that two runs side by side make the whole.
const [part = 1, parts = 1] = (process.argv[3] ?? '').split('/').filter(Boolean).map(Number);
let nth = 0;
async function test(name: string, run: () => void | Promise<void>) {
  if (nth++ % parts !== part - 1) return;
  try {
    await run();
    console.log('ok   ' + name);
  } catch (e) {
    failed++;
    console.log('FAIL ' + name + '\n     ' + String((e as Error).message).split('\n').join('\n     '));
  }
}
const on = { wasm: await kernel(), face, symbol: () => null };

await test('the page: one id each, a line that fits a phone card, no more colours and fields than it needs', () => {
  assert.equal(new Set(GIFTS.map((g) => g.id)).size, GIFTS.length);
  assert.equal(new Set(GIFTS.map((g) => g.name)).size, GIFTS.length);
  for (const g of GIFTS) {
    assert.ok(g.line.length <= 28 || g.group === 'games', `${g.id}: "${g.line}" is ${g.line.length} characters`);
    assert.ok(g.slots.length >= 1 && g.slots.length <= 3, `${g.id}: ${g.slots.length} colours`);
    assert.ok(g.words.length <= 5, `${g.id}: ${g.words.length} fields to type in`);
    // One bag holds words, colours and settings: a key used twice would print a colour's code.
    const keys = [...g.words.map((w) => w.key), ...g.slots.map((s) => s.key), ...Object.keys(openingsOf(g)), ...g.settings.flatMap((s) => (s.kind === 'font' || s.kind === 'symbol' ? [s.kind] : [])), ...(g.words.some((w) => w.more) ? ['names', 'many'] : [])];
    assert.equal(new Set(keys).size, keys.length, `${g.id}: a key is used twice in ${keys}`);
  }
});

await test('a gift opens with what it was designed with, and a saved file brings it all back', () => {
  for (const g of GIFTS) {
    const v = openingValues(g);
    assert.deepEqual(coerceValues(g, JSON.parse(JSON.stringify(v))), v, g.id);
    for (const s of g.settings) assert.ok(('key' in s ? s.key : s.kind) in v, `${g.id}: no opening ${s.kind}`);
    for (const s of g.settings) if (s.kind === 'size') assert.ok(Number(v[s.key]) >= s.min && Number(v[s.key]) <= s.max, `${g.id}: opens outside its own ${s.label}`);
    if (g.contrast) assert.ok(contrastRatio(String(v[g.slots[0]!.key]), String(v[g.slots[1]!.key])) >= g.contrast, `${g.id}: opens under its own contrast`);
  }
});

await test('the halves of a puzzle hold together flat on a table, whichever way they are pulled', () => {
  for (const g of GIFTS.filter((x) => x.id.startsWith('puzzle-'))) {
    const size = g.settings.find((s) => s.kind === 'size')!;
    for (const mm of [size.min, Number(openingValues(g).size), size.max]) {
      for (const fit of ['loose', 'tight']) buildGift(on, g, { ...openGift(g).values, size: mm, fit }, (m, k) => {
        const [left, right] = m.pieces.map((p) => k.sec(moved(p.bodies[0]!.solid, p.show?.together ?? {}).m.slice(2)));
        assert.ok(left!.and(right!).area() < 0.01, `${g.id} ${mm} ${fit}: the halves overlap`);
        assert.ok(left!.grow(0.3).and(right!.grow(0.3)).area() > 1, `${g.id} ${mm} ${fit}: the halves are not together`);
        for (let deg = 90; deg <= 270; deg += 10) {
          const [x, y] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
          let held = false;
          for (let d = 0.4; d < 16 && !held; d += 0.4) held = left!.move(x * d, y * d).and(right!).area() > 0.05;
          assert.ok(held, `${g.id} ${mm} mm wide, ${fit}: slides apart at ${deg} degrees`);
        }
      });
    }
  }
});

for (const g of GIFTS) {
  await test(`${g.id}: opens printable`, () => {
    let bad: string[] = [];
    const b = buildGift(on, g, openGift(g).values, (m, k) => void (bad = checkModel(g, m, k, g.limits)));
    assert.deepEqual(bad, []);
    assert.ok(b.pieces.length);
    assert.deepEqual(b.problems, []);
    const seen = viewsOf(g, { kind: 'built', sets: [b], surfaces: [], props: [] }, layOut([b], [256, 256], (s) => s)).map((x) => x.id);
    for (const view of g.views ?? []) assert.ok(seen.includes(view.id), `nothing moves in the view ${view.label}`);
  });

  const said = IDEAS[g.id];
  if (said)
    await test(`${g.id}: each of its ${said.ideas.length} ideas fits`, () => {
      for (const key of said.fields) assert.ok(g.words.some((w) => w.key === key), `no field called ${key}`);
      for (const idea of said.ideas) {
        assert.equal(idea.fill.length, said.fields.length);
        const v = { ...openGift(g).values, ...Object.fromEntries(said.fields.map((key, i) => [key, fillSample(idea.fill[i]!)])) };
        const b = buildGift(on, g, v);
        assert.deepEqual(b.problems, [], JSON.stringify(idea.fill));
        assert.ok(b.pieces.length);
      }
    });
}
await test('nothing, cut from something, takes nothing away, and what stands on a face touches it', () => {
  buildGift(on, GIFTS[0]!, {}, (_, k) => {
    const block = k.prism(k.rect(10, 10), 0, 1.2);
    for (const none of [k.prism(k.none(), 0, 3), k.plate(k.none(), 0, 3, { top: 0.4 })]) {
      assert.ok(none.empty());
      assert.ok(Math.abs(block.sub(none).volume() - 120) < 1e-3);
      assert.ok(Math.abs(block.add(none).volume() - 120) < 1e-3);
    }
    for (const z of [0.6, 1.2, 1.4, 2.2, 3.3]) {
      const two = k.prism(k.rect(10, 10), 0, z).add(k.plate(k.rect(4, 4), z, 0.8, { top: 0.2 }));
      assert.equal(two.m.decompose().length, 1, `on a face at ${z}`);
    }
  });
});

/** Each button of a clicker, and how it is asked to stand: small and large, tight and with walls. */
const CLICKS: Record<string, Values[]> = {
  'heart-clicker': [{ size: 40 }, { size: 65, fit: 'tight' }],
  'candy-clicker': [{ size: 40, fit: 'tight' }, { size: 65 }],
  'name-clicker': [{ name: 'WI' }, ...['low', 'standard', 'thocky'].map((keycap) => ({ name: 'WI', keycap, frame: 'walls', fit: 'tight' }))],
  'love-clicker': [{}, { symbol: 'star', fit: 'tight' }],
};
for (const [id, tries] of Object.entries(CLICKS))
  await test(`${id}: every button goes all the way down without touching its base`, () => {
    const g = GIFTS.find((x) => x.id === id)!;
    for (const v of tries)
      buildGift(on, g, v, (m, k) => {
        const [base, ...buttons] = m.pieces;
        const well = k.join(...base!.bodies.map((b) => b.solid));
        assert.ok(buttons.length);
        for (const b of buttons) {
          const pose = b.show!.together!;
          const [x, y, z] = pose.move!;
          const down = moved(k.join(...b.bodies.map((q) => q.solid)), { ...pose, move: [x, y, z - 4] });
          assert.ok(down.and(well).volume() < 0.05, `${b.name} ${JSON.stringify(v)}`);
        }
      });
  });

await test('no ideas for a gift that is not there', () => {
  for (const id of Object.keys(IDEAS)) assert.ok(GIFTS.some((g) => g.id === id), id);
});

/** The pictures of a gift, and what each is taken with: itself, and every option shown as a picture. */
const picturesOf = (g: (typeof GIFTS)[number]): [string, object][] => [
  [g.id, {}],
  ...g.settings.flatMap((s): [string, object][] => {
    const key = s.kind === 'shape' ? s.kind : s.kind === 'pattern' || (s.kind === 'pick' && s.pictures) ? s.key : '';
    return key && 'options' in s ? s.options.map((o) => [`${g.id}.${key}.${o.id}`, { [key]: o.id }]) : [];
  }),
];
for (const g of GIFTS)
  await test(`${g.id}: its pictures are there, and of the gift as it is: node tools/cards.mjs`, () => {
    const old = picturesOf(g).filter(([name, set]) => {
      const v = { ...openingValues(g), ...set };
      return !existsSync(join(APP, 'public/cards', `${name}.webp`)) || (CARDS as Record<string, string>)[name] !== cardKey(v, buildGift(on, g, v));
    });
    assert.deepEqual(old.map(([name]) => name), []);
  });
await test('no pictures of nothing', () => {
  const wanted = new Set(GIFTS.flatMap(picturesOf).map(([name]) => name));
  assert.deepEqual(Object.keys(CARDS).filter((n) => !wanted.has(n)), []);
});

console.log(`${Math.round(performance.now() / 1000)} s, ${Math.round(process.memoryUsage().rss / 1e6)} MB, part ${part} of ${parts}: ${nth} tests in all, ${failed} failed`);
if (failed) process.exit(1);
