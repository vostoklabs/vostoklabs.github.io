import { carveSphere, csOf, triangulate, withScope, type Keep } from '@vostok/manifold';
import { markExport, markSeed } from '@vostok/watermark';
import { resolveSpec } from './spec';
import type {
  ArticulationGroupId,
  BoxArticulation,
  BoxBuildInput,
  BoxBuildOutput,
  BoxDiagnostic,
  BoxPartMesh,
  DecoratableFace,
} from './types';
import { carveDepthOf, extrudeZ, manifoldToBuffers, rectBoxRing } from './primitives';
import { decorateLid } from './decorate';
import type { BuilderResult } from './builders/common';
import { buildOpenTop } from './builders/openTop';
import { buildSimpleLid } from './builders/simpleLid';
import { buildSlideLidEdc } from './builders/slideLidEdc';
import { buildSlideLidRail } from './builders/slideLidRail';
import { buildSlideBodyRound } from './builders/slideBodyRound';
import { buildSlideBodySquared } from './builders/slideBodySquared';
import { buildDropLid } from './builders/dropLid';
import { buildPipRugged } from './builders/pipRugged';
import { buildPipRuggedVolume } from './builders/pipRuggedVolume';
import { buildPipClean } from './builders/pipClean';

function runBuilder(wasm: any, keep: Keep, input: BoxBuildInput) {
  const spec = resolveSpec(input);
  let built: BuilderResult;
  switch (spec.style) {
    case 'open-top':
      built = buildOpenTop(wasm, keep, spec);
      break;
    case 'simple-lid':
      built = buildSimpleLid(wasm, keep, spec);
      break;
    case 'drop-lid':
      built = buildDropLid(wasm, keep, spec);
      break;
    case 'slide-lid-edc':
      built = buildSlideLidEdc(wasm, keep, spec);
      break;
    case 'slide-lid-rail':
      built = buildSlideLidRail(wasm, keep, spec);
      break;
    case 'slide-body-round':
      built = buildSlideBodyRound(wasm, keep, spec);
      break;
    case 'slide-body-squared':
      built = buildSlideBodySquared(wasm, keep, spec);
      break;
    case 'pip-rugged':
      built = buildPipRugged(wasm, keep, spec);
      break;
    case 'pip-rugged-volume':
      built = buildPipRuggedVolume(wasm, keep, spec);
      break;
    case 'pip-clean':
      built = buildPipClean(wasm, keep, spec);
      break;
  }
  return { spec, built };
}

interface PositionedSolid {
  id: string;
  name: string;
  role: BoxPartMesh['role'];
  color: string;
  solid: any;
  plate: number;
  groupId: ArticulationGroupId;
}

function solidBounds(solid: any) {
  const b = solid.boundingBox();
  return {
    minX: b.min[0] as number,
    minY: b.min[1] as number,
    minZ: b.min[2] as number,
    maxX: b.max[0] as number,
    maxY: b.max[1] as number,
    maxZ: b.max[2] as number,
  };
}

function unionBBox(solids: any[]) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const s of solids) {
    if (!s || s.isEmpty()) continue;
    const b = solidBounds(s);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.minZ < minZ) minZ = b.minZ;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
    if (b.maxZ > maxZ) maxZ = b.maxZ;
  }
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

/** The seed the mark is drawn from: the app's own, and the build's when it sets one. */
const MARK_SEED = ['vostok-box-v1', markSeed()].filter(Boolean).join('|');

interface CachedBaseBox {
  key: string;
  wasm: any;
  spec: ReturnType<typeof resolveSpec>;
  built: BuilderResult;
  /** Independent Manifold handles owned by the cache (freed when the key changes). */
  solids: any[];
}

/** Current `withScope`'s `keep`, dynamically delegated by cached `toClosed`/`toOpen` closures. */
let activeKeep: Keep | null = null;
const delegatingKeep: Keep = ((m: any) => (activeKeep ? activeKeep(m) : m)) as Keep;
let baseCache: CachedBaseBox | null = null;

function baseBoxKey(input: BoxBuildInput): string {
  return JSON.stringify([
    input.style,
    input.dimMode,
    input.length,
    input.width,
    input.height,
    input.baseHeight,
    input.lidHeight,
    input.wall,
    input.cornerRadius,
    input.fit,
    input.cols,
    input.rows,
    input.dividerLayout ?? null,
    input.dividerHeightRatio,
    input.floorScoop,
    input.grips,
    input.tread,
    input.badgeRecess,
    input.latchCount,
  ]);
}

function getBaseBox(wasm: any, input: BoxBuildInput): { spec: ReturnType<typeof resolveSpec>; built: BuilderResult } {
  const key = baseBoxKey(input);
  if (baseCache && baseCache.key === key && baseCache.wasm === wasm) {
    return { spec: baseCache.spec, built: baseCache.built };
  }
  if (baseCache) {
    for (const s of baseCache.solids) {
      try {
        s?.delete?.();
      } catch {
        /* already deleted */
      }
    }
    baseCache = null;
  }

  let builtResult!: { spec: ReturnType<typeof resolveSpec>; built: BuilderResult };
  const ownedSolids: any[] = [];
  withScope((innerKeep) => {
    const prevKeep = activeKeep;
    activeKeep = innerKeep;
    try {
      builtResult = runBuilder(wasm, delegatingKeep, input);
      // Clone each final part solid outside `innerKeep` so it survives scope exit cleanly.
      for (const part of builtResult.built.parts) {
        const persisted = part.solid.translate([0, 0, 0]);
        part.solid = persisted;
        ownedSolids.push(persisted);
      }
    } finally {
      activeKeep = prevKeep;
    }
  });

  baseCache = { key, wasm, spec: builtResult.spec, built: builtResult.built, solids: ownedSolids };
  return builtResult;
}

/**
 * Pure, leak-free top-level box geometry builder.
 * Runs identically inside the browser Web Worker and Node CI tests.
 */
export function buildBox(wasm: any, input: BoxBuildInput): BoxBuildOutput {
  const { spec, built } = getBaseBox(wasm, input);
  return withScope((keep) => {
    const prevKeep = activeKeep;
    activeKeep = keep;
    try {
    const diagnostics: BoxDiagnostic[] = [...spec.diagnostics];

    const roleColor = (role: 'body' | 'lid' | 'latch') => {
      if (role === 'body') return input.bodyColor;
      if (role === 'lid') return input.lidColor;
      return input.latchColor;
    };

    // 1. Apply lid decoration (patterns + artwork) in print pose (Z = 0)
    const items: PositionedSolid[] = [];
    for (const part of built.parts) {
      if (
        built.decorFace &&
        part.id === built.decorFace.targetPart &&
        input.decoration
      ) {
        const dec = decorateLid(
          wasm,
          keep,
          part.solid,
          roleColor(part.role),
          built.decorFace,
          input.decoration,
        );
        items.push({
          id: part.id,
          name: part.name,
          role: part.role,
          color: roleColor(part.role),
          solid: dec.lidSolid,
          plate: 0,
          groupId: part.id,
        });
        for (const extra of dec.extraParts) {
          items.push({
            id: extra.id,
            name: extra.name,
            role: extra.role,
            color: extra.color,
            solid: extra.solid,
            plate: 0,
            groupId: part.id,
          });
        }
      } else {
        items.push({
          id: part.id,
          name: part.name,
          role: part.role,
          color: roleColor(part.role),
          solid: part.solid,
          plate: 0,
          groupId: part.id,
        });
      }
    }

    // 1b. The pattern on the bottom too: laid on the middle of the face the body stands on, kept
    //     1.5 mm in from its edge, and off anything narrower than 2 mm (a band outside a tread
    //     ring). As deep as the lid's, so one Layers plane shows both.
    const under = input.decoration?.bottom;
    const bodyItem = items.find((i) => i.id === 'body' && i.role === 'body');
    if (under && under.shapes.length && built.decorFace && bodyItem) {
      const bed = keep(bodyItem.solid.slice(0.02));
      let mask = keep(keep(bed.offset(-2.5, 'Round', 2, 12)).offset(1.0, 'Round', 2, 12));
      const fromX = built.bottomPatternFromX;
      if (fromX !== undefined && !mask.isEmpty()) {
        const lo = mask.bounds();
        const plain = keep(csOf(wasm, [rectBoxRing(lo.min[0] - 1, fromX, lo.min[1] - 1, lo.max[1] + 1)], 'Positive'));
        mask = keep(mask.subtract(plain));
      }
      if (!mask.isEmpty()) {
        const b = mask.bounds();
        const face: DecoratableFace = {
          targetPart: 'body',
          width: b.max[0] - b.min[0],
          height: b.max[1] - b.min[1],
          centerX: (b.min[0] + b.max[0]) / 2,
          centerY: (b.min[1] + b.max[1]) / 2,
          z: 0,
          bedFacing: true,
          cornerStyle: 'round',
          cornerSize: 1,
          maxDepth: built.decorFace.maxDepth,
          mirrorYForPrint: true,
        };
        const dec = decorateLid(
          wasm,
          keep,
          bodyItem.solid,
          bodyItem.color,
          face,
          { finish: under.finish, depth: input.decoration!.depth, pattern: under, items: [], haloMm: 0 },
          { mask, where: 'Bottom' },
        );
        bodyItem.solid = dec.lidSolid;
        for (const extra of dec.extraParts) {
          items.push({ id: extra.id, name: extra.name, role: extra.role, color: extra.color, solid: extra.solid, plate: 0, groupId: 'body' });
        }
      }
    }

    // 3. Measure print-pose footprint & check fit on the selected build plate
    const printBox = unionBBox(items.map((i) => i.solid));
    const printW = Math.max(0, printBox.maxX - printBox.minX);
    const printD = Math.max(0, printBox.maxY - printBox.minY);
    const margin = 8; // keep 4 mm clear of each plate edge
    const maxPlateW = Math.max(40, input.plateWidth - margin);
    const maxPlateD = Math.max(40, input.plateDepth - margin);

    const fitsOnePlate =
      (printW <= maxPlateW && printD <= maxPlateD) ||
      (printD <= maxPlateW && printW <= maxPlateD);

    let plateCount = 1;
    if (!fitsOnePlate) {
      // For multi-part non-PIP boxes (body + separate lid/sleeve), split across 2 plates if each fits individually!
      const canSplit = !spec.meta.isPip && built.parts.length >= 2;
      if (canSplit) {
        const bodySolids = items.filter((i) => i.groupId === 'body').map((i) => i.solid);
        const lidSolids = items.filter((i) => i.groupId === 'lid').map((i) => i.solid);
        const bb = unionBBox(bodySolids);
        const lb = unionBBox(lidSolids);
        const bFits =
          (bb.maxX - bb.minX <= maxPlateW && bb.maxY - bb.minY <= maxPlateD) ||
          (bb.maxY - bb.minY <= maxPlateW && bb.maxX - bb.minX <= maxPlateD);
        const lFits =
          (lb.maxX - lb.minX <= maxPlateW && lb.maxY - lb.minY <= maxPlateD) ||
          (lb.maxY - lb.minY <= maxPlateW && lb.maxX - lb.minX <= maxPlateD);

        if (bFits && lFits) {
          plateCount = 2;
          for (const item of items) {
            if (item.groupId === 'lid') item.plate = 1;
          }
          diagnostics.push({
            severity: 'info',
            message: `Spread across 2 build plates (${Math.round(printW)} × ${Math.round(printD)} mm combined exceeds one plate).`,
          });
        } else {
          diagnostics.push({
            severity: 'error',
            message: `Too big for the plate: ${Math.round(printW)} × ${Math.round(printD)} mm on a ${Math.round(input.plateWidth)} × ${Math.round(input.plateDepth)} mm plate.`,
            fix: 'Make the box smaller or choose a larger printer plate.',
            oversize: true,
          });
        }
      } else {
        diagnostics.push({
          severity: 'error',
          message: `Too big for the plate: ${Math.round(printW)} × ${Math.round(printD)} mm on a ${Math.round(input.plateWidth)} × ${Math.round(input.plateDepth)} mm plate.`,
          fix: 'Make the box smaller or choose a larger printer plate.',
          oversize: true,
        });
      }
    }

    // 3b. Colour by height: one plane across the plate, at the carve depth. Laid-in pieces keep
    // their own colour.
    if (input.colorLayers) {
      const top = carveDepthOf(built.decorFace?.maxDepth ?? 0.6, input.decoration?.depth);
      const banded: PositionedSolid[] = [];
      for (const item of items) {
        if (item.role === 'pattern' || item.role === 'artwork') {
          banded.push(item);
          continue;
        }
        const first = keep(item.solid.trimByPlane([0, 0, -1], -top));
        const rest = keep(item.solid.trimByPlane([0, 0, 1], top));
        if (!first.isEmpty()) {
          banded.push({ ...item, id: `${item.id}-first`, name: `${item.name}, first layers`, color: input.colorLayers.color, solid: first });
        }
        if (!rest.isEmpty()) banded.push({ ...item, solid: rest });
      }
      items.splice(0, items.length, ...banded);
    }

    // 3c. Asked for, a flat lid lies face up on the plate: what is carved then prints as open
    //     grooves under the nozzle, not as bridges over its first layers. What is laid into it
    //     turns with it. A lid coloured by height stays on its face, which is its first layers.
    //     It turns half round its long axis, the way it turns to close the box, and lands on its
    //     own footprint.
    const lidFaceUp = input.pose === 'print' && input.lidFaceUp === true && spec.meta.hasFaceUpLid && !input.colorLayers;
    if (lidFaceUp) {
      const lidItems = items.filter((i) => i.groupId === 'lid');
      const lb = unionBBox(lidItems.map((i) => i.solid));
      for (const item of lidItems) {
        item.solid = keep(keep(item.solid.rotate([180, 0, 0])).translate([0, lb.minY + lb.maxY, lb.minZ + lb.maxZ]));
      }
    }

    // 4. Apply requested display/export pose
    const forExport = input.forExport === true;
    const partLookup = new Map(built.parts.map((p) => [p.id, p]));
    // Three points of the lid's face (its middle, and 10 mm along the artwork's +x and +y), carried
    // as the lid is into the closed box: where the face is, measured rather than worked out.
    let faceMarks: [number, number, number][] | null = null;
    const face = built.decorFace;
    const faceOwner = face ? partLookup.get(face.targetPart) : undefined;
    if (input.pose === 'closed' && face && faceOwner) {
      const signY = face.mirrorYForPrint ? -1 : 1;
      faceMarks = ([[0, 0], [10, 0], [0, 10]] as const).map(([x, y]) => {
        const px = face.centerX + x;
        const py = face.centerY + signY * y;
        const mark = extrudeZ(wasm, keep, rectBoxRing(px - 0.05, px + 0.05, py - 0.05, py + 0.05), face.z - 0.05, face.z + 0.05);
        const b = solidBounds(faceOwner.toClosed(mark));
        return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2];
      });
    }
    if (input.pose === 'closed' || input.pose === 'open') {
      for (const item of items) {
        const owner = partLookup.get(item.groupId);
        if (!owner) continue;
        item.solid = input.pose === 'closed' ? owner.toClosed(item.solid) : owner.toOpen(item.solid);
        // Posed preview shows everything together on plate 0
        item.plate = 0;
      }
    } else if (plateCount === 2 && forExport) {
      // Center each plate's solids independently around (0, 0) for multi-plate 3MF export
      for (const pIdx of [0, 1]) {
        const group = items.filter((i) => i.plate === pIdx);
        if (!group.length) continue;
        const gb = unionBBox(group.map((g) => g.solid));
        const dx = -(gb.minX + gb.maxX) / 2;
        const dy = -(gb.minY + gb.maxY) / 2;
        for (const g of group) {
          g.solid = keep(g.solid.translate([dx, dy, -gb.minZ]));
        }
      }
    }

    // 5. Center scene cleanly on (0, 0) with Z resting on the bed (minZ = 0)
    let articulation: BoxArticulation | null = null;
    let sizeBoxes: BoxBuildOutput['sizeBoxes'] = null;
    let lidFace: BoxBuildOutput['lidFace'] = null;
    if (input.pose !== 'print' || plateCount === 1 || !forExport) {
      const allBox = unionBBox(items.map((i) => i.solid));
      if (Number.isFinite(allBox.minX)) {
        // Anchor X/Y on stationary body in closed/open poses so the base never shifts when opening or editing lid height
        let anchorBox = allBox;
        if (input.pose === 'closed' || input.pose === 'open') {
          const bodySolids = items.filter((i) => i.groupId === 'body').map((i) => i.solid);
          const bodyBox = unionBBox(bodySolids);
          if (Number.isFinite(bodyBox.minX)) anchorBox = bodyBox;
        }
        const dx = -(anchorBox.minX + anchorBox.maxX) / 2;
        const dy = -(anchorBox.minY + anchorBox.maxY) / 2;
        const dz = -allBox.minZ;
        // Rotate 90° around Z on print plate only for 3MF export when the box only fits rotated
        const needsRotZ =
          input.pose === 'print' &&
          forExport &&
          !(printW <= maxPlateW && printD <= maxPlateD) &&
          printD <= maxPlateW &&
          printW <= maxPlateD;
        for (const item of items) {
          let s = keep(item.solid.translate([dx, dy, dz]));
          if (needsRotZ) s = keep(s.rotate([0, 0, 90]));
          item.solid = s;
        }
        if (input.pose === 'closed') {
          articulation = {
            durationMs: built.articulation.durationMs,
            joints: built.articulation.joints.map((j) => ({
              ...j,
              pivot: [j.pivot[0] + dx, j.pivot[1] + dy, j.pivot[2] + dz] as const,
            })),
          };
        }
        if (input.pose === 'closed' || input.pose === 'open') {
          // The sizes go where the box went.
          const moved = (b: { min: [number, number, number]; max: [number, number, number] }) => ({
            min: [b.min[0] + dx, b.min[1] + dy, b.min[2] + dz] as [number, number, number],
            max: [b.max[0] + dx, b.max[1] + dy, b.max[2] + dz] as [number, number, number],
          });
          sizeBoxes = { outer: moved(built.measure.outer), inner: moved(built.measure.inner) };
        }
        if (faceMarks) {
          const [o, x, y] = faceMarks as [[number, number, number], [number, number, number], [number, number, number]];
          const per = (p: [number, number, number]): [number, number, number] => [(p[0] - o[0]) / 10, (p[1] - o[1]) / 10, (p[2] - o[2]) / 10];
          lidFace = { origin: [o[0] + dx, o[1] + dy, o[2] + dz], ux: per(x), uy: per(y) };
        }
      }
    }

    // 6. Convert manifolds to flat transferable meshes
    const parts: BoxPartMesh[] = [];
    for (const item of items) {
      if (!item.solid || item.solid.isEmpty()) continue;
      const { vertProperties, triVerts } = manifoldToBuffers(item.solid);
      if (triVerts.length === 0) continue;
      parts.push({
        id: item.id,
        name: item.name,
        role: item.role,
        groupId: item.groupId,
        color: item.color,
        vertProperties,
        triVerts,
        ...(plateCount > 1 && input.pose === 'print' ? { plate: item.plate } : {}),
      });
    }

    // 7. The covert mark (invariant #2), in an exported file only: one 0.01 mm void deep in the
    //    body's thickest plastic and the Vostok V in the triangles of its face on the bed. Simplify
    //    takes the V's triangles, splitting into parts finds the void: each survives the other.
    if (forExport && input.watermark !== false) {
      const bodies = parts.filter((p) => p.groupId === 'body' && p.role === 'body');
      const { meshes } = markExport(bodies, {
        seed: MARK_SEED,
        triangulate: (rings, eps) => triangulate(wasm, rings, eps),
        carve: (mesh, v) => carveSphere(wasm, mesh, [v.x, v.y, v.z], v.d),
      });
      bodies.forEach((p, i) => {
        p.vertProperties = meshes[i]!.vertProperties;
        p.triVerts = meshes[i]!.triVerts;
      });
    }

    return {
      parts,
      diagnostics,
      outerDims: [spec.outerL, spec.outerW, spec.outerH],
      innerDims: [spec.innerL, spec.innerW, spec.innerH],
      printFootprint: [Math.round(printW * 10) / 10, Math.round(printD * 10) / 10],
      decorFace: built.decorFace,
      plateCount,
      articulation,
      sizeBoxes,
      lidFace,
    };
    } finally {
      activeKeep = prevKeep;
    }
  });
}
