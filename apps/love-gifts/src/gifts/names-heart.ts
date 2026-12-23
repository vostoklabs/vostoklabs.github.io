// Two names across an open heart that stands planted in a small base. Heart and base print lying on
// their backs: they are then strong, and all the letters are the last layers, one change of filament.
import { sturdy } from '../engines/date-song';
import { weight } from '../engines/hearts';
import { acrossHeart, byThemselves, isBlank, namesOf } from '../engines/names';
import type { Gift } from '../gift';
import { FOOT } from '../kit/kit';

/** Air on each side of the tab in its socket, mm, and how much more of it front to back, where the
 *  socket prints with a ceiling that sags a little. */
const FIT: Record<string, number> = { loose: 0.3, normal: 0.2, tight: 0.12 };
const SAG = 0.1;
/** Two ribs on the front of the tab and a bump on each side are this much too thick for the socket:
 *  they are what gets squeezed, and the heart does not rock. */
const SQUEEZE = 0.1;
/** It stands until it leans this far, forward or back, degrees. */
const TIPS = 17;
/** The soft front edge of the base, and the least capital on it. */
const EDGE = 1.6;
const SMALL = 5;
/** How far the heart goes into the base, mm. */
const sunk = (W: number) => Math.max(6, W * 0.062);
const layer = (n: number) => Math.round(n / 0.2) * 0.2;

export const gift: Gift = {
  id: 'names-heart',
  group: 'signs',
  name: 'Standing names',
  line: 'Two names on a small base',
  words: [
    { key: 'you', label: 'Your name', sample: 'Leo', max: 12, role: 'you' },
    { key: 'them', label: 'Their name', sample: 'Mia', max: 12, role: 'them' },
    { key: 'base', label: 'On the base', sample: 'Since 2024', max: 20 },
  ],
  settings: [
    { kind: 'shape', options: [{ id: 'heart', label: 'Heart ring' }, { id: 'names', label: 'Names' }] },
    { kind: 'size', key: 'size', label: 'Width', min: 80, max: 200 },
    { kind: 'font' },
    { kind: 'pick', key: 'rows', label: 'Names', in: 'text', options: [{ id: 'auto', label: 'Auto' }, { id: 'one', label: 'One line' }, { id: 'two', label: 'Two lines' }], when: (v) => namesOf(v).length > 1 },
    { kind: 'symbol', size: true, turn: true, and: true },
    { kind: 'fit' },
  ],
  slots: [{ key: 'heart', label: 'Outline' }, { key: 'text', label: 'Words' }],
  pair: 'classic',
  defaults: { size: 120, font: 'pacifico', symbol: 'heart' },
  views: [{ id: 'standing', label: 'Standing' }],
  look: [0.75, -1.25, 0.3],
  // The socket's ceiling is held on three sides; what is squeezed holds the heart.
  limits: { press: 6, bridge: 20 },
  tests: [
    { you: 'Christopher', them: 'Alexandria' },
    { you: 'Christopher', them: 'Alexandria', symbol: 'and', shape: 'names' },
    { you: 'Peggy', them: 'Jorge', shape: 'names', rows: 'two' },
    { you: 'Al', them: '', symbol: 'none' },
    { you: '', them: '', shape: 'names', base: '' },
    { you: 'Grandma', them: '', size: 80, base: 'Our very first home!' },
    { size: 200, fit: 'tight', shape: 'names' },
  ],
  build(k, v) {
    const ringed = v.shape !== 'names';
    if (!ringed && isBlank(v)) return { pieces: [], problems: ['Type a name or pick a symbol.'] };
    const said = String(v.base ?? '').trim();
    const line = said ? k.line(said, String(v.font), 10).centre() : k.none();
    const text = line.box();
    const drawn = k.grow(Number(v.size), 200, (W) => {
      if (!line.empty() && (text.w * SMALL) / 10 > W - 12) return null;
      // Names by themselves leave a little of the base to see on both sides.
      return ringed ? acrossHeart(k, v, W, (heart) => Math.max(6, heart * 0.075), sunk(W)) : byThemselves(k, v, W - 8, 1.22);
    });
    if (!drawn) return { pieces: [], problems: ['These names are too long here. Shorten them or pick a narrower font.'] };
    const { size: W, made: { ink, back, heart } } = drawn;
    const T = layer(Math.max(5, W * 0.058));
    const b = back.box();

    // Where the top of the base is. The heart goes a little way into it, so it seems to grow out of it;
    // the band of names by themselves lies on it, and what is round or pointed underneath goes in until
    // it stands on enough.
    const at = (y: number) => back.and(k.rect(W * 2, 0.2, 0, 0, y + 0.1)).box();
    let top = heart ? heart.box().y0 + sunk(W) : b.y0 + 0.4;
    while (!heart && top < b.y0 + 3 && at(top).w < 30) top += 0.4;
    const deep = heart ? Math.max(11, W * 0.085) : Math.max(7, Math.min(11, b.h * 0.16));
    const seat = at(top);
    const wide = heart ? seat.w : Math.min(Math.max(seat.w - 6, Math.min(seat.w, 14)), 40);
    // Narrower at its tip, to find the socket.
    const tab = k.hull(k.rect(wide, deep - 1.5, 0, seat.cx, top + 0.5 - (deep - 1.5) / 2), k.rect(wide - 1.4, 1, 0, seat.cx, top - deep + 0.5));
    const body = back.and(k.rect(W * 3, W * 3, 0, 0, top + W * 1.5)).add(tab);

    const H = layer(deep + 3.4);
    const cap = Math.min(Math.max(8, W * 0.06), (10 * (H - 4.6)) / Math.max(1, text.h), (10 * (W - 12)) / Math.max(1, text.w));
    const small = line.empty() ? null : sturdy(line.scale(cap / 10), 0.9);
    const L = Math.min(W, Math.max(ringed ? W * 0.86 : b.w + 8, (small?.box().w ?? 0) + 12));

    // Deep enough not to fall. The base is counted at a bit over half its volume, as it prints hollow.
    const RISE = k.raise + 0.4;
    const parts = [[body, T], [ink, RISE]] as const;
    const mass = parts.reduce((sum, [s, t]) => sum + s.area() * t, 0);
    const high = parts.reduce((sum, [s, t]) => sum + s.area() * t * weight(s)[1], 0) / mass - top + H;
    let D = 16;
    for (; D < 70; D += 1) {
      const half = L * D * H * 0.3;
      if ((D / 2 - EDGE) / ((mass * high + (half * H) / 2) / (mass + half)) > Math.tan((TIPS * Math.PI) / 180)) break;
    }
    D = layer(D);

    const gap = FIT[String(v.fit)] ?? FIT.normal!;
    const rear = layer((D - T - RISE) / 2); // from the back of the base to the back of the heart
    const bumps = [-1, 1].map((e) => k.prism(k.circle(0.9, seat.cx + e * (wide / 2 + gap + SQUEEZE - 0.9), top - 2.6), FOOT, T - 1 - FOOT));
    const ribs = [-1, 1].map((e) => k.prism(k.rect(1, Math.min(8, deep - 3), 0.4, seat.cx + e * wide * 0.3, top - deep / 2 - 0.6), T - 0.1, 0.1 + gap + SAG + SQUEEZE));
    const plate = k.plate(body, 0, T, { top: 1, bottom: FOOT }).add(...bumps, ...ribs);
    const letters = k.plate(ink, T, RISE, { top: 0.5 });
    const socket = k.block(wide + 2 * gap, deep + 1.4, T + gap + SAG, [seat.cx, H - deep / 2 + 0.3, rear - 0.1]);
    const base = k.plate(k.rect(L, H, 3.4, 0, H / 2), 0, D, { top: EDGE, bottom: { r: 1, kind: 'chamfer' } }).sub(socket);
    const up = H + 8 + deep - top;
    return {
      pieces: [
        {
          id: 'heart',
          name: ringed ? 'Heart' : 'Names',
          show: { standing: { turn: [90, 0, 0], move: [0, D / 2 - rear, H - top - up] } },
          bodies: [{ slot: 'heart', name: 'Outline', solid: plate.move(0, up) }, { slot: 'text', name: 'Names', solid: letters.move(0, up) }],
        },
        {
          id: 'base',
          name: 'Base',
          show: { standing: { turn: [90, 0, 0], move: [0, D / 2, 0] } },
          bodies: [{ slot: 'text', name: 'Base', solid: base }, ...(small ? [{ slot: 'heart', name: 'Words', solid: k.plate(small.move(0, H / 2), D, k.raise, { top: { r: 0.2, kind: 'chamfer' } }) }] : [])],
        },
      ],
      size: `${Math.round(Math.max(b.w, L))} mm wide, ${Math.round(H - top + b.y1)} mm high`,
    };
  },
};
