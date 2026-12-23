// A postage stamp for every child, with a heart that snaps out and is theirs to keep: their first
// letter on it, and a hole for a zipper or a key ring.
import type { Gift, Pose } from '../gift';
import { furthest, sized, snapOut } from '../engines/cards';
import { SMALL_FACE, Writer, listOf, print, roomOf, smallCaps, stepOf, tooMany } from '../engines/stationery';
import { FOOT, type Kit } from '../kit/kit';
import type { Section } from '../kit/section';
import { firstLetter } from '../words';

/** Thin enough for the bridges to give before the card does. */
const T = 1.6;
/** The line follows the edge this far in, and the words keep clear of it. */
const LINE_AT = 3.2;
const MARGIN = 6.8;
const BETWEEN = 3.4;
/** The least air between two rows of words, and between the letter that snaps out and the pale rim
 *  round the hole. */
const ROWS = 1;
const CLEAR = 1.5;
const HOLE_RIM = 0.8;

/** A stamp's outline: half holes all the way round, one on every corner. */
function stamp(k: Kit, w: number, h: number): Section {
  const R = 1.25;
  const holes: Section[] = [];
  for (const [len, across, upright] of [[w, h, false], [h, w, true]] as const) {
    const n = Math.round(len / 4.2);
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
      const a = -len / 2 + (i * len) / n;
      holes.push(upright ? k.circle(R, (s * across) / 2, a, 20) : k.circle(R, a, (s * across) / 2, 20));
    }
  }
  return k.rect(w, h).sub(k.union(...holes)).roundOut(0.4).simplify(0.02);
}

/** The symbol as something to hold: its outline, what is printed on it, and whether a letter may
 *  take the place of the one hole it has. One of several pieces, as a paw is, or with a part too
 *  thin to hold, gets a plate behind it. */
function held(k: Kit, symbol: Section): { seat: Section; ink: Section; plain: boolean } {
  const whole = symbol.fillHoles();
  if (whole.islands().length === 1 && whole.sub(whole.roundOut(1.2)).area() < 1) return { seat: whole, ink: symbol, plain: symbol.rings().length <= 2 };
  let seat = k.backer(symbol, 2, 3);
  for (let r = 5; seat.islands().length > 1; r += 3) seat = r < 20 ? k.backer(symbol, 2, r) : k.hull(seat);
  return { seat, ink: symbol, plain: false };
}

/** "From Sofia" in small capitals round y = 0, a long name under its "From". Null when not even that
 *  fits. */
function sender(k: Kit, who: string, cap: number, w: number): { shape: Section; h: number } | null {
  if (!who) return { shape: k.none(), h: 0 };
  const line = smallCaps(k, `From ${who}`, cap, w);
  if (line) return { shape: line, h: line.empty() ? 0 : cap };
  const rows = [smallCaps(k, 'From', cap, w)!, smallCaps(k, who, cap, w)];
  if (!rows[1]) return null;
  const step = Math.max(cap * 1.35, stepOf(rows as Section[], ROWS));
  return { shape: k.union(rows[0]!.move(0, step / 2), rows[1].move(0, -step / 2)), h: cap + step };
}

export const gift: Gift = {
  id: 'class-cards',
  group: 'cards',
  name: 'Class valentines',
  line: 'A card for every name',
  words: [
    { key: 'names', label: 'Names, one per line', sample: 'Noah\nLily\nOmar\nZoe', max: 12, kind: 'list', rows: 40, role: 'names' },
    { key: 'message', label: 'Message', sample: 'You rock!', max: 18 },
    { key: 'from', label: 'From', sample: '{you|Sofia}', max: 12, role: 'you' },
  ],
  settings: [
    { kind: 'switch', key: 'snap', label: 'Symbol snaps out', in: 'shape', when: (v) => v.symbol !== 'none' },
    { kind: 'switch', key: 'letter', label: 'First letter on it', in: 'shape', when: (v) => v.symbol !== 'none' && !!v.snap },
    { kind: 'switch', key: 'border', label: 'Border', in: 'shape' },
    { kind: 'size', key: 'size', label: 'Width', min: 48, max: 70 },
    { kind: 'font', size: true },
    { kind: 'symbol', size: true, turn: true },
    { kind: 'ring', kinds: ['hole', 'none'] },
  ],
  slots: [{ key: 'body', label: 'Card' }, { key: 'text', label: 'Words' }],
  pair: 'blush',
  defaults: { size: 50, font: 'fredoka', symbol: 'heart', snap: true, letter: true, border: true, ring: 'hole', spot: 'left', hole: 4 },
  views: [{ id: 'card', label: 'Cards' }],
  look: [-0.12, -0.75, 1.9],
  faces: [SMALL_FACE],
  tests: [
    { symbol: 'paw', snap: false }, { symbol: 'none', spot: 'right', hole: 8, slide: -20 }, { symbol: 'none', names: '', message: '', from: '' }, { symbol: 'star', letter: false, border: false },
    { names: 'Alexandrina\nWilhelmina\nBo', from: 'Christopher', message: "Happy Valentine's" }, { names: 'Al\nMaximiliana', font: 'pacifico', symbolSize: 50 }, { names: Array(12).fill('Mia').join('\n') },
  ],
  build(k, v) {
    const names = listOf(v.names);
    const many = tooMany(names, 'names', 40);
    if (many.length) return { pieces: [], problems: many };
    const writer = new Writer(k, String(v.font), names.length);
    const size = (Number(v.textSize) || 100) / 100;
    const asked = Number(v.size);
    const share = (Number(v.symbolSize) || 100) / 100;
    // A symbol made larger than the card has room for makes the card larger.
    const big = v.symbol === 'none' || share <= 1 ? 0 : k.mark(v, asked * 0.68)?.box().w ?? 0;
    const start = Math.max(asked, big + 2 * MARGIN);
    let what = '';
    const drawn = k.grow(start, Math.max(start, 80), (W) => {
      const strip = roomOf(k.rect(W - 2 * MARGIN, 400));
      const caps = names.map((n) => writer.measure(n.text, strip, { y: 0, max: W * 0.16, min: 5, weight: 0.18 }).cap);
      const long = caps.findIndex((c) => !c);
      if (long >= 0) { what = `Line ${names[long]!.at} is too long here. Shorten it.`; return null; }
      const most = 1.5 * Math.min(...caps);
      const called = names.map((n, i) => writer.fit(n.text, strip, { y: 0, max: Math.max(5, Math.min(caps[i]!, most) * size), min: 5, weight: 0.18 })!);
      const say = { y: 0, lines: 2, max: W * 0.125, min: 5, leading: 1.3, weight: 0.18 };
      let said = !k.has(v.message) ? null : sized(writer, String(v.message), strip, say, size);
      if (k.has(v.message) && !said) { what = 'The message is too long here. Shorten it.'; return null; }
      if (said && said.rows.length > 1) {
        const { cap, rows } = said;
        say.leading = Math.max(1.3, stepOf(rows.map((r) => writer.draw([r], strip, say, cap)), ROWS) / cap);
        said = writer.written(rows, strip, say, cap);
      }
      const from = sender(k, String(v.from).trim(), Math.max(5, W * 0.1), W - 2 * MARGIN);
      if (!from) { what = 'The name after From is too long here. Shorten it.'; return null; }

      const symbol = k.mark(v, W * 0.68 * (share > 1 ? Math.max(asked / W, 1 / share) : 1))?.centre() ?? null;
      const loose = symbol && v.snap ? held(k, symbol) : null;
      // The hole: in what snaps out, or else in the card, over the name.
      const on = loose && k.ring(loose.seat, v, { spots: { left: furthest(loose.seat, 140), right: furthest(loose.seat, 40) }, flare: 1.5 });
      const seat = on ? on.shape : symbol;
      const r = Number(v.hole) / 2;
      const side = W / 2 - MARGIN - r;
      const holeX = Math.max(-side, Math.min(side, ({ left: -side, right: side }[String(v.spot)] ?? 0) + Number(v.slide)));

      // From the top down: name, symbol, message, from. The card is as tall as they need.
      const parts: { h: number; put: (y: number) => void; gap?: number }[] = [];
      const art: Section[] = [];
      let nameY = 0;
      let seatY = 0;
      let holeY = 0;
      if (!on && v.ring === 'hole') parts.push({ h: 2 * r, put: (y) => (holeY = y) });
      const cap = Math.max(0, ...called.map((c) => c.cap));
      if (cap) parts.push({ h: cap, put: (y) => (nameY = y), gap: called.some((c) => c.shape.box().y0 < -cap * 0.62) ? 0.8 : 0 });
      if (seat) parts.push({ h: seat.box().h, put: (y) => (seatY = y - seat.box().cy) });
      if (said) {
        const { shape, cap, down } = said;
        const h = cap + down;
        // Its tails and the accents under them share the space between the two.
        const both = -h / 2 - shape.box().y0 + (from.h ? from.shape.box().y1 - from.h / 2 : 0);
        parts.push({ h, put: (y) => art.push(shape.move(0, y)), gap: Math.max(0, both + ROWS - BETWEEN) });
      }
      if (from.h) parts.push({ h: from.h, put: (y) => art.push(from.shape.move(0, y)) });
      const need = parts.reduce((a, p, i) => a + p.h + (i < parts.length - 1 ? BETWEEN + (p.gap ?? 0) : 0), 0);
      const H = Math.max(W * 0.6, need + 2 * MARGIN);
      let y = need / 2;
      for (const p of parts) {
        p.put(y - p.h / 2);
        y -= p.h + BETWEEN + (p.gap ?? 0);
      }
      return { W, H, art, called, nameY, seatY, holeX, holeY, loose, on, seat, symbol };
    });
    if (!drawn) return { pieces: [], problems: [what] };
    const { W, H, art, called, nameY, seatY, holeX, holeY, loose, on, seat, symbol } = drawn.made;

    let out = stamp(k, W, H);
    if (v.border) art.push(k.frame(k.rect(W, H), LINE_AT, 1));
    if (!on && v.ring === 'hole') out = out.sub(k.circle(Number(v.hole) / 2, holeX, holeY));
    if (symbol && !loose) art.push(symbol.move(0, seatY));
    const flat = k.union(...art);

    // The shape that snaps out, the same on every card but for the letter on it.
    const mine = seat && loose ? seat.move(0, seatY) : null;
    const snap = mine && snapOut(k, mine);
    const ring = on?.ring ? { ...on.ring, at: [on.ring.at[0], on.ring.at[1] + seatY] as [number, number] } : null;
    const plate = k.plate(snap ? out.sub(snap.hole) : out, 0, T, { top: { r: 0.3, kind: 'chamfer' }, bottom: FOOT });
    const card = snap ? plate.add(snap.onCard) : plate;
    const token = mine && k.plate(k.pierce(mine, ring), 0, T, { bottom: FOOT }).add(snap!.inShape);
    const ink = loose?.ink.move(0, seatY) ?? k.none();
    // The letters are one size on all of them, and where one has no room for its letter none has one.
    const firsts = v.letter && loose?.plain ? [...new Set(names.map((x) => firstLetter(x.text)))] : [];
    const b = ink.box();
    // Letters are thickened by up to 0.35 after they are fitted.
    const room = firsts.length ? k.clear(ink.fillHoles().grow(-3), ring, HOLE_RIM + CLEAR + 0.35) : k.none();
    const drawLetter = (c: string, max: number) => k.words(c, String(v.font), room, { y0: b.cy - b.h * 0.2, y1: b.cy + b.h * 0.12, max, min: 6, stroke: b.h * 0.075 });
    const caps = firsts.map((c) => drawLetter(c, b.h * 0.42)?.cap ?? 0);
    const letters = Math.min(...caps) > 0 ? firsts.map((c) => drawLetter(c, 1.2 * Math.min(...caps))!.shape) : [];
    const blank = k.clear(ink, ring, HOLE_RIM);
    const faces = letters.map((s) => k.clear(ink.fillHoles(), ring, HOLE_RIM).sub(s));
    const face = (name: string) => faces[firsts.indexOf(firstLetter(name))] ?? blank;

    const n = Math.max(1, names.length);
    const at = k.grid(n, W, H, 4);
    const lie = spreadOut(at, W, H);
    return {
      pieces: at.map(([x, y], i) => {
        // The last one shows what the card does.
        const [dx, dy] = lie[i]!.move as [number, number, number];
        const popped: Pose = i < n - 1 ? lie[i]! : { about: [x, y + seatY, 0], turn: [0, 0, -14], move: [dx + W / 2 + Math.hypot(seat?.box().w ?? 0, seat?.box().h ?? 0) * 0.4 + 2, dy - H * 0.1, 0] };
        return {
          id: `card-${i + 1}`,
          name: names[i] ? `Card: ${names[i]!.text}` : 'Card',
          bodies: [
            { slot: 'body', name: 'Card', solid: card.move(x, y) },
            { slot: 'text', name: 'Words', solid: print(k, called[i] ? flat.add(called[i]!.shape.move(0, nameY)) : flat, T, n).move(x, y) },
            ...(token ? [
              { slot: 'body', name: 'Snap-out', solid: token.move(x, y), show: { card: popped } },
              { slot: 'text', name: 'Print', solid: print(k, face(names[i]?.text ?? ''), T, n).move(x, y), show: { card: popped } },
            ] : []),
          ],
          show: { card: lie[i]! },
        };
      }),
    };
  },
};

/** Cards laid out on a table, in rows, each one a little turned. */
function spreadOut(at: [number, number][], w: number, h: number): Pose[] {
  const TURNS = [3, -2.5, -2, 3, -3, 2];
  const cols = Math.max(1, Math.round(Math.sqrt(at.length)));
  const rows = Math.ceil(at.length / cols);
  return at.map(([x, y], i) => {
    const [c, r] = [i % cols, Math.floor(i / cols)];
    return { about: [x, y, 0], turn: [0, 0, TURNS[i % 6]!], move: [(c - (cols - 1) / 2) * (w + 7) - x, ((rows - 1) / 2 - r) * (h + 6) - y + (c % 2 ? -3 : 3), 0] };
  });
}
