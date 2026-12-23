// Two names and a heart between them, stacked like the lettering on a wedding card, on a plain tag
// that hangs straight.
import type { Gift } from '../gift';
import { LINED, chunkyLine, edged, sized } from '../engines/lettering';
import { AIR, FOOT, SMALL, type Kit } from '../kit/kit';
import { keyRing } from '../kit/props';
import { WALL } from '../kit/ring';
import type { Section } from '../kit/section';

/** The symbol at 100 % and the air between the rows, in capitals. */
const SIGN = 1.45;
const GAP = 0.34;
/** How much larger the shorter name may be drawn, so that both carry the tag. */
const LARGER = 1.35;
const CORNER = 4.5;
/** The air that stays open inside a letter, in capitals: about a line of plastic and a half. */
const OPEN = 0.07;

/** How heavy the letters may be drawn, in capitals: lighter where the mouth of one of them would close
 *  and a G read as a 6. */
function weightOf(k: Kit, texts: string[], face: string): number {
  const parts = (s: Section) => {
    const full = s.grow(5 * OPEN);
    return `${full.islands().length} ${full.rings().length}`;
  };
  const letters = [...new Set(texts.join('').replace(/\s/g, ''))].map((c) => ({ c, own: parts(k.line(c, face, 10)) }));
  return [0.25, 0.23, 0.21, 0.19, 0.17].find((w) => letters.every(({ c, own }) => parts(chunkyLine(k, c, face, 10, 0, w)) === own)) ?? 0.15;
}

export const gift: Gift = {
  id: 'two-names',
  group: 'keychains',
  name: 'Two names',
  line: 'A heart between your names',
  words: [
    { key: 'you', label: 'Your name', sample: 'Leo', max: 12, role: 'you' },
    { key: 'them', label: 'Their name', sample: 'Mia', max: 12, role: 'them' },
  ],
  settings: [
    { kind: 'switch', key: 'border', label: 'Border', in: 'shape' },
    { kind: 'size', key: 'size', label: 'Height', min: 32, max: 60 },
    { kind: 'slide', key: 'thick', label: 'Thickness', in: 'size', min: 2.4, max: 6, step: 0.2 },
    { kind: 'font' },
    { kind: 'symbol', size: true, turn: true, and: true },
    { kind: 'ring' },
  ],
  slots: [{ key: 'body', label: 'Keychain' }, { key: 'text', label: 'Words' }],
  pair: 'night',
  defaults: { border: true, size: 44, thick: 3, font: 'bebas-neue', symbol: 'heart' },
  look: [-0.3, -1.1, 1.95],
  tests: [{ you: 'GREGORY', them: 'George' }, { them: '' }, { you: '', them: 'Christopher', symbol: 'none' }, { you: 'Al', them: 'Christopher' }, { you: 'Gypsy', them: 'Zoë', font: 'pacifico', symbol: 'infinity' }, { you: 'WWWWMMMMWWWW', font: 'archivo-black', size: 32 }, { symbol: 'and', font: 'pacifico' }, { ring: 'hole', hole: 8, slide: 20, you: 'I', them: 'J' }, { ring: 'hole', border: false, spot: 'left' }],
  build(k, v) {
    const typed = [v.you, v.them].map(String).filter((n) => k.has(n));
    const face = String(v.font);
    const H = Number(v.size);
    const M = v.border ? 4 : 3.2;
    const high = H - 2 * M;
    // Everything in capitals: the rows with their tails and accents, the symbol, and the air
    // round it. The capitals follow from the height, the same for both names.
    const weight = weightOf(k, typed, face);
    const sign = v.symbol === 'and' ? chunkyLine(k, '&', face, 0.12 * Number(v.symbolSize), 0, weight).turn(-Number(v.symbolTurn)) : sized(k, v, 10 * SIGN);
    if (!typed.length && !sign) return { pieces: [], problems: ['Type a name or pick a symbol.'] };
    const s = sign?.box();
    const gaps = Math.max(0, typed.length - (s ? 0 : 1));
    const lay = (apart: number) => {
      const plain = typed.map((n) => chunkyLine(k, n, face, 10, apart, weight));
      const long = Math.max(...plain.map((u) => u.box().w));
      const unit = plain.map((u) => u.scale(Math.min(LARGER, long / u.box().w)));
      const C = high / (unit.reduce((a, u) => a + u.box().h / 10, 0) + (s ? s.h / 10 : 0) + gaps * GAP);
      // Names too long for a keychain get smaller letters, and the symbol takes the room.
      const widest = Math.max(0, ...unit.map((u) => u.box().w / 10));
      return { unit, C, cap: Math.min(C, Math.max((2.7 * H - 2 * M) / widest, Math.min(5, (170 - 2 * M) / widest))) };
    };
    let set = lay(0);
    if (set.cap < SMALL) set = lay(AIR);
    const { unit, C, cap } = set;
    if (cap < 4.99) return { pieces: [], problems: ['These names are too long here. Shorten them or pick a narrower font.'] };
    // An eye the nozzle cannot draw is only a flaw.
    const rows = unit.map((u) => k.printable(u.scale(cap / 10), 1).fillHoles(0.2).simplify(0.015));
    const air = GAP * C;
    const room = Math.min(high - rows.reduce((a, r) => a + r.box().h, 0) - gaps * air, 2.2 * C);
    const mark = s && sign!.scale(Math.max(C / 10, Math.min(room / s.h, (1.7 * room) / s.w)));

    // From the top down: first name, symbol, second name.
    const stack = [...rows.slice(0, 1), ...(mark ? [mark] : []), ...rows.slice(1)];
    const wide = Math.max(13, ...stack.map((x) => x.box().w));
    const tall = stack.reduce((a, x) => a + x.box().h, (stack.length - 1) * air);
    let y = tall / 2;
    let ink = k.none();
    for (const x of stack) {
      const b = x.box();
      const at = x.move(-b.cx, y - b.y1);
      y -= b.h + air;
      ink = ink.add(at);
      if (x !== mark) continue;
      // Beside the symbol, a fine rule out to where the names end.
      const from = Math.max(b.w / 2, 0.7 * C) + 0.45 * C;
      const rule = wide / 2 - from;
      if (rule > 1.1 * C) ink = ink.add(...[-1, 1].map((e) => k.rect(rule, Math.max(1, 0.13 * C), 1, e * (from + rule / 2), at.box().cy)));
    }
    // A hole gets a strip of its own over the first name.
    const w = wide + 2 * M;
    const wall = v.border ? LINED : WALL + 0.6;
    const hole = Number(v.hole);
    const strip = v.ring === 'hole' ? hole + wall + 1.4 - M : 0;
    const tag = k.rect(w, tall + 2 * M + strip, CORNER, 0, strip / 2);
    const top = tall / 2 + M + strip;
    const side = Math.max(0, w / 2 - Math.max(7, strip ? hole / 2 + wall : 0));
    // In its strip a hole can be moved as far as the corners.
    const x = v.spot === 'left' ? -side : v.spot === 'right' ? side : 0;
    const slide = strip ? Math.min(side - x, Math.max(-side - x, Number(v.slide))) : v.slide!;
    const { shape, ring } = k.ring(tag, { ...v, slide }, { spots: { left: [-side, top], top: [0, top], right: [side, top] }, flare: 2.6, wall });
    const T = Number(v.thick);
    const names = k.plate(ink, T, k.raise + 0.6, { top: 0.4 });
    return {
      pieces: [{
        id: 'names',
        name: 'Two names',
        bodies: [
          { slot: 'body', name: 'Plate', solid: k.plate(k.pierce(shape, ring), 0, T, { top: 0.5, bottom: FOOT }) },
          { slot: 'text', name: 'Names', solid: v.border ? names.add(k.plate(edged(k, shape, ring).line, T, k.raise, { top: 0.25 })) : names },
        ],
      }],
      props: keyRing(k, ring, T),
    };
  },
};
