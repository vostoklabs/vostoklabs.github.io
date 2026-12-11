import type { Keep } from '@vostok/manifold';
import type { ResolvedSpec } from '../spec';
import {
  arcPoints,
  box,
  buildDividerGrid,
  extrudeX,
  extrudeY,
  extrudeZ,
  loftZ,
  roundedBoxRing,
  subtractAll,
  unionAll,
  windRing,
} from '../primitives';
import type { BuilderResult } from './common';

/**
 * 03a — Compact EDC Slide-Lid Box (ported 1-to-1 from `03a-slide-lid-edc.sc`).
 * Outward 45° flared snap-bead lip + dual ±X rim detent notches; sliding cap with
 * internal 45° hook ramp, underside dome detent, ribbed side grips & flat bed-facing art zone.
 */
export function buildSlideLidEdc(wasm: any, keep: Keep, spec: ResolvedSpec): BuilderResult {
  const { innerL, innerW, innerH, wall, cornerRadius, fitOffset } = spec;
  const bottomT = Math.max(1.0, Math.min(wall, 1.6));
  const flare = 0.8;
  const lipBandH = 0.92;
  const notchW = 6.0;
  const notchDepth = 0.70;
  const detentL = 4.2;
  const detentW = 3.4;
  // The reference cap's dome is 1.05 mm tall, on a body with a 1.0 mm wall. The closed-end wall it
  // climbs here is 1.4 mm by default, nearly three times as stiff, and at 1.05 the cap would not
  // come off. 0.6 leaves 0.32 mm to snap over past the cap's own vertical play (0.08 + clear),
  // on a 32° flank where 1.05 met the wall at 53°.
  const detentH = 0.6;
  const detentInset = 2.0;
  const clear = Math.max(0.14, 0.20 + fitOffset);
  const wallClear = Math.max(0.10, 0.15 + fitOffset * 0.7);
  const lidTop = 1.2;
  const lidWall = 1.0;
  const railGrooveH = 1.0;
  const tipFlat = 0.40;
  const capTopCh = 0.35;
  const seg = 8;

  const outerL = innerL + 2 * wall;
  const outerW = innerW + 2 * wall;
  const bodyH = innerH + bottomT;
  const lipL = outerL + 2 * flare;
  const lipW = outerW + 2 * flare;
  const lipR = cornerRadius + flare;

  const grooveL = lipL + 2 * clear;
  const grooveW = lipW + 2 * clear;
  const grooveR = lipR + clear;
  const noseL = outerL + 2 * wallClear;
  const noseW = outerW + 2 * wallClear;
  const noseR = cornerRadius + wallClear;
  const capL = grooveL + 2 * lidWall;
  const capW = grooveW + 2 * lidWall;
  const capR = grooveR + lidWall;

  const hookRampH = flare + clear - wallClear;
  const zOuterBevel = lidTop + railGrooveH + lidWall * 0.4142;
  const outerBevelH = lidWall + hookRampH - tipFlat;
  const capH = zOuterBevel + outerBevelH;
  const ribDepth = 1.0;
  const bedGap = 10.0;
  const capY = lipW / 2 + capW / 2 + ribDepth + bedGap;

  // ---- BODY (upright on Z = 0, centered at (0, 0)) ----
  const botCh = Math.min(1.2, bottomT * 0.9);
  const zFlare0 = bodyH - lipBandH - flare;
  const zFlare1 = bodyH - lipBandH;

  const rBot0 = roundedBoxRing(-outerL / 2 + botCh, outerL / 2 - botCh, -outerW / 2 + botCh, outerW / 2 - botCh, Math.max(0.4, cornerRadius - botCh), seg);
  const rBody = roundedBoxRing(-outerL / 2, outerL / 2, -outerW / 2, outerW / 2, cornerRadius, seg);
  const rLip = roundedBoxRing(-lipL / 2, lipL / 2, -lipW / 2, lipW / 2, lipR, seg);

  let body = unionAll(wasm, keep, [
    loftZ(wasm, keep, rBot0, 0, rBody, botCh),
    extrudeZ(wasm, keep, rBody, botCh, zFlare0),
    loftZ(wasm, keep, rBody, zFlare0, rLip, zFlare1),
    extrudeZ(wasm, keep, rLip, zFlare1, bodyH),
  ]);

  // Cavity + optional floor scoop
  const innerR = Math.max(0.5, cornerRadius - wall);
  const rCavWall = roundedBoxRing(-innerL / 2, innerL / 2, -innerW / 2, innerW / 2, innerR, seg);
  const scoop = spec.floorScoop ? Math.min(1.6, innerH * 0.2, innerL * 0.14, innerW * 0.14) : 0;
  const bodyCuts: any[] = [];
  if (scoop > 0.2) {
    const rCavFloor = roundedBoxRing(-innerL / 2 + scoop, innerL / 2 - scoop, -innerW / 2 + scoop, innerW / 2 - scoop, Math.max(0.4, innerR - scoop * 0.5), seg);
    bodyCuts.push(loftZ(wasm, keep, rCavFloor, bottomT, rCavWall, bottomT + scoop));
    bodyCuts.push(extrudeZ(wasm, keep, rCavWall, bottomT + scoop, bodyH + 1));
  } else {
    bodyCuts.push(extrudeZ(wasm, keep, rCavWall, bottomT, bodyH + 1));
  }

  // Dual arched ±X rim detent notches: the rim's top is rounded down in an arc, from full height
  // 0.4 mm outside the cavity wall to notchDepth at the lip's outer edge, notchW wide. The cap's
  // dome bump rides over the rim here as the cap slides off and on.
  const nx0 = innerL / 2 + 0.4;
  const nx1 = lipL / 2 + 0.2;
  const nxm = (nx0 + nx1) / 2;
  const nzm = bodyH - notchDepth * 0.28;
  // Circle through (nx0, bodyH), (nxm, nzm), (nx1, bodyH - notchDepth)
  const [ax, az, bx, bz, cx, cz] = [nx0, bodyH, nxm, nzm, nx1, bodyH - notchDepth];
  const dd = 2 * (ax * (bz - cz) + bx * (cz - az) + cx * (az - bz));
  const ncx = ((ax * ax + az * az) * (bz - cz) + (bx * bx + bz * bz) * (cz - az) + (cx * cx + cz * cz) * (az - bz)) / dd;
  const ncz = ((ax * ax + az * az) * (cx - bx) + (bx * bx + bz * bz) * (ax - cx) + (cx * cx + cz * cz) * (bx - ax)) / dd;
  const nr = Math.hypot(ax - ncx, az - ncz);
  const a0 = (Math.atan2(az - ncz, ax - ncx) * 180) / Math.PI;
  const a1 = (Math.atan2(cz - ncz, cx - ncx) * 180) / Math.PI;
  const notchArc = arcPoints(ncx, ncz, nr, a0, a1, 10);
  const notchProfile: [number, number][] = [...notchArc, [nx1 + 1, bodyH - notchDepth], [nx1 + 1, bodyH + 1], [nx0, bodyH + 1]];
  for (const s of [1, -1]) {
    bodyCuts.push(extrudeY(wasm, keep, notchProfile.map(([x, z]): [number, number] => [s * x, z]), -notchW / 2, notchW / 2));
  }
  body = subtractAll(wasm, keep, body, bodyCuts);

  // Compartments
  const divTop = bottomT + Math.max(2, innerH * spec.dividerHeightRatio - 0.4);
  const clipRing = roundedBoxRing(-innerL / 2 - 0.5, innerL / 2 + 0.5, -innerW / 2 - 0.5, innerW / 2 + 0.5, innerR + 0.3, seg);
  const dividers = buildDividerGrid(wasm, keep, {
    x0: -innerL / 2,
    x1: innerL / 2,
    y0: -innerW / 2,
    y1: innerW / 2,
    zFloor: bottomT,
    zTop: Math.min(divTop, bodyH - 0.5),
    cols: spec.cols,
    rows: spec.rows,
    layout: spec.dividerLayout,
    wallThickness: spec.dividerWall,
    clipRing,
  });
  // Dividers stay clear of the cap's dome detent where it hangs and where it travels out over the +X wall
  const detentPath = box(wasm, keep, innerL / 2 - detentInset - detentL / 2 - 0.5, innerL / 2 + 0.5, -detentW / 2 - 0.5, detentW / 2 + 0.5, bodyH - detentH - 0.3, bodyH + 1);
  if (dividers) body = unionAll(wasm, keep, [body, subtractAll(wasm, keep, dividers, [detentPath])]);

  // ---- SLIDE CAP (face-down at Z = 0, centered at Y = capY) ----
  const rCap0 = roundedBoxRing(-capL / 2 + capTopCh, capL / 2 - capTopCh, capY - capW / 2 + capTopCh, capY + capW / 2 - capTopCh, Math.max(0.5, capR - capTopCh), seg);
  const rCap = roundedBoxRing(-capL / 2, capL / 2, capY - capW / 2, capY + capW / 2, capR, seg);
  const bevelIn = outerBevelH;
  const rCapTop = roundedBoxRing(-capL / 2 + bevelIn, capL / 2 - bevelIn, capY - capW / 2 + bevelIn, capY + capW / 2 - bevelIn, Math.max(0.5, capR - bevelIn), seg);

  let cap = unionAll(wasm, keep, [
    loftZ(wasm, keep, rCap0, 0, rCap, capTopCh),
    extrudeZ(wasm, keep, rCap, capTopCh, zOuterBevel),
    loftZ(wasm, keep, rCap, zOuterBevel, rCapTop, capH),
  ]);

  // Internal sliding channel cuts (open on -X end so the cap slides over the body along X)
  const capCuts: any[] = [];

  // 1. Wide rail groove for flared lip (Z = lidTop .. lidTop + railGrooveH)
  const rGroove = roundedBoxRing(-grooveL / 2, grooveL / 2, capY - grooveW / 2, capY + grooveW / 2, grooveR, seg);
  capCuts.push(extrudeZ(wasm, keep, rGroove, lidTop, lidTop + railGrooveH));
  // Open -X mouth of wide groove
  capCuts.push(box(wasm, keep, -capL / 2 - 1, -grooveL / 2 + grooveR, capY - grooveW / 2, capY + grooveW / 2, lidTop, lidTop + railGrooveH));

  // 2. 45° internal undercut hook ramp (Z = lidTop + railGrooveH .. +hookRampH)
  const rNose = roundedBoxRing(-noseL / 2, noseL / 2, capY - noseW / 2, capY + noseW / 2, noseR, seg);
  capCuts.push(loftZ(wasm, keep, rGroove, lidTop + railGrooveH, rNose, lidTop + railGrooveH + hookRampH));
  // Open -X mouth of hook ramp (45° beveled slide entry along -X)
  const rampMouthBot = [
    [-capL / 2 - 1, capY - grooveW / 2],
    [-grooveL / 2 + grooveR, capY - grooveW / 2],
    [-grooveL / 2 + grooveR, capY + grooveW / 2],
    [-capL / 2 - 1, capY + grooveW / 2],
  ] as [number, number][];
  const rampMouthTop = [
    [-capL / 2 - 1, capY - noseW / 2],
    [-noseL / 2 + noseR, capY - noseW / 2],
    [-noseL / 2 + noseR, capY + noseW / 2],
    [-capL / 2 - 1, capY + noseW / 2],
  ] as [number, number][];
  capCuts.push(loftZ(wasm, keep, rampMouthBot, lidTop + railGrooveH, rampMouthTop, lidTop + railGrooveH + hookRampH));

  // 3. Narrow nose bore above hook ramp (Z = lidTop + railGrooveH + hookRampH .. capH + 1)
  capCuts.push(extrudeZ(wasm, keep, rNose, lidTop + railGrooveH + hookRampH, capH + 1));
  capCuts.push(box(wasm, keep, -capL / 2 - 1, -noseL / 2 + noseR, capY - noseW / 2, capY + noseW / 2, lidTop + railGrooveH + hookRampH, capH + 1));

  // 4. Open -X end wall completely above lidTop so cap slides onto flared lip cleanly
  const mouthCutX = -outerL / 2 + cornerRadius + 4.0;
  capCuts.push(box(wasm, keep, -capL / 2 - 1, mouthCutX, capY - noseW / 2, capY + noseW / 2, lidTop, capH + 1));

  cap = subtractAll(wasm, keep, cap, capCuts);

  // Underside click detent: a dome (circular segment detentL long, detentH tall, detentW wide) on the
  // ceiling at the cap's closed (+X) end, detentInset in from the cavity wall. Closed, it hangs in the
  // cavity behind the +X end wall; opening, it climbs over that wall through the rim notch.
  const detX = innerL / 2 - detentInset;
  const domeR = (detentL * detentL / 4 + detentH * detentH) / (2 * detentH);
  const domeZc = lidTop + detentH - domeR;
  const domeA = (Math.asin(detentL / 2 / domeR) * 180) / Math.PI;
  const domeXZ: [number, number][] = [
    [detX - detentL / 2, lidTop - 0.2],
    [detX + detentL / 2, lidTop - 0.2],
    ...arcPoints(detX, domeZc, domeR, 90 - domeA, 90 + domeA, 16),
  ];
  const detentBump = extrudeY(wasm, keep, domeXZ, capY - detentW / 2, capY + detentW / 2);

  const capAdditions: any[] = [cap, detentBump];

  // A ribbed grip patch on each ±Y outer wall at the end away from the click, where the thumb
  // pushes the cap off: eight low ribs with flat tops and 45° flanks, so it finds texture and no edge
  // (1 mm square fins cut like a blade). They run the side's whole height, up the wall from a 45°
  // foot (no supports) and on over the top bevel.
  if (spec.grips) {
    const ribProtr = 0.35;
    const ribTop = 0.5;
    const ribPitch = 1.6;
    const ribBase = ribTop + 2 * ribProtr;
    const count = Math.max(4, Math.min(8, Math.floor((capL - 2 * capR - 4) / ribPitch)));
    const x0 = -capL / 2 + capR + 1.3;
    const back = -(outerBevelH + 0.4);
    for (const side of [1, -1]) {
      const yW = capY + side * capW / 2;
      const across = (d: number) => yW + side * d;
      // Seen from above: each rib a trapezoid ribProtr proud, its back deep in the wall.
      const ribs: [number, number][][] = [];
      for (let i = 0; i < count; i++) {
        const a = x0 + i * ribPitch;
        const ring: [number, number][] = [
          [a, back],
          [a + ribBase, back],
          [a + ribBase, 0],
          [a + ribProtr + ribTop, ribProtr],
          [a + ribProtr, ribProtr],
          [a, 0],
        ];
        ribs.push(windRing(ring.map(([x, d]): [number, number] => [x, across(d)]), true));
      }
      // Seen from the end: the cap's side ribProtr further out, from a 45° foot to the top. Its inner
      // edge follows the side 0.3 mm in, so no rib reaches the channel the body's lip slides in.
      const yz: [number, number][] = [
        [across(-0.3), capTopCh],
        [across(ribProtr), capTopCh + ribProtr + 0.3],
        [across(ribProtr), zOuterBevel],
        [across(ribProtr - outerBevelH), capH],
        [across(-0.3 - outerBevelH), capH],
        [across(-0.3), zOuterBevel],
      ];
      const band = extrudeZ(wasm, keep, ribs, capTopCh, capH);
      capAdditions.push(keep(band.intersect(extrudeX(wasm, keep, yz, -capL / 2, capL / 2))));
    }
  }
  cap = unionAll(wasm, keep, capAdditions);

  const id = (m: any) => m;
  const capToClosed = (m: any) => {
    const centered = keep(m.translate([0, -capY, 0]));
    const flipped = keep(centered.rotate([180, 0, 0]));
    return keep(flipped.translate([0, 0, bodyH + lidTop]));
  };
  const capToOpen = (m: any) => {
    const closed = capToClosed(m);
    return keep(closed.translate([outerL * 0.65, 0, 0]));
  };

  const artMargin = 2.0;
  return {
    parts: [
      { id: 'body', name: 'EDC Body', role: 'body', solid: body, toClosed: id, toOpen: id },
      { id: 'lid', name: 'Slide Cap', role: 'lid', solid: cap, toClosed: capToClosed, toOpen: capToOpen },
    ],
    decorFace: {
      targetPart: 'lid',
      width: Math.max(8, capL - 2 * artMargin),
      height: Math.max(8, capW - 2 * artMargin),
      centerX: 0,
      centerY: capY,
      z: 0,
      bedFacing: true,
      cornerStyle: 'round',
      cornerSize: Math.max(0.5, capR - artMargin),
      maxDepth: Math.min(0.6, lidTop - 0.6),
      mirrorYForPrint: true,
    },
    watermarkZone: {
      cx: 0,
      cy: 0,
      zFloor: bottomT,
      maxRadius: Math.min(innerL, innerW) * 0.28,
    },
    articulation: {
      durationMs: 560,
      joints: [
        {
          groupId: 'lid',
          pivot: [0, 0, 0],
          axis: [0, 0, 1],
          tracks: [{ start: 0, end: 1, easing: 'easeInOut', translate: [outerL * 0.65, 0, 0] }],
        },
      ],
    },
    // Closed, the cap overhangs the body: the box is the cap's footprint, floor to cap top. The inside is
    // the body's cavity, up to the underside of the cap's top.
    measure: {
      outer: { min: [-capL / 2, -capW / 2, 0], max: [capL / 2, capW / 2, bodyH + lidTop] },
      inner: { min: [-innerL / 2, -innerW / 2, bottomT], max: [innerL / 2, innerW / 2, bodyH] },
    },
  };
}
