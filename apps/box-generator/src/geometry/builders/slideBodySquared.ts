import type { Keep } from '@vostok/manifold';
import type { ResolvedSpec } from '../spec';
import {
  box,
  buildDividerGrid,
  carveDepthOf,
  chamferedRectRing,
  extrudeX,
  extrudeZ,
  loftX,
  loftY,
  loftZ,
  SQRT2,
  subtractAll,
  unionAll,
  windRing,
} from '../primitives';
import type { BuilderResult } from './common';

function octagonYZ(
  yC: number,
  yBot: number,
  ySide: number,
  yTop: number,
  zBot: number,
  zBotSide: number,
  zTopSide: number,
  zTop: number,
): [number, number][] {
  return [
    [yC - yBot, zBot],
    [yC + yBot, zBot],
    [yC + ySide, zBotSide],
    [yC + ySide, zTopSide],
    [yC + yTop, zTop],
    [yC - yTop, zTop],
    [yC - ySide, zTopSide],
    [yC - ySide, zBotSide],
  ];
}

function squareXZ(xC: number, zC: number, half: number): [number, number][] {
  return [
    [xC - half, zC - half],
    [xC + half, zC - half],
    [xC + half, zC + half],
    [xC - half, zC + half],
  ];
}

/**
 * 04b — Squared Chamfered Sliding Pillbox (ported 1-to-1 from `04b-slide-body-squared.sc`).
 * Signature 45° longitudinal outer bevels, 1.0 mm perimeter end bevels, 6-plane sliding clearance,
 * open-cavity tray ready for custom divider grids, lofted click detents, entry lead-in flare & side ribs.
 */
export function buildSlideBodySquared(wasm: any, keep: Keep, spec: ResolvedSpec): BuilderResult {
  const { innerL, innerW, innerH, wall, fitOffset } = spec;
  const capL = 13.0;
  const chamfer = 3.0;
  const clear = Math.max(0.14, 0.20 + fitOffset);
  const sleeveWall = Math.max(1.5, Math.min(wall, 2.4));
  const sleeveBack = 2.0;
  const trayWall = 2.8;
  const trayEnd = 1.0;
  const trayFloor = 1.5;
  const endChamfer = 1.0;
  const innerChamfer = 1.5;
  const detentFromCap = 6.6;
  const detentH = 0.65;
  const ribDepth = 1.5;

  const trayW = innerW + 2 * trayWall;
  const trayH = innerH + trayFloor;
  const trayL = innerL + 2 * trayEnd;
  const outerW = trayW + 2 * (sleeveWall + clear);
  const outerH = trayH + sleeveWall + clear;
  const sleeveL = trayL + sleeveBack + clear;
  const sleeveY = outerW + 16;

  // Exact 45° bevel offsets (1-to-1 from build_04b.js!)
  const sDiag = sleeveWall * SQRT2;
  const clDiag = clear * SQRT2;
  const endDiag = endChamfer * SQRT2;
  const Ys = outerW / 2 - sleeveWall;
  const cInTop = Math.max(0.4, chamfer + sDiag - 2 * sleeveWall);
  const YrailBot = outerW / 2 - chamfer - sDiag;
  const ZrailTop = chamfer + sDiag - sleeveWall;
  const Yt = trayW / 2;
  const cTrayTop = Math.max(0.4, chamfer + sDiag + clDiag - 2 * (sleeveWall + clear));
  const YtBot = outerW / 2 - chamfer - sDiag - clDiag;
  const ZtBot = chamfer + sDiag + clDiag - sleeveWall - clear;
  const cFl = Math.max(0.4, ZtBot - trayWall + trayFloor * (SQRT2 - 1));
  const cVFl = innerChamfer * 0.5;
  const cEndLeg = Math.max(0.4, chamfer + endDiag - 2 * endChamfer);
  const ribH = Math.max(3.0, outerH - 2 * chamfer - 4.0);

  // Center assembled box on X = 0
  const totalL = capL + sleeveL;
  const x0 = -totalL / 2;

  // ---- BODY 1: TRAY (upright at Z = 0, centered at Y = 0) ----
  const capEndSk = octagonYZ(
    0,
    outerW / 2 - endChamfer - cEndLeg,
    outerW / 2 - endChamfer,
    outerW / 2 - endChamfer - cEndLeg,
    endChamfer,
    endChamfer + cEndLeg,
    outerH - endChamfer - cEndLeg,
    outerH - endChamfer,
  );
  const capBodySk = octagonYZ(
    0,
    outerW / 2 - chamfer,
    outerW / 2,
    outerW / 2 - chamfer,
    0,
    chamfer,
    outerH - chamfer,
    outerH,
  );
  const trayOuterSk = octagonYZ(
    0,
    YtBot,
    Yt,
    Yt - cTrayTop,
    0,
    ZtBot,
    trayH - cTrayTop,
    trayH,
  );

  let tray = unionAll(wasm, keep, [
    loftX(wasm, keep, capEndSk, x0, capBodySk, x0 + endChamfer),
    extrudeX(wasm, keep, capBodySk, x0 + endChamfer, x0 + capL),
    extrudeX(wasm, keep, trayOuterSk, x0 + capL - 0.5, x0 + capL + trayL),
  ]);

  const trayCuts: any[] = [];

  // Pull-cap 5 transverse grip grooves on top & bottom
  if (spec.grips) {
    const gYHalf = Math.max(3, outerW / 2 - chamfer - 1.0);
    // As deep as the sleeve's top is carved, so a pattern and the grooves end on the same layer.
    const gDepth = carveDepthOf(Math.min(0.6, sleeveWall - 0.7));
    for (let i = 0; i < 5; i++) {
      const gx0 = x0 + capL - 2.0 - i * 2.0;
      const gx1 = gx0 + 1.0;
      if (gx0 > x0 + endChamfer + 0.5) {
        trayCuts.push(box(wasm, keep, gx0, gx1, -gYHalf, gYHalf, outerH - gDepth, outerH + 0.5));
        trayCuts.push(box(wasm, keep, gx0, gx1, -gYHalf, gYHalf, -0.5, gDepth));
      }
    }
  }

  // Single open interior chamfered cavity (45° vertical corners + 45° floor bevel)
  const cavFloorSk = chamferedRectRing(
    x0 + capL + trayEnd + cFl,
    x0 + capL + trayL - trayEnd - cFl,
    -innerW / 2 + cFl,
    innerW / 2 - cFl,
    cVFl,
  );
  const cavWallSk = chamferedRectRing(
    x0 + capL + trayEnd,
    x0 + capL + trayL - trayEnd,
    -innerW / 2,
    innerW / 2,
    innerChamfer,
  );
  trayCuts.push(loftZ(wasm, keep, cavFloorSk, trayFloor, cavWallSk, trayFloor + cFl));
  trayCuts.push(extrudeZ(wasm, keep, cavWallSk, trayFloor + cFl, trayH + 2.0));
  tray = subtractAll(wasm, keep, tray, trayCuts);

  // Tray side click detent bumps: square frustums on the ±Y walls, the base model's numbers (a 33° ramp)
  const detX = x0 + capL + detentFromCap;
  const detZ = outerH / 2;
  const detPos = loftY(wasm, keep, squareXZ(detX, detZ, 2.408), Yt - 0.2, squareXZ(detX, detZ, 1.1), Yt + detentH);
  const detNeg = loftY(wasm, keep, squareXZ(detX, detZ, 2.408), -Yt + 0.2, squareXZ(detX, detZ, 1.1), -Yt - detentH);

  const trayAdds: any[] = [tray, detPos, detNeg];

  // Compartments inside tray
  const divTop = trayFloor + Math.max(2, innerH * spec.dividerHeightRatio - 0.3);
  const clipRing = chamferedRectRing(
    x0 + capL + trayEnd - 0.5,
    x0 + capL + trayL - trayEnd + 0.5,
    -innerW / 2 - 0.5,
    innerW / 2 + 0.5,
    innerChamfer,
  );
  const dividers = buildDividerGrid(wasm, keep, {
    x0: x0 + capL + trayEnd,
    x1: x0 + capL + trayL - trayEnd,
    y0: -innerW / 2,
    y1: innerW / 2,
    zFloor: trayFloor,
    zTop: Math.min(divTop, trayH - 0.3),
    cols: spec.cols,
    rows: spec.rows,
    layout: spec.dividerLayout,
    wallThickness: spec.dividerWall,
    clipRing,
  });
  if (dividers) trayAdds.push(dividers);
  tray = unionAll(wasm, keep, trayAdds);

  // ---- BODY 2: SLEEVE (face-down at Z = 0, centered at Y = sleeveY) ----
  const slvOuterSk = octagonYZ(
    sleeveY,
    outerW / 2 - chamfer,
    outerW / 2,
    outerW / 2 - chamfer,
    0,
    chamfer,
    outerH - chamfer,
    outerH,
  );
  const slvBackEndSk = octagonYZ(
    sleeveY,
    outerW / 2 - endChamfer - cEndLeg,
    outerW / 2 - endChamfer,
    outerW / 2 - endChamfer - cEndLeg,
    endChamfer,
    endChamfer + cEndLeg,
    outerH - endChamfer - cEndLeg,
    outerH - endChamfer,
  );
  let sleeve = unionAll(wasm, keep, [
    extrudeX(wasm, keep, slvOuterSk, x0 + capL, x0 + capL + sleeveL - endChamfer),
    loftX(wasm, keep, slvOuterSk, x0 + capL + sleeveL - endChamfer, slvBackEndSk, x0 + capL + sleeveL),
  ]);

  // Sleeve interior sliding channel + open-bottom 45° retaining flanges
  const slvChanSk: [number, number][] = [
    [sleeveY - (Ys - cInTop), sleeveWall],
    [sleeveY + (Ys - cInTop), sleeveWall],
    [sleeveY + Ys, sleeveWall + cInTop],
    [sleeveY + Ys, outerH - ZrailTop],
    [sleeveY + YrailBot, outerH],
    [sleeveY + YrailBot, outerH + 2.0],
    [sleeveY - YrailBot, outerH + 2.0],
    [sleeveY - YrailBot, outerH],
    [sleeveY - Ys, outerH - ZrailTop],
    [sleeveY - Ys, sleeveWall + cInTop],
  ];
  const slvCuts: any[] = [
    extrudeX(wasm, keep, slvChanSk, x0 + capL - 1.0, x0 + capL + sleeveL - sleeveBack),
  ];

  // Open-mouth entry lead-in flare for smooth detent engagement
  const leadZ0 = sleeveWall + cInTop;
  const leadZ1 = Math.max(leadZ0 + 1.0, outerH - ZrailTop);
  const leadPos: [number, number][] = [
    [x0 + capL - 0.5, sleeveY + Ys - 0.5],
    [x0 + capL + 4.2, sleeveY + Ys - 0.5],
    [x0 + capL + 4.2, sleeveY + Ys],
    [x0 + capL, sleeveY + Ys + 0.85],
    [x0 + capL - 0.5, sleeveY + Ys + 0.85],
  ];
  const leadNeg: [number, number][] = [
    [x0 + capL - 0.5, sleeveY - Ys + 0.5],
    [x0 + capL - 0.5, sleeveY - Ys - 0.85],
    [x0 + capL, sleeveY - Ys - 0.85],
    [x0 + capL + 4.2, sleeveY - Ys],
    [x0 + capL + 4.2, sleeveY - Ys + 0.5],
  ];
  slvCuts.push(extrudeZ(wasm, keep, [windRing(leadPos, true), windRing(leadNeg, true)], leadZ0, leadZ1));

  // Matching female detent pockets inside the ±Y sleeve walls
  slvCuts.push(loftY(wasm, keep, squareXZ(detX, detZ, 2.486), sleeveY + Ys - 0.2, squareXZ(detX, detZ, 1.2), sleeveY + Ys + 0.7));
  slvCuts.push(loftY(wasm, keep, squareXZ(detX, detZ, 2.486), sleeveY - Ys + 0.2, squareXZ(detX, detZ, 1.2), sleeveY - Ys - 0.7));
  sleeve = subtractAll(wasm, keep, sleeve, slvCuts);

  // 5 vertical 45°-chamfered grip ribs on both outer ±Y sleeve walls
  if (spec.grips && ribH > 2 * ribDepth + 0.5) {
    const ribs: any[] = [sleeve];
    const ribStartX = x0 + capL + sleeveL - 11.5;
    for (let i = 0; i < 5; i++) {
      const rx0 = ribStartX - i * 3.0;
      if (rx0 < x0 + capL + 10) break;
      const pPos: [number, number][] = [
        [sleeveY + outerW / 2 - 0.3, outerH / 2 - ribH / 2],
        [sleeveY + outerW / 2, outerH / 2 - ribH / 2],
        [sleeveY + outerW / 2 + ribDepth, outerH / 2 - ribH / 2 + ribDepth],
        [sleeveY + outerW / 2 + ribDepth, outerH / 2 + ribH / 2 - ribDepth],
        [sleeveY + outerW / 2, outerH / 2 + ribH / 2],
        [sleeveY + outerW / 2 - 0.3, outerH / 2 + ribH / 2],
      ];
      const pNeg: [number, number][] = [
        [sleeveY - outerW / 2 + 0.3, outerH / 2 - ribH / 2],
        [sleeveY - outerW / 2 + 0.3, outerH / 2 + ribH / 2],
        [sleeveY - outerW / 2, outerH / 2 + ribH / 2],
        [sleeveY - outerW / 2 - ribDepth, outerH / 2 + ribH / 2 - ribDepth],
        [sleeveY - outerW / 2 - ribDepth, outerH / 2 - ribH / 2 + ribDepth],
        [sleeveY - outerW / 2, outerH / 2 - ribH / 2],
      ];
      ribs.push(extrudeX(wasm, keep, [windRing(pPos, true), windRing(pNeg, true)], rx0, rx0 + 1.0));
    }
    sleeve = unionAll(wasm, keep, ribs);
  }

  const id = (m: any) => m;
  const sleeveToClosed = (m: any) => {
    const centered = keep(m.translate([0, -sleeveY, 0]));
    const flipped = keep(centered.rotate([180, 0, 0]));
    return keep(flipped.translate([0, 0, outerH]));
  };
  const sleeveToOpen = (m: any) => {
    const closed = sleeveToClosed(m);
    return keep(closed.translate([trayL * 0.62, 0, 0]));
  };

  const artPadX = 2.5;
  const artPadY = chamfer + 1.2;
  return {
    // The pull-cap's bottom has the grip grooves: a pattern there starts past its shoulder.
    bottomPatternFromX: x0 + capL + 1.5,
    parts: [
      { id: 'body', name: 'Inner Tray', role: 'body', solid: tray, toClosed: id, toOpen: id },
      { id: 'lid', name: 'Outer Sleeve', role: 'lid', solid: sleeve, toClosed: sleeveToClosed, toOpen: sleeveToOpen },
    ],
    decorFace: {
      targetPart: 'lid',
      width: Math.max(8, sleeveL - 2 * artPadX),
      height: Math.max(8, outerW - 2 * artPadY),
      centerX: x0 + capL + sleeveL / 2,
      centerY: sleeveY,
      z: 0,
      bedFacing: true,
      cornerStyle: 'chamfer',
      cornerSize: 1.0,
      maxDepth: Math.min(0.6, sleeveWall - 0.7),
      mirrorYForPrint: true,
    },
    watermarkZone: {
      cx: x0 + capL + trayL / 2,
      cy: 0,
      zFloor: trayFloor,
      maxRadius: Math.min(innerL, innerW) * 0.26,
    },
    articulation: {
      durationMs: 580,
      joints: [
        {
          groupId: 'lid',
          pivot: [0, 0, 0],
          axis: [0, 0, 1],
          tracks: [{ start: 0, end: 1, easing: 'easeInOut', translate: [trayL * 0.62, 0, 0] }],
        },
      ],
    },
    // Closed, the sleeve covers the tray up to the pull-cap: the box runs from the cap's end to the
    // sleeve's closed end. The inside is the tray's cavity, up to the tray's rim under the sleeve roof.
    measure: {
      outer: { min: [x0, -outerW / 2, 0], max: [x0 + totalL, outerW / 2, outerH] },
      inner: { min: [x0 + capL + trayEnd, -innerW / 2, trayFloor], max: [x0 + capL + trayL - trayEnd, innerW / 2, trayH] },
    },
  };
}
