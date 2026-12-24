import type { Diagnostic } from '@vostok/ui-kit';
import { fontSupportsText } from '@vostok/fonts';
import { boreFor, type TopperSettings } from './state';
import type { GeometryResult } from './types';

/** A character of the symbol font: no letter of any alphabet lives in this range. */
const SYMBOL_CHAR = /[\uE000-\uF8FF]/g;

/** The letters alone: what a face has to write, since the symbols come from the symbol font. */
export const lettersOf = (text: string): string => text.replace(SYMBOL_CHAR, '');

/** What a build has to say about the topper it made. An error stops Download. */
export function diagnose({ warnings, depth, pieces }: GeometryResult, s: TopperSettings): Diagnostic[] {
  const out: Diagnostic[] = [];
  if (warnings.includes('no-letters')) {
    return [{ level: 'error', code: 'no-letters', message: 'There are no letters to print.', fix: 'Type a name.' }];
  }
  if (warnings.includes('letters-apart')) {
    out.push({
      level: 'error', code: 'letters-apart',
      message: 'The letters do not join up, so they cannot hold the pen hole.',
      fix: 'Make the border wider, or pick another plate under Plate.',
    });
  }
  if (warnings.includes('hole-too-wide')) {
    out.push({
      level: 'error', code: 'hole-too-wide',
      message: `A ${boreFor(s).toFixed(1)} mm hole does not fit inside these letters.`,
      fix: 'Pick a thicker font, or another plate under Plate.',
    });
  }
  if (!fontSupportsText(s.font, lettersOf(s.name + (s.layout === 'horizontal' ? s.secondLine : '')))) {
    out.push({
      level: 'warning', code: 'missing-letters',
      message: 'This font does not have every letter of the text.',
      fix: 'Pick another font.',
    });
  }
  if (pieces > 1) {
    out.push({
      level: 'warning', code: 'plate-in-pieces',
      message: `The plate is in ${pieces} separate pieces.`,
      fix: 'Raise Fill gaps under Plate.',
    });
  }
  if (s.wallThickness < 1.2) {
    out.push({
      level: 'warning', code: 'thin-wall',
      message: 'A hole wall under 1.2 mm can crack when the pen goes in.',
      fix: 'Raise Hole wall under Pen.',
    });
  }
  if (s.penPath !== 'through' && depth < boreFor(s) * 1.5) {
    out.push({
      level: 'warning', code: 'shallow-hole',
      message: `The hole is only ${depth.toFixed(1)} mm deep, so the topper will wobble.`,
      fix: 'Make the letters bigger, or raise Hole depth under Pen.',
    });
  }
  return out;
}

/** What a set has to say: each problem once, with the names it is about. */
export function diagnoseSet(toppers: { label: string; diagnostics: Diagnostic[] }[]): Diagnostic[] {
  const about = new Map<string, { d: Diagnostic; names: string[] }>();
  for (const { label, diagnostics } of toppers) {
    for (const d of diagnostics) {
      const seen = about.get(d.message) ?? { d, names: [] };
      seen.names.push(label);
      about.set(d.message, seen);
    }
  }
  return [...about.values()].map(({ d, names }) => ({
    ...d,
    message: `${names.length > 3 ? `${names.length} names` : names.join(', ')}: ${d.message}`,
  }));
}
