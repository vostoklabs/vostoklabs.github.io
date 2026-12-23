// Words with symbols among them. To whoever draws on with it, it is one shape like any other; but it
// remembers which part of it is letters, and how high its capitals have become. So a symbol stays as
// it was drawn where letters are made bolder, which would close its eyes, and the build can ask how
// large each symbol came out in the end.
import { Section, type Box2, type Ring } from './section';

/** Letters are made bolder by less than this, mm; what grows by more is the plate or the air round
 *  the words. */
const BOLDER = 0.7;

/** How high the capitals beside each symbol are, mm, by its character. */
export type Beside = ReadonlyMap<string, number>;

/** A shape as it is, without what it remembers. */
export const flat = (s: Section): Section => (s instanceof Written ? s.whole : s);

export class Written extends Section {
  readonly whole: Section;
  /** `used` is told of the capitals whenever the outline goes into something that is not words. */
  constructor(readonly letters: Section, readonly symbols: Section, readonly beside: Beside, private readonly used: (b: Beside) => void) {
    super(letters.w, letters.keep, null);
    this.whole = symbols.empty() ? letters : letters.add(symbols);
    Object.defineProperty(this, 'cs', { get: () => (used(beside), this.whole.cs) });
  }

  /** The same done to the letters and to the symbols. */
  private each(make: (s: Section) => Section, by = 1): Written {
    const beside = by === 1 ? this.beside : new Map([...this.beside].map(([c, cap]) => [c, cap * by]));
    return new Written(make(this.letters), make(this.symbols), beside, this.used);
  }
  /** Done to the letters alone. */
  bolder(make: (letters: Section) => Section): Written {
    return new Written(make(this.letters), this.symbols, this.beside, this.used);
  }
  /** A shape made of these words that is no longer letters and symbols apart. */
  private made(s: Section): Written {
    return new Written(s, s.sub(s), this.beside, this.used);
  }

  override add(...o: Section[]): Section {
    const all = [this, ...o];
    const words = all.filter((s) => s instanceof Written);
    const beside = new Map<string, number>();
    for (const w of words) for (const [c, cap] of w.beside) beside.set(c, Math.min(cap, beside.get(c) ?? Infinity));
    const [a, ...rest] = all.map((s) => (s instanceof Written ? s.letters : s));
    const [b, ...more] = words.map((w) => w.symbols);
    return new Written(a!.add(...rest), b!.add(...more), beside, this.used);
  }
  override sub(...o: Section[]): Section {
    return this.each((s) => s.sub(...o.map(flat)));
  }
  override and(o: Section): Section {
    return this.each((s) => s.and(flat(o)));
  }
  override grow(d: number): Section {
    return d < BOLDER ? this.bolder((s) => s.grow(d)) : this.whole.grow(d);
  }
  override growSharp(d: number, limit?: number): Section {
    return d < BOLDER ? this.bolder((s) => s.growSharp(d, limit)) : this.whole.growSharp(d, limit);
  }
  override move(x: number, y = 0): Section {
    return this.each((s) => s.move(x, y));
  }
  override turn(deg: number): Section {
    return this.each((s) => s.turn(deg));
  }
  override scale(x: number, y = x): Section {
    return this.each((s) => s.scale(x, y), Math.min(Math.abs(x), Math.abs(y)));
  }
  override flipX(): Section {
    return this.each((s) => s.flipX());
  }
  override flipY(): Section {
    return this.each((s) => s.flipY());
  }
  override simplify(eps?: number): Section {
    return this.each((s) => s.simplify(eps));
  }
  override fillHoles(maxArea?: number): Section {
    return this.made(this.whole.fillHoles(maxArea));
  }
  override islands(): Section[] {
    return this.whole.islands().map((s) => this.made(s));
  }

  override empty(): boolean {
    return this.whole.empty();
  }
  override area(): number {
    return this.whole.area();
  }
  override box(): Box2 {
    return this.whole.box();
  }
  override rings(): Ring[] {
    this.used(this.beside);
    return this.whole.rings();
  }
}
