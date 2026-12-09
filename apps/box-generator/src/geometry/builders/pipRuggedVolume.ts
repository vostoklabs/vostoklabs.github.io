import type { Keep, Ring } from '@vostok/manifold';
import type { ResolvedSpec } from '../spec';
import {
  arcPoints,
  box,
  buildDividerGrid,
  chamferedRectRing,
  discRing,
  cylinderX,
  extrudeX,
  extrudeY,
  extrudeZ,
  loftX,
  loftY,
  loftZ,
  rectBoxRing,
  subtractAll,
  unionAll,
  windRing,
} from '../primitives';
import type { BuilderResult } from './common';

/**
 * 05b — Max-Volume Rugged Print-in-Place Box (ported 1-to-1 from `05b-pip-rugged-more-volume.sc`).
 * Features:
 * - Compact integrated front snap ridge/pocket + thumb-lift tab (saves ~10 mm depth vs external latch)
 * - Recessed beveled front label/badge frame
 * - Beveled rugged side reinforcement ribs + optional diagonal chevron underside tread
 * - Bidirectional 45° stepped back wall at hinge_z = (baseH + lidH) / 2 + bed-anchored solid-core cylindrical hinges
 */
export function buildPipRuggedVolume(wasm: any, keep: Keep, spec: ResolvedSpec): BuilderResult {
  const { innerL, innerW, baseH, lidH, wall, floorT, fitOffset } = spec;
  const lipH = Math.min(3.0, Math.max(1.8, Math.min(baseH, lidH) * 0.3));
  const lipClr = Math.max(0.08, 0.10 + fitOffset * 0.5);
  const cornerCh = 1.0;
  const baseCh = Math.min(2.0, floorT);
  const floorCh = 1.0;

  const ribD = 1.5;
  const ribW = 1.5;
  const treadDepth = 0.5;

  // Bridged solid-core cylindrical pin hinge
  const pinR = 1.4;
  const hingeClr = Math.max(0.28, 0.35 + fitOffset);
  const knuckleR = 3.0;
  const hingeWallGap = 0.5;
  const knuckleW = 3.2;
  const centerKnuckleW = 3.6;
  const hingeAxialClr = Math.max(0.32, 0.40 + fitOffset * 0.5);
  const snapW = Math.min(16, Math.max(8, innerL * 0.28));

  const outerL = innerL + 2 * wall;
  const outerW = innerW + 2 * wall;
  const hingeGap = 2 * (knuckleR + hingeWallGap);
  const yBotBack = -hingeGap / 2;
  const yBotFront = -(hingeGap / 2 + outerW);
  const yBotMid = -(hingeGap / 2 + outerW / 2);
  const yTopBack = hingeGap / 2;
  const yTopFront = hingeGap / 2 + outerW;
  const yTopMid = hingeGap / 2 + outerW / 2;

  const hingeZ = (baseH + lidH) / 2;
  const hingeX = outerL / 4;
  const boreR = pinR + hingeClr;
  const halfCenterGap = centerKnuckleW / 2 + hingeAxialClr;
  const halfHingeW = halfCenterGap + knuckleW;

  const stepBaseX = outerL / 2 - cornerCh - 0.5;
  const stepTopX = Math.min(
    stepBaseX - 1.5,
    Math.max(hingeX + halfHingeW + 0.5, stepBaseX - Math.abs(baseH - lidH) / 2),
  );
  const crestT = Math.max(0.8, wall / 2 - 0.1);

  // Helper: beveled rugged side rib (1-to-1 from build-05b.js)
  const makeSideRib = (sideSign: 1 | -1, yCenter: number, topZ: number): any => {
    const halfBase = ribW / 2 + 0.45;
    const halfTip = ribW / 2;
    const wallRect = rectBoxRing(yCenter - halfBase, yCenter + halfBase, 0, topZ);
    const tipRect = rectBoxRing(yCenter - halfTip, yCenter + halfTip, ribD, Math.max(ribD + 0.5, topZ - 0.4));
    if (sideSign > 0) {
      return unionAll(wasm, keep, [
        box(wasm, keep, outerL / 2 - baseCh, outerL / 2, yCenter - halfBase, yCenter + halfBase, 0, baseCh),
        box(wasm, keep, outerL / 2 - 0.4, outerL / 2, yCenter - halfBase, yCenter + halfBase, 0, topZ),
        loftX(wasm, keep, wallRect, outerL / 2, tipRect, outerL / 2 + ribD),
      ]);
    }
    return unionAll(wasm, keep, [
      box(wasm, keep, -outerL / 2, -outerL / 2 + baseCh, yCenter - halfBase, yCenter + halfBase, 0, baseCh),
      box(wasm, keep, -outerL / 2, -outerL / 2 + 0.4, yCenter - halfBase, yCenter + halfBase, 0, topZ),
      loftX(wasm, keep, wallRect, -outerL / 2, tipRect, -(outerL / 2 + ribD)),
    ]);
  };

  // Helper: underside 45° diagonal rugged tread cutter inside octagonal recess
  const makeDiagonalTreadCut = (yMin: number, yMax: number, dirSign: 1 | -1): any => {
    const inset = baseCh + 1.5;
    const rRecess = chamferedRectRing(-outerL / 2 + inset, outerL / 2 - inset, yMin + inset, yMax - inset, cornerCh);
    const clip = extrudeZ(wasm, keep, rRecess, -0.1, treadDepth);
    // Build diagonal bars at ±45° spaced by 5.4 mm, groove width 2.2 mm
    const bars: any[] = [];
    const span = outerL + outerW;
    const cy = (yMin + yMax) / 2;
    for (let u = -span; u <= span; u += 5.4) {
      const strip = box(wasm, keep, u - 1.1, u + 1.1, -span, span, -0.2, treadDepth + 0.1);
      const rot = keep(strip.rotate([0, 0, dirSign > 0 ? 45 : -45]));
      bars.push(keep(rot.translate([0, cy, 0])));
    }
    const grooves = unionAll(wasm, keep, bars);
    return keep(grooves.intersect(clip));
  };

  // =========================================================================
  // BODY 1: BASE (Y in [yBotFront, yBotBack])
  // =========================================================================
  const botOut0 = chamferedRectRing(-outerL / 2 + baseCh, outerL / 2 - baseCh, yBotFront + baseCh, yBotBack - baseCh, cornerCh);
  const botOut1 = chamferedRectRing(-outerL / 2, outerL / 2, yBotFront, yBotBack, cornerCh);
  const botMaleLip = chamferedRectRing(
    -outerL / 2 + wall / 2 + lipClr,
    outerL / 2 - wall / 2 - lipClr,
    yBotFront + wall / 2 + lipClr,
    yBotBack - wall / 2 - lipClr,
    cornerCh,
  );

  const baseAdds: any[] = [
    loftZ(wasm, keep, botOut0, 0, botOut1, baseCh),
    extrudeZ(wasm, keep, botOut1, baseCh, baseH),
    extrudeZ(wasm, keep, botMaleLip, baseH - 0.5, baseH + lipH),
  ];

  // Bidirectional stepped back wall crest on Base
  const baseCrestXZ: Ring = [
    [-stepBaseX, baseCh],
    [stepBaseX, baseCh],
    [stepBaseX, Math.min(baseH, hingeZ)],
    [stepTopX, hingeZ],
    [stepTopX, hingeZ + 0.5],
    [-stepTopX, hingeZ + 0.5],
    [-stepTopX, hingeZ],
    [-stepBaseX, Math.min(baseH, hingeZ)],
  ];
  baseAdds.push(extrudeY(wasm, keep, baseCrestXZ, yBotBack - crestT, yBotBack));

  // Front snap ridge on Base male lip (45° chamfered loft)
  const snapBaseXZ = rectBoxRing(-snapW / 2, snapW / 2, baseH + lipH - 1.5, baseH + lipH);
  const snapPeakXZ = rectBoxRing(-(snapW / 2 - 0.75), snapW / 2 - 0.75, baseH + lipH - 0.85, baseH + lipH - 0.65);
  baseAdds.push(
    loftY(
      wasm,
      keep,
      snapBaseXZ,
      yBotFront + wall / 2 + lipClr + 0.3,
      snapPeakXZ,
      yBotFront + wall / 2 + lipClr - 0.65,
    ),
  );

  // Rugged vertical side ribs on Base (2 left, 2 right)
  baseAdds.push(makeSideRib(1, yBotMid - outerW * 0.27, baseH));
  baseAdds.push(makeSideRib(1, yBotMid + outerW * 0.27, baseH));
  baseAdds.push(makeSideRib(-1, yBotMid - outerW * 0.27, baseH));
  baseAdds.push(makeSideRib(-1, yBotMid + outerW * 0.27, baseH));

  // Bed-anchored outer hinge knuckles (4) + bridged solid-core cylindrical pins (2)
  const botKnuckleYZ: Ring = [
    [knuckleR, 1.5],
    [knuckleR - 1.5, 0],
    [yBotBack - crestT, 0],
    [yBotBack - crestT, hingeZ],
    [-knuckleR, hingeZ],
    ...arcPoints(0, hingeZ, knuckleR, 180, 0, 14, false, true),
  ];
  for (const cx of [hingeX, -hingeX]) {
    baseAdds.push(extrudeX(wasm, keep, botKnuckleYZ, cx - halfHingeW, cx - halfHingeW + knuckleW));
    baseAdds.push(extrudeX(wasm, keep, botKnuckleYZ, cx + halfCenterGap, cx + halfCenterGap + knuckleW));
    baseAdds.push(cylinderX(wasm, keep, pinR, cx - halfHingeW + 0.5, cx + halfHingeW - 0.5, 0, hingeZ, 26));
  }

  let base = unionAll(wasm, keep, baseAdds);

  // Base cuts: cavity + floor chamfer, back step trim, optional front badge recess, optional underside tread
  const botInWall = chamferedRectRing(-innerL / 2, innerL / 2, yBotFront + wall, yBotBack - wall, cornerCh);
  const botInFloor = chamferedRectRing(-innerL / 2 + floorCh, innerL / 2 - floorCh, yBotFront + wall + floorCh, yBotBack - wall - floorCh, cornerCh);
  const baseStepCutXZ: Ring = [
    [-(stepTopX + 0.1), hingeZ],
    [stepTopX + 0.1, hingeZ],
    [stepBaseX + 0.1, Math.max(baseH, hingeZ)],
    [stepBaseX + 0.1, Math.max(baseH, hingeZ) + lipH + 2.0],
    [-(stepBaseX + 0.1), Math.max(baseH, hingeZ) + lipH + 2.0],
    [-(stepBaseX + 0.1), Math.max(baseH, hingeZ)],
  ];
  const baseCuts: any[] = [
    extrudeZ(wasm, keep, botInWall, floorT + floorCh, Math.max(baseH, hingeZ) + lipH + 1.0),
    loftZ(wasm, keep, botInFloor, floorT, botInWall, floorT + floorCh),
    extrudeY(wasm, keep, baseStepCutXZ, yBotBack - wall / 2, yBotBack + 0.5),
  ];

  // Recessed beveled front label/badge frame on Base front wall
  if (spec.badgeRecess && baseH > baseCh + 4.5 && outerL > 16) {
    const lblOut = rectBoxRing(-(outerL / 2 - 3.0), outerL / 2 - 3.0, baseCh + 1.5, baseH - 1.5);
    const lblIn = rectBoxRing(-(outerL / 2 - 3.5), outerL / 2 - 3.5, baseCh + 2.0, baseH - 2.0);
    baseCuts.push(loftY(wasm, keep, lblOut, yBotFront - 0.1, lblIn, yBotFront + 0.4));
  }
  if (spec.tread && outerL > 18 && outerW > 18) {
    baseCuts.push(makeDiagonalTreadCut(yBotFront, yBotBack, 1));
  }
  base = subtractAll(wasm, keep, base, baseCuts);

  // Compartments inside Base
  const usableBotH = Math.max(2, baseH - floorT);
  const divTop = floorT + Math.min(usableBotH - 0.4, usableBotH * spec.dividerHeightRatio);
  const divClip = chamferedRectRing(-innerL / 2 - 0.5, innerL / 2 + 0.5, yBotFront + wall - 0.5, yBotBack - wall + 0.5, cornerCh);
  const dividers = buildDividerGrid(wasm, keep, {
    x0: -innerL / 2,
    x1: innerL / 2,
    y0: yBotFront + wall,
    y1: yBotBack - wall,
    zFloor: floorT,
    zTop: divTop,
    cols: spec.cols,
    rows: spec.rows,
    layout: spec.dividerLayout,
    wallThickness: spec.dividerWall,
    clipRing: divClip,
  });
  if (dividers) base = unionAll(wasm, keep, [base, dividers]);

  // =========================================================================
  // BODY 2: LID (Y in [yTopBack, yTopFront])
  // =========================================================================
  const lidOut0 = chamferedRectRing(-outerL / 2 + baseCh, outerL / 2 - baseCh, yTopBack + baseCh, yTopFront - baseCh, cornerCh);
  const lidOut1 = chamferedRectRing(-outerL / 2, outerL / 2, yTopBack, yTopFront, cornerCh);

  const lidAdds: any[] = [
    loftZ(wasm, keep, lidOut0, 0, lidOut1, baseCh),
    extrudeZ(wasm, keep, lidOut1, baseCh, lidH),
  ];

  // Bidirectional stepped back wall crest on Lid
  const lidCrestXZ: Ring = [
    [-stepBaseX, baseCh],
    [stepBaseX, baseCh],
    [stepBaseX, Math.min(lidH, hingeZ)],
    [stepTopX, hingeZ],
    [stepTopX, hingeZ + 0.5],
    [-stepTopX, hingeZ + 0.5],
    [-stepTopX, hingeZ],
    [-stepBaseX, Math.min(lidH, hingeZ)],
  ];
  lidAdds.push(extrudeY(wasm, keep, lidCrestXZ, yTopBack, yTopBack + crestT));

  // Ergonomic front thumb-lift tab on Lid front wall (built before snap pocket!)
  const tabBaseXZ = rectBoxRing(-(snapW / 2 + 0.4), snapW / 2 + 0.4, Math.max(baseCh + 0.5, lidH - 5.9), lidH - 1.1);
  const tabTipXZ = rectBoxRing(-(snapW / 2 - 1.0), snapW / 2 - 1.0, Math.max(baseCh + 1.5, lidH - 4.5), lidH - 2.5);
  lidAdds.push(loftY(wasm, keep, tabBaseXZ, yTopFront - 0.4, tabTipXZ, yTopFront + 1.0));

  // Rugged side ribs on Lid (aligned 1-to-1 with Base ribs when closed!)
  lidAdds.push(makeSideRib(1, yTopMid - outerW * 0.27, lidH));
  lidAdds.push(makeSideRib(1, yTopMid + outerW * 0.27, lidH));
  lidAdds.push(makeSideRib(-1, yTopMid - outerW * 0.27, lidH));
  lidAdds.push(makeSideRib(-1, yTopMid + outerW * 0.27, lidH));

  // Bed-anchored center hinge barrel knuckles (2 hollow barrels around Base's bridged pins)
  const lidKnuckleOuter: Ring = [
    [-knuckleR, 1.5],
    [-knuckleR + 1.5, 0],
    [yTopBack + crestT, 0],
    [yTopBack + crestT, hingeZ],
    [knuckleR, hingeZ],
    ...arcPoints(0, hingeZ, knuckleR, 0, 180, 14, false, true),
  ];
  const lidKnuckleHole = discRing(0, hingeZ, boreR, 26).slice().reverse();
  for (const cx of [hingeX, -hingeX]) {
    lidAdds.push(
      extrudeX(
        wasm,
        keep,
        [windRing(lidKnuckleOuter, true), windRing(lidKnuckleHole, false)],
        cx - centerKnuckleW / 2,
        cx + centerKnuckleW / 2,
      ),
    );
  }

  let lid = unionAll(wasm, keep, lidAdds);

  // Lid cuts: inner cavity + floor chamfer, female rim groove, back step trim, snap pocket + lead-in, optional tread
  const lidInWall = chamferedRectRing(-innerL / 2, innerL / 2, yTopBack + wall, yTopFront - wall, cornerCh);
  const lidInFloor = chamferedRectRing(-innerL / 2 + floorCh, innerL / 2 - floorCh, yTopBack + wall + floorCh, yTopFront - wall - floorCh, cornerCh);
  const lidFemaleRim = chamferedRectRing(-outerL / 2 + wall / 2, outerL / 2 - wall / 2, yTopBack + wall / 2, yTopFront - wall / 2, cornerCh);
  const lidStepCutXZ: Ring = [
    [-(stepTopX + 0.1), hingeZ],
    [stepTopX + 0.1, hingeZ],
    [stepBaseX + 0.1, Math.max(lidH, hingeZ)],
    [stepBaseX + 0.1, Math.max(lidH, hingeZ) + lipH + 2.0],
    [-(stepBaseX + 0.1), Math.max(lidH, hingeZ) + lipH + 2.0],
    [-(stepBaseX + 0.1), Math.max(lidH, hingeZ)],
  ];

  const snapPktBaseXZ = rectBoxRing(-(snapW / 2 + 0.4), snapW / 2 + 0.4, lidH - lipH - 0.4, lidH - lipH + 1.9);
  const snapPktPeakXZ = rectBoxRing(-(snapW / 2 - 0.7), snapW / 2 - 0.7, lidH - lipH + 0.65, lidH - lipH + 0.85);
  const snapLeadYZ: Ring = [
    [yTopFront - wall / 2 - 0.3, lidH + 0.3],
    [yTopFront - wall / 2 + 0.45, lidH + 0.3],
    [yTopFront - wall / 2 + 0.45, lidH],
    [yTopFront - wall / 2, lidH - 0.45],
    [yTopFront - wall / 2 - 0.3, lidH - 0.45],
  ];

  const lidCuts: any[] = [
    extrudeZ(wasm, keep, lidInWall, floorT + floorCh, Math.max(lidH, hingeZ) + 2.0),
    loftZ(wasm, keep, lidInFloor, floorT, lidInWall, floorT + floorCh),
    extrudeZ(wasm, keep, lidFemaleRim, lidH - lipH, lidH + hingeZ + 1.0),
    extrudeY(wasm, keep, lidStepCutXZ, yTopBack - 0.5, yTopBack + wall / 2),
    loftY(wasm, keep, snapPktBaseXZ, yTopFront - wall / 2 - 0.4, snapPktPeakXZ, yTopFront - wall / 2 + 0.7),
    extrudeX(wasm, keep, snapLeadYZ, -snapW / 2, snapW / 2),
  ];
  // Lid exterior stays clean & flat so lid text, icons, and optional lid patterns sit cleanly without baked-in diagonal grooves.
  lid = subtractAll(wasm, keep, lid, lidCuts);

  const id = (m: any) => m;
  const foldAboutHinge = (m: any, degX: number) => {
    const a = keep(m.translate([0, 0, -hingeZ]));
    const b = keep(a.rotate([degX, 0, 0]));
    return keep(b.translate([0, 0, hingeZ]));
  };

  const artInset = baseCh + 2.0;
  return {
    parts: [
      { id: 'body', name: 'Rugged Base', role: 'body', solid: base, toClosed: id, toOpen: id },
      { id: 'lid', name: 'Rugged Lid', role: 'lid', solid: lid, toClosed: (m) => foldAboutHinge(m, 180), toOpen: (m) => foldAboutHinge(m, 75) },
    ],
    decorFace: {
      targetPart: 'lid',
      width: Math.max(8, outerL - 2 * artInset),
      height: Math.max(8, outerW - 2 * artInset),
      centerX: 0,
      centerY: yTopMid,
      z: 0,
      bedFacing: true,
      cornerStyle: 'chamfer',
      cornerSize: cornerCh,
      maxDepth: Math.min(0.6, floorT - 0.8),
      mirrorYForPrint: true,
    },
    watermarkZone: {
      cx: 0,
      cy: yBotMid,
      zFloor: floorT,
      maxRadius: Math.min(innerL, innerW) * 0.25,
    },
    articulation: {
      durationMs: 620,
      joints: [
        {
          groupId: 'lid',
          pivot: [0, 0, hingeZ],
          axis: [1, 0, 0],
          tracks: [{ start: 0, end: 1, easing: 'easeInOut', angleDeg: -105 }],
        },
      ],
    },
    // Closed, the lid folds onto the base: the box is the base's footprint, floor to lid top. Ribs,
    // knuckles and the thumb tab stand outside it.
    measure: {
      outer: { min: [-outerL / 2, yBotFront, 0], max: [outerL / 2, yBotBack, baseH + lidH] },
      inner: { min: [-innerL / 2, yBotFront + wall, floorT], max: [innerL / 2, yBotBack - wall, baseH + lidH - floorT] },
    },
  };
}
