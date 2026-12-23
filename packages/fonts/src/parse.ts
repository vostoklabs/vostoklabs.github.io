// A font file parsed, and nothing else of this package: for a worker that is given the file's
// address (`getFontUrl` on the page) and draws the letters itself, without the library's globs.
/// <reference path="./declarations.d.ts" />
import * as opentype from 'opentype.js';

/** Parse a .ttf/.otf. Kept here so apps never need to depend on opentype directly: the package
 *  owns the one copy. */
export function parseFont(buffer: ArrayBuffer): any {
  return opentype.parse(buffer);
}
