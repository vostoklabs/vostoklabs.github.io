// Letters standing on a plate that follows them: what the name keychains share.
import type { Values } from '../gift';
import { JOINED, type Kit } from '../kit/kit';
import { WALL, type Ring, type RingOptions, type Ringed } from '../kit/ring';
import type { Section } from '../kit/section';

/** The raised line: how far in from the edge, and how wide, mm. */
export const LINE = { inset: 0.95, width: 1 };

/** How wide the strokes of a word are on average, mm: its area over half its edge. */
export function strokeOf(s: Section): number {
  let edge = 0;
  for (const r of s.rings()) for (let i = 0; i < r.length; i++) {
    const [a, b] = [r[i]!, r[(i + 1) % r.length]!];
    edge += Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  return edge ? (2 * s.area()) / edge : 0;
}

/** Letters thickened by up to `most`, but never so far that a dot touches its letter, an eye closes
 *  or the mouth of a G does. */
export function thicken(s: Section, most: number): Section {
  const parts = (x: Section) => `${x.islands().length} ${x.rings().length}`;
  const own = parts(s);
  for (let i = 0, by = most; i < 5 && by > 0.02; i++, by *= 0.7) {
    const ink = s.grow(by);
    // Eyes and gaps must stay open wide enough to print, not only just open.
    if (parts(ink.grow(0.2)) === own) return ink;
  }
  return s;
}

/** A line of letters brought to one weight whatever the font: thin ones are thickened towards
 *  `weight` capitals wide and set that much further apart, heavy ones stay as drawn. On its
 *  baseline, from x = 0. `air`, in capitals, sets small letters further apart: gaps under a nozzle's
 *  width would close. */
export function chunkyLine(k: Kit, text: string, face: string, cap: number, air = 0, weight = 0.25): Section {
  const joined = JOINED.includes(face);
  const thin = k.line(text, face, cap);
  if (thin.empty()) return thin;
  const more = Math.max(0, Math.min(0.06 * cap, ((joined ? 0.8 : 1) * weight * cap - strokeOf(thin)) / 2));
  const set = joined ? thin : k.line(text, face, cap, ((2 * more + (0.01 + air) * cap) * k.capOf(face)) / cap);
  const ink = thicken(set.simplify(0.02), more);
  return ink.move(-ink.box().x0, 0);
}

/** A straight plate with round ends, by its edges. */
export interface Band {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** The band behind a row of letters: `margin` over the tallest and under the lowest of them, its ends
 *  half circles about as far from the first letter and the last. It is straight whatever the letters
 *  do: a tail or a tall one makes all of it taller, never a bump. */
export function bandOn(ink: Section, margin: number): Band {
  const b = ink.box();
  const R = b.h / 2 + margin;
  const near = R - 0.8 * margin;
  let [x0, x1] = [Math.min(b.x0 - margin, b.cx - R), Math.max(b.x1 + margin, b.cx + R)];
  // A letter that reaches into a corner needs the round end to start further out.
  for (const r of ink.rings()) for (const [x, y] of r) {
    const past = R - Math.sqrt(near ** 2 - (y - b.cy) ** 2);
    x0 = Math.min(x0, x - past);
    x1 = Math.max(x1, x + past);
  }
  return { x0, x1, y0: b.y0 - margin, y1: b.y1 + margin };
}
export const bandShape = (k: Kit, { x0, x1, y0, y1 }: Band): Section => k.rect(x1 - x0, y1 - y0, (y1 - y0) / 2, (x0 + x1) / 2, (y0 + y1) / 2);

/** The wall a hole needs where a raised line runs between it and the edge: `k.ring`'s `wall`. */
export const LINED = LINE.inset + LINE.width + 1.3;

/** A plate with its hole cut, and the raised line inside its edge. Round a tab the line closes to
 *  an eyelet; a hole inside the edge it leaves alone. */
export function edged(k: Kit, whole: Section, ring: Ring | null): { body: Section; line: Section } {
  let line = k.frame(whole, LINE.inset, LINE.width);
  if (ring?.kind === 'tab') {
    const hole = k.circle(ring.r + 0.25, ...ring.at);
    line = line.add(k.circle(ring.r + WALL - LINE.inset, ...ring.at).sub(hole)).roundIn(0.5).sub(hole);
  }
  return { body: k.pierce(whole, ring), line: line.simplify(0.02) };
}

/** The symbol beside or between letters: `size` high, and a wide one (Infinity) wider than that, so
 *  that it is not a small thing among large letters. */
export function sized(k: Kit, v: Values, size: number): Section | null {
  const flat = k.mark({ ...v, symbolTurn: 0 }, size)?.box();
  const s = flat && k.mark(v, size * Math.min(1.6, Math.max(1, flat.w / flat.h)));
  if (!s) return null;
  const b = s.box();
  return s.move(-b.cx, -b.cy);
}

/** The key ring of a plate that hugs its letters. A tab is k.ring's. For a hole there is no room
 *  between the letters and the edge, so the plate itself runs on as far as one needs. */
export function plateEnd(k: Kit, plate: Section, v: Values): Ringed {
  const b = plate.box();
  const slice = (x: number) => plate.and(k.rect(1, b.h * 2, 0, x, b.cy)).box();
  const spots: RingOptions['spots'] = { left: [b.x0 - 1, slice(b.x0 + 3).cy], right: [b.x1 + 1, slice(b.x1 - 3).cy] };
  const made = k.ring(plate, v.ring === 'hole' ? { ...v, ring: 'tab' } : v, { spots, flare: 3.6 });
  if (v.ring !== 'hole' || !made.ring) return made;
  const { at, out, r } = made.ring;
  const wall = r + WALL + 0.6;
  // At its ends the plate runs on as high as it is there; on its long sides it only swells.
  const high = slice(out[0] < 0 ? b.x0 + b.h * 0.4 : b.x1 - b.h * 0.4).h;
  const R = Math.max(wall, out[0] ** 2 * high * 0.5 + (1 - out[0] ** 2) * 9);
  const end = k.circle(R, at[0] - out[0] * (R - wall), at[1] - out[1] * (R - wall));
  const run = plate.add(k.hull(end, plate.and(k.circle(R + 6, ...at))));
  return { shape: run.add(run.roundIn(9).sub(plate.roundIn(9))).fillHoles().simplify(0.015), ring: made.ring };
}
