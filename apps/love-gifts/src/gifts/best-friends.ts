// A badge for two friends, cut by one calm wave: a word and half a face on each side, a whole smile
// when the halves are together.
import type { Gift, Values } from '../gift';
import { BACK_LOOK, BACK_WORD } from '../engines/back';
import { backsOf, nameFitter, PAIR_RING, pairOf, pairRings, sizeForNames, THICK, turning, turnToFit } from '../engines/couple';
import type { Kit } from '../kit/kit';
import type { Pt, Section } from '../kit/section';

/** How far the halves lie apart when they are together, in all. */
const GAP = 0.3;

/** A badge `W` wide on the origin, and where things are on it, in widths. */
interface Badge {
  shape: Section;
  /** Height of the middle of the words. */
  words: number;
  /** The middle of the right eye. */
  eye: Pt;
  /** Lowest place of the smile, and its width. */
  smile: Pt;
  /** Where the left key ring goes. */
  ring: Pt;
}
function badge(k: Kit, id: string, W: number, holed: boolean): Badge {
  if (id === 'heart') return { shape: k.heart(W, { tall: 0.94 }), words: 0.06, eye: [0.15, 0.25], smile: [0.42, -0.2], ring: [-0.36, 0.5] };
  const round = { shape: k.circle(W / 2), smile: [0.52, -0.285] as Pt };
  // A hole goes well above the eyes, or it looks like one more of them.
  return holed ? { ...round, words: 0.015, eye: [0.14, 0.215], ring: [-0.23, 0.42] } : { ...round, words: 0.045, eye: [0.15, 0.27], ring: [-0.64, 0.76] };
}

/** A line `w` thick with round ends along a bow `width` wide that hangs `deep` down from its ends, its
 *  lowest place on the origin. */
function bow(k: Kit, width: number, deep: number, w: number): Section {
  const half = width / 2;
  const r = (half * half + deep * deep) / (2 * deep);
  const dots = Array.from({ length: 49 }, (_, i) => {
    const a = Math.asin(half / r) * (i / 24 - 1);
    return k.circle(w / 2, r * Math.sin(a), r - r * Math.cos(a), 24);
  });
  return k.union(...dots.slice(1).map((d, i) => k.hull(dots[i]!, d))).simplify(0.01);
}

export const gift: Gift = {
  id: 'best-friends',
  group: 'couples',
  name: 'Best friends',
  line: 'For your friend, not a date',
  words: [
    { key: 'left_word', label: 'Left half', sample: 'BEST', max: 12 },
    { key: 'right_word', label: 'Right half', sample: 'FRIENDS', max: 12 },
    BACK_WORD,
  ],
  settings: [
    { kind: 'shape', options: [{ id: 'heart', label: 'Heart' }, { id: 'circle', label: 'Circle' }] },
    { kind: 'pick', key: 'face', label: 'Face', in: 'shape', options: [{ id: 'smile', label: 'Smile' }, { id: 'wink', label: 'Wink' }, { id: 'none', label: 'None' }] },
    { kind: 'size', key: 'size', label: 'Width', min: 50, max: 80 },
    THICK,
    // Between eyes and smile there is only room for level words.
    ...turning((v) => v.face === 'none'),
    { kind: 'font', size: true },
    ...PAIR_RING,
    BACK_LOOK,
  ],
  slots: [{ key: 'left', label: 'Left' }, { key: 'right', label: 'Right' }],
  pair: 'lilac',
  defaults: { shape: 'circle', face: 'smile', size: 72, thick: 4, autoTurn: true, font: 'lilita-one', ring: 'hole' },
  views: [{ id: 'together', label: 'Together' }],
  cardView: 'card',
  look: [-0.2, -1.1, 1.9],
  tests: [{ left_word: 'Christopher', right_word: 'Zoë', back: '14.02.2026' }, { face: 'none', left_word: 'Christopher', right_word: 'Alexandra' }, { shape: 'heart', face: 'wink', size: 50 }],
  build(k, v) {
    const { size } = k.how(v);
    const fit = nameFitter(k, String(v.font), [v.left_word, v.right_word]);
    const draw = (W: number, faced: boolean, at: Values) => {
      const b = badge(k, String(v.shape), W, faced && v.ring === 'hole');
      const box = b.shape.box();
      // One wave from top to bottom: what it takes from a half above it gives back below, so the
      // halves are the same size.
      const swing = 0.086 * W;
      const top = b.shape.and(k.rect(0.02, 400)).box().y1;
      const wave = Array.from({ length: 61 }, (_, i): Pt => {
        const t = i / 60;
        // It leaves the edge straight, so no half ends in a thin horn.
        return [swing * Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t) ** 1.3, top - (top - box.y0) * t];
      });
      const left = k.shape([[...wave, [0, -W], [-W, -W], [-W, W], [0, W]]]);
      const halves = [b.shape.and(left.grow(-GAP / 2)), b.shape.sub(left.grow(GAP / 2))].map((h) => h.roundOut(1.1));
      const [ex, ey] = [b.eye[0] * W, b.eye[1] * W];
      const open = k.circle(0.04 * W, 0, 0, 40).scale(1, 1.5);
      const wink = bow(k, 0.1 * W, 0.04 * W, Math.max(1.8, 0.038 * W)).flipY().move(0, 0.02 * W);
      const face = faced
        ? k.union(open.move(-ex, ey), (v.face === 'wink' ? wink : open).move(ex, ey), bow(k, b.smile[0] * W, b.smile[0] * W * 0.25, Math.max(2, 0.046 * W)).move(0, b.smile[1] * W))
        : k.none();
      const rings = pairRings(k, halves, at, { off: face, spots: { top: [b.ring[0] * W, b.ring[1] * W], left: [-W, W * 0.35] } });
      const rooms = halves.map((h, i) => ({ room: k.clear(h.grow(-2.4).sub(face.grow(1.7)), rings[i]!.ring, 2) }));
      const mid = faced ? b.words : 0.03;
      // Both words on one line, whatever the wave does.
      const rows = (turn: number) => fit(rooms, { ys: [mid, mid - 0.02, mid + 0.02].map((y) => y * W), max: W * 0.2, size, turn });
      // The halves of a circle are as wide above as below: there both words stand upright.
      const names = faced ? rows(0) : turnToFit(v, rows, v.shape === 'circle' ? 90 : undefined);
      return { b, rings, face, names, backs: backsOf(k, rings) };
    };
    const asked = Number(v.size);
    // Words that need a badge much larger than this with a face look better without one.
    const faced = v.face === 'none' ? null : sizeForNames(k, v, { from: asked, most: Math.max(asked, 72) }, (W, at) => draw(W, true, at));
    const drawn = faced ?? sizeForNames(k, v, { from: asked, most: 80 }, (W, at) => draw(W, false, at));
    if (!drawn) return { pieces: [], problems: ['These words are too long here. Shorten them or pick a narrower font.'] };
    const { b, rings, face } = drawn;
    const words = drawn.names.draw();
    const model = pairOf(k, v, b.shape, rings.map((r, i) => {
      const mine = face.and(r.shape.grow(-0.5));
      return { ...r, ink: words[i] ? mine.add(words[i]!) : mine };
    }), drawn.backs, { ink: 'Word and face' });
    return v.face !== 'none' && !faced ? { ...model, note: 'The face is left off to make room for the names.' } : model;
  },
};
