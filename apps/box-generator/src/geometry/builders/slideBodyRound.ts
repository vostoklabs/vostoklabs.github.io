import type { Keep } from '@vostok/manifold';
import { pocketSleeveClear, type ResolvedSpec } from '../spec';
import {
  box,
  buildDividerGrid,
  carveDepthOf,
  extrudeX,
  extrudeZ,
  loftY,
  loftZ,
  roundedBoxRing,
  subtractAll,
  unionAll,
} from '../primitives';
import type { BuilderResult } from './common';

/**
 * 04a — Rounded Sliding Pillbox (ported 1-to-1 from `04-slide-body.sc`).
 * Full-width rounded beveled pull-cap + narrowed sliding tray with side click detents;
 * open-bottom flanged outer sleeve prints face-down at Z = 0 with zero supports.
 */
export function buildSlideBodyRound(wasm: any, keep: Keep, spec: ResolvedSpec): BuilderResult {
  const { innerL, innerW, innerH, wall, cornerRadius, fitOffset } = spec;
  const capL = 20.0;
  const trayWall = 1.5;
  const trayFloor = 2.0;
  const sleeveWall = Math.max(1.6, Math.min(wall, 2.8));
  // Printed at 0.25 with a 0.45 mm click, the tray would not come out: 0.3, and a gentler click below.
  const clear = pocketSleeveClear(fitOffset);
  const ch = 2.0;
  const seg = 8;

  const trayW = innerW + 2 * trayWall;
  const trayH = innerH + trayFloor;
  const trayL = innerL + 2 * trayWall;
  const outerW = trayW + 2 * (sleeveWall + clear);
  const outerH = trayH + sleeveWall + clear;
  const sleeveL = trayL + sleeveWall + clear;
  const outerR = Math.min(cornerRadius, outerW * 0.42, capL * 0.85);
  const trayR = Math.max(1.5, outerR - sleeveWall - clear);
  const innerR = Math.max(1.0, trayR - trayWall);
  const sleeveY = outerW + 14;

  // Center the whole assembled box around X = 0 for clean viewer framing
  const totalL = capL + sleeveL;
  const xShift = -totalL / 2;
  const capX0 = xShift;
  const capX1 = xShift + capL;
  const trayX0 = capX1;
  const trayX1 = capX1 + trayL;
  const slvX0 = capX1;
  const slvX1 = capX1 + sleeveL;

  // ---- BODY 1: TRAY (upright on Z = 0, centered at Y = 0) ----
  // Pull-cap: rounded on -X nose, trimmed flush at X = capX1 so it seats squarely against sleeve mouth
  const capExtR = outerR;
  const rCap0 = roundedBoxRing(capX0 + ch, capX1 + capExtR, -outerW / 2 + ch, outerW / 2 - ch, Math.max(0.5, capExtR - ch), seg);
  const rCap1 = roundedBoxRing(capX0, capX1 + capExtR, -outerW / 2, outerW / 2, capExtR, seg);
  let cap = unionAll(wasm, keep, [
    loftZ(wasm, keep, rCap0, 0, rCap1, ch),
    extrudeZ(wasm, keep, rCap1, ch, outerH - ch),
    loftZ(wasm, keep, rCap1, outerH - ch, rCap0, outerH),
  ]);
  // Trim flat back shoulder at X = capX1
  cap = subtractAll(wasm, keep, cap, [
    box(wasm, keep, capX1, capX1 + capExtR + 2, -outerW / 2 - 2, outerW / 2 + 2, -1, outerH + 1),
  ]);

  // Pull-cap grip grooves on top & bottom
  if (spec.grips) {
    const gPitch = (capL - 8) / 4;
    const gW = gPitch * 0.6;
    // As deep as the sleeve's top is carved, so a pattern and the grooves end on the same layer.
    const gDepth = carveDepthOf(Math.min(0.6, sleeveWall - 0.8));
    const gYHalf = Math.max(3, outerW / 2 - 4.5);
    const cuts: any[] = [];
    for (let i = 0; i < 4; i++) {
      const gx = capX1 - 1.5 - gPitch / 2 - i * gPitch;
      if (gx - gW / 2 > capX0 + ch + 1) {
        cuts.push(box(wasm, keep, gx - gW / 2, gx + gW / 2, -gYHalf, gYHalf, outerH - gDepth, outerH + 0.5));
        cuts.push(box(wasm, keep, gx - gW / 2, gx + gW / 2, -gYHalf, gYHalf, -0.5, gDepth));
      }
    }
    cap = subtractAll(wasm, keep, cap, cuts);
  }

  // Sliding tray shell with 45° bottom rail chamfers (engaging sleeve's bottom retaining flanges)
  // Extend -X past trayX0 by trayR before trimming at capX1 - 0.8 so the tray walls meet the pull-cap squarely
  // without a pinched rounded gap or overhanging click detent corner.
  const railCh = ch;
  const rTray0 = roundedBoxRing(trayX0 - trayR, trayX1 - railCh, -trayW / 2 + railCh, trayW / 2 - railCh, Math.max(0.5, trayR - railCh), seg);
  const rTray1 = roundedBoxRing(trayX0 - trayR, trayX1, -trayW / 2, trayW / 2, trayR, seg);
  let trayBody = unionAll(wasm, keep, [
    loftZ(wasm, keep, rTray0, 0, rTray1, railCh),
    extrudeZ(wasm, keep, rTray1, railCh, trayH),
  ]);
  // Trim any protrusion past capX1 - 0.8 (embed 0.8 mm into cap for solid union)
  trayBody = subtractAll(wasm, keep, trayBody, [
    box(wasm, keep, capX0 - outerR - 2, capX1 - 0.8, -outerW, outerW, -1, outerH + 1),
  ]);

  // Combine cap + tray body, then cut open cavity with 45° floor chamfer
  let tray = unionAll(wasm, keep, [cap, trayBody]);
  const floorCh = Math.min(1.4, innerH * 0.25);
  const rCavWall = roundedBoxRing(trayX0 + trayWall, trayX1 - trayWall, -innerW / 2, innerW / 2, innerR, seg);
  const rCavFloor = roundedBoxRing(
    trayX0 + trayWall + floorCh,
    trayX1 - trayWall - floorCh,
    -innerW / 2 + floorCh,
    innerW / 2 - floorCh,
    Math.max(0.4, innerR - floorCh * 0.5),
    seg,
  );
  tray = subtractAll(wasm, keep, tray, [
    loftZ(wasm, keep, rCavFloor, trayFloor, rCavWall, trayFloor + floorCh),
    extrudeZ(wasm, keep, rCavWall, trayFloor + floorCh, trayH + 2),
  ]);

  // Side click detent bumps on ±Y tray walls, on the Slide Sleeve's 33° ramp from a 2.4 mm base. This
  // box is flatter than the Slide Sleeve, so its walls are shorter and much stiffer: the Slide Sleeve's
  // 0.45 mm bite printed too hard to open here. At the Normal fit the bump stands 0.25 mm past the
  // sliding gap. The fit moves the bump by half its step, so Loose still clicks (0.15) and Snug
  // (0.27) tightens the slide more than the click.
  const detX = capX1 + 6.0;
  const detZ = outerH / 2;
  const detProtr = 0.55 + fitOffset * 0.5;
  const detBaseHalf = 2.408;
  const detTipHalf = detBaseHalf - (detProtr + 0.2) / Math.tan((33 * Math.PI) / 180);
  const sqXZ = (xC: number, zC: number, h: number): [number, number][] => [
    [xC - h, zC - h],
    [xC + h, zC - h],
    [xC + h, zC + h],
    [xC - h, zC + h],
  ];
  const detPos = loftY(wasm, keep, sqXZ(detX, detZ, detBaseHalf), trayW / 2 - 0.2, sqXZ(detX, detZ, detTipHalf), trayW / 2 + detProtr);
  const detNeg = loftY(wasm, keep, sqXZ(detX, detZ, detBaseHalf), -trayW / 2 + 0.2, sqXZ(detX, detZ, detTipHalf), -trayW / 2 - detProtr);
  const trayAdds: any[] = [tray, detPos, detNeg];

  // Compartments inside tray (cropped below trayH - 0.3 so tray slides smoothly under sleeve roof)
  const divTop = trayFloor + Math.max(2, innerH * spec.dividerHeightRatio - 0.3);
  const clipRing = roundedBoxRing(trayX0 + trayWall - 0.5, trayX1 - trayWall + 0.5, -innerW / 2 - 0.5, innerW / 2 + 0.5, innerR + 0.3, seg);
  const dividers = buildDividerGrid(wasm, keep, {
    x0: trayX0 + trayWall,
    x1: trayX1 - trayWall,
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

  // ---- BODY 2: SLEEVE (face-down on Z = 0, centered at Y = sleeveY) ----
  // Z = 0 is the flat pattern/art-ready top exterior; Z = outerH is the open bottom with 45° inward rails!
  const rSlv0 = roundedBoxRing(slvX0 - outerR, slvX1 - ch, sleeveY - outerW / 2 + ch, sleeveY + outerW / 2 - ch, Math.max(0.5, outerR - ch), seg);
  const rSlv1 = roundedBoxRing(slvX0 - outerR, slvX1, sleeveY - outerW / 2, sleeveY + outerW / 2, outerR, seg);
  let sleeve = unionAll(wasm, keep, [
    loftZ(wasm, keep, rSlv0, 0, rSlv1, ch),
    extrudeZ(wasm, keep, rSlv1, ch, outerH - ch),
    loftZ(wasm, keep, rSlv1, outerH - ch, rSlv0, outerH),
  ]);
  // Trim flat open mouth at X = slvX0
  const sleeveCuts: any[] = [
    box(wasm, keep, slvX0 - outerR - 2, slvX0, sleeveY - outerW / 2 - 2, sleeveY + outerW / 2 + 2, -1, outerH + 1),
  ];

  // Internal sliding channel + open bottom retaining flanges (support-free 45° inward bevel at Z = outerH).
  // The flanges run parallel to the tray's 45° bottom chamfer, `clear` away from it measured square to
  // the slope (clear·√2 across), so they hold the tray in without touching it. They used to be steeper
  // than the chamfer and stood up to 0.55 mm inside the tray along its whole length.
  const chanW = trayW + 2 * clear;
  const chanR = Math.max(0.8, outerR - sleeveWall);
  const railInset = railCh + clear - clear * Math.SQRT2;
  const railZStart = outerH - railInset;
  const rChanMain = roundedBoxRing(slvX0 - chanR - 1, slvX1 - sleeveWall, sleeveY - chanW / 2, sleeveY + chanW / 2, chanR, seg);
  const rChanOpen = roundedBoxRing(
    slvX0 - chanR - 1,
    slvX1 - sleeveWall - railInset,
    sleeveY - (chanW / 2 - railInset),
    sleeveY + (chanW / 2 - railInset),
    Math.max(0.5, chanR - railInset),
    seg,
  );
  // The straight channel runs 0.01 mm into the flanges' loft. Cut to the same height, the two can
  // land a rounding error apart and leave a sheet of no thickness over the whole hollow.
  sleeveCuts.push(extrudeZ(wasm, keep, rChanMain, sleeveWall, railZStart + 0.01));
  sleeveCuts.push(loftZ(wasm, keep, rChanMain, railZStart, rChanOpen, outerH));
  sleeveCuts.push(extrudeZ(wasm, keep, rChanOpen, outerH - 0.1, outerH + 1.5));

  // Matching female detent pockets inside ±Y sleeve walls
  const yInnerSlv = chanW / 2;
  const pktDepth = Math.min(detProtr + 0.12, sleeveWall - 0.65);
  sleeveCuts.push(loftY(wasm, keep, sqXZ(detX, detZ, detBaseHalf + 0.15), sleeveY + yInnerSlv - 0.2, sqXZ(detX, detZ, detTipHalf + 0.15), sleeveY + yInnerSlv + pktDepth));
  sleeveCuts.push(loftY(wasm, keep, sqXZ(detX, detZ, detBaseHalf + 0.15), sleeveY - yInnerSlv + 0.2, sqXZ(detX, detZ, detTipHalf + 0.15), sleeveY - yInnerSlv - pktDepth));

  sleeve = subtractAll(wasm, keep, sleeve, sleeveCuts);

  // Side grip ribs on sleeve outer ±Y walls (45° sloped ends, support-free)
  if (spec.grips) {
    const ribW = 1.0;
    const ribPitch = 3.0;
    const ribProtr = 1.0;
    const ribH = Math.max(2.0, outerH - 2 * ch - 2.0);
    const ribZ0 = outerH / 2 - ribH / 2;
    const ribZ1 = outerH / 2 + ribH / 2;
    const ribStartX = slvX1 - outerR - 1.5 - ribW;
    const ribs: any[] = [sleeve];
    for (let i = 0; i < 4; i++) {
      const rx0 = ribStartX - i * ribPitch;
      if (rx0 < slvX0 + 8) break;
      const pPos: [number, number][] = [
        [sleeveY + outerW / 2 - 0.3, ribZ0],
        [sleeveY + outerW / 2 + ribProtr, ribZ0 + ribProtr],
        [sleeveY + outerW / 2 + ribProtr, ribZ1 - ribProtr],
        [sleeveY + outerW / 2 - 0.3, ribZ1],
      ];
      const pNeg: [number, number][] = [
        [sleeveY - outerW / 2 + 0.3, ribZ0],
        [sleeveY - outerW / 2 + 0.3, ribZ1],
        [sleeveY - outerW / 2 - ribProtr, ribZ1 - ribProtr],
        [sleeveY - outerW / 2 - ribProtr, ribZ0 + ribProtr],
      ];
      ribs.push(extrudeX(wasm, keep, pPos, rx0, rx0 + ribW));
      ribs.push(extrudeX(wasm, keep, pNeg, rx0, rx0 + ribW));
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

  const artPadX = 3.5;
  const artPadY = ch + 2.0;
  return {
    // The pull-cap's bottom has the grip grooves: a pattern there starts past its shoulder.
    bottomPatternFromX: capX1 + 1.5,
    parts: [
      { id: 'body', name: 'Inner Tray', role: 'body', solid: tray, toClosed: id, toOpen: id },
      { id: 'lid', name: 'Outer Sleeve', role: 'lid', solid: sleeve, toClosed: sleeveToClosed, toOpen: sleeveToOpen },
    ],
    decorFace: {
      targetPart: 'lid',
      width: Math.max(8, sleeveL - artPadX - Math.max(artPadX, outerR * 0.6)),
      height: Math.max(8, outerW - 2 * artPadY),
      centerX: (slvX0 + artPadX + slvX1 - Math.max(artPadX, outerR * 0.6)) / 2,
      centerY: sleeveY,
      z: 0,
      bedFacing: true,
      cornerStyle: 'round',
      cornerSize: Math.max(1.0, outerR - artPadY),
      maxDepth: Math.min(0.6, sleeveWall - 0.8),
      mirrorYForPrint: true,
    },
    watermarkZone: {
      cx: (trayX0 + trayX1) / 2,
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
    // Closed, the sleeve covers the tray up to the pull-cap: the box runs from the cap's nose to the
    // sleeve's closed end. The inside is the tray's cavity, up to the tray's rim under the sleeve roof.
    measure: {
      outer: { min: [capX0, -outerW / 2, 0], max: [slvX1, outerW / 2, outerH] },
      inner: { min: [trayX0 + trayWall, -innerW / 2, trayFloor], max: [trayX1 - trayWall, innerW / 2, trayH] },
    },
  };
}
