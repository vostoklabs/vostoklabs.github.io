// The four clickers: buttons of our own on the parts of a keyboard switch. The hollow underside of a
// button, the slot in its base, the hard keycaps and the base under them are the measured ones of
// @vostok/clicker (`k.clicker`); what shows from above is ours.
import { POCKET_FIT_PCT, TOP_FIT_MM } from '@vostok/clicker/fit';
import { BODY_DIMS, buildKeyBody, wellSize, type BodyStyle } from '@vostok/clicker/key-body';
import { BLOCK_KEYCAPS, BLOCK_TRAVEL_MM, MX_SEAT, capSeat, type BlockKeycap } from '@vostok/clicker/key-caps';
import { blockPocket, capBlank, lowestSurfaceZ, meshToSolid, socketOf } from '@vostok/clicker/key-parts';
import { SKIRT_MM, cutSlots, hollowHead } from '@vostok/clicker/head';
import { HOLE as TUNNEL, planHole } from '@vostok/clicker/ring-hole';
import { skinShell } from '@vostok/clicker/skin';
import { MX_BANDS, SOCKET_FLOOR, SWITCH_CLEARANCE, postSolid, socketCutter, type Scope } from '@vostok/clicker/switch-kit';
import type { Model, Piece, Pose, Prop, Setting, Slot, Values } from '../gift';
import { FOOT, LAYER, type HeartOptions, type Kit } from '../kit/kit';
import { STEEL, WITH_RING, keyRing } from '../kit/props';
import { HOLE, SPLIT, type Spot } from '../kit/ring';
import type { Pt, Section } from '../kit/section';
import { Solid, type V3 } from '../kit/solid';
import { bend, loft, type Step } from './loft';

/** The rim of a soft base over the floor of its well: 2 over a soft button's lower edge at rest, so
 *  the button cannot tip out and no switch shows. */
const RIM = 8.29;
/** Where a soft button's lower edge, and so its post, is at rest over the floor of the well: on the
 *  slider of the switch. */
const REST = MX_SEAT.slider;
/** Its face, from that edge: a little more than one travel over the rim. */
const FACE = 6.4;
/** How thick the flat of a face is over the hollow, at the least. */
const ROOF = 1.4;
/** Air between a button and the base, a side. */
export const GAP = 0.4;
/** Half the room for the switch at a button's lower edge. */
const ROOM = MX_BANDS[2]!.half + SWITCH_CLEARANCE;

export const CLICKER_SLOTS: Slot[] = [{ key: 'base', label: 'Base' }, { key: 'button', label: 'Button' }];

/** Where a clicker's key ring can be, best first, and what fits: a wider tunnel meets the pocket. */
export const HEART_RING: Setting = { kind: 'ring', kinds: ['hole', 'tab', 'none'], spots: ['top', 'left', 'right'], hole: [4, 6] };
export const ROW_RING: Setting = { kind: 'ring', kinds: ['tab', 'hole', 'none'], spots: ['left', 'right'], hole: [4, 6] };

const FITS = { loose: 'looser', normal: 'standard', tight: 'snugger' } as const;
const fitOf = (v: Values) => FITS[v.fit as keyof typeof FITS] ?? 'standard';
/** The build's own scope frees what the parts make on the way. */
const scopeOf = (k: Kit): Scope => ({ keep: k.keep, free: () => undefined });

/** The soft edge of a button's face: how far it comes in, and how far down it starts. */
export interface Pillow {
  r: number;
  h: number;
}
/** Corners of a button stay at least this round all the way up its soft edge. */
const SOFT = 2;

export interface Button {
  id: string;
  name: string;
  /** Drawn about its own middle. Buttons that share one outline are made once. */
  outline: Section;
  /** Where that middle is on the base. */
  at: Pt;
  /** How far up from its middle its switch is. */
  spot: number;
  /** How high its face is, from its lower edge. */
  face?: number;
  pillow: Pillow;
  /** How thick its skirt is. */
  skirt?: number;
  /** A hard keycap instead of a soft button: its mark is then let into its top. */
  cap?: BlockKeycap;
  /** What stands on its face, flat. */
  mark?: Section | null;
  /** Wears the base's colour, and its mark the buttons'. */
  swapped?: boolean;
}

/** The flat part of a button's face. */
export const faceOf = (outline: Section, p: Pillow): Section => outline.grow(-p.r).roundOut(SOFT);

/** A soft base: straight up from a small foot, over a round rim, down into the well. The floor of the
 *  well is at z 0, and the table so far under it that SOCKET_FLOOR is left below the slot. */
const FOOT_IN: Pillow = { r: 1.2, h: 3 };
function softBase(k: Kit, v: Values, outline: Section, well: Section): Pick<Clicker, 'base' | 'slot' | 'under' | 'floor' | 'outline'> {
  const { kit } = k.clicker;
  const under = SOCKET_FLOOR - kit.socketBottom;
  const base = loft(k, [
    { of: outline, steps: [...bend([FOOT_IN.r, -under], [0, FOOT_IN.h - under], 'start', 42), ...bend([0, RIM - 1.5], [1.1, RIM], 'end', 0, 6)] },
    { of: well, steps: [...bend([-0.8, RIM], [0, RIM - 0.9], 'start', 0, 5), [0, 0] as Step] },
  ]);
  return { base, slot: new Solid(k.wasm, k.keep, socketCutter(scopeOf(k), kit, POCKET_FIT_PCT[fitOf(v)])), under, floor: 0, outline };
}

export interface Clicker {
  /** The base with its well, and what is cut from it under each switch. In both, z 0 is the plate a
   *  switch latches in. */
  base: Solid;
  slot: Solid;
  /** How far the table is under that plate, and how far the floor of the well is over it. */
  under: number;
  floor: number;
  /** The base's outline from above. */
  outline: Section;
  buttons: Button[];
  /** Where the key ring can be: degrees seen from the middle of the outline. */
  spots: Partial<Record<Spot, number>>;
  /** How far the buttons rise in the Apart view. */
  lift?: number;
  /** How it hangs in the picture with its key ring, degrees: leaned towards the viewer, so the ring
   *  behind it shows, and turned, so a long one fills a square. */
  lean?: number;
  slant?: number;
}

/** Base, buttons and switches: as they print, together and apart. */
export function clicker(k: Kit, v: Values, c: Clicker): Model {
  const switches = c.buttons.map((b): Pt => [b.at[0], b.at[1] + b.spot]);
  /** The floor of the well over the table. */
  const well = c.under + c.floor;
  const ring = v.ring === 'none' ? null : (v.ring === 'hole' && tunnel(k, v, c, switches, well)) || tab(k, { ...v, ring: 'tab' }, c);
  const whole = ring?.add ? c.base.add(ring.add.move(0, 0, -c.under)) : c.base;
  let base = k.solid(cutSlots(k.keep, whole.m, c.slot.m, switches.map(([x, y]) => ({ x, y })))).move(0, 0, c.under);
  if (ring?.cut) base = base.sub(ring.cut);

  const lift = c.lift ?? 30;
  const [lean, slant] = [c.lean ?? 0, c.slant ?? 0];
  const pieces: Piece[] = [{ id: 'base', name: 'Base', bodies: [{ slot: 'base', name: 'Base', solid: base }], show: { [WITH_RING]: { turn: [lean, 0, slant] } } }];
  const one = mxSwitch(k);
  const props: Prop[] = [
    ...(ring?.props ?? []).map((p) => ({ ...p, solid: p.solid.turn(lean, 0, slant), views: [WITH_RING] })),
    // Under a button that is on it no switch shows.
    ...switches.flatMap(([x, y]) => one.map((p) => ({ ...p, solid: p.solid.move(x, y, well + 13), views: ['apart'] }))),
  ];

  const soft = softButtons(k, v);
  // On the plate the buttons lie before the base, in rows hardly longer than it is.
  const bb = c.outline.box();
  const tall = Math.max(...c.buttons.map((b) => b.outline.box().h));
  let x = bb.x0;
  let row = Math.min(bb.y0, base.box().min[1]) - 5 - tall / 2;
  let high = 0;
  for (const b of c.buttons) {
    const o = b.outline.box();
    if (x > bb.x0 && x + o.w > bb.x1 + 3.5) { x = bb.x0; row -= tall + 3; }
    const [px, py] = [x - o.x0, row - o.cy];
    x += o.w + 3.1;
    const made = b.cap ? hardButton(k, v, b, b.cap, well) : soft(b, well);
    const slots = b.swapped ? ['base', 'button'] : ['button', 'base'];
    // Moved from the plate to its switch; a cap, which prints on its face, is turned over too.
    const to = (z: number, hung = false): Pose => {
      const [x, y, h] = hung ? turned([...b.at, z], lean, slant) : [...b.at, z];
      return { turn: [(made.flat ? 180 : 0) + (hung ? lean : 0), 0, hung ? slant : 0], about: [px, py, 0], move: [x - px, y - py, h] };
    };
    pieces.push({
      id: b.id,
      name: b.name,
      bodies: made.bodies.map((s, i) => ({ slot: slots[i]!, name: i ? `${b.name} words` : b.name, solid: s.move(px, py) })),
      show: { together: to(made.rest), apart: to(made.rest + lift), [WITH_RING]: to(made.rest, true) },
    });
    high = Math.max(high, made.top);
  }
  const n = c.buttons.length;
  const { min, max } = base.box();
  const size = `${[max[0] - min[0], max[1] - min[1], high].map(Math.round).join(' × ')} mm`;
  return { pieces, props, size, note: `Needs ${n} MX switch${n > 1 ? 'es' : ''}, not included` };
}

/** A point turned about x, then about z, degrees. */
function turned([x, y, z]: V3, ax: number, az: number): V3 {
  const [cx, sx, cz, sz] = [ax, az].flatMap((d) => [Math.cos((d * Math.PI) / 180), Math.sin((d * Math.PI) / 180)]) as [number, number, number, number];
  const [u, w] = [y * cx - z * sx, y * sx + z * cx];
  return [x * cz - u * sz, x * sz + u * cz, w];
}

/** A button as it prints, about its own middle: itself and what is on it. */
interface Made {
  bodies: Solid[];
  /** Prints on its face. */
  flat?: boolean;
  /** How high its lowest point as printed is at rest, and its top then. */
  rest: number;
  top: number;
}

/** Soft buttons: they print standing on their skirt and their post, face up. */
function softButtons(k: Kit, v: Values): (b: Button, well: number) => Made {
  const { kit } = k.clicker;
  const post = k.solid(postSolid(k.wasm, scopeOf(k), kit, TOP_FIT_MM[fitOf(v)]).solid).move(0, 0, -kit.postBottom);
  // The hollow is as high as the post, in whole layers, where the face leaves a roof over that.
  const high = Math.floor((kit.postTop - kit.postBottom) / LAYER) * LAYER;
  const done = new Map<Section, Solid>();
  return (b, well) => {
    const top = b.face ?? FACE;
    let solid = done.get(b.outline);
    if (!solid) done.set(b.outline, (solid = head(k, b, top, Math.min(high, top - ROOF), post)));
    // They reach a little over the soft edge, and are filled in under there.
    const words = b.mark && !b.mark.empty() ? [k.plate(b.mark, top - 0.2, k.raise + 0.2, { top: 0.3 }).sub(solid)] : [];
    const rest = well + REST;
    return { bodies: [solid, ...words], rest, top: rest + top + (words.length ? k.raise : 0) };
  };
}

/** A soft button, hollow up to `roof`: its face, and under that the skirt and the post. */
function head(k: Kit, b: Button, top: number, roof: number, post: Solid): Solid {
  const skirt = b.skirt ?? SKIRT_MM;
  const { r, h } = b.pillow;
  // The roof comes down to the skirt at 45 degrees, to where the soft edge starts: that edge is held
  // up all the way as it prints, and is nowhere thinner than the skirt.
  const edge = top - h;
  const slope = roof - edge;
  const under = edge - 0.3;
  const face = loft(k, [
    { of: b.outline, steps: [[skirt + slope, roof], [skirt, edge], [skirt, under]] },
    { of: b.outline, soft: SOFT, steps: [[0, under], ...bend([0, edge], [r, top], 'end', 0, 8)] },
  ]);
  const plate = k.sec(face.m.slice(under + 0.15)).fillHoles();
  const made = k.solid(hollowHead(k.wasm, k.keep, { face: face.m, plate: plate.cs, post: post.m, switches: [{ x: 0, y: b.spot }], bottomZ: 0, undersideZ: under, topZ: top, skirt }).solid);
  // A small bevel round the foot, for the first layer.
  const foot = loft(k, [{ of: b.outline, soft: SOFT, steps: [[0.2, 0], [0, 0.2], [0, 1]] }]);
  return made.sub(k.prism(plate.grow(1), 0, 0.2).sub(foot));
}

/** How deep a mark goes into a hard keycap, at its shallowest. */
const LET_IN = 0.8;

/** A hard keycap: it prints on its face, its mark let into it, level with the top. */
function hardButton(k: Kit, v: Values, b: Button, id: BlockKeycap, well: number): Made {
  const asset = k.clicker.caps[id]!;
  const { topZ, dishBottomZ } = asset.meta;
  const cap = new Solid(k.wasm, k.keep, capBlank(k.wasm, asset, BLOCK_KEYCAPS[id].stemFitMm + TOP_FIT_MM[fitOf(v)], k.keep));
  const rest = well + capSeat(socketOf(asset.meta), BLOCK_TRAVEL_MM) + topZ;
  const down = (s: Solid) => s.turn(180).move(0, 0, topZ);
  if (!b.mark || b.mark.empty()) return { bodies: [down(cap)], flat: true, rest, top: rest };
  const low = lowestSurfaceZ(cap.m, b.mark.cs, Math.min(dishBottomZ, topZ - 2), topZ) - LET_IN;
  const mark = k.prism(b.mark, low, topZ + 1 - low);
  return { bodies: [down(cap.sub(mark)), down(cap.and(mark))], flat: true, rest, top: rest };
}

// ---- the key ring ------------------------------------------------------------------------------

interface Hung {
  add?: Solid;
  cut?: Solid;
  props: Prop[];
}

/** How thick a tab is. */
const TAB_T = 4;

/** A flat tab at the foot of the base, on the table with it. */
function tab(k: Kit, v: Values, c: Clicker): Hung | null {
  const { shape, ring } = k.ring(c.outline, v, { spots: c.spots, flare: 2.4 });
  if (!ring) return null;
  // Only what the ring adds, and its root under the wall: the foot draws in, and beside the tab
  // nothing of it may show.
  const more = shape.sub(c.outline).roundOut(0.2);
  const root = more.grow(3).and(c.outline.grow(-0.02)).and(k.circle(ring.r + 5, ...ring.at));
  const solid = k.plate(k.pierce(more.grow(0.05).add(root), ring), 0, TAB_T, { top: 0.8, bottom: FOOT });
  return { add: solid, props: keyRing(k, ring, TAB_T) };
}

const pocketHalf = (k: Kit, v: Values): number => (k.clicker.kit.socketDim / 2) * (1 + POCKET_FIT_PCT[fitOf(v)] / 100);
/** How far from the edge a tunnel this wide reaches, with a wall beyond it. */
const widthOf = (bore: number): number => bore + TUNNEL.BEND + TUNNEL.WALL + 0.1;

/** How far apart the places along the edge are that a tunnel is tried at, mm. */
const STEP = 0.5;

/**
 * A tunnel for the key ring: in at the side of the base and out again a little further along, under
 * the well and clear of the pockets. Where it does not fit, or a ring in it would not clear the
 * other lobe of a heart, it goes to the nearest place where it does.
 */
function tunnel(k: Kit, v: Values, c: Clicker, switches: Pt[], well: number): Hung | null {
  const outline = c.outline.simplify(0.02);
  const rings = outline.rings();
  const line = clockwise(rings.reduce((a, b) => (b.length > a.length ? b : a)), STEP);
  const at = (i: number) => line[((i % line.length) + line.length) % line.length]!;
  const o = outline.box();
  const aim = ((c.spots[v.spot as Spot] ?? 90) * Math.PI) / 180;
  const off = ([x, y]: Pt) => 1 - Math.cos(Math.atan2(y - o.cy, x - o.cx) - aim);
  const aimed = line.reduce((m, p, i) => (off(p) < off(line[m]!) ? i : m), 0);
  const fits = (i: number, askedBore: number) => {
    const p = planHole({ rings, p: at(i), askedBore, bodyBottomZ: 0, wellFloorZ: well, switches: switches.map(([x, y]) => ({ x, y, rotation: 0 })), pocketHalf: pocketHalf(k, v), voids: [] });
    if (!p.ok) return null;
    const [a, b] = [at(i - 6), at(i + 6)];
    // Clockwise along the edge, the outside is on the left.
    const split = threaded(k, outline, at(i), Math.atan2(b[0] - a[0], a[1] - b[1]), p);
    return split && { at: at(i), p, split };
  };
  // The nearest place that fits, for its first `only` steps on side `way`; a few steps more where it
  // could be wider.
  const near = (from: number, way: number, only: number) => {
    let best: (NonNullable<ReturnType<typeof fits>> & { i: number }) | null = null;
    for (let d = 0, last = line.length / 2; d < last && (!best || best.p.narrowed); d++) {
      for (const i of d < only ? [from + way * d] : [from + way * d, from - way * (d - only)]) {
        const now = fits(i, Number(v.hole) || HOLE);
        if (!now || (best && now.p.bore < best.p.bore + 0.01)) continue;
        if (!best) last = Math.min(last, d + 6);
        best = { ...now, i };
      }
    }
    return best;
  };
  // Slid from where it is by itself, and over the dip of a heart to its other lobe.
  const slide = Math.round((Number(v.slide) || 0) / STEP);
  let best = near(aimed, 1, 4);
  if (best && slide) best = near(best.i + slide, Math.sign(slide), 24);
  if (!best) return null;
  const { at: spot, p, split } = best;
  const wire = k.lathe(k.circle(WIRE, split.R, 0, 20), 96);
  const coil = wire.move(0, 0, COIL / 2).add(wire.move(0, 0, -COIL / 2));
  return {
    cut: k.lathe(k.circle(p.r, p.R, 0, 40), 72).move(...spot, p.zMid),
    props: [{ solid: coil.move(...split.at, p.zMid), colour: STEEL, finish: 'metal' }],
  };
}

/** Half as thick as a split ring's wire, and from one of its turns to the next, mm. */
const WIRE = 0.5;
const COIL = 1;

/** A split ring through a tunnel, as large as its bend lets through: its size and its middle. Beside
 *  the dip of a heart it swings round the tunnel, away from the other lobe; null when it cannot. */
function threaded(k: Kit, outline: Section, [x, y]: Pt, out: number, p: { r: number; R: number }): { R: number; at: Pt } | null {
  const play = Math.sqrt(p.r ** 2 - (WIRE + COIL / 2) ** 2) - WIRE - 0.1;
  const [near, far] = [p.R - play, p.R + play];
  const R = Math.min(SPLIT, (far ** 2 + near ** 2) / (2 * near));
  const inTheWay = outline.sub(k.circle(p.R + p.r + 0.4, x, y)).grow(0.3);
  for (const swing of [0, 10, -10, 20, -20, 30, -30]) {
    const yaw = out + (swing * Math.PI) / 180;
    const at: Pt = [x + (R - near) * Math.cos(yaw), y + (R - near) * Math.sin(yaw)];
    if (k.circle(R + WIRE, ...at).sub(k.circle(R - WIRE, ...at)).and(inTheWay).area() < 0.02) return { R, at };
  }
  return null;
}

/** Points every `step` along a ring, clockwise. */
function clockwise(ring: Pt[], step: number): Pt[] {
  const out: Pt[] = [];
  let next = 0;
  let done = 0;
  for (let i = ring.length; i > 0; i--) {
    const [p, q] = [ring[i % ring.length]!, ring[i - 1]!];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (; next < done + len; next += step) {
      const t = (next - done) / len;
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
    done += len;
  }
  return out;
}

// ---- hearts ------------------------------------------------------------------------------------

export interface HeartText {
  text: string;
  /** What is said when even the largest heart has no room for it. */
  tooLong: string;
  shape?: HeartOptions;
  /** How puffy it is: the button's soft edge and the height of its face. */
  pillow?: Pillow;
  face?: number;
  /** Two words go under each other, as on a candy heart, unless that makes them much smaller. */
  stacked?: boolean;
}

/** One heart button in a heart base, words on it with a symbol under them, or the symbol alone: a
 *  heart where there is none to pick. */
export function heartClicker(k: Kit, v: Values, t: HeartText): Model {
  const pillow = t.pillow ?? { r: 4, h: 4 };
  const drawn = k.grow(Number(v.size), 65, (W) => {
    const outline = k.heart(W, t.shape);
    // The rim is slimmer on the smallest hearts, for the wall round the switch.
    const rim = Math.min(2.6, 2 + (W - 40) * 0.1);
    const button = outline.grow(-rim - GAP).roundOut(3.4);
    // The soft edge starts so gently that words may reach a little way over it.
    const room = faceOf(button, pillow).grow(1);
    const mark = heartMark(k, v, t, room, W);
    return mark && { W, outline, button, mark };
  });
  if (!drawn) return { pieces: [], problems: [t.tooLong] };
  const { W, outline, button, mark } = drawn.made;
  return clicker(k, v, {
    ...softBase(k, v, outline, button.grow(GAP)),
    lift: 37,
    lean: 24,
    spots: { left: 135, top: 90, right: 45 },
    buttons: [{ id: 'button', name: 'Button', outline: button, at: [0, 0], spot: switchSpot(button, W * 0.03), face: t.face, pillow, mark }],
  });
}

function heartMark(k: Kit, v: Values, t: HeartText, room: Section, W: number): Section | null {
  const named = k.has(t.text);
  const symbol = v.symbol ? k.mark(v, W * (named ? 0.14 : 0.42)) : named ? null : k.heart(W * 0.42, t.shape);
  if (!named) return symbol ? within(room, symbol, 0, W * 0.01) : k.none();
  const how = k.how(v);
  const s = symbol?.box();
  // The symbol goes under the words, as low as the heart holds it.
  let low = 0;
  if (symbol && s) for (low = room.box().y0 + s.h / 2; low < 0 && !room.holds(symbol.move(0, low), 0.05); ) low += 0.4;
  const gap = W * 0.045;
  // A name in one line closes up sooner than two short words.
  const min = t.stacked ? 5 : 5.6;
  const free = s ? room.and(k.rect(W * 3, W * 3, 0, 0, low + s.h / 2 + gap + W * 1.5)) : room;
  const write = (text: string, y0: number, y1: number) => k.words(text, String(v.font), free, { y0: W * y0, y1: W * y1, lines: 2, max: W * 0.3, min, leading: 1.36, ...how });
  let words = write(t.text, s ? 0.12 : 0.08, s ? 0.02 : 0);
  if (t.stacked && words?.rows.length !== 2 && /\S\s+\S/.test(t.text)) {
    const two = write(halves(t.text), 0.06, -0.1);
    if (two && (!words || two.cap > words.cap * 0.85)) words = two;
  }
  if (!words) return null;
  return symbol && s ? words.shape.add(symbol.move(0, Math.max(low, words.shape.box().y0 - gap - s.h / 2))) : words.shape;
}

/** A mark at (x, y), made smaller when the room does not hold it there. */
function within(room: Section, mark: Section, x = 0, y = 0): Section {
  let s = mark;
  for (let i = 0; i < 24 && !room.holds(s.move(x, y), 0.05); i++) s = s.scale(0.95);
  return s.move(x, y);
}

/** The words over two lines, the longer line on top where it can be: a heart is wider there. */
function halves(text: string): string {
  const words = text.trim().split(/\s+/);
  const ways = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')] as const);
  const cost = ([a, b]: readonly [string, string]) => Math.max(a.length, b.length * 1.15);
  return ways.reduce((a, b) => (cost(b) < cost(a) ? b : a)).join('\n');
}

// ---- rows --------------------------------------------------------------------------------------

/** A soft key: as large as a keycap, with a keycap's slim skirt, which goes down round the switch, and
 *  its corner round but outside the corner of the switch. */
const KEY = BODY_DIMS.cap;
const KEY_SKIRT = 1.25;
const KEY_CORNER = 2.4;
const KEY_PILLOW: Pillow = { r: 2.4, h: 3.8 };
/** Between two keys, as on a keyboard. */
const BETWEEN = BODY_DIMS.openPitch - KEY;

/** What a button of a row is: a letter or two, a symbol, or a heart-shaped button of its own. */
export type Mark = { text: string } | { symbol: Section | null; swapped?: boolean } | { heart: number; symbol: Section | null };

export interface Row {
  marks: Mark[];
  /** The keyboard's own base round the keys instead of a soft one, and the keycaps on it. */
  keys?: { style: BodyStyle; cap?: BlockKeycap };
}

/** Buttons in a row on one slim base. */
export function rowClicker(k: Kit, v: Values, { marks, keys }: Row): Model {
  const hard = keys?.cap;
  const key = k.rect(KEY, KEY, KEY_CORNER);
  // On a hard cap the marks stay off its shoulders.
  const flat = hard ? k.rect((k.clicker.caps[hard]!.meta.topExtent?.[0] ?? 15.2) - 3.4, (k.clicker.caps[hard]!.meta.topExtent?.[1] ?? 15.2) - 3.4, 1) : faceOf(key, KEY_PILLOW).grow(0.3);
  const letters = capitals(k, String(v.font), marks.map((m) => ('text' in m ? m.text : '')), flat, k.how(v).size);
  const outlines = marks.map((m) => ('heart' in m ? k.heart(m.heart, { tall: 0.98 }).roundIn(1.8).roundOut(2.6) : key));
  const widths = outlines.map((o) => o.box().w);
  const between = keys?.style === 'walls' ? wellSize(BODY_DIMS) + BODY_DIMS.wall - KEY : BETWEEN;
  let x = -(widths.reduce((a, w) => a + w + between, -between) / 2);
  const buttons = marks.map((m, i): Button => {
    const heart = 'heart' in m;
    const at: Pt = [x + widths[i]! / 2, 0];
    x += widths[i]! + between;
    const pillow = heart ? { r: 3.4, h: 4 } : KEY_PILLOW;
    return {
      id: `button-${i + 1}`,
      name: `Button ${i + 1}`,
      outline: outlines[i]!,
      at,
      spot: heart ? switchSpot(outlines[i]!, 1) : 0,
      pillow,
      skirt: heart ? undefined : KEY_SKIRT,
      cap: hard,
      mark: 'text' in m ? letters[i] : m.symbol && within(heart ? faceOf(outlines[i]!, pillow).grow(0.3) : flat, m.symbol, 0, heart ? m.heart * 0.03 : 0),
      swapped: 'swapped' in m && m.swapped,
    };
  });
  return clicker(k, v, { ...(keys ? keyBase(k, v, buttons, keys.style) : waveBase(k, v, buttons)), buttons, spots: { left: 180, right: 0 }, slant: 27, lift: marks.some((m) => 'heart' in m) ? 37 : hard ? 34 : 30 });
}

/** The end with the tunnel in it is longer, for a wall between it and the switch beside it. */
const longer = (k: Kit, v: Values, outline: Section, buttons: Button[]): Section => {
  if (v.ring !== 'hole') return outline;
  const right = v.spot === 'right';
  const o = outline.box();
  const wall = right ? o.x1 - buttons[buttons.length - 1]!.at[0] : buttons[0]!.at[0] - o.x0;
  const more = widthOf(Number(v.hole) || HOLE) + pocketHalf(k, v) - wall;
  const end = outline.and(k.rect(16, o.h * 2, 0, right ? o.x1 : o.x0, o.cy));
  return more > 0 ? outline.add(k.hull(end, end.move(right ? more : -more))) : outline;
};

/** The soft base: it follows the buttons, so a heart in the row shows in it. */
function waveBase(k: Kit, v: Values, buttons: Button[]) {
  // One well for all. The slits between two buttons are closed, the dip of a heart is not.
  const open = k.union(...buttons.map((b) => b.outline.grow(GAP).move(...b.at)));
  const seams = buttons.slice(1).map((b) => k.rect(9, 99, 0, b.at[0] + b.outline.box().x0 - BETWEEN / 2, 0));
  const well = buttons.every((b) => b.outline === buttons[0]!.outline) ? k.hull(open) : open.add(open.roundIn(1.4).and(k.union(...seams)));
  return softBase(k, v, longer(k, v, well.grow(2.2).roundIn(9), buttons), well);
}

/** Closes the dents between keys that have a wall between them: the sides of a row are straight. */
const STRAIGHT = 40;

/** The keyboard's own base: straight walls, one well for all or a wall between the keys. */
function keyBase(k: Kit, v: Values, buttons: Button[], style: BodyStyle): ReturnType<typeof softBase> {
  const { bottomZ, rimZ, floorZ, chamferTop, chamferBottom, cornerR, wall } = BODY_DIMS;
  const made = buildKeyBody(k.wasm, buttons.map((_, col) => ({ row: 0, col })), { style, texture: 'smooth', dims: { concaveR: STRAIGHT } });
  const outline = k.shape(made.outline);
  let base = k.solid(made.solid);
  const long = longer(k, v, outline, buttons);
  if (long !== outline) {
    // Only its end is new: a longer skin round it, with the well of the last key cut out again.
    const last = buttons[v.spot === 'right' ? buttons.length - 1 : 0]!;
    const well = k.rect(wellSize(BODY_DIMS), wellSize(BODY_DIMS), cornerR - wall, ...last.at);
    const skin = k.solid(skinShell(k.wasm, long.rings()[0]!, { bottomZ, rimZ, chamferTop, chamferBottom, texture: 'smooth' }));
    const end = k.prism(k.rect(2 * (Math.abs(outline.box().w - long.box().w) + cornerR + 0.5), 99, 0, v.spot === 'right' ? long.box().x1 : long.box().x0, 0), bottomZ - 1, 99);
    base = base.add(skin.and(end).sub(k.prism(well, floorZ, 99)));
  }
  const slot = new Solid(k.wasm, k.keep, blockPocket(k.wasm, k.clicker.kit.socket, POCKET_FIT_PCT[fitOf(v)], floorZ, k.keep));
  return { base, slot, under: -bottomZ, floor: floorZ, outline: long };
}

/** Letters for buttons: all with capitals of one height, on one line, each in the middle of its own
 *  button; as large as the widest of them allows. */
export function capitals(k: Kit, face: string, texts: string[], room: Section, size: number): (Section | null)[] {
  const ink = texts.map((t) => (k.has(t) ? k.line(t, face, 10).move(0, -5) : null)).map((s) => (s && !s.empty() ? s : null));
  const { w, h } = room.box();
  const most = Math.min(...ink.filter((s) => s !== null).map((s) => { const b = s.box(); return Math.min((w - 0.6) / b.w, h / 2 / Math.max(b.y1, -b.y0)); }));
  const q = Math.max(Math.min(most, 0.5), Math.min(most, Math.min(most, 0.94) * size));
  return ink.map((s) => s && k.printable(s.scale(q)));
}

/** Where a switch goes in an outline that is the same left and right: as near `wish` as leaves a
 *  wall all round it, else where the wall is thickest. A finger lands near the middle, and a switch
 *  under the finger goes down straight. */
export function switchSpot(s: Section, wish: number): number {
  const edge = s.rings().flatMap((r) => r.flatMap((p, i): Pt[] => {
    const q = r[(i + 1) % r.length]!;
    return [0, 0.25, 0.5, 0.75].map((t): Pt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
  }));
  // Half the largest square round (0, y) that stays inside.
  const half = (y: number) => edge.reduce((m, [a, b]) => Math.min(m, Math.max(Math.abs(a), Math.abs(b - y))), 99);
  let best = wish;
  let score = -99;
  for (let i = -24; i <= 24; i++) {
    const y = wish + i * 0.25;
    const now = Math.min(half(y), ROOM + 1.6) - Math.abs(i) * 0.002;
    if (now > score) { score = now; best = y; }
  }
  return best;
}

// ---- the switch --------------------------------------------------------------------------------

const drawn = new WeakMap<object, { m: any; colour: string; finish?: 'metal' }[]>();

/** The switch for the picture, the underside of its flange on z 0: its housing, its cross and its
 *  pins in three greys. Cut apart once and kept. */
function mxSwitch(k: Kit): Prop[] {
  const { kit, switchMesh } = k.clicker;
  let parts = drawn.get(kit);
  if (!parts) {
    const all = k.solid(meshToSolid(k.wasm, switchMesh.positions, switchMesh.indices));
    // The slider with its cross, cut out in the gap it goes down in.
    const cross = all.and(k.solid(k.wasm.Manifold.cube([7.4, 6.2, 9]).translate([-3.7, -3.1, 4.71])));
    const legs = all.below(-5.05).sub(k.rod(2.2, [0, 0, -9], [0, 0, 0]));
    const kept = (s: Solid) => s.m.translate([0, 0, 0]);
    parts = [
      { m: kept(all.sub(cross, legs)), colour: '#a3a9b2' },
      { m: kept(cross), colour: '#eceef1' },
      { m: kept(legs), colour: '#c9b27a', finish: 'metal' },
    ];
    drawn.set(kit, parts);
  }
  return parts.map(({ m, colour, finish }) => ({ solid: new Solid(k.wasm, k.keep, m), colour, finish }));
}
