import { contrastRatio, type Diagnostic } from '@vostok/ui-kit';
import type { BuildResult } from './geometry/buildSign';
import type { SignParams } from './types';

/** Every letter that is printed, which a font has to have. The second line is not used Down. */
export const lettersOf = (s: SignParams): string => s.text + (s.orientation === 'vertical' ? '' : s.text2);

/** Two filaments this close read as one from across the street. */
const SAME_COLOR = 1.6;

/** What a build has to say about the sign it made. An error stops Download. `s`: the settings it
 *  was made from; `writes`: whether a font has every letter of a text. */
export function diagnose(
  built: Pick<BuildResult, 'parts' | 'warnings'>,
  s: SignParams,
  writes: (fontId: string, text: string) => boolean,
): Diagnostic[] {
  if (!built.parts.length) return [{ level: 'error', code: 'no-text', message: 'There is no number to print.', fix: 'Type one on the right.' }];

  const out: Diagnostic[] = built.warnings.map((warning) => {
    // Each says what is wrong in its first sentence and what to do about it in the rest.
    const [message, ...fix] = warning.split(/(?<=\.) /);
    // Loose numbers are what "No plate" is for; with a divider the sign was meant to be one piece.
    const expected = /^Turned|^Screw holes moved/.test(warning) || (/print unattached/.test(warning) && s.divider === 'none');
    return { level: expected ? 'info' : 'warning', message: message!, ...(fix.length ? { fix: fix.join(' ') } : {}) };
  });

  if (!writes(s.fontId, lettersOf(s))) {
    out.push({ level: 'warning', code: 'missing-letters', message: 'This font does not have every letter of the text.', fix: 'Pick another font.' });
  }

  // The letters against what is behind them: the panel or the plate, or, cut into a panel, the
  // panel against the plate that shows through. With no plate, or cut right through it: the wall.
  const cutIn = s.relief === 'recessed';
  if (s.shape !== 'none' && (s.panelOn || !cutIn)) {
    const behind = s.panelOn ? s.panelColor : s.plateColor;
    if (contrastRatio(cutIn ? s.plateColor : s.textColor, behind) < SAME_COLOR) {
      out.push({ level: 'warning', code: 'same-color', message: 'The letters are nearly the same color as what is behind them.', fix: 'Pick another color under Colors.' });
    }
  }
  return out;
}
