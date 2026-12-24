import type { Diagnostic } from '@vostok/ui-kit';

/*
  What a build has to say about the set it made. The builder says what happened (`buildSet`'s
  warnings); this adds how bad it is and what to do about it. An error is a set that will not work
  once printed, and stops Download.
*/

type Note = Pick<Diagnostic, 'level' | 'code' | 'fix'>;

/** The builder's messages, by how each one starts. */
const NOTES: [RegExp, Note][] = [
  [/^These print-in-place links would fuse/, { level: 'error', code: 'links-fuse', fix: 'Make the links bigger or their bar thinner.' }],
  [/^The hook came out solid/, { level: 'error', code: 'hook-solid', fix: 'Make the hook bigger or its bar thinner.' }],
  [/^The (link|connector) came out solid/, { level: 'error', code: 'link-solid', fix: 'Make it bigger or its bar thinner.' }],
  [/^The chain cannot be put together/, { level: 'error', code: 'chain-blocked', fix: 'Make the links bigger, or thinner.' }],
  [/^The set does not fit on one plate/, { level: 'error', code: 'plate-full', fix: 'Make it smaller, use fewer links, or pick a larger plate in Print layout.' }],
  [/^The (link|connector) is too small/, { level: 'warning', code: 'link-small', fix: 'Make it bigger or its bar thinner.' }],
  [/^The print-in-place chain wants/, { level: 'warning', code: 'bridges-thin', fix: 'Raise Link thickness under Chain.' }],
  [/^The symbol barely touches/, { level: 'warning', code: 'symbol-loose', fix: 'Drag it onto the hook.' }],
  [/^The charm came out solid/, { level: 'warning', code: 'charm-solid', fix: 'Make the charm bigger or its frame thinner.' }],
  [/^The symbol does not fit on the charm/, { level: 'warning', code: 'charm-symbol-lost', fix: 'Make the charm bigger or pick another shape.' }],
  [/^The swivel needs/, { level: 'warning', code: 'swivel-thin', fix: 'Raise Thickness under Hook.' }],
  [/^A [\d.]+ mm stem needs/, { level: 'warning', code: 'stem-thinned', fix: 'Raise Thickness under Hook.' }],
  // What the builder adjusted on its own: nothing to do.
  [/^The symbol on the charm was made smaller/, { level: 'warning', code: 'charm-symbol-smaller' }],
  [/^The links were thickened/, { level: 'warning', code: 'links-thickened' }],
  [/^The link bar was made thinner/, { level: 'warning', code: 'link-bar-thinner' }],
];

/** `lostShape`: a shape the design names is not there to build with, so another stood in for it.
 *  `lostSymbol`: a symbol it names is no longer in the library. */
export function diagnose(warnings: readonly string[], lostShape: boolean, lostSymbol: boolean): Diagnostic[] {
  const out: Diagnostic[] = warnings.map((message) => ({
    ...(NOTES.find(([start]) => start.test(message))?.[1] ?? { level: 'warning' as const }),
    message,
  }));
  if (lostShape) {
    out.unshift({ level: 'error', code: 'lost-shape', message: 'A shape in this design did not load.', fix: 'Reload the page, or pick another shape.' });
  }
  if (lostSymbol) {
    out.push({ level: 'warning', code: 'lost-symbol', message: 'The symbol in this design is no longer available.', fix: 'Pick another one.' });
  }
  return out;
}
