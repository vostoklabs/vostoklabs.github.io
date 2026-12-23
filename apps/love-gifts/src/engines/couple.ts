// What the gifts for two share: two names that carry their halves alike, two key rings that mirror each
// other, a seam that closes to a fine even line, and the two pieces side by side on the plate.
import type { Body, Model, Setting, Values, Word } from '../gift';
import { AIR, FOOT, JOINED, SMALL, STROKE, type Kit } from '../kit/kit';
import { keyRing, WITH_RING } from '../kit/props';
import { SPLIT, WALL, type Ring, type Ringed, type RingOptions, type Spot } from '../kit/ring';
import type { Pt, Section } from '../kit/section';
import type { Solid, V3 } from '../kit/solid';
import { fitBack, linesOf, onBack } from './back';
import { weight } from './hearts';

export const COUPLE_WORDS: Word[] = [
  { key: 'you', label: 'Your name', sample: 'Leo', max: 12, role: 'you' },
  { key: 'them', label: 'Their name', sample: 'Mia', max: 12, role: 'them' },
];
export const TOO_LONG = 'These names are too long here. Shorten them or pick a narrower font.';

export const THICK: Setting = { kind: 'slide', key: 'thick', label: 'Thickness', in: 'size', min: 3, max: 6, step: 0.2 };
/** Where the two key rings go: the same place on both halves, mirrored. */
export const PAIR_RING: Setting[] = [
  { kind: 'ring', spots: ['top', 'left'], places: { left: 'Side' } },
];
/** Names that turn by themselves when they are long, and the slider for doing it by hand. */
export const turning = (when: (v: Values) => boolean = () => true): Setting[] => [
  { kind: 'switch', key: 'autoTurn', label: 'Turn to fit', in: 'text', help: 'Long names turn and run along the sides.', when },
  { kind: 'slide', key: 'turn', label: 'Turn', in: 'text', min: -90, max: 90, step: 5, unit: '°', when: (v) => !v.autoTurn && when(v) },
];

/** The play between two parts that go together, in all, mm: half of it on each side. */
export const playOf = (v: Values): number => ({ loose: 0.4, normal: 0.3, tight: 0.2 })[String(v.fit)] ?? 0.3;

// ---- the names -------------------------------------------------------------------------------
/** Beside a longer name a short one is drawn larger, at most this many times, or it is lost in its half. */
const LARGER = 1.6;
/** Names alike in length keep one size: the longer one always stays this many times as long. */
const ALIKE = 1.45;

export interface Names {
  /** Height of a capital of the longer name, mm; 0 when nothing is typed. */
  cap: number;
  /** The same before the customer made the words smaller or larger. */
  free: number;
  /** The letters themselves, thick enough to print; null in the place of an empty name. */
  draw(): (Section | null)[];
}

/** The room of one name, and the line it is centred on. Without `x` it is centred between the
 *  edges beside it, whatever their shape. */
export interface Room {
  room: Section;
  x?: number;
}
export interface Fit {
  /** Heights for the middle of the letters of both names, best first: a later one is taken only where
   *  it makes them clearly larger. */
  ys: number[];
  /** Largest capital, mm. */
  max: number;
  /** Share of the size they get by themselves, as in `k.words`. */
  size?: number;
  /** Turned clockwise on the left half and the other way on the right one, degrees; both the same way
   *  with `same`. Turned names go where their half holds them largest, as near its middle as they can. */
  turn?: number;
  same?: boolean;
}

/** The two names, drawn once and then fitted at any size of the gift. */
export function nameFitter(k: Kit, face: string, texts: unknown[]) {
  const written = (air: number) => texts.map((t) => {
    const s = k.line(String(t ?? ''), face, 10, air).move(0, -5);
    // The hulls of the letters stand in for them while fitting: a few points instead of hundreds.
    return s.empty() ? null : { s, wide: s.box().w / 10, simple: k.union(...s.islands().map((i) => k.hull(i))).simplify(0.05) };
  });
  const close = written(0);
  let airy: typeof close | undefined;
  return (rooms: Room[], o: Fit): Names => {
    const names = fitted(k, close, rooms, o);
    return !names.cap || names.cap >= SMALL || JOINED.includes(face) ? names : fitted(k, (airy ??= written(AIR)), rooms, o);
  };
}
type Written = { s: Section; wide: number; simple: Section } | null;

function fitted(k: Kit, level: Written[], rooms: Room[], o: Fit): Names {
  if (!level.some(Boolean)) return { cap: 0, free: 0, draw: () => level.map(() => null) };
  const { turn = 0, size = 1 } = o;
  // Turned names give up a little of their size, down to 5 mm, to lie nearer the middle of their halves.
  const ease = turn && !o.same ? 0.92 : 1;
  const eased = (q: number) => (q < 0.5 ? q : Math.max(0.5, q * ease));
  const most = (o.max * Math.max(1, size)) / 10 / ease;
  const ink = turn ? level.map((n, i) => n && { ...n, s: n.s.turn(i && !o.same ? turn : -turn), simple: n.simple.turn(i && !o.same ? turn : -turn) }) : level;
  const holds = (i: number, q: number, [x, y]: Pt) => !ink[i] || rooms[i]!.room.holds(ink[i]!.simple.scale(q).move(x, y));
  /** The largest scale over `from` at which `fits` still says yes; 0 when not even `from` does. */
  const largest = (from: number, fits: (q: number) => boolean) => {
    if (from > most || !fits(from)) return 0;
    if (fits(most)) return most;
    let [lo, hi] = [from, most];
    while (hi - lo > 0.012 * hi) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  /** The capital they get where they could be `found` high: as the customer sized them, never too small
   *  to print while there is room. */
  const sized = (found: number) => (found < 5 ? found : Math.max(5, Math.min(found, Math.min(found, o.max) * size)));
  let best = 0.1;
  /** The largest scale of each name by itself, and where it goes at the scale it gets. */
  let alone: (i: number) => number;
  let at: (i: number, scale: number) => Pt;
  if (turn && !o.same) {
    // Places all over each room, the ones near its middle first.
    const places = rooms.map(({ room }) => {
      const [mx, my] = weight(room);
      const b = room.box();
      return Array.from({ length: 165 }, (_, i): Pt => [((i % 11) - 5) * (b.w / 15), (Math.floor(i / 11) - 7) * (b.h / 19)])
        .sort((p, q) => Math.hypot(...p) - Math.hypot(...q))
        .map(([x, y]): Pt => [mx + x, my + y]);
    });
    const each = ink.map((n, i) => (n ? places[i]!.reduce((q, p) => largest(q * 1.02, (z) => holds(i, z, p)) || q, 0.1) : most));
    best = Math.min(...each);
    alone = (i) => eased(each[i]!);
    at = (i, q) => places[i]!.find((p) => holds(i, q, p)) ?? places[i]![0]!;
  } else {
    let spots: Pt[] = [];
    for (const y of o.ys) {
      const there = ink.map((n, i): Pt => [rooms[i]!.x ?? (n ? middleOf(k, rooms[i]!.room, y, most * 10, n.wide) : 0), y]);
      const q = largest(best * 1.05, (z) => ink.every((_, i) => holds(i, z, there[i]!)));
      if (q) [best, spots] = [q, there];
    }
    alone = (i) => largest(best, (z) => holds(i, z, spots[i]!));
    at = (i) => spots[i]!;
  }
  const cap = sized(eased(best) * 10);
  const longest = Math.max(...level.map((n) => n?.wide ?? 0));
  const draw = () => ink.map((n, i) => {
    if (!n) return null;
    const more = Math.min(LARGER, longest / n.wide / ALIKE);
    const own = more > 1 ? Math.max(cap, Math.min(cap * more, sized(alone(i) * 10))) : cap;
    // Small letters are thickened until they print; larger ones beside them as much, or they look thin.
    return k.printable(n.s.scale(own / 10).simplify(0.02).move(...at(i, own / 10)), STROKE * Math.min(1.35, own / cap)).simplify(0.015);
  });
  return { cap, free: Math.min(best * 10, o.max), draw };
}

/** Halfway between the edges of a room beside letters whose middle is at `y`: capitals up to `max`,
 *  a line `wide` capitals long. */
function middleOf(k: Kit, room: Section, y: number, max: number, wide: number): number {
  const across = (at: number) => room.and(k.rect(1000, 0.02, 0, 0, at)).box();
  const here = across(y);
  const cap = Math.min(max, here.w / wide);
  const rows = [here, across(y - cap / 2), across(y + cap / 2)];
  return (Math.max(...rows.map((c) => c.x0)) + Math.min(...rows.map((c) => c.x1))) / 2;
}

/** The angle that suits long names on the halves of a heart: they run along its two lower sides. */
const ALONG = 65;
/** The names level or turned, as the customer set it: by themselves they turn, by `along`, where level
 *  letters come out small and turned ones a quarter larger. Both names always do the same. */
export function turnToFit(v: Values, fit: (turn: number) => Names, along = ALONG): Names {
  if (!v.autoTurn) return fit(Number(v.turn) || 0);
  const level = fit(0);
  if (!level.cap || level.free >= 7) return level;
  const turned = fit(along);
  return turned.free >= level.free * 1.25 ? turned : level;
}

/** A gift for two drawn at one size. */
interface Drawn {
  names: Names;
  /** The part of the size that gives the names no room, where they do not grow as fast as the gift. */
  fixed?: number;
  /** Where words may go on the two backs. */
  backs?: Section[];
}
/** The gift at the size its words need: from the one asked for up to `most`, the capitals reach `least`
 *  mm and the words on the back have room, if they ever do. Null when the names never fit. That size is
 *  found with the key ring where the gift opens with it, at `spot`: its place never makes the gift
 *  larger. It slides as far as leaves the words their room, and stays there. */
export function sizeForNames<T extends Drawn>(k: Kit, v: Values, o: { from: number; most: number; least?: number; spot?: Spot }, make: (size: number, v: Values) => T): (T & { size: number }) | null {
  type Made = T & { size: number };
  const { from, most, least = 5, spot = 'top' } = o;
  const at = (size: number, place: Values): Made => ({ ...make(size, { ...v, ...place }), size });
  const cap = (m: Made) => m.names.cap || Infinity;
  /** Letters grow at least as fast as the gift, so two or three tries find it. */
  const named = (first: number, place: Values): Made | null => {
    for (let size = first, i = 0; i < 7; i++) {
      const made = at(size, place);
      if (cap(made) >= least - 0.02) return made;
      if (size >= most) return null;
      const fixed = made.fixed ?? 0;
      const next = fixed + (size - fixed) * Math.min(fixed ? 2 : 1.35, (least + 0.02) / made.names.cap);
      size = Math.min(most, Math.ceil(fixed ? Math.max(next, size + 2) : next));
    }
    return null;
  };
  const written = (m: Made) => !m.backs || !k.has(v.back) || !!onBoth(k, v, m.backs);
  /** Large enough for the names, and then for the words on the back, if they ever fit. */
  const grown = (first: number, place: Values): Made | null => {
    const made = named(first, place);
    if (!made || written(made) || made.size >= most) return made;
    let large = at(most, place);
    if (!written(large)) return made;
    for (let small = made.size; large.size - small > 2; ) {
      const between = at(Math.ceil((small + large.size) / 2), place);
      if (written(between)) large = between;
      else small = between.size;
    }
    return large;
  };
  const home = grown(from, { spot, slide: 0 });
  const slide = Number(v.slide) || 0;
  if (!v.ring || v.ring === 'none' || (v.spot === spot && !slide)) return home;
  // Names that fit nowhere else may still fit with the ring just where it is asked for.
  if (!home) return grown(from, {});

  const backed = written(home);
  const good = (m: Made, high: number) => cap(m) >= high && (!backed || written(m));
  const moved = (by: number): Made => at(home.size, { slide: by });
  let near = 0;
  let best: Made | null = v.spot === spot ? home : moved(0);
  if (!good(best, least - 0.02)) {
    // No room for the words with the ring just there: a little beside it, or else a larger gift.
    best = null;
    for (const by of [3, -3, 6, -6]) {
      const made = moved(by);
      if (!good(made, least - 0.02)) continue;
      [near, best] = [by, made];
      break;
    }
    if (!best) return grown(home.size, { slide: 0 });
  }
  if (!slide) return best;
  // The names give way a little, never much.
  const high = Math.max(least - 0.02, Math.min(cap(best), 99) * 0.85);
  let far = slide;
  const asked = moved(slide);
  if (good(asked, high)) return asked;
  while (Math.abs(far - near) > 1) {
    const by = Math.round((near + far) / 2);
    const made = moved(by);
    if (good(made, high)) [near, best] = [by, made];
    else far = by;
  }
  return best;
}

// ---- the shapes ------------------------------------------------------------------------------
/** The joint of a pair: everything left of the line x = 0, and the right half of a little heart that
 *  stands on that line, `reach` into the other piece and `tall` along the line, its middle at `y`. The
 *  lobe rises above the place where it leaves the line: the tooth of the other piece that goes down
 *  behind it holds the two together, until one is lifted out. */
export function heartJoint(k: Kit, size: number, reach: number, tall: number, y: number): { cut: Section; tab: Section } {
  // The lobe is an oval standing against the line, taller than wide: a round one holds half as well.
  const [across, up] = [reach / 2, reach * 0.71];
  const low = up - tall;
  const lobe = Array.from({ length: 61 }, (_, i): Pt => {
    const a = Math.PI * (1 - i / 60);
    return [across * (1 + Math.cos(a)), up * Math.sin(a)];
  });
  // The lower side leaves the point flat. A steeper one, and the halves slide apart along it.
  const side = k.curve([reach, 0], [[[reach, 0.6 * low], [0.55 * reach, low + 0.25 * reach], [0, low]]]);
  const tab = k.shape([[-1, 0], ...lobe, [0, low], [-1, low]]).add(side).move(0, y - (up + low) / 2);
  // The tip of that tooth is round, two lines of plastic wide.
  return { cut: k.rect(size, size * 2, 0, -size / 2).add(tab).roundIn(0.55), tab };
}

/** The corners of a shape rounded, but only the ones near the places given: the parts of a joint keep
 *  their exact outline. */
export function dull(k: Kit, s: Section, r: number, near: Pt[], reach = 5): Section {
  return s.sub(s.sub(s.roundOut(r)).and(k.union(...near.map((p) => k.circle(reach, ...p)))));
}

/** The key rings of two halves: what is asked for on the left one, and its mirror image on the right.
 *  Each stays on the free edge of its half, and hangs clear of the other and of what is drawn in `off`.
 *  `o` is for the left half. */
export function pairRings(k: Kit, halves: Section[], v: Values, { off = k.none(), ...o }: RingOptions & { off?: Section } = {}): Ringed[] {
  const whole = k.union(...halves).roundIn(0.6);
  return halves.map((half, i) => {
    const flip = (s: Section) => (i ? s.flipX() : s);
    const [own, other, all, drawn] = [half, halves[1 - i]!, whole, off].map(flip) as [Section, Section, Section, Section];
    /** Whether two rings have room beside each other there, the hole is by the outer edge and not by
     *  the seam, and its tab is off the other half. */
    const free = ({ shape, ring }: Ringed) =>
      !ring || (ring.at[0] < -ring.r - 5 && shape.and(other).area() < 0.02 && clear(ring) && (ring.kind === 'tab' || !all.holds(k.circle(ring.r + (o.wall ?? WALL) + 0.6, ...ring.at, 48))));
    const clear = (ring: Ring) => k.circle(ring.r + 1.2, ...ring.at).and(drawn).area() < 0.02;
    let slide = Number(v.slide) || 0;
    let made = k.ring(own, v, o);
    while (slide && !free(made)) {
      slide = Math.abs(slide) <= 1 ? 0 : slide - Math.sign(slide);
      made = k.ring(own, { ...v, slide }, o);
    }
    if (made.ring && !clear(made.ring)) made = k.ring(own, { ...v, slide, ring: 'tab' }, o);
    const ring = made.ring;
    if (!ring) return { shape: flip(made.shape), ring };
    // Turned outwards as far as keeps the two metal rings from crossing in the middle.
    const inmost = Math.max(-1, (-7 - ring.at[0]) / SPLIT);
    const out: Pt = ring.out[0] > inmost ? [inmost, Math.sqrt(1 - inmost * inmost)] : ring.out;
    const m = i ? -1 : 1;
    return { shape: flip(made.shape), ring: { ...ring, at: [m * ring.at[0], ring.at[1]], out: [m * out[0], out[1]] } };
  });
}

/** Plates with a fine edge where they meet each other and the soft edge everywhere else: each of
 *  `flats` is a piece's own outline, `whole` the outline of them together. */
export function seamedPlates(k: Kit, flats: Section[], whole: Section, T: number, seam = 0.35): Solid[] {
  const soft = k.plate(whole.grow(0.02).simplify(0.015), -1, T + 1, { top: { r: 0.9, h: 0.8 } });
  return flats.map((f) => k.plate(f.simplify(0.015), 0, T, { top: seam, bottom: FOOT }).and(soft));
}

// ---- the two pieces --------------------------------------------------------------------------
export interface Part {
  id: string;
  name: string;
  bodies: Body[];
  /** Where it prints, from where it is drawn. */
  apart: Pt;
  ring: Ring | null;
  /** The colour of words on its back. */
  back?: string;
}

/** Words on a back that have the room do not run from edge to edge. */
const CALM = { size: 0.9 };

/** How the typed words go on two backs, `rooms` being where they may: at the same place on both, else
 *  each where its piece has room, the lines as typed or else broken anew; or turned to run along the
 *  sides, like long names on the front. Null when they are too long. */
function onBoth(k: Kit, v: Values, rooms: Section[]): { text: string; places: Section[]; turn: number } | null {
  const lines = linesOf(v.back);
  const both = rooms[0]!.and(rooms[1]!.flipX());
  const alike = [both, both.flipX()];
  // Rooms that are nearly each other's mirror image hold no more by themselves.
  const tries = rooms.every((r) => both.area() > 0.95 * r.area()) ? [alike] : [alike, rooms];
  for (const turn of [0, ALONG]) for (const places of tries) for (const text of turn ? lines.slice(-1) : lines) {
    if (places.every((room, i) => fitBack(k, v, [text], room.turn(i ? -turn : turn), CALM))) return { text, places, turn };
  }
  return null;
}

/** The pieces with the typed words on their backs; null when they are too long. */
function written(k: Kit, v: Values, parts: Part[], rooms: Section[]): Part[] | null {
  const way = onBoth(k, v, rooms);
  return way && parts.map((p, i): Part => {
    const t = i ? -way.turn : way.turn;
    const turned = (bodies: Body[], by: number) => (by ? bodies.map((b) => ({ ...b, solid: b.solid.turn(0, 0, by) })) : bodies);
    // Each in the colour of the other.
    const { pieces } = onBack(k, { ...v, back: way.text }, { pieces: [{ id: p.id, name: p.name, bodies: turned(p.bodies, t) }] }, [way.places[i]!.turn(t)], { slot: p.back!, ...CALM });
    return { ...p, bodies: turned(pieces[0]!.bodies, -t) };
  });
}

/** Two pieces for the plate and the views, drawn where they are when together: `apart` moves each one
 *  to its place on the plate. `rooms` is where words may go on the backs. */
export function twoPieces(k: Kit, v: Values, T: number, drawn: Part[], rooms?: Section[]): Model {
  // Asked first, so each solid is worked out once and not again for every place it is moved to.
  const plain = drawn.map((p) => ({ ...p, bodies: p.bodies.filter((b) => !b.solid.empty()) }));
  const all = plain.flatMap((p) => p.bodies.map((b) => b.solid.box()));
  const span = (i: 0 | 1 | 2) => Math.max(...all.map((b) => b.max[i])) - Math.min(...all.map((b) => b.min[i]));
  const count = plain.filter((p) => p.ring).length;
  const backs = rooms && k.has(v.back) ? written(k, v, plain, rooms) : plain;
  const model: Model = {
    pieces: (backs ?? plain).map(({ id, name, bodies, apart: [x, y] }) => ({
      id,
      name,
      bodies: bodies.map((b) => ({ ...b, solid: b.solid.move(x, y) })),
      show: { together: { move: [-x, -y, 0] as V3 }, [WITH_RING]: { move: [-x, -y, 0] as V3 } },
    })),
    props: plain.flatMap((p) => keyRing(k, p.ring, T)),
    size: `${Math.round(span(0))} × ${Math.round(span(1))} × ${Math.round(span(2) * 10) / 10} mm together`,
    ...(count ? { note: `${count} key rings, not included` } : {}),
    problems: backs ? [] : ['The words on the back are too long here. Shorten them or make it wider.'],
  };
  // Without a room it only adds how the pieces lie in the picture of the backs.
  return rooms ? onBack(k, v, model, [], { slot: '' }) : model;
}

export interface Half extends Ringed {
  /** What stands on it in the other colour. */
  ink: Section;
}
/** Where words may go on the backs of two halves, from `low` up to `high`. */
export const backsOf = (k: Kit, halves: Ringed[], low = -500, high = 500): Section[] =>
  halves.map((h) => k.clear(h.shape.grow(-1.6), h.ring).and(k.rect(999, high - low, 0, 0, (high + low) / 2)));

/** The usual pair: two halves of one outline, each with what stands on it in the other's colour, and
 *  `backs` where words may go on their backs. */
export function pairOf(k: Kit, v: Values, outline: Section, halves: Half[], backs: Section[], o: { noun?: string; ink?: string } = {}): Model {
  const T = Number(v.thick);
  const holed = (s: Section) => halves.reduce((a, h) => k.pierce(a, h.ring), s);
  const flats = halves.map((h) => k.pierce(h.shape, h.ring));
  const solids = seamedPlates(k, flats, holed(k.union(outline, ...halves.map((h) => h.shape))), T);
  const slots = ['left', 'right'];
  const away = Math.max(7, (Math.max(0, flats[0]!.box().x1 - flats[1]!.box().x0) + 4) / 2);
  return twoPieces(k, v, T, halves.map((h, i): Part => {
    const name = `${i ? 'Right' : 'Left'} ${o.noun ?? 'half'}`;
    return {
      id: slots[i]!,
      name,
      bodies: [
        { slot: slots[i]!, name, solid: solids[i]! },
        { slot: slots[1 - i]!, name: o.ink ?? 'Name', solid: k.plate(h.ink, T, k.raise, { top: 0.25 }) },
      ],
      apart: [i ? away : -away, 0],
      ring: h.ring,
      back: slots[1 - i]!,
    };
  }), backs);
}
