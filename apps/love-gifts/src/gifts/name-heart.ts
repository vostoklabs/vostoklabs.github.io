// A name across a full heart. A fine line follows the edge, and turns into the eyelet of a tab.
import type { Gift } from '../gift';
import { BACK_LOOK, BACK_WORD, onBack } from '../engines/back';
import { FORMS, formed, onHeart, weight } from '../engines/hearts';
import { LINED, edged, sized } from '../engines/lettering';
import { FOOT } from '../kit/kit';
import { keyRing } from '../kit/props';
import type { Section } from '../kit/section';

/** The least a symbol under a name is worth, mm. */
const SMALL = 6;

export const gift: Gift = {
  id: 'name-heart',
  group: 'keychains',
  name: 'Heart keychain',
  line: 'A name across a heart',
  words: [{ key: 'name', label: 'Name', sample: 'Emma', max: 12, role: 'name', more: true }, BACK_WORD],
  settings: [
    { kind: 'shape', options: [{ id: 'classic', label: 'Classic' }, { id: 'round', label: 'Round' }, { id: 'wide', label: 'Wide' }] },
    { kind: 'switch', key: 'border', label: 'Border', in: 'shape' },
    { kind: 'size', key: 'size', label: 'Width', min: 40, max: 75 },
    { kind: 'slide', key: 'thick', label: 'Thickness', in: 'size', min: 2.4, max: 6, step: 0.2 },
    { kind: 'font', size: true, turn: true },
    { kind: 'symbol', size: true, turn: true },
    { kind: 'ring' },
    BACK_LOOK,
  ],
  slots: [{ key: 'body', label: 'Heart' }, { key: 'text', label: 'Words' }],
  pair: 'classic',
  defaults: { shape: 'classic', border: true, size: 54, thick: 3.2, font: 'pacifico', symbol: 'heart', ring: 'hole' },
  look: [-0.25, -1.15, 1.9],
  tests: [{ shape: 'wide', spot: 'left' }, { shape: 'round', spot: 'right', name: 'Christopher' }, { name: 'Christopher', size: 40 }, { name: 'Mary Ann', spot: 'left', ring: 'hole' }, { name: '', spot: 'right' }, { size: 40, spot: 'left', shape: 'wide' }, { textTurn: -20, name: 'Christopher', ring: 'hole' }, { back: 'Since 14.02.2024\nyou and me', backLook: 'color' }, { back: 'Always', ring: 'hole', spot: 'left' }],
  build(k, v) {
    const T = Number(v.thick);
    const form = FORMS[String(v.shape)] ?? FORMS.classic!;
    const drawn = k.grow(Number(v.size), 75, (W) => {
      const heart = formed(k, W, form);
      // On a lobe the ring sits at its top, where a heart is hung from one side.
      const { shape, ring } = k.ring(heart, v, { spots: { left: [-W * form.loop * 1.35, W], right: [W * form.loop * 1.35, W] }, wall: v.border ? LINED : undefined });
      const inner = heart.grow(v.border ? -4.2 : -3.2);
      const free = k.clear(inner, ring, 2);
      const [, mid] = weight(heart);
      const on = { shape, ring, inner };
      if (!k.has(v.name)) {
        const symbol = sized(k, v, W * 0.42);
        return { ...on, ink: symbol ? alone(symbol, free, mid, W) : k.none(), left: false };
      }
      const name = (room: Section) => onHeart(k, String(v.name), String(v.font), room, mid, W, k.how(v));
      const only = name(free);
      if (!only) return null;
      // The symbol goes under the name, as low as it must and as high as it may. It gets smaller
      // where the name would, and is left off where there is no room for both.
      const mark = sized(k, v, W * 0.14);
      const gap = W * 0.045;
      const edge = heart.grow(v.border ? -3.6 : -2.8);
      for (const by of mark ? [1, 0.85, 0.7] : []) {
        const m = mark!.scale(by);
        const s = m.box();
        if (by < 1 && Math.max(s.w, s.h) < SMALL) break;
        let low = edge.box().y0 + s.h / 2;
        while (low < mid && !edge.holds(m.move(0, low), 0.05)) low += 0.4;
        const both = name(free.and(k.rect(W * 3, W * 3, 0, 0, low + s.h / 2 + gap + W * 1.5)));
        if (!both || both.cap < only.cap * (by < 1 ? 0.6 : 0.75)) continue;
        return { ...on, ink: both.shape.add(m.move(0, Math.max(low, both.shape.box().y0 - gap - s.h / 2))), left: false };
      }
      return { ...on, ink: only.shape, left: !!mark };
    });
    if (!drawn) return { pieces: [], problems: ['This name is too long here. Shorten it or pick a narrower font.'] };
    const { shape, ring, inner, ink, left } = drawn.made;
    const line = v.border ? edged(k, shape, ring).line : k.none();
    const model = {
      pieces: [{
        id: 'heart',
        name: 'Heart keychain',
        bodies: [
          { slot: 'body', name: 'Heart', solid: k.plate(k.pierce(shape, ring), 0, T, { top: 0.5, bottom: FOOT }) },
          { slot: 'text', name: 'Name', solid: k.plate(line.add(ink), T, k.raise, { top: 0.25 }) },
        ],
      }],
      props: keyRing(k, ring, T),
      ...(left ? { note: 'No room for the symbol' } : {}),
    };
    return onBack(k, v, model, [k.clear(inner, ring)], { slot: 'text' });
  },
};

/** A symbol on a heart without a name: in its middle, or as near and as large as a hole lets it. */
function alone(symbol: Section, free: Section, mid: number, W: number): Section {
  for (let by = 1; by > 0.3; by -= 0.06) for (let y = mid + W * 0.02; y > mid - W * 0.1; y -= 0.5) {
    const at = symbol.scale(by).move(0, y);
    if (free.holds(at)) return at;
  }
  return symbol.scale(0.3).move(0, mid - W * 0.1);
}
