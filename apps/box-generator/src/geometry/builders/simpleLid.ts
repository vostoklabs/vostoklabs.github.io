import type { Keep } from '@vostok/manifold';
import type { ResolvedSpec } from '../spec';
import {
  box,
  buildDividerGrid,
  extrudeZ,
  loftZ,
  roundedBoxRing,
  subtractAll,
  unionAll,
} from '../primitives';
import type { BuilderResult } from './common';

/**
 * 02 — Simple Lift-Off Lid Box (ported 1-to-1 from `02-simple-lid.sc`).
 * Stepped flush upper lip with 0.5 mm lead-in bevel; lid prints face-down at Z = 0
 * with a front finger pry notch and large flat bed-facing decoration canvas.
 */
export function buildSimpleLid(wasm: any, keep: Keep, spec: ResolvedSpec): BuilderResult {
  const { innerL, innerW, innerH, wall, floorT, cornerRadius, fitOffset } = spec;
  const lidTop = 2.0;
  const lipH = Math.min(5.0, Math.max(3.0, innerH * 0.35));
  const clear = Math.max(0.16, 0.25 + fitOffset);
  const outerL = innerL + 2 * wall;
  const outerW = innerW + 2 * wall;
  const bodyH = innerH + floorT;
  const lidH = lipH + lidTop;
  const lidY = outerW + 14;
  const baseCh = 0.8;
  const leadIn = 0.5;
  const seg = 8;

  // ---- BODY (upright on Z = 0, centered at Y = 0) ----
  const rOut0 = roundedBoxRing(-outerL / 2 + baseCh, outerL / 2 - baseCh, -outerW / 2 + baseCh, outerW / 2 - baseCh, Math.max(0.4, cornerRadius - baseCh), seg);
  const rOut1 = roundedBoxRing(-outerL / 2, outerL / 2, -outerW / 2, outerW / 2, cornerRadius, seg);

  const lipL = outerL - wall - 2 * clear;
  const lipW = outerW - wall - 2 * clear;
  const lipR = Math.max(0.5, cornerRadius - wall / 2 - clear);
  const rLip = roundedBoxRing(-lipL / 2, lipL / 2, -lipW / 2, lipW / 2, lipR, seg);
  const rLipTop = roundedBoxRing(-lipL / 2 + leadIn, lipL / 2 - leadIn, -lipW / 2 + leadIn, lipW / 2 - leadIn, Math.max(0.4, lipR - leadIn), seg);

  let body = unionAll(wasm, keep, [
    loftZ(wasm, keep, rOut0, 0, rOut1, baseCh),
    extrudeZ(wasm, keep, rOut1, baseCh, bodyH - lipH),
    extrudeZ(wasm, keep, rLip, bodyH - lipH - 0.2, bodyH - leadIn),
    loftZ(wasm, keep, rLip, bodyH - leadIn, rLipTop, bodyH),
  ]);

  // Body cavity + optional floor scoop
  const innerR = Math.max(0.5, cornerRadius - wall);
  const rCavWall = roundedBoxRing(-innerL / 2, innerL / 2, -innerW / 2, innerW / 2, innerR, seg);
  const scoop = spec.floorScoop ? Math.min(1.6, innerH * 0.2, innerL * 0.14, innerW * 0.14) : 0;
  const bodyCuts: any[] = [];
  if (scoop > 0.2) {
    const rCavFloor = roundedBoxRing(-innerL / 2 + scoop, innerL / 2 - scoop, -innerW / 2 + scoop, innerW / 2 - scoop, Math.max(0.4, innerR - scoop * 0.5), seg);
    bodyCuts.push(loftZ(wasm, keep, rCavFloor, floorT, rCavWall, floorT + scoop));
    bodyCuts.push(extrudeZ(wasm, keep, rCavWall, floorT + scoop, bodyH + 1));
  } else {
    bodyCuts.push(extrudeZ(wasm, keep, rCavWall, floorT, bodyH + 1));
  }
  body = subtractAll(wasm, keep, body, bodyCuts);

  // Compartment dividers
  const divTop = floorT + Math.max(2, innerH * spec.dividerHeightRatio - 0.4);
  const clipRing = roundedBoxRing(-innerL / 2 - 0.5, innerL / 2 + 0.5, -innerW / 2 - 0.5, innerW / 2 + 0.5, innerR + 0.3, seg);
  const dividers = buildDividerGrid(wasm, keep, {
    x0: -innerL / 2,
    x1: innerL / 2,
    y0: -innerW / 2,
    y1: innerW / 2,
    zFloor: floorT,
    zTop: Math.min(divTop, bodyH - 0.4),
    cols: spec.cols,
    rows: spec.rows,
    layout: spec.dividerLayout,
    wallThickness: spec.dividerWall,
    clipRing,
  });
  if (dividers) body = unionAll(wasm, keep, [body, dividers]);

  // ---- LID (face-down at Z = 0, centered at Y = lidY) ----
  const rLid0 = roundedBoxRing(-outerL / 2 + baseCh, outerL / 2 - baseCh, lidY - outerW / 2 + baseCh, lidY + outerW / 2 - baseCh, Math.max(0.4, cornerRadius - baseCh), seg);
  const rLid1 = roundedBoxRing(-outerL / 2, outerL / 2, lidY - outerW / 2, lidY + outerW / 2, cornerRadius, seg);
  let lid = unionAll(wasm, keep, [
    loftZ(wasm, keep, rLid0, 0, rLid1, baseCh),
    extrudeZ(wasm, keep, rLid1, baseCh, lidH),
  ]);

  const pocketL = outerL - wall;
  const pocketW = outerW - wall;
  const pocketR = Math.max(0.5, cornerRadius - wall / 2);
  const rPocket = roundedBoxRing(-pocketL / 2, pocketL / 2, lidY - pocketW / 2, lidY + pocketW / 2, pocketR, seg);
  const pocketCut = extrudeZ(wasm, keep, rPocket, lidTop, lidH + 1);

  // Front finger pry recess on lid rim (-Y side of lid in print pose -> +Y or -Y front)
  const pryW = Math.min(18, outerL * 0.32);
  const pryCut = box(wasm, keep, -pryW / 2, pryW / 2, lidY - outerW / 2 - 0.5, lidY - outerW / 2 + 0.7, lidH - 1.6, lidH + 0.5);
  lid = subtractAll(wasm, keep, lid, [pocketCut, pryCut]);

  const id = (m: any) => m;
  const lidToClosed = (m: any) => {
    const centered = keep(m.translate([0, -lidY, 0]));
    const flipped = keep(centered.rotate([180, 0, 0]));
    return keep(flipped.translate([0, 0, bodyH + lidTop]));
  };
  const lidToOpen = (m: any) => {
    const centered = keep(m.translate([0, -lidY, 0]));
    const flipped = keep(centered.rotate([180, 0, 0]));
    const tilted = keep(flipped.rotate([-22, 0, 0]));
    return keep(tilted.translate([0, outerW * 0.25, bodyH + lidTop + 18]));
  };

  const clearLift = Math.min(10, lipH + 3.0);
  const artMargin = baseCh + 1.5;
  return {
    parts: [
      { id: 'body', name: 'Box Body', role: 'body', solid: body, toClosed: id, toOpen: id },
      { id: 'lid', name: 'Simple Lid', role: 'lid', solid: lid, toClosed: lidToClosed, toOpen: lidToOpen },
    ],
    decorFace: {
      targetPart: 'lid',
      width: Math.max(8, outerL - 2 * artMargin),
      height: Math.max(8, outerW - 2 * artMargin),
      centerX: 0,
      centerY: lidY,
      z: 0,
      bedFacing: true,
      cornerStyle: 'round',
      cornerSize: Math.max(0.5, cornerRadius - artMargin),
      maxDepth: Math.min(0.8, lidTop - 0.8),
      mirrorYForPrint: true,
    },
    watermarkZone: {
      cx: 0,
      cy: 0,
      zFloor: floorT,
      maxRadius: Math.min(innerL, innerW) * 0.3,
    },
    articulation: {
      durationMs: 680,
      joints: [
        {
          groupId: 'lid',
          pivot: [0, 0, bodyH + lidTop],
          axis: [1, 0, 0],
          tracks: [
            { start: 0.0, end: 0.42, easing: 'easeOut', translate: [0, 0, clearLift] },
            {
              start: 0.36,
              end: 1.0,
              easing: 'easeInOut',
              translate: [0, outerW * 0.25, 18 - clearLift],
              angleDeg: -22,
            },
          ],
        },
      ],
    },
    measure: {
      outer: { min: [-outerL / 2, -outerW / 2, 0], max: [outerL / 2, outerW / 2, bodyH + lidTop] },
      inner: { min: [-innerL / 2, -innerW / 2, floorT], max: [innerL / 2, innerW / 2, bodyH] },
    },
  };
}
