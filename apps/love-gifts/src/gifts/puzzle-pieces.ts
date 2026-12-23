// Two jigsaw pieces, a name on each. Half of a little heart locks them together; the knob on top of
// each one holds its key ring.
import type { Gift } from '../gift';
import { BACK_LOOK, BACK_WORD } from '../engines/back';
import { backsOf, COUPLE_WORDS, dull, heartJoint, nameFitter, pairOf, pairRings, playOf, sizeForNames, THICK, TOO_LONG } from '../engines/couple';
import type { Kit } from '../kit/kit';
import type { Ringed } from '../kit/ring';
import type { Pt, Section } from '../kit/section';

/** The middle of a knob above the edge it stands on, in radii. */
const HIGH = 0.86;
/** The round knob of a jigsaw piece, standing on the line y = 0 and reaching up. Its foot is nearly as
 *  wide as the knob, so it does not snap there. */
const knob = (k: Kit, r: number): Section => k.circle(r, 0, r * HIGH).add(k.rect(r * 1.62, r, 0, 0, 0));

export const gift: Gift = {
  id: 'puzzle-pieces',
  group: 'couples',
  name: 'Puzzle pieces',
  line: 'Two pieces, one heart link',
  words: [...COUPLE_WORDS, BACK_WORD],
  settings: [
    { kind: 'size', key: 'size', label: 'Width', min: 60, max: 100 },
    THICK,
    { kind: 'font', size: true, turn: true },
    { kind: 'ring', spots: ['top', 'left'], places: { left: 'Corner' }, kinds: ['hole', 'none'] },
    BACK_LOOK,
    { kind: 'fit' },
  ],
  slots: [{ key: 'left', label: 'Left' }, { key: 'right', label: 'Right' }],
  pair: 'sky',
  defaults: { size: 76, thick: 4, font: 'fredoka', ring: 'hole', spot: 'top', fit: 'normal' },
  views: [{ id: 'together', label: 'Together' }],
  cardView: 'card',
  look: [-0.2, -1.1, 1.9],
  tests: [{ you: 'Christopher', them: 'Al' }, { you: '', them: 'Christopher' }, { size: 60, fit: 'loose' }, { size: 100, fit: 'tight' }, { spot: 'left', slide: 10, you: 'Katharina', them: 'Jo' }, { back: 'Together since\n14.02.2019', backLook: 'color' }, { spot: 'left', back: 'Forever yours,\nLeo' }],
  build(k, v) {
    const play = playOf(v);
    const how = k.how(v);
    const hole = Number(v.hole) / 2;
    const ringed = v.ring !== 'none';
    const fit = nameFitter(k, String(v.font), [v.you, v.them]);
    const drawn = sizeForNames(k, v, { from: Number(v.size), most: 100 }, (W, at) => {
      const onTop = at.spot !== 'left';
      const S = W / 2;
      const H = S * 0.9 + 8;
      const r = 1.2 + S * 0.089;
      const top = Math.max(5.4, S * 0.135, ringed && onTop ? hole + 2.6 : 0);
      // Moving the ring along the top takes the knob with it.
      const aside = ringed && onTop ? Math.max(top + 4 - S / 2, Math.min(S / 2 - top - 4, Number(at.slide))) : 0;
      const y = -H * 0.14;
      const { cut, tab } = heartJoint(k, W * 2, W * 0.14, W * 0.23, y);
      const blank = knob(k, r);
      // The two together: a block with a dent in every free side.
      const block = k.rect(W, H, 3).sub(
        blank.turn(-90).move(-S - 0.01, y), blank.turn(90).move(S + 0.01, y),
        ...[-S / 2, S / 2].map((x) => blank.move(x, -H / 2 - 0.01)),
      ).roundOut(1);
      const tops = [-1, 1].map((m): Pt => [m * (S / 2 - aside), H / 2 - 0.01]);
      const whole = block.add(...tops.map((p) => knob(k, top).move(...p))).roundIn(1);
      const ends: Pt[] = [[0, H / 2], [0, -H / 2]];
      const halves = [whole.and(cut.grow(-play / 2)), whole.sub(cut.grow(play / 2))].map((h) => dull(k, h, 0.9, ends, 3));
      const rings = ringed && onTop
        ? halves.map((shape, i): Ringed => ({ shape, ring: { kind: 'hole', at: [tops[i]![0], tops[i]![1] + top * HIGH], out: [0, 1], r: hole } }))
        // Along the top it stops before the knob.
        : pairRings(k, halves, { ...at, slide: Math.min(Number(at.slide), Math.max(0, S / 2 - top - 3.8 - 2 * hole)) }, { spots: { left: [-W, W] }, wall: 2.6 });
      const rooms = halves.map((h, i) => ({ room: k.clear(h.grow(-2.9), rings[i]!.ring).sub(tab.grow(1.9)), x: (i ? 1 : -1) * S / 2 }));
      const names = fit(rooms, { ys: [0.28, 0.26, 0.24, 0.21, 0.18].map((q) => q * H), max: S * 0.32, ...how });
      return { whole, rings, names, backs: backsOf(k, rings, tab.box().y1, H / 2 - 1.6) };
    });
    if (!drawn) return { pieces: [], problems: [TOO_LONG] };
    const names = drawn.names.draw();
    return pairOf(k, v, drawn.whole, drawn.rings.map((r, i) => ({ ...r, ink: names[i] ?? k.none() })), drawn.backs, { noun: 'piece' });
  },
};
