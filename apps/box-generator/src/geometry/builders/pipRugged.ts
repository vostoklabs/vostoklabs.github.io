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
 * 05a — Print-in-Place Rugged Case (ported 1-to-1 from `05a-pip-rugged.sc`).
 * Features:
 * - Octagonal 45° chamfered shell & matching inner floor/corner chamfers
 * - Tongue-and-groove mating rim seal
 * - Bidirectional 45° stepped back wall at z_hinge = (baseH + lidH) / 2 (works at ANY height ratio!)
 * - Full-height Z = 0 bed-anchored bridged solid-core cylindrical pin hinges
 * - Working S-curve C-hook PIP snap latch(es) (auto 1 latch < 95 mm, 2 latches >= 95 mm)
 * - Side reinforcement ribs & bridge-safe underside perimeter tread
 */
export function buildPipRugged(wasm: any, keep: Keep, spec: ResolvedSpec): BuilderResult {
  const { innerL, innerW, baseH, lidH, wall, floorT, fitOffset, latchCount } = spec;
  const cornerC = Math.min(2.4, wall);
  const baseC = Math.min(1.5, floorT * 0.7);
  const lipH = 1.5;
  const rimClear = Math.max(0.10, 0.15 + fitOffset * 0.6);

  // Bridged solid-core cylindrical pin hinge
  const hingeGap = 10.0;
  const hingeR = 4.0;
  const pinR = 2.0;
  const hingeClear = Math.max(0.24, 0.30 + fitOffset);
  const hingeAxGap = Math.max(0.35, 0.45 + fitOffset * 0.5);
  const knuckleCW = 3.6;
  const knuckleOW = 4.0;

  // Rugged side ribs & underside tread
  const ribT = 1.6;
  const ribW = 5.0;
  const ribCham = 1.0;
  const treadDepth = 0.6;
  const treadW = 2.4;

  // Working C-hook snap latch & lugs
  const latchW = latchCount === 2 ? Math.min(14, Math.max(10, (innerL - 28) / 2)) : 16.0;
  const latchAxGap = Math.max(0.28, 0.35 + fitOffset * 0.5);
  const lugW = 5.0;
  const lugProtr = 6.0;
  const pinOff = 3.2;
  const zPivot = Math.min(5.0, lidH * 0.45);
  const zCatch = Math.min(5.0, baseH * 0.45);
  const pivotPinR = 1.10;
  const pivotBoreR = pivotPinR + Math.max(0.32, 0.40 + fitOffset);
  const catchPinR = 1.50;
  // The jaw is a little wider than the catch pin, so with the lid pressed shut the pin is free to
  // leave it.
  const jawR = catchPinR + Math.max(0.1, 0.15 + fitOffset * 0.25);
  const headR = 2.90;
  const beamZ = Math.max(zPivot + 0.8, 5.80);
  const noseR = 0.50;
  const revR = catchPinR;
  // How far the hook reaches into the catch pin's way out of the jaw. The latch is too stiff to bend,
  // so this is all the snap there is. Pulled up by the lid, the pin
  // must also cross the jaw's and the pivot's play, so the latch holds; pressed shut, it flips open.
  // (0.55 mm here locked the latch shut for good.) Loose and Snug move the jaw and the hook 0.05 mm,
  // a quarter of their step: a whole step would take Snug's hook back toward a reach that locks.
  const noseBite = Math.min(0.15, Math.max(0.03, 0.08 - fitOffset * 0.25));

  // Derived coordinates (1-to-1 from build_05a.js)
  const outerL = innerL + 2 * wall;
  const outerW = innerW + 2 * wall;
  const halfL = outerL / 2;
  const cLoftIn = Math.max(0.4, cornerC - baseC * (2 - SQRT2));

  const yBotBack = -hingeGap / 2;
  const yBotFront = -hingeGap / 2 - outerW;
  const yTopBack = hingeGap / 2;
  const yTopFront = hingeGap / 2 + outerW;

  const zHinge = (baseH + lidH) / 2;
  const hingeX = outerL / 4;
  const pinSpan = knuckleCW + 2 * hingeAxGap;
  const hingeOuterX = hingeX + pinSpan / 2 + knuckleOW;
  const stepBaseX = halfL - cornerC - 0.5;
  const stepTopX = Math.min(
    stepBaseX - 2.0,
    Math.max(hingeOuterX + 0.8, stepBaseX - Math.abs(baseH - lidH) / 2),
  );
  const crestT = Math.max(0.8, wall / 2 - 0.15);

  const lugXIn = latchW / 2 + latchAxGap;
  const lugXOut = lugXIn + lugW;
  const yPiv = yTopFront + pinOff;
  const yCat = yBotFront - pinOff;
  const L_latch = baseH + lidH - zPivot - zCatch;
  const yJaw = yPiv + L_latch;

  const latchCenters = latchCount === 2 ? [-outerL * 0.26, outerL * 0.26] : [0];

  // =========================================================================
  // BODY 1: BOTTOM HALF (Y in [yBotFront, yBotBack])
  // =========================================================================
  const botOut0 = chamferedRectRing(-halfL + baseC, halfL - baseC, yBotFront + baseC, yBotBack - baseC, cLoftIn);
  const botOut1 = chamferedRectRing(-halfL, halfL, yBotFront, yBotBack, cornerC);
  const botTongueOut = chamferedRectRing(
    -halfL + wall / 2 + rimClear,
    halfL - wall / 2 - rimClear,
    yBotFront + wall / 2 + rimClear,
    yBotBack - wall / 2 - rimClear,
    cornerC,
  );
  const botTongueIn = chamferedRectRing(
    -innerL / 2,
    innerL / 2,
    yBotFront + wall,
    yBotBack - wall,
    cornerC,
  ).slice().reverse();

  const botAdds: any[] = [
    loftZ(wasm, keep, botOut0, 0, botOut1, baseC),
    extrudeZ(wasm, keep, botOut1, baseC, baseH),
    extrudeZ(wasm, keep, [botTongueOut, botTongueIn], baseH - 0.2, baseH + lipH),
  ];

  // Side reinforcement ribs on Bottom (±X sides, 2 per side)
  const ribY1 = yBotFront + cornerC + 3.5;
  const ribSpanY = Math.max(0, outerW - 2 * cornerC - 7.0 - ribW);
  const botRibYs = ribSpanY > ribW + 2 ? [ribY1, ribY1 + ribSpanY] : [yBotFront + outerW / 2 - ribW / 2];
  const botRibPos: Ring = [
    [halfL - baseC - 0.2, 0],
    [halfL + ribT - ribCham, 0],
    [halfL + ribT, ribCham],
    [halfL + ribT, baseH],
    [halfL - 0.6, baseH],
    [halfL - 0.6, baseC],
  ];
  const botRibNeg: Ring = [
    [-halfL + baseC + 0.2, 0],
    [-halfL + 0.6, baseC],
    [-halfL + 0.6, baseH],
    [-halfL - ribT, baseH],
    [-halfL - ribT, ribCham],
    [-halfL - ribT + ribCham, 0],
  ];
  for (const ry of botRibYs) {
    botAdds.push(extrudeY(wasm, keep, [windRing(botRibPos, true), windRing(botRibNeg, true)], ry, ry + ribW));
  }

  // Front catch lugs + solid catch pin(s)
  const botLugYZ: Ring = [
    [yBotFront + baseC + 0.2, 0],
    [yBotFront + 0.6, baseC],
    [yBotFront + 0.6, baseH],
    [yBotFront - lugProtr, baseH],
    [yBotFront - lugProtr, ribCham],
    [yBotFront - lugProtr + ribCham, 0],
  ];
  for (const lx of latchCenters) {
    botAdds.push(extrudeX(wasm, keep, botLugYZ, lx + lugXIn, lx + lugXOut));
    botAdds.push(extrudeX(wasm, keep, botLugYZ, lx - lugXOut, lx - lugXIn));
    botAdds.push(cylinderX(wasm, keep, catchPinR, lx - lugXOut + 0.5, lx + lugXOut - 0.5, yCat, zCatch, 24));
  }

  // Bidirectional stepped back wall crest on Bottom (XZ extruded along Y)
  const botCrestXZ: Ring = [
    [-stepBaseX, baseC],
    [stepBaseX, baseC],
    [stepBaseX, Math.min(baseH, zHinge)],
    [stepTopX, zHinge],
    [stepTopX, zHinge + 0.5],
    [-stepTopX, zHinge + 0.5],
    [-stepTopX, zHinge],
    [-stepBaseX, Math.min(baseH, zHinge)],
  ];
  botAdds.push(extrudeY(wasm, keep, botCrestXZ, yBotBack - crestT, yBotBack));

  // Full-height bed-anchored Bottom outer knuckles (4) + bridged solid-core pins (2)
  const botKnuckleYZ: Ring = [
    [hingeR, baseC],
    [hingeR - baseC, 0],
    [yBotBack - baseC - 0.2, 0],
    [yBotBack - crestT, baseC],
    [yBotBack - crestT, zHinge],
    [-hingeR, zHinge],
    ...arcPoints(0, zHinge, hingeR, 180, 0, 14, false, true),
  ];
  for (const sign of [1, -1]) {
    const hx = sign * hingeX;
    botAdds.push(extrudeX(wasm, keep, botKnuckleYZ, hx + pinSpan / 2, hx + pinSpan / 2 + knuckleOW));
    botAdds.push(extrudeX(wasm, keep, botKnuckleYZ, hx - pinSpan / 2 - knuckleOW, hx - pinSpan / 2));
    botAdds.push(cylinderX(wasm, keep, pinR, hx - (pinSpan + knuckleOW) / 2, hx + (pinSpan + knuckleOW) / 2, 0, zHinge, 28));
  }

  let bottom = unionAll(wasm, keep, botAdds);

  // Bottom cuts: inner cavity + floor chamfer, back step trim, optional underside tread
  const botCav0 = chamferedRectRing(-innerL / 2 + baseC, innerL / 2 - baseC, yBotFront + wall + baseC, yBotBack - wall - baseC, cLoftIn);
  const botCav1 = chamferedRectRing(-innerL / 2, innerL / 2, yBotFront + wall, yBotBack - wall, cornerC);
  const botCuts: any[] = [
    extrudeZ(wasm, keep, botCav1, floorT + baseC, Math.max(baseH, zHinge) + lipH + 2.0),
    loftZ(wasm, keep, botCav0, floorT, botCav1, floorT + baseC),
  ];

  // Back step-down trim (cleanly shaves sacrificial 0.5 mm crest cap and steps down outer rim when baseH > lidH)
  const botStepCutXZ: Ring = [
    [-(stepTopX + 0.1), zHinge],
    [stepTopX + 0.1, zHinge],
    [stepBaseX + 0.1, Math.max(baseH, zHinge)],
    [stepBaseX + 0.1, Math.max(baseH, zHinge) + lipH + 3.0],
    [-(stepBaseX + 0.1), Math.max(baseH, zHinge) + lipH + 3.0],
    [-(stepBaseX + 0.1), Math.max(baseH, zHinge)],
  ];
  botCuts.push(extrudeY(wasm, keep, botStepCutXZ, yBotBack - wall / 2, yBotBack + 0.5));

  if (spec.tread && outerL > 20 && outerW > 20) {
    const trOut = chamferedRectRing(-halfL + 4.5, halfL - 4.5, yBotFront + 4.5, yBotBack - 4.5, cornerC);
    const trIn = chamferedRectRing(-halfL + 4.5 + treadW, halfL - 4.5 - treadW, yBotFront + 4.5 + treadW, yBotBack - 4.5 - treadW, cornerC).slice().reverse();
    botCuts.push(extrudeZ(wasm, keep, [trOut, trIn], -0.2, treadDepth));
  }
  bottom = subtractAll(wasm, keep, bottom, botCuts);

  // Compartments inside Bottom cavity
  const usableBotH = Math.max(2, baseH - floorT);
  const divTop = floorT + Math.min(usableBotH - 0.5, usableBotH * spec.dividerHeightRatio);
  const divClip = chamferedRectRing(-innerL / 2 - 0.5, innerL / 2 + 0.5, yBotFront + wall - 0.5, yBotBack - wall + 0.5, cornerC);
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
  if (dividers) bottom = unionAll(wasm, keep, [bottom, dividers]);

  // =========================================================================
  // BODY 2: TOP HALF / LID (Y in [yTopBack, yTopFront])
  // =========================================================================
  const topOut0 = chamferedRectRing(-halfL + baseC, halfL - baseC, yTopBack + baseC, yTopFront - baseC, cLoftIn);
  const topOut1 = chamferedRectRing(-halfL, halfL, yTopBack, yTopFront, cornerC);

  const topAdds: any[] = [
    loftZ(wasm, keep, topOut0, 0, topOut1, baseC),
    extrudeZ(wasm, keep, topOut1, baseC, lidH),
  ];

  // Side reinforcement ribs on Top
  const topRibY1 = yTopBack + cornerC + 3.5;
  const topRibYs = ribSpanY > ribW + 2 ? [topRibY1, topRibY1 + ribSpanY] : [yTopBack + outerW / 2 - ribW / 2];
  const topRibPos: Ring = [
    [halfL - baseC - 0.2, 0],
    [halfL + ribT - ribCham, 0],
    [halfL + ribT, ribCham],
    [halfL + ribT, lidH],
    [halfL - 0.6, lidH],
    [halfL - 0.6, baseC],
  ];
  const topRibNeg: Ring = [
    [-halfL + baseC + 0.2, 0],
    [-halfL + 0.6, baseC],
    [-halfL + 0.6, lidH],
    [-halfL - ribT, lidH],
    [-halfL - ribT, ribCham],
    [-halfL - ribT + ribCham, 0],
  ];
  for (const ry of topRibYs) {
    topAdds.push(extrudeY(wasm, keep, [windRing(topRibPos, true), windRing(topRibNeg, true)], ry, ry + ribW));
  }

  // Front pivot lugs + solid pivot pin(s)
  const topLugYZ: Ring = [
    [yTopFront - baseC - 0.2, 0],
    [yTopFront + lugProtr - ribCham, 0],
    [yTopFront + lugProtr, ribCham],
    [yTopFront + lugProtr, lidH],
    [yTopFront - 0.6, lidH],
    [yTopFront - 0.6, baseC],
  ];
  for (const lx of latchCenters) {
    topAdds.push(extrudeX(wasm, keep, topLugYZ, lx + lugXIn, lx + lugXOut));
    topAdds.push(extrudeX(wasm, keep, topLugYZ, lx - lugXOut, lx - lugXIn));
    topAdds.push(cylinderX(wasm, keep, pivotPinR, lx - lugXOut + 0.5, lx + lugXOut - 0.5, yPiv, zPivot, 24));
  }

  // Bidirectional stepped back wall crest on Top
  const topCrestXZ: Ring = [
    [-stepBaseX, baseC],
    [stepBaseX, baseC],
    [stepBaseX, Math.min(lidH, zHinge)],
    [stepTopX, zHinge],
    [stepTopX, zHinge + 0.5],
    [-stepTopX, zHinge + 0.5],
    [-stepTopX, zHinge],
    [-stepBaseX, Math.min(lidH, zHinge)],
  ];
  topAdds.push(extrudeY(wasm, keep, topCrestXZ, yTopBack, yTopBack + crestT));

  // Full-height bed-anchored Top center knuckles with PIP bore!
  const topKnuckleOuter: Ring = [
    [-hingeR, baseC],
    [-hingeR + baseC, 0],
    [yTopBack + baseC + 0.2, 0],
    [yTopBack + crestT, baseC],
    [yTopBack + crestT, zHinge],
    [hingeR, zHinge],
    ...arcPoints(0, zHinge, hingeR, 0, 180, 14, false, true),
  ];
  const topKnuckleHole = discRing(0, zHinge, pinR + hingeClear, 26).slice().reverse();
  for (const sign of [1, -1]) {
    const hx = sign * hingeX;
    topAdds.push(
      extrudeX(
        wasm,
        keep,
        [windRing(topKnuckleOuter, true), windRing(topKnuckleHole, false)],
        hx - knuckleCW / 2,
        hx + knuckleCW / 2,
      ),
    );
  }

  let top = unionAll(wasm, keep, topAdds);

  // Top cuts: inner cavity + floor chamfer, female groove rim, back step trim, optional tread (skip tread if lid has decoration so art stays flat!)
  const topCav0 = chamferedRectRing(-innerL / 2 + baseC, innerL / 2 - baseC, yTopBack + wall + baseC, yTopFront - wall - baseC, cLoftIn);
  const topCav1 = chamferedRectRing(-innerL / 2, innerL / 2, yTopBack + wall, yTopFront - wall, cornerC);
  const topGroove = chamferedRectRing(-halfL + wall / 2, halfL - wall / 2, yTopBack + wall / 2, yTopFront - wall / 2, cornerC);
  const topStepCutXZ: Ring = [
    [-(stepTopX + 0.1), zHinge],
    [stepTopX + 0.1, zHinge],
    [stepBaseX + 0.1, Math.max(lidH, zHinge)],
    [stepBaseX + 0.1, Math.max(lidH, zHinge) + lipH + 3.0],
    [-(stepBaseX + 0.1), Math.max(lidH, zHinge) + lipH + 3.0],
    [-(stepBaseX + 0.1), Math.max(lidH, zHinge)],
  ];
  const topCuts: any[] = [
    extrudeZ(wasm, keep, topCav1, floorT + baseC, Math.max(lidH, zHinge) + 2.0),
    loftZ(wasm, keep, topCav0, floorT, topCav1, floorT + baseC),
    extrudeZ(wasm, keep, topGroove, lidH - lipH - 0.2, lidH + 1.0),
    extrudeY(wasm, keep, topStepCutXZ, yTopBack - 0.5, yTopBack + wall / 2),
  ];
  if (spec.tread && outerL > 20 && outerW > 20) {
    const trOut = chamferedRectRing(-halfL + 4.5, halfL - 4.5, yTopBack + 4.5, yTopFront - 4.5, cornerC);
    const trIn = chamferedRectRing(-halfL + 4.5 + treadW, halfL - 4.5 - treadW, yTopBack + 4.5 + treadW, yTopFront - 4.5 - treadW, cornerC).slice().reverse();
    topCuts.push(extrudeZ(wasm, keep, [trOut, trIn], -0.2, treadDepth));
  }
  top = subtractAll(wasm, keep, top, topCuts);

  // =========================================================================
  // BODY 3: WORKING S-CURVE C-HOOK SNAP LATCH (1 or 2)
  // =========================================================================
  const hd45 = (headR * SQRT2) / 2;
  const jw45 = (jawR * SQRT2) / 2;
  // The jaw arc ends at jawAng, where the reverse arc of the hook's neck takes over. Its innermost
  // point stands noseBite into the way the pin leaves: straight out of the jaw, bending toward the
  // pivot (radius L_latch) as it rises.
  const revD = jawR + revR;
  let jawAng = Math.acos(Math.min(1, (catchPinR - noseBite + revR) / revD));
  for (let i = 0; i < 3; i++) {
    const rise = revD * Math.sin(jawAng);
    jawAng = Math.acos(Math.min(1, (catchPinR - noseBite + revR - (rise * rise) / (2 * L_latch)) / revD));
  }
  const jawAngDeg = (jawAng * 180) / Math.PI;
  const revCx = yJaw + revD * Math.cos(jawAng);
  const revCz = zPivot + revD * Math.sin(jawAng);
  const noseAng = (168 * Math.PI) / 180;
  const noseCx = revCx + (revR - noseR) * Math.cos(noseAng);
  const noseCz = revCz + (revR - noseR) * Math.sin(noseAng);
  const nose45 = (noseR * SQRT2) / 2;
  // The tab past the jaw is what a fingernail pulls: 3 mm past the pin, ending 0.4 mm over the table
  // when the box is shut.
  const yLatchEnd = yJaw + Math.min(catchPinR + 3.0, zCatch - 0.4);
  const zCamEnd = Math.max(2.6, noseCz + nose45 - (yLatchEnd - (noseCx + nose45)));

  const stepY = yPiv + 1.0 + Math.max(0, zPivot + headR - beamZ);
  const jawRampY = Math.max(stepY + 0.5, yJaw - jw45 - Math.max(0, beamZ - (zPivot - jw45)));

  // Exact single closed outer profile of the S-curve C-hook latch in YZ ([y, z])
  const latchProfile: Ring = [
    // Pivot head arc CW from -135° through 180° to +90°
    ...arcPoints(yPiv, zPivot, headR, 225, 90, 14, true, true),
    // Top of pivot head -> 45° step -> beam top -> 45° C-jaw lead-in
    [yPiv + 1.0, zPivot + headR],
    [stepY, beamZ],
    [jawRampY, beamZ],
    // C-jaw circular catch pocket CCW from 225° through bottom (270°) to jawAng (past 360°)
    ...arcPoints(yJaw, zPivot, jawR, 225, 360 + jawAngDeg, 14, true, true),
    // Reverse S-curve snap neck CW from 180° + jawAng to 168°
    ...arcPoints(revCx, revCz, revR, 180 + jawAngDeg, 168, 8, false, true),
    // Rounded snap-nose tip CW from 168° over top to 45°
    ...arcPoints(noseCx, noseCz, noseR, 168, 45, 8, false, true),
    // 45° outer cam slope -> front vertical tip -> 45° lift bevel -> flat bed -> 45° pivot-head slope
    [yLatchEnd, zCamEnd],
    [yLatchEnd, 2.2],
    [yLatchEnd - 2.2, 0],
    [Math.max(yPiv + 0.5, yPiv + zPivot - 2 * hd45), 0],
  ];
  const latchHole = discRing(yPiv, zPivot, pivotBoreR, 24).slice().reverse();

  const latchSolids: any[] = [];
  for (const lx of latchCenters) {
    let singleLatch = extrudeX(
      wasm,
      keep,
      [windRing(latchProfile, true), windRing(latchHole, false)],
      lx - latchW / 2,
      lx + latchW / 2,
    );
    // 45° bottom side chamfers (anti-elephant's-foot)
    const chPos: Ring = windRing([
      [lx + latchW / 2 - 0.8, -0.1],
      [lx + latchW / 2 + 0.2, -0.1],
      [lx + latchW / 2 + 0.2, 0.8],
    ], true);
    const chNeg: Ring = windRing([
      [lx - latchW / 2 + 0.8, -0.1],
      [lx - latchW / 2 - 0.2, 0.8],
      [lx - latchW / 2 - 0.2, -0.1],
    ], true);
    singleLatch = subtractAll(wasm, keep, singleLatch, [
      extrudeY(wasm, keep, [chPos, chNeg], yPiv - headR - 1, yLatchEnd + 1),
    ]);
    latchSolids.push(singleLatch);
  }
  const latch = unionAll(wasm, keep, latchSolids);

  // ---- POSES (exact hinge & latch kinematics!) ----
  const id = (m: any) => m;
  const foldAboutHinge = (m: any, degX: number) => {
    const a = keep(m.translate([0, 0, -zHinge]));
    const b = keep(a.rotate([degX, 0, 0]));
    return keep(b.translate([0, 0, zHinge]));
  };
  const topToClosed = (m: any) => foldAboutHinge(m, 180);
  const topToOpen = (m: any) => foldAboutHinge(m, 75);

  const latchToClosed = (m: any) => {
    // Swing 90° around pivot pin (yPiv, zPivot), then fold 180° with Top around hinge!
    const p0 = keep(m.translate([0, -yPiv, -zPivot]));
    const p1 = keep(p0.rotate([90, 0, 0]));
    const p2 = keep(p1.translate([0, yPiv, zPivot]));
    return foldAboutHinge(p2, 180);
  };
  const latchToOpen = (m: any) => {
    // Slight relaxed dangle + open with Top
    const p0 = keep(m.translate([0, -yPiv, -zPivot]));
    const p1 = keep(p0.rotate([-15, 0, 0]));
    const p2 = keep(p1.translate([0, yPiv, zPivot]));
    return foldAboutHinge(p2, 75);
  };

  // Safe flat lid art zone inside the tread groove (or full lid minus bottom chamfer if tread is off)
  const artInset = spec.tread ? 4.5 + treadW + 1.5 : baseC + 2.5;
  return {
    parts: [
      { id: 'body', name: 'Rugged Base', role: 'body', solid: bottom, toClosed: id, toOpen: id },
      { id: 'lid', name: 'Rugged Lid', role: 'lid', solid: top, toClosed: topToClosed, toOpen: topToOpen },
      { id: 'latch', name: latchCount === 2 ? 'Snap Latches' : 'Snap Latch', role: 'latch', solid: latch, toClosed: latchToClosed, toOpen: latchToOpen },
    ],
    decorFace: {
      targetPart: 'lid',
      width: Math.max(8, outerL - 2 * artInset),
      height: Math.max(8, outerW - 2 * artInset),
      centerX: 0,
      centerY: (yTopBack + yTopFront) / 2,
      z: 0,
      bedFacing: true,
      cornerStyle: 'chamfer',
      cornerSize: Math.max(0.5, cornerC),
      maxDepth: Math.min(0.8, floorT - 1.0),
      mirrorYForPrint: true,
    },
    watermarkZone: {
      cx: 0,
      cy: (yBotFront + yBotBack) / 2,
      zFloor: floorT,
      maxRadius: Math.min(innerL, innerW) * 0.26,
    },
    articulation: {
      durationMs: 780,
      joints: [
        {
          groupId: 'lid',
          pivot: [0, 0, zHinge],
          axis: [1, 0, 0],
          tracks: [{ start: 0.28, end: 1.0, easing: 'easeInOut', angleDeg: -105 }],
        },
        {
          groupId: 'latch',
          parent: 'lid',
          pivot: [0, -yPiv, baseH + lidH - zPivot],
          axis: [1, 0, 0],
          tracks: [
            { start: 0.0, end: 0.32, easing: 'snapOut', angleDeg: -65 },
            { start: 0.32, end: 1.0, easing: 'easeInOut', angleDeg: -40 },
          ],
        },
      ],
    },
    // Closed, the lid folds onto the base: the box is the base's footprint, floor to lid top. Ribs,
    // knuckles, lugs and latch stand outside it.
    measure: {
      outer: { min: [-halfL, yBotFront, 0], max: [halfL, yBotBack, baseH + lidH] },
      inner: { min: [-innerL / 2, yBotFront + wall, floorT], max: [innerL / 2, yBotBack - wall, baseH + lidH - floorT] },
    },
  };
}
