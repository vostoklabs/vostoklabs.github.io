// The Round holder: a row of cups, sized by what stands in them.
import { hangOptionsFor } from '@vostok/pegboard/solids';
import { ROUND_BACK, ROUND_FIT, ROUND_THINGS, boreOf, roundBack, roundWidth, type RoundSpec, type RoundThing } from '../geometry/round';
import { MARK_SEED, coerceFields, controlsFor, defineAccessory, mm, rgb, sizeWords, HANGING, hangingSpec, type Hanging } from './common';

export interface RoundSettings extends Hanging {
  diameter: number;
  /** Room between the cup and what it holds, all round, mm. */
  clearance: number;
  depth: number;
  count: number;
  /** What is drawn in the cups: which ready-made it is. */
  thing: RoundThing;
}
const DEFAULTS: RoundSettings = { diameter: 33, clearance: ROUND_FIT / 2, depth: 60, count: 3, thing: 'plain', hang: 'hooks', ...HANGING };

export const round = defineAccessory<RoundSettings>({
  id: 'round', name: 'Round holder', word: 'round holder', group: 'Basics', file: 'pegboard-round-holder.3mf',
  defaults: DEFAULTS,
  coerce: (raw) => coerceFields(raw, DEFAULTS, { thing: ROUND_THINGS }),
  spec: (s, shared, board = true): RoundSpec => ({
    kind: 'round', diameter: s.diameter, clearance: s.clearance, depth: s.depth, count: s.count, thing: s.thing, ...hangingSpec(s),
    fit: shared.fit, boardThickness: shared.boardThickness, color: rgb(shared.bodyColor), seed: MARK_SEED, board,
  }),
  controls(host) {
    const c = controlsFor(host);
    return {
      diameter: c.slider('diameter', { label: 'Diameter', min: 8, max: 120, step: 0.5, unit: 'mm', help: 'Across the widest part of what it holds.' }),
      clearance: c.slider('clearance', { label: 'Clearance', min: 0, max: 3, step: 0.05, unit: 'mm', help: 'Room between the cup and what it holds, all round.' }),
      count: c.stepper('count', { label: 'How many', min: 1, max: 8 }),
      depth: c.slider('depth', { label: 'Depth', min: 15, max: 200, step: 1, unit: 'mm', help: 'How deep the cup is.' }),
    };
  },
  rail: { size: ['diameter', 'clearance', 'count', 'depth'] },
  ready: [
    { id: 'spray-cans', name: 'Spray cans', settings: { diameter: 66, depth: 60, count: 2, thing: 'can' } },
    { id: 'paint-bottles', name: 'Paint bottles', settings: { diameter: 25, depth: 40, count: 6, thing: 'dropper' } },
    { id: 'paint-pots', name: 'Paint pots', settings: { diameter: 34, depth: 25, count: 4, thing: 'pot' } },
    { id: 'glue', name: 'Glue bottle', settings: { diameter: 38, depth: 45, count: 1, thing: 'bottle' } },
    { id: 'batteries', name: 'AA batteries', settings: { diameter: 14.5, depth: 30, count: 8, thing: 'battery' } },
  ],
  readyHeading: 'Ready-made round holders',
  hangOptions: (s) => hangOptionsFor(roundWidth(s), roundBack(s), s.hang),
  bounds(controls, s, room) {
    const slide = (key: string) => controls[key] as unknown as { setBounds(lo: number, hi: number): void };
    const fitsAcross = (n: number) => roundWidth({ ...s, count: n }) <= room.w;
    let most = 1;
    while (most < 8 && fitsAcross(most + 1)) most++;
    slide('count').setBounds(1, most);
    slide('depth').setBounds(15, room.h);
  },
  headline: (b) => `${b.s.count} × ${mm(b.s.diameter)} mm, ${mm(b.s.depth)} deep`,
  arrows(b) {
    const { diameter, depth } = b.s as RoundSettings;
    const W = b.result.report.size[0], r = boreOf(b.s as RoundSettings);
    return {
      min: [-W / 2, -ROUND_BACK - r, 0],
      max: [W / 2, -ROUND_BACK, depth],
      labels: { y: `Diameter ${sizeWords(diameter)}`, z: `Depth ${sizeWords(depth)}` },
    };
  },
  sizes: { y: { key: 'diameter', name: 'Diameter' }, z: { key: 'depth', name: 'Depth' } },
});
