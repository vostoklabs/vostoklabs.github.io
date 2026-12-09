// The Headphone holder: an arm for the headband, on the bed or raised over a tray.
import { sliderRow } from '@vostok/ui-kit';
import { hangOptionsFor } from '@vostok/pegboard/solids';
import { ARM_HEIGHT, LIP_RISE, REACH_OVER_BAND, armBottom, headphonesBack, headphonesWidth, type HeadphonesSpec } from '../geometry/headphones';
import { FILL, INK, url } from '../pictures';
import { MARK_SEED, REACH_BEHIND, coerceFields, controlsFor, defineAccessory, mm, rgb, saysLimit, sizeWords, HANGING, hangingSpec, type Hanging } from './common';

type Tray = 'none' | 'tray';

export interface HeadphonesSettings extends Hanging {
  band: number;
  reach: number;
  tray: Tray;
}
/** The arm just long enough for the band: nothing stands further out than it needs to. */
const DEFAULTS: HeadphonesSettings = { band: 45, reach: 45 + REACH_OVER_BAND, tray: 'none', hang: 'hooks', ...HANGING };
/** The headband's range, and the most the arm reaches, mm. */
const BAND = { min: 25, max: 75 } as const;
const REACH_MAX = 160;

/** The reach for a new headband width: the arm grows and shrinks with the band, keeping any extra
 *  length the customer gave it, never shorter than the band needs. */
export const reachForBand = (s: Pick<HeadphonesSettings, 'band' | 'reach'>, band: number): number =>
  Math.min(REACH_MAX, Math.max(band + REACH_OVER_BAND, s.reach + band - s.band));

const hasTray = (s: Pick<HeadphonesSettings, 'tray'>) => s.tray === 'tray';
const boardEdge = `<rect x="9" y="4" width="4" height="36" rx="1" fill="${INK}"/>`;
/** Side on: the arm at the foot of the back plate. */
const noTrayPicture = url(64, 44, `${boardEdge}<path d="M14 7V40H56V30H51V36H18V7Z" ${FILL}/>`);
/** Side on: the tray on the bed, the arm up over it. */
const trayPicture = url(64, 44, `${boardEdge}<path d="M14 4V40H46V34H43V37H18V4Z" ${FILL}/><path d="M18 15H55V9H51V12H18Z" ${FILL}/>`);

export const headphones = defineAccessory<HeadphonesSettings>({
  id: 'headphones', name: 'Headphones', word: 'holder', group: 'Basics', file: 'pegboard-headphones.3mf',
  defaults: DEFAULTS,
  coerce: (raw) => coerceFields(raw, DEFAULTS, { tray: ['none', 'tray'] }),
  spec: (s, shared, board = true): HeadphonesSpec => ({
    kind: 'headphones', band: s.band, reach: s.reach, tray: hasTray(s), ...hangingSpec(s),
    fit: shared.fit, boardThickness: shared.boardThickness, color: rgb(shared.bodyColor), seed: MARK_SEED, board,
  }),
  controls(host) {
    const c = controlsFor(host);
    return {
      // The arm follows the band, so a change here moves the reach and re-reads every limit.
      band: sliderRow({
        label: 'Headband width', min: BAND.min, max: BAND.max, step: 1, unit: 'mm', value: host.state().band, onLimit: saysLimit('Headband width'),
        help: 'Measure the band where it rests on the holder.',
        onInput: (v) => { const s = host.state(); s.reach = reachForBand(s, v); s.band = v; host.resync(); host.changed(); },
      }),
      reach: c.slider('reach', { label: 'Reach', min: BAND.min + REACH_OVER_BAND, max: REACH_MAX, step: 1, unit: 'mm', help: 'How far the arm stands out from the board.' }),
      tray: c.tiles('tray', { label: 'Tray', options: [{ value: 'none', label: 'No tray', image: noTrayPicture }, { value: 'tray', label: 'Tray', image: trayPicture }] }),
    };
  },
  rail: { shape: ['tray'], size: ['band', 'reach'] },
  ready: [
    { id: 'headphones', name: 'Headphones', settings: { band: 45, reach: 45 + REACH_OVER_BAND, tray: 'none' } },
    { id: 'with-tray', name: 'With a tray', settings: { band: 45, reach: 80, tray: 'tray' } },
  ],
  readyHeading: 'Ready-made holders',
  hangOptions: (s) => hangOptionsFor(headphonesWidth({ tray: hasTray(s) }), headphonesBack({ tray: hasTray(s), hang: s.hang }), s.hang),
  bounds(controls, s, room) {
    const reach = controls.reach as unknown as { setBounds(lo: number, hi: number): void };
    const lo = s.band + REACH_OVER_BAND;
    reach.setBounds(lo, Math.max(lo, Math.min(REACH_MAX, Math.floor(room.d - REACH_BEHIND))));
  },
  headline: (b) => `Reach ${mm(b.s.reach)} mm, headband ${mm(b.s.band)} mm`,
  arrows(b) {
    const { band, reach } = b.s as HeadphonesSettings;
    const base = armBottom({ tray: hasTray(b.s) });
    return {
      min: [-band / 2, -reach, base],
      max: [band / 2, 0, base + ARM_HEIGHT + LIP_RISE],
      labels: { x: `Headband ${sizeWords(band)}`, y: `Reach ${sizeWords(reach)}` },
    };
  },
  sizes: { x: { key: 'band', name: 'Headband width' }, y: { key: 'reach', name: 'Reach' } },
});
