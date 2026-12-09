// The Tape holder: rolls on an arm, sized by the roll.
import { hangOptionsFor } from '@vostok/pegboard/solids';
import { BUMP_LENGTH, TAPE_BACK, armHeight, tapeBack, tapeWidth, type TapeSpec, type TapeThing } from '../geometry/tape';
import { MARK_SEED, REACH_BEHIND, coerceFields, controlsFor, defineAccessory, mm, rgb, sizeWords, HANGING, hangingSpec, type Hanging } from './common';

export interface TapeSettings extends Hanging {
  rollWidth: number;
  core: number;
  count: number;
  /** What is drawn on the arm: which ready-made it is. */
  thing: TapeThing;
}
const DEFAULTS: TapeSettings = { rollWidth: 19, core: 25, count: 1, thing: 'roll', hang: 'hooks', ...HANGING };

export const tape = defineAccessory<TapeSettings>({
  id: 'tape', name: 'Tape holder', word: 'tape holder', group: 'Workshop', file: 'pegboard-tape-holder.3mf',
  defaults: DEFAULTS,
  coerce: (raw) => coerceFields(raw, DEFAULTS, { thing: ['roll', 'spool'] }),
  spec: (s, shared, board = true): TapeSpec => ({
    kind: 'tape', rollWidth: s.rollWidth, core: s.core, count: s.count, thing: s.thing, ...hangingSpec(s),
    fit: shared.fit, boardThickness: shared.boardThickness, color: rgb(shared.bodyColor), seed: MARK_SEED, board,
  }),
  controls(host) {
    // Roll width and How many share the arm's length: every change re-reads each one's limit.
    const c = controlsFor({ ...host, syncHang: host.resync });
    return {
      rollWidth: c.slider('rollWidth', { label: 'Roll width', min: 5, max: 80, step: 1, unit: 'mm' }),
      core: c.slider('core', { label: 'Core size', min: 20, max: 80, step: 1, unit: 'mm', help: 'Across the hole in the roll, often about 25, 50 or 76 mm.' }),
      count: c.stepper('count', { label: 'How many', min: 1, max: 3 }),
    };
  },
  rail: { size: ['rollWidth', 'core', 'count'] },
  ready: [
    { id: 'desk', name: 'Desk tape', settings: { rollWidth: 19, core: 25, thing: 'roll' } },
    { id: 'masking', name: 'Masking tape', settings: { rollWidth: 48, core: 76, thing: 'roll' } },
    { id: 'packing', name: 'Packing tape', settings: { rollWidth: 50, core: 76, thing: 'roll' } },
    { id: 'spool', name: 'Filament spool', settings: { rollWidth: 68, core: 53, count: 1, thing: 'spool' } },
  ],
  readyHeading: 'Ready-made tape holders',
  hangOptions: (s) => hangOptionsFor(tapeWidth(s), tapeBack(s), s.hang),
  bounds(controls, s, room) {
    const slide = (key: string) => controls[key] as unknown as { setBounds(lo: number, hi: number): void };
    const free = room.d - REACH_BEHIND - TAPE_BACK - BUMP_LENGTH;
    slide('rollWidth').setBounds(5, Math.max(5, Math.min(80, Math.floor(free / s.count - 1))));
    slide('count').setBounds(1, Math.max(1, Math.min(3, Math.floor(free / (s.rollWidth + 1)))));
  },
  headline: (b) => `${b.s.count} × ${mm(b.s.rollWidth)} mm, core ${mm(b.s.core)} mm`,
  arrows(b) {
    const { rollWidth, core } = b.s as TapeSettings;
    const W = b.result.report.size[0];
    return {
      min: [-W / 2, -TAPE_BACK - rollWidth, 0],
      max: [W / 2, -TAPE_BACK, armHeight(core)],
      labels: { y: `Roll width ${sizeWords(rollWidth)}` },
    };
  },
  sizes: { y: { key: 'rollWidth', name: 'Roll width' } },
});
