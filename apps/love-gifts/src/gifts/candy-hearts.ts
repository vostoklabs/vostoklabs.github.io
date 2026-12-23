// The sugar heart with a word on it: thick, round-shouldered, flat on top, with the shallow line
// inside the edge that the real sweet has from its mold.
import type { Gift } from '../gift';
import { Writer, listOf, nested, print, roomOf, tooMany, type Fitted } from '../engines/stationery';
import { keyRing } from '../kit/props';

const HEART = { tall: 0.96, tip: 0.19 };
/** The pressed line: how far in from the edge, how wide and how deep, mm. */
const MOLD = { inset: 2.4, width: 0.8, deep: 0.4 };
/** The most hearts pictured with their key rings. */
const RINGED = 6;

export const gift: Gift = {
  id: 'candy-hearts',
  group: 'keychains',
  name: 'Candy hearts',
  line: 'Small hearts with your words',
  words: [{ key: 'list', label: 'Words, one heart per line', sample: 'BE MINE\nHUG ME\nCUTIE', max: 12, kind: 'list', rows: 24 }],
  settings: [
    { kind: 'size', key: 'size', label: 'Width', min: 36, max: 50 },
    { kind: 'slide', key: 'thick', label: 'Thickness', in: 'size', min: 5, max: 9, step: 0.2 },
    { kind: 'font', size: true },
    { kind: 'ring', hole: [4, 8] },
  ],
  slots: [{ key: 'body', label: 'Heart' }, { key: 'text', label: 'Words' }],
  pair: 'blush',
  defaults: { size: 40, thick: 7.2, font: 'lilita-one' },
  cardView: 'card',
  look: [-0.15, -0.85, 1.7],
  tests: [{ list: 'BE MINE', ring: 'hole', thick: 9, hole: 4 }, { list: 'A\nB\nC\nD\nE\nF\nG', spot: 'left' }, { thick: 5, ring: 'hole', hole: 8 }],
  build(k, v) {
    const T = Number(v.thick);
    const words = listOf(v.list);
    const many = tooMany(words, 'hearts', 24);
    if (many.length) return { pieces: [], problems: many };
    const writer = new Writer(k, String(v.font), words.length);
    const share = k.how(v).size;
    let tooLong = 0;
    const drawn = k.grow(Number(v.size), 50, (W) => {
      const heart = k.heart(W, HEART);
      // Inside the edge a hole leaves the pressed line its way round.
      const { shape, ring } = k.ring(heart, v, { spots: { left: [-W * 0.27, W], right: [W * 0.27, W] }, flare: 1.6, wall: MOLD.inset + MOLD.width + 1.4 });
      const face = roomOf(k.clear(heart.grow(-3.7), ring, ring?.kind === 'hole' ? 2 : 2.6));
      // Two words stand better under each other than in one row from edge to edge.
      const room = (y0: number, y1: number) => Math.min(W * 0.35, face(y0, y1));
      // Each heart has the size its own words allow, and short words all the same, largest one.
      const o = { y: heart.box().h * 0.02, slide: ring?.kind === 'hole' ? 7 : 4, lines: 2, stacked: true, max: W * 0.2, leading: 1.18, size: share, loose: 9 };
      const written: Fitted[] = [];
      for (const { text, at } of words) {
        const w = writer.fit(text, room, o) ?? writer.fit(text, face, o);
        if (!w) { tooLong = at; return null; }
        written.push(w);
      }
      return { W, h: heart.box().h, shape, ring, written };
    });
    if (!drawn) return { pieces: [], problems: [`Line ${tooLong} is too long here. Shorten it.`] };
    const { W, h, shape, ring, written } = drawn.made;
    // The line is cut in, not built up: everything on top stays one color a layer.
    const lined = ring?.kind === 'tab' ? shape.sub(k.circle(Math.max(0.5, ring.r - 0.95), ...ring.at)) : shape;
    const mold = k.frame(lined, MOLD.inset, MOLD.width).roundOut(0.3);
    const body = k.plate(k.pierce(shape, ring), 0, T, { top: { r: 2, h: T * 0.47 }, bottom: { r: 1.3, h: T * 0.22 } }).sub(k.prism(mold, T - MOLD.deep, 1));
    const n = Math.max(1, words.length);
    const at = k.grid(n, shape.box().w, shape.box().h);
    const hung = n <= RINGED ? keyRing(k, ring, T) : [];
    // A key ring in the dip stands clear of the row above it; from anywhere else it needs its length.
    const air = !hung.length ? shape.box().h - h + 1 : Math.abs(ring!.at[0]) < 1 ? 7 : 20 + 14 * Math.abs(ring!.out[0]);
    const lie = nested(at, W, h, n > 1 ? 1.6 : 0, air);
    return {
      pieces: at.map(([x, y], i) => {
        const w = written[i];
        return {
          id: `heart-${i + 1}`,
          name: words[i] ? `Heart: ${words[i]!.text}` : 'Heart',
          bodies: [
            { slot: 'body', name: 'Heart', solid: body.move(x, y) },
            ...(w ? [{ slot: 'text', name: 'Words', solid: print(k, w.shape, T, n).move(x, y) }] : []),
          ],
          show: { card: lie[i]! },
        };
      }),
      props: lie.flatMap((p, i) => hung.map((q) => ({ ...q, solid: q.solid.turn(0, 0, p.turn![2]).move(at[i]![0] + p.move![0], at[i]![1] + p.move![1]) }))),
    };
  },
};
