import type { Diagnostic } from '@vostok/ui-kit';
import type { GeometryResult } from './types';

/** What a build has to say about the keychain it made. An error stops Download. `writes`: the
 *  font has every letter of the text. */
export function diagnose(built: Pick<GeometryResult, 'outline' | 'warnings'>, writes: boolean): Diagnostic[] {
  const out: Diagnostic[] = built.warnings.map((message) => ({
    level: 'error', code: 'no-letters', message, fix: 'Type a name.',
  }));
  if (!writes) {
    out.push({
      level: 'warning', code: 'missing-letters',
      message: 'This font does not have every letter of the text.',
      fix: 'Pick another font.',
    });
  }
  const pieces = built.outline.plate.length;
  if (pieces > 1) {
    out.push({
      level: 'warning', code: 'plate-in-pieces',
      message: `The plate is in ${pieces} separate pieces.`,
      fix: 'Raise Fill gaps under Plate, or move the tab closer.',
    });
  }
  return out;
}
