// A heart cut like a gem, with words on its flat back. Every corner is placed by hand: each lobe ends
// in a flat table instead of a point, a shallow valley runs between the two, and no face lies so flat
// that its layers would show as rings.
import { solidFromMesh } from '@vostok/manifold';
import type { Gift, Values } from '../gift';
import { BACK_LOOK, BACK_WORD, onBack } from '../engines/back';
import { FOOT, type Kit } from '../kit/kit';
import { keyRing } from '../kit/props';
import { SPLIT, WALL, type Ring } from '../kit/ring';
import type { Pt, Section } from '../kit/section';
import type { Solid, V3 } from '../kit/solid';

/** One cut: the corners of the right half, in widths of the heart. */
interface Cut {
  /** The widest line round the heart, from its tip up to the dip: across, up. */
  edge: Pt[];
  /** The corners above it: across, up, out. */
  crown: V3[];
  /** The three corners of each face, counted through edge and crown. */
  faces: string;
}
const CUTS: Record<string, Cut> = {
  big: {
    edge: [[0, -0.458], [0.27, -0.26], [0.46, -0.02], [0.5, 0.22], [0.37, 0.43], [0.15, 0.445], [0, 0.27]],
    crown: [
      [0, 0.06, 0.286], [0, -0.25, 0.198], [0.16, -0.07, 0.264], [0.14, 0.18, 0.335], [0.25, 0.08, 0.335], [0.34, 0.17, 0.335], [0.25, 0.28, 0.335], [0.35, -0.05, 0.202],
      [0.42, 0.2, 0.235], [0.27, 0.38, 0.208],
    ],
    faces: `
      0 1 8, 7 8 9, 1 9 8, 6 7 10, 7 9 11, 7 11 10, 10 11 12, 5 6 13, 6 10 13, 10 12 13, 1 2 14, 1 14 9, 9 14 11, 2 12 14, 11 14 12,
      3 4 15, 2 3 15, 2 15 12, 12 15 13, 4 5 16, 5 13 16, 13 15 16, 4 16 15`,
  },
  medium: {
    edge: [[0, -0.458], [0.17, -0.345], [0.32, -0.2], [0.44, -0.03], [0.5, 0.16], [0.47, 0.33], [0.36, 0.445], [0.21, 0.46], [0.08, 0.375], [0, 0.275]],
    crown: [
      [0, 0.07, 0.286], [0, -0.1, 0.286], [0, -0.25, 0.198], [0.12, -0.02, 0.286], [0.12, -0.19, 0.207], [0.14, 0.18, 0.335], [0.21, 0.09, 0.335], [0.31, 0.1, 0.335],
      [0.35, 0.2, 0.335], [0.27, 0.28, 0.335], [0.18, 0.265, 0.335], [0.085, -0.335, 0.124], [0.22, -0.215, 0.149], [0.23, -0.05, 0.259], [0.335, -0.065, 0.196], [0.415, 0.085, 0.216],
      [0.42, 0.24, 0.222], [0.35, 0.35, 0.223], [0.235, 0.385, 0.221], [0.115, 0.31, 0.225], [0, 0.18, 0.236],
    ],
    faces: `
      10 11 13, 11 12 14, 11 14 13, 10 16 15, 10 13 16, 16 17 19, 17 18 19, 15 16 20, 16 19 20, 0 1 21, 0 21 12, 14 21 22, 12 21 14, 1 2 22, 1 22 21,
      13 23 16, 16 23 17, 22 24 23, 13 14 23, 14 22 23, 2 3 24, 2 24 22, 17 23 24, 3 4 25, 17 25 18, 17 24 25, 3 25 24, 4 5 26, 18 25 26, 4 26 25,
      5 6 27, 5 27 26, 18 27 19, 18 26 27, 7 29 28, 19 28 20, 6 7 28, 6 28 27, 19 27 28, 8 30 29, 15 29 30, 15 20 29, 20 28 29, 7 8 29, 10 15 30,
      8 9 30`,
  },
  small: {
    edge: [
      [0, -0.458], [0.125, -0.38], [0.24, -0.28], [0.345, -0.165], [0.43, -0.035], [0.485, 0.095], [0.5, 0.22], [0.465, 0.34], [0.39, 0.43], [0.29, 0.465], [0.185, 0.455], [0.095, 0.395],
      [0.035, 0.325], [0, 0.275],
    ],
    crown: [
      [0, 0.09, 0.282], [0, -0.03, 0.283], [0, -0.14, 0.252], [0, -0.25, 0.199], [0, -0.35, 0.133], [0, 0.18, 0.236], [0.15, 0.18, 0.335], [0.205, 0.095, 0.335],
      [0.285, 0.09, 0.335], [0.33, 0.165, 0.335], [0.285, 0.25, 0.335], [0.2, 0.26, 0.335], [0.07, -0.365, 0.11], [0.165, -0.285, 0.126], [0.265, -0.18, 0.15], [0.355, -0.065, 0.178],
      [0.415, 0.055, 0.201], [0.44, 0.175, 0.209], [0.425, 0.28, 0.205], [0.37, 0.365, 0.201], [0.29, 0.4, 0.204], [0.205, 0.39, 0.212], [0.13, 0.335, 0.221], [0.06, 0.265, 0.205],
      [0.085, 0.04, 0.3], [0.09, -0.09, 0.262], [0.1, -0.2, 0.208], [0.19, -0.14, 0.215], [0.17, -0.01, 0.288], [0.275, -0.035, 0.252], [0.355, 0.06, 0.266], [0.385, 0.18, 0.273],
      [0.355, 0.275, 0.276], [0.28, 0.325, 0.28], [0.195, 0.325, 0.269], [0.11, 0.24, 0.268],
    ],
    faces: `
      14 20 19, 21 22 23, 20 21 24, 21 23 24, 20 24 25, 0 1 26, 0 26 18, 17 18 26, 1 2 27, 1 27 26, 2 3 28, 2 28 27, 3 4 29, 3 29 28, 4 5 30,
      5 6 31, 5 31 30, 6 7 32, 6 32 31, 7 8 33, 7 33 32, 8 9 34, 8 34 33, 10 36 35, 9 10 35, 9 35 34, 11 37 36, 10 11 36, 12 13 37, 13 19 37,
      11 12 37, 14 15 38, 14 38 20, 20 38 21, 15 16 38, 16 39 38, 17 26 40, 26 27 40, 16 17 40, 16 40 39, 27 28 41, 27 41 40, 39 40 41, 21 38 42, 38 39 42,
      39 41 42, 28 29 43, 28 43 41, 22 42 43, 21 42 22, 41 43 42, 22 44 23, 29 30 44, 4 30 29, 29 44 43, 22 43 44, 31 32 45, 30 31 45, 30 45 44, 23 44 45,
      32 33 46, 23 46 24, 23 45 46, 32 46 45, 24 47 25, 34 35 47, 33 34 47, 33 47 46, 24 46 47, 35 36 48, 25 48 36, 25 47 48, 35 48 47, 19 20 49, 19 49 37,
      20 25 49, 25 36 49, 36 37 49`,
  },};
/** How high the widest line is above the back, and how much smaller the back is than that line,
 *  measured from a point in the middle of each half. */
const GIRDLE = 0.075;
const LEAN = 0.93;
const FROM: Pt = [0.2, 0.05];
/** The tip is taken off here: a small flat end instead of a prick. */
const TIP = -0.437;

/** The whole gem as one closed skin, `W` wide, its back on the plate. */
function gem(k: Kit, cut: Cut, W: number): Solid {
  const pos: number[] = [];
  const tri: number[] = [];
  const put = ([x, y, z]: V3) => pos.push(x * W, y * W, z * W) / 3 - 1;
  /** Corners of the right half and of its mirror: those in the middle belong to both. */
  const both = (pts: V3[]) => {
    const right = pts.map(put);
    return [right, pts.map(([x, y, z], i) => (x === 0 ? right[i]! : put([-x, y, z])))] as const;
  };
  const face = ([r, l]: readonly (readonly number[])[], a: number, b: number, c: number) => tri.push(r![a]!, r![b]!, r![c]!, l![a]!, l![c]!, l![b]!);
  const top = both([...cut.edge.map(([x, y]): V3 => [x, y, GIRDLE]), ...cut.crown]);
  for (const f of cut.faces.trim().split(/,\s+/)) face(top, ...(f.split(' ').map(Number) as V3));
  // The side leans in towards the back; the back is a fan round one point of each half.
  const n = cut.edge.length;
  const low = both([...foot(cut).map(([x, y]): V3 => [x, y, 0]), [...FROM, 0]]);
  const side = [0, 1].map((h) => [...low[h]!, ...top[h]!]);
  for (let i = 0; i + 1 < n; i++) {
    face(side, i, i + 1, n + 1 + i + 1);
    face(side, i, n + 1 + i + 1, n + 1 + i);
    face(low, i + 1, i, n);
  }
  face(low, 0, n - 1, n);
  const skin = solidFromMesh(k.wasm, { numProp: 3, vertProperties: Float32Array.from(pos), triVerts: Uint32Array.from(tri) });
  return k.solid(k.solid(skin).m.trimByPlane([0, 1, 0], TIP * W));
}
/** The right half of the outline of the back. */
const foot = (cut: Cut): Pt[] => cut.edge.map(([x, y]) => [x && FROM[0] + (x - FROM[0]) * LEAN, FROM[1] + (y - FROM[1]) * LEAN]);
/** A whole outline from its right half, `W` wide, without the tip. */
const outline = (k: Kit, half: Pt[], W: number) =>
  k.shape([...half, ...half.slice(1, -1).reverse().map(([x, y]): Pt => [-x, y])]).scale(W).and(k.rect(2 * W, 2 * W, 0, 0, W * (1 + TIP)));

/** The widest hole we drill so that a key ring can turn in it, mm. */
const WIDEST = 6.5;
/** A hole straight through the gem near its edge. The deeper the gem is there, the wider it has to be
 *  for the bow of a key ring to pass. Null where even the widest is not enough. */
function drilled(k: Kit, v: Values, heart: Solid, back: Section, spots: Record<string, Pt>): { ring: Ring; deep: number; bow: number } | null {
  for (let hole = Number(v.hole); ; ) {
    const { ring } = k.ring(back, { ...v, hole }, { spots, wall: 2 });
    if (ring?.kind !== 'hole') return null;
    const [x, y] = ring.at;
    const deep = heart.and(k.rod(0.2, [x, y, -1], [x, y, 99])).box().max[2] + 0.5;
    const bow = SPLIT - Math.sqrt(Math.max(0, SPLIT ** 2 - (deep / 2) ** 2));
    const need = bow + 2.2;
    if (need <= hole) return { ring, deep, bow };
    if (need > WIDEST) return null;
    hole = Math.min(WIDEST, need + 0.1);
  }
}

/** The key ring's hole cut from top to bottom, opened a little at the back. */
const bored = (k: Kit, s: Solid, { at: [x, y], r }: Ring, open: number) => s.sub(k.prism(k.circle(r, x, y), -1, 99), k.rod(r + open, [x, y, -0.001], [x, y, open], 48, r));

export const gift: Gift = {
  id: 'low-poly',
  group: 'keychains',
  name: 'Low-poly heart',
  line: 'A cut-gem heart',
  words: [BACK_WORD],
  settings: [
    { kind: 'shape', label: 'Flat faces', options: [{ id: 'big', label: 'Big' }, { id: 'medium', label: 'Medium' }, { id: 'small', label: 'Small' }] },
    { kind: 'size', key: 'size', label: 'Width', min: 30, max: 80 },
    { kind: 'font', size: true },
    { kind: 'ring', hole: [4, 8] },
    BACK_LOOK,
  ],
  slots: [{ key: 'heart', label: 'Heart' }, { key: 'text', label: 'Words' }],
  pair: 'classic',
  defaults: { shape: 'medium', size: 45, font: 'fredoka' },
  look: [0.4, -1.1, 1.6],
  tests: [
    ...['big', 'medium', 'small'].flatMap((shape): Values[] => [{ shape, ring: 'hole', back: 'I love you' }, { shape, spot: 'left', size: 60 }, { shape, spot: 'right', ring: 'hole', size: 60 }]),
    { back: 'Forever yours,\nLeo', backLook: 'color' },
    { back: 'Always yours\nMia' },
    { back: 'Mia', size: 30, ring: 'hole' },
    { back: 'Since 14.02.2024', size: 80, ring: 'hole', textSize: 150 },
    { size: 65 },
    { size: 65, ring: 'hole' },
    { size: 80, ring: 'hole', spot: 'left', slide: 6 },
  ],
  build(k, v) {
    const W = Number(v.size);
    const cut = CUTS[String(v.shape)] ?? CUTS.medium!;
    let heart = gem(k, cut, W);
    const back = outline(k, foot(cut), W);
    const spots: Record<string, Pt> = { left: [-0.25 * W, W], right: [0.25 * W, W] };
    let ring: Ring | null = null;
    let props: ReturnType<typeof keyRing> = [];
    let note: string | undefined;
    const hole = v.ring === 'hole' ? drilled(k, v, heart, back, spots) : null;
    if (hole) {
      ring = hole.ring;
      const { at: [x, y], out } = ring;
      heart = bored(k, heart, ring, 0.7);
      // In a deep hole the ring lies against the inner side, where its bow has the most room.
      props = keyRing(k, { ...ring, at: [x - out[0] * hole.bow * 0.5, y - out[1] * hole.bow * 0.5] }, hole.deep);
    } else if (v.ring !== 'none') {
      ring = k.ring(outline(k, cut.edge, W), { ...v, ring: 'tab' }, { spots }).ring!;
      const { at, r } = ring;
      // The tab grows straight up from the back. The heart leans out over its joints, so they close by
      // themselves, and it reaches so far in that nothing stays open behind it.
      const whole = k.eye(back, ...at, { hole: 2 * r, wall: WALL, flare: 2 + 0.02 * W }).fillHoles();
      const tab = whole.sub(back).simplify().grow(0.05 * W + 1).and(whole);
      const high = Math.min(4.4, Math.max(3, GIRDLE * W + 0.8));
      heart = bored(k, heart.add(k.plate(tab, 0, high, { top: { r: 0.7, kind: 'chamfer' } })), ring, FOOT);
      props = keyRing(k, ring, high);
      if (v.ring === 'hole') note = 'Too thick for a hole here, so it has a tab';
    }
    const model = {
      pieces: [{ id: 'heart', name: 'Low-poly heart', bodies: [{ slot: 'heart', name: 'Heart', solid: heart, crease: 1.5 }] }],
      props,
      note,
    };
    const room = k.clear(back.grow(-1.6), ring, hole ? 2 : 1.4);
    return onBack(k, v, model, [room], { slot: 'text', max: Math.max(6, 0.16 * W), size: k.how(v).size });
  },
};
