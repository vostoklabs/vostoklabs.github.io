// The Screwdrivers: a block of holes for drivers, bits and hex keys, flat or tilted toward you.
import { hangOptionsFor } from '@vostok/pegboard/solids';
import { boxFrameOf } from '../geometry/build';
import { DRIVERS_FROM_BOARD_MIN, blockDepth, blockWidth, driversBack, driversWidth, type DriverThing, type DriversSpec, type HoleType } from '../geometry/drivers';
import { FILL, INK, url } from '../pictures';
import { MARK_SEED, coerceFields, controlsFor, defineAccessory, mm, rgb, sizeWords, HANGING, hangingSpec, type Hanging } from './common';

type Tilt = '0' | '15' | '30';

export interface DriversSettings extends Hanging {
  holeType: HoleType;
  size: number;
  count: number;
  rows: number;
  depth: number;
  tilt: Tilt;
  /** From the board to the holes, mm. */
  fromBoard: number;
  /** What is drawn in a screwdriver's holes: which ready-made it is. */
  thing: DriverThing;
}
/** A screwdriver's blade hangs below the block, so a tilted hole would point it into the board. */
const tiltOf = (s: Pick<DriversSettings, 'holeType' | 'tilt'>) => (s.holeType === 'driver' ? 0 : Number(s.tilt));
const DEFAULTS: DriversSettings = { holeType: 'driver', size: 8, count: 6, rows: 1, depth: 25, tilt: '0', fromBoard: 15, thing: 'screwdriver', hang: 'hooks', ...HANGING };
const HOLE_TYPES: readonly HoleType[] = ['driver', 'bit', 'hex'];
const TILTS: readonly Tilt[] = ['0', '15', '30'];

const LINE = `fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"`;
/** What goes in the hole. */
function holePicture(type: HoleType): string {
  if (type === 'driver') return url(64, 44, `<rect x="6" y="14" width="26" height="16" rx="5" ${FILL}/><path d="M32 22H57" ${LINE}/>`);
  if (type === 'bit') return url(64, 44, `<path d="M15 14h22l6 8-6 8H15z" ${FILL}/><path d="M43 22h11" ${LINE}/>`);
  return url(64, 44, `<path d="M20 38V14a6 6 0 0 1 6-6h20" ${LINE}/>`);
}

/** The block from the side, turned forward by `deg` over its upright back, a hole down through it. */
function tiltPicture(deg: number): string {
  const a = (deg * Math.PI) / 180, sn = Math.sin(a), cs = Math.cos(a);
  const d = 26, h = 15, x0 = 14, y0 = 38;
  const at = (fwd: number, up: number) => `${(x0 + fwd * cs + up * sn).toFixed(1)} ${(y0 + fwd * sn - up * cs - d * sn).toFixed(1)}`;
  const top = (y0 - (h * cs + d * sn)).toFixed(1);
  const side = `M${x0} ${y0}V${top}L${at(0, h)}L${at(d, h)}L${at(d, 0)}Z`;
  const hole = `<path d="M${at(d * 0.55, h)}L${at(d * 0.55, 2)}" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
  return url(64, 44, `<rect x="${x0 - 5}" y="4" width="4" height="36" rx="1" fill="${INK}"/><path d="${side}" ${FILL}/>${hole}`);
}

export const drivers = defineAccessory<DriversSettings>({
  id: 'drivers', name: 'Screwdrivers & bits', word: 'holder', group: 'Workshop', file: 'pegboard-screwdriver-holder.3mf',
  defaults: DEFAULTS,
  coerce: (raw) => coerceFields(raw, DEFAULTS, { holeType: HOLE_TYPES, tilt: TILTS, thing: ['screwdriver', 'deburring'] }),
  spec: (s, shared, board = true): DriversSpec => ({
    kind: 'drivers', holeType: s.holeType, size: s.size, count: s.count, rows: s.rows, depth: s.depth, tilt: tiltOf(s), fromBoard: s.fromBoard, thing: s.thing,
    ...hangingSpec(s),
    fit: shared.fit, boardThickness: shared.boardThickness, color: rgb(shared.bodyColor), seed: MARK_SEED, board,
  }),
  controls(host) {
    const c = controlsFor(host);
    return {
      holeType: c.tiles('holeType', {
        label: 'What goes in it?', columns: 3,
        options: [
          { value: 'driver', label: 'Screwdrivers', image: holePicture('driver') },
          { value: 'bit', label: 'Bits', image: holePicture('bit') },
          { value: 'hex', label: 'Hex keys', image: holePicture('hex') },
        ],
        // A bit's pocket has one size, a shaft and a key are measured differently, and the pitch
        // changes what fits.
        after: () => { host.state().thing = 'screwdriver'; host.resync(); },
      }),
      size: c.slider('size', { label: 'Shaft thickness', min: 2, max: 14, step: 0.5, unit: 'mm' }),
      count: c.stepper('count', { label: 'How many', min: 1, max: 12 }),
      rows: c.stepper('rows', { label: 'Rows', min: 1, max: 4 }),
      depth: c.slider('depth', { label: 'Depth', min: 8, max: 80, step: 1, unit: 'mm', help: 'How deep the holes are.' }),
      fromBoard: c.slider('fromBoard', { label: 'Distance from the board', min: DRIVERS_FROM_BOARD_MIN, max: 40, step: 1, unit: 'mm', help: 'Room behind the holes, so a fat handle clears the board.' }),
      tilt: c.tiles('tilt', {
        label: 'Tilt', columns: 3,
        options: [
          { value: '0', label: 'Flat', image: tiltPicture(0) },
          { value: '15', label: '15°', image: tiltPicture(15) },
          { value: '30', label: '30°', image: tiltPicture(30) },
        ],
      }),
    };
  },
  rail: { shape: ['holeType', 'tilt'], size: ['size', 'count', 'rows', 'depth', 'fromBoard'] },
  ready: [
    { id: 'bits', name: 'Bits', settings: { holeType: 'bit', count: 8, rows: 2, depth: 16, thing: 'screwdriver' } },
    { id: 'screwdrivers', name: 'Screwdrivers', settings: { holeType: 'driver', size: 8, count: 6, rows: 1, depth: 25, thing: 'screwdriver' } },
    { id: 'hex-keys', name: 'Hex keys', settings: { holeType: 'hex', size: 6, count: 6, rows: 1, depth: 25, thing: 'screwdriver' } },
    { id: 'deburring', name: 'Deburring tool', settings: { holeType: 'driver', size: 10, count: 1, rows: 1, depth: 25, thing: 'deburring' } },
  ],
  readyHeading: 'Ready-made holders',
  hangOptions: (s) => hangOptionsFor(driversWidth(s), driversBack({ ...s, tilt: tiltOf(s) }), s.hang),
  bounds(controls, s, room) {
    const slide = (key: string) => controls[key] as unknown as { setBounds(lo: number, hi: number): void };
    let most = 1;
    while (most < 12 && driversWidth({ ...s, count: most + 1 }) <= room.w) most++;
    slide('count').setBounds(1, most);
  },
  refine(controls, s) {
    controls.size!.hidden = s.holeType === 'bit';
    // A screwdriver is measured across its shaft, a hex key across its flats.
    (controls.size as unknown as { setBounds(lo: number, hi: number, label?: string): void }).setBounds(2, 14, s.holeType === 'hex' ? 'Key size' : 'Shaft thickness');
    controls.tilt!.hidden = s.holeType === 'driver';
  },
  headline: (b) => `${b.s.count * b.s.rows} holes, ${mm(b.s.depth)} deep`,
  arrows(b) {
    const s = b.s as DriversSettings;
    const W = blockWidth(s), D = blockDepth(s), tilt = tiltOf(s);
    return {
      min: [-W / 2, -D, 0],
      max: [W / 2, 0, s.depth],
      labels: { x: `Row ${sizeWords(W)}`, z: `Depth ${sizeWords(s.depth)}` },
      ...(tilt > 0 ? { matrix: boxFrameOf(D, tilt) } : {}),
    };
  },
  sizes: { z: { key: 'depth', name: 'Depth' } },
});
