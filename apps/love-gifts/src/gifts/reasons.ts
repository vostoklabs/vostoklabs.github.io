// A heart for every reason, numbered, in a heart box that says on its lid what they are. Without
// the box the title goes on a first heart in the other color.
import type { Gift, Piece, Values } from '../gift';
import { FIT_HELP, alone, boxed, casing, gapOf, set } from '../engines/set-box';
import { LINE, SMALL_FACE, Writer, listOf, nested, print, roomOf, smallCaps, tooMany } from '../engines/stationery';
import { FOOT, type Kit } from '../kit/kit';
import type { Section } from '../kit/section';

const HEART = { tall: 0.94, tip: 0.07 };
const T = 2;

/** The title on a heart `W` wide, the symbol under it in the point: as low as it must and as high as
 *  it may. Null when the title does not fit. */
function titled(k: Kit, v: Values, W: number, room: Section): Section | null {
  const b = room.box();
  const mid = b.y0 + b.h * 0.56;
  if (!k.has(v.title)) return alone(k, k.mark(v, W * 0.42), room, 0, mid);
  const mark = k.mark(v, W * 0.15);
  const s = mark?.box();
  let low = -Infinity;
  if (mark && s) for (low = b.y0 + s.h / 2; low < mid && !room.holds(mark.move(0, low), 0.05); ) low += 0.5;
  const gap = W * 0.045;
  const above = s ? room.and(k.rect(W * 3, W * 3, 0, 0, low + s.h / 2 + gap + W * 1.5)) : room;
  const words = k.words(String(v.title), String(v.font), above, { y0: mid - W * 0.02, y1: mid + W * 0.1, lines: 3, max: W * 0.19, leading: 1.36, ...k.how(v) });
  if (!words) return null;
  return mark && s ? words.shape.add(mark.move(0, Math.max(low, words.shape.box().y0 - gap - s.h / 2))) : words.shape;
}

export const gift: Gift = {
  id: 'reasons',
  group: 'cards',
  name: 'Reasons why',
  line: 'A box of numbered hearts',
  words: [
    { key: 'title', label: 'Title', sample: 'Why I love {them|Mia}', max: 24 },
    {
      key: 'list', label: 'Reasons, one per line', max: 24, kind: 'list', rows: 20,
      sample: 'Your laugh\nYou make the coffee\nYou talk to the dog\nYou find my keys\nYou let me sleep in\nYou warm up the car\nYou kill the spiders\nYou laugh at my jokes\nYou wait up for me\nYou still hold my hand',
    },
  ],
  settings: [
    { kind: 'switch', key: 'box', label: 'Box', in: 'shape' },
    { kind: 'switch', key: 'numbers', label: 'Numbers', in: 'shape' },
    { kind: 'switch', key: 'border', label: 'Border', in: 'shape' },
    { kind: 'size', key: 'size', label: 'Width', min: 45, max: 70 },
    { kind: 'font', size: true },
    { kind: 'symbol', size: true, turn: true },
    { kind: 'fit', help: FIT_HELP, when: (v) => !!v.box },
  ],
  slots: [{ key: 'body', label: 'Heart' }, { key: 'text', label: 'Words' }],
  pair: 'classic',
  defaults: { box: true, numbers: true, border: true, size: 54, font: 'pacifico', symbol: 'heart', fit: 'normal' },
  views: [{ id: 'open', label: 'Open' }, { id: 'closed', label: 'Closed' }],
  look: [-0.3, -1.1, 1.4],
  faces: [SMALL_FACE],
  tests: [
    { box: false, border: false }, { box: false, title: '', list: 'You', symbolSize: 200, symbolTurn: 30 }, { numbers: false, border: false, list: '' },
    { title: 'Why I love Alexandrina', symbolSize: 200, size: 45 }, { box: false, symbol: 'none', numbers: false },
  ],
  build(k, v) {
    const reasons = listOf(v.list);
    const many = tooMany(reasons, 'reasons', 20);
    if (many.length) return { pieces: [], problems: many };
    const writer = new Writer(k, String(v.font), reasons.length);
    let what = '';
    const drawn = k.grow(Number(v.size), 70, (W) => {
      const heart = k.heart(W, HEART);
      const h = heart.box().h;
      const inner = heart.grow(v.border ? -3.5 : -2.4);
      const b = inner.box();
      // The number sits as low in the point as its disc fits.
      const r = Math.max(5, W * 0.09);
      let low = b.y0 + r;
      while (!inner.holds(k.circle(r + 0.4, 0, low), 0.02)) low += 0.25;
      const floor = v.numbers ? low + r + 1.4 : b.y0;
      const dip = k.dip(W, HEART);
      const room = roomOf(inner.and(k.rect(W * 2, 200, 0, 0, floor + 100)));
      const y = v.numbers ? (dip - 3 + floor) / 2 : h * 0.06;
      const words = writer.fitAll(reasons.map((q) => q.text), room, { y, slide: 5, lines: 3, leading: 1.3, weight: 0.165, max: W * 0.17, loose: 1.4, stepped: true, stacked: true, size: k.how(v).size });
      if (!words) { what = `Line ${reasons[writer.tooLong - 1]!.at} is too long here. Shorten it.`; return null; }
      const c = casing(heart, gapOf(v.fit), 5);
      const face = v.box ? c.face : heart;
      const art = titled(k, v, v.box ? c.face.box().w : W, face.grow(v.box ? -5.4 : -4.4));
      if (!art) { what = 'The title is too long here. Shorten it.'; return null; }
      return { W, h, heart, r, low, words, c, art };
    });
    if (!drawn) return { pieces: [], problems: [what] };
    const { W, h, heart, r, low, words, c, art } = drawn.made;
    const n = Math.max(1, words.length);
    const plate = k.plate(heart, 0, T, { top: 0.6, bottom: FOOT });
    const line = v.border ? [print(k, k.frame(heart, 1.3, LINE), T)] : [];
    const disc = k.circle(r, 0, low);
    const pieces = Array.from({ length: n }, (_, i): Piece => {
      const ink = k.union(words[i]?.shape ?? k.none(), v.numbers ? disc.sub(smallCaps(k, String(i + 1), 5)!.move(0, low)) : k.none());
      const raised = [...line, ...(ink.empty() ? [] : [print(k, ink, T, n)])];
      return {
        id: `reason-${i + 1}`,
        name: `Reason ${i + 1}`,
        bodies: [{ slot: 'body', name: 'Heart', solid: plate }, ...(raised.length ? [{ slot: 'text', name: 'Words', solid: k.join(...raised) }] : [])],
      };
    });
    const each = T + k.raise;
    if (v.box) {
      const frame = v.border ? k.frame(c.face, 1, 1.3) : k.none();
      return { count: `${n} heart${n > 1 ? 's' : ''} in a box`, ...boxed(k, {
        pieces, w: W, h, each, casing: c,
        art: frame.add(art),
        slots: ['body', 'text', 'body'],
        lid: { at: [W * 1.22, W * 0.1, 0], turn: -10 },
        out: [{ at: [-W * 0.22, -W * 1.16, 0], turn: 12 }, { at: [W * 0.96, -W * 0.98, 0], turn: -9 }],
      }) };
    }
    // The first heart is a block of the other color that the title is cut out of.
    pieces.unshift({
      id: 'first',
      name: 'First heart',
      bodies: [{ slot: 'body', name: 'Heart', solid: plate }, { slot: 'text', name: 'Words', solid: print(k, heart.grow(-1.3).sub(art), T) }],
    });
    const at = k.grid(n + 1, W, h);
    const lie = nested(at, W, h);
    return {
      pieces: pieces.map((p, i) => {
        const q = set(p, at[i]!, { closed: { at: [0, 0, (n - i) * each] } });
        return { ...q, show: { ...q.show, open: lie[i]! } };
      }),
    };
  },
};
