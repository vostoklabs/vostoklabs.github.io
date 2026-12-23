// One gift built: the scope that frees everything made on the way, and the meshes that leave it.
import { withScope } from '@vostok/manifold';
import { isSymbolChar } from '@vostok/ui-kit/symbol-rules';
import type { Gift, Model, Pose, Poses, Setting, Values } from '../gift';
import { readSymbols, withoutSymbols, type TextSymbols } from '../text-symbols';
import { isPrinted } from '../words';
import { Kit, SYMBOL_IN_TEXT, type Face } from './kit';
import { PAIRS } from './palette';
import { HOLE, type Spot } from './ring';
import type { Ring } from './section';
import type { V3 } from './solid';
import type { Beside } from './written';

export interface MeshOut {
  positions: Float32Array;
  indices: Uint32Array;
}
/** Row-major 3x4 matrices by view id, from the plate to the view. */
export type Placed = Record<string, number[]>;
export interface BodyOut extends MeshOut {
  slot: string;
  name: string;
  show?: Placed;
  crease?: number;
}
export interface PieceOut {
  id: string;
  name: string;
  bodies: BodyOut[];
  /** The slot most of it is printed in: pieces of one colour share a plate. */
  main: string;
  show?: Placed;
  min: V3;
  max: V3;
}
export interface BuildOut {
  pieces: PieceOut[];
  props: (MeshOut & { colour: string; finish?: 'metal' | 'gloss'; views?: string[] })[];
  problems: string[];
  waits?: string;
  size?: string;
  count?: string;
  note?: string;
  /** Characters no face draws were left out; `all` when that emptied a field. */
  left?: 'some' | 'all';
}

export function poseMatrix(p: Pose): number[] {
  const [ax, ay, az] = (p.turn ?? [0, 0, 0]).map((d) => (d * Math.PI) / 180) as V3;
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay), Math.cos(az), Math.sin(az)];
  // Rz * Ry * Rx, as manifold's rotate.
  const r = [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx, sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx, -sy, cy * sx, cy * cx];
  const a = p.about ?? [0, 0, 0];
  const m = p.move ?? [0, 0, 0];
  const t = [0, 1, 2].map((i) => a[i]! + m[i]! - (r[i * 3]! * a[0] + r[i * 3 + 1]! * a[1] + r[i * 3 + 2]! * a[2]));
  return [r[0]!, r[1]!, r[2]!, t[0]!, r[3]!, r[4]!, r[5]!, t[1]!, r[6]!, r[7]!, r[8]!, t[2]!];
}
const placed = (show?: Poses): Placed | undefined => show && Object.fromEntries(Object.entries(show).map(([id, p]) => [id, poseMatrix(p)]));

function mainSlot(bodies: Model['pieces'][number]['bodies']): string {
  if (bodies.length < 2) return bodies[0]?.slot ?? '';
  const much = new Map<string, number>();
  for (const b of bodies) much.set(b.slot, (much.get(b.slot) ?? 0) + b.solid.volume());
  return [...much].sort((a, b) => b[1] - a[1])[0]![0];
}

/** What each setting opens with when the gift does not say. */
export function openingsOf(g: Gift): Values {
  const v: Values = {};
  for (const s of g.settings) {
    if (s.kind === 'font') Object.assign(v, s.size && { textSize: 100 }, s.turn && { textTurn: 0 });
    else if (s.kind === 'symbol') Object.assign(v, s.size && { symbolSize: 100 }, s.turn && { symbolTurn: 0 });
    else if (s.kind === 'ring') Object.assign(v, { ring: kindsOf(s)[0], spot: spotsOf(s)[0], slide: 0, hole: HOLE });
    else if (s.kind === 'fit') v.fit = 'normal';
    else if (s.kind === 'shape') v.shape = s.options[0]!.id;
    else if (s.kind === 'pick' || s.kind === 'pattern') v[s.key] = s.options[0]!.id;
    else if (s.kind === 'switch') v[s.key] = false;
    else if (s.kind === 'slide' || s.kind === 'size') v[s.key] = s.min;
  }
  return v;
}
export const kindsOf = (s: Extract<Setting, { kind: 'ring' }>) => s.kinds ?? ['tab', 'hole', 'none'];
/** The places a gift's key ring may go, best first. */
export const spotsOf = (s: Extract<Setting, { kind: 'ring' }>): Spot[] => s.spots ?? ['top', 'left', 'right'];

/** A field's sample with the sample names in it. */
export const plainSample = (w: { sample: string }): string => w.sample.replace(/\{\w+\|([^}]*)\}/g, '$1');

/** Every value a gift opens with: its settings, its colours, and the samples in its fields. */
export function openingValues(g: Gift): Values {
  const words = g.words.map((w) => [w.key, plainSample(w)] as const);
  const pair = PAIRS[g.pair];
  const colours = g.slots.map((s, i) => [s.key, [pair.a, pair.b, pair.c][i]!] as const);
  return { ...Object.fromEntries(words), ...Object.fromEntries(colours), ...openingsOf(g), ...g.defaults };
}

/** Takes the characters no face has a letter for out of the words: they would print as boxes. */
function keepWritable(gift: Gift, all: Values, face: (id: string) => Face, picked: TextSymbols): BuildOut['left'] {
  const has = (f: Face, c: string) => ((f as unknown as { charToGlyphIndex(c: string): number | null }).charToGlyphIndex(c) ?? 0) > 0;
  const faces = [...new Set([...(gift.faces ?? []), ...(all.font ? [String(all.font)] : [])])].map(face);
  const back = face('icon-fallback');
  const writes = (c: string) => isSymbolChar(c) ? picked.has(c) : /\s/.test(c) || c in SYMBOL_IN_TEXT || (!/\p{Extended_Pictographic}/u.test(c) && (has(back, c) || faces.every((f) => has(f, c))));
  let left: BuildOut['left'];
  for (const w of gift.words.filter(isPrinted)) {
    const typed = String(all[w.key] ?? '');
    const kept = [...typed].filter(writes).join('');
    if (kept === typed) continue;
    all[w.key] = kept;
    if (left !== 'all') left = kept.trim() ? 'some' : 'all';
  }
  return left;
}

export interface BuildInputs {
  wasm: any;
  /** A parsed font, already loaded. */
  face: (id: string) => Face;
  /** The rings of a library symbol, already loaded, unit size: the design's, and those in its words. */
  symbol?: (id: string) => Ring[] | null;
}

/** Most times a gift is made for the symbols among its words, and the smallest capitals there are, mm. */
const TRIES = 4;
const LEAST = 5;

export function buildGift(on: BuildInputs, gift: Gift, v: Values, inspect?: (m: Model, k: Kit) => void): BuildOut {
  // A symbol beside small letters has to be drawn larger than they are, and how small they are is
  // known when the gift is made: it is made again until every symbol was drawn for its letters.
  // Larger symbols leave less room for the letters, so it aims a little lower than what it found, and
  // after that for the smallest letters there are.
  let beside: Beside = new Map();
  for (let n = 1; ; n++) {
    const made = attempt(on, gift, v, beside, n < TRIES, inspect);
    if ('pieces' in made) return made;
    beside = new Map([...beside, ...[...made.beside].map(([c, cap]) => [c, Math.min(cap, Math.max(LEAST, n > 1 ? 0 : cap * 0.93))] as const)]);
  }
}

function attempt(on: BuildInputs, gift: Gift, v: Values, beside: Beside, again: boolean, inspect?: (m: Model, k: Kit) => void): BuildOut | { beside: Beside } {
  return withScope((keep: any) => {
    const all = { ...openingValues(gift), ...v };
    const k = new Kit(on.wasm, keep, on.face, on.symbol ?? (() => null));
    k.picked = new Map([...readSymbols(all)].filter(([, s]) => on.symbol?.(s.id)?.length));
    k.beside = beside;
    const left = keepWritable(gift, all, on.face, k.picked);
    k.oneColour = gift.slots.length > 1 && all[gift.slots[0]!.key] === all[gift.slots[1]!.key];
    const model = gift.build(k, all);
    const small = k.tooSmall();
    if (again && small.size) return { beside: small };
    inspect?.(model, k);
    return {
      pieces: model.pieces.map((p) => {
        const bodies = p.bodies.filter((b) => !b.solid.empty());
        const boxes = bodies.map((b) => b.solid.box());
        const lim = (f: (...n: number[]) => number, s: 'min' | 'max') => [0, 1, 2].map((i) => f(...boxes.map((b) => b[s][i]!))) as V3;
        return {
          id: p.id,
          name: withoutSymbols(p.name),
          main: mainSlot(bodies),
          bodies: bodies.map((b) => ({ slot: b.slot, name: b.name, show: placed(b.show), ...(b.crease ? { crease: b.crease } : {}), ...b.solid.mesh() })),
          show: placed(p.show),
          min: lim(Math.min, 'min'),
          max: lim(Math.max, 'max'),
        };
      }),
      props: (model.props ?? []).map((p) => ({ ...p.solid.mesh(), colour: p.colour, finish: p.finish, views: p.views })),
      problems: model.problems ?? [],
      waits: model.waits,
      ...(left ? { left } : {}),
      size: model.size,
      count: model.count,
      note: model.note,
    };
  });
}
