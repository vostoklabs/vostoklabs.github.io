// A small case that prints flat and open and folds shut: two shallow trays on one hinge, rims that
// meet, a catch that clicks. Outside it is an envelope. The back is the half at y < 0, the cover
// the half at y > 0, both with their outside on the plate. The floors are one colour; the rims and
// the words, higher up, are the other, and so is all of the hinge, or shut it would look striped.
import type { Body, Pose } from '../gift';
import { LAYER, STROKE, type FittedWords, type Kit, type WordsOptions } from '../kit/kit';
import type { Pt, Section } from '../kit/section';
import type { Solid } from '../kit/solid';
import { clearOf, evenKnuckles, hinge } from './hinge';

export interface CaseOptions {
  /** Closed, seen from the front: across, and from the top of the hinge to the far edge. */
  w: number;
  h: number;
  /** Thickness of the floors, and how deep the trays are, whole layers. */
  floor: number;
  deep: number;
  /** Width of the rims: 3.2 at the least, which holds the catch. */
  rim: number;
  /** Width of the rim beside the hinge. Default `rim`. */
  hingeRim?: number;
  /** So far past the hinge its colour goes, no more than the rim beside it: the walls the knuckles
   *  turn against are then of that colour too. Default 0. */
  hingeDye?: number;
  /** Corner radius at the far edge. */
  corner: number;
}
/** The two colours of one half. */
export interface Half {
  low: Solid;
  high: Solid;
}
export interface Case {
  back: Half;
  cover: Half;
  /** Height of the rims, and of the hinge axis. */
  top: number;
  axis: number;
  /** The trays, in place, as they lie on the plate. */
  backTray: Section;
  coverTray: Section;
  /** The outside of the cover, as seen when it is shut and held upright. */
  face: Section;
  /** The cover turned up by an angle: 0 as it prints, 180 shut. */
  pose: (deg: number) => Pose;
  shut: Pose;
}

/** Air left between the shut halves at the hinge; the play in the hinge lets the far edge touch. */
const SHUT = 0.2;
/** How deep the colour of the outside goes: three layers, so nothing shines through. */
const INK = 0.6;
const SUNK = 0.00002;

/** How the catch is made: a tongue on the cover with a lip, and a lip on the back above it, on a
 *  stretch of the rim that is cut free of the floor (`free` long, `beam` thick) and bends out of
 *  the way. The lips overlap by more than the hinge can give, so there is always a click: 0.15 mm
 *  of bend at the least, 0.45 at the most, which strains the plastic under 1 percent. */
const CATCH = { free: 26, beam: 1.2, slit: 0.5, thick: 1.1, w: 12, lip: 0.45, neck: 0.6 };

export function foldingCase(k: Kit, o: CaseOptions): Case {
  const T = o.floor + o.deep;
  const axis = T + SHUT / 2;
  const r = axis - 0.2;
  const near = clearOf(r);
  const far = o.h - r;
  const X = o.w / 2;
  const box = (x: number, y0: number, y1: number, rNear: number, rFar: number) =>
    k.hull(...[-1, 1].flatMap((s) => [k.circle(rFar, s * (x - rFar), y1 - rFar, 32), k.circle(rNear, s * (x - rNear), y0 + rNear, 16)]));
  const cover2 = box(X, near, far, 0.8, o.corner);
  const coverTray = box(X - o.rim, near + (o.hingeRim ?? o.rim), far - o.rim, 1.2, Math.max(1.2, o.corner - o.rim));
  const back2 = cover2.flipY();
  const backTray = coverTray.flipY();
  const joint = hinge(k, { axis, r, pin: 1.25, arm: T, reach: near, knuckles: evenKnuckles(o.w) });
  const half = (whole: Section, tray: Section, arms: Solid): Half => {
    const [above, below] = (arms.m.splitByPlane([0, 0, 1], o.floor) as unknown[]).map((m) => k.solid(m));
    return {
      low: k.plate(whole, 0, o.floor, { bottom: 0.5 }).add(below!),
      high: k.plate(whole.sub(tray), o.floor, o.deep, { top: { r: 0.3, kind: 'chamfer' } }).add(above!),
    };
  };
  const back = half(back2, backTray, joint.fixed);
  const cover = half(cover2, coverTray, joint.turning);
  /** Gives a stretch of the floor of a half to the colour of its rim. */
  const dyed = (h: Half, zone: Solid) => {
    h.high = h.high.add(h.low.and(zone));
    h.low = h.low.sub(zone);
  };
  for (const h of [back, cover]) dyed(h, k.block(o.w + 4, 2 * (near + (o.hingeDye ?? 0)), 40, [0, 0, -1]));

  // The catch, in the middle of the far edge. The lips lean out at 45 degrees, so they print.
  const at = far - CATCH.beam;
  const { lip: L, neck: N } = CATCH;
  const rect = (w: number, y0: number, y1: number) => k.rect(w, Math.abs(y1 - y0), 0, 0, (y0 + y1) / 2);
  const slit = k.prism(rect(CATCH.free, -at, -at + CATCH.slit), -1, T + 2);
  const bay = k.prism(rect(CATCH.w + 1.2, -at, -at + CATCH.thick + 0.8), T - N - 1.2, 9);
  /** A strip across the middle, its section drawn as (y, z). */
  const strip = (pts: [number, number][], w: number) => k.prism(k.shape(pts), 0, w).turn(90, 0, 90).move(-w / 2);
  // Its floor is seen when the card is open.
  dyed(back, k.prism(rect(CATCH.w + 3.6, -at + 0.01, -at + CATCH.thick + 1.8), INK, 9));
  back.low = back.low.sub(slit, bay);
  back.high = back.high.sub(slit, bay).add(strip([[-at - 0.3, T - 2 * L], [-at, T - 2 * L], [-at + L, T - L], [-at + L, T - 0.2], [-at + L - 0.2, T], [-at - 0.3, T]], CATCH.w));
  const y1 = at - L - 0.05;
  const y0 = y1 - CATCH.thick;
  const tongue = strip([[y0, o.floor], [y1, o.floor], [y1, T + N], [at, T + N + L + 0.05], [at, T + N + L + 0.15], [at - 0.4, T + N + 1], [y0 + 0.3, T + N + 1], [y0, T + N + 0.7]], CATCH.w - 1);
  // Room for a fingernail over the catch.
  const nail = k.prism(k.rect(16, 4, 1.2, 0, far + 0.8), T - 4 * LAYER, 9);
  cover.high = cover.high.sub(nail).add(tongue);

  const pose = (deg: number): Pose => ({ turn: [deg, 0, 0], about: [0, 0, axis] });
  return { back, cover, top: T, axis, backTray, coverTray, face: back2, pose, shut: pose(180 + (Math.atan((SHUT * 0.8) / far) * 180) / Math.PI) };
}

export interface OutsideOptions {
  /** How far down the flap comes, share of the height. */
  drop: number;
  /** The seal, centred on the origin, or none. */
  seal: Section | null;
  /** The words, in place. */
  words: Section | null;
  round?: boolean;
}

/** What is drawn on the outside, as seen when shut: the flap as an area, the seal on its tip with a
 *  ring round it, the words. In one colour only their lines. */
export function envelopeFace(k: Kit, c: Case, o: OutsideOptions): Section {
  const f = c.face.box();
  const X = f.x1;
  const tip = f.y1 - f.h * o.drop;
  let flap: Section;
  if (o.round) {
    flap = k.curve([-X, f.y1], [[[-X * 0.62, f.y1 - f.h * 0.3], [-X * 0.34, tip], [0, tip]], [[X * 0.34, tip], [X * 0.62, f.y1 - f.h * 0.3], [X, f.y1]]]);
  } else {
    const sharp = k.shape([[-X, f.y1], [0, tip - 1.6], [X, f.y1]]);
    // Only the tip is rounded; the corners at the hinge stay sharp.
    flap = sharp.roundOut(4).add(sharp.and(k.rect(3 * X, f.h * 0.6, 0, 0, f.y1 + f.h * (0.3 - o.drop * 0.5))));
  }
  const seal = o.seal?.move(0, tip + 1.2) ?? null;
  let art = k.oneColour ? flap.sub(flap.grow(-1.2)).and(k.rect(3 * X, 99, 0, 0, f.y1 - 50.7)) : flap;
  if (seal) {
    art = art.sub(seal.grow(1.3)).roundOut(0.3);
    art = art.add(k.oneColour ? seal.sub(seal.grow(-1.2)) : seal);
  }
  return o.words ? art.add(o.words) : art;
}

/** The folds pressed into the outside, as seen when shut: the two that come up from the lower corners
 *  to a point `tip`, and a groove round the seal, which then stands out like wax. They stop short of
 *  what is drawn there (`art`). A fold with next to nothing left at its corner is left out: what is
 *  left higher up would look like a scratch. */
export function envelopeFolds(k: Kit, c: Case, tip: Pt, o: Pick<OutsideOptions, 'seal' | 'words'> & { art: Section }): Section {
  const f = c.face.box();
  const seal = o.seal?.move(...tip) ?? null;
  const fold = (x: number): Section[] => {
    let s = k.hull(k.circle(0.55, x, f.y0 + 1.6, 16), k.circle(0.55, ...tip, 16)).sub(o.art.grow(1.2));
    if (seal) s = s.sub(k.hull(seal).grow(1.9));
    if (o.words) s = s.sub(k.hull(...o.words.islands()).grow(1.6));
    const long = (part: Section) => Math.hypot(part.box().w, part.box().h);
    const [first, ...rest] = s.islands().sort((a, b) => a.box().y0 - b.box().y0);
    return first && first.box().y0 < f.y0 + 3 && long(first) > 12 ? [first, ...rest.filter((r) => long(r) > 5)] : [];
  };
  return k.union(...fold(f.x0 + 1.2), ...fold(f.x1 - 1.2), ...(seal ? [seal.grow(1.3).sub(seal.grow(0.02))] : []));
}

/** Draws on the outside of a half, which lies on the plate: a second colour level with the first,
 *  or, in one colour, a cut whose roof comes in by steps, so that it needs no support. `folds` are
 *  shallow grooves in either. */
export function drawOutside(k: Kit, half: Solid, art: Section, folds?: Section): { solid: Solid; ink: Solid | null } {
  if (folds) {
    const cut = k.prism(folds, -1, 1 + 2 * LAYER);
    const { solid, ink } = drawOutside(k, half, art);
    return { solid: solid.sub(cut), ink: ink && ink.sub(cut) };
  }
  if (!k.oneColour) {
    const ink = k.prism(art, -1, 1 + INK);
    return { solid: half.sub(ink), ink: ink.and(half) };
  }
  // Straight walls first, for a shadow that reads; then each layer comes in a little.
  let cut = art;
  let solid = half.sub(k.prism(cut, -1, 1 + INK));
  for (let i = 0; i < 3; i++) {
    cut = cut.grow(-LAYER);
    if (cut.area() < 0.05) break;
    solid = solid.sub(k.prism(cut, INK + i * LAYER - 0.001, LAYER + 0.001));
  }
  return { solid, ink: null };
}

/** Words as large as a room allows, still as thin as their font draws them. */
export const fitWords = (k: Kit, text: unknown, face: string, room: Section, o: WordsOptions): FittedWords | null =>
  (k.has(text) ? k.words(String(text), face, room, { ...o, stroke: 0 }) : null);

/** The outline to build from: strokes thick enough to print, and light fonts given a little weight,
 *  or a short word looks lost. No finer than shows, so what is made from it is quick. */
export function inked(w: FittedWords): Section {
  const floor = Math.max(STROKE, w.cap * 0.13);
  const s = w.shape.simplify(0.03);
  // A first guess from the average stroke, area over half the edge; then up until it holds.
  let edge = 0;
  for (const r of s.rings()) for (let i = 0; i < r.length; i++) edge += Math.hypot(r[i]![0] - r[(i + 1) % r.length]![0], r[i]![1] - r[(i + 1) % r.length]![1]);
  const most = 0.035 * s.area();
  let by = Math.max(0, Math.ceil(((floor - (2 * s.area()) / edge) / 2) * 20) / 20);
  for (; by < 0.45; by += 0.1) {
    // Mitred, not rounded: on curves drawn this fine it is the same, for a tenth of the points.
    const t = s.growSharp(by, 2).simplify(0.03);
    if (t.sub(t.growSharp(-floor / 2, 2).growSharp(floor / 2 + 0.04, 2)).area() <= most) return t;
  }
  return s.growSharp(by, 2).simplify(0.03);
}

/** Words standing on the floor of a tray, a hair's breadth in it: on exactly its height a word now
 *  and then stays a solid of its own. */
export const raised = (k: Kit, s: Section, floor: number): Solid => k.plate(s, floor - SUNK, k.raise + SUNK, { top: { r: 0.2, kind: 'chamfer' } });

/** The case as bodies for the plate and the views: the halves, and whatever stands in the trays. */
export function caseBodies(c: Case, slots: [string, string], show: Record<string, Pose>, o: { cover: { solid: Solid; ink: Solid | null }; inCover?: Solid; inBack?: Solid }): Body[] {
  const [a, b] = slots;
  return [
    { slot: a, name: 'Back', solid: c.back.low },
    { slot: b, name: 'Back rim', solid: c.back.high },
    ...(o.inBack ? [{ slot: b, name: 'Back words', solid: o.inBack }] : []),
    { slot: a, name: 'Cover', solid: o.cover.solid, show },
    { slot: b, name: 'Cover rim', solid: c.cover.high, show },
    ...(o.inCover ? [{ slot: b, name: 'Cover words', solid: o.inCover, show }] : []),
    ...(o.cover.ink ? [{ slot: b, name: 'Seal and name', solid: o.cover.ink, show }] : []),
  ];
}
