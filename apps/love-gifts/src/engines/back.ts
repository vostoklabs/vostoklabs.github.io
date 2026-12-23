// Words on the underside of a gift: carved into it, or laid in level with it in the second colour.
// Both print face down as they are, without support.
import type { Body, Model, Setting, Values, Word } from '../gift';
import type { FittedWords, Kit } from '../kit/kit';
import type { Section } from '../kit/section';
import { weight } from './hearts';

/** Three layers: deep enough to read, thin enough for a second colour to stay cheap. */
const DEEP = 0.6;

/** The field, and the choice that comes with it. */
export const BACK_WORD: Word = { key: 'back', label: 'On the back', sample: '', max: 40, kind: 'lines', rows: 2, hint: 'A date or a few words' };
export const BACK_LOOK: Setting = {
  kind: 'pick',
  key: 'backLook',
  label: 'Words on the back',
  in: 'colors',
  options: [{ id: 'carved', label: 'Carved' }, { id: 'color', label: 'In color' }],
  when: (v) => String(v.back ?? '').trim().length > 0,
};

export interface BackOptions {
  /** The colour slot of the words in colour. */
  slot: string;
  face?: string;
  /** Largest capital, mm. Default 7. */
  max?: number;
  /** Share of the size they get by themselves, as in `k.words`. */
  size?: number;
}

/** The words with the lines as typed, and then as one, to be broken wherever they fit. */
export const linesOf = (back: unknown): string[] => {
  const typed = String(back ?? '').trim();
  return [...new Set([typed, typed.replace(/\s*\n\s*/g, ' ')])];
};
/** The kit with a memory for the lines it has set: a gift that looks for its size asks for the same
 *  words again and again. */
const memories = new WeakMap<Kit, Kit>();
function remembering(k: Kit): Kit {
  const known = memories.get(k);
  if (known) return known;
  const own = Object.create(k) as Kit;
  const set = new Map<string, Section>();
  own.stack = (...how) => {
    const key = JSON.stringify(how);
    if (!set.has(key)) set.set(key, k.stack(...how));
    return set.get(key)!;
  };
  memories.set(k, own);
  return own;
}

/** Words as large as a room lets them be, as one sees them from below about the middle of the room;
 *  null when they are too long for it. Their strokes are still as the font draws them. */
export function fitBack(k: Kit, v: Values, lines: string[], room: Section, o: Omit<BackOptions, 'slot'> = {}): FittedWords | null {
  if (room.empty()) return null;
  const { cx, cy, h } = room.box();
  // Read from below, left is right.
  const seen = room.move(-cx).flipX();
  let words: FittedWords | null = null;
  // In the middle, or else a little aside where a hole takes room on one side only.
  const aside = weight(seen)[0];
  for (const x of Math.abs(aside) > 0.4 ? [0, 1.5 * aside] : [0]) for (const text of lines) {
    words ??= remembering(k).words(text, o.face ?? String(v.font ?? 'fredoka'), seen, { x, lines: 4, min: 4, max: o.max ?? 7, size: o.size, stroke: 0, y0: cy - h * 0.2, y1: cy + h * 0.2 });
  }
  return words;
}

/** The model with the typed words on the underside of its pieces: `rooms[i]` is where they may go on
 *  piece i, drawn as seen from above like everything else. A piece without a room keeps its back. */
export function onBack(k: Kit, v: Values, model: Model, rooms: (Section | null)[], o: BackOptions): Model {
  if (!k.has(v.back) || !model.pieces.length) return model;
  let missed = false;
  const pieces = model.pieces.map((p, i) => {
    const room = rooms[i];
    if (!room || room.empty()) return p;
    const words = fitBack(k, v, linesOf(v.back), room, o);
    if (!words) {
      missed = true;
      return p;
    }
    // Bolder than on the front: a thin groove is hardly seen.
    const ink = k.printable(words.shape, Math.max(0.9, 0.15 * words.cap)).flipX().move(room.box().cx);
    const cut = k.prism(ink, -1, 1 + DEEP);
    const bodies: Body[] = p.bodies.map((x) => (!x.solid.empty() && x.solid.box().min[2] < DEEP ? { ...x, solid: x.solid.sub(cut) } : x));
    if (v.backLook === 'color') bodies.push({ slot: o.slot, name: 'Words on the back', solid: k.prism(ink, 0, DEEP) });
    return { ...p, bodies };
  });
  // Turned over all together, so a pair stays a pair.
  const boxes = pieces.flatMap((p) => p.bodies.filter((x) => !x.solid.empty()).map((x) => x.solid.box()));
  const [x0, x1, top] = [Math.min(...boxes.map((x) => x.min[0])), Math.max(...boxes.map((x) => x.max[0])), Math.max(...boxes.map((x) => x.max[2]))];
  const back = { turn: [0, 180, 0] as [number, number, number], about: [(x0 + x1) / 2, 0, top / 2] as [number, number, number] };
  return {
    ...model,
    pieces: pieces.map((p) => ({ ...p, show: { ...p.show, back }, bodies: p.bodies.map((x) => (x.show ? { ...x, show: { ...x.show, back } } : x)) })),
    problems: [...(model.problems ?? []), ...(missed ? ['The words on the back are too long. Shorten them.'] : [])],
  };
}
