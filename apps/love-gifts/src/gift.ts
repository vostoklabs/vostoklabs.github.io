// What a gift is: what is typed, which settings it has, and how it is built. Every gift is one
// file in gifts/ that fills this in; the page, the worker and the picture maker read it.
import type { Kit } from './kit/kit';
import type { PairId } from './kit/palette';
import type { Spot } from './kit/ring';
import type { Solid, V3 } from './kit/solid';

export type GroupId = 'keychains' | 'couples' | 'games' | 'boxes' | 'cards' | 'signs' | 'home';

/** Whose words they are: words typed on one gift open on the next one under the same role. */
export type Role = 'name' | 'you' | 'them' | 'date' | 'song' | 'artist' | 'link' | 'names';

export interface Word {
  key: string;
  label: string;
  /** What the gift opens with. `{them|Ben}`: the name typed for them, "Ben" until there is one. */
  sample: string;
  /** The longest text the gift is made for; per line in a list. Never a cut: the field takes
   *  everything, a longer word is a problem said on the status line, and one carried from another
   *  gift is not taken. */
  max: number;
  role?: Role;
  /** One line (default), several lines, or a list with one piece a line. `day`, `month`, `year`. */
  kind?: 'line' | 'lines' | 'list' | 'day' | 'month' | 'year' | 'link';
  /** Most lines in `lines` and `list`. */
  rows?: number;
  hint?: string;
  /** Offers "Add more names": the field becomes a list, and each line one more of this gift. */
  more?: boolean;
  /** One short sentence in the "?" beside the label. */
  help?: string;
  /** Asked for only while this holds ("On the box" when there is a box). What it held is kept. */
  when?: (v: Values) => boolean;
}

/** The categories on the left, in rail order. The colours themselves come from `slots`. */
export type Category = 'shape' | 'size' | 'text' | 'symbol' | 'pattern' | 'ring' | 'colors' | 'fit';

/** One of the gift's own settings, for what the shared ones below do not say. */
interface Own {
  key: string;
  label: string;
  /** The category it sits in: the thing it changes. */
  in: Category;
  /** One short sentence in the "?" beside the label. */
  help?: string;
  /** Shown only while this holds; what does not apply is not there. */
  when?: (v: Values) => boolean;
}

/** The settings on the left. The keys below are the keys in Values; the values each one opens with
 *  are in `openingsOf` (kit/build.ts), unless the gift's `defaults` say otherwise. */
export type Setting =
  /** `label` when it is not a shape one picks: "Flat faces", "Made for". */
  | { kind: 'shape'; label?: string; options: { id: string; label: string }[] }
  /** `key` 'size' is the first slider; Heart box has a second, 'height'. */
  | { kind: 'size'; key: 'size' | 'height'; label: 'Width' | 'Height' | 'Length'; min: number; max: number }
  /** Keys `font`, and with `size` and `turn` also `textSize` (%) and `textTurn` (degrees, clockwise):
   *  the gift gives both to `k.words` as `...k.how(v)`. */
  | { kind: 'font'; size?: boolean; turn?: boolean }
  /** Key `symbol`: None unless `always`, Heart, Star, Paw, Flower, Infinity, and all of the library.
   *  With `size` and `turn` also `symbolSize` (50 to 200 %) and `symbolTurn` (degrees): `k.mark` reads
   *  them. `solid` where it stands free or is cut right through: only symbols of one piece. `and`
   *  between two names: an "&" too, id 'and', which the gift draws in its own font. */
  | { kind: 'symbol'; always?: boolean; size?: boolean; turn?: boolean; solid?: boolean; and?: boolean }
  /** A pattern on one part of the gift ("Lid", "Box"), picked from small pictures of that part: `look`
   *  is where they are taken from, model towards camera, `near` how much closer than all of it, and
   *  `at` the middle of what is seen then, across and down, as shares of the picture of all of it. */
  | { kind: 'pattern'; key: string; label: string; options: { id: string; label: string }[]; look: V3; near?: number; at?: [number, number] }
  /** Keys `ring` (tab, hole, none), `spot` (left, top, right), `slide` (mm along the edge from there,
   *  clockwise) and `hole` (mm): `k.ring` reads them. `kinds` where one of them cannot be, `places`
   *  where a spot has another name: the left of a half is its Side. `fixed` where there is one good
   *  place and one good hole: only the kinds are asked. */
  | { kind: 'ring'; fixed?: true; spots?: Spot[]; places?: Partial<Record<Spot, string>>; kinds?: ('tab' | 'hole' | 'none')[]; hole?: [min: number, max: number] }
  /** Loose, Normal, Tight: the gift says what gap each means. */
  | { kind: 'fit'; help?: string; when?: (v: Values) => boolean }
  /** A choice of a few; with `pictures`, from the pictures tools/cards.mjs takes of each. */
  | ({ kind: 'pick'; options: { id: string; label: string }[]; pictures?: boolean } & Own)
  | ({ kind: 'switch' } & Own)
  | ({ kind: 'slide'; min: number; max: number; step?: number; unit?: string } & Own);

/** The settings and words of one gift, as a plain bag: what Save writes. */
export type Values = Record<string, string | number | boolean>;

/** Moves something from where it prints to where a view shows it: turned about x, y, z
 *  (degrees, in that order) round `about`, then moved. */
export interface Pose {
  turn?: V3;
  about?: V3;
  move?: V3;
}
/** Where a piece or a body is in each view, by view id. A view it does not name: as it prints. */
export type Poses = Record<string, Pose>;

/** One coloured body. Bodies of a piece share its frame and may touch, never overlap. */
export interface Body {
  /** Which colour slot paints it. */
  slot: string;
  /** Its name in the slicer. */
  name: string;
  solid: Solid;
  /** For a part that folds: overrides the piece's own `show`. */
  show?: Poses;
  /** Faces meeting at more than this angle are drawn with a sharp edge, degrees. Default 35; a
   *  cut gem, whose flat faces must not blend, says 2. For the picture only, never the file. */
  crease?: number;
}

/** One thing on the plate: what the slicer treats as an object. */
export interface Piece {
  id: string;
  name: string;
  bodies: Body[];
  /** How many separate solids it is when it moves as printed (rings in rings, a hinge). Default 1. */
  moving?: number;
  show?: Poses;
}

/** Drawn on the stage and in the picture, never exported: a key ring, a chocolate, a finger ring. */
export interface Prop {
  solid: Solid;
  colour: string;
  finish?: 'metal' | 'gloss';
  /** The views it is in. Default: all but 'plate'. */
  views?: string[];
}

export interface Model {
  pieces: Piece[];
  props?: Prop[];
  /** What will not print or not fit, in the customer's words: any of these stops the download. */
  problems?: string[];
  /** What it still needs from the customer, when nothing is wrong yet: it is asked for on the status
   *  line and by Download. */
  waits?: string;
  /** The gift's own size in words when the bounding box would mislead ("40 × 60 mm standing"). */
  size?: string;
  /** What a pack holds, when not every piece is one of them: "6 coupons and a box". */
  count?: string;
  /** One short note for the status line ("Needs 4 MX switches, not included"). */
  note?: string;
}

/** A coloured part, named after what one sees. The letters are always Words; the rest: Keychain,
 *  Heart, Card, Coupon, Ticket, Sign, Envelope, Token, Bookmark, Dish, Box, Lid, Tag, Board,
 *  Hearts, Base, Button, Symbol, Left, Right, Border. One or two a gift; a third only for a part the
 *  customer can switch off, and it is then the last one. */
export interface Slot {
  key: string;
  label: string;
  /** Its name while the settings make it more than that: the cushion is in the color of the words. */
  labelWhen?(v: Values): string;
}

export interface Gift {
  id: string;
  group: GroupId;
  name: string;
  line: string;
  words: Word[];
  settings: Setting[];
  slots: Slot[];
  /** The colours it opens in: a paints slots[0], b slots[1], c a third one. */
  pair: PairId;
  /** Opening values of the settings (size, font, shape, symbol, loop, fit...). Words and colours
   *  are not repeated here. */
  defaults: Values;
  /** Views offered over the model, the first being how it opens: Closed, Open, Together. None: it is
   *  shown as it prints. "Print plate" is offered beside them on its own, and "With key ring" where
   *  there is one: that is the view 'card' (WITH_RING in kit/props.ts). */
  views?: { id: string; label: string }[];
  /** The view its card picture shows; may be one that is not offered ('card'). Default: the first. */
  cardView?: string;
  /** Where its picture looks from, model towards camera. */
  look?: V3;
  /** Values that write themselves until the customer edits them: a month's name from the date, two
   *  first letters from the names typed on other gifts (`typed` gives those, by role). */
  fill?(v: Values, typed: (role: Role) => string | undefined): Values;
  /** Files it is built from besides the fonts, loaded only for a gift that names them: the switch's
   *  pocket, the post, the switch and the keycaps (`k.clicker`). */
  parts?: 'clicker';
  /** Extra faces it writes in besides `font`. */
  faces?: string[];
  /** The least contrast its two colours need, for a gift a phone has to read. A pair brought from
   *  another gift is taken only from there up, and One color is not offered. */
  contrast?: number;
  /** Values worth checking besides the ones the check makes up by itself. */
  tests?: Values[];
  /** What the print check allows this gift: longest bridge, closest moving gap, most overlap of
   *  parts put together in a view (mm, mm, mm3). */
  limits?: { bridge?: number; gap?: number; press?: number };
  build(k: Kit, v: Values): Model;
}
