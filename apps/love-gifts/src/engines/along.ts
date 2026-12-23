// Places spread evenly along an outline: scallops, stitches, things set round a wall.
import { ringArea, type Section } from '../kit/section';

export interface Place {
  x: number;
  y: number;
  /** Which way is out, degrees. */
  out: number;
}

/** `n` places round the outside of a shape, evenly spaced, the first at its lowest point. */
export function along(s: Section, n: number): Place[] {
  const ring = s.rings().reduce((a, b) => (ringArea(b) > ringArea(a) ? b : a));
  const low = ring.reduce((m, p, i) => (p[1] < ring[m]![1] ? i : m), 0);
  const pts = [...ring.slice(low), ...ring.slice(0, low + 1)];
  const len: number[] = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  const all = len[len.length - 1]!;
  const out: Place[] = [];
  for (let i = 0, j = 1; i < n; i++) {
    const at = (all * i) / n;
    while (len[j]! < at) j++;
    const [a, b] = [pts[j - 1]!, pts[j]!];
    const t = (at - len[j - 1]!) / (len[j]! - len[j - 1]! || 1);
    out.push({ x: a[0] + t * (b[0] - a[0]), y: a[1] + t * (b[1] - a[1]), out: (Math.atan2(a[0] - b[0], b[1] - a[1]) * 180) / Math.PI });
  }
  return out;
}
