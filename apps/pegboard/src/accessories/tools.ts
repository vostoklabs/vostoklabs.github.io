// The Pliers & scissors holder: a row of prongs a tool hangs on, sized by the tool. Pliers and scissors
// hang astride a prong; what has a head (calipers, a hammer) hangs between two, and has the gap to set.
import { hangOptionsFor } from '@vostok/pegboard/solids';
import { TOOL_BETWEEN, TOOL_KINDS, TOOL_PRONG, TOOL_BACK, TOOL_ROOM, hangsBetween, toolCentres, toolsBack, toolsWidth, type ToolKind, type ToolsSpec } from '../geometry/tools';
import { MARK_SEED, coerceFields, controlsFor, defineAccessory, mm, rgb, sizeWords, HANGING, hangingSpec, type Hanging, type Sizes } from './common';

export interface ToolsSettings extends Hanging {
  /** Which ready-made it is: how it holds the tool, and the tool drawn on it. */
  tool: ToolKind;
  toolWidth: number;
  toolThickness: number;
  /** Between a tool's two prongs, mm. */
  gap: number;
  count: number;
}
const DEFAULTS: ToolsSettings = { tool: 'pliers', toolWidth: 60, toolThickness: 18, gap: TOOL_BETWEEN, count: 2, hang: 'hooks', ...HANGING };

const PLIERS: Partial<ToolsSettings> = { tool: 'pliers', toolWidth: 60, toolThickness: 18, count: 2 };

export const tools = defineAccessory<ToolsSettings>({
  id: 'tools', name: 'Pliers & scissors holder', word: 'tool holder', group: 'Workshop', file: 'pegboard-tool-holder.3mf',
  defaults: DEFAULTS,
  coerce: (raw) => coerceFields(raw, DEFAULTS, { tool: TOOL_KINDS }),
  spec: (s, shared, board = true): ToolsSpec => ({
    kind: 'tools', tool: s.tool, gap: s.gap, toolWidth: s.toolWidth, toolThickness: s.toolThickness, count: s.count, ...hangingSpec(s),
    fit: shared.fit, boardThickness: shared.boardThickness, color: rgb(shared.bodyColor), seed: MARK_SEED, board,
  }),
  controls(host) {
    // One tool on a pair of prongs has no width to set: every change re-reads which rows apply.
    const c = controlsFor({ ...host, syncHang: host.resync });
    return {
      gap: c.slider('gap', { label: 'Gap', min: 8, max: 80, step: 1, unit: 'mm', help: 'Between the two prongs: wider than the handle, narrower than the head.' }),
      toolWidth: c.slider('toolWidth', { label: 'Tool width', min: 20, max: 160, step: 1, unit: 'mm', help: 'Across the tool at its widest.' }),
      toolThickness: c.slider('toolThickness', { label: 'Tool thickness', min: 4, max: 60, step: 0.5, unit: 'mm', help: 'Front to back where it rests.' }),
      count: c.stepper('count', { label: 'How many', min: 1, max: 8 }),
    };
  },
  rail: { size: ['gap', 'toolWidth', 'toolThickness', 'count'] },
  // Each says how many, since a row of pliers and one hammer want different counts.
  ready: [
    { id: 'pliers', name: 'Pliers', settings: PLIERS },
    { id: 'scissors', name: 'Scissors', settings: { tool: 'scissors', toolWidth: 65, toolThickness: 10, count: 2 } },
    { id: 'calipers', name: 'Calipers', settings: { tool: 'calipers', gap: 20, toolWidth: 75, toolThickness: 16, count: 1 } },
    { id: 'wrenches', name: 'Wrenches', settings: { tool: 'wrench', gap: 14, toolWidth: 30, toolThickness: 10, count: 4 } },
    { id: 'hammer', name: 'Hammer', settings: { tool: 'hammer', gap: 36, toolWidth: 115, toolThickness: 32, count: 1 } },
    { id: 'controller', name: 'Game controller', settings: { tool: 'controller', gap: 34, toolWidth: 155, toolThickness: 50, count: 1 } },
  ],
  // Left as calipers or a controller, its picture still says pliers.
  asPictured: (s) => (hangsBetween(s) ? PLIERS : null),
  readyHeading: 'Ready-made holders',
  hangOptions: (s) => hangOptionsFor(toolsWidth(s), toolsBack(s), s.hang),
  bounds(controls, s, room) {
    const slide = (key: string) => controls[key] as unknown as { setBounds(lo: number, hi: number): void };
    let most = 1;
    while (most < 8 && toolsWidth({ ...s, count: most + 1 }) <= room.w) most++;
    slide('count').setBounds(1, most);
  },
  // The gap is a pair of prongs' own, and a lone tool's width then changes nothing but its picture.
  refine(controls, s) {
    const between = hangsBetween(s);
    controls.gap!.hidden = !between;
    controls.toolWidth!.hidden = between && s.count < 2;
  },
  headline: (b) => (hangsBetween(b.s) ? `${b.s.count} × ${mm(b.s.gap)} mm gap` : `${b.s.count} × ${mm(b.s.toolWidth)} × ${mm(b.s.toolThickness)} mm`),
  arrows(b) {
    const s = b.s as ToolsSettings, between = hangsBetween(s), across = between ? s.gap : s.toolWidth;
    // The first tool, as it hangs: across its handles or the gap they go down, and front to back.
    const mid = toolCentres(s)[0]!, front = -TOOL_BACK - TOOL_ROOM / 2;
    return {
      min: [mid - across / 2, front - s.toolThickness, 0],
      max: [mid + across / 2, front, TOOL_PRONG.h],
      labels: { x: `${between ? 'Gap' : 'Tool width'} ${sizeWords(across)}`, y: `Tool thickness ${sizeWords(s.toolThickness)}` },
    };
  },
  sizes: (s): Sizes<ToolsSettings> => ({
    x: hangsBetween(s) ? { key: 'gap', name: 'Gap' } : { key: 'toolWidth', name: 'Tool width' },
    y: { key: 'toolThickness', name: 'Tool thickness' },
  }),
});
