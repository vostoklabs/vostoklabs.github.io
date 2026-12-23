// Two tags that make one heart: half of it is in the edge of each, and side by side it is whole. A
// name runs down each tag, from its key ring to the heart.
import type { Gift, Values } from '../gift';
import { COUPLE_WORDS, nameFitter, pairRings, seamedPlates, sizeForNames, THICK, TOO_LONG, twoPieces, type Names, type Part } from '../engines/couple';
import { FORMS, formed, type Form } from '../engines/hearts';
import type { Section } from '../kit/section';

/** Air between the tags when they lie together, mm. */
const AIR = 0.3;
/** From the top edge to the middle of the hole, and the foot under the heart, mm. */
const HEAD = 6;
const FOOT_ROOM = 6.5;
/** The heart that is cut out: with only a shallow notch, so no tag has a tooth in its edge. */
const HOLLOW: Form = { ...FORMS.classic!, dip: 0.88, tall: 0.95 };

export const gift: Gift = {
  id: 'heart-and-tag',
  group: 'couples',
  name: 'Two tags, one heart',
  line: 'Side by side, one heart',
  words: COUPLE_WORDS,
  settings: [
    { kind: 'pick', key: 'heart', label: 'Heart', in: 'shape', options: [{ id: 'color', label: 'In color' }, { id: 'cut', label: 'Cut out' }], pictures: true },
    { kind: 'pick', key: 'corners', label: 'Corners', in: 'shape', options: [{ id: 'round', label: 'Rounded' }, { id: 'straight', label: 'Straight' }] },
    { kind: 'size', key: 'size', label: 'Height', min: 50, max: 100 },
    { kind: 'slide', key: 'wide', label: 'Width of a tag', in: 'size', min: 18, max: 26 },
    THICK,
    { kind: 'pick', key: 'way', label: 'Names', in: 'text', options: [{ id: 'along', label: 'Along' }, { id: 'across', label: 'Across' }] },
    { kind: 'font', size: true },
    { kind: 'ring', spots: ['top'] },
  ],
  slots: [{ key: 'left', label: 'Left' }, { key: 'right', label: 'Right' }],
  pair: 'blush',
  defaults: { heart: 'color', corners: 'round', size: 58, wide: 20, thick: 4, way: 'along', font: 'bebas-neue', ring: 'hole' },
  views: [{ id: 'together', label: 'Together' }],
  cardView: 'card',
  look: [-0.2, -1.1, 1.9],
  tests: [{ you: 'Christopher', them: 'Al' }, { you: '', them: 'Christopher' }, { heart: 'color', way: 'across' }, { way: 'across', you: 'Christopher', them: 'Al' }, { wide: 26, size: 50 }, { wide: 18, corners: 'straight', you: 'Christopher', them: 'Al' }],
  build(k, v) {
    const T = Number(v.thick);
    const B = Number(v.wide);
    const size = k.how(v).size;
    const cut = v.heart !== 'color';
    // The hollow heart has a line round it, so it is a little smaller.
    const hw = B * (cut ? 1.05 : 1.2);
    const fit = nameFitter(k, String(v.font), [v.you, v.them]);
    const draw = (H: number, across: boolean, at: Values) => {
      const heart = (cut ? formed(k, hw, HOLLOW) : k.heart(hw, { tall: 0.95 })).move(0, FOOT_ROOM + (hw * 0.95) / 2 - H / 2);
      const top = heart.box().y1;
      const R = v.corners === 'round' ? Math.min(8.5, B * 0.42) : 2.5;
      const block = k.rect(2 * B, H, R);
      const half = (i: number) => block.and(k.rect(B, H, 0, ((i ? 1 : -1) * (B + AIR)) / 2)).sub(...(cut ? [heart] : [])).roundOut(1.2);
      const rings = pairRings(k, [half(0), half(1)], at, { spots: { top: [-B / 2, H] }, wall: HEAD - 2.5 });
      const from = v.ring === 'none' ? H / 2 - 5 : v.ring === 'tab' ? H / 2 - 4 : rings[0]!.ring!.at[1] - Number(v.hole) / 2 - 2.6;
      const to = top + 3;
      const room = (i: number) => k.rect(B - 5, Math.max(1, from - to), 0, ((i ? 1 : -1) * B) / 2, (from + to) / 2);
      // On a long tag names along it may be larger, or a short one is lost on it.
      const max = Math.max(B * 0.475, across ? 0 : Math.min(B * 0.6, (from - to) * 0.28));
      const names: Names = fit([0, 1].map((i) => ({ room: room(i), x: ((i ? 1 : -1) * B) / 2 })), { ys: [(from + to) / 2], max, size, turn: across ? 0 : 90, same: true });
      return { heart, block, rings, names, fixed: H - (from - to) };
    };
    const asked = Number(v.size);
    const over = v.way === 'across' ? sizeForNames(k, v, { from: asked, most: 100 }, (H, at) => draw(H, true, at)) : null;
    // Along, the tags grow for letters of a good size; only the longest names make do with less.
    const along = (most: number, least: number) => sizeForNames(k, v, { from: asked, most: Math.max(asked, most), least }, (H, at) => draw(H, false, at));
    const drawn = over ?? along(84, 7 * Math.max(1, size)) ?? along(84, 5) ?? along(100, 5);
    if (!drawn) return { pieces: [], problems: [TOO_LONG] };
    const { heart, block, rings } = drawn;
    const names = drawn.names.draw();
    const flats = rings.map((r) => k.pierce(r.shape, r.ring));
    const window = (s: Section) => (cut ? s.sub(heart) : s);
    const whole = rings.reduce((s, r) => k.pierce(s, r.ring), window(k.union(block, ...rings.map((r) => r.shape))));
    const solids = seamedPlates(k, flats, whole, T);
    const slots = ['left', 'right'];
    const model = twoPieces(k, v, T, slots.map((slot, i): Part => {
      // Along the cut a line in the other colour, or the half heart itself.
      const mark = cut ? heart.grow(2.3).sub(heart.grow(0.6)).and(flats[i]!.grow(-0.6)).roundOut(0.4) : heart.and(flats[i]!.grow(-0.6)).roundOut(0.4);
      const name = `${i ? 'Right' : 'Left'} tag`;
      return {
        id: slot,
        name,
        bodies: [
          { slot, name, solid: solids[i]! },
          { slot: slots[1 - i]!, name: 'Name and heart', solid: k.plate(names[i] ? mark.add(names[i]!) : mark, T, k.raise, { top: 0.25 }) },
        ],
        apart: [i ? 4 : -4, 0],
        ring: rings[i]!.ring,
      };
    }));
    return v.way === 'across' && !over ? { ...model, note: 'Too long to go across, so the names run along the tags.' } : model;
  },
};
