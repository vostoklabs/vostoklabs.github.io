import assert from 'node:assert/strict';
import { findColours, type RgbaImage } from '@vostok/trace';
import { openingColours, pictureLongSideMm, pictureMarkAt, pictureViewOf, sizeAsksForTrace } from '../src/lid-picture';
import Module from 'manifold-3d';
import { buildBox } from '../src/geometry/build';
import { applyTransformToPoint, ease, evaluateArticulation, evaluateLidHint, type RigidTransform } from '../src/geometry/kinematics';
import { BOX_STYLES, decorFaceSize, DROP_LID, resolveSpec, styleMeta } from '../src/geometry/spec';
import type { BoxBuildInput, BoxStyleId, EasingName } from '../src/geometry/types';
import { carveDepthOf, rectBoxRing } from '../src/geometry/primitives';
import { PART_CREASE } from '../src/tiles';
import { PATTERNS, patternById } from '@vostok/patterns';
import { PRINT_BAND, fillLidPattern, patternLineOf } from '../src/pattern-fill';
import { coerceSettings, defaultSettings, serializeSettings } from '../src/state';
import { leaves, makeGrid, splitSection } from '@vostok/layout';
import { MAX_LID_ITEMS, makeLidItem, resetLidItemSettings } from '../src/lid-items';
import { travelNearest } from '../src/lidDrag';
import { place, placeOptionsOf } from '../src/lid-place';
import { boxFrom, boxOf, constrainBox, faceScreenView, ITEM_SCALE_RANGE, OFFSET_MAX, placementFrom, TEXT_SIZE_RANGE, toView } from '../src/lid-box';
import * as THREE from 'three';
import { presetPosition } from '../../../packages/viewer/src/framing';
import { bboxOf, type Shapes } from '@vostok/shapes';
import type { LidItem } from '../src/lid-items';
import { undoTransformOnPoint } from '../src/geometry/kinematics';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { partGeometry, stridedPositions } from '../../../packages/viewer/src/mesh';

function creasedGeometry(
  part: { positions: Float32Array; indices: Uint32Array; stride?: number },
  crease: number,
): THREE.BufferGeometry {
  const source = stridedPositions(part.positions, part.stride);
  const corners = part.indices.length;
  const positions = new Float32Array(corners * 3);
  for (let i = 0; i < corners; i++) {
    const v = part.indices[i]!;
    positions[i * 3] = source[v * 3]!;
    positions[i * 3 + 1] = source[v * 3 + 1]!;
    positions[i * 3 + 2] = source[v * 3 + 2]!;
  }
  for (let o = 0; o < positions.length; o += 9) {
    const ax = positions[o]!, ay = positions[o + 1]!, az = positions[o + 2]!;
    const ux = positions[o + 3]! - ax, uy = positions[o + 4]! - ay, uz = positions[o + 5]! - az;
    const vx = positions[o + 6]! - ax, vy = positions[o + 7]! - ay, vz = positions[o + 8]! - az;
    const twiceArea = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    const longest = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(vx - ux, vy - uy, vz - uz));
    if (twiceArea < 1e-3 * longest) {
      positions[o + 3] = positions[o + 6] = ax;
      positions[o + 4] = positions[o + 7] = ay;
      positions[o + 5] = positions[o + 8] = az;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return toCreasedNormals(geo, (crease * Math.PI) / 180);
}

const wasm = await Module();
wasm.setup();

function baseInput(style: BoxStyleId, overrides: Partial<BoxBuildInput> = {}): BoxBuildInput {
  const m = styleMeta(style);
  return {
    style,
    dimMode: 'inside',
    length: m.defaults.innerL,
    width: m.defaults.innerW,
    height: m.defaults.innerH,
    baseHeight: m.defaults.baseH,
    lidHeight: m.defaults.lidH,
    wall: m.defaults.wall,
    cornerRadius: m.defaults.cornerRadius,
    fit: 'standard',
    cols: 1,
    rows: 1,
    dividerHeightRatio: 0.9,
    floorScoop: true,
    grips: true,
    tread: true,
    badgeRecess: true,
    latchCount: 'auto',
    pose: 'print',
    bodyColor: '#4f5d6b',
    lidColor: '#d4a359',
    latchColor: '#e6732c',
    plateWidth: 256,
    plateDepth: 256,
    decoration: null,
    watermark: false,
    ...overrides,
  };
}

function meshBounds(verts: Float32Array, tf?: RigidTransform) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < verts.length; i += 3) {
    let x = verts[i]!, y = verts[i + 1]!, z = verts[i + 2]!;
    if (tf) {
      [x, y, z] = applyTransformToPoint([x, y, z], tf);
    }
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return {
    minX,
    minY,
    minZ,
    maxX,
    maxY,
    maxZ,
    dx: maxX - minX,
    dy: maxY - minY,
    dz: maxZ - minZ,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    cz: (minZ + maxZ) / 2,
  };
}

function assertBoundsClose(
  actual: ReturnType<typeof meshBounds>,
  expected: ReturnType<typeof meshBounds>,
  tolMm: number,
  label: string,
) {
  for (const key of ['minX', 'minY', 'minZ', 'maxX', 'maxY', 'maxZ'] as const) {
    const diff = Math.abs(actual[key] - expected[key]);
    assert.ok(
      diff <= tolMm,
      `${label}: ${key} mismatch (${actual[key].toFixed(4)} vs ${expected[key].toFixed(4)}, diff=${diff.toFixed(4)} mm > ${tolMm} mm)`,
    );
  }
}

function angleDegAroundX(q: readonly [number, number, number, number]): number {
  let deg = (2 * Math.atan2(q[0], q[3]) * 180) / Math.PI;
  while (deg > 180) deg -= 360;
  while (deg < -180) deg += 360;
  return deg;
}

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('Testing 3D Box Generator geometry engine...');

// 1. Every one of the 9 box styles builds cleanly in print, closed, and open poses
for (const meta of BOX_STYLES) {
  test(`${meta.id}: builds valid meshes in print, closed, and open poses`, () => {
    for (const pose of ['print', 'closed', 'open'] as const) {
      const res = buildBox(wasm, baseInput(meta.id, { pose }));
      assert.equal(
        res.diagnostics.filter((d) => d.severity === 'error').length,
        0,
        `${meta.id} (${pose}) had errors: ${JSON.stringify(res.diagnostics)}`,
      );
      const expectedMinParts = meta.id === 'open-top' ? 1 : meta.id === 'pip-rugged' ? 3 : 2;
      assert.ok(
        res.parts.length >= expectedMinParts,
        `${meta.id} (${pose}) expected >= ${expectedMinParts} parts, got ${res.parts.length}`,
      );
      let totalTris = 0;
      for (const p of res.parts) {
        assert.ok(p.triVerts.length > 0, `${meta.id} part ${p.name} has 0 triangles`);
        totalTris += p.triVerts.length / 3;
        const b = meshBounds(p.vertProperties);
        assert.ok(b.dx > 5 && b.dy > 5 && b.dz > 1, `${meta.id} part ${p.name} degenerate bounds`);
        if (pose === 'print') {
          assert.ok(b.minZ >= -0.05 && b.minZ <= 0.15, `${meta.id} print part ${p.name} not flat on Z=0 (minZ=${b.minZ.toFixed(3)})`);
        }
      }
      assert.ok(totalTris < 100_000, `${meta.id} (${pose}) triangle count ${totalTris} exceeds 100k budget`);
    }
  });
}

// 2. Extreme asymmetric height stress test on all 3 PIP boxes (verifying stepped back wall!)
for (const pipId of ['pip-rugged', 'pip-rugged-volume', 'pip-clean'] as const) {
  test(`${pipId}: handles extreme asymmetric heights (36/12 & 12/28) and wide 2-latch`, () => {
    for (const [baseHeight, lidHeight, length] of [
      [36, 12, 70],
      [12, 28, 70],
      [20, 20, 120],
    ] as const) {
      const res = buildBox(wasm, baseInput(pipId, { baseHeight, lidHeight, length, pose: 'print' }));
      assert.equal(res.diagnostics.filter((d) => d.severity === 'error').length, 0);
      assert.ok(res.parts.length >= 2);
      for (const p of res.parts) {
        const b = meshBounds(p.vertProperties);
        assert.ok(b.minZ >= -0.05 && b.minZ <= 0.15, `${pipId} (${baseHeight}/${lidHeight}) ${p.name} floating: minZ=${b.minZ}`);
      }
    }
  });
}

// 3. Inside vs Outside dimension modes + compartments + error blocking
test('inside vs outside dimensions & compartment divider grid', () => {
  const inside = buildBox(wasm, baseInput('open-top', { dimMode: 'inside', length: 80, width: 50, height: 24, wall: 2, cols: 3, rows: 2 }));
  assert.deepEqual(inside.innerDims, [80, 50, 24]);
  assert.deepEqual(inside.outerDims, [84, 54, 26]);

  const outside = buildBox(wasm, baseInput('open-top', { dimMode: 'outside', length: 100, width: 60, height: 30, wall: 2 }));
  assert.deepEqual(outside.outerDims, [100, 60, 30]);
  assert.deepEqual(outside.innerDims, [96, 56, 28]);

  const tooNarrow = buildBox(wasm, baseInput('open-top', { length: 24, width: 22, cols: 6, rows: 1 }));
  assert.ok(tooNarrow.diagnostics.some((d) => d.severity === 'error'), 'Expected error when bays < 6 mm');
});

// 4. Unified lid customization: pattern + artwork + knockout halo + flush inlay & carved modes
test('lid customization (inlay + carved + pattern/artwork halo) works across decoratable boxes', () => {
  const patternRects = [
    [rectBoxRing(-25, -5, -12, 12)],
    [rectBoxRing(5, 25, -12, 12)],
  ];
  const artRect = [[rectBoxRing(-8, 8, -5, 5)]];

  for (const style of ['simple-lid', 'slide-lid-edc', 'slide-lid-rail', 'slide-body-round', 'slide-body-squared', 'pip-rugged', 'pip-rugged-volume', 'pip-clean'] as const) {
    const res = buildBox(
      wasm,
      baseInput(style, {
        pose: 'print',
        decoration: {
          finish: 'inlay',
          depth: 0.6,
          haloMm: 1.5,
          pattern: { shapes: patternRects, colour: '#222222', finish: 'inlay' },
          items: [{ layers: [{ shapes: artRect, colour: '#ffffff', role: 'artwork' }] }],
        },
      }),
    );
    assert.ok(res.decorFace !== null, `${style} should expose a decorFace`);
    const extraRoles = res.parts.filter((p) => p.role === 'pattern' || p.role === 'artwork');
    assert.ok(extraRoles.length >= 2, `${style} should produce separate pattern & artwork inlay parts (got ${extraRoles.length})`);
  }

  // Carved mode should subtract without adding extra inlay parts
  const carved = buildBox(
    wasm,
    baseInput('pip-clean', {
      pose: 'print',
      decoration: {
        finish: 'carved',
        depth: 0.6,
        haloMm: 1.0,
        pattern: { shapes: patternRects, colour: '#222222', finish: 'carved' },
        items: [{ layers: [{ shapes: artRect, colour: '#ffffff', role: 'artwork' }] }],
      },
    }),
  );
  assert.equal(carved.parts.filter((p) => p.role === 'pattern' || p.role === 'artwork').length, 0);
});

test('pattern on the bottom: every box with a top takes it on the face it stands on, as deep as the lid', () => {
  // Stripes 2 mm wide every 6 mm over the whole square the main thread draws on.
  const stripes = Array.from({ length: 41 }, (_, i) => [rectBoxRing(-120 + i * 6, -118 + i * 6, -120, 120)]);
  for (const style of BOX_STYLES.filter((m) => m.decoratable)) {
    const deco = (finish: 'inlay' | 'carved') => ({
      finish,
      depth: 0.6,
      haloMm: 0,
      pattern: null,
      items: [],
      bottom: { shapes: stripes, colour: '#222222', finish },
    });
    const plain = buildBox(wasm, baseInput(style.id));
    const res = buildBox(wasm, baseInput(style.id, { decoration: deco('inlay') }));
    const depth = carveDepthOf(res.decorFace!.maxDepth, 0.6);
    const under = res.parts.filter((p) => p.name === 'Bottom Pattern');
    assert.equal(under.length, 1, `${style.id}: one bottom pattern part`);
    assert.equal(under[0]!.groupId, 'body', `${style.id}: the bottom pattern goes with the body`);
    const ub = meshBounds(under[0]!.vertProperties);
    assert.ok(ub.minZ > -1e-3 && ub.maxZ < depth + 1e-3, `${style.id}: laid in from the plate up to ${depth} mm (${ub.minZ.toFixed(3)}..${ub.maxZ.toFixed(3)})`);
    // Kept 1.5 mm in from the edge of what the body stands on.
    const body = res.parts.find((p) => p.id === 'body')!;
    const bed = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    const V = plain.parts.find((p) => p.id === 'body')!.vertProperties;
    for (let i = 0; i < V.length; i += 3) {
      if (Math.abs(V[i + 2]!) > 1e-4) continue;
      bed.minX = Math.min(bed.minX, V[i]!); bed.maxX = Math.max(bed.maxX, V[i]!);
      bed.minY = Math.min(bed.minY, V[i + 1]!); bed.maxY = Math.max(bed.maxY, V[i + 1]!);
    }
    for (const [lo, hi, a, b] of [[bed.minX, bed.maxX, ub.minX, ub.maxX], [bed.minY, bed.maxY, ub.minY, ub.maxY]] as const) {
      assert.ok(a >= lo + 1.4 && b <= hi - 1.4, `${style.id}: the pattern (${a.toFixed(1)}..${b.toFixed(1)}) stays 1.5 mm inside the bottom (${lo.toFixed(1)}..${hi.toFixed(1)})`);
    }
    // The lid is not touched, the body is pocketed where the pattern lies in.
    for (const p of plain.parts) {
      if (p.id === 'body') continue;
      assert.equal(res.parts.find((q) => q.id === p.id)!.triVerts.length, p.triVerts.length, `${style.id} ${p.id}: unchanged`);
    }
    assert.ok(body.triVerts.length > plain.parts.find((p) => p.id === 'body')!.triVerts.length, `${style.id}: the body has the pockets`);
    // Carved, it is cut into the body and adds no part.
    const carved = buildBox(wasm, baseInput(style.id, { decoration: deco('carved') }));
    assert.equal(carved.parts.filter((p) => p.role === 'pattern').length, 0, `${style.id}: carved adds no part`);
    const vol = (r: typeof plain) => { const b = r.parts.find((p) => p.id === 'body')!; return meshVolume(b.vertProperties, b.triVerts); };
    assert.ok(vol(carved) < vol(plain) - 1, `${style.id}: carved takes plastic off the bottom`);
  }
});

test('pattern on the bottom: a sleeve box keeps it off the pull-cap and its grip grooves', () => {
  const stripes = Array.from({ length: 41 }, (_, i) => [rectBoxRing(-120 + i * 6, -118 + i * 6, -120, 120)]);
  for (const style of ['slide-body-round', 'slide-body-squared'] as const) {
    const decoration = { finish: 'inlay' as const, depth: 0.6, haloMm: 0, pattern: null, items: [], bottom: { shapes: stripes, colour: '#222222', finish: 'inlay' as const } };
    const res = buildBox(wasm, baseInput(style, { decoration }));
    const tray = meshBounds(res.parts.find((p) => p.id === 'body')!.vertProperties);
    const under = meshBounds(res.parts.find((p) => p.name === 'Bottom Pattern')!.vertProperties);
    // The deepest groove's far edge, from the builders: 13 mm cap (squared), 20 mm (round).
    const capEnd = tray.minX + (style === 'slide-body-round' ? 20 : 13);
    assert.ok(under.minX >= capEnd + 1.4, `${style}: the pattern starts at ${under.minX.toFixed(1)}, past the cap ending at ${capEnd.toFixed(1)}`);
    assert.ok(under.maxX > tray.maxX - 5, `${style}: and still runs to the far end`);
  }
});

test('Deep Rugged stands on a flat bottom: the non-slip tread is gone from it', () => {
  const body = (tread: boolean) => buildBox(wasm, baseInput('pip-rugged-volume', { tread })).parts.find((p) => p.id === 'body')!;
  assert.equal(body(true).triVerts.length, body(false).triVerts.length, 'the tread switch changes nothing');
  assert.equal(styleMeta('pip-rugged-volume').hasTread, false, 'and is not offered');
});

// 5. Watermark embeds cleanly without breaking manifold
test('production watermark builds without errors', () => {
  const res = buildBox(wasm, baseInput('pip-clean', { watermark: true, forExport: true }));
  assert.equal(res.diagnostics.filter((d) => d.severity === 'error').length, 0);
  assert.ok(res.parts[0]!.triVerts.length > 0);
});

/** Triangles of a part lying on the plate (all three corners at z = 0). */
function plateTris(p: { vertProperties: Float32Array; triVerts: Uint32Array }): number {
  const { vertProperties: v, triVerts: t } = p;
  let n = 0;
  for (let i = 0; i < t.length; i += 3) {
    if ([t[i]!, t[i + 1]!, t[i + 2]!].every((k) => Math.abs(v[3 * k + 2]!) < 1e-4)) n++;
  }
  return n;
}

/** The edges, by position, without exactly one twin running the other way. A closed surface has
 *  none; Float32 rounding gives a few boxes some where two points nearly meet, so a test compares
 *  a marked body with its plain self. */
function openEdges(p: { vertProperties: Float32Array; triVerts: Uint32Array }): Set<string> {
  const { vertProperties: v, triVerts: t } = p;
  const key = (k: number) => `${v[3 * k]},${v[3 * k + 1]},${v[3 * k + 2]}`;
  const count = new Map<string, number>();
  for (let i = 0; i < t.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const e = `${key(t[i + j]!)}|${key(t[i + ((j + 1) % 3)]!)}`;
      count.set(e, (count.get(e) ?? 0) + 1);
    }
  }
  const open = new Set<string>();
  for (const [e, c] of count) {
    const [a, b] = e.split('|');
    if (c !== 1 || count.get(`${b}|${a}`) !== 1) open.add(e);
  }
  return open;
}

/** The separate closed surfaces of a part: its outside, and one more for each void inside it. */
function shells(p: { vertProperties: Float32Array; triVerts: Uint32Array }): number[][] {
  const { vertProperties: v, triVerts: t } = p;
  const id = new Map<string, number>();
  const at = (k: number) => {
    const key = `${v[3 * k]},${v[3 * k + 1]},${v[3 * k + 2]}`;
    if (!id.has(key)) id.set(key, id.size);
    return id.get(key)!;
  };
  const corners = Array.from(t, at);
  const up = Array.from({ length: id.size }, (_, i) => i);
  const root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i]!)));
  for (let i = 0; i < corners.length; i += 3) {
    up[root(corners[i + 1]!)] = root(corners[i]!);
    up[root(corners[i + 2]!)] = root(corners[i]!);
  }
  const groups = new Map<number, number[]>();
  for (let i = 0; i < t.length; i += 3) {
    const r = root(corners[i]!);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(t[i]!, t[i + 1]!, t[i + 2]!);
  }
  return [...groups.values()];
}

/** Distance from a point to the nearest triangle of a part. */
function distanceTo(p: { vertProperties: Float32Array; triVerts: Uint32Array }, q: readonly number[]): number {
  const { vertProperties: v, triVerts: t } = p;
  const sub = (a: readonly number[], b: readonly number[]) => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  let best = Infinity;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i]!, t[i + 1]!, t[i + 2]!].map((k) => [v[3 * k]!, v[3 * k + 1]!, v[3 * k + 2]!]) as [number[], number[], number[]];
    // The closest point by region (Ericson, Real-Time Collision Detection 5.1.5).
    const ab = sub(b, a), ac = sub(c, a), ap = sub(q, a), bp = sub(q, b), cp = sub(q, c);
    const d1 = dot(ab, ap), d2 = dot(ac, ap), d3 = dot(ab, bp), d4 = dot(ac, bp), d5 = dot(ab, cp), d6 = dot(ac, cp);
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    let x: number[];
    if (d1 <= 0 && d2 <= 0) x = a;
    else if (d3 >= 0 && d4 <= d3) x = b;
    else if (d6 >= 0 && d5 <= d6) x = c;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) x = a.map((ai, j) => ai + (d1 / (d1 - d3)) * ab[j]!);
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) x = a.map((ai, j) => ai + (d2 / (d2 - d6)) * ac[j]!);
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) x = b.map((bi, j) => bi + ((d4 - d3) / (d4 - d3 + (d5 - d6))) * (c[j]! - bi));
    else {
      const w = 1 / (va + vb + vc);
      x = a.map((ai, j) => ai + ab[j]! * vb * w + ac[j]! * vc * w);
    }
    const d = Math.hypot(...sub(q, x));
    if (d < best) best = d; // a degenerate (zero-area) triangle gives NaN; its neighbours cover it
  }
  return best;
}

/** The voids of a marked part: every shell but the largest (the part's outside), by centre and radius. */
function voidsOf(p: { vertProperties: Float32Array; triVerts: Uint32Array }) {
  const v = p.vertProperties;
  return shells(p)
    .sort((a, b) => b.length - a.length)
    .slice(1)
    .map((tris) => {
      const ks = [...new Set(tris)];
      const c = [0, 1, 2].map((j) => ks.reduce((s, k) => s + v[3 * k + j]!, 0) / ks.length);
      const r = Math.max(...ks.map((k) => Math.hypot(v[3 * k]! - c[0]!, v[3 * k + 1]! - c[1]!, v[3 * k + 2]! - c[2]!)));
      return { c, r };
    });
}

/** The floor's thickness under the middle of a part: where a vertical line there first leaves it. */
function floorUnderMiddle(p: { vertProperties: Float32Array; triVerts: Uint32Array }): number {
  const { vertProperties: v, triVerts: t } = p;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < v.length; i += 3) {
    x0 = Math.min(x0, v[i]!); x1 = Math.max(x1, v[i]!);
    y0 = Math.min(y0, v[i + 1]!); y1 = Math.max(y1, v[i + 1]!);
  }
  const [px, py] = [(x0 + x1) / 2 + 0.0123, (y0 + y1) / 2 + 0.0171];
  const zs: number[] = [];
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i]!, t[i + 1]!, t[i + 2]!].map((k) => [v[3 * k]!, v[3 * k + 1]!, v[3 * k + 2]!]) as [number[], number[], number[]];
    const d = (b[1]! - c[1]!) * (a[0]! - c[0]!) + (c[0]! - b[0]!) * (a[1]! - c[1]!);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((b[1]! - c[1]!) * (px - c[0]!) + (c[0]! - b[0]!) * (py - c[1]!)) / d;
    const l2 = ((c[1]! - a[1]!) * (px - c[0]!) + (a[0]! - c[0]!) * (py - c[1]!)) / d;
    if (l1 < 0 || l2 < 0 || 1 - l1 - l2 < 0) continue;
    zs.push(l1 * a[2]! + l2 * b[2]! + (1 - l1 - l2) * c[2]!);
  }
  zs.sort((m, n) => m - n);
  return zs[1]! - zs[0]!;
}

/** The V opens no edge the plain body did not already have. */
function noNewOpenEdges(marked: Parameters<typeof openEdges>[0], plain: Parameters<typeof openEdges>[0]): boolean {
  const before = openEdges(plain);
  return [...openEdges(marked)].every((e) => before.has(e));
}

test('export mark: every body gets one void in its thickest plastic and, on a flat bottom, the V', () => {
  const kinds: string[] = [];
  const sphere = wasm.Manifold.sphere(0.005, 10);
  const vSphere = sphere.volume();
  sphere.delete();
  for (const style of BOX_STYLES) {
    for (const tread of [false, true]) {
      const plain = buildBox(wasm, baseInput(style.id, { tread, forExport: true }));
      const marked = buildBox(wasm, baseInput(style.id, { tread, forExport: true, watermark: true }));
      const body = (r: typeof plain) => r.parts.find((p) => p.id === 'body')!;
      const label = `${style.id}${tread ? ' (tread)' : ''}`;
      // The void: one, 0.01 mm across, with at least 0.8 mm of plastic between it and every face
      // of the plain body, and more than the floor could give it, so it is not under the flat inside.
      const voids = voidsOf(body(marked));
      assert.equal(voidsOf(body(plain)).length, 0, `${label}: the plain body has no voids`);
      assert.equal(voids.length, 1, `${label}: one void`);
      const { c, r } = voids[0]!;
      assert.ok(Math.abs(2 * r - 0.01) < 1e-3, `${label}: the void is 0.01 mm across (${(2 * r).toFixed(4)})`);
      const cover = distanceTo(body(plain), c) - r;
      const floor = floorUnderMiddle(body(plain));
      assert.ok(cover >= 0.8 - 1e-3, `${label}: the void at ${c.map((x) => x.toFixed(2))} has ${cover.toFixed(3)} mm of plastic round it`);
      assert.ok(cover > floor / 2, `${label}: the void (${cover.toFixed(2)} mm deep) is deeper than the ${floor.toFixed(2)} mm floor allows`);
      // The V: on every flat bottom, taking and adding no plastic, opening no edge.
      const v = plateTris(body(marked)) > plateTris(body(plain)) + 500;
      if (!tread) assert.ok(v, `${label}: a flat bottom takes the V`);
      if (v) assert.ok(noNewOpenEdges(body(marked), body(plain)), `${label}: the V leaves the body as closed as it was`);
      const vPlain = meshVolume(body(plain).vertProperties, body(plain).triVerts);
      const vMarked = meshVolume(body(marked).vertProperties, body(marked).triVerts);
      assert.ok(Math.abs(vMarked + voids.length * vSphere - vPlain) < 1e-5 * vPlain, `${label}: only the voids take plastic (${vPlain} → ${vMarked})`);
      // Nothing but the body changes.
      for (const p of marked.parts.filter((q) => q.id !== 'body')) {
        const q = plain.parts.find((r) => r.id === p.id)!;
        assert.equal(p.triVerts.length, q.triVerts.length, `${label} ${p.id}: unchanged`);
      }
      kinds.push(`${label} ${v ? 'V + ' : ''}void ${cover.toFixed(2)} mm deep (floor ${floor.toFixed(1)})`);
    }
  }
  // The preview never carries a mark.
  const preview = buildBox(wasm, baseInput('simple-lid', { watermark: true }));
  const previewPlain = buildBox(wasm, baseInput('simple-lid'));
  const previewBody = preview.parts.find((p) => p.id === 'body')!;
  assert.equal(plateTris(previewBody), plateTris(previewPlain.parts.find((p) => p.id === 'body')!));
  assert.equal(voidsOf(previewBody).length, 0);
  console.log(`    ${kinds.join(', ')}`);
});

test('export mark: with Layers, both marks go in the body above its first layers, which stay as they were', () => {
  // The shared mark takes the biggest piece: the body above the first layers, whose underside
  // rests on them. The thin first layers have no room for the void and get neither.
  const layers = { colorLayers: { color: '#f5f6f7' }, forExport: true } as const;
  const plain = buildBox(wasm, baseInput('simple-lid', layers));
  const marked = buildBox(wasm, baseInput('simple-lid', { ...layers, watermark: true }));
  const first = (r: typeof plain) => r.parts.find((p) => p.id === 'body-first')!;
  const rest = (r: typeof plain) => r.parts.find((p) => p.id === 'body')!;
  assert.equal(first(marked).triVerts.length, first(plain).triVerts.length, 'the first layers are unchanged');
  assert.equal(voidsOf(rest(marked)).length, 1, 'the void is in the rest of the body');
  assert.ok(rest(marked).triVerts.length > rest(plain).triVerts.length + 1500, 'the V is drawn on it too');
  // The void's cut rebuilds the mesh, so edges are not compared with the plain body's: the marked
  // body must be one closed solid with the void as its one other shell.
  const solid = solidOfParts([rest(marked)]);
  assert.equal(solid.status(), 'NoError', 'the marked body is a closed solid');
  assert.equal(solid.genus(), -1, 'the body and the void, nothing else');
  solid.delete();
});

// 6. Multi-plate split for large 2-part boxes on A1 mini (180x180)
test('auto-splits large 2-part box across 2 plates on A1 mini (preview side-by-side vs export centered)', () => {
  const preview = buildBox(
    wasm,
    baseInput('simple-lid', { length: 130, width: 100, plateWidth: 180, plateDepth: 180, pose: 'print', forExport: false }),
  );
  assert.equal(preview.plateCount, 2);
  assert.equal(preview.diagnostics.filter((d) => d.severity === 'error').length, 0);
  assert.ok(preview.parts.some((p) => p.plate === 0) && preview.parts.some((p) => p.plate === 1));

  // In preview (forExport: false), plate 0 and plate 1 MUST remain side-by-side without overlapping!
  const prevP0 = meshBounds(preview.parts.find((p) => p.plate === 0)!.vertProperties);
  const prevP1 = meshBounds(preview.parts.find((p) => p.plate === 1)!.vertProperties);
  const overlapsPreview =
    prevP0.minX < prevP1.maxX &&
    prevP0.maxX > prevP1.minX &&
    prevP0.minY < prevP1.maxY &&
    prevP0.maxY > prevP1.minY;
  assert.equal(overlapsPreview, false, 'Preview print pose must NOT overlap plate 0 and plate 1');

  // In export (forExport: true), each plate MUST be independently centered around (0, 0)
  const exp = buildBox(
    wasm,
    baseInput('simple-lid', { length: 130, width: 100, plateWidth: 180, plateDepth: 180, pose: 'print', forExport: true }),
  );
  assert.equal(exp.plateCount, 2);
  const expP0 = meshBounds(exp.parts.find((p) => p.plate === 0)!.vertProperties);
  const expP1 = meshBounds(exp.parts.find((p) => p.plate === 1)!.vertProperties);
  assert.ok(Math.abs(expP0.cx) < 0.01 && Math.abs(expP0.cy) < 0.01, `Export plate 0 not centered: (${expP0.cx}, ${expP0.cy})`);
  assert.ok(Math.abs(expP1.cx) < 0.01 && Math.abs(expP1.cy) < 0.01, `Export plate 1 not centered: (${expP1.cx}, ${expP1.cy})`);

  // Asymmetric plate orientation: preview does NOT flip 90° mid-drag, while forExport DOES rotate 90° to fit
  const asymPreview = buildBox(
    wasm,
    baseInput('open-top', { length: 160, width: 60, plateWidth: 120, plateDepth: 200, pose: 'print', forExport: false }),
  );
  const asymExport = buildBox(
    wasm,
    baseInput('open-top', { length: 160, width: 60, plateWidth: 120, plateDepth: 200, pose: 'print', forExport: true }),
  );
  const bPrev = meshBounds(asymPreview.parts[0]!.vertProperties);
  const bExp = meshBounds(asymExport.parts[0]!.vertProperties);
  assert.ok(bPrev.dx > bPrev.dy, `Preview should preserve natural orientation (dx=${bPrev.dx}, dy=${bPrev.dy})`);
  assert.ok(bExp.dy > bExp.dx, `Export should rotate 90° to fit plate (dx=${bExp.dx}, dy=${bExp.dy})`);
});

// 7. Easing curves & t = 0 identity transform for every joint
test('easing curves and t = 0 identity transform for every articulated style', () => {
  const easings: EasingName[] = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'snapOut'];
  for (const name of easings) {
    assert.equal(ease(name, -0.2), 0);
    assert.equal(ease(name, 0), 0);
    assert.equal(ease(name, 1), 1);
    assert.equal(ease(name, 1.5), 1);
    let prev = 0;
    for (let i = 1; i <= 20; i++) {
      const val = ease(name, i / 20);
      assert.ok(val >= prev - 1e-12 && val <= 1 + 1e-12, `ease(${name}) non-monotonic at ${i / 20}`);
      prev = val;
    }
  }

  for (const meta of BOX_STYLES) {
    const closed = buildBox(wasm, baseInput(meta.id, { pose: 'closed' }));
    const open = buildBox(wasm, baseInput(meta.id, { pose: 'open' }));
    const print = buildBox(wasm, baseInput(meta.id, { pose: 'print' }));
    assert.ok(closed.articulation !== null, `${meta.id} closed pose must return articulation`);
    assert.equal(open.articulation, null, `${meta.id} open pose must return null articulation`);
    assert.equal(print.articulation, null, `${meta.id} print pose must return null articulation`);

    if (meta.id === 'open-top') {
      assert.equal(closed.articulation.durationMs, 0);
      assert.equal(closed.articulation.joints.length, 0);
      continue;
    }

    assert.ok(closed.articulation.durationMs > 0);
    assert.ok(closed.articulation.joints.length >= 1);
    const t0 = evaluateArticulation(closed.articulation, 0);
    for (const joint of closed.articulation.joints) {
      const tf = t0.get(joint.groupId);
      assert.ok(tf, `${meta.id}: missing t=0 transform for ${joint.groupId}`);
      for (let i = 0; i < 3; i++) {
        assert.ok(Math.abs(tf.position[i]!) < 1e-9, `${meta.id} ${joint.groupId} t=0 pos[${i}] != 0`);
        assert.ok(Math.abs(tf.quaternion[i]!) < 1e-9, `${meta.id} ${joint.groupId} t=0 quat[${i}] != 0`);
      }
      assert.ok(Math.abs(tf.quaternion[3] - 1) < 1e-9, `${meta.id} ${joint.groupId} t=0 quat.w != 1`);
    }
  }
});

// 8. Kinematic equivalence: evaluateArticulation(closed, t=1) matches open.parts (< 0.1 mm) across all 8 lidded styles + asymmetric PIP + 1/2 latches
test('kinematic equivalence (t = 1 vs open pose < 0.1 mm) across all 8 lidded styles, asymmetric PIP, and 1/2 latches', () => {
  const cases: Array<{ label: string; style: BoxStyleId; overrides?: Partial<BoxBuildInput>; tol?: number }> = [
    { label: 'simple-lid default', style: 'simple-lid' },
    { label: 'slide-lid-edc default', style: 'slide-lid-edc' },
    { label: 'slide-lid-rail default', style: 'slide-lid-rail' },
    { label: 'slide-body-round default', style: 'slide-body-round' },
    { label: 'slide-body-squared default', style: 'slide-body-squared' },
    { label: 'pip-clean default', style: 'pip-clean' },
    { label: 'pip-clean asymmetric 32/12', style: 'pip-clean', overrides: { baseHeight: 32, lidHeight: 12 } },
    { label: 'pip-clean asymmetric 12/28', style: 'pip-clean', overrides: { baseHeight: 12, lidHeight: 28 } },
    { label: 'pip-rugged-volume default', style: 'pip-rugged-volume' },
    { label: 'pip-rugged-volume asymmetric 34/12', style: 'pip-rugged-volume', overrides: { baseHeight: 34, lidHeight: 12 } },
    { label: 'pip-rugged-volume asymmetric 12/28', style: 'pip-rugged-volume', overrides: { baseHeight: 12, lidHeight: 28 } },
    { label: 'pip-rugged 1-latch symmetric', style: 'pip-rugged', overrides: { latchCount: '1', baseHeight: 20, lidHeight: 20 }, tol: 0.05 },
    { label: 'pip-rugged 2-latch symmetric', style: 'pip-rugged', overrides: { length: 110, latchCount: '2', baseHeight: 20, lidHeight: 20 }, tol: 0.05 },
    { label: 'pip-rugged 1-latch asymmetric 36/14', style: 'pip-rugged', overrides: { latchCount: '1', baseHeight: 36, lidHeight: 14 }, tol: 0.05 },
    { label: 'pip-rugged 2-latch asymmetric 14/30', style: 'pip-rugged', overrides: { length: 110, latchCount: '2', baseHeight: 14, lidHeight: 30 }, tol: 0.05 },
  ];

  for (const c of cases) {
    const tol = c.tol ?? 0.1;
    const closed = buildBox(wasm, baseInput(c.style, { ...c.overrides, pose: 'closed' }));
    const open = buildBox(wasm, baseInput(c.style, { ...c.overrides, pose: 'open' }));
    assert.ok(closed.articulation !== null);
    const t1 = evaluateArticulation(closed.articulation, 1);

    assert.equal(closed.parts.length, open.parts.length, `${c.label}: part count mismatch`);
    for (const closedPart of closed.parts) {
      const openPart = open.parts.find((p) => p.id === closedPart.id);
      assert.ok(openPart, `${c.label}: missing open part ${closedPart.id}`);
      const tf = t1.get(closedPart.groupId);
      const bArticulated = meshBounds(closedPart.vertProperties, tf);
      const bOpen = meshBounds(openPart.vertProperties);
      assertBoundsClose(bArticulated, bOpen, tol, `${c.label} [${closedPart.id}]`);
    }
  }
});

// 9. pip-rugged 3-phase latch staging: at t = 0.28, lid angle is 0° and latch has already rotated <= -60° clear of catch pin
test('pip-rugged latch staging clears catch pin (<= -60°) before lid lifts at t = 0.28', () => {
  const closed = buildBox(wasm, baseInput('pip-rugged', { pose: 'closed' }));
  assert.ok(closed.articulation !== null);
  const tfMap = evaluateArticulation(closed.articulation, 0.28);
  const lidTf = tfMap.get('lid')!;
  const latchTf = tfMap.get('latch')!;

  const lidDeg = angleDegAroundX(lidTf.quaternion);
  const latchDeg = angleDegAroundX(latchTf.quaternion);
  assert.ok(Math.abs(lidDeg) < 1e-6, `Expected lid angle 0° at t=0.28, got ${lidDeg.toFixed(4)}°`);
  assert.ok(latchDeg <= -60, `Expected latch angle <= -60° at t=0.28, got ${latchDeg.toFixed(2)}°`);
});

// 10. simple-lid 2-stage lift -> tilt staging: at t = 0.36, lid tilt is 0° and vertical lift exceeds lipH
test('simple-lid 2-stage lift clears lipH vertically before tilting at t = 0.36', () => {
  for (const height of [12, 26, 50]) {
    const closed = buildBox(wasm, baseInput('simple-lid', { height, pose: 'closed' }));
    assert.ok(closed.articulation !== null);
    const lipH = Math.min(5.0, Math.max(3.0, height * 0.35));

    const tfMap = evaluateArticulation(closed.articulation, 0.36);
    const lidTf = tfMap.get('lid')!;
    const tiltDeg = angleDegAroundX(lidTf.quaternion);
    assert.ok(Math.abs(tiltDeg) < 1e-6, `Expected lid tilt 0° at t=0.36 (H=${height}), got ${tiltDeg.toFixed(4)}°`);
    assert.ok(
      lidTf.position[2] > lipH,
      `Expected vertical lift (${lidTf.position[2].toFixed(3)} mm) > lipH (${lipH.toFixed(3)} mm) at t=0.36`,
    );
  }
});

// 11. Lid pattern + artwork inlays carry groupId === 'lid' and articulate cleanly with the lid
test('lid pattern and artwork inlays carry groupId === "lid" and ride along with the lid', () => {
  const patternRects = [[rectBoxRing(-20, -4, -10, 10)], [rectBoxRing(4, 20, -10, 10)]];
  const artRect = [[rectBoxRing(-6, 6, -4, 4)]];
  const decoration = {
    finish: 'inlay' as const,
    depth: 0.6,
    haloMm: 1.2,
    pattern: { shapes: patternRects, colour: '#222222', finish: 'inlay' as const },
    items: [{ layers: [{ shapes: artRect, colour: '#ffffff', role: 'artwork' as const }] }],
  };

  for (const style of ['pip-rugged', 'pip-clean', 'simple-lid', 'slide-lid-rail'] as const) {
    const closed = buildBox(wasm, baseInput(style, { pose: 'closed', decoration }));
    const open = buildBox(wasm, baseInput(style, { pose: 'open', decoration }));
    assert.ok(closed.articulation !== null);
    const t1 = evaluateArticulation(closed.articulation, 1);

    const inlays = closed.parts.filter((p) => p.role === 'pattern' || p.role === 'artwork');
    assert.ok(inlays.length >= 2, `${style}: expected >= 2 inlay parts`);
    for (const inlay of inlays) {
      assert.equal(inlay.groupId, 'lid', `${style}: inlay ${inlay.id} must have groupId === 'lid'`);
      const openInlay = open.parts.find((p) => p.id === inlay.id);
      assert.ok(openInlay, `${style}: missing open inlay ${inlay.id}`);
      const bArt = meshBounds(inlay.vertProperties, t1.get('lid'));
      const bOpen = meshBounds(openInlay.vertProperties);
      assertBoundsClose(bArt, bOpen, 0.1, `${style} inlay [${inlay.id}]`);
    }
  }
});

// 12. Stationary-body anchor: body X/Y center is identical (< 1e-3 mm) between closed and open poses and across lidHeight changes
test('stationary-body anchor keeps body X/Y center fixed between closed/open and across lidHeight edits', () => {
  for (const meta of BOX_STYLES) {
    const closed = buildBox(wasm, baseInput(meta.id, { pose: 'closed' }));
    const open = buildBox(wasm, baseInput(meta.id, { pose: 'open' }));
    const cBody = meshBounds(closed.parts.find((p) => p.groupId === 'body')!.vertProperties);
    const oBody = meshBounds(open.parts.find((p) => p.groupId === 'body')!.vertProperties);
    assert.ok(
      Math.abs(cBody.cx - oBody.cx) < 1e-3 && Math.abs(cBody.cy - oBody.cy) < 1e-3,
      `${meta.id}: body center shifted closed (${cBody.cx.toFixed(4)}, ${cBody.cy.toFixed(4)}) -> open (${oBody.cx.toFixed(4)}, ${oBody.cy.toFixed(4)})`,
    );
  }

  for (const pipId of ['pip-rugged', 'pip-rugged-volume', 'pip-clean'] as const) {
    const lowLid = buildBox(wasm, baseInput(pipId, { pose: 'closed', baseHeight: 20, lidHeight: 12 }));
    const highLid = buildBox(wasm, baseInput(pipId, { pose: 'closed', baseHeight: 20, lidHeight: 34 }));
    const bLow = meshBounds(lowLid.parts.find((p) => p.groupId === 'body')!.vertProperties);
    const bHigh = meshBounds(highLid.parts.find((p) => p.groupId === 'body')!.vertProperties);
    assert.ok(
      Math.abs(bLow.cx - bHigh.cx) < 1e-3 && Math.abs(bLow.cy - bHigh.cy) < 1e-3,
      `${pipId}: body center shifted across lidHeight (${bLow.cx.toFixed(4)}, ${bLow.cy.toFixed(4)}) vs (${bHigh.cx.toFixed(4)}, ${bHigh.cy.toFixed(4)})`,
    );
  }
});

test('slide-body-squared: the flat tray wall round the click bump is drawn flat', () => {
  // The bump's ramp rises 33 degrees off the tray's side wall. Drawn with the viewer's own
  // crease of 35 the two shade as one curve and the whole wall smears; the box draws its parts
  // at PART_CREASE, where every triangle of a side wall keeps the wall's own normal.
  const tray = buildBox(wasm, baseInput('slide-body-squared', { pose: 'closed' })).parts.find((p) => p.groupId === 'body')!;
  const leaning = (crease: number | undefined) => {
    const mesh = { positions: tray.vertProperties, indices: tray.triVerts };
    const g = crease === undefined ? partGeometry(mesh) : creasedGeometry(mesh, crease);
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    let count = 0;
    for (let i = 0; i < p.count; i += 3) {
      const ux = p.getX(i + 1) - p.getX(i), uy = p.getY(i + 1) - p.getY(i), uz = p.getZ(i + 1) - p.getZ(i);
      const vx = p.getX(i + 2) - p.getX(i), vy = p.getY(i + 2) - p.getY(i), vz = p.getZ(i + 2) - p.getZ(i);
      const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      const len = Math.hypot(fx, fy, fz);
      if (len < 1e-9 || Math.abs(fy / len) < 0.9999) continue; // not a side-wall triangle
      for (let k = i; k < i + 3; k++) if (Math.abs(n.getY(k)) < 0.999) count++;
    }
    return count;
  };
  assert.ok(leaning(undefined) > 0, 'the control: at the viewer default the wall does lean, so this test can fail');
  assert.equal(leaning(PART_CREASE), 0, 'side-wall vertices lean toward the bump ramp');
});

test('a held lid: the pointer finds its place on the travel, and waits where the lid waits', () => {
  // A straight travel of 200 px, sampled at 11 points.
  const straight = Array.from({ length: 11 }, (_, i) => [100 + i * 20, 50] as const);
  assert.ok(Math.abs(travelNearest(straight, 150, 80, 0) - 0.25) < 1e-9, 'a quarter of the way along');
  assert.equal(travelNearest(straight, 20, 50, 0.5), 0, 'before the start is the start');
  assert.equal(travelNearest(straight, 900, 50, 0.5), 1, 'past the end is the end');

  // The rugged lid: still for the first three steps while the latch turns, then it moves.
  const waits = Array.from({ length: 11 }, (_, i) => [100 + Math.max(0, i - 3) * 20, 50] as const);
  assert.equal(travelNearest(waits, 100, 50, 0), 0, 'a press on a waiting lid stays where the travel stands');
  assert.equal(travelNearest(waits, 100, 50, 0.2), 0.2, 'and anywhere within the wait it holds its place');
  assert.ok(travelNearest(waits, 140, 50, 0) > 0.45, 'once the pointer moves along, the lid comes past the wait');

  // Seen end on, the travel is a dot and the pointer cannot move it.
  const dot = Array.from({ length: 11 }, () => [100, 50] as const);
  assert.equal(travelNearest(dot, 400, 300, 0.3), 0.3);
});

test('a held lid: the point under the pointer is carried back to the closed box and out again', () => {
  for (const id of ['pip-rugged', 'pip-clean', 'slide-body-squared', 'simple-lid'] as BoxStyleId[]) {
    const art = buildBox(wasm, baseInput(id, { pose: 'closed' })).articulation!;
    for (const t of [0.2, 0.6, 1]) {
      const tf = evaluateArticulation(art, t).get('lid')!;
      const local: [number, number, number] = [12.5, -7.25, 30];
      const back = undoTransformOnPoint(applyTransformToPoint(local, tf), tf);
      assert.ok(Math.hypot(back[0] - local[0], back[1] - local[1], back[2] - local[2]) < 1e-9, `${id} at t = ${t}`);
    }
  }
});

/** A closed mesh's volume, from its triangles. */
function meshVolume(v: Float32Array, t: Uint32Array): number {
  let six = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i]! * 3, b = t[i + 1]! * 3, c = t[i + 2]! * 3;
    six +=
      v[a]! * (v[b + 1]! * v[c + 2]! - v[b + 2]! * v[c + 1]!) -
      v[a + 1]! * (v[b]! * v[c + 2]! - v[b + 2]! * v[c]!) +
      v[a + 2]! * (v[b]! * v[c + 1]! - v[b + 1]! * v[c]!);
  }
  return six / 6;
}

test('colour by height: every box is cut once, at the carve depth above the plate, and loses nothing', () => {
  const FIRST = '#f5f6f7';
  for (const style of BOX_STYLES) {
    const plain = buildBox(wasm, baseInput(style.id));
    const banded = buildBox(wasm, baseInput(style.id, { colorLayers: { color: FIRST } }));
    const depth = carveDepthOf(banded.decorFace?.maxDepth ?? 0.6);
    assert.ok(Math.abs(depth / 0.2 - Math.round(depth / 0.2)) < 1e-6, style.id + ': the change falls between two layers (' + depth + ' mm)');
    const first = banded.parts.filter((p) => p.color === FIRST);
    const rest = banded.parts.filter((p) => p.color !== FIRST);
    assert.ok(first.length > 0 && rest.length > 0, style.id + ': both colours are there');
    for (const p of first) {
      const b = meshBounds(p.vertProperties);
      assert.ok(b.minZ > -1e-3 && b.maxZ < depth + 1e-3, style.id + ' ' + p.id + ': the first layers lie from the plate to ' + depth + ' mm (' + b.minZ + '..' + b.maxZ + ')');
      assert.ok(p.id.endsWith('-first'), style.id + ': a first-layers piece is named as one (' + p.id + ')');
    }
    for (const p of rest) {
      assert.ok(meshBounds(p.vertProperties).minZ > depth - 1e-3, style.id + ' ' + p.id + ': the rest starts at ' + depth + ' mm');
    }
    const volume = (parts: typeof plain.parts) => parts.reduce((sum, p) => sum + meshVolume(p.vertProperties, p.triVerts), 0);
    assert.ok(Math.abs(volume(banded.parts) - volume(plain.parts)) < 1e-3 * volume(plain.parts), style.id + ': the same plastic, in two colours');
  }
});

test('colour by height: the first layers ride with their part when the box is put together', () => {
  const closed = buildBox(wasm, baseInput('slide-lid-rail', { pose: 'closed', colorLayers: { color: '#f5f6f7' } }));
  const skin = closed.parts.find((p) => p.id === 'lid-first');
  assert.ok(skin && skin.groupId === 'lid', 'the first layers of the lid move with the lid');
  // Printed face down, the lid is turned over to close the box: its first layers are the top of it.
  const top = Math.max(...closed.parts.map((p) => meshBounds(p.vertProperties).maxZ));
  assert.ok(Math.abs(meshBounds(skin.vertProperties).maxZ - top) < 1e-3, 'and are the top face of the closed box');
});

// Is point p inside the closed triangle mesh (moved by `shift`)? Parity of a skew ray's crossings.
function insideMesh(part: { vertProperties: Float32Array; triVerts: Uint32Array }, p: readonly number[], shift: readonly number[] = [0, 0, 0]): boolean {
  const V = part.vertProperties, T = part.triVerts;
  const d = [0.5741, 0.3127, 0.7568];
  const o = [p[0]! - shift[0]!, p[1]! - shift[1]!, p[2]! - shift[2]!];
  let hits = 0;
  for (let i = 0; i < T.length; i += 3) {
    const a = T[i]! * 3, b = T[i + 1]! * 3, c = T[i + 2]! * 3;
    const e1 = [V[b]! - V[a]!, V[b + 1]! - V[a + 1]!, V[b + 2]! - V[a + 2]!];
    const e2 = [V[c]! - V[a]!, V[c + 1]! - V[a + 1]!, V[c + 2]! - V[a + 2]!];
    const h = [d[1]! * e2[2]! - d[2]! * e2[1]!, d[2]! * e2[0]! - d[0]! * e2[2]!, d[0]! * e2[1]! - d[1]! * e2[0]!];
    const det = e1[0]! * h[0]! + e1[1]! * h[1]! + e1[2]! * h[2]!;
    if (Math.abs(det) < 1e-12) continue;
    const s = [o[0]! - V[a]!, o[1]! - V[a + 1]!, o[2]! - V[a + 2]!];
    const u = (s[0]! * h[0]! + s[1]! * h[1]! + s[2]! * h[2]!) / det;
    if (u < 0 || u > 1) continue;
    const q = [s[1]! * e1[2]! - s[2]! * e1[1]!, s[2]! * e1[0]! - s[0]! * e1[2]!, s[0]! * e1[1]! - s[1]! * e1[0]!];
    const v = (d[0]! * q[0]! + d[1]! * q[1]! + d[2]! * q[2]!) / det;
    if (v < 0 || u + v > 1) continue;
    if ((e2[0]! * q[0]! + e2[1]! * q[1]! + e2[2]! * q[2]!) / det > 1e-9) hits++;
  }
  return hits % 2 === 1;
}

test('slide lids: the click detent seats free when closed and stands in the path of the lid once it slides', () => {
  for (const overrides of [{}, { length: 150, width: 80, wall: 3.4 }, { length: 36, width: 26, wall: 2.0 }] as Partial<BoxBuildInput>[]) {
    // Slide Lid: a post fills each dovetail groove out to the cavity wall at 20 % of the length;
    // the lid's rail edge carries a notch there (seated, 0.05 clear) and rides 0.32 over the post once it slides.
    const input = baseInput('slide-lid-rail', { ...overrides, pose: 'closed' });
    const spec = resolveSpec(input);
    const res = buildBox(wasm, input);
    const body = res.parts.find((p) => p.id === 'body')!;
    const lid = res.parts.find((p) => p.id === 'lid')!;
    const bb = meshBounds(body.vertProperties);
    const at = (x: number, y: number, z: number) => [bb.cx + x, bb.cy + y, bb.minZ + z];
    const dir = res.articulation!.joints.find((j) => j.groupId === 'lid')!.tracks[0]!.translate!;
    const along = (mm: number) => dir.map((v) => (v / Math.hypot(...dir)) * mm);
    const detentX = -spec.innerL / 2 + 0.2 * spec.innerL;
    for (const side of [1, -1]) {
      const p = at(detentX, side * (spec.innerW / 2 + 0.1), spec.floorT + spec.innerH + 0.3);
      assert.ok(insideMesh(body, p), `rail ${JSON.stringify(overrides)}: the click bump reaches the cavity wall (side ${side})`);
      assert.ok(!insideMesh(lid, p), `rail ${JSON.stringify(overrides)}: closed, the bump sits clear in the notch of the lid (side ${side})`);
      assert.ok(insideMesh(lid, p, along(3)), `rail ${JSON.stringify(overrides)}: slid 3 mm, the rail of the lid rides over the bump (side ${side})`);
    }

    // Slim Slide: a dome on the cap's ceiling hangs in the cavity 2 mm inside the closed-end wall and
    // climbs over that wall (through the rim notch) as the cap slides off.
    const eInput = baseInput('slide-lid-edc', { ...overrides, wall: Math.min(overrides.wall ?? 1.4, 2.4), pose: 'closed' });
    const eSpec = resolveSpec(eInput);
    const eRes = buildBox(wasm, eInput);
    const eBody = eRes.parts.find((p) => p.id === 'body')!;
    const cap = eRes.parts.find((p) => p.id === 'lid')!;
    const eb = meshBounds(eBody.vertProperties);
    const eDir = eRes.articulation!.joints.find((j) => j.groupId === 'lid')!.tracks[0]!.translate!;
    const eAlong = (mm: number) => eDir.map((v) => (v / Math.hypot(...eDir)) * mm);
    const s = Math.sign(eDir[0]!);
    const rimX = eb.cx + s * eSpec.innerL / 2;
    const hanging = [rimX - s * 2, eb.cy, eb.maxZ - 0.5];
    assert.ok(insideMesh(cap, hanging) && !insideMesh(eBody, hanging), `edc ${JSON.stringify(overrides)}: closed, the dome hangs in the cavity`);
    // 0.6 mm and no deeper: at 1.05 the cap would not come off a 1.4 mm wall.
    assert.ok(!insideMesh(cap, [hanging[0]!, hanging[1]!, eb.maxZ - 0.65]), `edc ${JSON.stringify(overrides)}: the dome hangs 0.6 mm`);
    const onRim = [rimX + s * 0.2, eb.cy, eb.maxZ - 0.3];
    assert.ok(insideMesh(eBody, onRim), `edc ${JSON.stringify(overrides)}: the rim stands full height just outside the cavity wall`);
    assert.ok(insideMesh(cap, onRim, eAlong(2.2)), `edc ${JSON.stringify(overrides)}: slid 2.2 mm, the dome climbs the rim`);
  }
});

test('slide sleeves: the grip grooves are as deep as the lid is carved', () => {
  for (const id of ['slide-body-round', 'slide-body-squared'] as BoxStyleId[]) {
    const out = buildBox(wasm, baseInput(id));
    const depth = carveDepthOf(out.decorFace!.maxDepth);
    const tray = out.parts.find((p) => p.id === 'body')!;
    const zs = new Set<number>();
    for (let i = 2; i < tray.vertProperties.length; i += 3) zs.add(Math.round(tray.vertProperties[i]! * 1000) / 1000);
    assert.ok(zs.has(Math.round(depth * 1000) / 1000), id + ': a groove floor at ' + depth + ' mm');
    assert.ok(depth === 0.5 || !zs.has(0.5), id + ': no floor left at the old 0.5 mm');
  }
});

// ---- Round four: several things on the lid, outline, plaque, pattern line and position ----

const shapesArea = (shapes: [number, number][][][]) => {
  const area = (r: [number, number][]) => {
    let a = 0;
    for (let i = 0; i < r.length; i++) {
      const [x1, y1] = r[i]!;
      const [x2, y2] = r[(i + 1) % r.length]!;
      a += x1 * y2 - x2 * y1;
    }
    return Math.abs(a / 2);
  };
  // An island is its outer ring less its holes.
  return shapes.reduce((sum, island) => sum + island.reduce((s, ring, i) => s + (i === 0 ? area(ring) : -area(ring)), 0), 0);
};
const partVolume = (p: { vertProperties: Float32Array; triVerts: Uint32Array }) => Math.abs(meshVolume(p.vertProperties, p.triVerts));
const near = (got: number, want: number, share: number, what: string) =>
  assert.ok(Math.abs(got - want) <= Math.abs(want) * share, `${what}: got ${got.toFixed(3)}, want ${want.toFixed(3)}`);
const roomyLid = (decoration: BoxBuildInput['decoration']) =>
  buildBox(wasm, baseInput('simple-lid', { pose: 'print', length: 90, width: 70, decoration }));

test('Slide Lid: the lid prints face down, and face up when asked; every other lid stays face down', () => {
  type Part = { vertProperties: Float32Array; triVerts: Uint32Array };
  const art = [[rectBoxRing(-8, 8, -5, 5)]];
  const deco = (finish: 'inlay' | 'carved') => ({ finish, depth: 0.6, haloMm: 0, pattern: null, items: [{ layers: [{ shapes: art, colour: '#ffffff', role: 'artwork' as const }] }] });
  const plate = (overrides: Partial<BoxBuildInput> = {}) => buildBox(wasm, baseInput('slide-lid-rail', overrides)).parts;
  const lidOf = (overrides: Partial<BoxBuildInput> = {}) => plate(overrides).find((p) => p.id === 'lid')!;
  // How wide the lid is across its rails at a height: the rail side is the wider one.
  const acrossAt = (p: Part, z: number) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < p.vertProperties.length; i += 3) {
      if (Math.abs(p.vertProperties[i + 2]! - z) > 1e-3) continue;
      lo = Math.min(lo, p.vertProperties[i + 1]!);
      hi = Math.max(hi, p.vertProperties[i + 1]!);
    }
    return hi - lo;
  };
  const faceUp = (p: Part) => { const b = meshBounds(p.vertProperties); return acrossAt(p, b.minZ) > acrossAt(p, b.maxZ) + 0.5; };
  // The area that would print on air: faces looking down, flatter than 45°, above the plate.
  const onAir = (p: Part) => {
    const V = p.vertProperties, T = p.triVerts;
    let area = 0;
    for (let i = 0; i < T.length; i += 3) {
      const a = T[i]! * 3, b = T[i + 1]! * 3, c = T[i + 2]! * 3;
      if (Math.min(V[a + 2]!, V[b + 2]!, V[c + 2]!) < 0.05) continue;
      const ux = V[b]! - V[a]!, uy = V[b + 1]! - V[a + 1]!, uz = V[b + 2]! - V[a + 2]!;
      const vx = V[c]! - V[a]!, vy = V[c + 1]! - V[a + 1]!, vz = V[c + 2]! - V[a + 2]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const twice = Math.hypot(nx, ny, nz);
      if (twice > 1e-9 && nz / twice < -0.75) area += twice / 2;
    }
    return area;
  };

  // Left alone, the lid prints as it always has: its face on the plate.
  const down = lidOf();
  const carvedDown = lidOf({ decoration: deco('carved') });
  assert.ok(!faceUp(down) && !faceUp(carvedDown), 'face down unless asked');

  // Asked for, it stands on its rail side, and nothing of it prints on air: the thumb grooves and
  // the carving, bridged over when the face is on the plate, are open to the nozzle.
  const up = lidOf({ lidFaceUp: true });
  const carvedUp = lidOf({ lidFaceUp: true, decoration: deco('carved') });
  assert.ok(faceUp(up) && faceUp(carvedUp), 'face up when asked, plain or carved');
  assert.ok(onAir(carvedDown) > 100, `face down, the carving is bridged (${onAir(carvedDown).toFixed(1)} mm²)`);
  assert.ok(onAir(up) < 0.01, `plain: ${onAir(up).toFixed(2)} mm² on air`);
  assert.ok(onAir(carvedUp) < 0.01, `carved: ${onAir(carvedUp).toFixed(2)} mm² on air`);
  const top = meshBounds(carvedUp.vertProperties).maxZ;
  const depth = carveDepthOf(0.8, 0.6);
  assert.ok(acrossAt(carvedUp, top - depth) > 5, `the carving's floor lies ${depth} mm under the top`);

  // What is laid into the lid turns with it: it ends flush with the top.
  const inlaidUp = plate({ lidFaceUp: true, decoration: deco('inlay') });
  const piece = meshBounds(inlaidUp.find((p) => p.role === 'artwork')!.vertProperties);
  assert.ok(faceUp(inlaidUp.find((p) => p.id === 'lid')!), 'a lid with a color laid in turns too');
  assert.ok(Math.abs(piece.maxZ - top) < 1e-3 && Math.abs(piece.minZ - (top - depth)) < 1e-3, `the laid-in piece fills the top ${depth} mm (${piece.minZ.toFixed(3)}..${piece.maxZ.toFixed(3)})`);

  // Colored by height, the face is the first layers: it stays on the plate whatever is asked.
  assert.ok(!faceUp(lidOf({ lidFaceUp: true, colorLayers: { color: '#f5f6f7' } })), 'a lid colored by height keeps its face on the plate');

  // It is turned, not mirrored, and lands on its own footprint: the plate and the camera stay put.
  const closed = buildBox(wasm, baseInput('slide-lid-rail', { pose: 'closed', decoration: deco('carved') })).parts.find((p) => p.id === 'lid')!;
  near(meshVolume(carvedUp.vertProperties, carvedUp.triVerts), meshVolume(closed.vertProperties, closed.triVerts), 1e-4, 'the same lid as on the closed box');
  assertBoundsClose(meshBounds(up.vertProperties), meshBounds(down.vertProperties), 1e-3, 'face up or down, the lid covers the same place on the plate');

  // The download is the plate: its lid is face up too.
  assert.ok(faceUp(lidOf({ lidFaceUp: true, forExport: true, decoration: deco('carved') })), 'exported face up');

  // Every other lid is a cap, a sleeve or half of a hinged box: asked or not, it is carved from the plate up.
  const floorsAt = (p: Part, z: number) => {
    let n = 0;
    for (let i = 2; i < p.vertProperties.length; i += 3) if (Math.abs(p.vertProperties[i]! - z) < 1e-3) n++;
    return n;
  };
  for (const style of BOX_STYLES.filter((m) => m.decoratable && m.id !== 'slide-lid-rail')) {
    assert.equal(style.hasFaceUpLid, false, `${style.id}: not offered`);
    const bare = buildBox(wasm, baseInput(style.id, { lidFaceUp: true }));
    const cut = buildBox(wasm, baseInput(style.id, { lidFaceUp: true, decoration: deco('carved') }));
    const at = carveDepthOf(cut.decorFace!.maxDepth, 0.6);
    const lid = (r: typeof bare) => r.parts.find((p) => p.id === 'lid')!;
    assert.ok(floorsAt(lid(cut), at) > floorsAt(lid(bare), at), `${style.id}: the carving ends ${at} mm above the plate`);
  }

  // A design saved before the switch opens face down.
  assert.equal(coerceSettings({ style: 'slide-lid-rail' }).lidFaceUp, false);
  assert.equal(coerceSettings({ style: 'slide-lid-rail', lidFaceUp: true }).lidFaceUp, true);
});

test('lid artwork: a piece inside the hole of another piece is laid in, not dropped', () => {
  // A traced eye comes back as one island: the outline, its hole, and the pupil inside the hole.
  const eye = [[rectBoxRing(-8, 8, -8, 8), rectBoxRing(-6, 6, -6, 6), rectBoxRing(-2, 2, -2, 2)]];
  const res = roomyLid({ finish: 'inlay', depth: 0.6, haloMm: 0, pattern: null, items: [{ layers: [{ shapes: eye, colour: '#ffffff', role: 'artwork' }] }] });
  assert.ok(res.decorFace && res.decorFace.width > 20 && res.decorFace.height > 20, 'the test lid must hold the eye');
  const depth = carveDepthOf(res.decorFace.maxDepth, 0.6);
  const art = res.parts.filter((p) => p.role === 'artwork');
  assert.equal(art.length, 1);
  near(partVolume(art[0]!), (16 * 16 - 12 * 12 + 4 * 4) * depth, 0.01, 'ring with its dot');
  // And a plain hole is still a hole.
  const ring = [[rectBoxRing(-8, 8, -8, 8), rectBoxRing(-6, 6, -6, 6)]];
  const plain = roomyLid({ finish: 'inlay', depth: 0.6, haloMm: 0, pattern: null, items: [{ layers: [{ shapes: ring, colour: '#ffffff', role: 'artwork' }] }] });
  near(partVolume(plain.parts.find((p) => p.role === 'artwork')!), (16 * 16 - 12 * 12) * depth, 0.01, 'ring alone');
});

test('lid artwork: two things on the lid are two color parts, and the later one lies on top', () => {
  const under = { layers: [{ shapes: [[rectBoxRing(-10, 2, -4, 4)]], colour: '#ff0000', role: 'artwork' as const }] };
  const over = { layers: [{ shapes: [[rectBoxRing(-2, 10, -4, 4)]], colour: '#00ff00', role: 'artwork' as const }] };
  const res = roomyLid({ finish: 'inlay', depth: 0.6, haloMm: 0, pattern: null, items: [under, over] });
  const depth = carveDepthOf(res.decorFace!.maxDepth, 0.6);
  const art = res.parts.filter((p) => p.role === 'artwork');
  assert.equal(art.length, 2);
  near(partVolume(art.find((p) => p.color === '#00ff00')!), 12 * 8 * depth, 0.01, 'the one on top is whole');
  near(partVolume(art.find((p) => p.color === '#ff0000')!), (12 * 8 - 4 * 8) * depth, 0.01, 'the one under it gives way');
  // Two things in one filament print as one part.
  const same = roomyLid({ finish: 'inlay', depth: 0.6, haloMm: 0, pattern: null, items: [under, { layers: [{ ...over.layers[0]!, colour: '#ff0000' }] }] });
  assert.equal(same.parts.filter((p) => p.role === 'artwork').length, 1);
});

test('lid artwork: an outline is a band in its own color, and a plaque keeps the pattern off', () => {
  const pattern = { shapes: [[rectBoxRing(-14, 14, -8, 8)]], colour: '#222222', finish: 'inlay' as const };
  const dot = { shapes: [[rectBoxRing(-2, 2, -2, 2)]], colour: '#ffffff', role: 'artwork' as const };
  const plate = [[rectBoxRing(-6, 6, -6, 6)]];
  const band = 4 * 4 + 4 * 4 * 1 + Math.PI - 4 * 4; // a 4 mm square grown by 1 mm with round corners, less the square

  const plain = roomyLid({ finish: 'inlay', depth: 0.6, haloMm: 0, pattern, items: [{ layers: [dot], outline: { mm: 1, colour: '#ff0000' }, plaque: { shapes: plate, colour: null } }] });
  const depth = carveDepthOf(plain.decorFace!.maxDepth, 0.6);
  near(partVolume(plain.parts.find((p) => p.color === '#ff0000')!), band * depth, 0.03, 'outline band');
  near(partVolume(plain.parts.find((p) => p.color === '#ffffff')!), 16 * depth, 0.01, 'the element under its outline');
  near(partVolume(plain.parts.find((p) => p.role === 'pattern')!), (28 * 16 - 12 * 12) * depth, 0.01, 'pattern stays off a plain plaque');
  assert.equal(plain.parts.filter((p) => p.role === 'pattern' || p.role === 'artwork').length, 3, 'a plain plaque is bare lid, not a part');

  const colored = roomyLid({ finish: 'inlay', depth: 0.6, haloMm: 0, pattern, items: [{ layers: [dot], outline: { mm: 1, colour: '#ff0000' }, plaque: { shapes: plate, colour: '#0000ff' } }] });
  near(partVolume(colored.parts.find((p) => p.color === '#0000ff')!), (12 * 12 - 16 - band) * depth, 0.01, 'a colored plaque is laid in round the element');

  // Carved, there is no second color: the band is left out and the plaque is bare lid.
  const carved = roomyLid({ finish: 'carved', depth: 0.6, haloMm: 0, pattern: { ...pattern, finish: 'carved' }, items: [{ layers: [dot], outline: { mm: 1, colour: '#ff0000' }, plaque: { shapes: plate, colour: '#0000ff' } }] });
  assert.equal(carved.parts.filter((p) => p.role === 'pattern' || p.role === 'artwork').length, 0);
  const bare = roomyLid(null);
  const lidOf = (r: typeof bare) => partVolume(r.parts.find((p) => p.role === 'lid')!);
  near(lidOf(bare) - lidOf(carved), (28 * 16 - 12 * 12 + 16) * depth, 0.02, 'carved: the pattern less the plaque, plus the element');
});

test('lid pattern: line width and position change the pattern, and 0 keeps its own', () => {
  const face = roomyLid(null).decorFace!;
  const base = { patternScale: 1, patternAngle: 0, patternLine: 0, patternOffsetX: 0, patternOffsetY: 0 };

  // A pattern of shapes: a wider bar between the cells leaves less cell.
  const honeycomb = patternById('honeycomb')!;
  const own = patternLineOf(honeycomb, 1);
  assert.equal(own.kind, 'gap');
  const cells = shapesArea(fillLidPattern(honeycomb, base, face));
  assert.ok(cells > 0);
  assert.ok(shapesArea(fillLidPattern(honeycomb, { ...base, patternLine: own.own + 1.5 }, face)) < cells * 0.9, 'a wider bar, less cell');
  near(shapesArea(fillLidPattern(honeycomb, { ...base, patternLine: own.own }, face)), cells, 0.001, 'its own width asked for is its own width');
  // At another scale the asked width is still millimetres on the lid.
  const big = patternLineOf(honeycomb, 2);
  near(big.own, own.own * 2, 1e-9, 'the bar grows with the pattern');

  // A pattern drawn in lines: a wider line is more ink.
  const lined = PATTERNS.find((d) => patternLineOf(d, 1).kind === 'stroke' && fillLidPattern(d, base, face).length > 0);
  assert.ok(lined, 'there is a line pattern to test');
  const ink = shapesArea(fillLidPattern(lined, base, face));
  assert.ok(shapesArea(fillLidPattern(lined, { ...base, patternLine: patternLineOf(lined, 1).own + 1 }, face)) > ink * 1.2, `${lined.id}: a wider line, more ink`);
  // Never thinner than a nozzle can lay.
  near(shapesArea(fillLidPattern(lined, { ...base, patternLine: 0.1 }, face)), shapesArea(fillLidPattern(lined, { ...base, patternLine: PRINT_BAND }, face)), 1e-9, 'floored at the print band');

  // Position slides the pattern, it does not redraw it.
  const moved = fillLidPattern(honeycomb, { ...base, patternOffsetX: 3, patternOffsetY: -2 }, face);
  assert.notDeepEqual(moved, fillLidPattern(honeycomb, base, face));
  assert.ok(moved.length > 0);
});

test('saved designs: one made before the lid took several things opens with its one artwork', () => {
  const old = coerceSettings({
    style: 'simple-lid',
    artSource: 'symbol',
    artSymbolId: 'material:bolt',
    artSymbolLabel: 'Bolt',
    artScale: 0.5,
    artRotate: 15,
    artOffsetX: 3,
    artColor: '#112233',
    artFinish: 'carved',
    bodyColor: '#abcdef',
  });
  assert.equal(old.lidItems.length, 1);
  const item = old.lidItems[0]!;
  assert.deepEqual(
    [item.kind, item.symbolId, item.symbolLabel, item.scale, item.rotate, item.offsetX, item.color, item.outline, item.plaque],
    ['symbol', 'material:bolt', 'Bolt', 0.5, 15, 3, '#112233', false, 'none'],
  );
  assert.equal(item.finish, 'carved', 'the one finish the lid had is the element\'s own');
  assert.equal(old.bodyColor, '#abcdef');
  assert.equal(old.patternLine, 0);
  // Its own colors where it names none, not the look a new box opens with.
  assert.equal(old.lidColor, '#d4a359');

  assert.equal(coerceSettings({ style: 'simple-lid', artSource: 'none', artText: 'HELLO' }).lidItems.length, 0, 'artwork switched off stays off');
  assert.equal(coerceSettings({ style: 'simple-lid', artSource: 'image', artLayers: [] }).lidItems.length, 0, 'a picture with nothing traced is nothing');
  const text = coerceSettings({ style: 'simple-lid', artSource: 'text', artText: 'HELLO', artFont: 'bungee', artTextSize: 9 }).lidItems[0]!;
  assert.deepEqual([text.kind, text.text, text.font, text.textSize], ['text', 'HELLO', 'bungee', 9]);

  // A design saved now comes back as it was, every element with its outline and plaque.
  for (const meta of BOX_STYLES) {
    const fresh = defaultSettings(meta.id);
    const back = coerceSettings(JSON.parse(JSON.stringify(fresh)));
    const plain = (s: typeof fresh) => ({ ...s, lidItems: s.lidItems.map(({ id: _id, ...rest }) => rest) });
    assert.deepEqual(plain(back), plain(fresh), `${meta.id}: its opening look survives save and load`);
  }
  assert.equal(coerceSettings({ lidItems: Array.from({ length: 9 }, () => ({ kind: 'text', text: 'A' })) }).lidItems.length, MAX_LID_ITEMS);
  // A list saved when the lid had one finish: every element takes it, unless it names its own.
  const listed = coerceSettings({ artFinish: 'carved', lidItems: [{ kind: 'text', text: 'A' }, { kind: 'text', text: 'B', finish: 'inlay' }] }).lidItems;
  assert.deepEqual(listed.map((i) => i.finish), ['carved', 'inlay']);
  assert.equal(coerceSettings({ lidItems: [{ kind: 'text', text: 'A' }] }).lidItems[0]!.finish, 'inlay', 'a new design lays in');
});

test('lid artwork: each element is laid in or carved on its own', () => {
  const left = { layers: [{ shapes: [[rectBoxRing(-12, -4, -4, 4)]], colour: '#ff0000', role: 'artwork' as const }], finish: 'carved' as const };
  const right = { layers: [{ shapes: [[rectBoxRing(4, 12, -4, 4)]], colour: '#00ff00', role: 'artwork' as const }], finish: 'inlay' as const };
  const res = roomyLid({ finish: 'inlay', depth: 0.6, haloMm: 0, pattern: null, items: [left, right] });
  const depth = carveDepthOf(res.decorFace!.maxDepth, 0.6);
  const art = res.parts.filter((p) => p.role === 'artwork');
  assert.deepEqual(art.map((p) => p.color), ['#00ff00'], 'only the laid-in one is a color part');
  near(partVolume(art[0]!), 8 * 8 * depth, 0.01, 'the laid-in one');
  const bare = roomyLid(null);
  const lidOf = (r: typeof bare) => partVolume(r.parts.find((p) => p.role === 'lid')!);
  near(lidOf(bare) - lidOf(res), 2 * 8 * 8 * depth, 0.02, 'both are taken out of the lid: one carved, one pocket for its inlay');
  // An element with no finish of its own takes the lid's.
  const plain = roomyLid({ finish: 'carved', depth: 0.6, haloMm: 0, pattern: null, items: [{ layers: right.layers }] });
  assert.equal(plain.parts.filter((p) => p.role === 'artwork').length, 0);
});

test('pattern: a line wider than the pattern takes is held back, so the lines never run together', () => {
  const face = roomyLid(null).decorFace!;
  const lined = PATTERNS.filter((d) => patternLineOf(d, 1).kind === 'stroke');
  assert.ok(lined.length > 0, 'there is a line pattern to test');
  for (const def of lined) {
    for (const scale of [0.4, 1]) {
      const line = patternLineOf(def, scale);
      assert.ok(line.max >= PRINT_BAND && line.max <= 3, `${def.id}: the widest line is inside the slider's range (${line.max})`);
      const base = { patternScale: scale, patternAngle: 0, patternOffsetX: 0, patternOffsetY: 0 };
      const asked = fillLidPattern(def, { ...base, patternLine: 3 }, face);
      const most = fillLidPattern(def, { ...base, patternLine: line.max }, face);
      assert.ok(JSON.stringify(asked) === JSON.stringify(most), `${def.id} at ${scale}: 3 mm asked gives the widest the pattern takes (${line.max} mm)`);
    }
    // A smaller pattern has more line on the same lid, so it takes a thinner one.
    assert.ok(patternLineOf(def, 0.4).max <= patternLineOf(def, 1).max, `${def.id}: smaller pattern, thinner widest line`);
  }
});

test('pip-rugged opens at 74.8 x 54.8 x 31 mm outside (70 x 50 x 26.2 mm inside)', () => {
  const res = buildBox(wasm, baseInput('pip-rugged'));
  const [l, w, h] = res.outerDims;
  near(l, 74.8, 0.001, 'length');
  near(w, 54.8, 0.001, 'width');
  near(h, 31, 0.001, 'height');
  near(res.innerDims[2], 26.2, 0.001, 'inner height');
  const s = defaultSettings('pip-rugged');
  assert.deepEqual([s.length, s.width, s.baseHeight, s.lidHeight], [70, 50, 20, 11]);
});

test('lid artwork: boldMm grows and thins text shapes cleanly', () => {
  const bar = { shapes: [[rectBoxRing(-6, 6, -1.5, 1.5)]], colour: '#ffffff', role: 'artwork' as const };
  const plain = roomyLid({ finish: 'inlay', depth: 0.6, haloMm: 0, pattern: null, items: [{ layers: [bar] }] });
  const bolder = roomyLid({ finish: 'inlay', depth: 0.6, haloMm: 0, pattern: null, items: [{ layers: [bar], boldMm: 0.4 }] });
  const thinner = roomyLid({ finish: 'inlay', depth: 0.6, haloMm: 0, pattern: null, items: [{ layers: [bar], boldMm: -0.2 }] });
  const vol = (r: typeof plain) => partVolume(r.parts.find((p) => p.role === 'artwork')!);
  assert.ok(vol(bolder) > vol(plain) * 1.2, 'positive boldMm fattens artwork');
  assert.ok(vol(thinner) < vol(plain) * 0.9, 'negative boldMm thins artwork');
});

// ---- Size arrows: the outside size is the box itself, the inside size is the free space in it ----

type V3 = [number, number, number];
type SizeBox = { min: V3; max: V3 };
const sizeOf = (b: SizeBox) => [0, 1, 2].map((i) => b.max[i]! - b.min[i]!);
const cubeOf = (lo: readonly number[], hi: readonly number[]) =>
  wasm.Manifold.cube([hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!]).translate([lo[0]!, lo[1]!, lo[2]!]);
/** Every part of a built box as one solid, rebuilt from its meshes. */
function solidOfParts(parts: { vertProperties: Float32Array; triVerts: Uint32Array }[]): any {
  let all: any = null;
  for (const p of parts) {
    const mesh = new wasm.Mesh({ numProp: 3, vertProperties: p.vertProperties, triVerts: p.triVerts });
    mesh.merge();
    const s = new wasm.Manifold(mesh);
    all = all ? all.add(s) : s;
  }
  return all;
}
/** Solid volume of `solid` inside the box lo..hi (mm³). */
const volumeIn = (solid: any, lo: readonly number[], hi: readonly number[]) => {
  if ([0, 1, 2].some((i) => hi[i]! <= lo[i]!)) return 0;
  return solid.intersect(cubeOf(lo, hi)).volume() as number;
};

/** Per style: the opening size and a clearly different one (bigger, another wall, uneven halves), each typed as inside and as outside. */
const sizeCaseCache = new Map<string, { label: string; input: BoxBuildInput; res: ReturnType<typeof buildBox> }[]>();
function sizeCases(style: BoxStyleId) {
  const hit = sizeCaseCache.get(style);
  if (hit) return hit;
  const d = styleMeta(style).defaults;
  const lim = styleMeta(style).limits;
  const out: { label: string; input: BoxBuildInput; res: ReturnType<typeof buildBox> }[] = [];
  const shapes: [string, Partial<BoxBuildInput>][] = [
    ['opening size', {}],
    ['bigger, thickest wall', { length: d.innerL * 1.4, width: d.innerW * 1.3, height: d.innerH * 1.5, baseHeight: d.baseH * 1.4, lidHeight: d.lidH * 1.2, wall: lim.maxWall }],
  ];
  for (const [label, shape] of shapes) {
    // Scoops and dividers are meant to stand in the inside; this is about the box round it.
    const inside = baseInput(style, { ...shape, cols: 1, rows: 1, floorScoop: false, pose: 'closed' });
    const res = buildBox(wasm, inside);
    out.push({ label: `${label}, typed inside`, input: inside, res });
    const [length, width, height] = res.outerDims;
    const outside = { ...inside, dimMode: 'outside' as const, length, width, height };
    out.push({ label: `${label}, typed outside`, input: outside, res: buildBox(wasm, outside) });
  }
  sizeCaseCache.set(style, out);
  return out;
}
/**
 * The band along the inside's edges that rounded or chamfered inner corners may fill: the plan
 * corners (never rounder than the corner radius asked for) and the floor and ceiling bevels.
 */
const edgeBand = (input: BoxBuildInput): V3 => {
  const xy = Math.max(3, resolveSpec(input).cornerRadius) + 0.5;
  return [xy, xy, 2.5];
};

test('size arrows: every box says where it and its inside are, closed and open, and not on the plate', () => {
  for (const meta of BOX_STYLES) {
    for (const c of sizeCases(meta.id)) {
      const sb = c.res.sizeBoxes;
      assert.ok(sb, `${meta.id} ${c.label}: closed, the sizes are placed`);
      sizeOf(sb.outer).forEach((v, i) =>
        assert.ok(Math.abs(v - c.res.outerDims[i]!) <= 0.01, `${meta.id} ${c.label}: the outside arrow ${'LWH'[i]} spans ${v.toFixed(3)}, the box is ${c.res.outerDims[i]}`));
      sizeOf(sb.inner).forEach((v, i) =>
        assert.ok(Math.abs(v - c.res.innerDims[i]!) <= 0.01, `${meta.id} ${c.label}: the inside arrow ${'LWH'[i]} spans ${v.toFixed(3)}, the inside is ${c.res.innerDims[i]}`));
      for (let i = 0; i < 3; i++) {
        assert.ok(sb.outer.min[i]! <= sb.inner.min[i]! && sb.inner.max[i]! <= sb.outer.max[i]!, `${meta.id} ${c.label}: the inside lies within the box (${'xyz'[i]})`);
      }
    }
    assert.ok(buildBox(wasm, baseInput(meta.id, { pose: 'open' })).sizeBoxes, `${meta.id}: open, the sizes are placed`);
    assert.equal(buildBox(wasm, baseInput(meta.id, { pose: 'print' })).sizeBoxes, null, `${meta.id}: laid out on the plate there are no sizes`);
  }
});

test('size arrows: the inside is free, nothing of the box stands in it', () => {
  const e = 0.05;
  for (const meta of BOX_STYLES) {
    for (const c of sizeCases(meta.id)) {
      const { min: lo, max: hi } = c.res.sizeBoxes!.inner;
      const band = edgeBand(c.input);
      // Each piece on its own: fused, two pieces that touch along a sliver (a closed cap resting on
      // its lip) can make manifold fill a sheet that is in neither of them.
      const pieces = c.res.parts.map((p) => solidOfParts([p]));
      // Three slabs, each running the full inside in one direction and kept off the edges in the
      // other two by the corner band: every face of the inside is covered but its rounded edges.
      for (let a = 0; a < 3; a++) {
        const l = [0, 1, 2].map((i) => (i === a ? lo[i]! + e : lo[i]! + band[i]!));
        const h = [0, 1, 2].map((i) => (i === a ? hi[i]! - e : hi[i]! - band[i]!));
        const v = pieces.reduce((sum, s) => sum + volumeIn(s, l, h), 0);
        assert.ok(v < 0.5, `${meta.id} ${c.label}: ${v.toFixed(2)} mm³ of the box stands in the inside (along ${'xyz'[a]})`);
      }
    }
  }
});

test('size arrows: the inside is tight, a wall, floor or ceiling stands just past each of its faces', () => {
  for (const meta of BOX_STYLES) {
    for (const c of sizeCases(meta.id)) {
      const { min: lo, max: hi } = c.res.sizeBoxes!.inner;
      const band = edgeBand(c.input);
      const solid = solidOfParts(c.res.parts);
      for (let a = 0; a < 3; a++) {
        for (const side of [-1, 1] as const) {
          // An open tray has nothing over its inside.
          if (a === 2 && side === 1 && !meta.hasLid) continue;
          const l = [0, 1, 2].map((i) => lo[i]! + band[i]!);
          const h = [0, 1, 2].map((i) => hi[i]! - band[i]!);
          if (side < 0) [l[a], h[a]] = [lo[a]! - 0.6, lo[a]! - 0.05];
          else [l[a], h[a]] = [hi[a]! + 0.05, hi[a]! + 0.6];
          const share = volumeIn(solid, l, h) / ((h[0]! - l[0]!) * (h[1]! - l[1]!) * (h[2]! - l[2]!));
          // A sleeve's roof stands a sliding clearance (0.2–0.3 mm) over the tray's rim, so not all of the slab is solid.
          assert.ok(share > 0.4, `${meta.id} ${c.label}: 0.6 mm past the ${side < 0 ? '-' : '+'}${'xyz'[a]} face of the inside is only ${(share * 100).toFixed(0)} % solid`);
        }
      }
    }
  }
});

test('size arrows: the outside is the box itself, hinge knuckles and latches stand outside it', () => {
  for (const meta of BOX_STYLES) {
    for (const c of sizeCases(meta.id)) {
      const { min: lo, max: hi } = c.res.sizeBoxes!.outer;
      const solid = solidOfParts(c.res.parts);
      const bb = solid.boundingBox();
      for (let a = 0; a < 3; a++) {
        for (const side of [-1, 1] as const) {
          // The shell reaches each face of the outside size ...
          const l = [...lo], h = [...hi];
          if (side < 0) h[a] = lo[a]! + 0.05;
          else l[a] = hi[a]! - 0.05;
          assert.ok(volumeIn(solid, l, h) > 1e-3, `${meta.id} ${c.label}: the box does not reach the ${side < 0 ? '-' : '+'}${'xyz'[a]} face of its outside size`);
          // ... and nothing falls short of it.
          const past = side < 0 ? lo[a]! - bb.min[a] : bb.max[a] - hi[a]!;
          assert.ok(past > -0.05, `${meta.id} ${c.label}: the box stops ${(-past).toFixed(2)} mm short of the ${side < 0 ? '-' : '+'}${'xyz'[a]} face`);
        }
      }
      // The arrows no longer take in the hinge (behind, +Y) or the latch (in front, -Y).
      if (meta.isPip) {
        assert.ok(bb.max[1] - hi[1]! > 1, `${meta.id} ${c.label}: the hinge knuckles stand ${(bb.max[1] - hi[1]!).toFixed(2)} mm behind the box, outside its size`);
      }
      if (meta.hasLatchCount) {
        assert.ok(lo[1]! - bb.min[1] > 1, `${meta.id} ${c.label}: the latch stands ${(lo[1]! - bb.min[1]).toFixed(2)} mm in front of the box, outside its size`);
      }
    }
  }
});

// ---- Round five

test('drop-in lid: the lid rests on the walls, its lower part drops inside them, and the inside is the room under it', () => {
  for (const over of [{}, { height: 12 }, { length: 150, width: 100, height: 60, wall: 3.2 }, { fit: 'snug' as const }, { fit: 'loose' as const }]) {
    const input = baseInput('drop-lid', { pose: 'closed', ...over });
    const spec = resolveSpec(input);
    const res = buildBox(wasm, input);
    assert.equal(res.diagnostics.filter((d) => d.severity === 'error').length, 0);
    const body = meshBounds(res.parts.find((q) => q.role === 'body')!.vertProperties);
    const lid = meshBounds(res.parts.find((q) => q.role === 'lid')!.vertProperties);
    const wallTop = spec.floorT + spec.innerH + DROP_LID.drop;
    const near = (a: number, b: number) => Math.abs(a - b) < 0.02;
    assert.ok(near(body.maxZ, wallTop), `the walls rise past the inside by the lid's lower part (${body.maxZ} against ${wallTop})`);
    assert.ok(near(lid.maxZ, wallTop + DROP_LID.top) && near(lid.maxZ, spec.outerH), 'the lid plate lies on the walls, and its top is the top of the box');
    assert.ok(near(lid.minZ, spec.floorT + spec.innerH), `the lower part ends where the inside ends (${lid.minZ})`);
    assert.ok(near(lid.maxX - lid.minX, spec.outerL) && near(lid.maxY - lid.minY, spec.outerW), 'the lid is as big as the box: its edge rests on the walls, flush with them');
    assert.ok(near(body.maxX - body.minX, spec.outerL) && near(body.maxY - body.minY, spec.outerW), 'the walls are plain: nothing stands out of them');
    // The lower part is a solid step inside the walls, clear of them by the fit all round.
    const solid = solidOfParts(res.parts.filter((q) => q.role === 'lid'));
    const cx = (lid.minX + lid.maxX) / 2, cy = (lid.minY + lid.maxY) / 2;
    const zMid = wallTop - DROP_LID.drop / 2;
    const slab = (x0: number, x1: number, y0: number, y1: number) => volumeIn(solid, [x0, y0, zMid - 0.5], [x1, y1, zMid + 0.5]);
    assert.ok(slab(cx - 5, cx + 5, cy - 5, cy + 5) > 99, 'the lower part is solid');
    const gapX = spec.innerL / 2 - 0.1;
    assert.ok(slab(cx + gapX, cx + spec.outerL / 2, cy - 5, cy + 5) < 1e-3 && slab(cx - spec.outerL / 2, cx - gapX, cy - 5, cy + 5) < 1e-3, 'nothing of the lower part reaches the walls');
    assert.ok(slab(cx + spec.innerL / 2 - 1.2, cx + spec.innerL / 2 - 0.6, cy - 5, cy + 5) > 5.9, 'and it comes within a fit of them');
    // Lifted straight up until the lower part is out of the walls, and only then set aside.
    const tf = evaluateArticulation(res.articulation!, 0.36).get('lid')!;
    assert.ok(Math.abs(angleDegAroundX(tf.quaternion)) < 1e-6 && tf.position[2] > DROP_LID.drop, `the lid lifts clear (${tf.position[2].toFixed(2)} mm) before it tilts`);
  }
  // The scallop for a fingertip is cut in the front wall only, and never opens into the box.
  const res = buildBox(wasm, baseInput('drop-lid', { pose: 'closed' }));
  const spec = resolveSpec(baseInput('drop-lid'));
  const body = solidOfParts(res.parts.filter((q) => q.role === 'body'));
  const bb = body.boundingBox();
  const top = bb.max[2];
  const cx = (bb.min[0] + bb.max[0]) / 2;
  const wallSlab = (y0: number, y1: number) => volumeIn(body, [cx - 2, y0, top - 1], [cx + 2, y1, top]);
  assert.ok(wallSlab(bb.min[1], bb.min[1] + spec.wall) < 0.2 * 4 * spec.wall, 'the top of the front wall is cut away for a fingertip');
  assert.ok(wallSlab(bb.max[1] - spec.wall, bb.max[1]) > 0.98 * 4 * spec.wall, 'the back wall is whole');
  const whole = solidOfParts(res.parts);
  assert.ok(volumeIn(whole, [cx - 2, bb.min[1] + spec.wall + 0.6, top - 2.4], [cx + 2, bb.min[1] + spec.wall + 1.6, top - 0.1]) > 0.98 * 4 * 2.3, "behind the scallop stands the lid's lower part: the box stays shut");
});

test('sizes: a box said from the outside is the same box said from the inside, for every box type', () => {
  for (const meta of BOX_STYLES) {
    for (const over of [{}, { wall: meta.limits.maxWall }, { fit: 'snug' as const }, { length: meta.defaults.innerL + 23.5, width: meta.defaults.innerW + 11, height: meta.defaults.innerH + 7.5 }]) {
      const inside = resolveSpec(baseInput(meta.id, over));
      const outside = resolveSpec(baseInput(meta.id, { ...over, dimMode: 'outside', length: inside.outerL, width: inside.outerW, height: inside.outerH }));
      for (const k of ['innerL', 'innerW', 'innerH', 'outerL', 'outerW', 'outerH'] as const) {
        assert.ok(Math.abs(inside[k] - outside[k]) <= 0.011, `${meta.id} ${JSON.stringify(over)}: ${k} is ${inside[k]} said from the inside and ${outside[k]} said from the outside`);
      }
    }
  }
});

test('sizes: a hinged box says the inside height its two halves really leave, at their smallest and biggest', () => {
  for (const meta of BOX_STYLES.filter((m) => m.isPip)) {
    const least = meta.id === 'pip-rugged' ? 11 : 8;
    for (const [baseHeight, lidHeight] of [[least, least], [65, 55], [least, 55], [30, 12]] as const) {
      const input = baseInput(meta.id, { pose: 'closed', baseHeight, lidHeight });
      const spec = resolveSpec(input);
      assert.ok(Math.abs(spec.innerH - (baseHeight + lidHeight - 2 * spec.floorT)) < 0.011, `${meta.id} ${baseHeight}+${lidHeight}: the inside is said as ${spec.innerH}`);
      const res = buildBox(wasm, input);
      const { min, max } = res.sizeBoxes!.inner;
      assert.ok(Math.abs(max[2] - min[2] - res.innerDims[2]) < 0.011, `${meta.id} ${baseHeight}+${lidHeight}: the arrow spans ${(max[2] - min[2]).toFixed(2)}, the inside is said as ${res.innerDims[2]}`);
    }
  }
});

test('the hint that a box opens: only the lid moves, a little, along the way it opens, and comes back to closed', () => {
  for (const meta of BOX_STYLES.filter((m) => m.hasLid)) {
    const art = buildBox(wasm, baseInput(meta.id, { pose: 'closed' })).articulation!;
    const rest = evaluateLidHint(art, 0);
    for (const tf of rest.values()) {
      assert.ok(tf.position.every((v) => Math.abs(v) < 1e-9) && Math.abs(tf.quaternion[3] - 1) < 1e-12, `${meta.id}: at 0 the lid is closed`);
    }
    const full = evaluateLidHint(art, 1);
    assert.ok(full.has('lid') && !full.has('body'), `${meta.id}: the lid moves, the body does not`);
    const tf = full.get('lid')!;
    const lidJoint = art.joints.find((j) => j.groupId === 'lid')!;
    const first = [...lidJoint.tracks].sort((a, b) => a.start - b.start)[0]!;
    const deg = Math.abs((2 * Math.acos(Math.min(1, Math.abs(tf.quaternion[3]))) * 180) / Math.PI);
    if (first.angleDeg !== undefined) {
      assert.ok(deg > 3 && deg <= 6.001, `${meta.id}: the lid turns ${deg.toFixed(2)}° on its hinge`);
      const open = evaluateArticulation(art, 1).get('lid')!;
      assert.ok(Math.sign(tf.quaternion[0]) === Math.sign(open.quaternion[0]), `${meta.id}: and the way it opens`);
    } else {
      const moved = Math.hypot(tf.position[0], tf.position[1], tf.position[2]);
      assert.ok(deg < 1e-6 && moved > 1.5 && moved <= 3.001, `${meta.id}: the lid moves ${moved.toFixed(2)} mm and does not turn`);
      const dot = tf.position[0] * first.translate![0] + tf.position[1] * first.translate![1] + tf.position[2] * first.translate![2];
      assert.ok(dot > 0, `${meta.id}: and the way it opens`);
    }
    // What rides on the lid (a latch) goes with it, as it is in the closed box.
    for (const j of art.joints.filter((q) => q.parent === 'lid')) {
      assert.deepEqual(full.get(j.groupId), tf, `${meta.id}: the ${j.groupId} rides on the lid`);
    }
    assert.ok(evaluateLidHint(art, 0.5).get('lid')!.position.every((v, i) => Math.abs(v) <= Math.abs(tf.position[i]!) + 1e-9), `${meta.id}: half way is no further than the whole`);
  }
  const tray = buildBox(wasm, baseInput('open-top', { pose: 'closed' })).articulation;
  assert.ok(!tray || evaluateLidHint(tray, 1).size === 0 || tray.durationMs === 0, 'an open tray has nothing to hint with');
});

test("a lid element's reset: its settings go back to a new element's, what it says and its colors stay", () => {
  const fresh = makeLidItem('text');
  const item = makeLidItem('text', {
    text: 'SCREWS', font: 'bungee', color: '#ff0000', outlineColor: '#00ff00', plaqueColor: '#0000ff',
    textSize: 21, letterSpacing: 12, scale: 0.3, rotate: 45, offsetX: 9, offsetY: -7, outline: true, outlineWidth: 2.2, plaque: 'color',
  });
  const id = item.id;
  resetLidItemSettings(item);
  for (const k of ['textSize', 'letterSpacing', 'scale', 'rotate', 'offsetX', 'offsetY', 'outline', 'outlineWidth', 'plaque'] as const) {
    assert.equal(item[k], fresh[k], `${k} goes back`);
  }
  assert.deepEqual([item.text, item.font, item.color, item.outlineColor, item.plaqueColor, item.id, item.kind], ['SCREWS', 'bungee', '#ff0000', '#00ff00', '#0000ff', id, 'text'], 'the words, the font and the colors stay');
  const picture = makeLidItem('image', { fileName: 'cat.png', imageColours: 5, imageRemoveBg: false, scale: 0.2, rotate: 90 });
  resetLidItemSettings(picture);
  assert.deepEqual([picture.fileName, picture.imageColours, picture.imageRemoveBg, picture.scale, picture.rotate], ['cat.png', 5, false, fresh.scale, 0], 'a picture keeps its file and its tracing');
});

// ---- The Lid view: an element as a box, and back ----
const close = (got: number, want: number, tol: number, what: string) =>
  assert.ok(Math.abs(got - want) <= tol, `${what}: got ${got.toFixed(4)}, want ${want.toFixed(4)}`);
const roomyFace = { width: 120, height: 120 };
const decorFaceSizeOf = (style: BoxStyleId) => decorFaceSize(baseInput(style))!;
const square = (cx: number, cy: number, half = 1): Shapes => [[rectBoxRing(cx - half, cx + half, cy - half, cy + half)]];

test('Lid view: an element and its box map both ways, text and scaled kinds, turned and not', () => {
  for (const kind of ['text', 'symbol', 'svg', 'image'] as const) {
    for (const rotate of [0, 30, -135]) {
      const item = makeLidItem(kind, { textSize: 12, scale: 0.4, rotate, offsetX: 7.5, offsetY: -4.2 });
      const size = { w: 30, h: 10 };
      const box = boxOf(item, size);
      assert.deepEqual([box.cx, box.cy, box.w, box.h, box.rotation], [7.5, -4.2, 30, 10, rotate], `${kind} ${rotate}: the box is the element`);
      // A box left as it was gives the element back unchanged.
      const same = placementFrom(item, box, box, roomyFace);
      assert.deepEqual(same, { offsetX: 7.5, offsetY: -4.2, rotate, textSize: 12, scale: 0.4 }, `${kind} ${rotate}: unchanged`);
      // Moved, turned and made half as big again: the element takes it, and draws that box.
      const moved = { cx: 3.3, cy: 9.1, w: 45, h: 15, rotation: rotate + 45 };
      const p = placementFrom(item, box, moved, roomyFace);
      assert.deepEqual([p.offsetX, p.offsetY, p.rotate], [3.3, 9.1, rotate + 45], `${kind} ${rotate}: place and turn`);
      if (kind === 'text') assert.deepEqual([p.textSize, p.scale], [18, 0.4], 'text grows by its letter height');
      else assert.deepEqual([p.textSize, p.scale], [12, 0.6], `${kind} grows by its share of the lid`);
      const back = boxFrom(item, box, p);
      for (const k of ['cx', 'cy', 'w', 'h', 'rotation'] as const) close(back[k], moved[k], 1e-9, `${kind} ${rotate}: ${k} round trip`);
      // And the element it became has that box, built at its new size.
      const again = boxOf({ ...item, ...p }, { w: back.w, h: back.h });
      for (const k of ['cx', 'cy', 'w', 'h', 'rotation'] as const) close(again[k], moved[k], 1e-9, `${kind} ${rotate}: ${k} again`);
    }
  }
});

test('Lid view: a resize stops at the slider range, a move at the face, a turn on the slider steps', () => {
  const text = makeLidItem('text', { textSize: 30 });
  const tb = boxOf(text, { w: 60, h: 20 });
  const big = placementFrom(text, tb, { ...tb, w: 120, h: 40 }, roomyFace);
  assert.equal(big.textSize, TEXT_SIZE_RANGE.max);
  close(constrainBox(text, tb, { ...tb, w: 120, h: 40 }, roomyFace).w, (60 * TEXT_SIZE_RANGE.max) / 30, 1e-9, 'the box stops with it');
  assert.equal(placementFrom(text, tb, { ...tb, w: 0.5, h: 0.2 }, roomyFace).textSize, TEXT_SIZE_RANGE.min);
  const icon = makeLidItem('symbol', { scale: 0.9 });
  const ib = boxOf(icon, { w: 40, h: 40 });
  assert.equal(placementFrom(icon, ib, { ...ib, w: 400, h: 400 }, roomyFace).scale, ITEM_SCALE_RANGE.max);
  assert.equal(placementFrom(icon, ib, { ...ib, w: 1, h: 1 }, roomyFace).scale, ITEM_SCALE_RANGE.min);
  // The centre stays on the face, and inside what the position pad can show.
  const off = placementFrom(icon, ib, { ...ib, cx: 500, cy: -500 }, { width: 58, height: 38 });
  assert.deepEqual([off.offsetX, off.offsetY], [29, -19]);
  const wide = placementFrom(icon, ib, { ...ib, cx: 500 }, { width: 240, height: 200 });
  assert.equal(wide.offsetX, OFFSET_MAX);
  // A turn rests where the Rotate slider can rest.
  assert.equal(placementFrom(icon, ib, { ...ib, rotation: 37 }, roomyFace).rotate, 35);
  assert.equal(placementFrom(icon, ib, { ...ib, rotation: -178 }, roomyFace).rotate, -180);
});

test('Lid design: an icon, SVG or picture may be bigger than the lid; text keeps its range', () => {
  assert.equal(ITEM_SCALE_RANGE.max, 3);
  const small = { width: 40, height: 30 };
  for (const kind of ['symbol', 'svg', 'image'] as const) {
    const item = makeLidItem(kind, { scale: 0.5 });
    const box = boxOf(item, { w: 18, h: 18 });
    // A corner drag to four times the size: 2 (200 %), past the face, and the box follows it.
    const grown = { ...box, w: 72, h: 72 };
    const p = placementFrom(item, box, grown, small);
    assert.equal(p.scale, 2, `${kind}: grows past the face`);
    const kept = constrainBox(item, box, grown, small);
    close(kept.w, 72, 1e-9, `${kind}: the box is not held to the face`);
    // Scale 2 round-trips through its box and back.
    const two = makeLidItem(kind, { scale: 2 });
    const twoBox = boxOf(two, { w: 80, h: 60 });
    assert.equal(placementFrom(two, twoBox, twoBox, small).scale, 2, `${kind}: 2 stays 2`);
    const back = boxFrom(two, twoBox, placementFrom(two, twoBox, twoBox, small));
    close(back.w, 80, 1e-9, `${kind}: and draws the same box`);
  }
  // Only the centre is held to the face.
  const icon = makeLidItem('symbol', { scale: 2 });
  const ib = boxOf(icon, { w: 80, h: 80 });
  const out = constrainBox(icon, ib, { ...ib, cx: 300 }, small);
  assert.deepEqual([out.cx, out.w], [20, 80]);
  // A project saved with scale 2.4 loads as 2.4.
  const loaded = coerceSettings({ style: 'simple-lid', lidItems: [{ ...makeLidItem('svg'), scale: 2.4 }] });
  assert.equal(loaded.lidItems[0]?.scale, 2.4);
  assert.equal(coerceSettings({ style: 'simple-lid', lidItems: [{ ...makeLidItem('svg'), scale: 9 }] }).lidItems[0]?.scale, 3);
});

test('Lid view: the box drawn for each kind is the one the build places, within 0.05 mm', () => {
  const safeW = 58;
  const safeH = 38;
  // Stand-ins for what each kind is drawn from: letters (kept at their size, or shrunk when too
  // long), an icon in its unit box, a picture of two colours in register.
  const cases: [LidItem, Shapes[]][] = [
    [makeLidItem('text', { textSize: 10 }), [[[rectBoxRing(-20, 20, -3.5, 3.5)]]]],
    [makeLidItem('text', { textSize: 10 }), [[[rectBoxRing(-50, 50, -3.5, 3.5)]]]],
    [makeLidItem('symbol', { scale: 0.35 }), [[[rectBoxRing(-0.5, 0.5, -0.4, 0.5)]]]],
    [makeLidItem('svg', { scale: 0.5 }), [square(-0.2, 0.1, 0.25), square(0.3, -0.2, 0.15)]],
    [makeLidItem('image', { scale: 0.8 }), [square(0, 0, 0.5), square(0.2, 0.2, 0.1)]],
  ];
  for (const [item, groups] of cases) {
    for (const [rotate, dx, dy] of [[0, 0, 0], [30, 5, -3], [-120, -9, 6]] as const) {
      const it = { ...item, rotate, offsetX: dx, offsetY: dy };
      const built = place(groups, placeOptionsOf(it, safeW, safeH))!;
      const plain = place(groups, placeOptionsOf({ ...it, rotate: 0, offsetX: 0, offsetY: 0 }, safeW, safeH))!;
      const b = bboxOf(plain.groups.flat());
      const box = boxOf(it, { w: b.maxX - b.minX, h: b.maxY - b.minY });
      // The build's shapes, turned back round their centre: their bounds are the box.
      const r = (-rotate * Math.PI) / 180;
      const unturned = built.groups.flat().map((island) =>
        island.map((ring) => ring.map(([x, y]) => [(x - dx) * Math.cos(r) - (y - dy) * Math.sin(r), (x - dx) * Math.sin(r) + (y - dy) * Math.cos(r)] as [number, number])),
      );
      const u = bboxOf(unturned);
      close(u.maxX - u.minX, box.w, 0.05, `${it.kind} ${rotate}: width`);
      close(u.maxY - u.minY, box.h, 0.05, `${it.kind} ${rotate}: height`);
      close((u.minX + u.maxX) / 2, 0, 0.05, `${it.kind} ${rotate}: centred on its offset (x)`);
      close((u.minY + u.maxY) / 2, 0, 0.05, `${it.kind} ${rotate}: centred on its offset (y)`);
      // And every point the view draws (the plain shapes, turned and moved as the view does) is
      // the point the build placed.
      built.groups.forEach((g, gi) =>
        g.forEach((island, ii) =>
          island.forEach((ring, ri) =>
            ring.forEach(([x, y], pi) => {
              const [vx, vy] = toView(box, plain.groups[gi]![ii]![ri]![pi]!);
              close(vx, x, 1e-6, `${it.kind} ${rotate}: x`);
              close(vy, y, 1e-6, `${it.kind} ${rotate}: y`);
            }),
          ),
        ),
      );
    }
  }
});

test('Lid view: an element up and turned 30° sits up and turns anticlockwise, as on the closed box seen from the top', () => {
  // A red mark right of a green one, both one element turned 30° and moved up 5 mm, and a blue
  // mark on its own at the middle of the face.
  const item = makeLidItem('text', { rotate: 30, offsetX: 0, offsetY: 5 });
  const groups = [square(4, 0), square(-4, 0)];
  for (const meta of BOX_STYLES.filter((m) => m.decoratable && m.hasLid)) {
    const face = decorFaceSizeOf(meta.id);
    const placed = place(groups, placeOptionsOf(item, face.width, face.height))!;
    const decoration = {
      finish: 'inlay' as const,
      depth: 0.6,
      haloMm: 0,
      pattern: null,
      items: [
        { layers: [{ shapes: placed.groups[0]!, colour: '#ff0000', role: 'artwork' as const }, { shapes: placed.groups[1]!, colour: '#00ff00', role: 'artwork' as const }] },
        { layers: [{ shapes: square(0, 0), colour: '#0000ff', role: 'artwork' as const }] },
      ],
    };
    const closed = buildBox(wasm, baseInput(meta.id, { pose: 'closed', decoration }));
    const at = (colour: string) => {
      const part = closed.parts.find((p) => p.role === 'artwork' && p.color === colour);
      assert.ok(part, `${meta.id}: the ${colour} mark is built`);
      const b = meshBounds(part.vertProperties);
      return [b.cx, b.cy] as const;
    };
    const red = at('#ff0000');
    const green = at('#00ff00');
    const blue = at('#0000ff');
    // Seen from the top (the 3D view's Top: +x to the right, +y up the screen).
    const world = { dir: [red[0] - green[0], red[1] - green[1]], mid: [(red[0] + green[0]) / 2 - blue[0], (red[1] + green[1]) / 2 - blue[1]] };
    // On the Lid view: the element's box, and where it draws the two marks.
    const box = boxOf(item, { w: 10, h: 2 });
    const vr = toView(box, [4, 0]);
    const vg = toView(box, [-4, 0]);
    const view = { dir: [vr[0] - vg[0], vr[1] - vg[1]], mid: [(vr[0] + vg[0]) / 2, (vr[1] + vg[1]) / 2] };
    for (const i of [0, 1]) {
      close(world.dir[i]!, view.dir[i]!, 0.05, `${meta.id}: the turn, axis ${i}`);
      close(world.mid[i]!, view.mid[i]!, 0.05, `${meta.id}: the place, axis ${i}`);
    }
    assert.ok(world.mid[1]! > 4.9 && world.dir[1]! > 0, `${meta.id}: up is up, and the turn is anticlockwise`);
  }
});

test('Lid design: the build says where the lid face is in the closed box, and its axes', () => {
  for (const meta of BOX_STYLES.filter((m) => m.decoratable && m.hasLid)) {
    // A blue mark on the middle of the face, and one 10 mm along each of the artwork's axes.
    const decoration = {
      finish: 'inlay' as const,
      depth: 0.6,
      haloMm: 0,
      pattern: null,
      items: [
        { layers: [{ shapes: square(0, 0), colour: '#0000ff', role: 'artwork' as const }] },
        { layers: [{ shapes: square(10, 0), colour: '#ff0000', role: 'artwork' as const }] },
        { layers: [{ shapes: square(0, 10), colour: '#00ff00', role: 'artwork' as const }] },
      ],
    };
    const closed = buildBox(wasm, baseInput(meta.id, { pose: 'closed', decoration }));
    const frame = closed.lidFace;
    assert.ok(frame, `${meta.id}: the closed build says where the face is`);
    const at = (colour: string) => {
      const part = closed.parts.find((p) => p.role === 'artwork' && p.color === colour)!;
      const b = meshBounds(part.vertProperties);
      return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, b.minZ, b.maxZ] as const;
    };
    const blue = at('#0000ff');
    const red = at('#ff0000');
    const green = at('#00ff00');
    close(frame.origin[0], blue[0], 0.05, `${meta.id}: the face's middle, x`);
    close(frame.origin[1], blue[1], 0.05, `${meta.id}: the face's middle, y`);
    assert.ok(frame.origin[2] >= blue[2] - 0.05 && frame.origin[2] <= blue[3] + 0.05, `${meta.id}: the face's height is the mark's`);
    for (const i of [0, 1, 2]) {
      close(frame.origin[i]! + 10 * frame.ux[i]!, i < 2 ? red[i]! : frame.origin[2], 0.05, `${meta.id}: +x, axis ${i}`);
      close(frame.origin[i]! + 10 * frame.uy[i]!, i < 2 ? green[i]! : frame.origin[2], 0.05, `${meta.id}: +y, axis ${i}`);
    }
    assert.equal(buildBox(wasm, baseInput(meta.id, { pose: 'print' })).lidFace, null, `${meta.id}: no face frame on the plate`);
  }
});

test('Lid design: the face mapped onto the screen through the Top camera lands where the camera draws it', () => {
  const w = 1000;
  const h = 700;
  const camera = new THREE.PerspectiveCamera(35, w / h, 1, 5000);
  camera.up.set(0, 0, 1);
  const screen = (p: THREE.Vector3): [number, number] => {
    const q = p.clone().project(camera);
    return [((q.x + 1) / 2) * w, ((1 - q.y) / 2) * h];
  };
  const aim = (preset: 'top' | 'iso', target: THREE.Vector3, dist: number) => {
    presetPosition(preset, target, new THREE.Vector3(120, 80, 60), dist, camera.position);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  };
  const face = new THREE.Vector3(3, -4, 52);
  const pt = (x: number, y: number) => face.clone().add(new THREE.Vector3(x, y, 0));
  const viewAt = (x: number, y: number) =>
    faceScreenView([x, y], screen(pt(x, y)), screen(pt(x + 20, y)), screen(pt(x, y + 20)), 20);
  // From the top, centred on the face, panned away from it, and zoomed in, the view made at an
  // element draws it, and 15 mm round it (its handles), within 0.5 mm of where the camera shows it.
  // (The Top view keeps a few degrees of tilt, so far from the element it is less exact.)
  for (const [target, dist] of [[new THREE.Vector3(0, 0, 30), 400], [new THREE.Vector3(40, 25, 30), 400], [new THREE.Vector3(-10, 5, 30), 180]] as const) {
    aim('top', target, dist);
    for (const [ex, ey] of [[0, 0], [40, 28], [-35, -25]] as const) {
      const view = viewAt(ex, ey);
      assert.ok(view, 'from the top the face has a view');
      assert.ok(view.s > 0 && view.s < 20, 'px a millimetre is a sane number');
      for (const [dx, dy] of [[0, 0], [15, 0], [-15, 0], [0, 15], [0, -15], [10, -10]] as const) {
        const [x, y] = [ex + dx, ey + dy];
        const [sx, sy] = screen(pt(x, y));
        const off = Math.hypot(view.ox + view.s * x - sx, view.oy - view.s * y - sy) / view.s;
        assert.ok(off < 0.5, `(${x}, ${y}) at ${dist}: off by ${off.toFixed(3)} mm`);
      }
    }
  }
  // From the 3D angle the face is not square to the screen: no view, so no handles.
  aim('iso', new THREE.Vector3(0, 0, 30), 400);
  assert.equal(viewAt(0, 0), null);
  // Squashed or turned on the screen, it is refused too.
  assert.equal(faceScreenView([0, 0], [100, 100], [120, 100], [100, 70], 20), null, 'squashed');
  assert.equal(faceScreenView([0, 0], [100, 100], [119.9, 102], [102, 80.1], 20), null, 'turned');
  assert.deepEqual(faceScreenView([0, 0], [100, 100], [140, 100], [100, 60], 20), { s: 2, ox: 100, oy: 100 });
  // Made at (10, 5) mm: the face's middle is 20 px left of it and 10 px lower.
  assert.deepEqual(faceScreenView([10, 5], [100, 100], [140, 100], [100, 60], 20), { s: 2, ox: 80, oy: 110 });
});

// A drawing on white: a black ring whose inside is white and closed off from the edge (the gap
// between a shoulder, a helmet and an axe), and an orange block beside it.
function ringPicture(): RgbaImage {
  const W = 120;
  const H = 80;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const r = Math.hypot(x - 40, y - 40);
      const rgb = r <= 30 && r >= 18 ? [0, 0, 0] : x >= 82 && x < 110 && y >= 20 && y < 60 ? [255, 120, 0] : [255, 255, 255];
      data.set([rgb[0]!, rgb[1]!, rgb[2]!, 255], (y * W + x) * 4);
    }
  }
  return { data, width: W, height: H };
}
const isWhite = (rgb: readonly number[]) => rgb[0]! > 235 && rgb[1]! > 235 && rgb[2]! > 235;

test('a picture opens with a color for each filament it has, up to four', () => {
  assert.equal(openingColours(['#000000', '#ffffff', '#ff8000', '#8e9089']), 4);
  assert.equal(openingColours(['#000000', '#FFFFFF', '#ffffff']), 2, 'two shades on one filament are one color');
  assert.equal(openingColours(['#000000', '#ffffff', '#ff8000']), 3);
  assert.equal(openingColours(['#1', '#2', '#3', '#4', '#5', '#6']), 4, 'never more than an AMS holds');
  assert.equal(openingColours(['#000000']), 2, 'never under the fewest the editor offers');
});

test('the smallest traced feature follows the picture\'s real longest side on the lid', () => {
  assert.equal(pictureLongSideMm(50, 30, 1, 1), 30, 'a square picture is held by the short side');
  assert.equal(pictureLongSideMm(50, 30, 2, 1), 50, 'a wide picture on a wide lid takes the long side');
  assert.equal(pictureLongSideMm(50, 30, 2, 0.5), 25);
  assert.equal(pictureLongSideMm(50, 30, 0.5, 1), 30, 'a tall picture is as tall as the lid');
  assert.equal(pictureLongSideMm(50, 30, Number.NaN, 1), 30, 'a broken shape reads as square');
});

test('a picture is traced again only once its size has moved a good deal', () => {
  assert.equal(sizeAsksForTrace(30, 30), false);
  assert.equal(sizeAsksForTrace(30, 33), false, 'a tenth bigger changes nothing worth a trace');
  assert.equal(sizeAsksForTrace(30, 36), true, 'a fifth bigger has detail to gain');
  assert.equal(sizeAsksForTrace(30, 25), true, 'a good deal smaller holds detail too fine to print');
  assert.equal(sizeAsksForTrace(30, 27), false);
  assert.equal(sizeAsksForTrace(0, 30), false, 'a picture never traced for a size is left alone');
  assert.equal(sizeAsksForTrace(30, Number.NaN), false);
});

test('a point on the traced result is found again in the picture', () => {
  const frame = { cx: 60, cy: 40, side: 100, w: 120, h: 80 };
  const fit = { cx: 0.1, cy: -0.05, k: 1.25 };
  const view = pictureViewOf(frame, fit, 96);
  for (const [px, py] of [[60, 40], [0, 0], [119, 79], [33.5, 61.25]] as const) {
    // The pixel as the tracer writes it, then as the editor draws it.
    const rx = (px - frame.cx) / frame.side;
    const ry = -(py - frame.cy) / frame.side;
    const u = (rx - fit.cx) * fit.k * 96;
    const v = -(ry - fit.cy) * fit.k * 96;
    assert.ok(Math.abs(view.x + u * view.scale - px) < 1e-9 && Math.abs(view.y + v * view.scale - py) < 1e-9, `(${px}, ${py})`);
  }
});

test('a tap on a closed-off part marks it, takes it out, and brings it back', () => {
  const picture = ringPicture();
  const before = new Uint8ClampedArray(picture.data);
  const accent = [10, 20, 30] as const;
  const none = { removeBg: true, edits: [], crop: null };

  // The background remover takes the white round the drawing, never the white inside the ring.
  assert.ok(findColours(picture, true).some((c) => isWhite(c.rgb)), 'the closed-off white is still a color of the picture');

  const mark = pictureMarkAt(picture, none, 40, 40, accent);
  assert.ok(mark && mark.op === 'remove', 'a tap inside the ring marks a part to take out');
  assert.deepEqual(mark.edit, { op: 'remove', x: 40.5 / 120, y: 40.5 / 80 });
  // The marked box is the ring's inside, give or take its rim, and never the ring's outside.
  assert.ok(mark.box.x >= 18 && mark.box.x + mark.box.w <= 63 && mark.box.w >= 34, `box ${JSON.stringify(mark.box)}`);
  const at = (x: number, y: number) => [...mark.rgba.subarray(((y - mark.box.y) * mark.box.w + (x - mark.box.x)) * 4, ((y - mark.box.y) * mark.box.w + (x - mark.box.x)) * 4 + 4)];
  assert.deepEqual(at(40, 40), [10, 20, 30, 115], 'what would go wears the accent, see-through');
  assert.equal(at(mark.box.x, mark.box.y)[3], 0, 'the box\'s corner is outside the round part: clear');
  assert.deepEqual([...picture.data], [...before], 'marking changes nothing in the picture');

  // With the change kept, the white is gone from the picture's colors, and the same tap offers it back.
  const changed = { removeBg: true, edits: [mark.edit], crop: null };
  assert.ok(!findColours(picture, true, { edits: [mark.edit] }).some((c) => isWhite(c.rgb)), 'taken out, the white is no color of the picture');
  const back = pictureMarkAt(picture, changed, 40, 40, accent);
  assert.ok(back && back.op === 'restore', 'a tap on the empty spot marks a part to bring back');
  const o = ((40 - back.box.y) * back.box.w + (40 - back.box.x)) * 4;
  assert.deepEqual([...back.rgba.subarray(o, o + 4)], [255, 255, 255, 190], 'what would come back wears the picture\'s own color');

  // A tap on the ring itself marks the ring; on the background, or off the picture, nothing.
  const ring = pictureMarkAt(picture, none, 40, 16, accent);
  assert.ok(ring && ring.op === 'remove' && ring.box.w >= 58, 'the ring is one part');
  assert.equal(pictureMarkAt(picture, none, 2, 2, accent), null, 'the background does not come back');
  assert.equal(pictureMarkAt(picture, none, -1, 5, accent), null);
  assert.equal(pictureMarkAt(picture, none, 5, 80, accent), null);
  // Outside the crop there is nothing to mark.
  assert.equal(pictureMarkAt(picture, { ...none, crop: { x: 0.6, y: 0, w: 0.4, h: 1 } }, 40, 40, accent), null);
});

test('custom divider layout: builds valid watertight dividers and round-trips through serializeSettings', () => {
  const custom = splitSection(makeGrid(2, 1), 1, 'y');
  assert.equal(leaves(custom).length, 3, 'asymmetric 3-section layout');
  const out = buildBox(wasm, baseInput('open-top', { length: 90, width: 60, height: 24, dividerLayout: custom }));
  assert.ok(out.parts.length >= 1, 'builds open-top with custom layout');
  assert.equal(out.diagnostics.filter((d) => d.severity === 'error').length, 0, 'no errors for valid custom layout');

  // Round-trip through serializeSettings -> JSON -> coerceSettings (project save & undo snapshots)
  const saved = JSON.parse(JSON.stringify(serializeSettings({ ...defaultSettings('open-top'), dividerLayout: custom })));
  const restored = coerceSettings(saved);
  assert.ok(restored.dividerLayout, 'restored dividerLayout is present');
  assert.equal(leaves(restored.dividerLayout!).length, 3, 'restored layout keeps all 3 sections');

  // Back-to-back builds with different dividerLayout and same cols/rows must not hit stale baseCache
  const plain = buildBox(wasm, baseInput('open-top', { length: 90, width: 60, height: 24, cols: 1, rows: 1, dividerLayout: null }));
  const custom2 = buildBox(wasm, baseInput('open-top', { length: 90, width: 60, height: 24, cols: 1, rows: 1, dividerLayout: custom }));
  assert.notEqual(
    plain.parts[0]!.triVerts.length,
    custom2.parts[0]!.triVerts.length,
    'changing dividerLayout invalidates baseBoxKey cache and rebuilds geometry',
  );

  // Undersized box produces an error diagnostic
  const tiny = buildBox(wasm, baseInput('open-top', { length: 24, width: 22, height: 15, dividerLayout: makeGrid(4, 4) }));
  assert.ok(tiny.diagnostics.some((d) => d.severity === 'error'), 'reports error when custom sections cannot fit');
});

test('slide sleeves: the sliding gap and the click bump stay as the printed boxes had them', () => {
  // A tester's Slide Sleeve printed at these numbers slides and clicks well. The Pocket Sleeve with
  // the same 0.45 mm bite in its shorter, stiffer walls printed too hard to open: it slides at 0.3
  // and bites 0.25, and the fit moves its bump by half a step. Measured from the meshes.
  const want: Record<string, Record<string, { gap: number; bite: number }>> = {
    standard: { 'slide-body-squared': { gap: 0.2, bite: 0.45 }, 'slide-body-round': { gap: 0.3, bite: 0.25 } },
    loose: { 'slide-body-squared': { gap: 0.4, bite: 0.25 }, 'slide-body-round': { gap: 0.5, bite: 0.15 } },
    snug: { 'slide-body-squared': { gap: 0.14, bite: 0.51 }, 'slide-body-round': { gap: 0.18, bite: 0.27 } },
  };
  for (const id of ['slide-body-squared', 'slide-body-round'] as BoxStyleId[]) {
    for (const fit of ['standard', 'loose', 'snug'] as const) {
      const res = buildBox(wasm, baseInput(id, { fit, pose: 'closed' }));
      const tray = res.parts.find((p) => p.id === 'body')!;
      const sleeve = res.parts.find((p) => p.id === 'lid')!;
      const sleeveMinX = meshBounds(sleeve.vertProperties).minX;
      // Past the sleeve's mouth the tray's widest point is the tip of a click bump.
      const V = tray.vertProperties;
      let tip = [0, 0, 0];
      for (let i = 0; i < V.length; i += 3) {
        if (V[i]! > sleeveMinX + 0.5 && V[i + 1]! > tip[1]!) tip = [V[i]!, V[i + 1]!, V[i + 2]!];
      }
      // 5 mm further in, past the bump and its pocket: the tray's wall, then the sleeve's.
      const firstY = (part: typeof tray, from: number) => {
        for (let y = from; y < from + 2; y += 0.005) if (insideMesh(part, [tip[0]! + 5, y, tip[2]!])) return y;
        return NaN;
      };
      let trayWall = tip[1]!;
      for (let y = tip[1]!; y > 0; y -= 0.005) {
        if (insideMesh(tray, [tip[0]! + 5, y, tip[2]!])) { trayWall = y; break; }
      }
      const sleeveWall = firstY(sleeve, trayWall);
      const gap = sleeveWall - trayWall;
      const bite = tip[1]! - sleeveWall;
      const w = want[fit]![id]!;
      assert.ok(Math.abs(gap - w.gap) < 0.02, `${id} ${fit}: the tray slides ${gap.toFixed(3)} mm from the sleeve wall, wanted ${w.gap}`);
      assert.ok(Math.abs(bite - w.bite) < 0.02, `${id} ${fit}: the click bump bites ${bite.toFixed(3)} mm into the sleeve wall, wanted ${w.bite}`);
    }
  }
});

/** How many faces of a part a vertical line at (x, y) passes through. Unlike a ray's parity, this
 *  sees a sheet of no thickness: its two faces count two, where parity cancels them out. */
/** Heights where a vertical line at (x, y) crosses the part's faces, low to high. */
function crossingHeights(part: { vertProperties: Float32Array; triVerts: Uint32Array }, x: number, y: number): number[] {
  const V = part.vertProperties;
  const T = part.triVerts;
  const zs: number[] = [];
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t]! * 3, b = T[t + 1]! * 3, c = T[t + 2]! * 3;
    const d = (V[b]! - V[a]!) * (V[c + 1]! - V[a + 1]!) - (V[c]! - V[a]!) * (V[b + 1]! - V[a + 1]!);
    if (Math.abs(d) < 1e-12) continue;
    const s = ((x - V[a]!) * (V[c + 1]! - V[a + 1]!) - (V[c]! - V[a]!) * (y - V[a + 1]!)) / d;
    const u = ((V[b]! - V[a]!) * (y - V[a + 1]!) - (x - V[a]!) * (V[b + 1]! - V[a + 1]!)) / d;
    if (s >= 0 && u >= 0 && s + u <= 1) zs.push(V[a + 2]! + s * (V[b + 2]! - V[a + 2]!) + u * (V[c + 2]! - V[a + 2]!));
  }
  return zs.sort((p, q) => p - q);
}

function facesCrossed(part: { vertProperties: Float32Array; triVerts: Uint32Array }, x: number, y: number): number {
  const V = part.vertProperties;
  const T = part.triVerts;
  let n = 0;
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t]! * 3, b = T[t + 1]! * 3, c = T[t + 2]! * 3;
    const d = (V[b]! - V[a]!) * (V[c + 1]! - V[a + 1]!) - (V[c]! - V[a]!) * (V[b + 1]! - V[a + 1]!);
    if (Math.abs(d) < 1e-12) continue;
    const s = ((x - V[a]!) * (V[c + 1]! - V[a + 1]!) - (V[c]! - V[a]!) * (y - V[a + 1]!)) / d;
    const u = ((V[b]! - V[a]!) * (y - V[a + 1]!) - (x - V[a]!) * (V[b + 1]! - V[a + 1]!)) / d;
    if (s >= 0 && u >= 0 && s + u <= 1) n++;
  }
  return n;
}

test('every piece is one solid: no face left between two stacked bands of it', () => {
  // A band extruded at a height such as 0.35 on a loft (whose mesh holds float32) sat nanometres
  // off it; the union kept both as touching shells and the slicer drew the face between them
  // across the Slim Slide's cap. Two crossings at one height on a vertical line is that face.
  for (const meta of BOX_STYLES) {
    const res = buildBox(wasm, baseInput(meta.id));
    for (const p of res.parts) {
      const b = meshBounds(p.vertProperties);
      let hit = '';
      for (let i = 1; i < 30 && !hit; i++) {
        for (let j = 1; j < 15 && !hit; j++) {
          const x = b.minX + ((b.maxX - b.minX) * i) / 30 + 0.0137;
          const y = b.minY + ((b.maxY - b.minY) * j) / 15 + 0.0291;
          const z = crossingHeights(p, x, y);
          for (let k = 1; k < z.length; k++) if (z[k]! - z[k - 1]! < 1e-4) hit = `${x.toFixed(1)}, ${y.toFixed(1)} at z ${z[k]!.toFixed(2)}`;
        }
      }
      assert.equal(hit, '', `${meta.id} ${p.id}: a face inside the piece`);
    }
  }
});

test('slide sleeves: shut, the tray stands clear of the sleeve, and the Pocket Sleeve lips still hold it in', () => {
  // The Pocket Sleeve's lips under the tray were steeper than the tray's 45° bottom edge and stood
  // up to 0.55 mm inside it along the whole box: a printed one could not be opened. Its hollow is
  // cut in two pieces; cut to the same height they once landed a rounding error apart and left a
  // sheet of no thickness across the hollow, which a slicer drew as a slanted lid.
  for (const id of ['slide-body-round', 'slide-body-squared'] as BoxStyleId[]) {
    for (const fit of ['standard', 'loose', 'snug'] as const) {
      for (const size of [{}, { length: 110, width: 70, height: 28, wall: 1.6 }, { length: 40, width: 25, height: 8, wall: 2.8 }]) {
        const label = `${id} ${fit} ${JSON.stringify(size)}`;
        const res = buildBox(wasm, baseInput(id, { fit, pose: 'closed', ...size }));
        const tray = solidOfParts([res.parts.find((p) => p.id === 'body')!]);
        const sleeve = solidOfParts([res.parts.find((p) => p.id === 'lid')!]);
        const both = tray.intersect(sleeve);
        const overlap = both.volume() as number;
        both.delete();
        assert.ok(overlap < 0.05, `${label}: the tray stands ${overlap.toFixed(2)} mm³ inside the sleeve`);
        if (id === 'slide-body-round') {
          // The tray's full width, above its bottom edge and below the click bumps, then the lip:
          // solid 0.7–0.8 mm inside that width, 0.2–0.4 mm off the table, along the middle.
          const tb = tray.boundingBox();
          const sb = sleeve.boundingBox();
          const z0 = tb.min[2];
          const band = tray.intersect(cubeOf([sb.min[0] + 2, tb.min[1] - 1, z0 + 2.5], [sb.max[0] - 4, tb.max[1] + 1, z0 + 3]));
          const half = band.boundingBox().max[1] as number;
          band.delete();
          const xm = (sb.min[0] + sb.max[0]) / 2;
          // Down through the middle of the hollow: the roof's two faces, and nothing else.
          const crossed = facesCrossed(res.parts.find((p) => p.id === 'lid')!, xm + 0.137, (sb.min[1] + sb.max[1]) / 2 + 0.291);
          assert.equal(crossed, 2, `${label}: a line down the middle of the sleeve crosses ${crossed} faces, not just the roof`);
          const lip = volumeIn(sleeve, [xm - 8, half - 0.8, z0 + 0.2], [xm + 8, half - 0.7, z0 + 0.4]);
          assert.ok(lip > 0.95 * 16 * 0.1 * 0.2, `${label}: the lip under the tray does not reach 0.8 mm under it (${lip.toFixed(3)} mm³)`);
        }
        tray.delete();
        sleeve.delete();
      }
    }
  }
});

test('rugged latch: pressed shut it flips open, pulled open by the lid it holds, and it has a tab to pull', () => {
  for (const fit of ['standard', 'loose', 'snug'] as const) {
    for (const over of [{}, { baseHeight: 11, lidHeight: 11 }, { baseHeight: 36, lidHeight: 14, length: 120 }] as Partial<BoxBuildInput>[]) {
      const label = `${fit} ${JSON.stringify(over)}`;
      const res = buildBox(wasm, baseInput('pip-rugged', { ...over, fit, latchCount: '1', pose: 'closed' }));
      const body = solidOfParts(res.parts.filter((p) => p.id === 'body'));
      const latchPart = res.parts.find((p) => p.id === 'latch')!;
      const latch = solidOfParts([latchPart]);
      const pivot = res.articulation!.joints.find((j) => j.groupId === 'latch')!.pivot;
      // The catch pin: all the base has between the lugs, straight under the latch's pivot.
      const pinBox = body.intersect(cubeOf([-1, pivot[1] - 3, 0], [1, pivot[1] + 3, pivot[2] - 3])).boundingBox();
      const pinR = (pinBox.max[2] - pinBox.min[2]) / 2;
      const pinZ = (pinBox.max[2] + pinBox.min[2]) / 2;
      assert.ok(Math.abs(pinR - 1.5) < 0.01 && Math.abs((pinBox.max[1] + pinBox.min[1]) / 2 - pivot[1]) < 0.01, `${label}: the catch pin is found under the pivot`);
      // Does the latch, swung out about its pivot by up to maxDeg, ever reach `d` deep into the pin,
      // the pin standing `drop` lower in the jaw than where the box was drawn shut?
      const touches = (d: number, drop: number, maxDeg: number) => {
        const pin = wasm.Manifold.cylinder(10, pinR - d, pinR - d, 48, true).rotate([0, 90, 0]).translate([0, pivot[1], pinZ - drop]);
        let hit = false;
        for (let deg = 0; deg <= maxDeg && !hit; deg += 0.5) {
          const swung = latch.translate([-pivot[0], -pivot[1], -pivot[2]]).rotate([-deg, 0, 0]).translate([pivot[0], pivot[1], pivot[2]]);
          const common = swung.intersect(pin);
          hit = common.volume() > 1e-6;
          common.delete();
          swung.delete();
        }
        pin.delete();
        return hit;
      };
      const deepest = (yes: (v: number) => boolean) => {
        let lo = 0, hi = 1.2;
        for (let i = 0; i < 9; i++) {
          const mid = (lo + hi) / 2;
          if (yes(mid)) lo = mid;
          else hi = mid;
        }
        return lo;
      };
      // The jaw is wider than the pin: shut, the pin drops this far before it rests on the jaw's floor.
      const jawPlay = deepest((v) => !touches(0, v, 0));
      assert.ok(jawPlay >= 0.08, `${label}: the jaw leaves the pin ${jawPlay.toFixed(3)} mm of play`);
      // Pressed shut, the pin sits in the middle of the jaw. The hook may stand in its way only by
      // less than the pivot's play (0.32 mm and up), so the latch lifts over it and flips open.
      const seated = touches(0, 0, 25) ? deepest((d) => touches(d, 0, 25)) : 0;
      assert.ok(seated <= 0.15, `${label}: pressed shut, the hook stands ${seated.toFixed(3)} mm in the pin's way`);
      // Pulled up by the lid, the pin rests on the jaw's floor and the pivot's play is taken up: the
      // hook stands well in its way, so the box stays shut until the lid is pressed down.
      const pulled = deepest((d) => touches(d, jawPlay - 0.01, 25));
      assert.ok(pulled >= 0.15, `${label}: pulled up by the lid, the hook stands only ${pulled.toFixed(3)} mm in the pin's way`);
      latch.delete();
      body.delete();
      const tipZ = meshBounds(latchPart.vertProperties).minZ;
      assert.ok(tipZ >= 0.3, `${label}: the tab clears the table (${tipZ.toFixed(2)} mm)`);
      assert.ok(pinZ - pinR - tipZ >= 2.9, `${label}: the tab reaches ${(pinZ - pinR - tipZ).toFixed(2)} mm past the catch pin`);
    }
  }
});

console.log(`\nAll ${passed} box geometry tests passed!`);
