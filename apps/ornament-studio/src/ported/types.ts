// The designs ported from Laser Studio, as the screen lays them out and the worker builds them.
// Every one prints the flat ornament's way (`buildPiece`): a base slab `thickness` mm thick, and
// the raised parts `raise` mm on top of it in their colours. Laser Studio's light sheet becomes a
// raised part, its dark sheet the base, and what it engraves on the light sheet is cut out of the
// raised part, so the base's colour shows through (the names round a ring, the tiles' letters).
import type { Pt, Shapes } from '@vostok/shapes';
import type { PieceRequest } from '../geometry/flat';
import type { FlatRole, FlatSymbolIn } from '../geometry/flatTypes';

/** The four: the names stacked into a tree, the round ornament with a name across it and names
 *  round its rim, the crossword of names in a round frame, and the snowflake gift tag. */
export type PortedDesign = 'names-tree' | 'name-ring' | 'crossword' | 'snowflake-tag';

/** Shapes grown by `grow` mm before they are used (Laser Studio's hairline bold), or as they are. */
export interface Grown {
  shapes: Shapes;
  grow?: number;
}

/** A raised part as laid out: what stands up, and what is cut out of it so the base shows. */
export interface PortedRaised {
  role: FlatRole;
  /** The part's name in the slicer. */
  name: string;
  colour: string;
  /** Material, unioned. */
  material: Grown[];
  /** Cut out of it: inset letters, the gaps between tiles. */
  cut?: Grown[];
}

/** A design laid out on the main thread: shapes in millimetres, Y up, no booleans done yet. */
export interface PortedLayout {
  design: PortedDesign;
  /** The base's outline, unioned. */
  base: Grown[];
  /** Every hole the union leaves is filled (a tag and the wood hanging off it are one solid);
   *  false keeps them (a letter's counter in the names tree). */
  fillBase: boolean;
  /** Cut through the base after it is filled: a snowflake's windows. */
  holes: Shapes;
  /** Islands of the base still apart once it is unioned are joined to the largest by bars this
   *  wide, mm (the names tree, as Laser Studio bridges a hug); 0 joins nothing. */
  bridge: number;
  /** Laid out in this order; a later part gives way where an earlier one already stands. */
  raised: PortedRaised[];
  /** Where Laser Studio hangs the design from its own hole, and how big: the star's middle, the
   *  tag's top. For a holder that punches a hole; the loop ignores it. */
  hole: { at: Pt; dia: number } | null;
  /** The capitals' height of the design's main words, mm, for the status line; null without. */
  cap: number | null;
}

/** What the worker is asked: the layout, the base's name and colour, and the flat piece's own
 *  numbers (thickness, hanger, raise, seeds). */
export interface PortedRequest extends PieceRequest {
  layout: PortedLayout;
  base: { name: string; colour: string };
  /** The symbols on a design that takes them (the Family ring), and the colour they are raised
   *  in (its name's). Absent: the design takes none. */
  symbols?: FlatSymbolIn[];
  symbolColour?: string;
}
