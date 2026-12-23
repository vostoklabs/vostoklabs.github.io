// Two names for the top of a cake, across a heart ring on one stick or by themselves on two. It prints
// flat in one piece: ring, outline and sticks first, the letters last, one change of filament.
import { acrossHeart, byThemselves, isBlank, namesOf } from '../engines/names';
import type { Gift } from '../gift';
import { FOOT, type Kit } from '../kit/kit';
import type { Section } from '../kit/section';

/** How long the point of a stick is, and how much of a stick shows above the cake in the picture. */
const POINT = 12;
const SHOWS = 16;

/** A stick from `top` down to its point at `tip`. */
const stick = (k: Kit, w: number, x: number, top: number, tip: number): Section => k.hull(k.rect(w, 2, 0.9, x, top - 1), k.rect(w, 2, 0.9, x, tip + POINT), k.circle(1, x, tip + 1));

export const gift: Gift = {
  id: 'cake-topper',
  group: 'signs',
  name: 'Cake topper',
  line: 'Both names on the cake',
  words: [
    { key: 'you', label: 'Your name', sample: 'Leo', max: 12, role: 'you' },
    { key: 'them', label: 'Their name', sample: 'Mia', max: 12, role: 'them' },
  ],
  settings: [
    { kind: 'shape', options: [{ id: 'heart', label: 'Heart ring' }, { id: 'names', label: 'Names' }] },
    { kind: 'size', key: 'size', label: 'Width', min: 80, max: 180 },
    { kind: 'slide', key: 'stick', label: 'Stick length', in: 'size', min: 40, max: 110, step: 5 },
    { kind: 'slide', key: 'thick', label: 'Thickness', in: 'size', min: 2.4, max: 5, step: 0.2 },
    { kind: 'font' },
    { kind: 'pick', key: 'rows', label: 'Names', in: 'text', options: [{ id: 'auto', label: 'Auto' }, { id: 'one', label: 'One line' }, { id: 'two', label: 'Two lines' }], when: (v) => namesOf(v).length > 1 },
    { kind: 'symbol', size: true, turn: true, and: true },
  ],
  slots: [{ key: 'back', label: 'Outline' }, { key: 'text', label: 'Words' }],
  pair: 'blush',
  defaults: { size: 110, stick: 50, thick: 3, font: 'pacifico', symbol: 'heart' },
  views: [{ id: 'cake', label: 'On the cake' }],
  look: [0.75, -1.25, 0.34],
  tests: [
    { you: 'Christopher', them: 'Alexandria' },
    { you: 'Christopher', them: 'Alexandria', shape: 'names', symbol: 'and' },
    { you: 'Peggy', them: 'Jorge', shape: 'names', rows: 'two', size: 80 },
    { you: 'Al', them: '', symbol: 'none' },
    { you: '', them: '', shape: 'names' },
    { size: 180, thick: 2.4 },
  ],
  build(k, v) {
    if (isBlank(v) && v.shape === 'names') return { pieces: [], problems: ['Type a name or pick a symbol.'] };
    const ringed = v.shape !== 'names';
    const drawn = k.grow(Number(v.size), 180, (W) => (ringed ? acrossHeart(k, v, W, (heart) => Math.max(4.4, heart * 0.05)) : byThemselves(k, v, W, 0.95)));
    if (!drawn) return { pieces: [], problems: ['These names are too long here. Shorten them or pick a narrower font.'] };
    const { size: W, made: { ink, back } } = drawn;
    const T = Number(v.thick);
    const b = back.box();
    const tip = b.y0 - Number(v.stick);
    // One stick from the heart's point, or two from the straight edge under the names.
    const edge = back.and(k.rect(b.w, 4, 0, b.cx, b.y0)).box();
    const at = ringed ? [0] : edge.w > 60 ? [edge.cx - 0.32 * edge.w, edge.cx + 0.32 * edge.w] : [edge.cx];
    const w = Math.max(7, W * 0.055);
    const sticks = at.map((x) => stick(k, w, x, back.and(k.rect(w, b.h * 2, 0, x, b.cy)).box().y0 + (ringed ? 6 : 3), tip));
    const plate = back.add(...sticks).roundIn(1.5);

    // In the picture it stands in a cake with a little of the stick showing.
    const high = Number(v.stick) - SHOWS + 2;
    const wide = Math.max(W * 1.1, 80);
    const cake = k.lathe(k.rect(wide, high * 2, 5).and(k.rect(W * 2, high, 0, W, high / 2)), 160);
    return {
      pieces: [{
        id: 'topper',
        name: 'Cake topper',
        bodies: [
          { slot: 'back', name: 'Outline', solid: k.plate(plate, 0, T, { top: 0.5, bottom: FOOT }) },
          { slot: 'text', name: 'Names', solid: k.plate(ink.simplify(0.02), T, k.raise + 0.4, { top: 0.4 }) },
        ],
        show: { cake: { turn: [90, 0, 0], move: [0, T / 2, high + SHOWS - b.y0] } },
      }],
      props: [{ solid: cake, colour: '#fbf1e6', views: ['cake'] }],
      note: at.length > 1 ? 'Wrap the sticks before they go in the cake' : 'Wrap the stick before it goes in the cake',
    };
  },
};
