// The bauble, built in the worker: the body with its pattern, the words wrapped round it and
// pocketed into it, and the screw-in hanger, each as one closed mesh. Every shape comes off the
// shelf (`@vostok/turned`'s body, relief, wrap and thread); this file only puts them together.
//
//   body     the outside with its relief, minus the smooth cavity (the outline moved in by the
//            wall plus the deepest cut), the thread's bore, the words (their key becomes a
//            pocket) and the provenance voids buried in the foot disc
//   words    the letters, and the symbols wrapped like one-glyph lines (each copy of a repeated
//            one the same solid turned about the axis), stand on the relief: keyed 0.4 mm below
//            its deepest groove, so their backs fill the grooves, trimmed to the cavity in case a
//            curve takes a key that far, and their raise above the crests. With a smooth backdrop
//            the relief keeps a patch clear under the words and under each symbol (their outline
//            or a plate, `backdrop.ts`), and
//            they key 0.4 mm into its smooth wall instead. They touch the body's pocket and never
//            overlap it. In One colour mode, or in the body's colour, they are added to the body
//            instead: the same colour never costs a change.
//   hanger   stub tip on z = 0, as it prints on plate 2, with its own voids in the stub's core;
//            or none, for a body that ends in a finial (`tops.ts`): no thread, its bore filled
//   top      the Built-in loop on the finial's stem: its own part in the hanger's colour on
//            plate 1, or the body's. The Hole is the body's own knob, a string hole through it.
//   letters  glue-in (`glue.ts`): the words, texts and symbols as pieces of their own, face down
//            on plate 2, and slots for them cut into the body (always on a smooth patch, the
//            cavity moved in so the whole wall stays under them); `words` is then the pieces in
//            their slots, for the preview only
//
// Everything is in print position (each piece standing on z = 0 at the origin); main.ts places
// the hanger on the neck for the assembled view.
import type { Diagnostic } from '@vostok/ui-kit';
import { csOf, solidFromMesh, withScope, type Keep } from '@vostok/manifold';
import { polarVoids } from '@vostok/watermark';
import { BODY, bodyOutline, type BodyCurve, cageCutter, cagePlan, GLUE, reliefCavity, reliefMesh, reliefReach, reliefWithCut, threadBore, THREAD, WRAP, wrapSolid, type BodyStyle, type ReliefPattern, type ReliefPlan, type RibProfile, type Ring, type WrapLayout } from '@vostok/turned';
import { printedVolume } from '../print';
import { backdropMasks, type Backdrop, type PlateShape } from './backdrop';
import { buildHanger, HANGER, stringHole, type HangerHead } from './hanger';
import { buildTop, finialFor, isHangerTop, knobHole, neckPlug, TOPS, type HangerTop } from './tops';
import { hangOf, isJingle, jinglePlaces, markSpec, onPlate, type Pose } from './bells';
import { jingleOpenings, jingleParts, jointMask } from './jingle';
import { splitStripes, stripeRegion } from './stripes';
import { closeGaps, thickenThinLines, LOGO_THICKENED } from './logo';
import { buildGlue, type GlueBuild, type GlueItem } from './glue';

export interface BuildRequest {
  style: BodyStyle;
  size: number;
  /** The customer's own outline, or null (absent) for the style's. */
  curve?: BodyCurve | null;
  pattern: ReliefPattern;
  depth: number;
  count: number;
  twist: number;
  /** The custom pattern's rib. */
  profile?: RibProfile;
  /** The words as laid out on the main thread, or null for none. */
  words: { layout: WrapLayout; islands: Ring[][][]; raise: number; apart: boolean } | null;
  /** The symbols, each laid out as a line of one glyph where its first copy goes, with every
   *  copy's turn about the axis (degrees, the first 0); printed with the words, as they are.
   *  `rotate`: the symbol's own turn as laid out, degrees (its plate turns with it). `text`: an
   *  added text laid out the same way (its letters are held to the face's least size already, so
   *  the symbols' stroke check is not run on it). `gap`: your logo's parts closer than this, mm,
   *  are joined first (`logo.ts`). `own`: the symbols (not the added texts) print in a colour of
   *  their own, `apart` from the body when it is not the body's; absent, they are in the words'
   *  part, as they always were. */
  symbols?: { list: { layout: WrapLayout; islands: Ring[][]; turns: number[]; index: number; rotate?: number; text?: boolean; gap?: number }[]; raise: number; apart: boolean; own?: { apart: boolean } } | null;
  /** Under the words and symbols: the pattern runs on under them (the default), or a smooth
   *  patch round each that they stand on, following their outline ('flat') or a plate
   *  (`backdrop.ts`). */
  backdrop?: Backdrop;
  /** The plate's margin and corners, for the backdrop 'plate'. Absent: the defaults. */
  plate?: PlateShape;
  /** A screw-in head; or the body ends in a finial (`tops.ts`): the Built-in loop printed on it, or
   *  the Hole, a string through its knob and no hanger at all. */
  hanger: HangerHead | HangerTop | 'hole';
  /** Degrees about the axis the string hole faces once the ornament is together, as the wrap
   *  core's `around` counts (0 faces -Y, counter-clockwise from above): the words' own, so the
   *  hole and the words face the same way. A screw-in hanger is never turned for it: the body's
   *  thread starts where the hanger, screwed home, ends facing so. Absent: every part as it is
   *  modelled, unturned. */
  face?: number;
  /** A top printed with the body is its own part, in the hanger's colour (AMS, a colour of its
   *  own); otherwise it is the body's. */
  topApart?: boolean;
  /** mm a side. */
  fit: number;
  /** The body in two colours: `count` stripes turning `twist` degrees from the foot to the
   *  shoulder (`stripes.ts`). Absent: one colour. */
  stripes?: { count: number; twist: number } | null;
  /** Glue-in (`glue.ts`): the words, texts and symbols as pieces of their own for plate 2, and
   *  slots for them in the body; the backdrop is then never the pattern. Absent: as before. */
  glue?: boolean;
  /** The provenance seeds: the body's (written in the app) and the hanger's (the build's). An
   *  empty seed buries nothing. */
  seeds: { body: string; hanger: string };
  /** 'coarse' while values are moving; 'full' (the default) once they rest, and for the file. */
  resolution?: 'coarse' | 'full';
}

export interface MeshOut {
  vertProperties: Float32Array;
  triVerts: Uint32Array;
  /** mm³. */
  volume: number;
  zMin: number;
  zMax: number;
}

export interface BuildResult {
  /** `printed`: what the slicer lays down, mm3 (walls each side and infill between, not the
   *  solid volume; see `printedVolume`). */
  body: MeshOut & { printed: number };
  words: MeshOut | null;
  /** The symbols in a colour of their own (`BuildRequest.symbols.own`), where a symbol over the
   *  words shows and the words give way to it. Absent or null: they are in `words`, or the body's. */
  symbols?: MeshOut | null;
  /** Null for the Hole and the tops printed with the body: nothing to print but the body. */
  hanger: MeshOut | null;
  /** A top printed with the body, as its own part in the hanger's colour: standing on the neck
   *  where it prints, on plate 1. Null when there is none, or it is the body's. */
  top: MeshOut | null;
  /** The body's stripes, in their own colour: the part of the body inside the stripe region, the
   *  rest staying in `body`. Absent or null: one colour. */
  stripes?: (MeshOut & { printed: number }) | null;
  /** The hanger screwed home: turn it by `turn` degrees about z, then lift it by `lift` mm. Null
   *  for the Hole. */
  seat: { turn: number; lift: number } | null;
  relief: ReliefPlan;
  /** What the build found that will not print: a symbol with strokes under 0.8 mm. */
  diagnostics: Diagnostic[];
  /** What the build changed so it prints, for the status line (your logo's thin lines thickened). */
  notes?: string[];
  resolution: 'coarse' | 'full';
  ms: number;
  /** Where the body and the words sit as the ornament hangs, from where they print (the Icicle
   *  prints turned over, standing on its neck: `bells.ts`). Absent: they print as they hang. */
  hang?: Pose;
  /** Glue-in: every piece as it prints, face down in reading order, for the letters' plate (2),
   *  with how many there are (words and texts; symbols, each copy counted; letters split into
   *  parts to lie flat) and their footprint on the bed (mm², mm). `words` is then the pieces in
   *  their slots, shown, never exported. */
  letters?: (MeshOut & { letters: number; symbols: number; split: number; area: number; perimeter: number }) | null;
  /** The words' part one item at a time, for the stage only (a drag moves one without a rebuild):
   *  'words', `text:<index>:0`, and `symbol:<index>:<copy>` for each copy round, in the frame
   *  `words` is in, untrimmed inside. Present when the words print apart from the body and not
   *  glued in, and not on the jingle bell. Never exported. */
  items?: (MeshOut & { key: string })[];
  /** More pieces in the body's colour, each its own object on plate 1 where it prints (the
   *  jingle bell's lower half and ball: `jingle.ts`), with where it sits as the ornament hangs. */
  extras?: { name: string; mesh: MeshOut & { printed: number }; hang: Pose }[];
}

/** Solids that outlive a build: the bore and the hanger change only with the size or the
 *  hanger's own settings, and each costs more than the rest of a build. The worker keeps one; a
 *  test passes none and builds everything fresh. */
export interface BuildCache {
  bore?: { key: string; solid: any };
  hanger?: { key: string; solid: any };
  /** The least size, mm, each symbol outline that was too thin prints at, by its layout. */
  thin?: Map<string, number>;
}

/** The cached solid for `key`, made by `make` when the key changed (the old one is deleted). */
function cached(cache: BuildCache, slot: 'bore' | 'hanger', key: string, make: () => any): any {
  const hit = cache[slot];
  if (hit?.key === key) return hit.solid;
  hit?.solid.delete();
  const solid = make();
  cache[slot] = { key, solid };
  return solid;
}

export function meshOut(solid: any): MeshOut {
  const m = solid.getMesh();
  const np = m.numProp;
  const n = m.vertProperties.length / np;
  // Positions only: the viewer and the 3MF take xyz.
  const vp = new Float32Array(n * 3);
  let zMin = Infinity;
  let zMax = -Infinity;
  for (let i = 0; i < n; i++) {
    vp[i * 3] = m.vertProperties[i * np];
    vp[i * 3 + 1] = m.vertProperties[i * np + 1];
    const z = m.vertProperties[i * np + 2];
    vp[i * 3 + 2] = z;
    if (z < zMin) zMin = z;
    if (z > zMax) zMax = z;
  }
  return { vertProperties: vp, triVerts: Uint32Array.from(m.triVerts), volume: solid.volume(), zMin, zMax };
}

/** The provenance mark (invariant 2): small spheres from the seed, buried with ≥ 0.9 mm of solid
 *  round them. Null when the seed is empty (dev builds) or nothing fits. */
function voids(wasm: any, keep: Keep, seed: string, spec: Parameters<typeof polarVoids>[1]): any {
  let all: any = null;
  for (const v of polarVoids(seed, spec)) {
    const a = (v.thetaDeg * Math.PI) / 180;
    const s = keep(keep(wasm.Manifold.sphere(v.d / 2, 12)).translate([v.r * Math.cos(a), v.r * Math.sin(a), v.z]));
    all = all ? keep(all.add(s)) : s;
  }
  return all;
}

/** mm the letters' trim stands into the cavity: two faces on one surface do not survive the
 *  file's float rounding (they come apart into slivers where body and words meet). */
const PAST_SKIN = 0.02;

/** The thinnest stroke a nozzle lays reliably, two lines, mm; and the share of a symbol's ink
 *  that may be thinner (the tips of points, which round off as they print). */
const STROKE = 0.8;
const THIN_SHARE = 0.02;

/** The share of the ink, islands in mm scaled by `k`, that is thinner than `STROKE`: what an
 *  opening (in by half the stroke, then out again) takes away. */
function thinShare(wasm: any, islands: Ring[][], k: number): number {
  return withScope((keep) => {
    const rings: Ring[] = [];
    for (const isl of islands)
      isl.forEach((ring, i) => {
        if (ring.length < 3) return;
        let a = 0;
        for (let j = 0; j < ring.length; j++) {
          const p = ring[j]!;
          const q = ring[(j + 1) % ring.length]!;
          a += p[0] * q[1] - q[0] * p[1];
        }
        const r = ring.map(([x, y]) => [x * k, y * k] as [number, number]);
        rings.push((a > 0) === (i === 0) ? r : r.reverse());
      });
    const cs = keep(csOf(wasm, rings, 'Positive'));
    const area = cs.area();
    if (!(area > 0)) return 0;
    const open = keep(keep(cs.offset(-STROKE / 2, 'Round', 2, 32)).offset(STROKE / 2, 'Round', 2, 32));
    return Math.max(0, (area - open.area()) / area);
  });
}

/** The size, mm, a symbol built `size` mm tall needs for every stroke to print, or null when it
 *  prints as it is. */
function leastSize(wasm: any, islands: Ring[][], size: number): number | null {
  if (thinShare(wasm, islands, 1) <= THIN_SHARE) return null;
  let lo = 1;
  let hi = 8;
  if (thinShare(wasm, islands, hi) > THIN_SHARE) return Math.ceil(size * hi);
  for (let it = 0; it < 8; it++) {
    const mid = (lo + hi) / 2;
    if (thinShare(wasm, islands, mid) > THIN_SHARE) lo = mid;
    else hi = mid;
  }
  return Math.ceil(size * hi);
}

/** The area of a closed mesh's triangles, mm2. */
function areaOf(m: { vertProperties: Float32Array; triVerts: Uint32Array }): number {
  const v = m.vertProperties;
  const t = m.triVerts;
  let a = 0;
  for (let i = 0; i < t.length; i += 3) {
    const p = t[i]! * 3, q = t[i + 1]! * 3, r = t[i + 2]! * 3;
    const ux = v[q]! - v[p]!, uy = v[q + 1]! - v[p + 1]!, uz = v[q + 2]! - v[p + 2]!;
    const wx = v[r]! - v[p]!, wy = v[r + 1]! - v[p + 1]!, wz = v[r + 2]! - v[p + 2]!;
    a += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
  }
  return a / 2;
}

export function buildBauble(wasm: any, req: BuildRequest, cache?: BuildCache): BuildResult {
  const t0 = performance.now();
  const resolution = req.resolution ?? 'full';
  const outline = bodyOutline({ style: req.style, size: req.size, curve: req.curve ?? null, ...finialFor(req.hanger) });
  const words = req.words && req.words.islands.some((l) => l.length) ? req.words : null;
  // Your logo's parts too close for a nozzle line between them are joined first, and its lines too
  // thin for two nozzle lines thickened (a line drawing's often are), said in the status line.
  let thickened = false;
  const symbols = (req.symbols?.list.filter((x) => x.islands.length) ?? []).map((x) => {
    if (!x.gap) return x;
    const thick = thickenThinLines(wasm, closeGaps(wasm, x.islands, x.gap), STROKE);
    thickened ||= thick.thickened;
    return { ...x, islands: thick.islands };
  });
  // A smooth backdrop: an outline or a plate round the words, and round each copy of each symbol.
  // The open cage (the Lattice) always keeps solid wall under them: there "Pattern" is the Outline.
  const isCage = req.pattern === 'cage';
  // Glue-in pieces always stand on a smooth patch: their slots' edges need it.
  const glue = req.glue === true;
  const smoothUnder = (isCage || glue) && (req.backdrop ?? 'pattern') === 'pattern';
  const mask = backdropMasks(smoothUnder ? { ...req, backdrop: 'flat' } : req, words, symbols);
  // The jingle bell's halves screw together at its band: the pattern keeps clear of the joint.
  const jingle = isJingle(outline.style);
  const kept = jingle ? [...mask, jointMask(outline)] : mask;
  const { mesh, plan } = reliefMesh(outline, { pattern: req.pattern, depth: req.depth, count: req.count, twist: req.twist, ...(req.profile ? { profile: req.profile } : {}), ...(kept.length ? { mask: kept } : {}) }, resolution);
  const patched = mask.length > 0 && plan.depth > 0;
  // The cage's openings, clear of every patch (`cage.ts`): the blades after their limits.
  const cage = isCage ? cagePlan(outline, plan, { blades: plan.count, width: plan.depth, twist: plan.twist, mask: kept, resolution }) : null;
  // Glue-in: the cavity moved in as for a cut the slots' depth, so the whole wall stays under every
  // slot whatever the pattern (null: the inside would close, said below). Everything inside, the
  // cavity, the bore, the foot and its mark, follows `inside`; the pattern is `plan`'s.
  const roomy = glue && (words || symbols.length) ? reliefWithCut(outline, plan, GLUE.depth) : plan;
  const inside = roomy ?? plan;
  // The air inside, smooth under the relief: coarse while values move.
  const cavityMesh = reliefCavity(outline, inside, { segments: resolution === 'full' ? 144 : 64 });
  const own: BuildCache = {};
  const store = cache ?? own;
  try {
    return withScope((keep) => {
      // A finial (`tops.ts`): no thread, and the cavity's plain bore stops under a 45° cone
      // (`neckPlug`), so the finial is solid. The Hole: a string through its knob, no hanger.
      const hole = req.hanger === 'hole';
      const top = isHangerTop(req.hanger) ? req.hanger : null;
      const head = hole || top ? null : (req.hanger as HangerHead);
      // Screwed home: the collar's 45° cone in the bore's 45° lead-in (test plate A's arithmetic),
      // the helix lined up by turning it with the lift.
      const lift = outline.height - THREAD.boreLeadIn - (THREAD.depth + req.fit) - HANGER.stubLength;
      // The hanger, screwed home, ends turned `seated` degrees; its string hole runs along y (a
      // ring's face) or x (the bar's length), and faces the words when the thread is turned by
      // `spin`: the whole helix turned, the hanger seats turned as much more.
      const seated = (360 * lift) / THREAD.pitch;
      // The Hole's runs left to right and the loop's front to back, as modelled: turned as much.
      const turnFor = (axis: 'x' | 'y') => (req.face === undefined ? 0 : req.face - (axis === 'x' ? 90 : 0));
      const spin = head && req.face !== undefined ? turnFor(stringHole(head, 0).axis) - seated : 0;
      // The thread starts low enough to run out into the cavity, which a deep relief lowers.
      const bore = hole || top ? null : keep(cached(store, 'bore', `${inside.cavity.threadFrom}:${outline.height}`, () => threadBore(wasm, { from: inside.cavity.threadFrom, to: outline.height })).rotate([0, 0, spin]));

      // Everything that comes out of the body goes in one cut: the cavity, the bore, the pockets
      // the words key into, and the provenance voids. Each cut costs a pass over the whole body.
      // While values move (coarse) the preview is the outside alone: all of that is inside, out of
      // sight, so none of it is cut. The full build, the one the file gets, cuts it all. The cage's
      // openings are what is seen, so it is cut through while values move too, more coarsely.
      const preview = resolution === 'coarse' && !cage;
      const cavity = keep(solidFromMesh(wasm, cavityMesh));
      let cutter = bore ? keep(cavity.add(bore)) : keep(cavity.subtract(keep(neckPlug(wasm, { height: outline.height, boreR: outline.boreR, boreBottom: inside.cavity.boreBottom }))));
      // The Hole runs through the knob left to right: turned so it faces the words.
      if (hole) cutter = keep(cutter.add(keep(keep(knobHole(wasm, outline)).rotate([0, 0, turnFor('x')]))));
      // While a value moves the cage is its openings and the air they open into, nothing more.
      let sketch: any = null;
      if (cage) {
        const openings = cageCutter(wasm, outline, cage, inside.cavity.inset, resolution);
        if (openings) cutter = keep(cutter.add(keep(openings)));
        if (resolution === 'coarse') sketch = openings ? keep(cavity.add(openings)) : cavity;
      }
      // In the foot disc, solid from the axis to the foot's edge, z 0–3: voids of Ø 0.5–0.7 at
      // z 1.25–1.75 keep 0.9 mm above and below, and stay 2 mm inside the edge. In a point's solid
      // tip, or an open mouth's rim, where those have no foot disc (`bells.ts`).
      const footVoids = voids(wasm, keep, req.seeds.body, markSpec(outline, inside.reach.in));
      if (footVoids) cutter = keep(cutter.add(footVoids));

      let wordsOut: MeshOut | null = null;
      // Each item of the words' part on its own, for the stage (`BuildResult.items`).
      const pieces: { key: string; solid: any }[] = [];
      let itemsOut: (MeshOut & { key: string })[] | undefined;
      let letters: any = null;
      // The symbols in a colour of their own (`req.symbols.own`): their part, and whether it prints
      // apart from the body.
      let symLetters: any = null;
      let symApart = false;
      let symbolsOut: MeshOut | null = null;
      let glued: GlueBuild | null = null;
      const diagnostics: Diagnostic[] = [];
      if (glue && roomy === null) diagnostics.push({ level: 'error', code: 'glue-room', message: 'No room for the slots on this shape', fix: 'Make it bigger, or print with an AMS.' });
      const apart = words?.apart ?? req.symbols?.apart ?? true;
      if (words || symbols.length) {
        // The key fills the grooves and stops inside the wall; on a smooth patch it goes 0.4 mm
        // into the patch's wall. Where the ball's curve would take a corner of it to the cavity,
        // the cavity (drawn a hair further in) trims it.
        const reach = reliefReach(plan);
        const key = patched ? WRAP.key : reach.in + WRAP.key;
        const parts: any[] = [];
        if (words && !glue) {
          parts.push(keep(wrapSolid(wasm, outline, words.layout, words.islands, { raise: reach.out + words.raise, key })));
          pieces.push({ key: 'words', solid: parts[parts.length - 1] });
        }
        for (const sym of symbols) {
          // One copy wrapped; the others are the same solid turned about the axis.
          if (!glue) {
            const one = keep(wrapSolid(wasm, outline, sym.layout, [sym.islands], { raise: reach.out + req.symbols!.raise, key }));
            sym.turns.forEach((t, copy) => {
              const solid = t ? keep(one.rotate([0, 0, t])) : one;
              parts.push(solid);
              pieces.push({ key: `${sym.text ? 'text' : 'symbol'}:${sym.index}:${copy}`, solid });
            });
          }
          if (sym.text) continue;
          // Strokes under two nozzle lines: refused, with the size that prints.
          const id =`${sym.index}:${sym.layout.cap.toFixed(3)}:${sym.islands.length}:${sym.islands[0]?.[0]?.[0]?.join(',')}`;
          const thin = store.thin ?? (store.thin = new Map());
          if (!thin.has(id)) {
            if (thin.size > 64) thin.clear();
            thin.set(id, leastSize(wasm, sym.islands, sym.layout.cap) ?? 0);
          }
          const least = thin.get(id)!;
          if (least > 0) diagnostics.push({ level: 'error', code: `symbol-thin-${sym.index}`, message: 'A symbol is too thin to print at this size', fix: `Make it at least ${least} mm.` });
        }
        if (glue) {
          // Read in order on their plate: the words, the added texts, then the symbols.
          const items: GlueItem[] = [];
          if (words) items.push({ layout: words.layout, islands: words.islands, turns: [0], what: 'letters' });
          for (const sym of symbols) if (sym.text) items.push({ layout: sym.layout, islands: [sym.islands], turns: sym.turns, what: 'letters' });
          for (const sym of symbols) if (!sym.text) items.push({ layout: sym.layout, islands: [sym.islands], turns: sym.turns, what: 'symbol' });
          glued = buildGlue(wasm, keep, outline, items, words?.raise ?? req.symbols?.raise ?? WRAP.raiseMax, !preview);
          diagnostics.push(...glued.diagnostics);
          if (glued.slots && !preview) cutter = keep(cutter.add(glued.slots));
        } else {
          // Symbols in a colour of their own are a part of their own; the words and the added
          // texts stay one part, giving way where a symbol lies over them. Without `own`, one part.
          const own = req.symbols?.own;
          const isSym = (key: string) => !!own && key.startsWith('symbol:');
          const trim = (x: any) => (preview ? x : keep(x.subtract(keep(solidFromMesh(wasm, reliefCavity(outline, inside, { segments: 96, past: PAST_SKIN }))))));
          const wordParts = own ? pieces.filter((p) => !isSym(p.key)).map((p) => p.solid) : parts;
          const symParts = own ? pieces.filter((p) => isSym(p.key)).map((p) => p.solid) : [];
          letters = wordParts.length ? trim(keep(wasm.Manifold.union(wordParts))) : null;
          symLetters = symParts.length ? trim(keep(wasm.Manifold.union(symParts))) : null;
          if (letters && symLetters) letters = keep(letters.subtract(symLetters));
          symApart = !!own?.apart;
          if (letters && apart) {
            if (!preview) cutter = keep(cutter.add(letters));
            wordsOut = meshOut(onPlate(letters, outline, keep));
          }
          if (symLetters && symApart) {
            if (!preview) cutter = keep(cutter.add(symLetters));
            symbolsOut = meshOut(onPlate(symLetters, outline, keep));
          }
          const shownApart = pieces.filter((p) => (isSym(p.key) ? symApart : apart));
          if (!jingle && shownApart.length) itemsOut = shownApart.map((p) => ({ key: p.key, ...meshOut(onPlate(p.solid, outline, keep)) }));
        }
      }
      const shell = keep(solidFromMesh(wasm, mesh));
      let body = preview ? shell : keep(shell.subtract(sketch ?? cutter));
      // One colour, or the body's colour: the letters are the body's own.
      if (letters && !apart) body = keep(body.add(letters));
      if (symLetters && !symApart) body = keep(body.add(symLetters));
      // The loop printed with the body: its own part standing on the finial's flat top (one colour
      // change, at the seam), or the body's own, starting a hair down the stem.
      let topOut: MeshOut | null = null;
      if (top) {
        // The loop's eye runs front to back: turned so it faces the words.
        const made = (sink: number) => keep(keep(buildTop(wasm, top, outline.height, sink)).rotate([0, 0, turnFor('y')]));
        if (req.topApart) topOut = meshOut(onPlate(made(0), outline, keep));
        else body = keep(body.add(made(TOPS.sink)));
      }
      // The jingle bell: the top half is the body from here on, the lower half and the ball print
      // beside it (`jingle.ts`). While values move, the closed bell with its holes and slots.
      let extras: { name: string; solid: any; hang: Pose }[] = [];
      let female: any = null;
      if (jingle && preview) {
        // Closed and where it hangs: not yet split, so not yet laid out on the plate.
        body = keep(body.subtract(jingleOpenings(wasm, keep, outline)));
        if (letters && apart) wordsOut = meshOut(letters);
        if (symLetters && symApart) symbolsOut = meshOut(symLetters);
      } else if (jingle) {
        // The pockets the raised parts key into: the words', the symbols' own, or the glue slots.
        const keyed = [letters && apart ? letters : null, symLetters && symApart ? symLetters : null].filter((x) => x !== null);
        const pockets = keyed.length === 2 ? keep(keyed[0].add(keyed[1])) : keyed[0] ?? glued?.slots ?? null;
        const parts = jingleParts(wasm, keep, outline, body, shell, req.fit, req.seeds.body, Math.max(BODY.footThickness, inside.cavity.inset), pockets);
        body = parts.top;
        female = parts.female;
        if (letters && apart) wordsOut = meshOut(onPlate(keep(letters.subtract(parts.female)), outline, keep));
        if (symLetters && symApart) symbolsOut = meshOut(onPlate(keep(symLetters.subtract(parts.female)), outline, keep));
        const at = jinglePlaces(outline);
        extras = [
          { name: 'Lower half', solid: keep(parts.lower.translate([at.lower[0], at.lower[1], 0])), hang: { over: false, x: -at.lower[0], y: -at.lower[1], z: 0 } },
          { name: 'Ball', solid: keep(parts.ball.translate([at.ball[0], at.ball[1], 0])), hang: { over: false, x: -at.ball[0], y: -at.ball[1], z: parts.ballRest } },
        ];
      }

      // Glue-in: the pieces in their slots, shown where the words would be (the jingle bell's top
      // half keeps clear of its thread's run-out, as the words do).
      if (glued?.placed) {
        const inPlace = female ? keep(glued.placed.subtract(female)) : glued.placed;
        wordsOut = meshOut(jingle && preview ? inPlace : onPlate(inPlace, outline, keep));
      }

      const hanger = head === null ? null : cached(store, 'hanger', `${head}:${req.fit}:${req.seeds.hanger}`, () =>
        withScope((k) => {
          const h = k(buildHanger(wasm, { head, fit: req.fit, ridge: false }));
          // The stub's core is Ø 7.8 or more at every Fit: voids within 2 mm of the axis keep
          // 0.9 mm of solid round them, between the tip's chamfer and the collar.
          const v = voids(wasm, k, req.seeds.hanger, { count: 4, minGapDeg: 60, r: [0.4, 1.4], z: [1.6, 2.4], d: [0.5, 0.2] });
          return v ? h.subtract(v) : h.translate([0, 0, 0]);
        }),
      );

      // Stripes: the finished body split by the stripe region into its two colours, last, so the
      // relief, the cavity, the bore and the words' pockets are in both (`stripes.ts`). They stop at
      // the shoulder: the neck stays the body's colour. Not on the jingle bell (its pieces print apart).
      let striped: any = null;
      if (req.stripes && !jingle) {
        const region = keep(stripeRegion(wasm, { count: req.stripes.count, twist: req.stripes.twist, height: outline.neckStart, radius: outline.maxR + 5 }));
        const split = splitStripes(body, region);
        body = keep(split.plain);
        striped = keep(split.stripes);
      }
      // The Icicle turned over onto its neck, the jingle bell's top half down onto its rim
      // (`bells.ts`); every other body prints as it hangs.
      const laid = !(jingle && preview);
      const bodyOut = meshOut(laid ? onPlate(body, outline, keep) : body);
      const stripesOut = striped ? meshOut(laid ? onPlate(striped, outline, keep) : striped) : null;
      const hang = laid ? hangOf(outline) : null;
      // The preview's estimate: the cavity was not cut, so its volume comes off here, from each
      // colour by its share.
      if (preview) {
        const air = cavity.volume();
        const own = bodyOut.volume / (bodyOut.volume + (stripesOut?.volume ?? 0));
        bodyOut.volume -= air * own;
        if (stripesOut) stripesOut.volume -= air * (1 - own);
      }
      // Walls along the relief and along the cavity, infill between (the voids and the words'
      // pockets are small beside them). The cage's wall is the strong one, three loops, and its
      // surface is the body's own: the openings' sides count, the openings do not.
      const loops = outline.wall > BODY.wallThin + 1e-9 || cage ? 3 : 2;
      const skin = cage || extras.length ? areaOf(bodyOut) + (stripesOut ? areaOf(stripesOut) : 0) : areaOf(mesh) + areaOf(cavityMesh);
      // Two colours print what one would, shared by volume.
      const printed = printedVolume(bodyOut.volume + (stripesOut?.volume ?? 0), skin, loops);
      const share = stripesOut ? stripesOut.volume / (bodyOut.volume + stripesOut.volume) : 0;
      return {
        body: { ...bodyOut, printed: printed * (1 - share) },
        ...(stripesOut ? { stripes: { ...stripesOut, printed: printed * share } } : {}),
        words: wordsOut,
        ...(symbolsOut ? { symbols: symbolsOut } : {}),
        ...(thickened ? { notes: [LOGO_THICKENED] } : {}),
        ...(itemsOut ? { items: itemsOut } : {}),
        hanger: hanger ? meshOut(hanger) : null,
        top: topOut,
        seat: hanger ? { turn: seated + spin, lift } : null,
        relief: cage ? { ...plan, depth: cage.width, twist: cage.twist, notes: [...plan.notes, ...cage.notes] } : plan,
        diagnostics,
        resolution,
        ms: performance.now() - t0,
        ...(hang ? { hang } : {}),
        ...(glued?.printed ? { letters: { ...meshOut(glued.printed), letters: glued.letters, symbols: glued.symbols, split: glued.split, area: glued.area, perimeter: glued.perimeter } } : {}),
        ...(extras.length
          ? {
              extras: extras.map((x) => {
                const m = meshOut(x.solid);
                return { name: x.name, mesh: { ...m, printed: printedVolume(m.volume, areaOf(m), loops) }, hang: x.hang };
              }),
            }
          : {}),
      };
    });
  } finally {
    // Without a cache, nothing outlives the build.
    own.bore?.solid.delete();
    own.hanger?.solid.delete();
  }
}
