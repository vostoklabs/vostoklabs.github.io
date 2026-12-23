// A heart dish for rings, shaped like pottery: a foot, walls that curve up in petals, a thick soft rim.
// The words are cut through the floor down to the colour of the foot, and the rim wears it too.
import type { Gift, Prop, Values } from '../gift';
import { along } from '../engines/along';
import { inscription } from '../engines/inscription';
import { bend, loft, type Run } from '../engines/loft';
import type { Kit } from '../kit/kit';
import { GOLD, STEEL } from '../kit/props';
import type { Pt, Section } from '../kit/section';
import type { Solid } from '../kit/solid';
import { firstLetter } from '../words';

/** The foot, which is also what shows in the cut letters. */
const FOOT_H = 1.2;
const WALL = 3.6;
/** How much of the top of the rim is in the second colour. */
const RIM = 1.2;
/** The inside goes down in this many steps, and the petals flatten a little at each. */
const DOWN = 12;
/** How many petals or flutes go round: an odd number puts one on the point and none in the dip. */
const ROUND: Record<string, number> = { petals: 29, flutes: 61, smooth: 0 };

export const gift: Gift = {
  id: 'ring-dish',
  group: 'home',
  name: 'Ring dish',
  line: 'A heart dish for rings',
  words: [{ key: 'inside', label: 'Inside', sample: 'L ♥ M', max: 24 }, { key: 'date', label: 'Date', sample: '14.02.2024', max: 16 }],
  settings: [
    { kind: 'shape', options: [{ id: 'petals', label: 'Petals' }, { id: 'flutes', label: 'Flutes' }, { id: 'smooth', label: 'Smooth' }] },
    { kind: 'switch', key: 'rim', label: 'Colored rim', in: 'shape', when: (v) => v.dish !== v.words },
    { kind: 'size', key: 'size', label: 'Width', min: 75, max: 130 },
    { kind: 'size', key: 'height', label: 'Height', min: 10, max: 24 },
    { kind: 'font', size: true, turn: true },
    { kind: 'symbol', size: true, turn: true },
  ],
  slots: [{ key: 'dish', label: 'Dish' }, { key: 'words', label: 'Words' }],
  pair: 'snow',
  defaults: { size: 95, height: 14, shape: 'petals', rim: true, font: 'pacifico', symbol: 'heart' },
  views: [{ id: 'rings', label: 'With rings' }],
  look: [-0.3, -1.1, 1.35],
  tests: [{ inside: 'Christopher & Alexandria', size: 75 }, { inside: 'Emma', date: '' }, { inside: '', date: '' }, { inside: '', symbol: 'none', date: '' }, { size: 75, height: 24 }, { size: 130, height: 10, shape: 'flutes' }, { size: 75, shape: 'flutes', height: 24 }],
  // Both names typed on other gifts: their first letters, yours first.
  fill(_, typed): Values {
    const letters = (['you', 'them'] as const).map((who) => firstLetter(typed(who) ?? ''));
    return letters[0] && letters[1] ? { inside: letters.join(' ♥ ') } : {};
  },
  build(k, v) {
    const drawn = k.grow(Number(v.size), 130, (W) => {
      const heart = k.heart(W, { tip: 0.1 });
      const cut = inscription(k, v, { words: String(v.inside), date: String(v.date) }, heart.grow(-W * 0.108), { max: W * 0.21, small: W * 0.06 });
      return cut && { W, heart, cut };
    });
    if (!drawn) return { pieces: [], problems: ['These words are too long here. Shorten them or pick a narrower font.'] };
    const { W, heart, cut } = drawn.made;
    const H = Number(v.height);
    const n = ROUND[String(v.shape)]!;
    const outline = n ? petalled(k, heart, W, n) : () => heart;
    const edge = outline(0);
    // The letters are as deep as what lies on the foot: deeper where only their shadow shows them.
    const top = FOOT_H + (k.oneColour ? 1.4 : 1);
    const r = WALL / 2;
    // How far a wall that starts to climb at 40 degrees comes out by the time it stands upright; a
    // high one climbs steeper, or little floor would be left.
    const out = (from: number) => Math.min((H - r - from) / 2.2, W * 0.055);
    const flare = out(FOOT_H);
    const foot = loft(k, [{ of: edge, steps: [[flare + 0.4, 0], [flare, 0.4], [flare, FOOT_H]] }]);
    // Down the inside the petals fade, so that the floor ends in one calm line.
    const down = bend([WALL + out(top), top], [WALL, H - r], 'start', 42, DOWN).reverse();
    const inside: Run[] = down.slice(1).map((step, i) => ({ of: outline((i + 1) / DOWN), soft: 3, steps: [step] }));
    // Up the outside, over the rim and down to the floor, and the letters through it.
    const bowl = loft(k, [
      { of: edge, steps: [...bend([flare, FOOT_H], [0, H - r], 'start', 42), ...bend([0, H - r], [r, H], 'end', 0, 5).slice(1)] },
      { of: edge, soft: n ? 1 : 3, steps: bend([WALL, H - r], [r, H], 'end', 0, 5).reverse().slice(1) },
      ...inside,
    ], cut.empty() ? undefined : cut);
    const [high, low] = bowl.split(H - RIM);
    return {
      pieces: [{
        id: 'dish',
        name: 'Ring dish',
        bodies: [
          { slot: 'words', name: 'Foot', solid: foot },
          ...(v.rim ? [{ slot: 'dish', name: 'Dish', solid: low }, { slot: 'words', name: 'Rim', solid: high }] : [{ slot: 'dish', name: 'Dish', solid: bowl }]),
        ],
      }],
      props: rings(k, heart.grow(-WALL - out(top)), cut, W, top),
      size: `${Math.round(W)} mm wide, ${H} mm high`,
    };
  },
};

/** The heart with `n` petals round it, `W` wide: whole at 0, and flattened away to a plain line at 1. */
function petalled(k: Kit, heart: Section, W: number, n: number): (flat: number) => Section {
  const r = (W * 2) / n;
  const core = heart.grow(-r * 0.58);
  // Each petal is part of a circle round one of `n` places, seen from many more between them.
  const between = Math.max(8, Math.round(400 / n));
  const places = along(core, n * between);
  const space = Math.hypot(places[1]!.x - places[0]!.x, places[1]!.y - places[0]!.y);
  const draw = (flat: number): Section => {
    const ring = places.map(({ x, y, out }, i): Pt => {
      const off = Math.abs(((i + between / 2) % between) - between / 2) * space;
      const reach = Math.sqrt(Math.max(0, r * r - off * off)) * (1 - flat) + r * 0.9 * flat;
      return [x + reach * Math.cos((out * Math.PI) / 180), y + reach * Math.sin((out * Math.PI) / 180)];
    });
    return k.shape(ring, 'Positive').roundIn(Math.min(1.2, r * 0.2));
  };
  const b = draw(0).box();
  return (flat) => draw(flat).move(-b.cx, -b.cy).scale(W / b.w);
}

/** Finger rings where the floor has room beside the words, for the picture only: a wide gold one low
 *  down, and one with a stone in a lobe. */
function rings(k: Kit, room: Section, cut: Section, W: number, floor: number): Prop[] {
  const band = (inner: number, w: number, t: number) => k.lathe(k.rect(t, w, t * 0.45, inner + t / 2, 0), 72);
  // Where the floor holds it and it hides least of the letters, also of those just behind it: `most`
  // mm2 of them at most.
  const place = (r: number, spots: Pt[], most = 0.5): Pt | null => {
    let best: Pt | null = null;
    for (const [x, y] of spots) {
      const on = k.circle(r, x * W, y * W, 32);
      if (!room.holds(on, 1)) continue;
      const over = cut.and(on.add(on.move(0, 3))).area();
      if (over < most) [best, most] = [[x, y], over];
    }
    return best;
  };
  const lobe = (side: number) => steps(0.32, 0.1).flatMap((y) => [0.2, 0.24, 0.16, 0.28].map((x): Pt => [side * x, y]));
  const low = place(9.5, steps(-0.32, -0.1).flatMap((y) => [0, 0.03, -0.03, 0.06, 0.1].map((x): Pt => [x, y]))) ?? place(9.5, lobe(1), Infinity);
  const high = place(9, lobe(-1));
  const out: Prop[] = [];
  if (low) out.push({ solid: band(8, 4, 1.5).move(low[0] * W, low[1] * W, floor + 2), colour: GOLD, finish: 'metal', views: ['rings'] });
  if (!high) return out;
  // It lies on its stone, so it leans a little.
  const lean = (s: Solid) => s.turn(0, 9, -62).move(high[0] * W, high[1] * W, floor + 2.3);
  const cup = k.lathe(k.shape([[0, 0], [0.8, 0], [1.9, 2], [1.5, 2.2], [0, 1]]), 24).turn(0, 90, 0).move(8.3, 0, 0);
  const stone = k.lathe(k.shape([[0, 0.6], [2.3, 2.6], [2.3, 3], [1.5, 3.7], [0, 3.7]]), 12).turn(0, 90, 0).move(8.3, 0, 0);
  out.push({ solid: lean(band(7.6, 1.8, 1.3).add(cup)), colour: STEEL, finish: 'metal', views: ['rings'] });
  out.push({ solid: lean(stone), colour: '#dff1fb', finish: 'gloss', views: ['rings'] });
  return out;
}
const steps = (from: number, to: number) => Array.from({ length: 20 }, (_, i) => from + ((to - from) * i) / 19);
