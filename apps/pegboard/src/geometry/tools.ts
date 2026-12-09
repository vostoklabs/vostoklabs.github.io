// The Pliers & scissors holder, built in the worker with manifold-3d: a back plate with a row of
// prongs at its foot. A tool hangs astride a prong: the prong between its handles, its joint resting
// on the prong, its jaws or blades pointing up, and a lip at the prong's tip keeps it on. A tool with a
// head (a hammer, calipers) hangs between a pair of prongs instead: its handle down through the gap,
// its head resting on both. The prongs lie on the bed and every layer runs along them, so it prints as
// it hangs with no supports.
//
// Module frame, as the Bin's: x across (centred), z up from the bed, the back against the board at
// y = 0, the front toward -y. A tool hangs flat to the board, its handles spread across x.
import { csOf, extrude, withScope, type Keep } from '@vostok/manifold';
import { DIAGONAL_WIDTH, type Fit, type HangCount } from '@vostok/pegboard';
import { backPlate, frontRounded, heightFloorOf, sidewaysSection, type Hang, type MeshOut, type RGB } from '@vostok/pegboard/solids';
import { BACK_TOP_R, finishModule, type BuildResult, type Placing } from './build';
import { clamp, heldMesh, roundedRect, sections, standing, type Pt } from './held';

/** What hangs on it: pliers and scissors astride a prong, the rest between two. */
export type ToolKind = 'pliers' | 'scissors' | 'calipers' | 'wrench' | 'hammer' | 'controller';
export const TOOL_KINDS: readonly ToolKind[] = ['pliers', 'scissors', 'calipers', 'wrench', 'hammer', 'controller'];
/** Whether a tool hangs between a pair of prongs, its head on both, rather than astride one. */
export const hangsBetween = (s: { tool?: ToolKind }): boolean => !!s.tool && s.tool !== 'pliers' && s.tool !== 'scissors';

export interface ToolsSpec {
  kind: 'tools';
  /** What hangs on it. Absent: pliers. */
  tool?: ToolKind;
  /** Between a tool's two prongs, mm, when it hangs between two. */
  gap?: number;
  /** Across the tool at its widest, as it hangs, mm. */
  toolWidth: number;
  /** The tool front to back at its joint, mm. */
  toolThickness: number;
  /** How many tools in a row. */
  count: number;
  hang: Hang;
  hangCount?: HangCount | null;
  /** The spots the customer picked and how far the set is slid; absent, the engine's. */
  place?: Placing;
  fit: Fit;
  /** The board's thickness, mm: the hooks' and clips' stems span it. Absent, the 5 mm board. */
  boardThickness?: number;
  color: RGB;
  seed: string;
  board: boolean;
}

/** The back plate: 3 mm for the mounts and the mark. */
export const TOOL_BACK = 3;
/** A prong across, and its height on the bed, mm: narrow enough to go between a tool's handles. */
export const TOOL_PRONG = { w: 6, h: 8 } as const;
/** The lip at a prong's tip: how far it rises above the prong and how long it is along it, mm. */
export const TOOL_LIP = { rise: 6, len: 4 } as const;
/** Room front to back past the tool's thickness, and across between two tools, mm. */
export const TOOL_ROOM = 2;
export const TOOL_GAP = 4;
/** A tool hanging off a prong wants two rows of mounts: how tall a back it takes, mm. */
const TWO_ROWS: Record<Hang, number> = { clips: 52, hooks: 60 };
/** Every union overlaps by this, mm. */
const OVERLAP = 0.5;

type Row = Pick<ToolsSpec, 'toolWidth' | 'count' | 'tool' | 'gap'>;
type Sized = Row & Pick<ToolsSpec, 'hang'>;
/** The gap between a tool's two prongs when none is given, mm. */
export const TOOL_BETWEEN = 20;
const gapOf = (s: Pick<ToolsSpec, 'gap'>): number => s.gap ?? TOOL_BETWEEN;
/** Across a pair of prongs, mm. */
const pairWidth = (s: Pick<ToolsSpec, 'gap'>): number => gapOf(s) + 2 * TOOL_PRONG.w;
/** From one tool to the next, mm. */
export const toolPitch = (s: Pick<ToolsSpec, 'toolWidth' | 'tool' | 'gap'>): number => Math.max(s.toolWidth, hangsBetween(s) ? pairWidth(s) : 0) + TOOL_GAP;
/** Across the whole part, mm, on a back at least wide enough to carry two mounts: a tool's width per
 *  prong; between pairs, only from the first prong to the last, since a wide head needs no back. */
export const toolsWidth = (s: Row): number =>
  Math.max(+(hangsBetween(s) ? (s.count - 1) * toolPitch(s) + pairWidth(s) + 2 * TOOL_GAP : s.count * toolPitch(s)).toFixed(2), DIAGONAL_WIDTH + 1);
/** Front to back, mm: the back, the tool, its room and the lip. */
export const toolsReach = (s: Pick<ToolsSpec, 'toolThickness'>): number => +(TOOL_BACK + s.toolThickness + TOOL_ROOM + TOOL_LIP.len).toFixed(2);
/** How tall the back stands: two rows of mounts. */
export const toolsBack = (s: Sized): number => Math.max(TWO_ROWS[s.hang], heightFloorOf(toolsWidth(s), s.hang));
/** Where each tool is across, mm, the row centred. */
export const toolCentres = (s: Row): number[] =>
  Array.from({ length: s.count }, (_, i) => +((i - (s.count - 1) / 2) * toolPitch(s)).toFixed(6));
/** Where each prong is across, mm: under its tool, or either side of the gap it hangs in. */
export const prongCentres = (s: Row): number[] => {
  const out = (gapOf(s) + TOOL_PRONG.w) / 2;
  return hangsBetween(s) ? toolCentres(s).flatMap((x) => [x - out, x + out]) : toolCentres(s);
};

/** One prong on the bed at x = 0: run from inside the back plate out to the tip, the lip rounded over
 *  the top, the tip rounded seen from above. */
function prong(wasm: any, keep: Keep, reach: number): any {
  const y0 = -TOOL_BACK + OVERLAP, tip = -reach, inner = tip + TOOL_LIP.len, top = TOOL_PRONG.h + TOOL_LIP.rise, r = TOOL_LIP.len / 2;
  const side: Pt[] = [[tip, 0], [y0, 0], [y0, TOOL_PRONG.h], [inner, TOOL_PRONG.h]];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI;
    side.push([tip + r + r * Math.cos(a), top - r + r * Math.sin(a)]);
  }
  const bar = sidewaysSection(wasm, keep, keep(csOf(wasm, side)), TOOL_PRONG.w);
  const plan = keep(csOf(wasm, frontRounded(-TOOL_PRONG.w / 2 - 1, TOOL_PRONG.w / 2 + 1, tip, 0, TOOL_PRONG.w / 2 + 1)));
  const prism = keep(keep(extrude(wasm, plan, top + 2)).translate([0, 0, -1]));
  return keep(bar.intersect(prism));
}

/** What it holds, shown on the stage and never exported: a tool seen from the front, jaws up, its
 *  joint just above the prong and its handles either side of it, spreading to the tool's width. */
const JOINT_ABOVE = 10, JAWS = 45, HANDLES = 80;
function toolOutline(s: Pick<ToolsSpec, 'toolWidth'>): Pt[][] {
  const half = s.toolWidth / 2, hw = Math.min(9, s.toolWidth / 5), g = TOOL_PRONG.w / 2 + 0.5;
  const zp = TOOL_PRONG.h + JOINT_ABOVE, zb = TOOL_PRONG.h - HANDLES, xi = Math.max(g, half - hw);
  const right: Pt[] = [[0, zp], [g, TOOL_PRONG.h], [xi, zb], [xi + hw, zb], [g + hw, TOOL_PRONG.h], [hw * 0.7, zp + 3]];
  const left = right.map(([x, z]): Pt => [-x, z]).reverse();
  const jaws: Pt[] = [[-7, zp - 2], [7, zp - 2], [2.5, zp + JAWS], [-2.5, zp + JAWS]];
  return [right, left, jaws];
}
/** The back of a tool as it hangs: half the room in front of the plate, mm. */
const TOOL_AT = -TOOL_BACK - TOOL_ROOM / 2;
/** The top of a prong, a hair over: where a head rests. */
const ON_TOP = TOOL_PRONG.h + 0.05;

/** Scissors: astride like the pliers, blades up, a ring at the end of each handle. */
function scissors(wasm: any, keep: Keep, s: ToolsSpec): any {
  const half = s.toolWidth / 2, ro = clamp(s.toolWidth / 4 - 1, 5, 17), rx = half - ro, rz = TOOL_PRONG.h - 62, g = TOOL_PRONG.w / 2 + 0.5, zp = ON_TOP + JOINT_ABOVE;
  const arm: Pt[] = [[0, zp], [g, TOOL_PRONG.h], [Math.max(g, rx - 3), rz + ro - 2.5], [Math.max(g, rx - 3) + 6, rz + ro - 2.5], [g + 6, TOOL_PRONG.h], [4, zp + 5]];
  const blades: Pt[] = [[-6, zp - 2], [6, zp - 2], [4, zp + 50], [0, zp + 78], [-4, zp + 50]];
  const ring = (x: number) => {
    const at = (r: number) => keep(keep(wasm.CrossSection.circle(r, 40)).translate([x, rz]));
    return keep(at(ro).subtract(at(ro - 4)));
  };
  const shape = keep(sections(wasm, keep, [arm, arm.map(([x, z]): Pt => [-x, z]).reverse(), blades]).add(keep(ring(rx).add(ring(-rx)))));
  return standing(wasm, keep, shape, TOOL_AT, s.toolThickness);
}

/** A wrench: its shank down through the gap, the open head resting on the two prongs. */
function wrench(wasm: any, keep: Keep, s: ToolsSpec): any {
  const g = gapOf(s) / 2, r = Math.max(s.toolWidth / 2, g + 3), z = ON_TOP + Math.sqrt(r * r - g * g), low = TOOL_PRONG.h - 110, w = Math.max(1.5, g - 2);
  const disc = (radius: number, at: number) => keep(keep(wasm.CrossSection.circle(radius, 48)).translate([0, at]));
  const mouth = keep(keep(keep(csOf(wasm, [[-0.45 * r, -0.2 * r], [0.45 * r, -0.2 * r], [0.45 * r, 2 * r], [-0.45 * r, 2 * r]])).rotate(15)).translate([0, z]));
  const solid = keep(keep(disc(r, z).add(disc(0.8 * r, low))).add(keep(csOf(wasm, [[-w, low], [w, low], [w, z], [-w, z]]))));
  return standing(wasm, keep, keep(keep(solid.subtract(mouth)).subtract(disc(0.45 * r, low))), TOOL_AT, s.toolThickness);
}

/** A hammer: the handle down through the gap, the head lying across both prongs. */
function hammer(wasm: any, keep: Keep, s: ToolsSpec): any {
  const z = ON_TOP, half = gapOf(s) / 2 + TOOL_PRONG.w - 1, grip = Math.min(22, s.toolThickness), face = Math.max(8, s.toolWidth - 2 * half - 34);
  const head: Pt[][] = [
    [[-half, z], [half, z], [half, z + 30], [-half, z + 30]],
    [[half, z + 5], [half + 8, z + 5], [half + 8, z + 25], [half, z + 25]],
    roundedRect(half + 8, z + 1, half + 8 + face, z + 29, 2),
    [[-half, z + 10], [-half, z + 28], [-half - 16, z + 24], [-half - 26, z + 8], [-half - 22, z + 7], [-half - 12, z + 15]],
  ];
  const w = Math.max(2, gapOf(s) / 2 - 2);
  const handle = keep(csOf(wasm, roundedRect(-w, z - 130, w, z + 20, Math.min(6, w - 0.5))));
  return keep(standing(wasm, keep, sections(wasm, keep, head), TOOL_AT, s.toolThickness).add(standing(wasm, keep, handle, TOOL_AT - (s.toolThickness - grip) / 2, grip)));
}

/** Pliers, drawn in x-z and run front to back through the tool's thickness. */
const pliers = (wasm: any, keep: Keep, s: ToolsSpec): any => standing(wasm, keep, sections(wasm, keep, toolOutline(s)), TOOL_AT, s.toolThickness);

/** The tools drawn in the preview: calipers and a controller hang on it undrawn. */
const DRAWN: Partial<Record<ToolKind, (wasm: any, keep: Keep, s: ToolsSpec) => any>> = { pliers, scissors, wrench, hammer };
function items(wasm: any, keep: Keep, s: ToolsSpec): MeshOut | null {
  const one = DRAWN[s.tool ?? 'pliers']?.(wasm, keep, s);
  return one ? heldMesh(wasm, keep, toolCentres(s).map((x) => keep(one.translate([x, 0, 0])))) : null;
}

export function buildTools(wasm: any, s: ToolsSpec): BuildResult {
  return withScope((keep) => {
    const W = toolsWidth(s), H = toolsBack(s), reach = toolsReach(s);
    const one = prong(wasm, keep, reach);
    const prongs = prongCentres(s).map((x) => keep(one.translate([x, 0, 0])));
    const body = keep(backPlate(wasm, keep, W, H, TOOL_BACK).add(prongs.length === 1 ? prongs[0] : keep(wasm.Manifold.union(prongs))));

    const built = finishModule(wasm, keep, {
      body, name: 'Tool holder', color: s.color, width: W, back: H, thick: TOOL_BACK, margin: 0.6, topRound: BACK_TOP_R,
      hang: s.hang, hangCount: s.hangCount ?? null, place: s.place, fit: s.fit, boardThickness: s.boardThickness, seed: s.seed, board: s.board,
      size: [W, reach, H],
    });
    const held = items(wasm, keep, s);
    if (held) built.item = [held];
    return built;
  });
}
