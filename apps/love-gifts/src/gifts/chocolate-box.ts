// The wide heart of a box of chocolates: low, a ribbon with a bow over its lid, and a tray with a cup
// for each chocolate.
import { extrude } from '@vostok/manifold';
import type { Gift, Prop } from '../gift';
import { insideOf, LID, lidOn, packed, shown, sweets, tub } from '../engines/heart-lid';
import { along } from '../engines/along';
import type { Kit } from '../kit/kit';
import { GOLD } from '../kit/props';
import type { Pt, Section } from '../kit/section';
import type { Solid, V3 } from '../kit/solid';

const FLOOR = 1.6;
/** The soft top edge of the lid. */
const EDGE = 3.4;
/** The tray, a cup for each chocolate and no floor of its own, for it would only be more plastic on the floor
 *  of the box: air to the wall, and how much of a chocolate stands in its cup, so that none rolls out. */
const AIR = 0.3;
const DEEP = 0.28;
/** How far the foot of the tray is cut back, in and up, for the round corner of the box. */
const FOOT = 3;
/** Room round a chocolate in its cup, the least wall between two cups and beside one, and the fewest that look
 *  like a gift. */
const PLAY = 0.8;
const BETWEEN = 1.2;
const FEWEST = 5;
/** How the ribbon runs across the lid, degrees. */
const LEAN = 38;

export const gift: Gift = {
  id: 'chocolate-box',
  group: 'boxes',
  name: 'Chocolate box',
  line: 'A cup for each chocolate',
  words: [{ key: 'name', label: 'On the lid', sample: '{them|Mia}', max: 24 }],
  settings: [
    { kind: 'switch', key: 'bow', label: 'Ribbon', in: 'shape' },
    { kind: 'switch', key: 'tray', label: 'Tray', in: 'shape' },
    { kind: 'slide', key: 'choc', label: 'Chocolate size', in: 'shape', min: 22, max: 40, help: 'Measure across the wrapper.', when: (v) => !!v.tray },
    { kind: 'size', key: 'size', label: 'Width', min: 110, max: 166 },
    { kind: 'font', size: true },
    { kind: 'fit' },
  ],
  slots: [{ key: 'lid', label: 'Lid' }, { key: 'box', label: 'Box' }],
  pair: 'blush',
  defaults: { bow: true, tray: true, choc: 32, size: 160, font: 'pacifico' },
  views: [{ id: 'closed', label: 'Closed' }, { id: 'open', label: 'Open' }],
  look: [-0.27, -1.1, 1.65],
  // The ribs of the lid bite into the wall.
  limits: { press: 1.5 },
  tests: [
    { name: '' }, { name: '', bow: false }, { bow: false, name: 'My favorite person' }, { tray: false }, { size: 110, choc: 40, fit: 'tight' },
    { size: 110, choc: 22 }, { size: 166, choc: 22, fit: 'loose' }, { size: 110, name: 'Christopher Alexander' }, { size: 166, choc: 40, tray: false },
  ],
  build(k, v) {
    const d = v.tray ? Number(v.choc) : 30;
    /** The box had to grow for its chocolates. */
    let few = false;
    const drawn = k.grow(Number(v.size), 166, (W) => {
      const over = k.heart(W, { tall: 0.9, tip: 0.075 });
      const face = over.grow(-EDGE);
      // Over the left lobe, and the words have the rest of the heart. Without words the ribbon goes over all of it.
      const b = face.box();
      const named = k.has(v.name);
      const at: Pt = named ? [b.x0 + b.w * 0.225, b.y0 + b.h * 0.74] : [0, W * 0.03];
      const band = v.bow ? k.rect(W * 3, W * (named ? 0.1 : 0.12)).turn(LEAN).move(...at).and(face) : k.none();
      const tied = v.bow ? bow(k, W * (named ? 0.33 : 0.44)) : null;
      const free = face.grow(-4).sub(band.grow(W * 0.025), ...(tied ? [tied.flat.turn(LEAN).move(...at).grow(W * 0.02)] : []));
      const room = free.islands().reduce((a, q) => (q.area() > a.area() ? q : a), free);
      const words = named ? k.words(String(v.name), String(v.font), room, { x: v.bow ? W * 0.06 : 0, y0: W * 0.05, y1: -W * 0.1, lines: 2, max: W * 0.23, size: k.how(v).size }) : null;
      if (named && !words) return null;
      const flat = insideOf(over).grow(-AIR);
      const cups = v.tray ? cupsIn(k, flat.grow(-BETWEEN - (d + PLAY) / 2), d + PLAY + BETWEEN) : [];
      few ||= !!v.tray && cups.length < FEWEST;
      return v.tray && cups.length < FEWEST ? null : { W, over, band, at, tied, words, flat, cups };
    });
    if (!drawn) return { pieces: [], problems: ['These words are too long here. Shorten them or pick a narrower font.'] };
    const { W, over, band, at, tied, words, flat, cups } = drawn.made;

    // From the floor: the tray, the chocolate, a little air, and the lid, which reaches into the box.
    const closed = Math.round(FLOOR + d + 1.6 + LID);
    const t = tub(k, over, closed, FLOOR, (wall) => pleats(k, wall));
    const deep = Math.round((d * DEEP) / 0.2) * 0.2;
    // A cup comes in at its foot, as the tray does: the wall beside it stays as thick.
    const foot = { bottom: { r: FOOT, h: FOOT } };
    const cup = k.plate(pleated(k, (d + PLAY) / 2, 0.35), 0, deep + 1, foot).add(k.prism(k.circle((d + PLAY) / 2 - FOOT - 0.4), -1, 2));
    const tray = k.plate(flat, 0, deep, { top: 0.4, ...foot }).sub(...cups.map(([x, y]) => cup.move(x, y)));
    const ink = k.join(k.plate(words ? band.add(words.shape) : band, LID, k.raise, { top: 0.25 }), ...(tied ? [tied.solid().turn(0, 0, LEAN).move(...at, LID)] : []));

    const dx = W + 6;
    const inBox = { move: [dx, 0, FLOOR] as V3 };
    return {
      pieces: [
        { id: 'box', name: 'Box', bodies: [{ slot: 'box', name: 'Box', solid: t.solid }] },
        {
          id: 'lid',
          name: 'Lid',
          bodies: [
            { slot: 'lid', name: 'Lid', solid: lidOn(k, t, over, EDGE, v.fit).move(dx) },
            { slot: 'box', name: 'Ribbon', solid: ink.move(dx) },
          ],
          show: shown(dx, over, t),
        },
        ...(v.tray ? [{ id: 'tray', name: 'Tray', bodies: [{ slot: 'box', name: 'Tray', solid: tray.move(-dx) }], show: { closed: inBox, open: inBox } }] : []),
      ],
      props: v.tray ? chocolates(k, cups, d, FLOOR) : sweets(k, t, null),
      size: `${Math.round(W)} mm wide, ${Math.round(ink.empty() ? closed : closed - LID + ink.box().max[2])} mm high`,
      note: v.tray ? `${few ? `Made ${Math.round(W)} mm wide to hold` : 'Holds'} ${cups.length}, keep them wrapped` : 'Keep candy in its wrapper',
    };
  },
};

/** As many cups `pitch` apart as the heart holds, their middles in `room`: the same left and right, and pushed
 *  apart until they fill it evenly, down to its point. */
function cupsIn(k: Kit, room: Section, pitch: number): Pt[] {
  const free = room.simplify(0.1);
  const edge = free.rings()[0]!;
  const b = free.box();
  const down = free.and(k.rect(0.1, b.h * 3)).box();
  /** The place itself when it is in the room, else the nearest on its edge. */
  const kept = ([x, y]: Pt): Pt => {
    let [is, near, at] = [false, Infinity, [x, y] as Pt];
    for (let i = 0, j = edge.length - 1; i < edge.length; j = i++) {
      const [[ax, ay], [bx, by]] = [edge[j]!, edge[i]!];
      const [dx, dy] = [bx - ax, by - ay];
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      const far = Math.hypot(ax + t * dx - x, ay + t * dy - y);
      if (far < near) [near, at] = [far, [ax + t * dx, ay + t * dy]];
      if (ay > y !== by > y && x < (dx * (y - ay)) / dy + ax) is = !is;
    }
    return is ? [x, y] : at;
  };
  /** `n` of them, `m` down the middle and the others in pairs, and the least distance they came to. */
  const settle = (n: number, m: number, from: number): { gap: number; at: Pt[] } => {
    const part = (i: number, q: number) => (((i + from) * q) % 1) * 0.9 + 0.05;
    const own = Array.from({ length: (n + m) / 2 }, (_, i): Pt => (i < m ? [0, down.y0 + (down.h * (i + 0.2)) / m] : [b.x1 * part(i, 0.618), b.y0 + b.h * part(i, 0.414)]));
    let best = { gap: 0, at: [] as Pt[] };
    for (let s = 0; s < 150; s++) {
      const all = own.flatMap(([x, y], i): Pt[] => (i < m ? [[x, y]] : [[x, y], [-x, y]]));
      const reach = pitch * Math.max(1, 1.4 - s / 250);
      let gap = Infinity;
      own.forEach((p, i) => {
        const me = i < m ? i : 2 * i - m;
        let [x, y] = p;
        all.forEach((q, j) => {
          if (j === me) return;
          const far = Math.hypot(p[0] - q[0], p[1] - q[1]) || 0.01;
          gap = Math.min(gap, far);
          const by = Math.max(0, reach / far - 1) * 0.4;
          x += (p[0] - q[0]) * by;
          y += (p[1] - q[1]) * by;
        });
        own[i] = i < m ? [0, Math.max(down.y0, Math.min(down.y1, y))] : kept([Math.max(0, x), y]);
      });
      if (s && gap > best.gap) best = { gap, at: all };
    }
    return best;
  };
  const best = (n: number, enough: number) => {
    let top = { gap: 0, at: [] as Pt[] };
    for (let m = n % 2; m <= 3; m += 2) for (const from of [1, 6, 11]) {
      const made = top.gap < enough ? settle(n, m, from) : top;
      if (made.gap > top.gap) top = made;
    }
    return top;
  };
  const rows = packed(room, pitch);
  let n = Math.max(3, rows.length);
  while (best(n + 1, pitch).gap >= pitch) n++;
  const even = best(n, Infinity);
  return even.gap >= pitch ? even.at : rows;
}

/** A circle with the fine folds of a paper cup. */
function pleated(k: Kit, r: number, fold: number): Section {
  const n = Math.round(r * 2.2);
  return k.shape([Array.from({ length: n * 6 }, (_, i): Pt => {
    const a = (i * Math.PI) / (n * 3);
    const q = r - fold + fold * Math.cos(a * n);
    return [q * Math.cos(a), q * Math.sin(a)];
  })]);
}

/** The same folds all round a wall, pressed into it so it keeps its size. */
function pleats(k: Kit, wall: Section): Section {
  const fold = k.circle(1).scale(0.5, 1.1);
  return wall.sub(...along(wall, Math.round(wall.box().w * 0.72)).map(({ x, y, out }) => fold.turn(out).move(x, y))).roundOut(0.7).roundIn(0.3);
}

/** A bow `w` wide, full and soft, flat underneath: two loops with folds that run out from the knot, and two
 *  tails. */
function bow(k: Kit, w: number): { flat: Section; solid: () => Solid } {
  const loop = k.curve([0.03, 0.05], [
    [[0.14, 0.2], [0.36, 0.33], [0.47, 0.21]],
    [[0.53, 0.13], [0.53, -0.1], [0.47, -0.17]],
    [[0.36, -0.28], [0.14, -0.17], [0.03, -0.05]],
  ]).scale(w).roundOut(0.8);
  const tail = k.shape([[-0.055, 0], [0.055, 0], [0.075, -0.46], [0, -0.39], [-0.075, -0.46]]).scale(w).roundOut(0.5);
  const tails = tail.turn(-34).add(tail.turn(34));
  const knot = k.rect(w * 0.17, w * 0.2, w * 0.06);
  const folds = (x: number, y: number, u: number) => u * 0.9 * Math.cos(Math.atan2(y, x) * 13) * Math.max(0, 1 - Math.hypot(x, y) / (w * 0.42));
  return {
    flat: k.union(loop, loop.flipX(), tails, knot),
    solid() {
      const right = k.puff(loop, 0, w * 0.13, { roundness: 1.8, wall: 0.8, relief: folds, step: 0.75 });
      return k.join(right, right.flip([1, 0, 0]), k.plate(tails, 0, 1.6, { top: 0.4 }), k.puff(knot, 0, w * 0.155, { roundness: 2.4, wall: 1.2 }));
    },
  };
}

/** Chocolates in gold paper, each in its brown cup, for the picture only. */
function chocolates(k: Kit, at: Pt[], d: number, z: number): Prop[] {
  const r = d / 2;
  const ball = k.ball(r * 0.94, [0, 0, r], 40);
  const cup = k.solid(extrude(k.wasm, pleated(k, r * 0.9, 0.6).cs, r * 1.06, 0, 0, [1.12, 1.12])).sub(k.ball(r * 0.97, [0, 0, r], 40), k.prism(k.circle(r * 0.9), r * 0.6, d));
  return at.flatMap(([x, y], n): Prop[] => [
    { solid: ball.move(x, y, z), colour: n % 3 === 1 ? '#c77f6d' : GOLD, finish: 'metal', views: ['open'] },
    { solid: cup.move(x, y, z), colour: '#5b3527', views: ['open'] },
  ]);
}
