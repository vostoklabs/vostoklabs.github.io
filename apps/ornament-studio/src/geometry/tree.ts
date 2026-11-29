// The family tree, built in the worker: the shelf welds the layout made on the main thread into one
// piece (`weldFamilyTree`); the base is that whole outline, and the names, the star and the year
// stand on it in their colours. The loop or the spinner, the voids and the parts by colour are
// the flat ornament's own (`buildPiece`).
import type { Diagnostic } from '@vostok/ui-kit';
import { bboxOf, mapShapes, type Shapes } from '@vostok/shapes';
import { weldFamilyTree } from '@vostok/laser/family-tree';
import { buildPiece, holderDesign, holderFor, type Raised } from './flat';
import type { FlatDesign, FlatResult, TreeRequest } from './flatTypes';

export function buildTree(wasm: any, req: TreeRequest): FlatResult {
  const t0 = performance.now();
  const diagnostics: Diagnostic[] = [];
  const tree = weldFamilyTree(wasm, req.layout);
  if (tree.loose > 0) diagnostics.push({ level: 'error', code: 'tree-loose', message: 'Some letters would come loose: shorten or change those names' });
  // Centred on its box, as the flat shapes are, so both kinds sit the same way on the plate.
  const b = bboxOf(tree.outline);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const centred = (s: Shapes): Shapes => mapShapes(s, ([x, y]) => [x - cx, y - cy]);
  const { names, star, year } = tree.parts;
  const outline = centred(tree.outline);
  // The holder made here rather than in `buildPiece`, so the 2D view gets it to drag.
  const holder = req.hanger === 'spinner' || !outline.length ? null : holderFor(wasm, outline, req.hanger, req.holder);
  const raised: Raised[] = [
    { role: 'names', name: 'Names', colour: req.colours.names, shapes: centred(names) },
    // The star runs to the outline's edge: on a spinner it gives way to the sweep.
    { role: 'star', name: 'Star', colour: req.colours.star, shapes: centred(star), toEdge: true },
    { role: 'year', name: 'Year', colour: req.colours.year, shapes: centred(year) },
  ];
  const piece = buildPiece(wasm, req, outline, raised, { name: 'Tree', colour: req.colours.base }, diagnostics, holder);
  const design: FlatDesign = {
    footprint: holder?.footprint ?? outline,
    details: [],
    words: null,
    symbols: [],
    eye: holder ? { at: holder.eye, r: holder.eyeR } : null,
    ...(holder && req.hanger !== 'spinner' ? { holder: holderDesign(outline, req.hanger, holder) } : {}),
    raised: raised.map((r) => ({ shapes: r.shapes, colour: r.colour })),
  };
  return { ...piece, diagnostics, notes: [], cap: null, design, resolution: req.resolution ?? 'full', ms: performance.now() - t0 };
}
