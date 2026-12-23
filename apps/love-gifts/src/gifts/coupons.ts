// A set of tickets, one favor on each, in a box shaped like a ticket, on a key ring, or loose. The
// end of each one tears off along a dotted line.
import type { Gift, Piece, Pose, Prop, Values } from '../gift';
import { FIT_HELP, alone, boxed, casing, gapOf, set } from '../engines/set-box';
import { SMALL_FACE, Writer, laidOut, listOf, print, roomOf, smallCaps, tearLine, tooMany } from '../engines/stationery';
import { FOOT, type Kit } from '../kit/kit';
import { STEEL, WITH_RING } from '../kit/props';
import { HOLE, type Ring } from '../kit/ring';
import type { Section } from '../kit/section';

/** Thin enough to snap at the dotted line by hand, thick enough to feel like something. */
const T = 1.6;

/** A ticket's outline: a bite out of every corner. */
const ticketOf = (k: Kit, w: number, h: number): Section =>
  k.rect(w, h).sub(...[-1, 1].flatMap((x) => [-1, 1].map((y) => k.circle(w * 0.05, (x * w) / 2, (y * h) / 2))));

/** The little marks beside a line of capitals: hearts and stars when that is the symbol, else dots. */
const markOf = (k: Kit, v: Values, size: number): Section =>
  v.symbol === 'heart' || v.symbol === 'star' ? k.symbol(String(v.symbol), size)! : k.circle(size * 0.27);

/** The title and under it who it is for, on a ticket `W` wide, or what does not fit. */
function titled(k: Kit, v: Values, room: Section, W: number): Section | string {
  const b = room.box();
  const name = String(v.who).trim();
  const who = !name || /^for\b/i.test(name) ? name : `For ${name}`;
  const title = k.has(v.title) ? String(v.title) : who;
  if (!title) return alone(k, k.mark(v, b.h * 0.62), room, b.cx, b.cy);
  // A name without a title is the title.
  const small = title === who ? k.none() : smallCaps(k, who, W * 0.07, b.w - 16);
  if (!small) return 'This name is too long here. Shorten it.';
  const y = b.y0 + W * 0.045;
  const above = small.empty() ? room : room.and(k.rect(W * 3, 200, 0, 0, y + W * 0.055 + 100));
  const { cy } = above.box();
  const words = k.words(title, String(v.font), above, { x: b.cx, y0: cy - 1.5, y1: cy + 1.5, lines: 2, max: W * 0.16, leading: 1.25, ...k.how(v) });
  if (!words) return 'The title is too long here. Shorten it.';
  if (small.empty()) return words.shape;
  const marks = [-1, 1].map((s) => markOf(k, v, W * 0.057).move(b.cx + s * (small.box().w / 2 + W * 0.075), y));
  return k.union(words.shape, small.move(b.cx, y), ...marks);
}

/** A key ring that takes a pile `thick` high: round for a few, longer for many. */
function keyRing(k: Kit, hole: Ring, thick: number): Prop {
  const [R, wire] = [12, 0.6];
  const up = Math.max(0, thick - 12) / 2;
  const round = k.lathe(k.circle(wire, R, 0, 20)).turn(90);
  const sides = [-R, R].map((x) => k.rod(wire, [x, 0, -up - 0.01], [x, 0, up + 0.01], 20));
  const solid = k.join(round.above(0).move(0, 0, up), round.below(0).move(0, 0, -up), ...sides);
  const yaw = (Math.atan2(hole.out[1], hole.out[0]) * 180) / Math.PI;
  return { solid: solid.move(R).turn(0, 0, yaw).move(...hole.at, thick / 2), colour: STEEL, finish: 'metal', views: [WITH_RING] };
}

export const gift: Gift = {
  id: 'coupons',
  group: 'cards',
  name: 'Love coupons',
  line: 'A box of favors to hand in',
  words: [
    { key: 'title', label: 'Title', sample: 'Love coupons', max: 20, when: (v) => v.keep !== 'none' },
    { key: 'who', label: 'For', sample: '{them|Mia}', max: 12, role: 'them', when: (v) => v.keep !== 'none' },
    { key: 'heading', label: 'On each coupon', sample: 'Good for one', max: 16 },
    { key: 'list', label: 'Coupons, one per line', sample: 'Back rub\nBreakfast in bed\nMovie, your choice\nMorning to sleep in\nHome-cooked dinner\nNight off from dishes', max: 24, kind: 'list', rows: 20 },
  ],
  settings: [
    { kind: 'pick', key: 'keep', label: 'Keep them in', in: 'shape', pictures: true, options: [{ id: 'box', label: 'Box' }, { id: 'ring', label: 'Key ring' }, { id: 'none', label: 'Nothing' }] },
    { kind: 'switch', key: 'tear', label: 'Tear-off end', in: 'shape' },
    { kind: 'switch', key: 'border', label: 'Border', in: 'shape' },
    { kind: 'size', key: 'size', label: 'Width', min: 70, max: 110 },
    { kind: 'font', size: true },
    { kind: 'symbol', size: true, turn: true },
    { kind: 'fit', help: FIT_HELP, when: (v) => v.keep === 'box' },
  ],
  slots: [{ key: 'body', label: 'Coupon' }, { key: 'text', label: 'Words' }],
  pair: 'blush',
  defaults: { keep: 'box', tear: true, border: true, size: 80, font: 'pacifico', symbol: 'heart', fit: 'normal' },
  views: [{ id: 'open', label: 'Open' }, { id: 'closed', label: 'Closed' }],
  look: [-0.3, -1.05, 1.5],
  faces: [SMALL_FACE],
  tests: [
    { keep: 'ring', tear: false, symbolSize: 200 }, { keep: 'ring', title: 'Alexandrinas coupons', who: 'Christopher', border: false }, { keep: 'none', tear: false, symbolSize: 200 },
    { title: '', list: 'Hug' }, { who: '', heading: '' }, { keep: 'ring', title: '', who: '', symbolSize: 200 }, { title: '', who: '', symbolSize: 200, symbolTurn: 30 }, { tear: false, symbol: 'none', border: false },
  ],
  build(k, v) {
    const [inBox, onRing] = [v.keep === 'box', v.keep === 'ring'];
    const favors = listOf(v.list);
    const many = tooMany(favors, 'coupons', 20);
    if (many.length) return { pieces: [], problems: many };
    const writer = new Writer(k, String(v.font), favors.length);
    let what = '';
    const drawn = k.grow(Number(v.size), 110, (W) => {
      const H = Math.round(W * 0.5);
      const outline = ticketOf(k, W, H).roundOut(0.6);
      // The end, as wide as its symbol needs. On a key ring there always is one, to hang from.
      const ended = !!v.tear || onRing;
      const mark = k.mark(v, W * (ended ? 0.11 : 0.09));
      const m = mark?.box() ?? { w: 0, h: 0 };
      const end = ended ? Math.max(W * 0.2, m.w + 4.6) : 0;
      const tear = W / 2 - end;
      const x = -end / 2;
      const nicked = ended ? ticketOf(k, W, H).sub(...[-1, 1].map((s) => k.circle(2, tear, (s * H) / 2))).roundOut(0.6) : outline;
      const main = nicked.and(k.rect(W - end, H + 2, 0, x));
      const inner = main.grow(v.border ? -4.4 : -3.2);
      const b = inner.box();

      const cap = Math.max(5, W * 0.0625);
      const head = smallCaps(k, String(v.heading), cap, b.w - 9);
      if (!head) { what = 'The words on each coupon are too long here. Shorten them.'; return null; }
      const headY = b.y1 - cap / 2 - 0.6;
      const top = head.empty() ? b.y1 : headY - cap / 2 - 2;
      const art = v.border ? [k.frame(main, 1.6, 1.2).roundOut(0.3)] : [];
      if (!head.empty()) art.push(head.move(x, headY), ...[-1, 1].map((s) => markOf(k, v, W * 0.043).move(x + s * (head.box().w / 2 + W * 0.055), headY)));

      // The symbol is on the end, or without one under the words. The hole is near the corner, so
      // that the set opens like a fan.
      const mid = (tear + W / 2) / 2 + 0.2;
      const hole: Ring | null = onRing ? { kind: 'hole', at: [mid, H / 2 - Math.max(8, W * 0.05 + 4.4)], out: [0.6, 0.8], r: HOLE / 2 } : null;
      const markY = !ended ? b.y0 + m.h / 2 : hole ? Math.max(-H / 2 + 2.4 + m.h / 2, (hole.at[1] - hole.r - 1.6 - H / 2) / 2) : 0;
      const symbol = mark ? [mark.move(ended ? mid : x, markY)] : [];
      const low = b.y0 + 0.8 + (mark && !ended ? m.h + 1.2 : 0);

      const room = roomOf(inner.and(k.rect(W * 2, top - low, 0, 0, (top + low) / 2)), x);
      const words = writer.fitAll(favors.map((f) => f.text), room, { y: (low + top) / 2, slide: 1.5, lines: 2, max: W * 0.13, leading: 1.36, loose: 1.3, stepped: true, size: k.how(v).size });
      if (!words) { what = `Line ${favors[writer.tooLong - 1]!.at} is too long here. Shorten it.`; return null; }
      // On a key ring the title is on a ticket of its own, over the part that has the words.
      const c = casing(outline, gapOf(v.fit), 1.5);
      const title = inBox || onRing ? titled(k, v, inBox ? c.face.grow(-5.6) : main.grow(-4.4), W) : k.none();
      if (typeof title === 'string') { what = title; return null; }
      return { W, H, outline, ticket: v.tear ? nicked.sub(tearLine(k, tear, H, 3.5, 1)) : outline, art: k.union(...art, ...symbol), symbol, words: words.map((w) => w.shape.move(x, 0)), hole, c, title };
    });
    if (!drawn) return { pieces: [], problems: [what] };
    const { W, H, outline, ticket, art, symbol, words, hole, c, title } = drawn.made;

    const n = Math.max(1, favors.length);
    const each = T + k.raise;
    const plate = (s: Section) => k.plate(k.pierce(s, hole), 0, T, { top: 0.4, bottom: FOOT });
    const blank = plate(ticket);
    const same = art.empty() ? [] : [print(k, art, T)];
    const pieces = Array.from({ length: n }, (_, i): Piece => {
      const ink = [...same, ...(words[i] ? [print(k, words[i]!, T, n)] : [])];
      return {
        id: `coupon-${i + 1}`,
        name: favors[i] ? `Coupon: ${favors[i]!.text}` : 'Coupon',
        bodies: [{ slot: 'body', name: 'Ticket', solid: blank }, ...(ink.length ? [{ slot: 'text', name: 'Print', solid: k.join(...ink) }] : [])],
      };
    });

    const count = `${n} coupon${n > 1 ? 's' : ''}`;
    if (inBox) return { count: `${count} in a box`, ...boxed(k, {
      pieces, w: W, h: H, each, casing: c,
      art: v.border ? k.frame(c.face, 1.1, 1.3).add(title) : title,
      slots: ['text', 'body', 'text'],
      lid: { at: [W * 0.2, H * 1.42, 0] },
      out: [{ at: [-W * 0.3, -H * 1.4, 0], turn: 5 }, { at: [W * 0.5, -H * 1.72, each], turn: -7 }],
    }) };

    if (hole) {
      // The first is a block of the other color, with the title cut out of it.
      const block = k.clear(outline.grow(-1.6).sub(title.grow(0.12), ...symbol), hole, 1.4);
      pieces.unshift({ id: 'cover', name: 'Cover', bodies: [{ slot: 'body', name: 'Ticket', solid: plate(outline) }, { slot: 'text', name: 'Print', solid: print(k, block, T) }] });
      const at = k.grid(n + 1, W, H);
      return {
        pieces: pieces.map((p, i) => {
          const [x, y] = at[i]!;
          const z = (n - i) * each;
          const q = set(p, at[i]!, { closed: { at: [0, 0, z] } });
          const fan: Pose = { about: [x + hole.at[0], y + hole.at[1], 0], turn: [0, 0, i * Math.min(13, 90 / n) - 24], move: [-x, -y, z] };
          return { ...q, show: { ...q.show, open: fan, [WITH_RING]: fan } };
        }),
        props: [keyRing(k, hole, (n + 1) * each)],
        count: `${count} and a cover`,
        note: 'One key ring, not included',
      };
    }

    const at = k.grid(n, W, H);
    const lie = laidOut(at, W, H, each, { cols: n > 3 ? 2 : 1, lap: H * 0.075, step: W * 0.17 });
    return {
      pieces: pieces.map((p, i) => {
        const q = set(p, at[i]!, { closed: { at: [0, 0, (n - 1 - i) * each] } });
        return { ...q, show: { ...q.show, open: lie[i]! } };
      }),
      count,
    };
  },
};
