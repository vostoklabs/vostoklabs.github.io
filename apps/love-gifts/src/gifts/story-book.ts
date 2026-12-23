// The story of two people as a little book: their title on the cover, their names on the spine, and in
// a heart cut into the pages a ring, or whatever else is small enough.
import type { Gift, Values } from '../gift';
import { book, bookPlan } from '../engines/book';
import { RING_BAND, RING_ROOM, RING_TALL, cushion, liftIn, ringIn, slitsIn } from '../engines/cushion';
import { fitWords, inked } from '../engines/envelope';
import type { Kit } from '../kit/kit';
import type { Section } from '../kit/section';
import { lengthOf } from '../words';

/** The largest it may be: open on a plate of 180 it is just under 168 long. */
const WIDE = 62;
const TALL = 90;
/** The names on the spine, in capitals that are narrow and still read. */
const SPINE_FACE = 'bebas-neue';
/** How far the lower edge of the cushion is cut back, [in, up]: the hollow has square corners. */
const FOOT: [number, number] = [0.6, 0.8];
/** Open, it is turned to whoever looks at it, degrees. */
const TURNED = -50;

export const gift: Gift = {
  id: 'story-book',
  group: 'boxes',
  name: 'Story book',
  line: 'A little book with a secret',
  words: [
    { key: 'title', label: 'Title', sample: 'Our\nStory', max: 24, kind: 'lines', rows: 3 },
    { key: 'names', label: 'On the spine', sample: 'Leo & Mia', max: 16 },
    { key: 'inside', label: 'Inside the cover', sample: 'For {them|Mia}\nwith love,\n{you|Leo}', max: 40, kind: 'lines', rows: 4 },
  ],
  settings: [
    { kind: 'pick', key: 'holds', label: 'Inside', in: 'shape', options: [{ id: 'ring', label: 'Ring' }, { id: 'empty', label: 'Empty' }] },
    { kind: 'size', key: 'size', label: 'Width', min: 46, max: WIDE },
    { kind: 'size', key: 'height', label: 'Height', min: 58, max: TALL },
    { ...RING_BAND, when: (v) => v.holds === 'ring' },
    { kind: 'font', size: true },
    { kind: 'symbol', size: true, turn: true },
  ],
  slots: [{ key: 'cover', label: 'Cover' }, { key: 'pages', label: 'Pages, words' }],
  pair: 'classic',
  defaults: { holds: 'ring', size: 48, height: 62, band: 3, font: 'pacifico', symbol: 'heart' },
  faces: [SPINE_FACE],
  views: [{ id: 'closed', label: 'Closed' }, { id: 'open', label: 'Open' }],
  cardView: 'open',
  look: [-0.58, -1, 1.25],
  tests: [
    { band: 6.5, size: 46, height: 58 }, { band: 8, size: 46, height: 58 }, { band: 8, size: WIDE, height: TALL }, { title: 'Christopher\n& Alexandra', names: 'Christopher & Al' }, { title: 'Christopher\n& Alexandra', size: 46, height: 58, inside: 'You are my favorite\nchapter of them all' },
    { title: '', symbol: 'none' }, { title: '', symbol: 'fluent:rose', symbolTurn: 20 }, { title: 'Us', symbolSize: 200 }, { holds: 'empty', inside: '' }, { cover: '#c8102e', pages: '#c8102e', holds: 'empty', size: WIDE },
  ],
  /** Both names, once they were typed on other gifts. */
  fill(_, typed): Values {
    const [you, them] = [typed('you'), typed('them')];
    const names = `${you} & ${them}`;
    return you && them && lengthOf(names) <= 16 ? { names } : {};
  },
  build(k, v) {
    const { size } = k.how(v);
    const face = String(v.font);
    const ring = v.holds === 'ring';
    // It grows in both directions at once, and so stays a book.
    const drawn = k.grow(0, 8, (n) => {
      const more = (from: unknown, to: number) => Number(from) + ((to - Number(from)) * n) / 8;
      const [H, W] = [more(v.height, TALL), more(v.size, WIDE)];
      const p = bookPlan(k, H, W, RING_ROOM + 1);
      const { cy, h } = p.hollow.box();
      const slits = ring ? slitsIn(k, p.hollow, Number(v.band), 1, cy + h * 0.07, FOOT) : [];
      if (!slits) return null;
      const s = p.spine.box();
      const names = fitWords(k, v.names, SPINE_FACE, p.spine.and(k.rect(H - 27, s.h)).grow(-2), { y0: 0, y1: 0, max: 14, min: 4.5 });
      if (k.has(v.names) && !names) return null;
      const b = p.lines.box();
      const said = fitWords(k, v.inside, face, p.lines, { y0: b.cy + b.h * 0.05, y1: b.cy - b.h * 0.1, lines: 4, max: W * 0.19, leading: 1.6, size });
      if (k.has(v.inside) && !said) return null;
      const cover = coverArt(k, v, p.cover);
      if (!cover) return null;
      const bands = [-1, 1].flatMap((q) => [k.rect(1.2, s.h, 0, q * (H / 2 - 5)), k.rect(1.2, s.h, 0, q * (H / 2 - 8))]);
      const words = said ? inked(said) : k.mark(lone(v), W * 0.3)!.move(0, b.cy);
      return { p, H, W, slits, cover, spine: k.union(...bands, ...(names ? [inked(names)] : [])), words };
    });
    if (!drawn) return { pieces: [], problems: ['These words are too long here. Shorten them or pick a narrower font.'] };
    const { p, H, W, slits, cover, spine, words } = drawn.made;
    const c = book(k, p, { cover, spine, words });
    const show = (part: 'back' | 'spine' | 'front') => ({ closed: c.pose(part, 0, 90), open: c.pose(part, c.open, TURNED) });

    // The ring stands as high as the shut cover lets it, just under the first page.
    const lift = liftIn(p.free);
    const pillow = ring ? cushion(k, p.hollow, Number(v.band), slits, FOOT, lift) : null;
    const dx = H + 6;
    return {
      pieces: [
        {
          id: 'book',
          name: 'Story book',
          moving: 3,
          bodies: [
            { slot: 'cover', name: 'Back cover', solid: c.back, show: show('back') },
            { slot: 'pages', name: 'Pages', solid: c.pages, show: show('back') },
            { slot: 'cover', name: 'Spine', solid: c.spine, show: show('spine') },
            { slot: 'pages', name: 'Spine paper', solid: c.paper, show: show('spine') },
            ...(c.spineInk ? [{ slot: 'pages', name: 'Names', solid: c.spineInk, show: show('spine') }] : []),
            { slot: 'cover', name: 'Front cover', solid: c.front, show: show('front') },
            ...(c.first ? [{ slot: 'pages', name: 'First page', solid: c.first, show: show('front') }] : []),
            ...(c.frontInk ? [{ slot: 'pages', name: 'Title', solid: c.frontInk, show: show('front') }] : []),
          ],
        },
        ...(pillow ? [{ id: 'cushion', name: 'Cushion', bodies: [{ slot: 'cover', name: 'Cushion', solid: pillow.move(dx) }], show: { closed: c.inside(dx, 90), open: c.inside(dx, TURNED) } }] : []),
      ],
      props: ring ? ringIn(k, slits[0]!, p.floor + lift, Number(v.band), ['open']).map((q) => ({ ...q, solid: q.solid.move(0, -c.middle).turn(0, 0, TURNED).move(0, c.middle) })) : [],
      size: `Size ${Math.round(H)} × ${Math.round(W + 6.4)} × ${Math.round(p.thick + 6.2)} mm closed${ring ? ` · Holds a ring ${RING_TALL} mm tall` : ''}`,
      note: 'Fold the spine up until it clicks',
    };
  },
};

/** The symbol where there are no words, and a heart where there is no symbol either. */
const lone = (v: Values): Values => ({ ...v, symbolSize: 100, symbol: v.symbol === 'none' ? 'heart' : v.symbol! });

/** What is on the cover: a frame with hollow corners, a small heart in each, the title, and the symbol
 *  under it. A heart alone where there is no title. Null when the title does not fit. */
function coverArt(k: Kit, v: Values, cover: Section): Section | null {
  const { w, h } = cover.box();
  const nook = w * 0.095;
  const corners = [-1, 1].flatMap((x) => [-1, 1].map((y) => [x * (w / 2 - 3.2), y * (h / 2 - 3.2)] as const));
  const plate = cover.grow(-3.2).sub(...corners.map(([x, y]) => k.circle(nook, x, y)));
  const frame = k.frame(plate, 0, 1.1).add(...corners.map(([x, y]) => k.circle(1.2, x - Math.sign(x) * 1.1, y - Math.sign(y) * 1.1)));
  const room = plate.grow(-2.8);
  if (!k.has(v.title)) return frame.add(k.mark(lone(v), w * 0.46)!.move(0, h * 0.01));
  const symbol = k.mark(v, w * 0.2);
  const s = symbol?.box();
  const gap = w * 0.06;
  let low = -Infinity;
  if (symbol && s) for (low = room.box().y0 + s.h / 2; low < 0 && !room.holds(symbol.move(0, low), 0.05); ) low += 0.5;
  const above = s ? room.and(k.rect(w * 3, h * 3, 0, 0, low + s.h / 2 + gap + h * 1.5)) : room;
  const title = fitWords(k, v.title, String(v.font), above, { y0: s ? h * 0.12 : h * 0.02, y1: s ? h * 0.02 : 0, lines: 3, max: w * 0.24, leading: 1.45, size: k.how(v).size });
  if (!title) return null;
  const ink = inked(title);
  return frame.add(ink, ...(symbol && s ? [symbol.move(0, Math.max(low, ink.box().y0 - gap * 1.4 - s.h / 2))] : []));
}
