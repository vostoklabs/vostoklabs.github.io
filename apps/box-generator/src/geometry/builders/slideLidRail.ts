import type { Keep } from '@vostok/manifold';
import type { ResolvedSpec } from '../spec';
import {
  box,
  buildDividerGrid,
  extrudeX,
  extrudeY,
  extrudeZ,
  loftZ,
  roundedBoxRing,
  subtractAll,
  unionAll,
} from '../primitives';
import type { BuilderResult } from './common';

/**
 * 03b — Dovetail Rail Slide-Lid Box (ported 1-to-1 from `03b-slide-lid-rail.sc`).
 * Support-free ~51° dovetail side rails, click detent bumps/notches, flush drop-down
 * front lid wall, and bed-facing lid with optional thumb grooves.
 */
export function buildSlideLidRail(wasm: any, keep: Keep, spec: ResolvedSpec): BuilderResult {
  const { innerL, innerW, innerH, wall, floorT, cornerRadius, fitOffset } = spec;
  const lidT = 2.5;
  const clear = Math.max(0.14, 0.20 + fitOffset);
  const outerL = innerL + 2 * wall;
  const outerW = innerW + 2 * wall;
  const outerH = floorT + innerH + lidT;
  const shelfZ = floorT + innerH;

  const railDepth = 0.5 * wall;
  const railSlope = 0.8 * lidT; // dovetail lean over the lid's thickness: 0.8 mm across per 1 mm up (~39° off vertical)
  const railGap = clear * 1.281; // horizontal gap that gives `clear` square to the 0.8 slope
  const detentInterf = 0.32; // per-side snap interference of the lid's rail over the click bump
  const outerR = Math.min(cornerRadius, 0.85 * wall);
  const innerR = Math.max(0.4, Math.min(outerR * 0.8, 0.70 * wall));
  const bottomCh = Math.min(1.0, floorT * 0.6);
  const lidY = outerW + 14;
  const detentX = -innerL / 2 + 0.20 * innerL;
  const seg = 6;

  // ---- BODY (upright on Z = 0, centered at Y = 0) ----
  const rOut0 = roundedBoxRing(-outerL / 2 + bottomCh, outerL / 2 - bottomCh, -outerW / 2 + bottomCh, outerW / 2 - bottomCh, Math.max(0.4, outerR - bottomCh), seg);
  const rOut1 = roundedBoxRing(-outerL / 2, outerL / 2, -outerW / 2, outerW / 2, outerR, seg);
  let body = unionAll(wasm, keep, [
    loftZ(wasm, keep, rOut0, 0, rOut1, bottomCh),
    extrudeZ(wasm, keep, rOut1, bottomCh, outerH),
  ]);

  // Cavity + optional floor bevel
  const rCavWall = roundedBoxRing(-innerL / 2, innerL / 2, -innerW / 2, innerW / 2, innerR, seg);
  const scoop = spec.floorScoop ? Math.min(0.8, innerH * 0.15) : 0;
  const bodyCuts: any[] = [];
  if (scoop > 0.2) {
    const rCavFloor = roundedBoxRing(-innerL / 2 + scoop, innerL / 2 - scoop, -innerW / 2 + scoop, innerW / 2 - scoop, Math.max(0.3, innerR - scoop * 0.4), seg);
    bodyCuts.push(loftZ(wasm, keep, rCavFloor, floorT, rCavWall, floorT + scoop));
    bodyCuts.push(extrudeZ(wasm, keep, rCavWall, floorT + scoop, outerH + 1));
  } else {
    bodyCuts.push(extrudeZ(wasm, keep, rCavWall, floorT, outerH + 1));
  }

  // Open +X front lid entry slot (Z = shelfZ .. outerH)
  bodyCuts.push(box(wasm, keep, innerL / 2 - 1, outerL / 2 + 1, -innerW / 2, innerW / 2, shelfZ, outerH + 1));

  // Support-free ~51° dovetail rail grooves along BOTH ±Y walls (wider at shelfZ, narrower at outerH!).
  // The groove leans 0.8 across per 1 up, parallel to the lid's edge, so the wall's lip overhangs the
  // lid by railSlope - railDepth + railGap at the top and holds it down.
  const yInner = innerW / 2;
  const yGroove = yInner + railDepth;
  const yRailIn = yInner - railSlope - 2;
  const yGrooveTop = yGroove - railSlope - 0.4; // at outerH + 0.5: (railSlope + 0.4) / (lidT + 0.5) = 0.8
  const railPos: [number, number][] = [
    [yRailIn, shelfZ],
    [yGroove, shelfZ],
    [yGrooveTop, outerH + 0.5],
    [yRailIn, outerH + 0.5],
  ];
  const railNeg: [number, number][] = [
    [-yRailIn, shelfZ],
    [-yRailIn, outerH + 0.5],
    [-yGrooveTop, outerH + 0.5],
    [-yGroove, shelfZ],
  ];
  // Groove runs from back wall (-innerL/2) right out the open +X front end (+outerL/2 + 1)
  bodyCuts.push(extrudeX(wasm, keep, railPos, -innerL / 2, outerL / 2 + 1));
  bodyCuts.push(extrudeX(wasm, keep, railNeg, -innerL / 2, outerL / 2 + 1));

  body = subtractAll(wasm, keep, body, bodyCuts);

  // Click detent bumps: a rounded post standing on the groove floor in each ±Y groove, filling the
  // undercut out to the cavity wall (yInner). Its height reaches just past where the sloped groove
  // meets yInner, so it is bounded above by the groove's own overhang and prints without support.
  const bumpHalfL = 0.9;
  const bumpR = 0.55;
  const bumpH = 1.25 * railDepth + 0.15;
  const bumpPos = extrudeZ(wasm, keep, roundedBoxRing(detentX - bumpHalfL, detentX + bumpHalfL, yInner, yGroove + 0.3, bumpR, seg), shelfZ, shelfZ + bumpH);
  const bumpNeg = extrudeZ(wasm, keep, roundedBoxRing(detentX - bumpHalfL, detentX + bumpHalfL, -yGroove - 0.3, -yInner, bumpR, seg), shelfZ, shelfZ + bumpH);

  const bodyAdds: any[] = [body, bumpPos, bumpNeg];

  // Compartments (strictly below shelfZ - 0.4 so lid glides cleanly over dividers!)
  const divTop = floorT + Math.max(2, innerH * spec.dividerHeightRatio - 0.5);
  const clipRing = roundedBoxRing(-innerL / 2 - 0.5, innerL / 2 + 0.5, -innerW / 2 - 0.5, innerW / 2 + 0.5, innerR + 0.3, seg);
  const dividers = buildDividerGrid(wasm, keep, {
    x0: -innerL / 2,
    x1: innerL / 2,
    y0: -innerW / 2,
    y1: innerW / 2,
    zFloor: floorT,
    zTop: Math.min(divTop, shelfZ - 0.4),
    cols: spec.cols,
    rows: spec.rows,
    layout: spec.dividerLayout,
    wallThickness: spec.dividerWall,
    clipRing,
  });
  if (dividers) bodyAdds.push(dividers);
  body = unionAll(wasm, keep, bodyAdds);

  // ---- SLIDE LID (printed face-down at Z = 0, centered at Y = lidY) ----
  // Narrower at Z = 0 (top exterior), wider at Z = lidT (bottom dovetail edge) -> 39° overhang, 100% support-free!
  const yTopHalf = Math.max(2, yGroove - railSlope - railGap);
  const yBotHalf = Math.max(yTopHalf + 0.4, yGroove - railGap);
  const lidX0 = -innerL / 2 + clear;
  const lidX1 = outerL / 2;

  const lidProfileYZ: [number, number][] = [
    [lidY - yTopHalf, 0],
    [lidY + yTopHalf, 0],
    [lidY + yBotHalf, lidT],
    [lidY - yBotHalf, lidT],
  ];
  let lid = extrudeX(wasm, keep, lidProfileYZ, lidX0, lidX1);

  // Clean flush front end cap closing the +X slot (matches body outer contour at +X!)
  const frontEnd = box(wasm, keep, innerL / 2 + clear * 0.5, outerL / 2, lidY - yTopHalf, lidY + yTopHalf, 0, lidT);
  lid = unionAll(wasm, keep, [lid, frontEnd]);

  // Detent on the lid's rail edges, cut square through the plate. From the back end to the bump the
  // edge is trimmed to yInner + detentInterf, so it snaps over the bump (interference detentInterf a side)
  // after a 2.2 mm lead-in taper. A notch (yInner - 0.05, 0.15 clear of the bump at each end) holds it
  // shut: its back face is a 45° ramp the bump climbs to open, its front face is the full-width rail,
  // the stop at the end of the closing travel. The front corners get a short relief taper.
  // + optional thumb grip grooves on exterior Z = 0
  const lidCuts: any[] = [];
  const backX = lidX0;
  const yOut = outerW / 2 + 2;
  for (const s of [1, -1]) {
    const detentCut: [number, number][] = [
      [backX - 1, lidY + s * (yInner - 0.3)],
      [backX + 1.2, lidY + s * (yInner + detentInterf)],
      [detentX - 1.45, lidY + s * (yInner + detentInterf)],
      [detentX - 1.05, lidY + s * (yInner - 0.05)],
      [detentX + 1.05, lidY + s * (yInner - 0.05)],
      [detentX + 1.05, lidY + s * yOut],
      [backX - 1, lidY + s * yOut],
    ];
    lidCuts.push(extrudeZ(wasm, keep, detentCut, -0.5, lidT + 0.5));
    const frontRelief: [number, number][] = [
      [lidX1 - 0.9, lidY + s * yGroove],
      [lidX1 + 0.5, lidY + s * (yInner + 0.1)],
      [lidX1 + 0.5, lidY + s * yOut],
      [lidX1 - 0.9, lidY + s * yOut],
    ];
    lidCuts.push(extrudeZ(wasm, keep, frontRelief, -0.5, lidT + 0.5));
  }
  // Lead-in bevel on the back end's rail-side edge (0.6 mm at 45°), the end that enters the grooves first
  const backBevel: [number, number][] = [
    [backX - 0.5, lidT + 0.3],
    [backX - 0.5, lidT - 0.6],
    [backX, lidT - 0.6],
    [backX + 0.6, lidT],
    [backX + 0.6, lidT + 0.3],
  ];
  lidCuts.push(extrudeY(wasm, keep, backBevel, lidY - yOut, lidY + yOut));

  const gripSpanX = spec.grips ? 16 : 0;
  if (spec.grips) {
    const gripW = 1.6;
    const gripPitch = 3.0;
    const gripDepth = 0.5;
    const gripYHalf = Math.max(3, yTopHalf - 4.0);
    const gripCount = 4;
    for (let i = 0; i < gripCount; i++) {
      const gx = lidX1 - 3.5 - i * gripPitch;
      if (gx - gripW / 2 > lidX0 + 4) {
        lidCuts.push(box(wasm, keep, gx - gripW / 2, gx + gripW / 2, lidY - gripYHalf, lidY + gripYHalf, -0.2, gripDepth));
      }
    }
  }
  lid = subtractAll(wasm, keep, lid, lidCuts);

  const id = (m: any) => m;
  const lidToClosed = (m: any) => {
    const centered = keep(m.translate([0, -lidY, 0]));
    const flipped = keep(centered.rotate([180, 0, 0]));
    return keep(flipped.translate([0, 0, outerH]));
  };
  const lidToOpen = (m: any) => {
    const closed = lidToClosed(m);
    return keep(closed.translate([innerL * 0.65, 0, 0]));
  };

  // Safe flat art zone on exterior Z = 0 (clear of thumb grip grooves at +X end)
  const artX0 = lidX0 + 2.5;
  const artX1 = lidX1 - (spec.grips ? gripSpanX + 1.5 : 2.5);
  return {
    parts: [
      { id: 'body', name: 'Slide Box Body', role: 'body', solid: body, toClosed: id, toOpen: id },
      { id: 'lid', name: 'Slide Lid', role: 'lid', solid: lid, toClosed: lidToClosed, toOpen: lidToOpen },
    ],
    decorFace: {
      targetPart: 'lid',
      width: Math.max(8, artX1 - artX0),
      height: Math.max(8, 2 * yTopHalf - 4.0),
      centerX: (artX0 + artX1) / 2,
      centerY: lidY,
      z: 0,
      bedFacing: true,
      cornerStyle: 'round',
      cornerSize: 1.5,
      maxDepth: Math.min(0.8, lidT - 1.0),
      mirrorYForPrint: true,
    },
    watermarkZone: {
      cx: 0,
      cy: 0,
      zFloor: floorT,
      maxRadius: Math.min(innerL, innerW) * 0.28,
    },
    articulation: {
      durationMs: 560,
      joints: [
        {
          groupId: 'lid',
          pivot: [0, 0, 0],
          axis: [0, 0, 1],
          tracks: [{ start: 0, end: 1, easing: 'easeInOut', translate: [innerL * 0.65, 0, 0] }],
        },
      ],
    },
    // Closed, the lid lies in the body's rail grooves, flush with its top. The inside is the cavity up
    // to the shelf the lid slides on.
    measure: {
      outer: { min: [-outerL / 2, -outerW / 2, 0], max: [outerL / 2, outerW / 2, outerH] },
      inner: { min: [-innerL / 2, -innerW / 2, floorT], max: [innerL / 2, innerW / 2, shelfZ] },
    },
  };
}
