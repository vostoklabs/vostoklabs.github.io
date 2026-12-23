// One heart broken in two by a bolt of lightning, a name on each half. Long names run down one side
// of the heart and up the other.
import type { Gift } from '../gift';
import { BACK_LOOK, BACK_WORD } from '../engines/back';
import { backsOf, COUPLE_WORDS, nameFitter, PAIR_RING, pairOf, pairRings, sizeForNames, THICK, TOO_LONG, turning, turnToFit } from '../engines/couple';
import { LINED, edged } from '../engines/lettering';
import type { Pt } from '../kit/section';

/** The corners of the break between the notch of the heart and its point, in widths of the heart:
 *  long strokes down, short ones back. No stroke climbs, so the halves slide together from the side. */
const BOLT: Pt[] = [[-0.085, 0.025], [0.09, 0], [-0.045, -0.205], [0.05, -0.22], [0, -0.44]];
/** Air between the halves, mm. They lie side by side and do not lock. */
const AIR = 0.3;

export const gift: Gift = {
  id: 'broken-heart',
  group: 'couples',
  name: 'Two halves',
  line: 'A zigzag heart, half each',
  words: [...COUPLE_WORDS, BACK_WORD],
  settings: [
    { kind: 'switch', key: 'border', label: 'Border', in: 'shape' },
    { kind: 'size', key: 'size', label: 'Width', min: 50, max: 80 },
    THICK,
    ...turning(),
    { kind: 'font', size: true },
    ...PAIR_RING,
    BACK_LOOK,
  ],
  slots: [{ key: 'left', label: 'Left' }, { key: 'right', label: 'Right' }],
  pair: 'night',
  defaults: { border: true, size: 62, thick: 4, autoTurn: true, font: 'bebas-neue', ring: 'hole' },
  views: [{ id: 'together', label: 'Together' }],
  cardView: 'card',
  look: [-0.2, -1.1, 1.9],
  tests: [{ you: 'Christopher', them: 'Al' }, { you: '', them: 'Christopher' }, { size: 50 }, { size: 80 }],
  build(k, v) {
    const how = k.how(v);
    const fit = nameFitter(k, String(v.font), [v.you, v.them]);
    const drawn = sizeForNames(k, v, { from: Number(v.size), most: 80 }, (W, at) => {
      const heart = k.heart(W);
      // The break leaves a hair right of the notch, so the right half runs on smoothly from its lobe.
      const notch = heart.and(k.rect(0.02, W * 4)).box().y1;
      const cut = k.shape([[-W, W], [-W, -W], [0, -W], ...BOLT.map(([x, y]): Pt => [x * W, y * W]).reverse(), [0.9, notch + 0.4], [0.9, W]]).roundIn(0.7).roundOut(0.7);
      const halves = [heart.and(cut.grow(-AIR / 2)), heart.sub(cut.grow(AIR / 2))].map((h) => h.roundOut(1.1));
      const rings = pairRings(k, halves, at, { spots: { top: [-W * 0.25, W], left: [-W, W * 0.8] }, wall: v.border ? LINED : 2.6 });
      const rooms = halves.map((h, i) => ({ room: k.clear(h.grow(v.border ? -3.1 : -2.2), rings[i]!.ring, 2) }));
      const names = turnToFit(v, (turn) => fit(rooms, { ys: [0.16, 0.13, 0.19].map((q) => q * W), max: W * 0.18, size: how.size, turn }));
      return { heart, rings, names, backs: backsOf(k, rings, -0.3 * W) };
    });
    if (!drawn) return { pieces: [], problems: [TOO_LONG] };
    const names = drawn.names.draw();
    return pairOf(k, v, drawn.heart, drawn.rings.map((r, i) => {
      // A fine line round each half, along the break too: apart, each one is finished by itself.
      const line = v.border ? edged(k, r.shape, r.ring).line : k.none();
      return { ...r, ink: names[i] ? line.add(names[i]!) : line };
    }), drawn.backs);
  },
};
