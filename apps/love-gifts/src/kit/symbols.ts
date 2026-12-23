// The house symbols, drawn to sit beside each other: same weight, same soft corners, all one
// solid shape that prints as small as 6 mm. Each is centred, its larger side `size`.
import type { Kit } from './kit';
import type { Section } from './section';

export const HOUSE_SYMBOLS = ['heart', 'star', 'paw', 'flower', 'infinity'] as const;

export function houseSymbol(k: Kit, id: string, size: number): Section | null {
  const fit = (s: Section) => s.fit(size, size);
  if (id === 'heart') return k.heart(size);
  if (id === 'star') {
    const pts = Array.from({ length: 10 }, (_, i): [number, number] => {
      const r = i % 2 ? 5.3 : 10;
      const a = (Math.PI * (i / 5 + 0.5));
      return [r * Math.cos(a), r * Math.sin(a)];
    });
    return fit(k.shape(pts).roundOut(1).roundIn(0.9));
  }
  if (id === 'paw') {
    const pad = k.curve([0, 1.6], [
      [[3, 1.6], [3.6, -1], [5.2, -2.8]],
      [[6.8, -4.8], [5.4, -7.6], [2.9, -7.2]],
      [[1.5, -7], [1, -6.7], [0, -6.7]],
      [[-1, -6.7], [-1.5, -7], [-2.9, -7.2]],
      [[-5.4, -7.6], [-6.8, -4.8], [-5.2, -2.8]],
      [[-3.6, -1], [-3, 1.6], [0, 1.6]],
    ]);
    const toe = (x: number, y: number, deg: number, s = 1) => k.circle(1).scale(1.85 * s, 2.6 * s).turn(deg).move(x, y);
    return fit(k.union(pad, toe(-2.45, 5.3, 8), toe(2.45, 5.3, -8), toe(-6.5, 1.7, 26, 0.94), toe(6.5, 1.7, -26, 0.94)));
  }
  if (id === 'flower') {
    const petal = k.circle(3.7, 0, 5.4);
    const petals = k.union(...[0, 72, 144, 216, 288].map((d) => petal.turn(d)));
    return fit(petals.add(k.circle(4.5)).roundIn(0.5).sub(k.circle(2.35)));
  }
  if (id === 'infinity') {
    const n = 120;
    const at = (t: number): [number, number] => {
      const d = 1 + Math.sin(t) ** 2;
      return [(10 * Math.cos(t)) / d, (11.5 * Math.sin(t) * Math.cos(t)) / d];
    };
    const dots = Array.from({ length: n }, (_, i) => k.circle(1.55, ...at((2 * Math.PI * i) / n), 20));
    const links = dots.map((d, i) => k.hull(d, dots[(i + 1) % n]!));
    return fit(k.union(...links).simplify(0.02));
  }
  return null;
}
