import type { Keep, Ring } from '@vostok/manifold';
import type { ResolvedSpec } from '../spec';
import {
  arcPoints,
  buildDividerGrid,
  chamferedRectRing,
  discRing,
  cylinderX,
  extrudeX,
  extrudeY,
  extrudeZ,
  loftZ,
  SQRT2,
  subtractAll,
  unionAll,
  windRing,
} from '../primitives';
import type { BuilderResult } from './common';

/**
 * 05c — Sleek Clean Print-in-Place Box (ported 1-to-1 from `05c-pip-clean-patterned.sc`).
 * Features:
 * - Rib-free chamfered exterior designed as a large, clean canvas for full-lid patterns & artwork
 * - Dual-axis 45° bed-edge chamfers (c_x = 1.5 mm, c_y = 3.46 mm) & matching inner floor chamfers
 * - Interlocking male lip with 45° lead-in bevel + deep female skirt recess
 * - Bidirectional stepped back wall at Z_pin = (baseH + lidH)/2 + Z = 0 bed-anchored solid-core hinges
 * - Dual front cylindrical snap beads/grooves + tactile 45° sawtooth thumb grip ridges
 */
export function buildPipClean(wasm: any, keep: Keep, spec: ResolvedSpec): BuilderResult {
  const { innerL, innerW, baseH, lidH, wall, floorT, fitOffset } = spec;
  const cCorner = 1.5;
  const cX = 1.5;
  const cY = Math.min(3.46, Math.min(baseH, lidH) * 0.42);
  const cIn = Math.min(2.0, Math.min(baseH, lidH) * 0.35);

  const lipH = Math.min(3.8, Math.max(2.0, lidH - floorT - 1.5));
  const lipLead = 0.5;
  const skirtH = lipH + 0.2;
  const rimClear = Math.max(0.04, 0.08 + fitOffset * 0.5);

  // Bridged solid-core cylindrical pin hinge
  const hingeOff = 3.0;
  const hingeR = 2.5;
  const pinR = 0.90;
  const hingeClr = Math.max(0.24, 0.30 + fitOffset);
  const hingeAxClr = Math.max(0.28, 0.35 + fitOffset * 0.5);
  const hingeInset = 5.0;

  // Front snap detent closure & thumb grip
  const snapZ = Math.min(1.75, lipH * 0.5);
  const beadR = 0.65;
  const grooveR = 0.75;

  const Lout = innerL + 2 * wall;
  const Wout = innerW + 2 * wall;
  const Zpin = (baseH + lidH) / 2;
  const Rbore = pinR + hingeClr;

  const cInBot = Math.max(0.3, cCorner + cIn * (SQRT2 - 2));
  const cLipTop = Math.max(0.3, cCorner + lipLead * (SQRT2 - 2));

  const hingeW = Math.min(30, (Lout - 2 * hingeInset - 6.0) / 2);
  const knMidW = Math.max(3.0, hingeW / 3 - hingeAxClr);
  const knSideW = Math.max(3.0, (hingeW - knMidW) / 2 - hingeAxClr);
  const XhOut = Lout / 2 - hingeInset;
  const XhIn = XhOut - hingeW;
  const Xhc = (XhIn + XhOut) / 2;

  const stepH = Math.abs(baseH - lidH) / 2;
  const XstepOut = Lout / 2 - wall / 2 - cCorner - 0.1;
  const stepRampMax = Math.max(0.5, XstepOut - XhOut - 0.4);
  const stepRamp = Math.min(Math.max(stepH, 0.5), stepRampMax);
  const XstepIn = XstepOut - stepRamp;

  const gripW = Math.min(20, Lout * 0.25);
  const grooveL = Math.min(15, Math.max(8, Lout * 0.17));
  const beadL = grooveL - 0.4;
  const snapX = Lout * 0.24;

  // =========================================================================
  // PART 1: BOTTOM BODY (sits on Z = 0, Y in [hingeOff .. hingeOff + Wout])
  // =========================================================================
  const botOuter = chamferedRectRing(-Lout / 2, Lout / 2, hingeOff, hingeOff + Wout, cCorner);
  const lipIn = wall / 2 + rimClear;
  const botLipBase = chamferedRectRing(-Lout / 2 + lipIn, Lout / 2 - lipIn, hingeOff + lipIn, hingeOff + Wout - lipIn, cCorner);
  const botLipTop = chamferedRectRing(
    -Lout / 2 + lipIn + lipLead,
    Lout / 2 - lipIn - lipLead,
    hingeOff + lipIn + lipLead,
    hingeOff + Wout - lipIn - lipLead,
    cLipTop,
  );

  const botAdds: any[] = [
    extrudeZ(wasm, keep, botOuter, 0, baseH),
    extrudeZ(wasm, keep, botLipBase, baseH - 0.5, baseH + lipH - lipLead),
    loftZ(wasm, keep, botLipBase, baseH + lipH - lipLead, botLipTop, baseH + lipH),
  ];

  // Bidirectional stepped back wall crest on Bottom
  const botCrestXZ: Ring = [
    [-XstepOut, cY],
    [XstepOut, cY],
    [XstepOut, Math.min(baseH, Zpin)],
    [XstepIn, Zpin],
    [XstepIn, Zpin + 0.5],
    [-XstepIn, Zpin + 0.5],
    [-XstepIn, Zpin],
    [-XstepOut, Math.min(baseH, Zpin)],
  ];
  botAdds.push(extrudeY(wasm, keep, botCrestXZ, hingeOff, hingeOff + wall / 2));

  // Front cylindrical snap beads on Bottom male lip outer face
  const yLipFront = hingeOff + Wout - wall / 2 - rimClear;
  const yBeadCtr = yLipFront - 0.15;
  const zBeadCtr = baseH + snapZ;
  const beadYZ: Ring = [
    [yLipFront - 0.5, zBeadCtr + beadR],
    [yLipFront - 0.5, zBeadCtr - beadR],
    ...arcPoints(yBeadCtr, zBeadCtr, beadR, -90, 90, 10, true, true),
  ];
  botAdds.push(extrudeX(wasm, keep, beadYZ, snapX - beadL / 2, snapX + beadL / 2));
  botAdds.push(extrudeX(wasm, keep, beadYZ, -snapX - beadL / 2, -snapX + beadL / 2));

  // Build base shell & apply bed-edge chamfers BEFORE unioning bed-anchored hinge knuckles
  // (otherwise botChamY1 slices a V-notch right through the hinge bridges!).
  let bottom = unionAll(wasm, keep, botAdds);

  const botChamY1: Ring = [
    [hingeOff - 1, -1],
    [hingeOff + cY + 1, -1],
    [hingeOff - 1, cY + 1],
  ];
  const botChamY2: Ring = [
    [hingeOff + Wout + 1, -1],
    [hingeOff + Wout + 1, cY + 1],
    [hingeOff + Wout - cY - 1, -1],
  ];
  const botChamX1: Ring = [
    [-Lout / 2 - 1, -1],
    [-Lout / 2 + cX + 1, -1],
    [-Lout / 2 - 1, cX + 1],
  ];
  const botChamX2: Ring = [
    [Lout / 2 + 1, -1],
    [Lout / 2 + 1, cX + 1],
    [Lout / 2 - cX - 1, -1],
  ];
  bottom = subtractAll(wasm, keep, bottom, [
    extrudeX(wasm, keep, [windRing(botChamY1, true), windRing(botChamY2, true)], -Lout / 2 - 2, Lout / 2 + 2),
    extrudeY(wasm, keep, [windRing(botChamX1, true), windRing(botChamX2, true)], hingeOff - 2, hingeOff + Wout + 2),
  ]);

  // Bed-anchored Bottom center hinge knuckles (2 hollow knuckles with Ø2.30 bore)
  const botKnOuter: Ring = [
    [-hingeR, 1.5],
    [-hingeR + 1.5, 0],
    [hingeOff + cY + 0.6, 0],
    [hingeOff + 0.6, cY],
    [hingeOff + 0.6, Zpin],
    [hingeR, Zpin],
    ...arcPoints(0, Zpin, hingeR, 0, 180, 14, false, true),
  ];
  const botKnHole = discRing(0, Zpin, Rbore, 24).slice().reverse();
  bottom = unionAll(wasm, keep, [
    bottom,
    extrudeX(wasm, keep, [windRing(botKnOuter, true), windRing(botKnHole, false)], Xhc - knMidW / 2, Xhc + knMidW / 2),
    extrudeX(wasm, keep, [windRing(botKnOuter, true), windRing(botKnHole, false)], -Xhc - knMidW / 2, -Xhc + knMidW / 2),
  ]);

  // Bottom inner cavity + floor chamfer + back step trim
  const botCavFloor = chamferedRectRing(-innerL / 2 + cIn, innerL / 2 - cIn, hingeOff + wall + cIn, hingeOff + wall + innerW - cIn, cInBot);
  const botCavWall = chamferedRectRing(-innerL / 2, innerL / 2, hingeOff + wall, hingeOff + wall + innerW, cCorner);

  const botStepCutXZ: Ring = [
    [-XstepOut, Math.max(baseH, Zpin)],
    [-XstepIn, Zpin],
    [XstepIn, Zpin],
    [XstepOut, Math.max(baseH, Zpin)],
    [XstepOut, Math.max(baseH, Zpin) + lipH + 2.0],
    [-XstepOut, Math.max(baseH, Zpin) + lipH + 2.0],
  ];

  const botCuts: any[] = [
    extrudeZ(wasm, keep, botCavWall, floorT + cIn, Math.max(baseH, Zpin) + lipH + 2.0),
    loftZ(wasm, keep, botCavFloor, floorT, botCavWall, floorT + cIn),
    extrudeY(wasm, keep, botStepCutXZ, hingeOff - 0.5, hingeOff + wall / 2),
  ];
  bottom = subtractAll(wasm, keep, bottom, botCuts);

  // Compartments inside Bottom cavity
  const usableBotH = Math.max(2, baseH - floorT);
  const divTop = floorT + Math.min(usableBotH - 0.4, usableBotH * spec.dividerHeightRatio);
  const divClip = chamferedRectRing(-innerL / 2 - 0.5, innerL / 2 + 0.5, hingeOff + wall - 0.5, hingeOff + wall + innerW + 0.5, cCorner);
  const dividers = buildDividerGrid(wasm, keep, {
    x0: -innerL / 2,
    x1: innerL / 2,
    y0: hingeOff + wall,
    y1: hingeOff + wall + innerW,
    zFloor: floorT,
    zTop: divTop,
    cols: spec.cols,
    rows: spec.rows,
    layout: spec.dividerLayout,
    wallThickness: spec.dividerWall,
    clipRing: divClip,
  });
  if (dividers) bottom = unionAll(wasm, keep, [bottom, dividers]);

  // =========================================================================
  // PART 2: TOP BODY / LID (180° flat open on Z = 0, Y in [-(hingeOff+Wout) .. -hingeOff])
  // =========================================================================
  const topOuter = chamferedRectRing(-Lout / 2, Lout / 2, -(hingeOff + Wout), -hingeOff, cCorner);
  const topAdds: any[] = [extrudeZ(wasm, keep, topOuter, 0, lidH)];

  // Bidirectional stepped back wall crest on Top
  const topCrestXZ: Ring = [
    [-XstepOut, cY],
    [XstepOut, cY],
    [XstepOut, Math.min(lidH, Zpin)],
    [XstepIn, Zpin],
    [XstepIn, Zpin + 0.5],
    [-XstepIn, Zpin + 0.5],
    [-XstepIn, Zpin],
    [-XstepOut, Math.min(lidH, Zpin)],
  ];
  topAdds.push(extrudeY(wasm, keep, topCrestXZ, -hingeOff - wall / 2, -hingeOff));

  // Front tactile sawtooth thumb grip ridges (3 print-safe 45° ribs)
  if (spec.grips) {
    const yFrontTop = -(hingeOff + Wout);
    for (const dz of [2.5, 4.0, 5.5]) {
      const zPeak = lidH - dz;
      if (zPeak - 0.4 > cY) {
        const ribYZ: Ring = [
          [yFrontTop + 0.4, zPeak - 0.35],
          [yFrontTop, zPeak - 0.35],
          [yFrontTop - 0.35, zPeak],
          [yFrontTop, zPeak + 0.75],
          [yFrontTop + 0.4, zPeak + 0.75],
        ];
        topAdds.push(extrudeX(wasm, keep, ribYZ, -gripW / 2, gripW / 2));
      }
    }
  }

  // Build top shell & apply bed-edge chamfers BEFORE unioning bed-anchored hinge knuckles
  // (otherwise topChamY1 slices a V-notch right through the four top hinge bridges!).
  let top = unionAll(wasm, keep, topAdds);

  const topChamY1: Ring = [
    [-hingeOff + 1, -1],
    [-hingeOff + 1, cY + 1],
    [-hingeOff - cY - 1, -1],
  ];
  const topChamY2: Ring = [
    [-(hingeOff + Wout) - 1, -1],
    [-(hingeOff + Wout) + cY + 1, -1],
    [-(hingeOff + Wout) - 1, cY + 1],
  ];
  top = subtractAll(wasm, keep, top, [
    extrudeX(wasm, keep, [windRing(topChamY1, true), windRing(topChamY2, true)], -Lout / 2 - 2, Lout / 2 + 2),
    extrudeY(wasm, keep, [windRing(botChamX1, true), windRing(botChamX2, true)], -(hingeOff + Wout) - 2, -hingeOff + 2),
  ]);

  // Bed-anchored Top outer hinge knuckles (4) + bridged solid-core cylindrical pins (2)
  const topKnYZ: Ring = [
    [hingeR, 1.5],
    [hingeR - 1.5, 0],
    [-(hingeOff + cY + 0.6), 0],
    [-(hingeOff + 0.6), cY],
    [-(hingeOff + 0.6), Zpin],
    [-hingeR, Zpin],
    ...arcPoints(0, Zpin, hingeR, 180, 0, 14, false, true),
  ];
  const pinSpanLen = knMidW + 2 * hingeAxClr + 3.0;
  top = unionAll(wasm, keep, [
    top,
    extrudeX(wasm, keep, topKnYZ, XhOut - knSideW, XhOut),
    extrudeX(wasm, keep, topKnYZ, XhIn, XhIn + knSideW),
    extrudeX(wasm, keep, topKnYZ, -XhIn - knSideW, -XhIn),
    extrudeX(wasm, keep, topKnYZ, -XhOut, -XhOut + knSideW),
    cylinderX(wasm, keep, pinR, XhIn + knSideW - 1.5, XhIn + knSideW - 1.5 + pinSpanLen, 0, Zpin, 24),
    cylinderX(wasm, keep, pinR, -XhOut + knSideW - 1.5, -XhOut + knSideW - 1.5 + pinSpanLen, 0, Zpin, 24),
  ]);

  // Top cuts: inner cavity + ceiling chamfer, female skirt recess, back step trim, snap grooves
  const topCavCeil = chamferedRectRing(-innerL / 2 + cIn, innerL / 2 - cIn, -(hingeOff + wall + innerW) + cIn, -(hingeOff + wall) - cIn, cInBot);
  const topCavWall = chamferedRectRing(-innerL / 2, innerL / 2, -(hingeOff + wall + innerW), -(hingeOff + wall), cCorner);
  const topSkirt = chamferedRectRing(-Lout / 2 + wall / 2, Lout / 2 - wall / 2, -(hingeOff + Wout) + wall / 2, -hingeOff - wall / 2, cCorner);

  const topStepCutXZ: Ring = [
    [-XstepOut, Math.max(lidH, Zpin)],
    [-XstepIn, Zpin],
    [XstepIn, Zpin],
    [XstepOut, Math.max(lidH, Zpin)],
    [XstepOut, Math.max(lidH, Zpin) + 4.0],
    [-XstepOut, Math.max(lidH, Zpin) + 4.0],
  ];

  // Top front snap grooves matching Bottom's snap beads
  const ySkirtFront = -(hingeOff + Wout) + wall / 2;
  const yGrvCtr = ySkirtFront + rimClear + 0.15;
  const zGrvCtr = lidH - snapZ;
  const grooveYZ: Ring = [
    [ySkirtFront + 1.2, zGrvCtr - grooveR],
    [ySkirtFront + 1.2, zGrvCtr + grooveR],
    ...arcPoints(yGrvCtr, zGrvCtr, grooveR, 90, 270, 10, true, true),
  ];

  const topCuts: any[] = [
    extrudeZ(wasm, keep, topCavWall, floorT + cIn, Math.max(lidH, Zpin) + 2.0),
    loftZ(wasm, keep, topCavCeil, floorT, topCavWall, floorT + cIn),
    extrudeZ(wasm, keep, topSkirt, lidH - skirtH, Math.max(lidH, Zpin) + 2.0),
    extrudeY(wasm, keep, topStepCutXZ, -hingeOff - wall / 2, -hingeOff + 0.5),
    extrudeX(wasm, keep, grooveYZ, snapX - grooveL / 2, snapX + grooveL / 2),
    extrudeX(wasm, keep, grooveYZ, -snapX - grooveL / 2, -snapX + grooveL / 2),
  ];
  top = subtractAll(wasm, keep, top, topCuts);

  // Orient so Bottom sits in -Y (front thumb grip facing viewer) and Top sits in +Y (opens away from viewer),
  // matching Rugged Case & Max-Volume Rugged consistently!
  const bottomOriented = keep(bottom.rotate([0, 0, 180]));
  const topOriented = keep(top.rotate([0, 0, 180]));

  const id = (m: any) => m;
  const foldAboutHinge = (m: any, degX: number) => {
    const a = keep(m.translate([0, 0, -Zpin]));
    const b = keep(a.rotate([degX, 0, 0]));
    return keep(b.translate([0, 0, Zpin]));
  };

  const artPadX = cX + 1.5;
  const artPadY = cY + 1.5;
  return {
    parts: [
      { id: 'body', name: 'Box Base', role: 'body', solid: bottomOriented, toClosed: id, toOpen: id },
      { id: 'lid', name: 'Box Lid', role: 'lid', solid: topOriented, toClosed: (m) => foldAboutHinge(m, 180), toOpen: (m) => foldAboutHinge(m, 75) },
    ],
    decorFace: {
      targetPart: 'lid',
      width: Math.max(8, Lout - 2 * artPadX),
      height: Math.max(8, Wout - 2 * artPadY),
      centerX: 0,
      centerY: hingeOff + Wout / 2,
      z: 0,
      bedFacing: true,
      cornerStyle: 'chamfer',
      cornerSize: cCorner,
      maxDepth: Math.min(0.8, floorT - 0.8),
      mirrorYForPrint: true,
    },
    watermarkZone: {
      cx: 0,
      cy: -(hingeOff + Wout / 2),
      zFloor: floorT,
      maxRadius: Math.min(innerL, innerW) * 0.25,
    },
    articulation: {
      durationMs: 620,
      joints: [
        {
          groupId: 'lid',
          pivot: [0, 0, Zpin],
          axis: [1, 0, 0],
          tracks: [{ start: 0, end: 1, easing: 'easeInOut', angleDeg: -105 }],
        },
      ],
    },
    // Closed, the lid folds onto the base, which was turned to -Y: the box is the base's footprint,
    // floor to lid top. Knuckles and grip ridges stand outside it.
    measure: {
      outer: { min: [-Lout / 2, -(hingeOff + Wout), 0], max: [Lout / 2, -hingeOff, baseH + lidH] },
      inner: { min: [-innerL / 2, -(hingeOff + wall + innerW), floorT], max: [innerL / 2, -(hingeOff + wall), baseH + lidH - floorT] },
    },
  };
}
