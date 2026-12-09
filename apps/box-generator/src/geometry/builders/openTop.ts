import type { Keep } from '@vostok/manifold';
import type { ResolvedSpec } from '../spec';
import {
  buildDividerGrid,
  extrudeZ,
  loftZ,
  roundedBoxRing,
  subtractAll,
  unionAll,
} from '../primitives';
import type { BuilderResult } from './common';

/**
 * 01 — Open Top Box (ported 1-to-1 from `01-open-top.sc`).
 * Chamfered base (1.0 mm 45°), rounded shell, optional inner floor scoop, 0.4 mm top rim bevel.
 */
export function buildOpenTop(wasm: any, keep: Keep, spec: ResolvedSpec): BuilderResult {
  const { innerL, innerW, innerH, wall, floorT, cornerRadius } = spec;
  const outerL = innerL + 2 * wall;
  const outerW = innerW + 2 * wall;
  const outerH = innerH + floorT;
  const baseCh = Math.min(1.0, floorT * 0.6, cornerRadius * 0.6);
  const rimCh = Math.min(0.4, wall * 0.25);
  const seg = 8;

  // Outer shell: bottom chamfer + straight body + subtle top rim chamfer
  const rOut0 = roundedBoxRing(-outerL / 2 + baseCh, outerL / 2 - baseCh, -outerW / 2 + baseCh, outerW / 2 - baseCh, Math.max(0.4, cornerRadius - baseCh), seg);
  const rOut1 = roundedBoxRing(-outerL / 2, outerL / 2, -outerW / 2, outerW / 2, cornerRadius, seg);
  const rOutTop = roundedBoxRing(-outerL / 2 + rimCh, outerL / 2 - rimCh, -outerW / 2 + rimCh, outerW / 2 - rimCh, Math.max(0.4, cornerRadius - rimCh), seg);

  const outerBase = loftZ(wasm, keep, rOut0, 0, rOut1, baseCh);
  const outerMid = extrudeZ(wasm, keep, rOut1, baseCh, outerH - rimCh);
  const outerTop = loftZ(wasm, keep, rOut1, outerH - rimCh, rOutTop, outerH);
  let body = unionAll(wasm, keep, [outerBase, outerMid, outerTop]);

  // Inner cavity + optional 45° floor scoop
  const innerR = Math.max(0.5, cornerRadius - wall);
  const rCavWall = roundedBoxRing(-innerL / 2, innerL / 2, -innerW / 2, innerW / 2, innerR, seg);
  const scoop = spec.floorScoop ? Math.min(2.0, innerH * 0.22, innerL * 0.15, innerW * 0.15) : 0;

  const cutters: any[] = [];
  if (scoop > 0.2) {
    const rCavFloor = roundedBoxRing(
      -innerL / 2 + scoop,
      innerL / 2 - scoop,
      -innerW / 2 + scoop,
      innerW / 2 - scoop,
      Math.max(0.4, innerR - scoop * 0.5),
      seg,
    );
    cutters.push(loftZ(wasm, keep, rCavFloor, floorT, rCavWall, floorT + scoop));
    cutters.push(extrudeZ(wasm, keep, rCavWall, floorT + scoop, outerH + 1));
  } else {
    cutters.push(extrudeZ(wasm, keep, rCavWall, floorT, outerH + 1));
  }
  body = subtractAll(wasm, keep, body, cutters);

  // Internal compartment grid
  const divTop = floorT + Math.max(2, innerH * spec.dividerHeightRatio - 0.5);
  const clipRing = roundedBoxRing(-innerL / 2 - 0.5, innerL / 2 + 0.5, -innerW / 2 - 0.5, innerW / 2 + 0.5, innerR + 0.3, seg);
  const dividers = buildDividerGrid(wasm, keep, {
    x0: -innerL / 2,
    x1: innerL / 2,
    y0: -innerW / 2,
    y1: innerW / 2,
    zFloor: floorT,
    zTop: Math.min(divTop, outerH - 0.6),
    cols: spec.cols,
    rows: spec.rows,
    layout: spec.dividerLayout,
    wallThickness: spec.dividerWall,
    clipRing,
  });
  if (dividers) body = unionAll(wasm, keep, [body, dividers]);

  const id = (m: any) => m;
  return {
    parts: [
      {
        id: 'body',
        name: 'Open Tray',
        role: 'body',
        solid: body,
        toClosed: id,
        toOpen: id,
      },
    ],
    decorFace: null,
    watermarkZone: {
      cx: 0,
      cy: 0,
      zFloor: floorT,
      maxRadius: Math.min(innerL, innerW) * 0.3,
    },
    articulation: {
      durationMs: 0,
      joints: [],
    },
    measure: {
      outer: { min: [-outerL / 2, -outerW / 2, 0], max: [outerL / 2, outerW / 2, outerH] },
      inner: { min: [-innerL / 2, -innerW / 2, floorT], max: [innerL / 2, innerW / 2, outerH] },
    },
  };
}
