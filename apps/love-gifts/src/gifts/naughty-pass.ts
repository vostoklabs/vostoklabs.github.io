// A ticket for grown-ups, in a small black case that keeps it secret: script on the ticket, names or
// a barcode on its stub, and a heart with a keyhole that seals the case.
import type { Gift, Piece, Values } from '../gift';
import { sized } from '../engines/cards';
import { caseBodies, drawOutside, envelopeFolds, foldingCase } from '../engines/envelope';
import { SMALL_FACE, Writer, print, roomOf, smallCaps, tearLine } from '../engines/stationery';
import { FOOT, type Kit } from '../kit/kit';
import type { Pt, Section } from '../kit/section';

const T = 1.6;
/** The case: its floors, how deep its trays are, its rims, and the air round the ticket in it. */
const CASE = { floor: 1.4, deep: 1.4, rim: 3.2, hingeRim: 1.4, air: 0.5 };

/** Widths of the bars and of the gaps after them, in turn, mm at full size: uneven, as a real one. */
const BARS = [1.1, 0.8, 2.4, 0.8, 1, 0.8, 1, 1.4, 3, 0.8, 1, 0.8, 1.9, 1.3, 1, 0.8, 1.1];
/** A barcode cut to a shape. No bar or gap gets too thin to print. */
function barcode(k: Kit, s: Section): Section {
  const { w, h, x0, cy } = s.box();
  const q = (w - 0.6) / BARS.reduce((a, b) => a + b, 0);
  const bars: Section[] = [];
  let x = x0 + 0.3;
  BARS.forEach((b, i) => {
    if (i % 2 === 0) bars.push(k.rect(b * q, h * 2, 0, x + (b * q) / 2, cy));
    x += b * q;
  });
  return s.and(k.union(...bars)).roundOut(0.3);
}

/** The seal of the case. A heart gets a keyhole. */
function sealOf(k: Kit, symbol: Section, heart: boolean): Section {
  if (!heart) return symbol;
  const w = symbol.box().w;
  const key = k.circle(w * 0.105, 0, w * 0.06).add(k.shape([[-w * 0.05, 0], [w * 0.05, 0], [w * 0.1, -w * 0.23], [-w * 0.1, -w * 0.23]])).roundOut(0.3);
  return symbol.sub(key);
}
const line = (k: Kit, a: Pt, b: Pt, half: number) => k.hull(k.circle(half, ...a, 16), k.circle(half, ...b, 16));

export const gift: Gift = {
  id: 'naughty-pass',
  group: 'cards',
  name: 'Naughty pass',
  line: 'A ticket in a secret case',
  words: [
    { key: 'title', label: 'Title', sample: 'Naughty pass', max: 14 },
    { key: 'small', label: 'Small print', sample: 'Valid tonight', max: 24 },
    { key: 'to', label: 'For', sample: '', max: 12, role: 'them', hint: 'A name, if you like' },
    { key: 'by', label: 'From', sample: '', max: 12, role: 'you', hint: 'A name, if you like' },
    { key: 'seal', label: 'On the case', sample: 'Open in private', max: 24, when: (v) => !!v.case },
  ],
  settings: [
    { kind: 'switch', key: 'case', label: 'Case', in: 'shape' },
    { kind: 'switch', key: 'border', label: 'Border', in: 'shape' },
    { kind: 'size', key: 'size', label: 'Width', min: 82, max: 110 },
    { kind: 'font', size: true },
    { kind: 'slide', key: 'tilt', label: 'Turn', in: 'text', min: -15, max: 15, unit: '°', when: (v) => String(v.title).trim().length > 0 },
    { kind: 'symbol', size: true, turn: true },
  ],
  slots: [{ key: 'body', label: 'Case and words' }, { key: 'text', label: 'Ticket' }],
  pair: 'night',
  defaults: { size: 88, case: true, border: true, font: 'pacifico', tilt: -4, symbol: 'heart' },
  views: [{ id: 'open', label: 'Open' }, { id: 'closed', label: 'Closed' }],
  look: [-0.3, -1.05, 1.45],
  faces: [SMALL_FACE],
  tests: [
    { to: 'Mia', by: 'Leo' }, { to: 'Alexandrina', by: 'Christopher', size: 82 }, { to: 'Mia', case: false, symbol: 'paw' }, { title: '', small: '', seal: '', symbol: 'none' },
    { title: '', border: false, symbolSize: 200 }, { title: 'Get out of jail', small: 'Thirty minutes, no phone', tilt: 15, size: 110, to: 'Mia' }, { seal: '', symbolSize: 200, symbolTurn: 30 }, { textSize: 150, tilt: -15 },
  ],
  build(k, v) {
    const writer = new Writer(k, String(v.font));
    const size = (Number(v.textSize) || 100) / 100;
    let what = '';
    const drawn = k.grow(Number(v.size), 110, (W) => {
      const H = Math.round(W * 0.56);
      const tear = W / 2 - W * 0.235;
      const bites = [-1, 1].map((s) => k.circle(2.8, tear, (s * H) / 2));
      // Small teeth down both short sides, like a ticket off a roll.
      const n = Math.round((H - 4) / 3.6);
      const teeth = [-1, 1].flatMap((s) => Array.from({ length: n }, (_, i) => k.circle(1, (s * W) / 2, (i - (n - 1) / 2) * ((H - 4) / n), 18)));
      const sheet = k.rect(W, H, 2.4).sub(...bites);
      const ticket = sheet.sub(...teeth).roundOut(0.45);
      const main = sheet.and(k.rect(tear + W / 2 - 1.7, H + 2, 0, (tear - W / 2 + 1.7) / 2)).grow(-1.7);
      const x = main.box().cx;
      const inner = main.grow(v.border ? -2.6 : -1.6);
      const b = inner.box();

      const cap = Math.max(5, W * 0.059);
      // A heart on each side of the small print, unless it needs their room.
      const between = smallCaps(k, String(v.small), cap, b.w - 2 * cap - 3);
      const small = between ?? smallCaps(k, String(v.small), cap, b.w - 2.4);
      if (!small) { what = 'The small print is too long here. Shorten it.'; return null; }
      const quiet = small.empty();
      const lowY = b.y0 + cap / 2 + 0.6;
      const hearts = quiet || !between ? [] : [-1, 1].map((s) => k.heart(cap * 0.96, { tall: 0.95 }).move(x + s * (small.box().w / 2 + cap * 0.88), lowY));
      const floor = quiet ? b.y0 : lowY + cap / 2 + 1;
      const tilt = Number(v.tilt);
      const room = roomOf(inner.grow(-0.8).and(k.rect(W * 2, 200, 0, 0, floor + 100)).move(-x, 0).turn(tilt));
      const title = !k.has(v.title) ? null : sized(writer, String(v.title), room, { y: (floor + b.y1) / 2, slide: 3, lines: 2, max: W * 0.19, leading: 1.18, stagger: 0.7 }, size);
      if (k.has(v.title) && !title) { what = 'The title is too long here. Shorten it.'; return null; }

      // Nothing to call it: the symbol says it.
      const space = b.y1 - floor;
      const alone = k.has(v.title) ? null : k.mark(v, space * 0.62)?.centre() ?? null;
      const middle = alone?.scale(Math.min(1, (space - 1) / alone.box().h)).move(x, (floor + b.y1) / 2) ?? k.none();

      const stub = stubArt(k, v, { mid: (tear + W / 2) / 2 - 0.2, w: W * 0.235 - 4.4, long: H - 8, cap });
      if (!stub) { what = 'The names are too long here. Shorten them.'; return null; }
      const art = k.union(v.border ? k.frame(main, 0, 1).roundOut(0.3) : k.none(), stub, ...hearts, small.move(x, lowY), title ? title.shape.turn(-tilt).move(x, 0) : middle);
      return { W, H, ticket: ticket.sub(tearLine(k, tear, H, 4.2, 1)), art };
    });
    if (!drawn) return { pieces: [], problems: [what] };
    const { W, H, ticket, art } = drawn.made;
    const pass = (dx: number): Piece => ({
      id: 'pass',
      name: 'Ticket',
      bodies: [
        { slot: 'text', name: 'Ticket', solid: k.plate(ticket, 0, T, { top: 0.4, bottom: FOOT }).move(dx) },
        { slot: 'body', name: 'Print', solid: print(k, art, T).move(dx) },
      ],
    });
    if (!v.case) return { pieces: [pass(0)] };

    const { floor, rim, hingeRim, air } = CASE;
    // In one color the print on the ticket stands higher.
    const deep = CASE.deep + (k.oneColour ? 0.2 : 0);
    const CW = W + 2 * (air + rim);
    const CH = 2 * (floor + deep) + 0.15 + hingeRim + H + 2 * air + rim;
    const c = foldingCase(k, { w: CW, h: CH, floor, deep, rim, hingeRim, corner: 5 });
    const f = c.face.box();
    const note = smallCaps(k, String(v.seal), CW * 0.06, CW - 20);
    if (!note) return { pieces: [], problems: ['The words on the case are too long here. Shorten them.'] };
    const boxed = note.empty() ? k.none() : k.rect(note.box().w + 7, CW * 0.11, 2, 0, f.y0 + f.h * 0.16);
    // The flap of an envelope as two lines that end at the seal, and its lower folds pressed in.
    const tip: Pt = [0, f.y1 - f.h * (note.empty() ? 0.5 : 0.46)];
    const free = 2 * Math.min(tip[1] - (note.empty() ? f.y0 + 6 : boxed.box().y1 + 2.5), f.y1 - 6 - tip[1]);
    const mark = k.mark(v, CW * 0.2);
    const seal = mark && sealOf(k, mark.centre().scale(Math.min(1, free / mark.box().h)), v.symbol === 'heart');
    const flap = k.union(...[-1, 1].map((q) => line(k, [q * (f.x1 - 2), f.y1 - 1.5], tip, 0.6)));
    const words = note.empty() ? null : k.frame(boxed, 0, 0.9).add(note.move(0, boxed.box().cy));
    const face = k.union(seal ? flap.sub(seal.fillHoles().move(...tip).grow(1.6)).add(seal.move(...tip)) : flap, words ?? k.none());
    const cover = drawOutside(k, c.cover.low, face.flipY(), envelopeFolds(k, c, tip, { seal, words, art: face }).flipY());

    // The same symbol inside the lid. The ticket under it leaves no room for more than two layers.
    const lid = c.coverTray.box();
    const crest = k.mark({ ...v, symbolSize: 100 }, lid.h * 0.62);
    const inCover = crest ? k.plate(crest.move(0, lid.cy), floor - 0.003, 0.4) : undefined;
    if (inCover) cover.solid = cover.solid.sub(inCover);

    const show = { open: c.pose(28), closed: c.shut };
    const bodies = caseBodies(c, ['body', 'body'], show, { cover, inCover }).map((x) => (x.solid === cover.ink || x.solid === inCover ? { ...x, slot: 'text' } : x));
    const tray = c.backTray.box();
    const dx = CW / 2 + W / 2 + 8;
    const lies = { move: [-dx, tray.cy, floor] as [number, number, number] };
    return {
      pieces: [
        { id: 'case', name: 'Case', moving: 2, bodies },
        { ...pass(dx), show: { open: lies, closed: lies } },
      ],
      size: `Size ${Math.round(CW)} × ${Math.round(CH)} × ${Math.round(2 * c.axis)} mm closed`,
      note: 'Prints flat, no assembly',
    };
  },
};

/** The stub: the symbol, a heart or none of them as a barcode, or who the ticket is for and from, reading upwards,
 *  with the symbol over them where they leave room for it. Null when the names are too long. */
function stubArt(k: Kit, v: Values, o: { mid: number; w: number; long: number; cap: number }): Section | null {
  const symbol = (w: number) => {
    const s = k.mark(v, w)?.centre();
    return s ? s.scale(Math.min(1, o.w / s.box().w)) : null;
  };
  const names = ([['For', v.to], ['From', v.by]] as const).filter(([, name]) => k.has(name));
  if (!names.length) {
    const heart = v.symbol === 'heart';
    const s = symbol(o.w * (heart ? 0.98 : 0.75));
    return (s && !heart ? s : barcode(k, s ?? k.rect(o.w * 0.8, o.w * 1.1))).move(o.mid);
  }
  const both = names.map(([a, name]) => smallCaps(k, `${a} ${String(name).trim()}`, o.cap, o.long));
  const set = both.every(Boolean) ? both : names.map(([, name]) => smallCaps(k, String(name), o.cap, o.long));
  if (!set.every(Boolean)) return null;
  const apart = names.length > 1 ? o.cap * 0.85 : 0;
  const lines = k.union(...set.map((s, i) => s!.turn(90).move(i ? apart : -apart, 0)));
  const mark = symbol(o.w * 0.5);
  const [a, b] = [lines.box().h, mark?.box().h ?? 0];
  const gap = Math.min(4, o.long - a - b);
  return (mark && gap > 2.5 ? lines.move(0, -(b + gap) / 2).add(mark.move(0, (a + gap) / 2)) : lines).move(o.mid);
}
