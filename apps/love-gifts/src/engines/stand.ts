// Names in a row: letters and a symbol set close on one line.
import type { Kit } from '../kit/kit';
import type { Section } from '../kit/section';
import { sturdy } from './date-song';

/** The least space between a symbol and a letter beside it, in capitals. */
const GAP = 0.13;

/** Words and symbols in a row, drawn once and then made in any size. A symbol comes drawn, for
 *  capitals 10 mm high; what is not there is passed over. */
export class NameLine {
  private readonly parts: { s: Section; letters: boolean; x: number }[] = [];
  /** Its width with capitals 1 mm high. */
  readonly width: number = 0;

  constructor(private readonly k: Kit, items: (string | Section | null | undefined)[], face: string) {
    let last: { sides: Side[]; letters: boolean; x: number } | null = null;
    for (const it of items) {
      if (!it) continue;
      const letters = typeof it === 'string';
      let s = letters ? k.line(it, face, 10).simplify(0.01) : it;
      if (s.empty()) continue;
      const b = s.box();
      s = s.move(-b.x0, letters ? 0 : 5 - b.cy);
      const sides = sidesOf(s);
      // A letter tucks in under the lobe of a heart: what counts is where the two come closest.
      let x = 0;
      if (last) {
        const end = Math.max(...last.sides.map((r) => r.x1));
        x = last.x + (letters && last.letters ? end + 5 : 10 * GAP + Math.max(...last.sides.map((r, i) => r.x1 - sides[i]!.x0), end * (letters ? 0.5 : 0.55)));
      }
      this.parts.push({ s, letters, x });
      this.width = Math.max(this.width, (x + b.w) / 10);
      last = { sides, letters, x };
    }
  }
  /** Capitals `cap` high on the line y = 0, strokes at least `stroke` wide, centred across. */
  at(cap: number, stroke: number): Section {
    return this.k.union(...this.parts.map((p) => (p.letters ? sturdy(p.s.scale(cap / 10), stroke) : p.s.scale(cap / 10)).move((p.x / 10 - this.width / 2) * cap)));
  }
}

interface Side {
  x0: number;
  x1: number;
}
/** How far a shape reaches left and right in each of a stack of thin slices, over the heights
 *  where letters and symbols stand side by side (capitals are 10 high here). */
function sidesOf(s: Section): Side[] {
  const out: Side[] = Array.from({ length: 60 }, () => ({ x0: Infinity, x1: -Infinity }));
  for (const r of s.rings()) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [p, q] = [r[j]!, r[i]!];
    const [lo, hi] = [Math.min(p[1], q[1]), Math.max(p[1], q[1])];
    for (let n = Math.max(0, Math.ceil((lo + 5) * 2)); n <= Math.min(59, Math.floor((hi + 5) * 2)); n++) {
      const x = q[1] === p[1] ? p[0] : p[0] + ((q[0] - p[0]) * (n / 2 - 5 - p[1])) / (q[1] - p[1]);
      out[n]!.x0 = Math.min(out[n]!.x0, x);
      out[n]!.x1 = Math.max(out[n]!.x1, x);
    }
  }
  return out;
}
