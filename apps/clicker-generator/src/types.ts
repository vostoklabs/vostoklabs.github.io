// Shared types: the walking-skeleton subset of the full data model.
import type { CropBox, PaintLayer, PictureEdit } from '@vostok/trace';
import type { LoopBase, ModelCutParams, ModelInfo, ModelMeta } from './model/types';
import type { BottomPlace } from './geometry/bottomPlace';

export type { PaintLayer, BottomPlace };

export type RGB = [number, number, number];

/** The filament shelf the palette offers: the kit's ("Filament colours"), one list for every
 *  generator. Handed on from here so the files that read it need not know where it lives. */
export { FILAMENTS } from '@vostok/ui-kit';

/** A closed 2D ring (list of [x,y]); EvenOdd fill handles outer/hole nesting. */
export type Ring = [number, number][];

/** The bottom picture as the build takes it (`BuildParams.bottomArt`): traced regions and the
 *  picture's outline, normalised (longest side = 1, centred, Y-up). Of a region only
 *  `filamentRgb`, `coverage`, `rings` and `partName` are read; the part takes that name. */
export interface BottomArt {
  regions: BuildRegion[];
  outline: Ring[];
  /** The customer's move, turn and size on top of the engine's place (geometry/bottomPlace.ts).
   *  Absent = the engine's own place, the build as it was before places existed. */
  place?: BottomPlace;
}

/** The bottom picture's own settings, kept like the top picture's: how it was traced and which
 *  filament each of its colours prints in. The image is held beside them, not in here. null in
 *  the state = no bottom picture. */
export interface BottomPicture {
  smoothing: number;
  removeBg: boolean;
  /** Every colour found in the picture and the group it prints in. */
  mappedColors: { rgb: RGB; group: number }[];
  /** Each group's filament, by group. */
  mappedFilaments: RGB[];
  /** What was taken out of or brought back into the picture, in the picture's own space. */
  pictureEdits: PictureEdit[];
  /** The crop, in the picture's own space; null = the whole picture. */
  pictureCrop: CropBox | null;
  /** Where it sits on the underside, seen from below. Not part of the trace: moving it never
   *  traces the picture again. */
  place: BottomPlace;
}

/** Normalized 2D geometry: silhouette fits within a unit box (longest side = 1),
 *  centered on origin, Y-up. Worker scales by capWidthMm. */
/** A placed symbol's own size and offset on its keycap, applied after the size every legend in
 *  the set shares (so one big symbol does not shrink the letters): `scale` multiplies it, and
 *  `dx`/`dy` move it by that fraction of the legend's size, +y up. */
export interface LegendLook {
  scale: number;
  dx: number;
  dy: number;
}

export interface RegionSet {
  /** One entry per palette color actually used. `legend` is set on a letter block's symbol, and
   *  `ownFit` on a letter block holding several characters (BuildRegion says why). */
  regions: { quantRgb: RGB; components: { rings: Ring[]; coverage: number; layers?: PaintLayer[] }[]; coverage: number; legend?: LegendLook; ownFit?: boolean }[];
  /** Union silhouette of all foreground pixels. */
  outline: Ring[];
  /** Aspect (width/height) of the source silhouette, for reference. */
  aspect: number;
  /** Text only: longest side relative to the same text laid out with default typography.
   *  Spacing makes the word bigger, and the clicker grows with it rather than the letters
   *  shrinking to fit — on a printer a bigger part is the cheaper trade. */
  sizeMul?: number;
}

/** A color slot for the image/svg/text. */
export interface PaletteEntry {
  quantRgb: RGB; // The original color grouped from the image/svg
  filamentRgb: RGB; // The assigned physical color
  coverage: number; // fraction of foreground pixels
}

/** The base silhouette. `outline` follows the artwork; the rest are presets.
 *
 *  `custom` is the one that is not built in code: its rings arrive on `BuildParams` as
 *  `baseShapeRings`, traced from an SVG. That is what lets a seasonal pack (a pumpkin, a bat,
 *  a coffin) be a folder of SVGs and a manifest rather than another `case` in the geometry —
 *  see src/packs/. */
export type BaseShapeKind =
  | 'outline' | 'circle' | 'square' | 'rect' | 'hexagon' | 'heart' | 'star' | 'egg'
  // Parametric: one knob each, and the knob is what makes a directory out of a list.
  | 'ngon' | 'cross' | 'squircle' | 'capsule'
  | 'shield' | 'tag' | 'arch'
  | 'custom';
export type ViewMode = 'assembled' | 'exploded';

/** Which interaction mode the viewport is in. */
export type EditMode = 'color' | 'extrude' | 'edges';

/** Which edge group or part to modify. E.g. 'baseTop', 'capTop', or a part name like 'top-color-0-1' */
export type EdgeTarget = string;

/** Edge modification style. */
export type EdgeStyle = 'none' | 'fillet' | 'chamfer';

/** One edge-modification entry. */
export interface EdgeSetting {
  target: EdgeTarget;
  style: EdgeStyle;
  radius: number; // mm
}

/** One MX switch placement on the design. x/y in mm from centre, rotation in degrees. */
export interface SwitchPlacement {
  x: number;
  y: number;
  rotation: number;
  /** Seat height for the PREVIEW switch mesh (mm above the frame's Z 0). A clicker body
   *  latches the switch at Z 0; a letter block keeps a slightly thicker plate around the
   *  cut-out, so its switch (and its keycap) sit that much higher. Undefined = 0. */
  z?: number;
}

/** Keychain attachment settings. */
export interface KeychainParams {
  enabled: boolean;
  /** 'loop' = outer tab with a ring hole; 'hole' = a tunnel through the side wall under the cap. */
  style: 'loop' | 'hole';
  /** Position around the body edge, degrees. 90 = +Y (top), counter-clockwise. */
  angleDeg: number;
  /** Ring hole diameter, mm. Default 5.2. */
  holeDiameterMm: number;
  /** Lateral offset along the body edge tangent, mm. Positive = counter-clockwise
   *  shift from the angle-derived anchor, negative = clockwise. Default 0. */
  offsetMm: number;
  /** A hole is placed first and cut on request: false while it is only placed (nothing is cut,
   *  the cutter shows where it will go), true once cut. Absent = cut, which is what a hole saved
   *  before this existed was. Read only with `style: 'hole'`. */
  holeCut?: boolean;
}

/** Image preprocessing (crop, tone, background), as the image tracer defines it. */
export type { CropRatio, PreprocessParams } from '@vostok/trace';
export { DEFAULT_PREPROCESS } from '@vostok/trace';

/** Parameters the geometry worker needs to build the clicker (all mm).
 *  Design: the BODY is a solid block with a recessed well + raised border cut
 *  into the top; the cap nests INSIDE that well (button-in-bezel). */
export interface BuildParams {
  baseShape: BaseShapeKind;
  capWidthMm: number; // the cap (top) footprint; body = cap + tolerance + border
  topThickness: number; // solid base-color backing behind the image (min 1–2 mm)
  imageDepth: number; // how deep the colored image cuts in from the top
  imageMargin: number; // flat base-color frame between the image and the cap edge
  borderWidth: number; // raised body border around the cap (the bezel wall)
  capProud: number; // how far the cap top sticks up above the body border at rest (≈ travel → flush when pressed)
  tolerance: number; // slip-fit gap between cap outer wall and body well wall ("switch socket" fit)
  /** Cap stem fit, mm of clearance added to the cross hole in the cap's post: + opens it
   *  (easier to press onto the switch), − tightens the grip. Half goes on each wall. 0 = the
   *  asset exactly as authored.
   *
   *  It was a percentage until 2026-09-17, and before that a millimetre figure that scaled the
   *  whole post. Both scaled, and a scale moves each wall by its distance from the centre: the
   *  walls that grip sit 0.6 mm out, so ±5% moved them 0.03 mm, under what a printer resolves.
   *  `applyStemFit` (geometry/stemFit.ts) offsets the hole's own contour, so the number on the
   *  control is the number in the part. */
  stemFitMm: number;
  /** How much wider across the post is than drawn, mm, for a stronger post. Absent or 0 = as
   *  drawn. Limited by the switch's opening: see `STEM_OUTER_MAX_MM`. */
  stemOuterMm?: number;
  /** Body switch-pocket fit, as a PERCENTAGE of the imported socket footprint: + opens the
   *  pocket (switch drops in more easily), − grips harder. 0 = the asset as authored.
   *
   *  Nothing could size the pocket before this — the socket solid was only ever rotated and
   *  translated. It is subtracted from the body, so scaling the cutter IS the pocket. */
  socketFitPct: number;
  /** Nudge (mm) of the design within a preset base shape. The shape grows to keep
   *  containing it, so the artwork can sit off-centre (a heart reads better with its
   *  design a little high). Ignored when the base follows the outline. */
  imageOffset: { x: number; y: number };
  colorBleed: number; // tiny outward grow on each color so neighbors never leave a gap
  stepHeight: number; // mm per height level for raised color relief
  travel: number; // switch press travel the well must clear (~3.5–4 mm)
  floorThickness: number;
  /** MX switch placements (1..3). Each is nudged off the design centre and rotated so
   *  the switch sits under solid material; the worker clamps each to the cap footprint
   *  and enforces a minimum centre-to-centre pitch, reporting the applied array back. */
  switches: SwitchPlacement[];
  keychain: KeychainParams; // keyring attachment (loop tab or inside hole) on the body
  /** A keyring hole only, sent once when one is placed: build it where it fits nearest Position
   *  (`findHoleBearing`), with no Fine offset, and say the bearing in the layout's `loop.foundDeg`.
   *  Absent, the hole goes where Position and Fine offset put it, as always. */
  holeFind?: boolean;
  baseFilamentRgb: RGB; // cap backing + stem color
  bodyColorRgb: RGB;
  /** Component-specific height levels (partName -> level integer) */
  componentHeights: Record<string, number>;
  /** Edge modifications (fillet / chamfer) for body and cap edges. */
  edgeSettings: EdgeSetting[];
  /** Global toggle: chamfer the top edge of every raised (extruded) color part, 0.5 mm. */
  extrudeChamfer: boolean;
  /** How far that chamfer goes, mm (Relief's Bevelled edges); 0 leaves them sharp. Given, it wins
   *  over `extrudeChamfer`. Capped at about half the part's height, as every inlay bevel is. */
  extrudeChamferMm?: number;
  /** Hollow the body's underside, leaving walls and a floor instead of a solid block.
   *  Off by default: it changes what an existing saved design renders as, and the walls
   *  want a print before anyone's default moves. */
  hollowBase?: boolean;
  /** How much of the room inside the frame the artwork takes, 0.3-1. Absent = 1 = fills it,
   *  which is what every clicker built before this control existed did.
   *
   *  Size scales the base and the design together and always did; their ratio was welded shut
   *  by `imageMargin`, a hardcoded literal in mount.ts that no control ever reached. So there
   *  was no way to put a small logo on a big badge — which is the other half of the listing
   *  complaints the outline size clamp already quotes ("is there a way to scale the picture
   *  bigger when using the Base Style").
   *
   *  Ignored when the base follows the outline: there the shape and the artwork are the same
   *  thing, so shrinking one is meaningless. */
  designScale?: number;
  /** The picture's longest side in mm, held while the shape changes size: the picture builds at
   *  this size whatever the base is, and the frame crops it where it runs past. It replaces
   *  `designScale` (kept between DESIGN_SCALE_MIN and HOLD_SCALE_MAX of the size that fits).
   *  Absent = the picture follows the shape, byte for byte as before. Ignored when the base
   *  follows the outline, as `designScale` is. */
  artMm?: number;
  /** Turn the artwork, degrees counter-clockwise. Absent or 0 = as drawn, byte for byte.
   *
   *  On a preset base the picture turns about its own centre inside the shape, and the shape
   *  keeps the size it has: whatever the turn pushes past the frame is cropped by the image
   *  area, the same rule as moving it or zooming in. On an outline base the picture IS the base,
   *  so the outline turns with it and the whole silhouette turns. Words placed on the design
   *  (`BuildRegion.mm`) never turn with the picture. */
  designRotation?: number;
  /** Pin the BODY's outer footprint to this rectangle (mm) instead of sizing it from the
   *  artwork, and fit the artwork inside it. Absent = the body follows the design, which is
   *  what every clicker generated before this did.
   *
   *  Two different people want this for two different reasons and it is one control:
   *   • Forty names produce forty body sizes, so a seller cannot make ONE product. A run
   *     generated without a fixed footprint can never be made into one SKU afterwards, which
   *     is why this has to exist before batch does.
   *   • On an `outline` base the Size slider is a no-op for any design narrower than the
   *     switch — the build has to scale it up to clear the socket, so 20/30/40/50/60 all
   *     produce the same part. `warnings` has said so since the fit pass; this is the way out. */
  bodySize?: { w: number; h: number };
  /** The "detail" knob for whichever parametric shape is selected: sides for an n-gon, points
   *  for a star, petals for a flower, teeth for a gear. One field rather than four because the
   *  shapes are mutually exclusive and each clamps it to its own range — four would mean four
   *  sliders in the UI, three of which are always meaningless. */
  shapeSides?: number;
  /** Corner radius for square/rect, as a fraction of the short side. 0.22 is what shipped. */
  shapeCornerPct?: number;
  /** The second parametric knob: how deep the shape's notch cuts. A star's valley radius as a
   *  fraction of its outer radius (0.3-0.8, 0.56 shipped), a cross's arm half-width (0.15-0.45,
   *  0.34 shipped). One field for the same reason `shapeSides` is one field — the shapes that
   *  have a notch are mutually exclusive, and each clamps it to its own range. Absent = each
   *  shape's shipped default, so no model anyone has already generated moves. */
  shapeArmPct?: number;
  /** Silhouette for `baseShape: 'custom'` — normalised the way `parseSvg` returns rings
   *  (longest side = 1, centred, Y-up), scaled by the build like any other preset shape.
   *  Ignored for every other base shape. */
  baseShapeRings?: Ring[];
  /** A maker's mark debossed into the body's underside — the one large, flat, support-free
   *  face the geometry has. Rings are normalised the way `parseSvg` / `parseLetter` return
   *  them (longest side = 1, centred, Y-up); `sizeMm` is the longest side on the print.
   *
   *  Deboss, never emboss: `plateLayout` seats the base group on Z=0 by its own minimum, so
   *  anything protruding below the underside BECOMES the seating plane and tips the part onto
   *  its logo. Cut after both void loops — see the buried-void hazard in buildClicker. */
  brandMark?: { rings: Ring[]; sizeMm: number };
  /** A picture inlaid in colour into the body's underside, flush with it, mirrored so it reads
   *  the right way round from below (geometry/bottomPicture.ts). Already traced; the engine
   *  picks the size and the place. Absent = a plain underside, byte for byte what was built
   *  before. Read only by the flat clicker: letter blocks and a cut model ignore it. */
  bottomArt?: BottomArt;
  // ---- Letter-block mode ----
  /** Arrangement: a row, a column, or a grid that wraps at `blockColumns`. */
  blockOrientation?: BlockOrientation;
  /** A wall between every key (the original blocks), or one open well round them all, like a
   *  keyboard. Absent = 'walls'. */
  blockStyle?: BlockStyle;
  /** The outside of the body: the letter blocks', and the flat clicker's too, so a texture
   *  survives switching source. Absent = 'smooth', which on the flat clicker is the extruded
   *  wall every clicker had before textures, byte for byte. */
  blockTexture?: BlockTexture;
  /** How far the block body's rim is raised above the standard body, mm, hiding more of each
   *  keycap. Absent = 0, the standard body. */
  blockRimRaiseMm?: number;
  /** Which keycap every key wears (geometry/blockKeycaps.ts). Absent = 'standard', the cap every
   *  block set had before there was a choice. */
  blockKeycap?: BlockKeycap;
  /** How far the keycap is cut shorter from below, mm: its top comes down by this and its seat on
   *  the switch stays. Absent = 0, the cap as drawn. */
  blockCapLowerMm?: number;
  /** How much taller than drawn the keycap is made, mm: a band in its skirt and as much on its
   *  stem, so its seat and socket stay. Ignored while it is cut shorter. Absent = 0. */
  blockCapTallerMm?: number;
  /** How much wider (across) and longer (front to back) than drawn the keycap is, mm; negative
   *  is narrower. Its inside stays as drawn. Absent = 0. */
  blockCapGrowXMm?: number;
  blockCapGrowYMm?: number;
  /** The gap between each keycap and the walls round it, per side, mm. Absent = the standard
   *  body's 1.08. */
  blockGapMm?: number;
  /** The body's outer wall, mm. Absent = the standard body's 1.75. */
  blockWallMm?: number;
  /** The wall between two keys, mm. Absent = the outer wall. */
  blockInnerWallMm?: number;
  /** Columns per row when the layout is 'grid'. */
  blockColumns?: number;
  /** Which cells hold a key, one per region in reading order. A key can have nothing printed
   *  on it (no rings), so this, not the rings, is what decides. Absent = a cell is a key when
   *  its region has an outline (how blocks worked before blank keys). */
  blockKeys?: boolean[];
  /** Legend size multiplier on the keycap (1 = the default fit). */
  legendScale?: number;
  /** Outward offset applied to every legend outline, mm — the "boldness" control. */
  legendBold?: number;
  /** Text mode: outward offset applied to every glyph outline before it is carved, mm —
   *  the "boldness" control. Absent/0 = the outline exactly as the font drew it. */
  textBold?: number;
  /** On an outline base, the artwork keeps its whole printed edge instead of being cut to the
   *  frame. The frame is grown round this same outline, so the cut never cropped anything: it
   *  only took the colour bleed and the boldness off the outer edge of the design (a heart at the
   *  end of a line came out thinner on one side than the other) and redrew that edge with the
   *  frame's coarser outline. Text mode sends it. Absent = cut, as a picture still is; ignored on
   *  every other base, where the frame does crop. */
  outlineUncut?: boolean;
  /** Said with the warnings when the frame cuts the artwork off: Text mode's letters, which are
   *  read. Absent, a cropped picture says nothing, as Design size above 100% intends. */
  artCutNote?: string;
  /** The top prints blank: the picture is left off (words placed on it still print), and the
   *  outline still sizes and shapes the base. Quiets the notes about the picture, which would
   *  talk about a design that is not there. Absent = false. */
  blank?: boolean;
  /** Which side of the block set the keyring loop hangs off (blocks mode). */
  keychainEnd?: KeychainSide;
  /** Slide the keyring loop ALONG that side, mm. 0 = where it has always sat.
   *
   *  A sibling of `keychainEnd`, deliberately not a replacement — buildBlocks reads the side
   *  in two places that must keep agreeing, and 0 has to reproduce today's placement exactly
   *  or every block set anyone has made moves.
   *
   *  Also deliberately NOT `keychain.offsetMm`, which is the flat clicker's tangent shift on a
   *  continuous body outline and is persisted in project files. Sharing the field would make a
   *  loaded clicker project teleport its loop the moment blocks mode was entered. */
  keychainSlideMm?: number;
  /** Per-part colour overrides (partName -> rgb), for parts the user recoloured one at a
   *  time by clicking them in the viewport. The left-hand palette sets the whole group and
   *  clears these. */
  partOverrides?: Record<string, RGB>;
}

/** One cell of a block arrangement: a glyph, a Lucide symbol, a symbol traced from the library
 *  or an SVG (its rings travel in `parseBlockChain`'s symbol table, under this private-use
 *  character), a key with nothing printed on it, or a deliberate hole — which keeps its place in
 *  the grid so shapes like WASD are possible. */
export type BlockSlot =
  | { kind: 'char'; ch: string }
  | { kind: 'icon'; name: string; look?: { scale: number; dx: number; dy: number; rotation: number; flip: boolean } }
  | { kind: 'symbol'; char: string }
  | { kind: 'blank' }
  | { kind: 'empty' };

/** Which side of a block set the keyring loop hangs from. */
export type KeychainSide = 'left' | 'right' | 'top' | 'bottom';

/** A row, a column, or a grid that wraps at `blockColumns`. A grid tiles cleanly in any shape
 *  now that the body is generated rather than assembled from CAD shells (geometry/keyBody.ts). */
export type BlockOrientation = 'horizontal' | 'vertical' | 'grid';

/** Letter blocks: walls between the keys, or none. */
export type BlockStyle = 'walls' | 'open';
/** Letter blocks: what the outside of the body looks like. */
export type BlockTexture = 'smooth' | 'knurl' | 'ribs' | 'flutes' | 'dots' | 'chevron';
/** Letter blocks: the keycap on every key, one of the Keycap generator's three MX 1u caps. */
export type BlockKeycap = 'standard' | 'low' | 'thocky';

/** Mesh payload (transferable). First 3 of each `numProp` stride are x,y,z. */
export interface MeshData {
  vertProperties: Float32Array;
  triVerts: Uint32Array;
  numProp: number;
}

export type PartKind = 'cap' | 'body';
/** Which independently-movable object a part belongs to in the export. */
export type PartGroup = 'top' | 'base';

export interface ClickerPart extends MeshData {
  kind: PartKind;
  group: PartGroup;
  colorRgb: RGB;
  name: string;
  /** 1-based filament slot for slicer color assignment (shared per unique color). */
  extruder?: number;
  /** Which independently-movable object on the build plate this part belongs to. Absent
   *  means `group` — one clicker, two objects, which is every export but a batch run. A run
   *  sets it per row (`r03:top`, `r03:base`) so forty clickers arrive as eighty objects the
   *  slicer can move separately, rather than two stacks of forty. See export/plateLayout.ts
   *  for why this is a second field and not a wider `PartGroup`. */
  objectKey?: string;
  /** What the slicer calls this object. Absent falls back to `clicker_top` / `clicker_base`. */
  objectLabel?: string;
  /** Print this `top` piece the way it stands rather than flipped face-down. A cap made from an
   *  uploaded model has no flat face on top; it stands on the flat face under it instead (Model
   *  mode — src/model/switchKit.ts, rule 1). A cap with a colour raised above its face has no
   *  flat face either; it stands on its skirt and stem (buildClicker). Absent = the group's
   *  usual orientation. */
  printUpright?: boolean;
}

/** A region with its resolved filament color, ready for the worker. */
export interface BuildRegion {
  filamentRgb: RGB;
  coverage: number; // fraction of foreground — drives carve priority (small detail wins)
  rings: Ring[];
  partName: string;
  /** Letter blocks: this legend's own size and offset (a symbol's inspector). */
  legend?: LegendLook;
  /** Letter blocks: a key with several characters on it (a whole number). It is sized to fit its
   *  own cap, never setting the size the single letters share. */
  ownFit?: boolean;
  /** The rings are already in cap millimetres — words placed on the design — not normalised
   *  artwork: no scale, offset or rotation is applied to them. They are still clipped to the
   *  image area and carved in the same priority loop; give them coverage 0 and they win at
   *  every boundary, so words cut through the picture. On an outline base the base grows round
   *  them. */
  mm?: boolean;
  /** This region's boldness, mm (an outward offset of its outline), in place of
   *  `BuildParams.textBold`, which never applies to an `mm` region. */
  boldMm?: number;
  /** An SVG's colour, split by when the file painted it (`PaintLayer`). Set, the carve follows
   *  the file: what is painted on top wins, whatever its coverage. */
  layers?: PaintLayer[];
}

/** Where the parts of a flat clicker sit seen from above, in millimetres, for a 2D view of the
 *  design: drawn from the build's own outlines, so the view shows what was built. */
export interface DesignLayout {
  /** The cap plate's outline. */
  cap: Ring[];
  /** Where the artwork is clipped: the cap less its frame. */
  imageArea: Ring[];
  /** The body's footprint, before any texture. */
  body: Ring[];
  /** The well the cap rides in. */
  well: Ring[];
  /** How a normalised artwork point (x, y) was placed: turned by `rotation` degrees
   *  counter-clockwise about the origin, multiplied by `scale`, then moved by (offX, offY).
   *  `scale` is the final one, after the design scale. `fit` is the scale before it, the one
   *  that fills the frame, so `scale / fit` is the Design size actually built. */
  art: { scale: number; fit: number; offX: number; offY: number; rotation: number };
  /** The box every switch centre is clamped into. Where `lo` passes `hi` on an axis, a switch
   *  is held at the middle of the two. */
  switchBox: { loX: number; hiX: number; loY: number; hiY: number };
  /** The keyring loop, when it is on: its hole's centre, and the loop's and hole's radii.
   *  With `style: 'hole'` (absent = a loop) it is the tunnel instead: (x, y) is the point on the
   *  body's edge its ring is centred on, `outerR` the ring's outer radius (centre line + bore
   *  radius) and `holeR` the bore radius. It is there even when the tunnel found no room, so a
   *  2D view can still show where it was asked for. */
  loop?: {
    x: number; y: number; outerR: number; holeR: number; style?: 'loop' | 'hole';
    /** A hole only: the height of the tunnel's centre line, mm in the parts' own frame. */
    z?: number;
    /** A hole only: placed, not cut yet. The body has no tunnel; (x, y, z) and the radii are
     *  where the cutter would go. */
    uncut?: boolean;
    /** A hole only: no tunnel fits here (placed, or asked to be cut and refused). */
    noRoom?: boolean;
    /** A hole built with `holeFind` that found room: the bearing it was placed at, degrees. */
    foundDeg?: number;
  };
  /** With a keyring hole cut, the tunnel seen from above inside the body: the ring the bore
   *  sweeps, clipped to the body's footprint. Absent when no tunnel was cut. */
  tunnel?: Ring[];
  /** With the loop on, the body as it is seen from above: `body` with the loop's tab and the
   *  bridge that welds it on, less the hole. What a 2D view draws; `body` stays the body proper. */
  silhouette?: Ring[];
  /** How far a texture's crests stand outside `body`, mm; 0 when the wall is smooth. */
  textureMm: number;
  /** With a bottom picture: the flat of the underside it may print in (`safe`, seen from above),
   *  that area's middle, and the size the engine picks there before the customer's own (mm, the
   *  picture's longest side). Absent when there is no bottom picture or no room for one. */
  bottom?: { cx: number; cy: number; autoMm: number; safe: Ring[] };
}

// ---- Worker messages ----
export type GeometryRequest =
  | { 
      type: 'init'; 
      socket: ArrayBuffer; 
      stem: ArrayBuffer; 
      switch: ArrayBuffer;
      /** Letter blocks' keycaps, each file as it was read, by profile. */
      keycaps?: Partial<Record<BlockKeycap, unknown>>;
    }
  | {
      type: 'buildClicker';
      regions: BuildRegion[];
      outline: Ring[];
      params: BuildParams;
      /** Echoed back on the `parts` response. The live preview never sets it — it only ever
       *  has one build in flight and takes whatever arrives. A batch run does: it drives N
       *  builds through this same worker and has to tell the answers apart. Kept here, in the
       *  tracked worker protocol, rather than giving the worker a `buildRun` message, so the
       *  run loop itself stays entirely inside the (unshipped) paid module. */
      requestId?: string;
    }
  | {
      type: 'buildBlocks';
      regions: BuildRegion[];
      params: BuildParams;
      requestId?: string;
    }
  | {
      /** The printable fit test. `labels` carries one tile per setting, with the outlines of
       *  the number to deboss on it — text becomes outlines on the main thread, because the
       *  fonts live there. */
      type: 'buildFitStrip';
      labels: { fitMm: number; rings: Ring[] }[];
      colorRgb: RGB;
      stemOuterMm?: number;
      /** Echoed on the `parts` response, like a batch build's. The strip is requested while a
       *  design build may still be in flight, so arrival order cannot say which is which. */
      requestId?: string;
    }
  // Model mode (src/model/). The uploaded file — or a sample, which is a file too — is sent
  // once and cached in the worker as a solid; every `buildModel` after it is a transform of
  // that solid plus a cut. With a `requestId` the build is not for the viewport: it answers
  // one of the result cards.
  | { type: 'importModel'; bytes: ArrayBuffer; name: string }
  | { type: 'buildModel'; params: ModelCutParams; requestId?: string };

export type GeometryResponse =
  | { type: 'ready' }
  // `switchMesh` is the real MX switch, placed in the assembly frame for the preview
  // toggle (display only — never exported).
  // `switchColumnMm` is the clear square an MX switch needs, measured from the socket asset
  // rather than written down anywhere.
  | {
    type: 'initDone'; socketInfo: string; stemInfo: string; switchInfo: string;
    switchMesh: MeshData; switchColumnMm: number;
  }
  // `switchPlacements` are the placements actually applied (after clamping to the cap
  // footprint + min-pitch spacing), so the preview switch meshes match the geometry.
  // `warnings` surfaces non-fatal build notes (e.g. switches pulled together, no room
  // for the keychain hole) for the status line.
  // `modelMeta` only on a Model-mode build: slider ranges and where the cut and switch landed.
  // `blocking` and `layout` only on a flat clicker's build. `blocking` holds what will not
  // print (Export refuses while it is not empty) and is NOT repeated in `warnings`, so show
  // both. `layout` is the design seen from above, for the 2D view.
  | {
    type: 'parts'; parts: ClickerPart[]; switchPlacements: SwitchPlacement[]; warnings: string[];
    requestId?: string; modelMeta?: ModelMeta; loopBase?: LoopBase; blocking?: string[]; layout?: DesignLayout;
  }
  | { type: 'modelInfo'; info: ModelInfo }
  // `request` and `requestId` name the request that failed, so what Export waits for
  // (src/export/shownBuild.ts) never takes a fit test strip's or a result card's failure for
  // the design's.
  | { type: 'error'; message: string; request?: GeometryRequest['type']; requestId?: string };
