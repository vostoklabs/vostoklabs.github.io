import type { Keep, Ring } from '@vostok/manifold';
import { DROP_LID, type ResolvedSpec } from '../spec';
import {
  buildDividerGrid,
  extrudeY,
  extrudeZ,
  loftZ,
  roundedBoxRing,
  subtractAll,
  unionAll,
} from '../primitives';
import type { BuilderResult } from './common';

/**
 * Drop-in lid box. The walls are plain, with no stepped lip. The lid is a flat plate as big as
 * the box, whose edge rests on top of the walls, with a lower part that drops inside them and
 * holds it in place. Closed, the lid sits flush with the walls all round, so a scallop in the
 * top of the front wall leaves room for a fingertip under its edge.
 *
 * The lid prints face down, its lower part upward: no supports, and the flat face on the bed is
 * the one that is decorated. The inside height is the room under the lid's lower part.
 */
export function buildDropLid(wasm: any, keep: Keep, spec: ResolvedSpec): BuilderResult {
  const { innerL, innerW, innerH, wall, floorT, cornerRadius, fitOffset } = spec;
  const lidTop = DROP_LID.top;
  const drop = DROP_LID.drop;
  const clear = Math.max(0.16, 0.25 + fitOffset);
  const outerL = innerL + 2 * wall;
  const outerW = innerW + 2 * wall;
  // The walls rise past the inside by the lid's lower part, which fills that height when closed.
  const bodyH = floorT + innerH + drop;
  const lidH = lidTop + drop;
  const lidY = outerW + 14;
  const baseCh = 0.8;
  const leadIn = 0.5;
  const seg = 8;

  // ---- BODY (upright on Z = 0, centered at Y = 0) ----
  const rOut0 = roundedBoxRing(-outerL / 2 + baseCh, outerL / 2 - baseCh, -outerW / 2 + baseCh, outerW / 2 - baseCh, Math.max(0.4, cornerRadius - baseCh), seg);
  const rOut1 = roundedBoxRing(-outerL / 2, outerL / 2, -outerW / 2, outerW / 2, cornerRadius, seg);
  let body = unionAll(wasm, keep, [
    loftZ(wasm, keep, rOut0, 0, rOut1, baseCh),
    extrudeZ(wasm, keep, rOut1, baseCh, bodyH),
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

  // The fingertip scallop: an arc cut down into the top of the front wall, shallower than the
  // lid's lower part behind it, so it never opens into the box.
  const pryW = Math.min(18, innerL * 0.4);
  const pryD = Math.min(2.2, drop - leadIn - 0.2);
  const pryR = ((pryW / 2) ** 2 + pryD ** 2) / (2 * pryD);
  const arc: Ring = [];
  for (let i = 0; i < 28; i++) {
    const a = (2 * Math.PI * i) / 28;
    arc.push([pryR * Math.cos(a), bodyH - pryD + pryR + pryR * Math.sin(a)]);
  }
  bodyCuts.push(extrudeY(wasm, keep, arc, -outerW / 2 - 0.5, -innerW / 2 + 0.05));
  body = subtractAll(wasm, keep, body, bodyCuts);

  // Compartment dividers: they stop under the lid's lower part.
  const divTop = floorT + Math.max(2, innerH * spec.dividerHeightRatio - 0.4);
  const clipRing = roundedBoxRing(-innerL / 2 - 0.5, innerL / 2 + 0.5, -innerW / 2 - 0.5, innerW / 2 + 0.5, innerR + 0.3, seg);
  const dividers = buildDividerGrid(wasm, keep, {
    x0: -innerL / 2,
    x1: innerL / 2,
    y0: -innerW / 2,
    y1: innerW / 2,
    zFloor: floorT,
    zTop: Math.min(divTop, floorT + innerH - 0.4),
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
  // The lower part: the inside of the walls less the fit, narrowing at its end to find its way in.
  const plugL = innerL - 2 * clear;
  const plugW = innerW - 2 * clear;
  const plugR = Math.max(0.5, innerR - clear);
  const rPlug = roundedBoxRing(-plugL / 2, plugL / 2, lidY - plugW / 2, lidY + plugW / 2, plugR, seg);
  const rPlugEnd = roundedBoxRing(-plugL / 2 + leadIn, plugL / 2 - leadIn, lidY - plugW / 2 + leadIn, lidY + plugW / 2 - leadIn, Math.max(0.4, plugR - leadIn), seg);
  const lid = unionAll(wasm, keep, [
    loftZ(wasm, keep, rLid0, 0, rLid1, baseCh),
    extrudeZ(wasm, keep, rLid1, baseCh, lidTop),
    extrudeZ(wasm, keep, rPlug, lidTop - 0.2, lidH - leadIn),
    loftZ(wasm, keep, rPlug, lidH - leadIn, rPlugEnd, lidH),
  ]);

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

  // Straight up until the lower part is out of the walls, then aside.
  const clearLift = drop + 3.0;
  const artMargin = baseCh + 1.5;
  return {
    parts: [
      { id: 'body', name: 'Box Body', role: 'body', solid: body, toClosed: id, toOpen: id },
      { id: 'lid', name: 'Drop-In Lid', role: 'lid', solid: lid, toClosed: lidToClosed, toOpen: lidToOpen },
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
      // The room under the lid's lower part.
      inner: { min: [-innerL / 2, -innerW / 2, floorT], max: [innerL / 2, innerW / 2, floorT + innerH] },
    },
  };
}
