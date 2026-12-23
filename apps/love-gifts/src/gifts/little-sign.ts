// The floor sign everyone knows, tiny, with the customer's words. It prints flat with both faces up;
// folded down it clicks and stands. The pin of the hinge is the grip it is carried by.
import type { Gift, Values } from '../gift';
import { cutOut } from '../engines/date-song';
import { fitWords, inked } from '../engines/envelope';
import { AXIAL, hinge } from '../engines/hinge';
import { stepOf } from '../engines/stationery';
import { AIR, FOOT, JOINED, SMALL, type FittedWords, type Kit, type WordsOptions } from '../kit/kit';
import type { Section } from '../kit/section';
import type { Solid } from '../kit/solid';

/** Thickness of a panel, how far each leans from upright when it stands, and where the two meet
 *  and can close no further, degrees. */
const T = 3;
const LEAN = 20;
const SHUT = 18;
const rad = (LEAN * Math.PI) / 180;
/** The hinge: its axis as high as its barrels are round, so they lie on the plate. */
const R = 2.4;
/** The panels begin where their inner faces meet. Nearer the axis each has two arms, side by side. */
const START = R / Math.tan((SHUT * Math.PI) / 180);

/** What holds it open. Beside each arm of the front runs a thin spring with a bump. An arm of the
 *  back bends it aside on its way, and drops behind it: LEDGE is how much of the arm is left there. */
const SPRING = { t: 0.9, slit: 0.6, bump: 0.35 + AXIAL, from: R + 0.6, into: 2.2 };
const LEDGE = 0.8;
/** The printed line is this far in from the edge. */
const INSET = 1.1;
/** The least capital, and the least one cut out of the bar, mm. */
const LEAST = 5;
const CUT = 4.2;
/** The least air between two rows, in capitals, so 0.8 mm for the smallest: any closer, the dots of an
 *  Ë print as one with the row above. */
const ROWS = 0.16;

interface Panels {
  /** Half the width at the foot, and where the foot is, from the axis. */
  foot: number;
  end: number;
  /** Half the opening, and the outer side of the back's arms. */
  open: number;
  arm: number;
  edge: number;
  front: Section;
  back: Section;
  /** What the line runs round, how wide it is, and where words and symbol may go inside it. */
  field: Section;
  w: number;
  room: Section;
}

/** Both panels, hanging from the axis at y = 0. */
function panels(k: Kit, H: number, border: boolean): Panels {
  const end = (H - R + (T - R) * Math.sin(rad)) / Math.cos(rad);
  const foot = H / 3;
  const edge = foot * 0.74;
  const at = (s: number) => edge + ((foot - edge) * s) / end;
  const body = k.shape([[-edge, 0], [-foot, -end], [foot, -end], [edge, 0]]);
  const wide = Math.min(3.6, H * 0.05);
  const arm = edge - wide - SPRING.t - SPRING.slit - AXIAL;
  const open = arm - Math.min(3.4, H * 0.047);
  // The arms end in a round bar, the grip. The opening under it is a little deeper than the arms.
  const low = START + Math.max(2, H * 0.07 - 2.2);
  const above = (s: number, half: number, r = 0) => k.rect(2 * half, s + 9, r, 0, (9 - s) / 2);

  const legs = H * 0.085;
  const gap = foot * 0.52;
  const arch = k.shape([[-gap - 1, -end - 5], [-gap, -end], [-gap + 1.4, -end + legs], [gap - 1.4, -end + legs], [gap, -end], [gap + 1, -end - 5]]).roundOut(1.6);
  const outline = body.sub(arch);
  const front = outline.sub(above(low, arm + AXIAL, 1.4));
  // Its shoulders are out of sight behind the arms of the front.
  const back = outline.sub(above(START, 4 * foot).sub(above(START, arm))).sub(above(low, open, 2));

  const field = outline.sub(above(low + 0.4, 4 * foot)).roundOut(1.2);
  // The line is thicker on a large sign, and the words keep the same distance from it all round.
  const w = Math.max(1.1, H * 0.018);
  const clear = INSET + (border ? w : 0) + Math.max(1.6, H * 0.03);
  const y1 = -low - 0.4 - clear;
  const y0 = -end + legs + clear;
  const room = k.shape([[clear - at(-y1), y1], [clear - at(-y0), y0], [at(-y0) - clear, y0], [at(-y1) - clear, y1]]);
  return { foot, end, open, arm, edge, front, back, field: field.grow(-INSET), w, room };
}

/** Rows as typed, or with one of them broken in two where that makes the words a good deal larger. */
function rowsOf(text: string): string[] {
  const rows = text.trim().split(/\s*\n\s*/);
  if (rows.length !== 2) return [text];
  return [text, ...rows.flatMap((r, i) => [...r.matchAll(/ +/g)].map((m) => {
    const broken = `${r.slice(0, m.index)}\n${r.slice(m.index! + m[0].length)}`;
    return rows.map((x, j) => (j === i ? broken : x)).join('\n');
  }))];
}

/** Words in a room, their rows further apart than `leading` where an accent or a tail needs it. */
function clearRows(k: Kit, text: string, face: string, room: Section, o: WordsOptions & { leading: number }): FittedWords | null {
  let { leading } = o;
  for (let i = 0; ; i++) {
    const w = fitWords(k, text, face, room, { ...o, leading });
    if (!w || w.rows.length < 2 || i === 5) return w;
    // As they are printed, each row by itself.
    const track = w.cap < SMALL && !JOINED.includes(face) ? AIR : 0;
    const need = stepOf(w.rows.map((r) => inked({ ...w, shape: k.line(r, face, w.cap, track) })), ROWS * w.cap) / w.cap;
    if (need <= leading * 1.001) return w;
    leading = need * 1.005;
  }
}

/** The symbol over the words, both as large as the room lets them be. Null when the words do not fit. */
function message(k: Kit, text: string, v: Values, room: Section, H: number): Section | null {
  const b = room.box();
  const asked = Number(v.symbolSize || 100) / 100;
  // Letters are given a little weight after they were fitted.
  const roomy = room.grow(0.6);
  const fits = (s: Section) => roomy.holds(s, 0.05);
  if (!k.has(text)) {
    for (let q = Math.min(H * 0.34, b.h * 0.8); q > 4; q *= 0.94) {
      const s = k.mark(v, q)?.centre().move(0, b.cy);
      if (!s) return k.none();
      if (fits(s)) return s;
    }
    return k.none();
  }
  const gap = H * 0.033;
  /** The words with a symbol of a height over them. */
  const under = (h: number) => {
    const top = h ? b.y1 - h - gap : b.y1;
    const mid = (top + b.y0) / 2;
    const free = room.and(k.rect(b.w * 2, top - b.y0, 0, 0, mid));
    let best: ReturnType<typeof fitWords> = null;
    if (top - b.y0 > LEAST) for (const t of rowsOf(text)) {
      const leading = t === t.toUpperCase() || v.font === 'bebas-neue' ? 1.2 : 1.45;
      const w = clearRows(k, t, String(v.font), free, { y0: mid - 1.5, y1: mid + 1.5, lines: 4, max: H * 0.22, min: LEAST, leading, size: k.how(v).size });
      if (w && w.cap > (best?.cap ?? 0) * 1.2) best = w;
    }
    return best;
  };
  const least = H * 0.115;
  const symbol = k.mark(v, least);
  if (!symbol) {
    const words = under(0);
    return words && inked(words);
  }
  // A symbol made larger takes room from the words, but never so much that they do not fit.
  const h = symbol.box().h;
  let share = 1;
  let words = under(h);
  for (; !words && h * share * 0.88 > least; words = under(h * share)) share *= 0.88;
  if (!words) words = under(h * (share = Math.min(1, least / h)));
  if (!words) return null;
  const ink = inked(words);
  const i = ink.box();
  // Few words leave the symbol more room. Both stand as one block in the middle.
  const most = Math.max(share, Math.min(1.9, ((b.h - i.h - gap) * 0.72) / h));
  for (let q = most; q > share * 0.6; q *= 0.94) {
    const over = symbol.scale(q).centre();
    const tall = over.box().h;
    const up = b.cy + (i.h - tall - gap) / 2 - i.y1;
    // Up there the sign is narrower: long words stay lower, as near the middle as they can.
    for (const t of [1, 0.75, 0.5, 0.25, 0]) {
      const both = ink.move(0, up * t).add(over.move(0, i.y1 + up * t + gap + tall / 2));
      if (fits(both)) return both;
    }
  }
  return ink;
}

/** The first line in a solid bar at the top, its letters cut out so that the colour of the sign shows. */
function headed(k: Kit, head: string, v: Values, p: Panels, H: number): { bar: Section; low: number } | null {
  const face = String(v.font);
  const { y1: top } = p.field.box();
  const across = p.field.and(k.rect(4 * p.foot, 0.1, 0, 0, top - 1)).box().w;
  const pad = H * 0.026;
  // Set wide: what is left between cut letters has to print too.
  const set = k.line(head, face, 10, JOINED.includes(face) ? 0 : 0.05);
  const cap = Math.min(H * 0.12 * k.how(v).size, (10 * (across - 2.4 * pad)) / Math.max(1, set.box().w));
  if (cap < CUT) return null;
  const letters = k.printable(set.scale(cap / 10), 0.7).centre();
  // As high as its letters need, so that a long word does not float in it.
  const h = letters.box().h + 2 * pad;
  return { bar: cutOut(k, p.field.and(k.rect(4 * p.foot, h, 0, 0, top - h / 2)), letters.move(0, top - h / 2)), low: top - h };
}

/** A band of slanted stripes, with a line that closes it towards the words. */
function stripes(k: Kit, p: Panels, H: number, y0: number, y1: number, line: number): Section {
  const [h, wide, slant] = [y1 - y0, H * 0.065, H * 0.084];
  const n = Math.ceil(p.foot / wide / 2) + 2;
  const bars = Array.from({ length: 2 * n + 1 }, (_, i) => {
    const x = (i - n - 0.25) * 2 * wide - slant / 2;
    return k.shape([[x, y0], [x + wide, y0], [x + wide + slant, y1], [x + slant, y1]]);
  });
  const area = p.field.and(k.rect(4 * p.foot, h, 0, 0, (y0 + y1) / 2));
  return area.and(k.union(...bars)).roundOut(0.3).add(p.field.and(k.rect(4 * p.foot, p.w, 0, 0, line)));
}

/** All that is printed on one panel. Null when the words do not fit. */
function face(k: Kit, text: string, v: Values, p: Panels, H: number): Section | null {
  const line = v.border ? p.field.sub(p.field.grow(-p.w)) : k.none();
  const b = p.room.box();
  let [y0, y1] = [b.y0, b.y1];
  let art = line;
  let rest = text.trim();
  const [head = '', ...more] = rest.split(/\s*\n\s*/);
  // One line alone goes in the bar when it is short enough and there is a symbol to stand under it.
  const bar = v.shape === 'header' && head && (more.length || v.symbol !== 'none') ? headed(k, head, v, p, H) : null;
  if (bar) {
    art = art.add(bar.bar);
    y1 = bar.low - H * 0.045;
    rest = more.join('\n');
  } else if (v.shape === 'header' && more.length) {
    return null;
  } else if (v.shape === 'stripes') {
    const h = H * 0.085;
    const top = p.field.box().y1;
    const low = -p.end + H * 0.085 + INSET + (v.border ? p.w : 0);
    art = art.add(stripes(k, p, H, top - h, top, top - h), stripes(k, p, H, low, low + h, low + h));
    [y0, y1] = [low + h + H * 0.035, top - h - H * 0.035];
  }
  const middle = message(k, rest, v, p.room.and(k.rect(4 * p.foot, y1 - y0, 0, 0, (y0 + y1) / 2)), H);
  return middle && art.add(middle);
}

export const gift: Gift = {
  id: 'little-sign',
  group: 'signs',
  name: 'Little sign',
  line: 'A tiny floor sign, your text',
  words: [
    { key: 'front', label: 'Front', sample: 'CAUTION\nI LOVE\nYOU', max: 36, kind: 'lines', rows: 4 },
    { key: 'back', label: 'Back', sample: '', max: 36, kind: 'lines', rows: 4, hint: 'Empty: same as the front' },
  ],
  settings: [
    { kind: 'shape', label: 'Style', options: [{ id: 'header', label: 'Header' }, { id: 'stripes', label: 'Stripes' }, { id: 'plain', label: 'Plain' }] },
    { kind: 'switch', key: 'border', label: 'Border', in: 'shape' },
    { kind: 'size', key: 'size', label: 'Height', min: 45, max: 100 },
    { kind: 'font', size: true },
    { kind: 'symbol', size: true, turn: true },
  ],
  slots: [{ key: 'body', label: 'Sign' }, { key: 'text', label: 'Words' }],
  pair: 'caution',
  defaults: { shape: 'header', border: true, size: 60, font: 'bebas-neue', symbol: 'heart' },
  views: [{ id: 'shown', label: 'Standing' }],
  look: [-0.6, 1.1, 0.42],
  tests: [
    { size: 45 },
    { size: 45, shape: 'stripes', front: 'KISSES\nWELCOME' },
    { size: 100, shape: 'stripes', border: false },
    { front: 'WET KISSES', back: 'Closed\nGone kissing', font: 'pacifico' },
    { front: 'NOTICE\nBEST MOM\nAT WORK\nSINCE 2019', font: 'fredoka', symbolSize: 200, symbolTurn: 20 },
    { front: 'CAUTION', symbol: 'none' },
    { front: '', symbol: 'paw', shape: 'stripes', symbolSize: 200 },
  ],
  build(k, v) {
    const texts = [String(v.front), k.has(v.back) ? String(v.back) : String(v.front)];
    const drawn = k.grow(Number(v.size), 100, (H) => {
      const p = panels(k, H, !!v.border);
      const faces = texts.map((t, i) => (i && t === texts[0] ? null : face(k, t, v, p, H)));
      if (texts[0] === texts[1]) faces[1] = faces[0]!;
      return faces.every(Boolean) ? { p, faces: faces as Section[] } : null;
    });
    if (!drawn) return { pieces: [], problems: ['These words are too long here. Shorten them or pick a narrower font.'] };
    const { size: H, made: { p, faces } } = drawn;

    // Outer arms and the bar between them carry the pin: that is the front. The back's two arms turn on it.
    const { arm, open, edge } = p;
    const joint = hinge(k, {
      axis: R, r: R, pin: 1.1, arm: T, reach: START,
      knuckles: [{ x0: -edge, x1: -arm - AXIAL }, { x0: -arm, x1: -open }, { x0: AXIAL - open, x1: open - AXIAL, loose: true }, { x0: open, x1: arm }, { x0: arm + AXIAL, x1: edge }],
    });
    /** A block from s0 to s1 away from the axis, on the front's side or the back's. */
    const block = (x0: number, x1: number, s0: number, s1: number, z0: number, z1: number, side = -1): Solid =>
      k.block(x1 - x0, s1 - s0, z1 - z0, [(x0 + x1) / 2, (side * (s0 + s1)) / 2, z0]);
    const both = (s: Solid) => s.add(s.flip([1, 0, 0]));
    const x = arm + AXIAL;
    const deep = START + SPRING.into;
    const free = both(block(arm, x + SPRING.t + SPRING.slit, R + 0.15, deep, -1, 9));
    // Sloped on both sides: easy to push past on the way in, firm but not stuck on the way out.
    const s0 = SPRING.from;
    const bump = k.solid(k.wasm.Manifold.hull([block(x - 0.02, x + 0.1, s0, s0 + 1.6, 0, 1.35).m, block(x - SPRING.bump, x, s0 + 0.35, s0 + 1.25, 0.7, 0.9).m]));
    const springs = both(k.join(block(x, x + SPRING.t, s0, deep + 1.5, 0, T), bump));
    const behind = both(block(arm - 0.5, arm + 1, R + 0.2, START - 0.4, LEDGE, 9, 1));

    const sin = Math.sin(rad);
    const cos = Math.cos(rad);
    const floor = -(H - R) + R * sin;
    // The feet are cut level with the table it will stand on.
    const cut = (s: Solid) => k.solid(k.solid(s.m.trimByPlane([0, cos, sin], floor)).m.trimByPlane([0, 1, 1], floor / cos + 0.3));
    const plate = (s: Section) => cut(k.plate(s.sub(k.rect(4 * p.foot, 2 * R, 0, 0, 0)), 0, T, { top: 0.5, bottom: FOOT }));
    const print = (art: Section) => k.plate(art, T, k.raise, { top: { r: 0.25, kind: 'chamfer' } });
    const half = (i: number) => {
      const lettering = cut(print(faces[i]!));
      return i
        ? [plate(p.back).turn(0, 0, 180).add(joint.turning).sub(behind), lettering.turn(0, 0, 180)]
        : [plate(p.front).add(joint.fixed).sub(free).add(springs), lettering];
    };
    // Shown standing, its front to the side the light falls on.
    const show = (i: number) => ({ shown: { turn: [(i ? -1 : 1) * (90 - LEAN), 0, 180] as [number, number, number], about: [0, 0, R] as [number, number, number] } });
    const names = ['Front', 'Back'];
    return {
      pieces: [{
        id: 'sign',
        name: 'Little sign',
        moving: 2,
        bodies: [0, 1].flatMap((i) => {
          const [body, lettering] = half(i);
          return [
            { slot: 'body', name: names[i]!, solid: body!, show: show(i) },
            { slot: 'text', name: `${names[i]} words`, solid: lettering!, show: show(i) },
          ];
        }),
      }],
      size: `${Math.round(2 * p.foot)} mm wide, ${Math.round(H)} mm high`,
      note: 'Prints flat, then stands up',
    };
  },
};
