// Glue-in, the bauble's third way to print (`printMode: 'glue'`): the words, the added texts, the
// symbols and your logo as pieces of their own (`@vostok/turned` "Glue-in letters"), the slots in
// the body they glue into, and the plate they print on.
//
//   pieces   each connected letter flat, face down; a joined script word cut at its joins where
//            one flat face would stand too far off the body, and a letter that alone would split
//            by a straight cut or two into parts that each lie flat (the core's rules and numbers)
//   slots    the pieces grown by 0.2 mm round their sides, 1.2 mm deep all over: the build cuts
//            them from the body with the rest of its inside cuts
//   plate    the pieces in reading order: a row a line of words, then the added texts, then the
//            symbols (every copy of a repeated one), left to right (a split letter's parts side by
//            side), 3 mm apart; a row that would run past 150 mm goes on in the next. Plate 2, in
//            the words' colour.
//
// A piece that will not do (too big to lie flat even split, or too small to handle) is still drawn
// in its place, on the body and on the plate, while the status line says what to fix.
//
// The pieces carry no mark of their own, as the words' part never has: the body's foot and the
// hanger's stub carry it, as in every other mode.
import type { Diagnostic } from '@vostok/ui-kit';
import { csOf, type Keep } from '@vostok/manifold';
import { ringLength } from '@vostok/shapes';
import { glueFits, glueFloor, gluePieces, glueSolids, type BodyOutline, type Ring, type WrapLayout } from '@vostok/turned';

/** One thing that prints as glue-in pieces: the words (a block of lines), an added text or a
 *  symbol (a line of its own), with every copy's turn about the axis, degrees. */
export interface GlueItem {
  layout: WrapLayout;
  islands: Ring[][][];
  turns: number[];
  what: 'letters' | 'symbol';
}

/** What is said when a piece will not do: the same words before the build (`glueTooBig`, from
 *  `prepare`) and from it. */
export function glueSays(why: 'big' | 'small', what: GlueItem['what']): Diagnostic {
  if (why === 'big') return what === 'symbol'
    ? { level: 'error', code: 'glue-big-symbol', message: 'A symbol is too big to lie flat on the ornament', fix: 'Make it smaller, or the ornament bigger.' }
    // The letters are already as small as the face prints (`prepare` makes them smaller first).
    : { level: 'error', code: 'glue-big', message: 'A letter is too big to lie flat on the ornament', fix: 'Pick a bolder font, or make the ornament bigger.' };
  return what === 'symbol'
    ? { level: 'error', code: 'glue-small-symbol', message: 'A symbol has a part too small to glue in', fix: 'Make it bigger.' }
    : { level: 'error', code: 'glue-small', message: 'A letter is too small to glue in', fix: 'Make the words bigger.' };
}

/** Before the build, with no manifold: whether a letter (or a symbol's part) of this layout would
 *  stand too far off the body to glue in, even split into parts under flat faces of their own:
 *  exactly what the build refuses. */
export function glueTooBig(outline: BodyOutline, layout: WrapLayout, islands: Ring[][][]): boolean {
  return !glueFits(outline, layout, islands);
}

/** How the pieces lie on their plate, mm. */
export const GLUE_PLATE = { gap: 3, rowGap: 4, rowMax: 150 } as const;

export interface GlueBuild {
  /** Every slot, one solid, in the body's coordinates as it hangs; null when there are none. */
  slots: any | null;
  /** Every piece in its slot, one solid. */
  placed: any | null;
  /** Every piece as it prints, laid out on the letters' plate. */
  printed: any | null;
  /** Pieces of words and texts, and of symbols (each copy counted). */
  letters: number;
  symbols: number;
  /** Letters and symbols split into parts to lie flat (each copy counted): their parts are
   *  among the pieces, so the card and the toast say pieces. */
  split: number;
  /** The pieces' footprint on the bed, mm² and mm (for the estimate). */
  area: number;
  perimeter: number;
  diagnostics: Diagnostic[];
}

/**
 * The glue-in pieces of `items`, in the caller's scope (`keep`). `full`: the pieces' backs follow
 * the slots' floor and the slots are made, for the file; otherwise (a value moving) the pieces as
 * flat-backed prisms and no slots: from outside they look the same.
 */
export function buildGlue(wasm: any, keep: Keep, outline: BodyOutline, items: GlueItem[], raise: number, full: boolean): GlueBuild {
  const floor = full ? keep(glueFloor(wasm, outline)) : null;
  const slots: any[] = [];
  const placed: any[] = [];
  const rows: any[][] = [];
  const big = new Set<GlueItem['what']>();
  const small = new Set<GlueItem['what']>();
  let letters = 0;
  let symbols = 0;
  let split = 0;
  let area = 0;
  let perimeter = 0;
  for (const item of items) {
    const plan = gluePieces(wasm, outline, item.layout, item.islands, { raise });
    for (const r of plan.refused) (r.why === 'big' ? big : small).add(item.what);
    split += plan.split * item.turns.length;
    const solids = glueSolids(wasm, plan.pieces, floor);
    const lines: any[][] = [];
    plan.pieces.forEach((piece, i) => {
      const slot = keep(solids.slots[i]);
      const at = keep(solids.placed[i]);
      const flat = keep(solids.printed[i]);
      const row = (lines[item.what === 'symbol' ? 0 : piece.line] ??= []);
      for (const t of item.turns) {
        slots.push(t ? keep(slot.rotate([0, 0, t])) : slot);
        placed.push(t ? keep(at.rotate([0, 0, t])) : at);
        row.push(flat);
      }
      const n = item.turns.length;
      if (item.what === 'symbol') symbols += n;
      else letters += n;
      area += n * keep(csOf(wasm, piece.rings, 'Positive')).area();
      perimeter += n * piece.rings.reduce((a, r) => a + ringLength(r, true), 0);
    });
    rows.push(...lines.filter(Boolean));
  }

  // The plate: row under row, the first line at the back.
  const laid: any[] = [];
  let y = 0;
  for (const row of rows) {
    let x = 0;
    let h = 0;
    for (const piece of row) {
      const b = piece.boundingBox();
      const w = b.max[0] - b.min[0];
      const d = b.max[1] - b.min[1];
      if (x > 0 && x + w > GLUE_PLATE.rowMax) {
        y -= h + GLUE_PLATE.rowGap;
        x = 0;
        h = 0;
      }
      laid.push(keep(piece.translate([x - b.min[0], y - b.max[1], -b.min[2]])));
      x += w + GLUE_PLATE.gap;
      h = Math.max(h, d);
    }
    y -= h + GLUE_PLATE.rowGap;
  }

  const diagnostics: Diagnostic[] = [];
  for (const what of ['letters', 'symbol'] as const) {
    if (big.has(what)) diagnostics.push(glueSays('big', what));
    if (small.has(what)) diagnostics.push(glueSays('small', what));
  }
  const one = (list: any[]) => (list.length ? keep(wasm.Manifold.union(list)) : null);
  return { slots: one(slots), placed: one(placed), printed: one(laid), letters, symbols, split, area, perimeter, diagnostics };
}
