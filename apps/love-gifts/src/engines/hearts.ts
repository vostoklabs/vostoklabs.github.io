// Hearts that carry a name: their forms, and how the name sits on them.
import { strokeOf, thicken } from './lettering';
import { JOINED, type Kit } from '../kit/kit';
import type { Pt, Section } from '../kit/section';

export interface Form {
  /** Height over width. */
  tall: number;
  /** Rounding of the point, share of the width. */
  tip: number;
  /** Height of the notch, middle of a lobe, widest place: shares of the height and the width. */
  dip: number;
  lobe: number;
  side: number;
  /** The two controls of the long curve down to the point: fuller is a rounder belly. */
  hip: number;
  belly: Pt;
  /** How far to the side a loop on one lobe sits, share of the width. */
  loop: number;
}
/** Three hearts one can tell apart at a glance: the house heart, a plump one with hardly a point,
 *  and a low one with wide lobes. */
export const FORMS: Record<string, Form> = {
  classic: { tall: 0.94, tip: 0.045, dip: 0.765, lobe: 0.252, side: 0.7, hip: 0.46, belly: [0.215, 0.165], loop: 0.19 },
  round: { tall: 0.9, tip: 0.13, dip: 0.8, lobe: 0.245, side: 0.62, hip: 0.32, belly: [0.265, 0.06], loop: 0.2 },
  wide: { tall: 0.74, tip: 0.05, dip: 0.72, lobe: 0.275, side: 0.68, hip: 0.42, belly: [0.23, 0.19], loop: 0.14 },
};

/** The heart `w` wide, centred on its bounds. */
export function formed(k: Kit, w: number, f: Form): Section {
  const half = (m: number): Pt[] => [[0.03 * m, f.dip + 0.13], [(f.lobe - 0.127) * m, 1], [f.lobe * m, 1], [(f.lobe + 0.15) * m, 1], [0.5 * m, f.side + 0.188], [0.5 * m, f.side], [0.5 * m, f.hip], [f.belly[0] * m, f.belly[1]], [0, 0]];
  const r = half(1);
  const l = half(-1);
  const s = k.curve([0, f.dip], [
    [r[0]!, r[1]!, r[2]!], [r[3]!, r[4]!, r[5]!], [r[6]!, r[7]!, r[8]!],
    [l[7]!, l[6]!, l[5]!], [l[4]!, l[3]!, l[2]!], [l[1]!, l[0]!, [0, f.dip]],
  ]).scale(w, w * f.tall).roundOut(f.tip * w).roundIn(w * 0.02);
  const b = s.box();
  return s.move(-b.cx, -b.cy).scale(w / b.w).simplify(0.006);
}

/** The name where the heart holds it largest, as the customer turned and sized it (`k.how`), and
 *  how high its capitals are. */
export function onHeart(k: Kit, name: string, face: string, room: Section, mid: number, W: number, how: { turn: number; size: number }): { shape: Section; cap: number } | null {
  // From the top down: of two places that hold it equally well, the higher one is taken. Under a
  // hole a short name finds its room further down.
  const best = k.words(name, face, room, { lines: 2, max: W * 0.27, stroke: 0, y0: mid + W * 0.05, y1: mid - W * 0.13, ...how });
  if (!best) return null;
  // Light fonts are thickened a little, so every font holds its own on the heart.
  const letters = best.shape.simplify(0.02);
  const weight = best.cap * (JOINED.includes(face) ? 0.17 : 0.2);
  const more = Math.max(0, Math.min(best.cap * 0.03, (weight - strokeOf(letters)) / 2));
  return { shape: k.printable(more > 0.03 ? thicken(letters, more) : letters).simplify(0.015), cap: best.cap };
}

/** The middle of a shape's weight. */
export function weight(s: Section): Pt {
  let a = 0;
  let x = 0;
  let y = 0;
  for (const r of s.rings()) for (let i = 0; i < r.length; i++) {
    const [p, q] = [r[i]!, r[(i + 1) % r.length]!];
    const c = p[0] * q[1] - q[0] * p[1];
    a += c;
    x += (p[0] + q[0]) * c;
    y += (p[1] + q[1]) * c;
  }
  return [x / (3 * a), y / (3 * a)];
}
