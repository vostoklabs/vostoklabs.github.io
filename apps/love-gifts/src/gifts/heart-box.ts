// A deep heart box. Its lid is a thick, soft slab with a scalloped edge, like the lace round a
// box of chocolates, or a plain one round as a cushion.
import type { Gift } from '../gift';
import { along } from '../engines/along';
import { FLOOR, insideOf, LID, lidOn, shown, sweets, tub } from '../engines/heart-lid';
import type { Kit } from '../kit/kit';
import type { Section } from '../kit/section';
import type { Solid } from '../kit/solid';

/** The soft top edge of the lid. */
const EDGE = { wavy: 2.4, plain: 5 };
/** Scallops round the lid: an even number puts one on the point and one in the dip. */
const SCALLOPS = 34;
/** From the edge of the lid in to its border line; with an ornament round the words that is closer, so
 *  that the words keep their size. */
const RIM = { wavy: [2.4, 0.4], plain: [EDGE.plain + 0.6, EDGE.plain - 0.5] };
/** What goes round the words on the lid: how large, share of the width, and how many. Hearts and dots are
 *  strung on the line, an odd number of them: one on the point, a gap in the dip. Stripes stand side by side
 *  within it. */
const ROUND: Record<string, { size: number; n: number }> = { hearts: { size: 0.095, n: 15 }, dots: { size: 0.05, n: 31 }, stripes: { size: 0.042, n: 60 } };
/** From the ornament to the words. */
const AIR = 2;

/** On the lid and on the box alike, each on its own. */
const ORNAMENTS = [{ id: 'none', label: 'None' }, { id: 'hearts', label: 'Hearts' }, { id: 'dots', label: 'Dots' }, { id: 'stripes', label: 'Stripes' }];

export const gift: Gift = {
  id: 'heart-box',
  group: 'boxes',
  name: 'Heart box',
  line: 'Name on top, treats inside',
  words: [
    { key: 'name', label: 'On the lid', sample: 'Mia', max: 12, role: 'them' },
    { key: 'inside', label: 'Inside', sample: 'With all\nmy love', max: 24, kind: 'lines', rows: 2, help: 'They find it when the box is empty.' },
  ],
  settings: [
    { kind: 'pick', key: 'edge', label: 'Edge', in: 'shape', pictures: true, options: [{ id: 'wavy', label: 'Wavy' }, { id: 'plain', label: 'Plain' }] },
    { kind: 'switch', key: 'border', label: 'Border', in: 'shape' },
    { kind: 'size', key: 'size', label: 'Width', min: 70, max: 140 },
    { kind: 'size', key: 'height', label: 'Height', min: 25, max: 60 },
    { kind: 'font', size: true, turn: true },
    { kind: 'symbol', size: true, turn: true },
    { kind: 'pattern', key: 'lidPattern', label: 'Lid', options: ORNAMENTS, look: [0, -0.001, 1], near: 3.3, at: [0.5, 0.797] },
    { kind: 'pattern', key: 'boxPattern', label: 'Box', options: ORNAMENTS, look: [-0.7, -1, 0.14], near: 2.15, at: [0.635, 0.54] },
    { kind: 'fit' },
  ],
  slots: [{ key: 'box', label: 'Box' }, { key: 'lid', label: 'Lid' }],
  pair: 'classic',
  defaults: { border: true, size: 90, height: 32, font: 'pacifico', symbol: 'none', lidPattern: 'none', boxPattern: 'none' },
  views: [{ id: 'closed', label: 'Closed' }, { id: 'open', label: 'Open' }],
  look: [-0.3, -1.1, 1],
  // The ribs of the lid bite into the wall.
  limits: { press: 1.5 },
  tests: [
    { lidPattern: 'hearts', boxPattern: 'stripes', name: 'Christopher' }, { lidPattern: 'hearts', boxPattern: 'dots', name: '' }, { lidPattern: 'stripes', boxPattern: 'hearts', name: 'Anna Maria', size: 140, height: 60 },
    { lidPattern: 'dots', boxPattern: 'dots', size: 70, height: 60 }, { lidPattern: 'hearts', boxPattern: 'hearts', size: 70, height: 25 }, { lidPattern: 'stripes', boxPattern: 'stripes', size: 70, height: 25, fit: 'loose' }, { size: 140, height: 25, fit: 'tight' },
    { edge: 'plain', lidPattern: 'hearts', boxPattern: 'dots', symbol: 'paw' }, { edge: 'plain', boxPattern: 'hearts', size: 70, name: 'Christopher', symbol: 'heart' }, { name: '', symbol: 'heart', lidPattern: 'stripes' }, { lidPattern: 'stripes', textTurn: -35 }, { inside: 'You ate them\nall by yourself', size: 70 },
  ],
  build(k, v) {
    const wavy = v.edge !== 'plain';
    const [onLid, onBox] = [String(v.lidPattern), String(v.boxPattern)];
    const how = k.how(v);
    /** The pattern goes round the words, whole and even; with no words it fills the lid. */
    const round = k.has(v.name) || k.mark(v, 9) ? ROUND[onLid] : undefined;
    const stripes = onLid === 'stripes';
    const drawn = k.grow(Number(v.size), 140, (W) => {
      const bump = wavy ? W * 0.053 : 0;
      const over = k.heart(W - bump, { tip: 0.075 });
      const deep = W * (round?.size ?? 0);
      const edge = over.grow(-bump * 0.5 - RIM[wavy ? 'wavy' : 'plain'][round ? 1 : 0]!);
      const line = round && !stripes ? edge.grow(0.6 - deep / 2) : edge;
      const one = stripes ? k.rect(W * 0.0175, deep, W) : onLid === 'dots' ? k.circle(deep / 2) : k.heart(deep, { tip: 0.09 });
      // A stripe points inward, straight up from the point and down from the dip.
      const set = round ? along(line.grow(stripes ? (v.border ? -2.2 : 0) - deep / 2 : -0.6), round.n).map(({ x, y, out }) => (stripes && Math.abs(x) > 1 ? one.turn(out + 90) : one).move(x, y)) : [];
      // The words may reach in between two hearts.
      const room = round ? line.grow(-1.2 - AIR).sub(k.union(...set).grow(AIR)) : line.grow(v.border ? -4.2 : -2);
      // The symbol goes under the name, as low as it must and as high as it may.
      const symbol = k.mark(v, W * (k.has(v.name) ? 0.16 : 0.4));
      const s = symbol?.box();
      let low = -Infinity;
      if (symbol && s) for (low = room.box().y0 + s.h / 2; low < 0 && !room.holds(symbol.move(0, low), 0.05); ) low += 0.5;
      const gap = W * 0.04;
      const above = s ? room.and(k.rect(W * 3, W * 3, 0, 0, low + s.h / 2 + gap + W * 1.5)) : room;
      const name = k.has(v.name) ? k.words(String(v.name), String(v.font), above, { y0: W * 0.02, y1: W * 0.09, lines: 2, max: W * 0.3, ...how }) : null;
      const note = k.has(v.inside) ? k.words(String(v.inside), String(v.font), insideOf(over).grow(-4.5), { y0: W * 0.12, y1: W * 0.04, lines: 2, max: W * 0.078, leading: 1.6 }) : null;
      if ((k.has(v.name) && !name) || (k.has(v.inside) && !note)) return null;
      const alone = symbol && !name ? k.fitIn(symbol, room, W * 0.09, -W * 0.03, 1, 0.2) : null;
      const mark = symbol && s && (name ? symbol.move(0, Math.max(low, name.shape.box().y0 - gap - s.h / 2)) : alone && symbol.scale(alone.k).move(0, alone.y));
      return { W, bump, over, line, set, room, note, ink: [name?.shape, mark].filter((x): x is Section => !!x) };
    });
    if (!drawn) return { pieces: [], problems: ['These words are too long here. Shorten them or pick a narrower font.'] };
    const { W, bump, over, line, set, room, note, ink } = drawn.made;
    const ribs = (wall: Section) => wall.add(...along(wall, SCALLOPS * 2).map(({ x, y }) => k.circle(1.25, x, y, 14))).roundIn(0.35);
    const t = tub(k, over, Number(v.height), FLOOR, onBox === 'stripes' ? ribs : undefined);

    // Circles that sit half on the edge: `bump` round, their tops on the full width.
    const core = over.grow(-bump / 2);
    const top = wavy ? core.add(...along(core, SCALLOPS).map(({ x, y }) => k.circle(bump, x, y, 32))).roundIn(bump * 0.2) : over;
    const box = onBox === 'hearts' || onBox === 'dots' ? t.solid.add(relief(k, t.outer, onBox, 3, t.under - 0.6)) : t.solid;
    const raised = k.union(...(v.border ? [k.frame(line, 0, 1.2)] : []), ...set, ...ink);
    const stands = [k.plate(raised, LID, k.raise, { top: 0.25 })];
    if (onLid !== 'none' && !round) stands.push(...fill(k, onLid, room.grow(1), W));

    const dx = W + 6;
    return {
      pieces: [
        {
          id: 'box',
          name: 'Box',
          bodies: [
            { slot: 'box', name: 'Box', solid: box },
            { slot: 'lid', name: 'Words inside', solid: k.plate(note?.shape ?? k.none(), FLOOR, k.raise, { top: 0.25 }) },
          ],
        },
        {
          id: 'lid',
          name: 'Lid',
          bodies: [
            { slot: 'lid', name: 'Lid', solid: lidOn(k, t, top, wavy ? EDGE.wavy : EDGE.plain, v.fit).move(dx) },
            { slot: 'box', name: 'Name', solid: k.join(...stands).move(dx) },
          ],
          show: shown(dx, top, t),
        },
      ],
      props: sweets(k, t, note?.shape ?? null),
      size: `${Math.round(W)} mm wide, ${Number(v.height)} mm high`,
      note: 'Keep candy in its wrapper',
    };
  },
};

/** The pattern over a lid without words: whole hearts and dots only, on a staggered grid, or stripes from
 *  edge to edge; the same left and right. */
function fill(k: Kit, pattern: string, room: Section, W: number): Solid[] {
  const b = room.box();
  const raised = (s: Section) => k.plate(s, LID, k.raise, { top: 0.25 });
  if (pattern === 'stripes') {
    const all = Array.from({ length: 41 }, (_, i) => k.rect(1.5, b.h * 1.2, 0, (i - 20) * 5, b.cy));
    return k.union(...all).and(room).roundOut(0.7).islands().filter((s) => s.box().h > 9).map(raised);
  }
  // As large as they are round a name.
  const size = W * ROUND[pattern]!.size;
  const [one, dx, dy] = pattern === 'dots' ? [k.circle(size / 2, 0, 0, 28), size * 2.6, size * 1.3] : [k.heart(size, { tip: 0.09 }), size * 1.6, size * 0.8];
  const solid = raised(one);
  const around = k.hull(one).simplify(0.05);
  // The first one as far down in the point as it goes.
  let low = b.y0;
  while (low < b.y1 && !room.holds(around.move(0, low), 0.01)) low += 0.25;
  const at: Solid[] = [];
  for (let j = 0; j <= 40; j++) for (let i = -10; i <= 10; i++) {
    const [x, y] = [(i + (j % 2 ? 0.5 : 0)) * dx, low + j * dy];
    if (y < b.y1 && Math.abs(x) < b.x1 && room.holds(around.move(x, y), 0.01)) at.push(solid.move(x, y));
  }
  return at;
}

/** Soft hearts or dots standing out of the wall, one row right over another between two heights. An even
 *  number, so that the point and the dip are each in the middle of a gap like any other: nothing flat has
 *  to lie round a corner. */
function relief(k: Kit, wall: Section, pattern: string, z0: number, z1: number): Solid {
  const hearts = pattern === 'hearts';
  // How large they are, share of the width, and how far from one to the next, in sizes.
  const [share, step] = hearts ? [0.135, 1.5] : [0.052, 1.65];
  const suits = wall.box().w * share * step;
  // As far apart one way as the other: smaller, and more of them, where the wall is low.
  const rows = Math.max(1, Math.round((z1 - z0) / suits));
  const pitch = Math.min(suits * 1.1, (z1 - z0) / rows);
  const size = pitch / step;
  const [deep, high] = [1.8, 1.3];
  // Counted a little way out of the wall: counted on it, flat shapes stand too far apart over the point and too
  // close in the dip, the larger the more.
  const out = size * 0.09;
  const face = wall.grow(out);
  const n = 2 * Math.round(lengthOf(face) / pitch / 2);
  const flat = hearts ? k.heart(size, { tip: 0.09 }) : k.circle(size / 2, 0, 0, 28);
  const stamp = k.plate(flat, -deep, deep + high, { top: 1.2 }).turn(90, 0, 0).move(0, out);
  const row = along(face, 2 * n).filter((_, i) => i % 2).map((p) => stamp.turn(0, 0, p.out + 90).move(p.x, p.y));
  return k.join(...Array.from({ length: rows }, (_, r) => row.map((s) => s.move(0, 0, z0 + ((r + 0.5) * (z1 - z0)) / rows))).flat());
}

/** How far it is round the outside of a shape. */
const lengthOf = (s: Section) => Math.max(...s.rings().map((r) => r.reduce((sum, p, i) => sum + Math.hypot(p[0] - r.at(i - 1)![0], p[1] - r.at(i - 1)![1]), 0)));
