// A hug to carry in a pocket: a heart as thick and round as a pebble, held by a small card that
// says what it is for. Two springs beside it, which look like the marks of a squeeze, grip it.
import type { Gift, Piece, Values } from '../gift';
import { BACK_LOOK, BACK_WORD, onBack } from '../engines/back';
import { furthest, sized } from '../engines/cards';
import { Writer, print, roomOf } from '../engines/stationery';
import { FOOT, type Kit } from '../kit/kit';
import { keyRing } from '../kit/props';
import type { Pt, Section } from '../kit/section';

/** How thick the hug is, and its tab for a key ring. */
const Z = 9;
const TAB = 3.2;
/** The card, and what it keeps clear: round the edge, and between title, hug and message. */
const T = 2.4;
const MARGIN = 8;
const BETWEEN = 6;
/** Air round the hug in its card, and how far the springs press into it. */
const FIT: Record<string, { air: number; press: number }> = { loose: { air: 0.25, press: 0.08 }, normal: { air: 0.15, press: 0.15 }, tight: { air: 0.08, press: 0.2 } };
/** A spring: how wide, the slot that frees it, how long as a share of the hug's height. */
const SPRING = { w: 1.2, slot: 0.9, long: 0.42 };

/** A fair-weather cloud, `w` wide: three billows, no two alike, standing on one flat base. Its
 *  highest point is on the middle axis. */
function cloud(k: Kit, w: number): Section {
  const billows: [number, number, number][] = [[27, 0, 14.5], [18.5, -26, -2.5], [21, 27, 0]];
  return k.union(...billows.map(([r, x, y]) => k.circle(r, x, y)), k.rect(53, 26, 0, 0.5, -8))
    .roundIn(2.5).move(0, -10.25).scale(w / 92.5).simplify(0.01);
}
const SHAPES: Record<string, (k: Kit, w: number) => Section> = {
  heart: (k, w) => k.heart(w, { tall: 0.96, tip: 0.13 }),
  circle: (k, w) => k.circle(w / 2),
  cloud,
};

/** What is cut out of the card for a hug lying at `seat`: its own shape, and a spring each side. */
function socket(k: Kit, seat: Section, fit: { air: number; press: number }): Section {
  const { w, slot, long } = SPRING;
  const near = seat.grow(fit.air + w);
  const L = seat.box().h * long;
  let hole = seat.grow(fit.air);
  const slots: Section[] = [];
  for (const side of [1, -1]) {
    const [x, y] = furthest(seat, side > 0 ? 0 : 180);
    slots.push(near.grow(slot).sub(near).and(k.rect(20, L, 0, x + side * 8, y)).roundOut(slot / 2 - 0.03));
    hole = hole.sub(k.circle(2.5, x + side * (2.5 - fit.press), y));
  }
  return hole.add(...slots);
}

export const gift: Gift = {
  id: 'pocket-hug',
  group: 'cards',
  name: 'Pocket hug',
  line: 'A soft heart in its own card',
  words: [
    { key: 'title', label: 'Title', sample: 'A little', max: 14, when: (v) => !!v.card },
    { key: 'word', label: 'On the hug', sample: 'hug', max: 8 },
    { key: 'message', label: 'Message', sample: "for when I can't be there", max: 40, when: (v) => !!v.card },
    BACK_WORD,
  ],
  settings: [
    { kind: 'shape', options: [{ id: 'heart', label: 'Heart' }, { id: 'circle', label: 'Circle' }, { id: 'cloud', label: 'Cloud' }] },
    { kind: 'switch', key: 'card', label: 'Gift card', in: 'shape' },
    { kind: 'size', key: 'size', label: 'Width', min: 36, max: 52 },
    { kind: 'font', size: true },
    { kind: 'ring' },
    { kind: 'fit', help: 'Hug falls out of the card? Pick Tight. Hard to push in? Pick Loose.', when: (v) => !!v.card },
    BACK_LOOK,
  ],
  slots: [{ key: 'body', label: 'Card and word' }, { key: 'text', label: 'Hug' }],
  pair: 'snow',
  defaults: { shape: 'heart', card: true, size: 44, font: 'fredoka', ring: 'none', fit: 'normal' },
  views: [{ id: 'together', label: 'Together' }],
  look: [-0.28, -1, 1.5],
  limits: { press: 1.2 },
  tests: [
    { title: '', message: '' }, { title: '' }, { title: 'Alexandrinas', message: 'for all the days when I am far from you', word: 'Sweetie!' }, { card: false, back: 'Always\n14.02.2027', backLook: 'color' },
    { card: false, ring: 'tab', shape: 'cloud', spot: 'left' }, { card: false, ring: 'hole', spot: 'left', word: '' }, { ring: 'hole', spot: 'top', shape: 'circle', size: 52, word: 'big hug' }, { size: 36, word: 'Mia', back: 'Call me' },
  ],
  build(k, v) {
    const size = (Number(v.textSize) || 100) / 100;
    const writer = new Writer(k, String(v.font));
    const draw = SHAPES[String(v.shape)] ?? SHAPES.heart!;
    const made = k.grow(Number(v.size), 56, (W) => {
      const hug = draw(k, W);
      const { shape, ring } = k.ring(hug, v, { spots: { left: 128, right: 52 }, flare: 2.5 });
      const hole = ring?.kind === 'hole' ? ring : null;
      if (!k.has(v.word)) return { hug, shape, ring, hole, word: null };
      // A word may run a little way down the shoulder, and makes room for a hole over it.
      const room = roomOf(k.clear(hug.grow(-W * 0.14), hole, 2));
      const word = sized(writer, String(v.word), room, { y: v.shape === 'heart' ? W * 0.05 : 0, slide: hole ? 10 : { heart: 4, circle: 2 }[String(v.shape)] ?? 7, lines: 2, leading: 1.25, max: W * 0.24, min: 5, weight: 0.18 }, size);
      return word && { hug, shape, ring, hole, word };
    });
    if (!made) return { pieces: [], problems: ['The word on the hug is too long here. Shorten it.'] };
    const { size: W, made: { hug, shape, ring, hole, word } } = made;
    const b = shape.box();
    let body = k.plate(hug, 0, Z, { top: { r: W * 0.17, h: Z * 0.69 }, bottom: 0.4 });
    if (ring?.kind === 'tab') body = body.add(k.plate(shape, 0, TAB, { top: 0.8, bottom: 0.4 }));
    if (ring) body = body.sub(k.prism(k.circle(ring.r, ...ring.at), -1, Z + 2));
    const letters = word ? k.plate(word.shape, Z - 1.4, 1.4 + k.raise, { top: 0.3 }).sub(body) : null;

    const card = v.card ? cardFor(k, v, writer, size, shape) : null;
    if (typeof card === 'string') return { pieces: [], problems: [card] };
    // Beside its card on the plate, far enough for the key ring to hang between them.
    const dx = card ? card.w / 2 - b.x0 + (ring ? 26 : 8) : 0;
    const piece: Piece = {
      id: 'hug',
      name: 'Pocket hug',
      bodies: [{ slot: 'text', name: 'Hug', solid: body.move(dx) }, ...(letters ? [{ slot: 'body', name: 'Word', solid: letters.move(dx) }] : [])],
      ...(card ? { show: { together: { move: [-dx, card.y, 0] } } } : {}),
    };
    const at = ring && { ...ring, at: [ring.at[0] + dx, ring.at[1]] as Pt };
    const model = {
      pieces: card ? [piece, card.piece] : [piece],
      props: keyRing(k, at, ring?.kind === 'tab' ? TAB : Z),
      ...(card ? { size: `Size ${Math.round(card.w)} × ${Math.round(card.h)} × ${Math.round(Z + (word ? k.raise : 0))} mm together` } : {}),
    };
    return onBack(k, v, model, [k.clear(hug.grow(-4), hole, 2).move(dx)], { slot: 'body' });
  },
};

/** The card a hug lies in, as wide as its words need: a title over the hug and a message under it.
 *  Or what does not fit, in words. */
function cardFor(k: Kit, v: Values, writer: Writer, size: number, shape: Section): { piece: Piece; w: number; h: number; y: number } | string {
  const b = shape.box();
  const start = Math.max(66, b.w + 22);
  let what = '';
  const drawn = k.grow(start, Math.max(start, 90), (w) => {
    const strip = roomOf(k.rect(w - 2 * MARGIN - 1, 400));
    const title = !k.has(v.title) ? null : sized(writer, String(v.title), strip, { y: 0, max: start * 0.12, min: 5, weight: 0.17 }, size);
    const said = !k.has(v.message) ? null : sized(writer, String(v.message), strip, { y: 0, lines: 3, max: start * 0.085, min: 5, leading: 1.4, weight: 0.17 }, size);
    if (k.has(v.title) && !title) { what = 'The title is too long here. Shorten it.'; return null; }
    if (k.has(v.message) && !said) { what = 'The message is too long here. Shorten it.'; return null; }
    return { title, said };
  });
  if (!drawn) return what;
  const { size: w, made: { title, said } } = drawn;
  const over = title ? title.cap + BETWEEN : 0;
  const under = said ? said.cap + said.down + BETWEEN : 0;
  const h = 2 * MARGIN + over + b.h + under;
  const y = h / 2 - MARGIN - over - b.y1;
  const card = k.rect(w, h, 6);
  const art = k.union(
    k.frame(card, 2.2, 1),
    title ? title.shape.move(0, h / 2 - MARGIN - title.cap / 2) : k.none(),
    said ? said.shape.move(0, -h / 2 + MARGIN + (under - BETWEEN) / 2) : k.none(),
  );
  const held = socket(k, shape.move(0, y), FIT[String(v.fit)] ?? FIT.normal!);
  return {
    w, h, y,
    piece: {
      id: 'card',
      name: 'Card',
      bodies: [
        { slot: 'body', name: 'Card', solid: k.plate(card.sub(held), 0, T, { top: 0.6, bottom: FOOT }) },
        { slot: 'text', name: 'Words', solid: print(k, art, T) },
      ],
    },
  };
}
