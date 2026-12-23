// Dev only: node tools/rows.mjs [id,id]  Gifts written in rows, with symbols in every row: how long each
// takes, how often it is made over, and whether a symbol touches another row.
import { face, gifts, kernel, symbols } from './lib.mjs';
const ids = (process.argv[2] ?? 'candy-hearts,reasons,coupons,naughty-pass,pocket-hug,class-cards').split(',');
const { GIFTS, buildGift, openingValues } = await gifts(ids);
const pics = ['vostok:heart', 'vostok:star', 'fluent:cat-face', 'fluent:rose', 'vostok:teddy-bear', 'material:key'];
const wasm = await kernel();
const symbol = await symbols(pics);
console.log(pics.filter((p) => !symbol(p)?.length).map((p) => `no ${p}`).join() || 'all symbols there');
const c = (n) => String.fromCodePoint(0xf0000 + n);
const say = (t) => t.replace(/\{(\d)\}/g, (_, n) => c(+n));
const WORDS = {
  'candy-hearts': [{ list: 'MY {3} {4}\n{2}HUG ME{5}\nYOU {0} {0}\n{1} MINE {1}' }],
  reasons: [{ title: 'Why {3} I love {2}', list: 'You {3} find my {4} keys\nYou {5} warm {2} up the car\nYou still {0} hold {1} my hand' }, { title: 'Why {0}{1}{2} I {3} love {4} {5} Mia {0}{1}' }, { title: 'Why I love Mia' }],
  coupons: [{ heading: 'Good {0} one', list: 'Back {3} rub {4}\nBreakfast {2} in {5} bed\nMovie {1} your {1} choice' }],
  'pocket-hug': [{ card: true, title: 'A little {3}', message: "for {2} when {4} I can't {5} be there {0}", word: 'big {4} hug {3}' }],
  'naughty-pass': [{ title: 'Naughty {3} pass {4}', small: 'Valid {2} only {4} tonight', to: 'Mia{0}', by: 'Leo{5}' }],
  'class-cards': [{ names: 'Noah{2}\n{3}Lily{4}\nMaximil{5}{0}', message: 'You {3} are {2} so {4} great', from: 'Sofia{1}' }],
};
if (!process.argv.includes('--pictures')) for (const g of GIFTS) for (const words of WORDS[g.id] ?? []) for (const size of [70, 100, 150]) for (const textSize of [50, 100]) {
  const v = { ...openingValues(g), ...Object.fromEntries(Object.entries(words).map(([a, b]) => [a, typeof b === 'string' ? say(b) : b])), textSize, textSymbols: pics.map((p, i) => `${(0xf0000 + i).toString(16)} ${p} ${size} 0`).join('\n') };
  if (!Object.values(words).some((x) => /\{/.test(x)) && (size !== 100 || textSize !== 100)) continue;
  let n = 0;
  const t = Date.now();
  let caps = '';
  const built = buildGift({ wasm, face, symbol }, { ...g, build: (k, w) => { n++; const m = g.build(k, w); caps += ` ${Math.min(...k.found.values()).toFixed(2)}`; return m; } }, v);
  console.log(`${g.id} symbols ${size} text ${textSize}: ${Date.now() - t} ms, made ${n} times, smallest capitals${caps}${built.problems.length ? ' | ' + built.problems : ''}`);
}
// With --pictures: each gift from straight above, at three sizes of its symbols.
if (process.argv.includes('--pictures')) {
  const { render, partsOf } = await import('./render.mjs');
  const { APP, join } = await import('./lib.mjs');
  const shots = {};
  for (const g of GIFTS) for (const [size, textSize] of [[70, 50], [100, 100], [150, 100]]) {
    const v = { ...openingValues(g), ...Object.fromEntries(Object.entries(WORDS[g.id][0]).map(([a, b]) => [a, typeof b === 'string' ? say(b) : b])), textSize, textSymbols: pics.map((p, i) => `${(0xf0000 + i).toString(16)} ${p} ${size} 0`).join('\n') };
    shots[`rows-${g.id}-${size}`] = { w: 640, h: 640, bg: '#f3eeee', n: 40, fill: 0.95, dir: [0, -0.001, 1], parts: partsOf(buildGift({ wasm, face, symbol }, g, v), v, 'plate') };
  }
  await render(shots, (n) => join(APP, 'tools', 'out', `${n}.png`));
}
