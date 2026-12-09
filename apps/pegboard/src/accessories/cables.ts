// Cable clips: a strip of snap-in rings, side by side or stacked, sized by the cable.
import { sliderRow } from '@vostok/ui-kit';
import { hangOptionsFor } from '@vostok/pegboard/solids';
import { cablesBack, cablesWidth, type CableDirection, type CablesSpec } from '../geometry/cables';
import { FILL, INK, url } from '../pictures';
import { MARK_SEED, coerceFields, controlsFor, defineAccessory, rgb, saysLimit, sizeWords, HANGING, hangingSpec, type Hanging } from './common';

export interface CablesSettings extends Hanging {
  cable: number;
  count: number;
  direction: CableDirection;
}
const DEFAULTS: CablesSettings = { cable: 6, count: 4, direction: 'across', hang: 'hooks', ...HANGING };
const COUNT_MAX = 10;

const ring = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="4.5" fill="none" stroke="${INK}" stroke-width="2.2"/>`;
const line = (d: string) => `<path d="${d}" stroke="${INK}" stroke-width="2" stroke-linecap="round" fill="none"/>`;
/** Seen from the front: rings in a row, the cables running up and down through them. */
const acrossPicture = url(64, 44, `<rect x="6" y="14" width="52" height="16" rx="2" ${FILL}/>${[14, 26, 38, 50].map((x) => line(`M${x} 4V40`) + ring(x, 22)).join('')}`);
/** Seen from the front: rings in a column, the cables running across. */
const downPicture = url(64, 44, `<rect x="24" y="3" width="16" height="38" rx="2" ${FILL}/>${[10, 22, 34].map((y) => line(`M6 ${y}H58`) + ring(32, y)).join('')}`);

export const cables = defineAccessory<CablesSettings>({
  id: 'cables', name: 'Cable clips', word: 'cable clip', group: 'Basics', file: 'pegboard-cable-clips.3mf',
  defaults: DEFAULTS,
  coerce: (raw) => coerceFields(raw, DEFAULTS, { direction: ['across', 'down'] }),
  spec: (s, shared, board = true): CablesSpec => ({
    kind: 'cables', cable: s.cable, count: s.count, direction: s.direction, ...hangingSpec(s),
    fit: shared.fit, boardThickness: shared.boardThickness, color: rgb(shared.bodyColor), seed: MARK_SEED, board,
  }),
  controls(host) {
    const c = controlsFor(host);
    return {
      // How many fit the printer follows the cable and the direction, so these re-read every limit.
      cable: sliderRow({
        label: 'Cable thickness', min: 2, max: 20, step: 0.5, unit: 'mm', value: host.state().cable, onLimit: saysLimit('Cable thickness'),
        onInput: (v) => { host.state().cable = v; host.resync(); host.changed(); },
      }),
      count: c.stepper('count', { label: 'How many', min: 1, max: COUNT_MAX }),
      direction: c.tiles('direction', {
        label: 'Direction',
        options: [{ value: 'across', label: 'Across', image: acrossPicture }, { value: 'down', label: 'Down', image: downPicture }],
        after: () => host.resync(),
      }),
    };
  },
  rail: { shape: ['direction'], size: ['cable', 'count'] },
  ready: [
    { id: 'usb', name: 'USB cables', settings: { cable: 4.5, count: 6, direction: 'across' } },
    { id: 'power', name: 'Power cords', settings: { cable: 8, count: 4, direction: 'across' } },
    { id: 'run', name: 'Cable run', settings: { cable: 6, count: 4, direction: 'down' } },
  ],
  readyHeading: 'Ready-made clips',
  hangOptions: (s) => hangOptionsFor(cablesWidth(s), cablesBack(s), s.hang),
  bounds(controls, s, room) {
    const count = controls.count as unknown as { setBounds(lo: number, hi: number): void };
    const fits = (n: number) => (s.direction === 'across' ? cablesWidth({ ...s, count: n }) <= room.w : cablesBack({ ...s, count: n }) <= room.h);
    let most = 1;
    while (most < COUNT_MAX && fits(most + 1)) most++;
    count.setBounds(1, most);
  },
  headline: (b) => `${b.s.count} × ${sizeWords(b.s.cable)} cable`,
  arrows(b) {
    const s = b.s as CablesSettings;
    const [W, depth, H] = b.result.report.size;
    const words = `${s.count} × ${sizeWords(s.cable)} cable`;
    return { min: [-W / 2, -depth, 0], max: [W / 2, 0, H], labels: s.direction === 'across' ? { x: words } : { z: words } };
  },
  // The line along the strip: pressed, it types the cable's thickness.
  sizes: { x: { key: 'cable', name: 'Cable thickness' }, z: { key: 'cable', name: 'Cable thickness' } },
});
