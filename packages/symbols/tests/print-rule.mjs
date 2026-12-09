/*
  The print rule for a symbol printed raised: what the Christmas collection, and every drawing of
  our own, is held to by symbols.test.mjs (and what scripts read when they draw a sheet of them).

  Measured at 12 mm, the symbol's longest side, about as small as one is put on an ornament, or
  at a drawing's own smallest size where its detail is finer (SymbolEntry.smallest):

    - nothing narrower than 0.8 mm (two 0.4 mm nozzle lines) except at a tip: the material an
      opening by a 0.4 mm disc takes away comes off in pieces of 0.5 mm² at most, the rounding of
      a sharp point and no more. A stroke too thin to print is a long piece.
    - no gap narrower than 0.8 mm except at a corner: the same of what a closing by that disc fills
      in. A gap the slicer would close up, or a hole too small to stay open, is a long piece.
    - few islands (six at most), none smaller than 2 mm², so nothing is a crumb;
    - bold: its material covers at least a quarter of its bounding box, so it is a filled
      silhouette and not a line drawing.

  `printReport(wasm, csOf, shapes)` takes the shapes at that size (symbolShapes(id, 12)) and the
  manifold module, with @vostok/manifold's `csOf`, and frees what it makes.
*/

export const PRINT_SIZE = 12;
export const MIN_FEATURE = 0.8;
export const MAX_SLIVER = 0.5;
export const MAX_ISLANDS = 6;
export const MIN_ISLAND = 2;
export const MIN_INK = 0.25;

/** The symbol measured, and what breaks the rule (empty when nothing does). */
export function printReport(wasm, csOf, shapes) {
  const made = [];
  const keep = (cs) => (made.push(cs), cs);
  try {
    const cs = keep(csOf(wasm, shapes.flat(), 'Positive'));
    const r = MIN_FEATURE / 2;
    const open = keep(keep(cs.offset(-r, 'Round', 2, 64)).offset(r, 'Round', 2, 64));
    const close = keep(keep(cs.offset(r, 'Round', 2, 64)).offset(-r, 'Round', 2, 64));
    const largest = (diff) => Math.max(0, ...keep(diff).decompose().map((p) => keep(p).area()));
    const thin = largest(cs.subtract(open));
    const narrow = largest(close.subtract(cs));
    const pieces = cs.decompose().map((p) => keep(p).area());
    const { min, max } = cs.bounds();
    const ink = cs.area() / ((max[0] - min[0]) * (max[1] - min[1]));
    const report = { islands: pieces.length, smallestIsland: Math.min(...pieces), ink, thin, narrow, problems: [] };
    const say = (what) => report.problems.push(what);
    if (thin > MAX_SLIVER) say(`${thin.toFixed(2)} mm² narrower than ${MIN_FEATURE} mm in one place`);
    if (narrow > MAX_SLIVER) say(`a gap narrower than ${MIN_FEATURE} mm over ${narrow.toFixed(2)} mm²`);
    if (pieces.length > MAX_ISLANDS) say(`${pieces.length} pieces`);
    if (report.smallestIsland < MIN_ISLAND) say(`a piece of ${report.smallestIsland.toFixed(2)} mm²`);
    if (ink < MIN_INK) say(`fills ${(ink * 100).toFixed(0)} % of its box`);
    return report;
  } finally {
    for (const cs of made) cs.delete();
  }
}
