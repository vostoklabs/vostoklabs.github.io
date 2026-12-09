// The Pliers & scissors holder across its settings: a prong per tool at its pitch, solid and on the
// bed, a lip at its tip, room above it for the tool and clear between prongs, nothing facing the bed,
// a back that carries two rows, the sizes as reported, the tool drawn astride its prong and clear of
// it, the shared checks at every size, and the ready-mades.
import { HOOK } from '@vostok/pegboard/solids';
import { check, checkBoard, checkHeap, checkMark, checkPart, done, near, solidOf, wasm } from './support.mts';
import { TOOL_LIP, TOOL_PRONG, TOOL_BACK, TOOL_GAP, TOOL_ROOM, buildTools, hangsBetween, prongCentres, toolCentres, toolsBack, toolsReach, toolsWidth, type ToolsSpec } from '../src/geometry/tools';
import { tools } from '../src/accessories/tools';
import type { MeshOut } from '../src/geometry/build';

const BASE: ToolsSpec = { kind: 'tools', toolWidth: 60, toolThickness: 18, count: 2, hang: 'clips', fit: 'standard', color: [10, 92, 213], seed: 'test-seed', board: false };

/** How many triangles in front of the back plate, off the bed, face down more than 45 degrees. (The
 *  plate itself holds the mark's voids, whose tops face down, and the mounts.) */
function facingDown(m: MeshOut): number {
  const P = m.vertProperties, I = m.triVerts, n = m.numProp;
  let over = 0;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i]! * n, b = I[i + 1]! * n, c = I[i + 2]! * n;
    if (Math.max(P[a + 2]!, P[b + 2]!, P[c + 2]!) < 0.01 || Math.max(P[a + 1]!, P[b + 1]!, P[c + 1]!) > -2.99) continue;
    const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!;
    const vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l / 2 >= 1e-3 && nz / l < -Math.SQRT1_2 - 1e-3) over++;
  }
  return over;
}

const volumeIn = (solid: any) => (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
  const box = wasm.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
  const hit = solid.intersect(box);
  const v = hit.volume();
  box.delete();
  hit.delete();
  return v;
};

for (const toolWidth of [20, 60, 120]) {
  for (const toolThickness of [4, 18, 40]) {
    for (const count of [1, 2, 8]) {
      for (const hang of ['clips', 'hooks'] as const) {
        const s: ToolsSpec = { ...BASE, toolWidth, toolThickness, count, hang };
        const name = `${toolWidth} x ${toolThickness} x ${count}, ${hang}`;
        if (toolsWidth(s) > 400) continue;
        const built = buildTools(wasm, s);
        checkPart(built, name, { width: toolsWidth(s) });
        const r = built.report, H = toolsBack(s), reach = toolsReach(s);
        check(near(r.size[0], toolsWidth(s), 0.01) && near(r.size[1], reach, 0.01) && near(r.size[2], H, 0.01), `${name}: the size reported`);
        check(r.supports === (hang === 'hooks' && r.hangers.some((h) => h.v > HOOK.drop)), `${name}: says whether it needs supports`);
        check(H >= (hang === 'hooks' ? 60 : 52) && new Set(r.hangers.map((h) => h.v)).size >= 2, `${name}: a back that carries two rows`);
        check(facingDown(built.parts[0]!) === 0, `${name}: nothing faces the bed`);

        const xs = toolCentres(s);
        check(xs.length === count && near(xs[0]! + xs[count - 1]!, 0, 1e-6) && xs.every((x, i) => i === 0 || near(x - xs[i - 1]!, toolWidth + TOOL_GAP, 1e-6)), `${name}: a prong per tool, a tool's width and a gap apart, centred`);
        const solid = solidOf(built.parts[0]!);
        const at = volumeIn(solid);
        const w = TOOL_PRONG.w / 2, inner = -reach + TOOL_LIP.len;
        for (const x of xs) {
          // The prong: solid from the plate to the lip, on the bed.
          check(near(at(x - w + 0.05, x + w - 0.05, inner, -TOOL_BACK, 0, TOOL_PRONG.h - 0.05), (TOOL_PRONG.w - 0.1) * (reach - TOOL_LIP.len - TOOL_BACK) * (TOOL_PRONG.h - 0.05), 0.05), `${name}: the prong is solid, on the bed`);
          // The lip rises in front of the tool.
          // (Its front is rounded seen from above, so the box starts 2 mm in.)
          check(near(at(x - w + 0.5, x + w - 0.5, -reach + 2, inner - 0.5, TOOL_PRONG.h, TOOL_PRONG.h + TOOL_LIP.rise - TOOL_LIP.len / 2), (TOOL_PRONG.w - 1) * (TOOL_LIP.len - 2.5) * (TOOL_LIP.rise - TOOL_LIP.len / 2), 0.05), `${name}: the lip stands at the tip`);
          // Room for the tool above the prong, between the plate and the lip, its full thickness and more.
          check(at(x - 10, x + 10, inner + 0.01, -TOOL_BACK - 0.01, TOOL_PRONG.h + 0.01, H + 1) < 1e-6 && inner + toolThickness + TOOL_ROOM - 0.01 <= -TOOL_BACK, `${name}: room above the prong for the tool`);
          // Nothing below or beside the prong but the bed: the handles go either side of it.
          check(at(x + w + 0.05, x + Math.min(12, toolWidth / 2), -reach - 1, -TOOL_BACK - 0.01, -1, H + 1) < 1e-6 && at(x - Math.min(12, toolWidth / 2), x - w - 0.05, -reach - 1, -TOOL_BACK - 0.01, -1, H + 1) < 1e-6, `${name}: clear either side of the prong`);
        }
        solid.delete();
      }
    }
  }
}

// What it holds: drawn see-through, a tool astride each prong, clear of the part.
for (const s of [BASE, { ...BASE, toolWidth: 20, toolThickness: 4, count: 1 }, { ...BASE, toolWidth: 120, toolThickness: 40, count: 3 }]) {
  const name = `item ${s.toolWidth} x ${s.toolThickness} x ${s.count}`;
  const built = buildTools(wasm, s);
  const item = built.item!;
  check(item.length === 1, `${name}: one solid for what it holds`);
  const shown = solidOf(item[0]!);
  const pieces = shown.decompose();
  check(pieces.length === s.count, `${name}: one tool per prong (${pieces.length})`);
  const bb = shown.boundingBox();
  check(bb.max[2] > TOOL_PRONG.h + TOOL_LIP.rise + 20 && bb.min[2] < -50, `${name}: jaws up, handles hanging below (${bb.min[2]}..${bb.max[2]})`);
  check(near(bb.max[0] - bb.min[0], (s.count - 1) * (s.toolWidth + TOOL_GAP) + s.toolWidth, 0.01), `${name}: as wide as the tools`);
  check(near(bb.max[1] - bb.min[1], s.toolThickness, 0.01) && bb.max[1] <= -TOOL_BACK && bb.min[1] >= -toolsReach(s) + TOOL_LIP.len, `${name}: between the plate and the lip`);
  const part = solidOf(built.parts[0]!);
  const clash = part.intersect(shown);
  check(clash.volume() < 1e-3, `${name}: clear of the part (${clash.volume().toFixed(4)} mm3)`);
  // Astride: the tool is on both sides of the prong below its top, and over it above.
  const at = volumeIn(shown), x = toolCentres(s)[0]!;
  check(at(x - 20, x - TOOL_PRONG.w / 2, -toolsReach(s), 0, TOOL_PRONG.h - 4, TOOL_PRONG.h - 2) > 0 && at(x + TOOL_PRONG.w / 2, x + 20, -toolsReach(s), 0, TOOL_PRONG.h - 4, TOOL_PRONG.h - 2) > 0 && at(x - 0.5, x + 0.5, -toolsReach(s), 0, TOOL_PRONG.h + 5, TOOL_PRONG.h + 30) > 0, `${name}: astride the prong`);
  [clash, part, shown, ...pieces].forEach((p: any) => p.delete());
}

checkMark(buildTools(wasm, BASE), buildTools(wasm, { ...BASE, seed: '' }), 'mark');
checkMark(buildTools(wasm, { ...BASE, toolWidth: 20, toolThickness: 4, count: 1, hang: 'hooks' }), buildTools(wasm, { ...BASE, toolWidth: 20, toolThickness: 4, count: 1, hang: 'hooks', seed: '' }), 'mark, the narrowest');
checkBoard(buildTools(wasm, BASE), buildTools(wasm, { ...BASE, board: true }), 'board');
checkHeap((i) => buildTools(wasm, { ...BASE, toolWidth: 40 + i, board: true }), 'heap');

// The ready-mades, the file, and the count the printer leaves.
for (const r of tools.ready) {
  const s = { ...tools.defaults, ...r.settings };
  const built = buildTools(wasm, { ...BASE, tool: s.tool, gap: s.gap, toolWidth: s.toolWidth, toolThickness: s.toolThickness, count: s.count });
  checkPart(built, `ready-made ${r.name}`, { width: toolsWidth(s) });
}
check(tools.ready.map((r) => r.id).join() === 'pliers,scissors,calipers,wrenches,hammer,controller', 'ready-mades: the six');
check(tools.ready.every((r) => ['tool', 'toolWidth', 'toolThickness', 'count'].every((k) => k in r.settings)), 'ready-mades: each sets everything it needs');
// Between two prongs: a pair a tool, the gap clear between them and the tool's head wider than it.
for (const r of tools.ready.filter((x) => hangsBetween(x.settings))) {
  const s = { ...tools.defaults, ...r.settings }, spec: ToolsSpec = { ...BASE, tool: s.tool, gap: s.gap, toolWidth: s.toolWidth, toolThickness: s.toolThickness, count: s.count };
  const xs = prongCentres(spec);
  check(xs.length === 2 * s.count && xs.every((x, i) => i % 2 === 0 || near(x - xs[i - 1]! - TOOL_PRONG.w, s.gap)), `${r.name}: a pair of prongs a tool, the gap between them`);
  const item = buildTools(wasm, spec).item;
  if (!item) continue;
  const shown = solidOf(item[0]!), head = shown.trimByPlane([0, 0, 1], TOOL_PRONG.h + 0.5), one = head.decompose(), low = shown.trimByPlane([0, 0, -1], -TOOL_PRONG.h + 0.5);
  const widest = Math.max(...one.map((p: any) => { const b = p.boundingBox(); return b.max[0] - b.min[0]; }));
  check(widest > s.gap, `${r.name}: its head cannot drop through (${widest.toFixed(1)} over ${s.gap})`);
  check(low.volume() > 0, `${r.name}: the rest hangs below`);
  [shown, head, low, ...one].forEach((p: any) => p.delete());
}
check(tools.asPictured!({ ...tools.defaults, ...tools.ready.find((r) => r.id === 'calipers')!.settings })?.tool === 'pliers' && tools.asPictured!(tools.defaults) === null, 'its picture pressed: pliers again after calipers, and nothing lost otherwise');
check(tools.defaults.toolWidth === 60 && tools.defaults.toolThickness === 18 && !('depth' in tools.defaults) && !('fromBoard' in tools.defaults), 'the defaults: a pair of pliers');
check(tools.rail.size!.join() === 'gap,toolWidth,toolThickness,count' && !tools.rail.shape, 'every setting in Size');
check(tools.coerce({ toolWidth: 'wide', count: 3 }).toolWidth === tools.defaults.toolWidth && tools.coerce({ count: 3 }).count === 3, 'coerce: a wrong type falls back, a right one stays');
const bounded = (s = tools.defaults, w = 232) => {
  let got: [number, number] | null = null;
  tools.bounds!({ count: { setBounds: (lo: number, hi: number) => { got = [lo, hi]; } } } as any, s, { w, d: 232, h: 250, name: 'A1' });
  return got!;
};
check(bounded()[1] === 3, `bounds: as many as fit a plate (${bounded()[1]})`);
check(bounded({ ...tools.defaults, toolWidth: 120 }, 168)[1] === 1, 'bounds: a wide tool leaves room for one on a mini');
const o = tools.hangOptions(tools.defaults);
check(o.auto.rows === 2 && o.max.across >= 1, `options: two rows by default (${JSON.stringify(o)})`);
done('tools');
