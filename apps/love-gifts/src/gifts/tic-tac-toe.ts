// A game for two in its own box: the board is the lid, and under it the pieces lie in two rooms, a
// room for each player. While one plays, the tenth piece sits between the two names.
import type { Gift, Piece, Pose, Poses } from '../gift';
import type { Kit } from '../kit/kit';
import type { Pt, Section } from '../kit/section';
import type { Solid } from '../kit/solid';

/** The board: how thick, and how deep its squares are. Lines, names and the middle of a cross
 *  all begin at the top of the board, so board and crosses change colour at one height. */
const BOARD = 6;
const WELL = 2;
/** How high a piece stands. */
const TALL = 7;
/** The box: the air round the board, the wall round that, how far the board rests on its ledge,
 *  the floor, and where the board lies. */
const AIR = 0.3;
const WALL = 2.4;
const LEDGE = 2;
const FLOOR = 1.2;
const REST = FLOOR + TALL + 0.8;
/** The wall between the two rooms. */
const MIDDLE = 1.6;

export const gift: Gift = {
  id: 'tic-tac-toe',
  group: 'games',
  name: 'Tic-tac-toe',
  line: 'Hearts play against kisses',
  words: [
    { key: 'you', label: 'Your name', sample: 'Leo', max: 12, role: 'you' },
    { key: 'them', label: 'Their name', sample: 'Mia', max: 12, role: 'them' },
  ],
  settings: [
    { kind: 'pick', key: 'box', label: 'Board', in: 'shape', pictures: true, options: [{ id: 'box', label: 'With box' }, { id: 'board', label: 'Board only' }] },
    { kind: 'size', key: 'size', label: 'Width', min: 70, max: 120 },
    { kind: 'font', size: true },
    { kind: 'symbol', always: true, solid: true },
  ],
  slots: [{ key: 'board', label: 'Board' }, { key: 'hearts', label: 'Hearts' }],
  pair: 'snow',
  defaults: { size: 90, font: 'fredoka', box: 'box', symbol: 'heart' },
  views: [{ id: 'play', label: 'Playing' }, { id: 'open', label: 'Open' }, { id: 'closed', label: 'Closed' }],
  tests: [{ you: 'Alexandra', them: 'Christopher', size: 70 }, { you: 'Leo', them: '' }, { you: 'Al', them: 'Maximilian', font: 'pacifico', size: 120 }, { you: 'WWWWMMMMWWWW', them: 'Christopher-', font: 'archivo-black' }, { symbol: 'paw', size: 70 }, { symbol: 'star', size: 120 }, { symbol: 'infinity', textSize: 150 }],
  look: [-0.28, -1.1, 1.75],
  build(k, v) {
    const face = String(v.font);
    const drawn = k.grow(Number(v.size), 120, (W) => {
      const edge = W * 0.05;
      const step = (W - 2 * edge) / 3;
      const piece = step * 0.74;
      const heart = token(k, v, piece);
      const names = nameplate(k, [String(v.you), String(v.them)], face, W - 2 * edge - 4, step, heart.flat.box().w, k.how(v).size, (size) => k.mark(v, size)!);
      return names && { W, edge, step, piece, heart, names };
    });
    if (!drawn) return { pieces: [], problems: ['These names are too long here. Shorten them or pick a narrower font.'] };
    const { W, edge, step, piece, heart, names } = drawn.made;
    const { strip } = names;
    const H = W + strip;
    // The middle of a square, counted from the top left; the squares sit above the names.
    const square = (c: number, r: number): Pt => [(c - 1) * step, strip / 2 + (1 - r) * step];
    const low = -H / 2 + edge * 0.75 + strip / 2;
    const nook: Pt | null = names.heart === null ? null : [names.heart, low];

    const outline = k.rect(W, H, W * 0.09);
    const wells = k.union(...[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => k.rect(step - 4.4, step - 4.4, step * 0.16, ...square(c, r)))));
    const holes = nook ? wells.add(heart.flat.fillHoles().grow(0.5).move(...nook)) : wells;
    const board = k.plate(outline, 0, BOARD, { top: { r: 1.6, h: 1.6 }, bottom: 0.4 }).sub(k.prism(holes, BOARD - WELL, 3));
    const bar = (w: number, h: number, x: number, y: number) => k.rect(w, h, 1, x, y);
    const mid = strip / 2;
    const reach = 3 * step - 2;
    const lines = k.union(...[-0.5, 0.5].flatMap((s) => [bar(2, reach, s * step, mid), bar(reach, 2, 0, mid + s * step)]));
    const art = k.union(lines, ...names.words.map((n) => n.move(0, low)));

    const arm = k.rect(piece * 1.16, piece * 0.38, piece * 0.12);
    const cross = arm.turn(45).add(arm.turn(-45)).roundIn(piece * 0.07).fit(piece, piece);
    const crossSolid = k.plate(cross, 0, BOARD, { top: 0.6, bottom: 0.4 });
    const coreSolid = k.plate(k.frame(cross, 1, 1.6), BOARD, k.raise, { top: 0.3 });

    // On the plate: the board with the crosses beside it, the box with the hearts beside that.
    const boxed = v.box !== 'board';
    const gap = piece + 4;
    const boxAt = -W - 2 * (AIR + WALL) - 6;
    const pieces: Piece[] = [{
      id: 'board',
      name: 'Board',
      bodies: [{ slot: 'board', name: 'Board', solid: board }, { slot: 'hearts', name: 'Lines and names', solid: k.plate(art, BOARD, k.raise, { top: 0.25 }) }],
      // Open, it stands up behind the box, seen from the front.
      ...(boxed && { show: { play: { move: [0, 0, REST] }, closed: { move: [0, 0, REST] }, open: { about: [0, -H / 2, 0], turn: [58, 0, 0], move: [0, H + AIR + WALL + 8, 4] } } }),
    }];
    if (boxed) {
      const home: Pose = { move: [-boxAt, 0, 0] };
      pieces.push({ id: 'box', name: 'Box', bodies: [{ slot: 'hearts', name: 'Box', solid: box(k, outline, W, H).move(boxAt) }], show: { play: home, closed: home, open: home } });
    }
    const room = { w: (W - 2 * LEDGE - MIDDLE) / 2, h: H - 2 * LEDGE };
    // A game going on: where each piece is, and those not played yet lie beside the board.
    const game: { at: Pt; turn?: number }[][] = [
      [{ at: square(0, 0) }, { at: square(1, 1) }, { at: square(2, 2) }, { at: square(2, 1) }, nook ? { at: nook } : { at: [W / 2 + piece * 0.92, H * 0.13], turn: 8 }],
      [{ at: square(2, 0) }, { at: square(0, 1) }, { at: square(1, 2) }, { at: [W / 2 + piece * 0.95, -H * 0.1], turn: 20 }, { at: [W / 2 + piece * 0.87, -H * 0.33], turn: -9 }],
    ];
    game.forEach((set, kind) => set.forEach((g, i) => {
      const [x, y] = [(kind ? W / 2 : boxed ? boxAt - W / 2 - AIR - WALL : W / 2 + gap) + (kind || !boxed ? 1 : -1) * (gap / 2 + 3), (2 - i) * gap];
      const played = g.turn === undefined;
      const show: Poses = { play: { about: [x, y, 0], turn: [0, 0, g.turn ?? 0], move: [g.at[0] - x, g.at[1] - y, played ? (boxed ? REST : 0) + BOARD - WELL : 0] } };
      if (boxed) {
        // In its room, one under the other, to the left and to the right.
        const [dx, dy] = [(room.w - piece) / 2 - 1.5, (room.h - piece) / 2 - 2];
        const spot: Pt = [i % 2 ? dx : -dx, dy * (1 - i / 2)];
        const inside: Pose = { move: [(kind ? 1 : -1) * (room.w + MIDDLE) / 2 + spot[0] - x, spot[1] - y, FLOOR] };
        Object.assign(show, { open: inside, closed: inside });
      }
      const put = (s: Solid) => s.move(x, y);
      pieces.push(kind
        ? { id: `cross-${i + 1}`, name: `Cross ${i + 1}`, bodies: [{ slot: 'board', name: 'Cross', solid: put(crossSolid) }, { slot: 'hearts', name: 'Middle', solid: put(coreSolid) }], show }
        : { id: `heart-${i + 1}`, name: `Heart ${i + 1}`, bodies: [{ slot: 'hearts', name: 'Heart', solid: put(heart.solid) }], show });
    }));
    const [w, h, high] = boxed ? [W + 2 * (AIR + WALL), H + 2 * (AIR + WALL), REST] : [W, H, 0];
    return { pieces, size: `${Math.round(w)} × ${Math.round(h)} × ${Math.round(high + BOARD + k.raise)} mm`, note: boxed ? 'Board, box and 10 pieces' : 'Board and 10 pieces' };
  },
};

/** The piece one player has: the symbol, thick and soft. One of several parts stands on a plate that
 *  holds them together. */
function token(k: Kit, v: Gift['defaults'], size: number): { flat: Section; solid: Solid } {
  const one = k.mark(v, size)!;
  if (one.islands().length === 1) return { flat: one, solid: k.plate(one, 0, TALL, { top: { r: 2.2, h: 1.8 }, bottom: 0.4 }) };
  const small = k.mark(v, size - 3)!;
  const flat = k.backer(small, 1.5);
  return { flat, solid: k.plate(flat, 0, TALL - 2, { top: 0.6, bottom: 0.4 }).add(k.plate(small, TALL - 2.2, 2.2, { top: 1 })) };
}

/** The box: the board drops in until it lies on the ledge, its top level with the rim. In the middle of
 *  both long sides the wall is open for a finger, to a little under the board. */
function box(k: Kit, board: Section, W: number, H: number): Solid {
  const outer = board.grow(AIR + WALL);
  const rooms = board.grow(-LEDGE).sub(k.rect(MIDDLE, H * 2)).roundOut(2);
  const low = k.plate(outer, 0, REST, { bottom: 0.4 }).sub(k.prism(rooms, FLOOR, REST));
  const wall = k.plate(outer.sub(board.grow(AIR)), REST - 2, BOARD + 2, { top: 0.8 });
  const [wide, deep, top] = [Math.min(26, H * 0.24), REST - 2.6, REST + BOARD];
  const thumb = k.rect(wide, 40, 5, 0, deep + 20).add(k.rect(wide * 4, 20, 0, 0, top + 10)).roundIn(3);
  const cut = k.prism(thumb, 0, WALL + AIR + LEDGE + 2).turn(90, 0, 90);
  return low.add(wall).sub(cut.move(W / 2 - LEDGE - 1), cut.move(-W / 2 - AIR - WALL - 1));
}

/** What is under the squares: how high that strip is, where a heart lies in it, if one does, and what is
 *  printed, round y = 0. */
interface Names {
  strip: number;
  heart: number | null;
  words: Section[];
}
/**
 * The names with a heart between them, always: on one line, the piece itself in its nook, while the
 * letters stay good to read that way; long ones over each other, round a small printed one. Null when
 * they do not fit at all.
 */
function nameplate(k: Kit, typed: string[], face: string, w: number, step: number, heart: number, size: number, small: (size: number) => Section): Names | null {
  const strip = step * 0.9;
  const rows = typed.map((t) => t.trim()).filter((t) => k.has(t) && !k.line(t, face, 10).empty());
  if (!rows.length) return { strip, heart: 0, words: [] };
  const h = strip * 0.8;
  const gap = heart * 0.2;
  // Sizes for a capital of 1 mm; the words keep their shape as they grow.
  const at10 = rows.map((t) => k.line(t, face, 10).simplify(0.015));
  const wide = at10.map((s) => s.box().w / 10);
  const widest = Math.max(...wide);
  // As large as by itself, times what the customer asks, within the room and never under 5 mm.
  const sized = (room: number, usual: number, least = 5) => (room < least ? 0 : Math.max(least, Math.min(room, Math.min(room, usual) * size)));
  const [one, two] = at10;
  if (!two) {
    const cap = sized(Math.min((w - heart - gap) / widest, h * 0.62), h * 0.48);
    const x = (heart + gap - widest * cap) / 2;
    return cap ? { strip, heart: x - gap - heart / 2, words: [k.printable(one!.scale(cap / 10).move(x + (widest * cap) / 2, -cap / 2))] } : null;
  }
  const beside = sized(Math.min(((w - heart) / 2 - gap) / widest, h * 0.62), h * 0.42);
  if (beside >= Math.min(6, 6 * size)) {
    const side = (w - heart) / 4 + heart / 2 + gap / 2;
    return { strip, heart: 0, words: [one!, two].map((s, i) => k.printable(s.scale(beside / 10).move(i ? side : -side, -beside / 2))) };
  }
  // A long name takes some of the room of a short one: the heart is then not in the middle.
  const line = sized((w - heart - 2 * gap) / (wide[0]! + wide[1]!), h * 0.42, 5.6);
  if (line) {
    const [a, b] = [wide[0]! * line, wide[1]! * line];
    const x = (a - b) / 2;
    const out = heart / 2 + gap;
    return { strip, heart: x, words: [k.printable(one!.scale(line / 10).move(x - out - a / 2, -line / 2)), k.printable(two.scale(line / 10).move(x + out + b / 2, -line / 2))] };
  }
  for (let cap = sized(w / widest, step * 0.3); cap >= 5; cap *= 0.95) {
    const [top, foot] = [one!, two].map((s) => k.printable(s.scale(cap / 10)));
    const mark = small(Math.max(5, cap * 0.8)).centre();
    const half = mark.box().h / 2;
    // Clear of the tails over it and of the accents under it.
    const round = mark.grow(1.1);
    let [up, down] = [half + cap * 0.32, half + cap * 0.32];
    while (!round.and(top!.move(0, up)).empty()) up += 0.2;
    while (!round.and(foot!.move(0, -down - cap)).empty()) down += 0.2;
    const words = [top!.move(0, up), mark, foot!.move(0, -down - cap)];
    const all = k.union(...words).box();
    if (all.h > step * 1.2 && cap > 5) continue;
    return { strip: Math.max(strip, all.h + step * 0.18), heart: null, words: words.map((s) => s.move(0, -all.cy)) };
  }
  return null;
}
