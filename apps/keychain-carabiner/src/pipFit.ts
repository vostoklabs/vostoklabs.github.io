import { pipGeometry, pipLevels } from './geometry/pipChain';
import { DEFAULT_SETTINGS, PIP_ASPECT, coerceSettings, type SetSettings } from './state';
import type { Preset } from './presets';

/** The link sizes on offer, mm. */
export const PIP_SIZE = { min: 14, max: 40 };
/** The bar widths on offer, mm. */
export const PIP_BAR = { min: 2, max: 4.5 };

/** Whether these links' slopes, crossings and tips all come out clear: the worker's own solve. */
function prints(s: SetSettings, size: number, bar: number): boolean {
  return pipGeometry({ length: size, width: size / PIP_ASPECT[s.pipLinkAspect], bar }, pipLevels(s.pipLinkThick)).feasible;
}

/**
 * Make the print-in-place numbers printable for the link shape that is chosen, in place. A Cuban
 * link takes the widest bar its crossings can clear, which is its look; every other shape keeps the
 * bar it has and only comes down when that does not fit. Where no bar fits, the link grows to the
 * first size that prints. Returns what moved, so a caller can say so.
 */
export function fitPip(s: SetSettings): { bar?: number; size?: number } {
  const moved: { bar?: number; size?: number } = {};
  let widest = PIP_BAR.max;
  while (widest >= PIP_BAR.min && !prints(s, s.pipLinkSize, widest)) widest = Math.round((widest - 0.1) * 10) / 10;
  if (widest >= PIP_BAR.min) {
    const wanted = s.pipLinkAspect === 'cuban' ? widest : Math.min(s.pipLinkBar, widest);
    if (Math.abs(wanted - s.pipLinkBar) > 1e-6) s.pipLinkBar = moved.bar = wanted;
  }
  let size = PIP_SIZE.min;
  while (size < PIP_SIZE.max && !prints(s, size, s.pipLinkBar)) size++;
  if (s.pipLinkSize < size) s.pipLinkSize = moved.size = size;
  return moved;
}

/** A ready-made set's settings: its changes over the defaults, so it is the same set whatever was
 *  on screen before it. */
export function presetSettings(preset: Preset): SetSettings {
  const s = coerceSettings({ ...DEFAULT_SETTINGS, ...preset.patch });
  fitPip(s);
  return s;
}
