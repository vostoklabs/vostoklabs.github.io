import type { Diagnostic } from '@vostok/ui-kit';
import type { MagnetSettings } from './settings';
import type { GeometryResult } from './types';

/** An AMS holds this many filaments. */
const AMS_SLOTS = 4;
/** A disc wider than this holds a slider's halves too hard to slide, mm. */
const SLIDER_DISC_MAX = 8;

/**
 * What a build has to say about the magnet it made. An error stops Download. `colors`: the
 * filaments it prints in. `writes`: the font has every letter of the text.
 */
export function diagnose(
  built: Pick<GeometryResult, 'warnings' | 'magnet'>,
  s: MagnetSettings,
  colors: number,
  writes: boolean,
): Diagnostic[] {
  const out: Diagnostic[] = built.warnings.map((message) => ({ level: 'warning', code: 'pockets', message }));
  // No pocket at all is no magnet: the builder's last word says why, and what to change.
  const why = out.at(-1);
  if (s.magnetMode !== 'none' && built.magnet.placed === 0 && why) {
    why.level = 'error';
    why.code = 'no-pocket';
  }
  if (s.productType === 'slider' && s.magnetShape === 'disc' && s.magnetDiameter > SLIDER_DISC_MAX) {
    out.push({
      level: 'warning', code: 'strong-slider',
      message: `A ⌀${s.magnetDiameter} mm magnet holds a slider too hard to slide well.`,
      fix: 'Use ⌀5 to 8 mm.',
    });
  }
  if (colors > AMS_SLOTS) {
    out.push({
      level: 'warning', code: 'ams-slots',
      message: `This design prints in ${colors} colors, and an AMS holds ${AMS_SLOTS}.`,
      fix: 'Give two shapes the same color.',
    });
  }
  if (!writes) {
    out.push({
      level: 'warning', code: 'missing-letters',
      message: 'This font does not have every letter of the text.',
      fix: 'Pick another font.',
    });
  }
  return out;
}
