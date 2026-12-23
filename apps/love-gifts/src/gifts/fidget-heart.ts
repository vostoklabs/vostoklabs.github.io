// Hearts in hearts, printed in one go. Push the middle and they slide out into a tower; no heart
// can leave the one round it, in either direction.
import { solidFromMesh, triangulate } from '@vostok/manifold';
import type { Body, Gift, Pose, Values } from '../gift';
import { shaved } from '../engines/stationery';
import { FOOT, type Kit } from '../kit/kit';
import { WITH_RING, keyRing } from '../kit/props';
import { ringArea, type Pt, type Section } from '../kit/section';
import type { Solid } from '../kit/solid';
import { firstLetter } from '../words';

/** Height of the hearts, mm. */
const H = 12;
/** The play between two hearts, all round and at every height. */
const GAP: Record<string, number> = { loose: 0.42, normal: 0.35, tight: 0.3 };
/**
 * The side of a heart is widest at the knee and leans in above and below it, and the hole it sits
 * in follows it, GAP away. Sliding up by d closes the gap by UP * d, down by DOWN * d. So a heart
 * goes up GAP / UP = 4.4 mm and down GAP / DOWN = 0.8 mm and is caught there: to leave it would have
 * to pass a hole that is 0.4 mm (up) or 0.32 mm (down) too small on every side; 0.33 and 0.25 mm
 * when the fit is loose.
 */
const KNEE = 1.8;
const UP = 0.08;
const DOWN = 0.42;
const leanAt = (z: number) => (z < KNEE ? (KNEE - z) * DOWN : (z - KNEE) * UP);
/** The soft top edge of the hearts inside, and of the one round them all. */
const EDGE = 0.8;
const RIM = 1;
/** How much of the top is in the second colour: whole layers, one filament change. */
const TOP = 1.2;
/** How high the key ring's tab is. */
const TAB = 4;
/** How much narrower each heart is than the one round it, mm, at least. At 7.25 the wall in the dip,
 *  where it is thinnest, is still three lines wide. */
const RINGS: Record<string, number> = { many: 7.25, some: 9.6, few: 13 };

/** An outline as points with the way out at each, always the same number, from the dip round. */
interface Line {
  p: Pt[];
  n: Pt[];
}
/** `out` mm outside the outline, at height `z`. */
type Level = [line: Line, out: number, z: number];

const STEPS = 180;
/** The outline in STEPS points, closer together where it turns, so that two outlines of one shape
 *  have their points in the same places. */
function lineOf(s: Section): Line {
  const ring = s.rings().reduce((a, b) => (ringArea(b) > ringArea(a) ? b : a));
  const top = ring.reduce((m, [x, y], i) => (y > 0 && Math.abs(x) < Math.abs(ring[m]![0]) + (ring[m]![1] > 0 ? 0 : 99) ? i : m), 0);
  const pts = ring.map((_, i) => ring[(i + top) % ring.length]!);
  const dir = (i: number) => {
    const [a, b] = [pts[i % pts.length]!, pts[(i + 1) % pts.length]!];
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  };
  const way = [0];
  for (let i = 0; i < pts.length; i++) {
    const [a, b] = [pts[i]!, pts[(i + 1) % pts.length]!];
    const turn = Math.abs(((dir(i + 1) - dir(i) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    way.push(way[i]! + Math.hypot(b[0] - a[0], b[1] - a[1]) + 3 * turn);
  }
  const p: Pt[] = [];
  for (let k = 0, i = 0; k < STEPS; k++) {
    const at = (way.at(-1)! * k) / STEPS;
    while (way[i + 1]! < at) i++;
    const t = (at - way[i]!) / (way[i + 1]! - way[i]!);
    const [a, b] = [pts[i]!, pts[(i + 1) % pts.length]!];
    p.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  const n = p.map((_, i): Pt => {
    const [a, b] = [p[(i + STEPS - 1) % STEPS]!, p[(i + 1) % STEPS]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
  });
  return { p, n };
}

/** A closed skin through the levels: up the outside and, for a ring, down the inside. */
function skin(k: Kit, levels: Level[], ring: boolean): Solid {
  const pos = levels.flatMap(([{ p, n }, out, z]) => p.flatMap(([x, y], i) => [x + n[i]![0] * out, y + n[i]![1] * out, z]));
  const tri: number[] = [];
  for (let l = 0; l + (ring ? 0 : 1) < levels.length; l++) {
    const [a, b] = [l * STEPS, ((l + 1) % levels.length) * STEPS];
    for (let i = 0; i < STEPS; i++) {
      const j = (i + 1) % STEPS;
      tri.push(a + i, a + j, b + j, a + i, b + j, b + i);
    }
  }
  if (!ring) {
    const flat = (l: number, up: boolean) => {
      const o = l * STEPS;
      const pts = Array.from({ length: STEPS }, (_, i): Pt => [pos[(o + i) * 3]!, pos[(o + i) * 3 + 1]!]);
      for (const [a, b, c] of triangulate(k.wasm, [pts])) tri.push(o + a, o + (up ? b : c), o + (up ? c : b));
    };
    flat(0, false);
    flat(levels.length - 1, true);
  }
  return k.solid(solidFromMesh(k.wasm, { numProp: 3, vertProperties: Float32Array.from(pos), triVerts: Uint32Array.from(tri) }));
}

/** A round edge `r` mm wide at height `z`, as steps of how far in and how high. */
const roundEdge = (r: number, z: number): Pt[] => [0, 22, 45, 67, 90].map((d): Pt => [r * (1 - Math.cos((d * Math.PI) / 180)), z - r + r * Math.sin((d * Math.PI) / 180)]);

/** The side of a heart from the plate up (`side` 1), or of the hole round it (-1): the same lean,
 *  with the foot taken in so that the first layer does not close the gap, and a soft top edge. */
const sideOf = (line: Line, side: 1 | -1, gap: number): Level[] => {
  const out = side > 0 ? 0 : gap;
  const at = (z: number, off: number): Level => [line, out - leanAt(z) - side * off, z];
  return [at(0, 0.16), at(0.2, 0), at(KNEE, 0), ...roundEdge(EDGE, H).map(([off, z]) => at(z, off))];
};

export const gift: Gift = {
  id: 'fidget-heart',
  group: 'games',
  name: 'Fidget heart',
  line: 'Hearts in hearts that move',
  words: [{ key: 'letter', label: 'Letter in the middle', sample: 'M', max: 3 }],
  settings: [
    { kind: 'pick', key: 'rings', label: 'Hearts', in: 'shape', pictures: true, options: [{ id: 'many', label: 'Many' }, { id: 'some', label: 'Some' }, { id: 'few', label: 'Few' }] },
    { kind: 'switch', key: 'edges', label: 'Colored edges', in: 'shape', when: (v) => v.heart !== v.edge },
    { kind: 'size', key: 'size', label: 'Width', min: 45, max: 80 },
    { kind: 'font' },
    { kind: 'ring', kinds: ['tab', 'none'] },
    { kind: 'fit' },
  ],
  slots: [{ key: 'heart', label: 'Heart' }, { key: 'edge', label: 'Edges' }],
  pair: 'classic',
  defaults: { size: 60, rings: 'many', edges: true, font: 'lilita-one', ring: 'tab' },
  // With its key ring too, so it is one view and not two.
  views: [{ id: WITH_RING, label: 'Pushed out' }],
  look: [0.5, -1.1, 0.7],
  tests: [{ size: 45, fit: 'loose' }, { size: 80, fit: 'loose' }, { size: 80, rings: 'few', letter: 'WW' }, { size: 45, letter: 'WW', spot: 'left' }],
  // The first letter of the name typed for them.
  fill(_, typed): Values {
    const letter = firstLetter(typed('them') ?? '');
    return letter ? { letter } : {};
  },
  build(k, v) {
    const W = Number(v.size);
    const gap = GAP[String(v.fit)]!;
    const outer = k.heart(W);
    const written = k.has(v.letter);
    /** The hearts inside, the last of them `core` wide, and the letter in that one. */
    const nest = (core: number, least: number) => {
      const count = Math.max(3, 1 + Math.floor((W - core) / RINGS[String(v.rings)]!));
      const step = (W - core) / (count - 1);
      // Each is a true heart, drawn a little larger and brought in again: that opens its dip, where
      // the hearts lie closest together. Smaller ones sit a little lower, for the same reason.
      const hearts = Array.from({ length: count - 1 }, (_, i) => {
        const w = W - step * (i + 1);
        const extra = 0.35 * (i + 1);
        return k.heart(w + 2 * extra).grow(-extra).roundOut(1.9).roundIn(1).move(0, -0.08 * (W - w));
      });
      if (!written) return { count, hearts, letter: null };
      const last = hearts.at(-1)!;
      const at = last.box().cy;
      // All of it on the flat of the top. A thin face is thickened after it was fitted, so it needs
      // more room.
      const inside = last.grow(-leanAt(H) - EDGE);
      for (const margin of [1.6, 1.8, 2, 2.2]) {
        const letter = k.words(String(v.letter), String(v.font), last.grow(-margin), { y0: at, y1: at + core * 0.12, max: core * 0.42, min: least, stroke: 1.1 });
        if (letter && inside.holds(letter.shape, 0.1)) return { count, hearts, letter: letter.shape };
      }
      return null;
    };
    // A letter needs a larger heart in the middle to be read, and three an even larger one: next to
    // each other, or with dots, letters under 5 mm have parts too thin to print.
    const least = [...String(v.letter).trim()].length > 1 ? 5 : 4;
    let made = nest(Math.max(15, W * (written ? 0.34 : 0.27)), least);
    for (const share of [0.39, 0.44, 0.49]) made ??= nest(Math.max(15, W * share), least);
    if (!made) return { pieces: [], problems: ['These letters are too wide here. Type one, or pick a narrower font.'] };
    const { count, hearts, letter } = made;
    const lines = hearts.map(lineOf);
    const edge = lineOf(outer.roundIn(1));
    const frame: Level[] = [[edge, -FOOT, 0], [edge, 0, FOOT], ...roundEdge(RIM, H).map(([off, z]): Level => [edge, -off, z])];
    const solids = [frame, ...lines.map((l) => sideOf(l, 1, gap))].map((up, i) => (i < lines.length ? skin(k, [...up, ...sideOf(lines[i]!, -1, gap).reverse()], true) : skin(k, up, false)));

    const { shape, ring } = k.ring(outer, v, { spots: { left: [-W * 0.27, W], right: [W * 0.27, W] } });
    if (ring) solids[0] = solids[0]!.add(k.plate(k.pierce(shape, ring).sub(outer.grow(-0.8)), 0, TAB, { top: 0.5, bottom: FOOT }));

    // The picture: it stands, and the hearts slide out of it towards the camera, each leaning a little
    // more, as far as they really go.
    const [out, lean, stand] = [gap * 9.4, (gap * 108) / W, 68];
    const poses = solids.map((_, i): Pose => {
      let [y, z] = [0, 0];
      for (let j = 0; j < i; j++) {
        const t = ((stand + j * lean) * Math.PI) / 180;
        [y, z] = [y - out * Math.sin(t), z + out * Math.cos(t)];
      }
      return { turn: [stand + i * lean, 0, 0], about: [0, 0, H / 2], move: [0, y, z] };
    });
    const ink = letter && k.prism(shaved(k, letter), 0, 2 * H);
    const bodies = solids.flatMap((solid, i): Body[] => {
      const show = { [WITH_RING]: poses[i]! };
      const [high, low] = solid.split(H - TOP);
      const top = ink && i === count - 1 ? high.sub(ink) : high;
      if (!v.edges) return [{ slot: 'heart', name: `Heart ${i + 1}`, solid: low.add(top), show }];
      return [{ slot: 'heart', name: `Heart ${i + 1}`, solid: low, show }, { slot: 'edge', name: `Edge ${i + 1}`, solid: top, show }];
    });
    return {
      pieces: [{ id: 'heart', name: 'Fidget heart', moving: count, bodies }],
      props: keyRing(k, ring, TAB).map((q) => ({ ...q, solid: q.solid.move(0, 0, -H / 2).turn(stand).move(0, 0, H / 2) })),
    };
  },
};
