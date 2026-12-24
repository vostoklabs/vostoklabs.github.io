// Headless sweep of buildMagnet against the spec's acceptance criteria.
// Run: pnpm --filter magnet-generator test:geometry
import Module from 'manifold-3d';
import { buildMagnet } from '../src/geometry/buildMagnet.ts';
import { sliderGridSpec, sliderMinBodySizeFor } from '../src/types.ts';

const wasm: any = await (Module as any)();
wasm.setup();

// A unit square silhouette (longest side 1, centred) — the trace output shape.
const square = [
  [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ],
] as any;

const base = {
  baseShape: 'outline',
  fitSizeMm: 70,
  thickness: 3,
  imageMargin: 1.5,
  cornerRadius: 6,
  edgeStyle: 'flat',
  edgeRadius: 0.6,
  bodyRgb: [230, 230, 230],
  colorBleed: 0.12,
  stepHeight: 0.6,
  componentHeights: {},
  extrudeChamfer: false,
  magnetMode: 'glue-on',
  magnetShape: 'disc',
  magnetDiameter: 10,
  magnetX: 20,
  magnetY: 10,
  magnetDepth: 2,
  backWall: 0.8,
  magnetCount: 1,
  pocketFit: 0.4,
  pocketProfile: 'round',
  magnetPlacement: 'auto',
  magnets: [],
  productType: 'magnet',
  sliderLayout: 6,
  sliderMirrorBlank: false,
  sliderGap: 3,
} as any;

const region = {
  filamentRgb: [40, 40, 40],
  coverage: 1,
  rings: [
    [
      [-0.3, -0.3],
      [0.3, -0.3],
      [0.3, 0.3],
      [-0.3, 0.3],
    ],
  ],
  partName: 'inlay-0-0',
} as any;

function bbox(parts: any[]) {
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    for (let i = 0; i < p.vertProperties.length; i += p.numProp) {
      for (let a = 0; a < 3; a++) {
        const v = p.vertProperties[i + a];
        if (v < min[a]) min[a] = v;
        if (v > max[a]) max[a] = v;
      }
    }
  }
  return { min, max };
}

/** SIGNED volume of a closed triangle mesh (divergence theorem). Positive means
 *  outward-facing winding; a reflected copy that never had its triangles fixed
 *  comes back negative. */
function signedVolume(p: any) {
  let v = 0;
  const vp = p.vertProperties;
  const np = p.numProp;
  const tv = p.triVerts;
  for (let i = 0; i < tv.length; i += 3) {
    const a = tv[i] * np, b = tv[i + 1] * np, c = tv[i + 2] * np;
    v +=
      (vp[a] * (vp[b + 1] * vp[c + 2] - vp[c + 1] * vp[b + 2]) -
        vp[a + 1] * (vp[b] * vp[c + 2] - vp[c] * vp[b + 2]) +
        vp[a + 2] * (vp[b] * vp[c + 1] - vp[c] * vp[b + 1])) /
      6;
  }
  return v;
}
const volume = (p: any) => Math.abs(signedVolume(p));

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

// --- Sweep: shapes × size × thickness × magnet × mode ---
const shapes = ['outline', 'circle', 'hexagon', 'roundedRect', 'square'];
const sizes = [30, 70, 120];
const magnets: any[] = [
  { magnetShape: 'disc', magnetDiameter: 6, magnetDepth: 3 },
  { magnetShape: 'disc', magnetDiameter: 12, magnetDepth: 2 },
  { magnetShape: 'block', magnetX: 20, magnetY: 10, magnetDepth: 2 },
];
const modes = ['none', 'glue-on', 'embedded'];

console.log('--- sweep ---');
for (const baseShape of shapes) {
  for (const fitSizeMm of sizes) {
    for (const m of magnets) {
      for (const magnetMode of modes) {
        for (const magnetCount of [1, 4]) {
          const backWall = magnetMode === 'embedded' ? 0.8 : 0;
          // Mirror the UI's fit rule: the body is never thinner than the magnet needs.
          const thickness = Math.max(3, m.magnetDepth + backWall + 0.8);
          const params = { ...base, ...m, baseShape, fitSizeMm, magnetMode, magnetCount, thickness, backWall: 0.8 };
          const label = `${baseShape} ${fitSizeMm}mm ${m.magnetShape}${m.magnetDiameter ?? m.magnetX} d${m.magnetDepth} ${magnetMode} ×${magnetCount}`;
          let res: any;
          try {
            res = buildMagnet(wasm, [region], square, params);
          } catch (e: any) {
            check(label, false, 'threw: ' + e.message);
            continue;
          }
          const parts = res.parts;
          if (parts.length === 0) {
            check(label, false, 'no parts');
            continue;
          }
          const bb = bbox(parts);
          const problems: string[] = [];
          // Flat back at z = 0 and the body never taller than requested.
          if (Math.abs(bb.min[2]) > 0.001) problems.push(`back not at z=0 (${bb.min[2].toFixed(3)})`);
          if (bb.max[2] > thickness + 0.001) problems.push(`taller than thickness (${bb.max[2].toFixed(2)})`);
          const rep = res.magnet;
          if (magnetMode === 'none') {
            if (rep.placed !== 0) problems.push('pocket cut in sheet mode');
          } else {
            if (rep.placed < 1) problems.push('no pocket placed');
            // Full magnet depth, and the cover invariant holds.
            if (rep.pocketDepth < m.magnetDepth - 0.001)
              problems.push(`pocket ${rep.pocketDepth.toFixed(2)} < magnet ${m.magnetDepth}`);
            if (rep.coverThickness < 0.8 - 0.001)
              problems.push(`cover ${rep.coverThickness.toFixed(2)} < 0.8`);
            if (magnetMode === 'embedded' && rep.backWall < 0.5 - 0.001)
              problems.push(`back wall ${rep.backWall.toFixed(2)} < 0.5`);
          }
          check(label, problems.length === 0, problems.join('; '));
        }
      }
    }
  }
}

// --- Pockets actually remove material ---
console.log('--- pocket removes material ---');
const solid = buildMagnet(wasm, [region], square, { ...base, magnetMode: 'none' });
const glued = buildMagnet(wasm, [region], square, { ...base, magnetMode: 'glue-on' });
const bodyVol = (r: any) => volume(r.parts.find((p: any) => p.kind === 'body'));
const vSolid = bodyVol(solid);
const vGlue = bodyVol(glued);
// ⌀10 magnet + 0.4 fit, 2 mm deep -> pi*(5.2)^2*2 ≈ 170 mm³
const expected = Math.PI * 5.2 * 5.2 * 2;
check('glue-on removes ~one magnet of material', Math.abs(vSolid - vGlue - expected) < expected * 0.06,
  `removed ${(vSolid - vGlue).toFixed(1)} mm³, expected ~${expected.toFixed(1)}`);
// Embedded must be compared at the same thickness — it needs a thicker body.
const solid36 = buildMagnet(wasm, [region], square, { ...base, magnetMode: 'none', thickness: 3.6 });
const embed36 = buildMagnet(wasm, [region], square, { ...base, magnetMode: 'embedded', thickness: 3.6 });
const removedEmbed = bodyVol(solid36) - bodyVol(embed36);
check('embedded removes the same magnet volume', Math.abs(removedEmbed - expected) < expected * 0.06,
  `removed ${removedEmbed.toFixed(1)} mm³, expected ~${expected.toFixed(1)}`);
// And the cavity must be a BLIND pocket: no opening in the back face.
const embedBack = embed36.parts.find((p: any) => p.kind === 'body');
let vertsAtBack = 0;
for (let i = 2; i < embedBack.vertProperties.length; i += embedBack.numProp) {
  if (Math.abs(embedBack.vertProperties[i]) < 1e-4) vertsAtBack++;
}
const glueBack = glued.parts.find((p: any) => p.kind === 'body');
let glueVertsAtBack = 0;
for (let i = 2; i < glueBack.vertProperties.length; i += glueBack.numProp) {
  if (Math.abs(glueBack.vertProperties[i]) < 1e-4) glueVertsAtBack++;
}
check('embedded back face is unbroken (fewer back verts than glue-on)', vertsAtBack < glueVertsAtBack,
  `embedded ${vertsAtBack} vs glue-on ${glueVertsAtBack}`);

// --- Press fit is added to the DIAMETER, not the radius ---
// A ⌀6 magnet at 0.2 mm fit must get a ⌀6.2 socket. Applying the gap to the
// radius instead would silently double it and the magnets would rattle.
console.log('--- press fit is a diameter allowance ---');
for (const magnetDiameter of [5, 6, 10]) {
  for (const pocketFit of [0, 0.2, 0.4]) {
    const solidRef = buildMagnet(wasm, [region], square, { ...base, magnetMode: 'none', magnetDiameter });
    const cut = buildMagnet(wasm, [region], square, { ...base, magnetMode: 'glue-on', magnetDiameter, pocketFit });
    const removed = bodyVol(solidRef) - bodyVol(cut);
    const wantR = (magnetDiameter + pocketFit) / 2;
    const want = Math.PI * wantR * wantR * base.magnetDepth;
    check(`⌀${magnetDiameter} + ${pocketFit} fit → ⌀${(magnetDiameter + pocketFit).toFixed(1)} socket`,
      Math.abs(removed - want) < want * 0.03,
      `removed ${removed.toFixed(1)} mm³, expected ~${want.toFixed(1)}`);
  }
}

// --- Hex pocket: sized from the inradius, and NOT given the round-hole
//     shrinkage allowance. A ⌀10 hex socket printed 0.2 mm loose across the
//     flats because it inherited the clearance a round hole needs to cancel
//     its own shrinkage; flat walls print true, so hex takes only what the
//     user asks for ABOVE that allowance. ---
console.log('--- hex pocket clearance ---');
{
  // Flats land on the magnet's nominal diameter at the default 0.2 fit.
  const flatsFor = (pocketFit: number) => {
    const r = buildMagnet(wasm, [region], square, { ...base, pocketProfile: 'hex', pocketFit });
    const removed = bodyVol(buildMagnet(wasm, [region], square, { ...base, magnetMode: 'none' })) - bodyVol(r);
    // Hexagon area with inradius a is 2*sqrt(3)*a^2, over the pocket depth.
    const a = Math.sqrt(removed / base.magnetDepth / (2 * Math.sqrt(3)));
    return 2 * a;
  };
  check('hex at the default 0.2 fit sits on the magnet diameter',
    Math.abs(flatsFor(0.2) - 10) < 0.06, `across flats ${flatsFor(0.2).toFixed(2)} mm for a ⌀10 magnet`);
  check('hex at 0 fit is not tighter than the magnet',
    Math.abs(flatsFor(0) - 10) < 0.06, `across flats ${flatsFor(0).toFixed(2)} mm`);
  // Above the allowance the slider still opens the pocket, 1:1.
  check('hex above the allowance opens up 1:1',
    Math.abs(flatsFor(0.5) - 10.3) < 0.06, `across flats ${flatsFor(0.5).toFixed(2)} mm, expected 10.30`);
  // A round pocket keeps the full clearance — it is what cancels the shrinkage.
  const roundArea = vSolid - bodyVol(buildMagnet(wasm, [region], square, { ...base, pocketProfile: 'round', pocketFit: 0.2 }));
  const roundDia = 2 * Math.sqrt(roundArea / base.magnetDepth / Math.PI);
  check('round pocket still gets the full clearance',
    Math.abs(roundDia - 10.2) < 0.06, `⌀${roundDia.toFixed(2)} mm, expected ⌀10.20`);
}

// --- Awkward silhouettes still take the magnets they have room for ---
// The bounding-box layout used to reject positions that fell in a shape's notch
// and collapse to a single magnet on a V. Placement now samples the eroded
// silhouette itself.
console.log('--- placement on a notched outline ---');
const vee = [
  [
    [-0.5, 0.5], [-0.22, 0.5], [0, -0.1], [0.22, 0.5], [0.5, 0.5], [0.15, -0.5], [-0.15, -0.5],
  ],
] as any;
const veeFour = buildMagnet(wasm, [region], vee, { ...base, fitSizeMm: 70, magnetCount: 4 });
check('a V takes more than one magnet', veeFour.magnet.placed >= 2,
  `placed ${veeFour.magnet.placed} of 4`);
const squareFour = buildMagnet(wasm, [region], square, { ...base, fitSizeMm: 70, magnetCount: 4 });
check('a 70 mm square takes all four', squareFour.magnet.placed === 4,
  `placed ${squareFour.magnet.placed} of 4`);
const spread = squareFour.magnet.positions;
let minGap = Infinity;
for (let i = 0; i < spread.length; i++)
  for (let j = i + 1; j < spread.length; j++)
    minGap = Math.min(minGap, Math.hypot(spread[i][0] - spread[j][0], spread[i][1] - spread[j][1]));
check('four magnets keep clear of each other', minGap >= 10.4 + 2 - 0.01, `closest pair ${minGap.toFixed(1)} mm`);

// --- Manual placement is honoured, and clamped when it would breach a wall ---
console.log('--- manual placement ---');
const manualOk = buildMagnet(wasm, [region], square, {
  ...base, magnetPlacement: 'manual', magnets: [{ x: 12, y: -8, rotation: 0 }],
});
const p0 = manualOk.magnet.positions[0];
check('a legal manual position is used as-is', Math.abs(p0[0] - 12) < 0.01 && Math.abs(p0[1] + 8) < 0.01,
  `landed at ${p0[0].toFixed(1)}, ${p0[1].toFixed(1)}`);
const manualFar = buildMagnet(wasm, [region], square, {
  ...base, magnetPlacement: 'manual', magnets: [{ x: 400, y: 0, rotation: 0 }],
});
const pf = manualFar.magnet.positions[0];
check('an off-shape manual position is pulled back inside', Math.abs(pf[0]) < 35,
  `landed at ${pf[0].toFixed(1)}, ${pf[1].toFixed(1)}`);
check('and says so', manualFar.warnings.some((w: string) => /pulled back/.test(w)));

// --- Preset base shapes are distinct (Rounded used to silently render a circle) ---
console.log('--- base shapes distinct ---');
const areaOf = (shape: string) => {
  const r = buildMagnet(wasm, [region], square, { ...base, baseShape: shape, magnetMode: 'none' });
  return bodyVol(r) + r.parts.filter((p: any) => p.kind === 'inlay').reduce((a: number, p: any) => a + volume(p), 0);
};
const circle = areaOf('circle');
const rounded = areaOf('roundedRect');
const sq = areaOf('square');
check('rounded !== circle', Math.abs(rounded - circle) / circle > 0.05, `${rounded.toFixed(0)} vs ${circle.toFixed(0)}`);
check('square !== rounded', Math.abs(sq - rounded) / sq > 0.005, `${sq.toFixed(0)} vs ${rounded.toFixed(0)}`);
check('square > circle', sq > circle);

// ---------------------------------------------------------------------------
// Magnetic fidget slider
// ---------------------------------------------------------------------------
const sliderBase = { ...base, productType: 'slider', baseShape: 'roundedRect', magnetDiameter: 6, magnetDepth: 3, thickness: 4 };
/** The size the UI would settle on for these settings. */
const specFor = (o: any) => sliderGridSpec({
  layout: o.sliderLayout, magnetShape: o.magnetShape ?? 'disc',
  magnetDiameter: o.magnetDiameter ?? 6, magnetX: o.magnetX ?? 20, magnetY: o.magnetY ?? 10,
  pocketFit: o.pocketFit ?? 0.4, gap: o.sliderGap ?? 3,
});
/** Exactly what the UI's size floor would settle on for these settings. */
const sizeFor = (o: any) =>
  Math.max(30, Math.ceil(sliderMinBodySizeFor(o.baseShape ?? 'roundedRect', o.cornerRadius ?? 6, specFor(o))));

// The array must survive every press-fit clearance. The grid used to be spaced
// from the bare magnet while the legality check measured the pocket, so any
// non-zero pocketFit — including the 0.4 mm default — cut ZERO pockets.
console.log('--- slider: the array fits at every clearance ---');
for (const sliderLayout of [4, 6, 8]) {
  for (const magnetDiameter of [5, 6, 8, 10]) {
    for (const pocketFit of [0, 0.2, 0.4, 0.6]) {
      for (const sliderGap of [0, 3, 8, 12]) {
        const o = { ...sliderBase, sliderLayout, magnetCount: sliderLayout, magnetDiameter, pocketFit, sliderGap };
        const r = buildMagnet(wasm, [region], square, { ...o, fitSizeMm: sizeFor(o) });
        check(
          `slider ${sliderLayout}× ⌀${magnetDiameter} fit ${pocketFit} gap ${sliderGap} at ${sizeFor(o)}mm`,
          r.magnet.placed === sliderLayout && r.warnings.length === 0,
          `placed ${r.magnet.placed}/${sliderLayout}; ${r.warnings.join(' | ')}`,
        );
      }
    }
  }
}

// The spacing slider is the one control that changes how the toy feels, so the
// pitch it produces has to land exactly where the UI promised.
console.log('--- slider: spacing widens the pitch by exactly the gap ---');
{
  let prev = 0;
  for (const sliderGap of [0, 3, 8, 12]) {
    const o = { ...sliderBase, sliderLayout: 6, magnetCount: 6, sliderGap };
    const r = buildMagnet(wasm, [region], square, { ...o, fitSizeMm: sizeFor(o) });
    const want = specFor(o).pitch;
    check(`gap ${sliderGap} → pitch ${want.toFixed(2)}`,
      Math.abs((r.magnet.sliderPitch ?? 0) - want) < 0.01 && (r.magnet.sliderPitch ?? 0) > prev,
      `got ${r.magnet.sliderPitch?.toFixed(2)}`);
    prev = r.magnet.sliderPitch ?? 0;
  }
}

console.log('--- slider: pitch, travel and clicks ---');
{
  const o = { ...sliderBase, sliderLayout: 6, magnetCount: 6 };
  const r = buildMagnet(wasm, [region], square, { ...o, fitSizeMm: sizeFor(o) });
  const spec = specFor(o);
  check('reported pitch matches the shared grid spec',
    Math.abs((r.magnet.sliderPitch ?? 0) - spec.pitch) < 0.01,
    `${r.magnet.sliderPitch?.toFixed(2)} vs ${spec.pitch.toFixed(2)}`);
  check('2×3 gives 2 clicks', r.magnet.sliderClicks === 2, String(r.magnet.sliderClicks));
  check('travel = clicks × pitch',
    Math.abs((r.magnet.sliderTravel ?? 0) - 2 * spec.pitch) < 0.01, String(r.magnet.sliderTravel));
  // Two columns across X, three rows up the slide axis Y.
  const xs = new Set(r.magnet.positions.map((p: any) => p[0].toFixed(2)));
  const ys = new Set(r.magnet.positions.map((p: any) => p[1].toFixed(2)));
  check('array is 2 columns × 3 rows along Y', xs.size === 2 && ys.size === 3, `${xs.size} cols, ${ys.size} rows`);
  // Row spacing IS the click distance, so it has to be exact.
  const sortedY = [...ys].map(Number).sort((a, b) => a - b);
  check('row pitch is uniform',
    Math.abs((sortedY[1] - sortedY[0]) - (sortedY[2] - sortedY[1])) < 0.01,
    sortedY.join(', '));
}

// The size floor the UI quotes has to be a size the builder actually accepts.
// A rounded rect clips exactly the corners the outermost pockets want, so the
// bare rectangle figure promised a minimum that then failed to place.
console.log('--- slider: the quoted minimum size is honoured by every shape ---');
for (const baseShape of ['square', 'roundedRect', 'circle', 'hexagon']) {
  for (const sliderLayout of [4, 6, 8]) {
    for (const sliderGap of [0, 6, 12]) {
      const o = { ...sliderBase, baseShape, sliderLayout, magnetCount: sliderLayout, sliderGap };
      const fitSizeMm = sizeFor(o);
      const r = buildMagnet(wasm, [region], square, { ...o, fitSizeMm });
      check(
        `${baseShape} ${sliderLayout}× gap ${sliderGap} fits at its quoted ${fitSizeMm} mm`,
        r.magnet.placed === sliderLayout,
        `placed ${r.magnet.placed}/${sliderLayout}; ${r.warnings.join(' | ')}`,
      );
    }
  }
}

// The real assembly test: turn piece 2 over and its silhouette must land on
// piece 1's. A flip about an in-plane axis mirrors the footprint, so an
// asymmetric outline only stacks flush if piece 2 was BUILT mirrored.
console.log('--- slider: the flipped piece stacks flush on its partner ---');
{
  // A deliberately lopsided outline — symmetric about neither axis.
  const lopsided = [[[-0.5, -0.2], [0.1, -0.5], [0.5, 0.0], [0.25, 0.5], [-0.35, 0.35]]] as any;
  for (const baseShape of ['outline', 'roundedRect']) {
    const o = { ...sliderBase, baseShape, sliderLayout: 4, magnetCount: 4, sliderGap: 3 };
    const r = buildMagnet(wasm, [region], lopsided, { ...o, fitSizeMm: Math.max(45, sizeFor(o)) });
    const a = r.parts.filter((p: any) => p.group === 'magnet' && p.kind === 'body');
    const b = r.parts.filter((p: any) => p.group === 'slider-mirror' && p.kind === 'body');
    const dx = r.magnet.sliderOffsetX ?? 0;

    // Compare the flat BACK face (z = 0) — that is the silhouette that has to
    // stack. The top face carries the image recesses, which are asymmetric by
    // design and say nothing about whether the two profiles line up.
    const CELL = 0.5;
    const grid = (parts: any[], mapX: (x: number) => number) => {
      const set = new Set<string>();
      for (const p of parts) {
        for (let i = 0; i < p.vertProperties.length; i += p.numProp) {
          if (Math.abs(p.vertProperties[i + 2]) > 1e-3) continue;
          set.add(
            `${Math.round(mapX(p.vertProperties[i]) / CELL)},${Math.round(p.vertProperties[i + 1] / CELL)}`,
          );
        }
      }
      return set;
    };
    const gA = grid(a, (x) => x);
    // Turning piece 2 over about the Y axis: translate home, then negate X.
    const gB = grid(b, (x) => -(x - dx));
    let shared = 0;
    for (const k of gB) if (gA.has(k)) shared++;
    const overlap = shared / Math.max(1, gB.size);
    check(`${baseShape}: flipped piece 2 matches piece 1's outline`, overlap > 0.97,
      `${(overlap * 100).toFixed(1)}% of piece 2's outline lands on piece 1`);
  }
}

// Both halves are printed the same way up and assembled by flipping one over —
// a rotation, not a reflection. A Z-flipped twin would print image-down with its
// pockets facing the sky; a reflected one would print as a mirror image.
console.log('--- slider: the second piece is a rigid copy ---');
{
  const o = { ...sliderBase, sliderLayout: 6, magnetCount: 6 };
  const r = buildMagnet(wasm, [region], square, { ...o, fitSizeMm: sizeFor(o) });
  const a = r.parts.filter((p: any) => p.group === 'magnet');
  const b = r.parts.filter((p: any) => p.group === 'slider-mirror');
  const dx = r.magnet.sliderOffsetX ?? 0;
  check('both pieces are emitted', a.length > 0 && a.length === b.length, `${a.length} vs ${b.length}`);
  check('the pieces do not overlap on the plate', dx > 0 && dx >= bbox(a).max[0] - bbox(a).min[0], `offset ${dx}`);
  let deltas = true;
  for (let i = 0; i < a.length && deltas; i++) {
    const va = a[i].vertProperties, vb = b[i].vertProperties;
    if (va.length !== vb.length) { deltas = false; break; }
    for (let k = 0; k < va.length; k += a[i].numProp) {
      if (Math.abs(va[k] + dx - vb[k]) > 1e-3 || Math.abs(va[k + 1] - vb[k + 1]) > 1e-3 || Math.abs(va[k + 2] - vb[k + 2]) > 1e-3) {
        deltas = false;
        break;
      }
    }
  }
  check('piece 2 is piece 1 translated in X only (no Z flip, no reflection)', deltas);
  check('both pieces keep outward winding', [...a, ...b].every((p: any) => signedVolume(p) > 0),
    [...a, ...b].map((p: any) => signedVolume(p).toFixed(0)).join(', '));
  const zA = bbox(a), zB = bbox(b);
  check('both pieces print image-up on a flat back at z = 0',
    Math.abs(zA.min[2]) < 1e-3 && Math.abs(zB.min[2]) < 1e-3, `${zA.min[2]}, ${zB.min[2]}`);
  const inlayA = a.find((p: any) => p.kind === 'inlay');
  const inlayB = b.find((p: any) => p.kind === 'inlay');
  check('the image sits at the top of BOTH pieces',
    !!inlayA && !!inlayB && Math.abs(bbox([inlayA!]).max[2] - bbox([inlayB!]).max[2]) < 1e-3 &&
      bbox([inlayB!]).max[2] > sliderBase.thickness - 0.01,
    `${inlayB ? bbox([inlayB]).max[2] : 'missing'}`);
}

// "Blank second piece" must be an uncarved slab. Copying the carved body and
// dropping the inlays leaves the image behind as an empty recess.
console.log('--- slider: blank second piece ---');
{
  const o = { ...sliderBase, sliderLayout: 6, magnetCount: 6, sliderMirrorBlank: true };
  const fitSizeMm = sizeFor(o);
  const blank = buildMagnet(wasm, [region], square, { ...o, fitSizeMm });
  const plain = buildMagnet(wasm, [region], square, {
    ...sliderBase, productType: 'magnet', magnetMode: 'none', magnetCount: 1, fitSizeMm,
  });
  const twin = blank.parts.filter((p: any) => p.group === 'slider-mirror');
  const pocketVol = 6 * Math.PI * ((6 + 0.4) / 2) ** 2 * 3;
  // An uncarved slab is the reference body PLUS the inlays that were carved out
  // of it — that sum is what the blank twin should weigh, less its pockets.
  const slab =
    volume(plain.parts.find((p: any) => p.kind === 'body')) +
    plain.parts.filter((p: any) => p.kind === 'inlay').reduce((t: number, p: any) => t + volume(p), 0);
  const expected = slab - pocketVol;
  const twinBody = twin.find((p: any) => p.kind === 'body');
  check('the blank twin carries no inlay parts', twin.every((p: any) => p.kind === 'body'),
    twin.map((p: any) => p.name).join(', '));
  check('the blank twin is an uncarved slab minus its pockets',
    !!twinBody && Math.abs(volume(twinBody) - expected) < pocketVol * 0.08,
    `${twinBody ? volume(twinBody).toFixed(1) : 'none'} vs expected ~${expected.toFixed(1)}`);
}

// An embedded slider still has to seal each magnet under an unbroken back face —
// on the second piece too, which a Z-flip used to invert.
console.log('--- slider: embedded seals both pieces ---');
{
  const o = { ...sliderBase, sliderLayout: 4, magnetCount: 4, magnetMode: 'embedded', thickness: 4.6 };
  const r = buildMagnet(wasm, [region], square, { ...o, fitSizeMm: sizeFor(o) });
  const bodies = r.parts.filter((p: any) => p.kind === 'body');
  const glue = buildMagnet(wasm, [region], square, { ...o, magnetMode: 'glue-on', fitSizeMm: sizeFor(o) });
  const backVerts = (p: any) => {
    let n = 0;
    for (let i = 2; i < p.vertProperties.length; i += p.numProp) if (Math.abs(p.vertProperties[i]) < 1e-4) n++;
    return n;
  };
  const glueBody = glue.parts.find((p: any) => p.group === 'slider-mirror' && p.kind === 'body');
  const embBody = bodies.find((p: any) => p.group === 'slider-mirror');
  check('embedded second piece has an unbroken back face',
    !!embBody && !!glueBody && backVerts(embBody) < backVerts(glueBody),
    `embedded ${embBody ? backVerts(embBody) : '?'} vs glue-on ${glueBody ? backVerts(glueBody) : '?'}`);
  check('embedded slider keeps its back wall', r.magnet.backWall >= 0.5 - 1e-6, String(r.magnet.backWall));
}

// Too small for the requested array: drop rows rather than hand back a slider
// with no pockets at all.
console.log('--- slider: undersized body degrades instead of failing ---');
{
  const o = { ...sliderBase, sliderLayout: 8, magnetCount: 8 };
  const small = sizeFor({ ...o, sliderLayout: 4 });
  const r = buildMagnet(wasm, [region], square, { ...o, fitSizeMm: small });
  check('an undersized body still gets a working array',
    r.magnet.placed >= 4 && r.magnet.placed < 8 && r.magnet.placed % 2 === 0, `placed ${r.magnet.placed}`);
  check('and says how many magnets it dropped',
    r.warnings.some((w: string) => new RegExp(`Only ${r.magnet.placed} of 8`).test(w)),
    r.warnings.join(' | '));
}

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
