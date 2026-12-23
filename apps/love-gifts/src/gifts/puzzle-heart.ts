// One heart, two halves, a name on each. Half of a little heart, right on the line between them, locks
// them together.
import type { Gift } from '../gift';
import { BACK_LOOK, BACK_WORD } from '../engines/back';
import { backsOf, COUPLE_WORDS, dull, heartJoint, nameFitter, PAIR_RING, pairOf, pairRings, playOf, sizeForNames, THICK, TOO_LONG } from '../engines/couple';
import type { Pt } from '../kit/section';

export const gift: Gift = {
  id: 'puzzle-heart',
  group: 'couples',
  name: 'Puzzle heart',
  line: 'A heart that locks together',
  words: [...COUPLE_WORDS, BACK_WORD],
  settings: [{ kind: 'size', key: 'size', label: 'Width', min: 50, max: 80 }, THICK, { kind: 'font', size: true, turn: true }, ...PAIR_RING, BACK_LOOK, { kind: 'fit' }],
  slots: [{ key: 'left', label: 'Left' }, { key: 'right', label: 'Right' }],
  pair: 'classic',
  defaults: { size: 64, thick: 4, font: 'pacifico', ring: 'tab', spot: 'left', fit: 'normal' },
  views: [{ id: 'together', label: 'Together' }],
  cardView: 'card',
  look: [-0.2, -1.1, 1.9],
  tests: [{ you: 'Christopher', them: 'Al' }, { you: '', them: 'Christopher' }, { size: 50, fit: 'loose' }, { size: 80, fit: 'tight' }, { ring: 'hole', spot: 'left', slide: -12, you: 'Christopher', them: 'Al', back: '14.02.2026' }],
  build(k, v) {
    const play = playOf(v);
    const how = k.how(v);
    const fit = nameFitter(k, String(v.font), [v.you, v.them]);
    const drawn = sizeForNames(k, v, { from: Number(v.size), most: 80, spot: 'left' }, (W, at) => {
      const heart = k.heart(W);
      const b = heart.box();
      const { cut, tab } = heartJoint(k, W * 2, W * 0.165, W * 0.27, -W * 0.115);
      // Soft corners where the seam starts and ends; the joint itself stays exact.
      const ends: Pt[] = [[0, k.dip(W)], [0, b.y0]];
      const halves = [heart.and(cut.grow(-play / 2)), heart.sub(cut.grow(play / 2))].map((h) => dull(k, h, 1.2, ends));
      const rings = pairRings(k, halves, at, { spots: { top: [-W * 0.25, W], left: [-W * 1.25, W * 1.2] }, wall: 2.8 });
      const rooms = halves.map((h, i) => ({ room: k.clear(h.grow(-2.6), rings[i]!.ring, 2).sub(tab.grow(2.2)), x: (i ? 1 : -1) * W * 0.243 }));
      const names = fit(rooms, { ys: [0.17, 0.15, 0.13].map((q) => q * W), max: W * 0.2, ...how });
      return { heart, rings, names, backs: backsOf(k, rings, tab.box().y1 - 2) };
    });
    if (!drawn) return { pieces: [], problems: [TOO_LONG] };
    const names = drawn.names.draw();
    return pairOf(k, v, drawn.heart, drawn.rings.map((r, i) => ({ ...r, ink: names[i] ?? k.none() })), drawn.backs);
  },
};
