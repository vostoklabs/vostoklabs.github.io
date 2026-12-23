// Will it print? A gift is cut into layers the way a slicer does it, and every layer is asked the
// questions that decide a print: is anything starting in mid-air, does anything reach out too far
// over nothing, is anything thinner than a line. The tests and the picture maker both run it.
import type { Gift, Model, Pose, Values } from '../gift';
import { LAYER } from './kit';
import type { Kit } from './kit';
import { kindsOf, spotsOf } from './build';
import { WITH_RING } from './props';
import { RING_HOLE } from './ring';
import { isPrinted } from '../words';
import type { Section } from './section';
import type { Solid } from './solid';

export interface CheckOptions {
  /** Longest reach over nothing, mm, between two supports (a bridge). */
  bridge?: number;
  /** Closest two loose solids may come, mm. */
  gap?: number;
  /** Most two parts put together in a view may cut into each other, mm3. */
  press?: number;
}

/** What is wrong with a built gift, in words. Empty: it prints. */
export function checkModel(gift: Gift, m: Model, k: Kit, o: CheckOptions = {}): string[] {
  const bad: string[] = [];
  const wholes: { name: string; s: Solid }[] = [];
  for (const p of m.pieces) {
    const bodies = p.bodies.filter((b) => !b.solid.empty());
    if (!bodies.length) { bad.push(`${p.name}: empty`); continue; }
    for (const b of bodies) {
      const st = b.solid.m.status();
      if (st !== 'NoError') bad.push(`${p.name}/${b.name}: ${st}`);
      if (!gift.slots.some((c) => c.key === b.slot)) bad.push(`${p.name}/${b.name}: no colour called ${b.slot}`);
    }
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
      const v = bodies[i]!.solid.and(bodies[j]!.solid).volume();
      if (v > 0.05) bad.push(`${p.name}: ${bodies[i]!.name} and ${bodies[j]!.name} overlap by ${v.toFixed(2)} mm3`);
    }
    const whole = k.join(...bodies.map((b) => b.solid));
    wholes.push({ name: p.name, s: whole });
    const loose = whole.m.decompose().map((x: any) => k.solid(x)) as Solid[];
    const real = loose.filter((s) => s.volume() > 0.02);
    if (real.length !== (p.moving ?? 1)) bad.push(`${p.name}: ${real.length} separate solids, expected ${p.moving ?? 1}`);
    for (let i = 0; i < real.length; i++) for (let j = i + 1; j < real.length && real.length < 14; j++) {
      const g = real[i]!.m.minGap(real[j]!.m, 1);
      if (g < (o.gap ?? 0.2) - 0.001) bad.push(`${p.name}: two moving solids only ${g.toFixed(2)} mm apart`);
    }
    bad.push(...layers(p.name, whole, k, o.bridge ?? 12));
    for (const b of bodies) {
      // Raised colour: a line thinner than the nozzle vanishes, one under 0.6 breaks up.
      const bx = b.solid.box();
      const mid = k.sec(b.solid.m.slice((bx.min[2] + bx.max[2]) / 2));
      const thin = mid.sub(mid.grow(-0.29).grow(0.33)).area();
      if (thin > Math.max(0.5, mid.area() * 0.05)) bad.push(`${p.name}/${b.name}: ${thin.toFixed(1)} mm2 of ${mid.area().toFixed(0)} is thinner than 0.6 mm`);
    }
  }
  for (let i = 0; i < wholes.length; i++) for (let j = i + 1; j < wholes.length; j++) {
    const g = wholes[i]!.s.m.minGap(wholes[j]!.s.m, 3);
    if (g < 2) bad.push(`${wholes[i]!.name} and ${wholes[j]!.name} are ${g.toFixed(2)} mm apart on the plate`);
  }
  // A key ring goes through its hole and round the edge, and touches nothing.
  for (const q of m.props ?? []) {
    if (!q.views?.includes(WITH_RING) || q.finish !== 'metal') continue;
    for (const p of m.pieces) for (const b of p.bodies) {
      if (b.solid.empty()) continue;
      const v = moved(b.solid, b.show?.[WITH_RING] ?? p.show?.[WITH_RING]).and(q.solid).volume();
      if (v > 1.5) bad.push(`the key ring runs through ${p.name}/${b.name} (${v.toFixed(1)} mm3)`);
    }
  }
  // Put together as each view shows it, nothing may pass through anything else.
  const posed = m.pieces.flatMap((p) => [p.show, ...p.bodies.map((b) => b.show)]).flatMap((show) => Object.keys(show ?? {}));
  for (const view of new Set([...(gift.views ?? []).map((x) => x.id), ...posed])) {
    const parts = m.pieces.flatMap((p) => p.bodies.filter((b) => !b.solid.empty()).map((b) => ({ name: `${p.name}/${b.name}`, s: moved(b.solid, b.show?.[view] ?? p.show?.[view]) })));
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      const v = parts[i]!.s.and(parts[j]!.s).volume();
      if (v > (o.press ?? 0.3)) bad.push(`view ${view}: ${parts[i]!.name} and ${parts[j]!.name} pass through each other (${v.toFixed(1)} mm3)`);
    }
  }
  return [...new Set(bad)];
}

/** A solid where a pose puts it. */
export const moved = (s: Solid, p?: Pose): Solid => {
  if (!p) return s;
  const a = p.about ?? [0, 0, 0];
  const t = p.move ?? [0, 0, 0];
  return s.move(-a[0], -a[1], -a[2]).turn(...(p.turn ?? [0, 0, 0])).move(a[0] + t[0], a[1] + t[1], a[2] + t[2]);
};

/** Symbols of the library worth trying on every gift: fine leaves, many holes, a long thin one; and
 *  two of one piece, for the gifts that take only those. */
export const HARD_SYMBOLS = ['fluent:rose', 'vostok:teddy-bear', 'material:key', 'tabler:moon', 'tabler:bolt'];

/** Values that try a gift hard: no words, one letter, the longest words, another alphabet, every
 *  setting at each end, every shape, one colour. */
export function hardValues(g: Gift): Values[] {
  const out: Values[] = [];
  const text = g.words.filter((w) => !['day', 'month', 'year', 'link'].includes(w.kind ?? 'line'));
  const fill = (f: (w: Gift['words'][number]) => string) => Object.fromEntries(text.map((w) => [w.key, f(w)]));
  if (text.length) {
    const long = (n: number, src: string) => src.repeat(4).slice(0, n).trim();
    const many = (w: Gift['words'][number], line: string) => (w.kind === 'list' ? Array(Math.min(5, w.rows ?? 5)).fill(line).join('\n') : line);
    out.push(fill(() => ''), fill((w) => many(w, 'I')), fill((w) => many(w, long(w.max, w.role ? 'Christopher-James' : 'WONDERFUL morning my Love '))), fill((w) => many(w, long(w.max, w.role ? 'WWWWMMMMWWWW' : 'Gypsy quay jog '))), fill((w) => many(w, long(Math.min(w.max, 9), 'Zoë ♥ Ağ'))));
  }
  for (const s of g.settings) {
    if (s.kind === 'size') out.push({ [s.key]: s.min }, { [s.key]: s.max });
    if (s.kind === 'shape') for (const o of s.options) out.push({ shape: o.id });
    if (s.kind === 'ring') {
      const [small, wide] = s.hole ?? RING_HOLE;
      if (s.fixed) out.push(...kindsOf(s).map((ring) => ({ ring })));
      else for (const ring of kindsOf(s)) for (const spot of ring === 'none' ? [] : spotsOf(s)) out.push({ ring, spot }, { ring, spot, slide: -8, hole: wide }, { ring, spot, slide: 11, hole: small });
      if (kindsOf(s).includes('none')) out.push({ ring: 'none' });
    }
    if (s.kind === 'pick' || s.kind === 'pattern') for (const o of s.options) out.push({ [s.key]: o.id });
    if (s.kind === 'switch') out.push({ [s.key]: true }, { [s.key]: false });
    if (s.kind === 'slide') out.push({ [s.key]: s.min }, { [s.key]: s.max });
    if (s.kind === 'fit') out.push({ fit: 'loose' }, { fit: 'tight' });
    if (s.kind === 'symbol') for (const o of ['star', 'paw', 'flower', 'infinity', ...(s.solid ? HARD_SYMBOLS.slice(3) : HARD_SYMBOLS.slice(0, 3)), ...(s.always ? [] : ['none'])]) out.push({ symbol: o });
    if (s.kind === 'symbol' && s.size) out.push({ symbolSize: 50 }, { symbolSize: 200 });
    if (s.kind === 'symbol' && s.turn) out.push({ symbolTurn: 45 }, { symbolTurn: -90, ...(s.size && { symbolSize: 200 }) });
    if (s.kind === 'font') for (const o of ['pacifico', 'bebas-neue', 'fredoka', 'dancing-script', 'archivo-black']) out.push({ font: o });
    if (s.kind === 'font' && s.size) out.push({ textSize: 50 }, { textSize: 150 });
    if (s.kind === 'font' && s.turn) out.push({ textTurn: 90 }, { textTurn: -35 }, { textTurn: 20, ...(s.size && { textSize: 150 }) });
  }
  // Symbols among the words, in one row and where a line breaks, small and large.
  const names = g.words.filter(isPrinted);
  if (names.length) {
    const [a, b, c] = HARD_SYMBOLS.map((_, i) => String.fromCodePoint(0xf0000 + i));
    const sized = g.settings.some((s) => s.kind === 'font' && s.size);
    for (const n of [70, 100, 150]) for (const textSize of n === 70 && sized ? [50, 100] : [100]) out.push({
      ...Object.fromEntries(names.map((w) => [w.key, w.kind === 'list' ? `${b}HUG ME${c}\nYou ${a} find my ${b} keys\n${a} ${c}` : [...(w.role || w.max < 12 ? `Mi${a}` : `Our ${a} gg ${b} day`)].slice(0, w.max).join('')])),
      ...(sized && { textSize }), textSymbols: [a, b, c].map((x, i) => `${x!.codePointAt(0)!.toString(16)} ${HARD_SYMBOLS[i]} ${n} 0`).join('\n'),
    });
  }
  // Everything at its largest at once: where words, symbol and hole would meet.
  const most: Values = {};
  for (const s of g.settings) {
    if (s.kind === 'font') Object.assign(most, s.size && { textSize: 150 }, s.turn && { textTurn: 30 });
    if (s.kind === 'symbol') Object.assign(most, s.size && { symbolSize: 200 }, s.turn && { symbolTurn: 25 });
    if (s.kind === 'ring' && !s.fixed) Object.assign(most, { ring: kindsOf(s).includes('hole') ? 'hole' : 'tab', hole: (s.hole ?? RING_HOLE)[1] });
  }
  if (Object.keys(most).length > 1) out.push(most, { ...most, ...fill((w) => 'Christopher'.slice(0, w.max)) });
  if (g.slots.length > 1) out.push(Object.fromEntries(g.slots.map((s) => [s.key, '#c8102e'])));
  return out;
}

function layers(name: string, s: Solid, k: Kit, bridge: number): string[] {
  const b = s.box();
  const bad: string[] = [];
  if (Math.abs(b.min[2]) > 0.005) bad.push(`${name}: its lowest point is at z ${b.min[2].toFixed(3)}, not on the plate`);
  const n = Math.min(900, Math.ceil((b.max[2] - 0.02) / LAYER));
  let below: Section | null = null;
  let worst = 0;
  let worstZ = 0;
  let air = 0;
  let airZ = 0;
  let lean = 0;
  let leanMost = 0;
  let leanZ = 0;
  for (let i = 0; i < n; i++) {
    const z = (i + 0.5) * LAYER;
    if (z >= b.max[2]) break;
    const now: Section = k.sec(s.m.slice(z)).simplify(0.01);
    if (i === 0 && now.area() < 12) bad.push(`${name}: only ${now.area().toFixed(1)} mm2 touches the plate`);
    if (below) {
      // 0.25 out per 0.2 up is steeper than any printer minds.
      const hang = now.sub(below.grow(0.25));
      lean = hang.area() > 0.4 ? lean + 1 : 0;
      if (lean > leanMost) { leanMost = lean; leanZ = z; }
      if (hang.area() > 0.3) {
        for (const isle of now.islands()) {
          if (isle.area() > 0.15 && isle.and(below).area() < 0.02) { air++; airZ = airZ || z; }
        }
        for (const h of hang.islands()) {
          if (h.area() < 0.3) continue;
          // Half its narrowest reach: how far it can shrink before it is gone.
          let lo = 0;
          let hi = 40;
          for (let q = 0; q < 9; q++) { const mid: number = (lo + hi) / 2; if (h.grow(-mid).area() > 0.01) lo = mid; else hi = mid; }
          // Held on both sides it is a bridge; held on one side it is a ledge, and droops.
          const span = lo * 2;
          // Held all round it is the roof of a pocket: a bridge too.
          const rim = h.grow(0.6).sub(h.grow(0.3));
          const roof = rim.and(below).area() > rim.area() * 0.9;
          const cost = roof || h.grow(0.3).and(below).islands().length >= 2 ? span / bridge : span / 1.2;
          if (cost > worst) { worst = cost; worstZ = z; }
        }
      }
    }
    below = now;
  }
  if (air) bad.push(`${name}: starts in mid-air at z ${airZ.toFixed(1)} (${air} places)`);
  if (leanMost > 5) bad.push(`${name}: leans out flatter than 40 degrees for ${leanMost} layers, to z ${leanZ.toFixed(1)}`);
  if (worst > 1) bad.push(`${name}: hangs over nothing at z ${worstZ.toFixed(1)} (${worst.toFixed(1)} times what prints)`);
  return bad;
}
