/*
  The `vostok:` set: symbols drawn here, our own work, dedicated to the public domain (CC0-1.0,
  data/vostok-symbols.LICENSE.txt). fetch-symbols.mjs stores them as outlines the way it stores
  every other set.

  They are drawn for a job the icon sets were not drawn for: printed raised, a centimetre or so
  tall, on a curved surface or a flat one. So each is a bold filled silhouette with few pieces:

    - drawn in a box of 100 units, Y down as in SVG, from circles, ellipses, rounded boxes,
      polygons and thick strokes, unioned and cut in manifold;
    - every stroke and every gap at least 9 units, so at 12 mm (the longest side) none is under
      a millimetre, two nozzle lines;
    - finished by `finish`: every inside corner filled and every outside corner rounded to 4
      units, which leaves nothing narrower than 8 for the slicer to drop or close up. A part
      drawn thinner than that disappears in the finish, so it shows on the sheet before it
      reaches a print.

  tests/print-rule.mjs holds every one of them to the print rule at 12 mm, or at its own smallest
  size where it has one (the sheet's, below).

  Each entry: [name, label, group, search words, draw]. The group is one of @vostok/fonts'
  symbol groups. Append only: a saved design names a symbol by its id.
*/

import { SHEET_TRACES } from './vostok-sheet.mjs';

/*
  The sheet: silhouettes drawn for the set as a picture, ten rows of ten, traced by
  scripts/trace-sheet.mjs into scripts/vostok-sheet.mjs and finished by `printable` below. Each
  row: [name, label, group, search words, fix], in the sheet's order (the order the tracer names
  its cells in). Append only, as above.

  The fix is what the drawing's own detail needs (see `printable`). Most of all it is `size`, the
  smallest it prints at, in millimetres: the drawings' lines and white details are finer than the
  drawn set's, so where finishing them for 12 mm changes the drawing by more than an eighth
  (faces lose their features, a snowflake on a mitten its arms) they are finished for 16 instead,
  the size a symbol is first placed at, and stored with it; a needled branch for 24. `out` leaves
  one out of the set, saying why.
*/
export const SHEET = [
  // Stars, snowflakes and trees
  ['star', 'Star', 'shapes', 'christmas xmas star five point topper', {}],
  ['guiding-star', 'Guiding star', 'shapes', 'christmas xmas north star bethlehem eight point twinkle', { size: 16 }],
  ['sparkle', 'Sparkle', 'shapes', 'christmas xmas sparkle twinkle shine star four point', {}],
  ['sparkles', 'Sparkles', 'shapes', 'christmas xmas sparkles twinkle shine stars magic', {}],
  ['snowflake-branch', 'Branching snowflake', 'nature', 'christmas xmas snowflake winter snow ice frost crystal', { size: 16 }],
  ['snowflake-fern', 'Feathered snowflake', 'nature', 'christmas xmas snowflake winter snow ice frost crystal', { size: 16 }],
  ['snowflake-crystal', 'Crystal snowflake', 'nature', 'christmas xmas snowflake winter snow ice frost crystal', { size: 16 }],
  ['snowflake-dots', 'Dotted snowflake', 'nature', 'christmas xmas snowflake winter snow ice frost dots', { size: 16 }],
  ['fir-tree', 'Fir tree', 'nature', 'christmas xmas christmas tree fir pine evergreen', {}],
  ['snowy-tree', 'Snowy tree', 'nature', 'christmas xmas christmas tree fir pine evergreen snow', {}],
  // Trees, houses and bells
  ['decorated-tree', 'Decorated tree', 'holidays', 'christmas xmas christmas tree baubles star topper', {}],
  ['spiral-tree', 'Spiral tree', 'holidays', 'christmas xmas christmas tree swirl garland star topper', { size: 16 }],
  ['garland-tree', 'Garland tree', 'holidays', 'christmas xmas christmas tree lights baubles star topper', { size: 16 }],
  ['forest', 'Forest', 'nature', 'christmas xmas trees woods fir pine evergreen', {}],
  ['bare-tree', 'Bare tree', 'nature', 'christmas xmas winter tree branches oak', { size: 16 }],
  ['snowy-house', 'Snowy house', 'travel', 'christmas xmas house home cottage snow roof', { size: 16 }],
  ['church', 'Church', 'travel', 'christmas xmas church chapel steeple cross nativity', { size: 16 }],
  ['cottage', 'Cottage', 'travel', 'christmas xmas house home chimney smoke snow', { size: 16 }],
  ['christmas-bell', 'Christmas bell', 'holidays', 'christmas xmas bell jingle ring chime', {}],
  ['bell-bow', 'Bell with bow', 'holidays', 'christmas xmas bell jingle ribbon bow chime', {}],
  // Baubles and gifts
  ['bauble-waves', 'Wavy bauble', 'holidays', 'christmas xmas bauble ornament ball decoration waves', { size: 16 }],
  ['bauble-snowflake', 'Snowflake bauble', 'holidays', 'christmas xmas bauble ornament ball decoration snowflake', { size: 16 }],
  ['bauble-star', 'Star bauble', 'holidays', 'christmas xmas bauble ornament ball decoration star', {}],
  ['bauble-stripes', 'Striped bauble', 'holidays', 'christmas xmas bauble ornament ball decoration stripes', { size: 16 }],
  ['bauble-tree', 'Tree bauble', 'holidays', 'christmas xmas bauble ornament ball decoration tree', {}],
  ['bauble-finial', 'Pointed bauble', 'holidays', 'christmas xmas bauble ornament finial drop decoration', { size: 16 }],
  ['bauble-diamonds', 'Diamond bauble', 'holidays', 'christmas xmas bauble ornament ball decoration diamonds', { size: 16 }],
  ['gift', 'Gift', 'holidays', 'christmas xmas gift present box ribbon', { size: 16 }],
  ['present', 'Present', 'holidays', 'christmas xmas gift present box ribbon bow', { size: 16 }],
  ['ribbon-bow', 'Ribbon bow', 'holidays', 'christmas xmas bow ribbon gift present tie', {}],
  // Sweets and winter wear
  ['striped-candy-cane', 'Striped candy cane', 'food', 'christmas xmas candy cane sweet peppermint stick', { size: 16 }],
  ['candy-canes', 'Candy canes', 'food', 'christmas xmas candy cane sweet peppermint bow', { size: 20 }],
  ['lollipop', 'Lollipop', 'food', 'christmas xmas lollipop sweet candy swirl', { size: 16 }],
  ['snowflake-stocking', 'Snowflake stocking', 'holidays', 'christmas xmas stocking sock hanging fireplace', { size: 16 }],
  ['striped-stocking', 'Striped stocking', 'holidays', 'christmas xmas stocking sock hanging fireplace stripes', { size: 16 }],
  ['snowflake-mitten', 'Snowflake mitten', 'holidays', 'christmas xmas mitten glove winter warm knit', { size: 16 }],
  ['earmuffs', 'Earmuffs', 'holidays', 'christmas xmas earmuffs winter warm ears', { size: 16 }],
  ['bobble-hat', 'Bobble hat', 'holidays', 'christmas xmas hat beanie bobble pompom winter knit', { size: 16 }],
  ['santa-cap', 'Santa hat', 'holidays', 'christmas xmas santa father claus cap hat', { size: 16 }],
  ['elf-hat', 'Elf hat', 'holidays', 'christmas xmas elf hat cap pointed', {}],
  // Faces and figures
  ['santa', 'Santa', 'people', 'christmas xmas santa father claus face beard', { size: 16 }],
  ['mrs-claus', 'Mrs Claus', 'people', 'christmas xmas mrs claus santa face glasses', { size: 16 }],
  ['elf', 'Elf', 'people', 'christmas xmas elf helper face ears', { size: 16 }],
  ['jolly-snowman', 'Jolly snowman', 'holidays', 'christmas xmas snowman winter snow frosty top hat', { size: 16 }],
  ['gingerbread-boy', 'Gingerbread boy', 'food', 'christmas xmas gingerbread man cookie biscuit', { size: 16 }],
  ['gingerbread-girl', 'Gingerbread girl', 'food', 'christmas xmas gingerbread woman cookie biscuit', { size: 16 }],
  ['nutcracker', 'Nutcracker', 'holidays', 'christmas xmas nutcracker soldier toy', { size: 16 }],
  ['guardian-angel', 'Haloed angel', 'holidays', 'christmas xmas angel wings halo nativity', { size: 16 }],
  ['trumpet-angel', 'Trumpet angel', 'holidays', 'christmas xmas angel wings halo trumpet herald', { size: 16 }],
  ['angel-wings', 'Angel wings', 'holidays', 'christmas xmas angel wings feathers', { size: 16 }],
  // Animals and toys
  ['reindeer', 'Reindeer', 'animals', 'christmas xmas reindeer deer antlers leaping rudolph', { size: 16 }],
  ['fawn', 'Fawn', 'animals', 'christmas xmas fawn deer spots woodland', { size: 16 }],
  ['stag-head', 'Stag head', 'animals', 'christmas xmas stag deer reindeer antlers head', { size: 16 }],
  ['santa-sleigh', 'Santa sleigh', 'holidays', 'christmas xmas sleigh sled sledge santa', { size: 16 }],
  ['rocking-horse', 'Rocking horse', 'holidays', 'christmas xmas rocking horse toy child', {}],
  ['toy-train', 'Toy train', 'holidays', 'christmas xmas train engine locomotive toy', {}],
  ['drum', 'Drum', 'music', 'christmas xmas drum drummer toy sticks', { size: 16 }],
  ['trumpet', 'Trumpet', 'music', 'christmas xmas trumpet horn herald music brass', { size: 16 }],
  ['figure-skate', 'Figure skate', 'sport', 'christmas xmas ice skate skating boot winter', {}],
  ['skis', 'Skis', 'sport', 'christmas xmas skis skiing poles winter snow', { size: 16 }],
  // Snow globes, lights and drinks
  ['house-snow-globe', 'House snow globe', 'holidays', 'christmas xmas snow globe house tree souvenir', { size: 16 }],
  ['snowman-snow-globe', 'Snowman snow globe', 'holidays', 'christmas xmas snow globe snowman souvenir', { size: 16 }],
  ['candle-lantern', 'Candle lantern', 'holidays', 'christmas xmas lantern lamp candle light', { size: 16 }],
  ['candlestick', 'Candlestick', 'holidays', 'christmas xmas candle candlestick flame light wax', { size: 16 }],
  ['three-candles', 'Three candles', 'holidays', 'christmas xmas candles advent flame light wax', { size: 16 }],
  ['cocoa-cream', 'Cocoa with cream', 'food', 'christmas xmas hot cocoa chocolate mug cup cream drink', { size: 16 }],
  ['marshmallow-cocoa', 'Marshmallow cocoa', 'food', 'christmas xmas hot cocoa chocolate mug cup heart marshmallow drink', {}],
  ['steaming-mug', 'Steaming mug', 'food', 'christmas xmas mug cup tea coffee cocoa drink hot steam', { size: 16 }],
  ['holly-sprig', 'Holly sprig', 'nature', 'christmas xmas holly leaves berries leaf plant', {}],
  ['mistletoe', 'Mistletoe', 'nature', 'christmas xmas mistletoe kiss berries leaves bow', { size: 16 }],
  // Greenery
  ['bow-wreath', 'Wreath with bow', 'holidays', 'christmas xmas wreath door garland ring leaves bow', { size: 16 }],
  ['poinsettia-flower', 'Poinsettia flower', 'nature', 'christmas xmas poinsettia flower star plant bloom', { size: 16, fill: 3 }],
  ['pine-cone', 'Pine cone', 'nature', 'christmas xmas pine cone fir woodland autumn', { out: 'its scales are separate pieces, nineteen of them; joined, they print as a lumpy blob' }],
  ['acorn', 'Acorn', 'nature', 'christmas xmas acorn oak nut woodland autumn', { size: 16 }],
  ['pine-branch', 'Pine branch', 'nature', 'christmas xmas pine branch fir needles evergreen', { size: 24 }],
  ['cone-branch', 'Branch with cones', 'nature', 'christmas xmas pine branch cones fir evergreen', { size: 24 }],
  ['berry-sprig', 'Berry sprig', 'nature', 'christmas xmas berries sprig branch twig', { size: 16 }],
  ['berry-branch', 'Berry branch', 'nature', 'christmas xmas berries branch twig', { size: 16 }],
  ['leafy-sprig', 'Leafy sprig', 'nature', 'christmas xmas leaves sprig branch eucalyptus', { size: 16 }],
  ['pine-and-berries', 'Pine and berries', 'nature', 'christmas xmas pine branch berries fir evergreen', { size: 24 }],
  // Animals
  ['robin-perched', 'Robin', 'animals', 'christmas xmas robin bird garden winter perched', {}],
  ['cardinal', 'Cardinal', 'animals', 'christmas xmas cardinal bird crest winter', { size: 16 }],
  ['little-owl', 'Little owl', 'animals', 'christmas xmas owl bird night wise', { size: 16 }],
  ['rabbit', 'Rabbit', 'animals', 'christmas xmas rabbit bunny hare snow', {}],
  ['curled-fox', 'Curled fox', 'animals', 'christmas xmas fox woodland tail sleeping', { size: 16 }],
  ['walking-polar-bear', 'Walking polar bear', 'animals', 'christmas xmas polar bear arctic ice white', {}],
  ['little-penguin', 'Little penguin', 'animals', 'christmas xmas penguin bird ice antarctic', {}],
  ['seal', 'Seal', 'animals', 'christmas xmas seal pup arctic ice', {}],
  ['paw-print', 'Paw print', 'animals', 'christmas xmas paw print pet dog cat footprint', {}],
  ['heart', 'Heart', 'shapes', 'christmas xmas heart love', {}],
  // Winter sky
  ['crescent-moon', 'Crescent moon', 'nature', 'christmas xmas moon crescent night sky', {}],
  ['snow-cloud', 'Snow cloud', 'nature', 'christmas xmas cloud snow weather winter snowflakes', {}],
  ['wind', 'Wind', 'nature', 'christmas xmas wind breeze gust weather winter', { size: 16 }],
  ['cold-thermometer', 'Cold thermometer', 'nature', 'christmas xmas thermometer cold frost temperature winter', { size: 20 }],
  ['snowy-mountains', 'Snowy mountains', 'nature', 'christmas xmas mountains peaks snow alps winter', { size: 16 }],
  ['icicles', 'Icicles', 'nature', 'christmas xmas icicles ice frost winter drip', {}],
  ['snow-burst', 'Snow burst', 'nature', 'christmas xmas snowflake burst star frost', { size: 16 }],
  ['fireworks', 'Fireworks', 'holidays', 'christmas xmas fireworks new year celebration burst', { out: 'fifteen separate sparks filling a sixth of its box: too many pieces and too little to stand on at any size' }],
  ['starry-sky', 'Starry sky', 'shapes', 'christmas xmas stars night sky twinkle', { size: 16, fatten: 3, keep: 6 }],
  ['fairy-lights', 'Fairy lights', 'holidays', 'christmas xmas fairy lights string bulbs garland', { size: 16 }],
];

/** The notice that travels with the set: data/vostok-symbols.LICENSE.txt. */
export const VOSTOK_LICENCE = `Vostok Labs symbols: the vostok: set of @vostok/symbols
(data/vostok-symbols.json, data/vostok-symbols.outlines.json, drawn by scripts/vostok-art.mjs)

CC0 1.0 Universal (Public Domain Dedication)

Drawn by Vostok Labs. To the extent possible under law, Vostok Labs has waived all copyright and
related or neighboring rights to these drawings. You can copy, modify, distribute and use them,
even for commercial purposes, all without asking permission.

The full legal code: https://creativecommons.org/publicdomain/zero/1.0/legalcode
`;

/** The drawings, as manifold cross-sections in the 100-unit box (Y down). `pathRings(d)` reads
 *  SVG path data into rings. */
export function vostokArt(wasm, pathRings) {
  const CS = wasm.CrossSection;
  /** Segments for a full circle of radius r: chord within 0.02 units. */
  const segs = (r) => Math.max(24, Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - 0.02 / Math.max(r, 0.05)))));
  const circle = (cx, cy, r) => CS.circle(r, segs(r)).translate([cx, cy]);
  const ellipse = (cx, cy, rx, ry, deg = 0) => CS.circle(1, segs(Math.max(rx, ry))).scale([rx, ry]).rotate(deg).translate([cx, cy]);
  const box = (x0, y0, x1, y1, r = 0) =>
    r ? CS.square([x1 - x0 - 2 * r, y1 - y0 - 2 * r]).translate([x0 + r, y0 + r]).offset(r, 'Round', 2, segs(r)) : CS.square([x1 - x0, y1 - y0]).translate([x0, y0]);
  const poly = (pts) => new CS([pts], 'NonZero');
  const path = (d) => new CS(pathRings(d), 'NonZero');
  const union = (list) => CS.union(list);
  const capsule = (a, b, w) => CS.hull([circle(a[0], a[1], w / 2), circle(b[0], b[1], w / 2)]);
  /** A thick polyline, round at its ends and joints. */
  const stroke = (pts, w) => union(pts.slice(1).map((p, i) => capsule(pts[i], p, w)));
  /** Points on an arc, angles in degrees (0 right, 90 down). */
  const arc = (cx, cy, r, a0, a1, n = 24) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    });
  /** Points along y = f(x) from x0 to x1. */
  const curve = (x0, x1, f, n = 24) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, f(x0 + ((x1 - x0) * i) / n)]);
  const turn = (cs, deg, cx = 50, cy = 50) => cs.translate([-cx, -cy]).rotate(deg).translate([cx, cy]);
  const spin = (cs, n, cx = 50, cy = 50, start = 0) => union(Array.from({ length: n }, (_, i) => turn(cs, start + (360 * i) / n, cx, cy)));
  /** The mirror image across the middle (x = 50). */
  const flip = (cs) => cs.mirror([1, 0]).translate([100, 0]);
  const grow = (cs, r) => cs.offset(r, 'Round', 2, segs(r));
  const round = (cs, r) => cs.offset(-r, 'Round', 2, segs(r)).offset(r, 'Round', 2, segs(r));
  const fillet = (cs, r) => cs.offset(r, 'Round', 2, segs(r)).offset(-r, 'Round', 2, segs(r));
  const star = (cx, cy, R, r, n = 5, deg = -90) =>
    poly(Array.from({ length: 2 * n }, (_, i) => {
      const a = ((deg + (180 * i) / n) * Math.PI) / 180;
      const k = i % 2 ? r : R;
      return [cx + k * Math.cos(a), cy + k * Math.sin(a)];
    }));
  /** A pointed leaf (two arcs meeting at its ends) from `a` to `b`, `w` wide in the middle. */
  const leaf = (a, b, w) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const s = w / 2;
    const R = (len * len) / (8 * s) + s / 2;
    const deg = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    return circle(0, R - s, R).intersect(circle(0, -(R - s), R)).rotate(deg).translate([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  };
  /** A flame or a drop, `w` wide: pointed at y0, round at y1 (either way up). */
  const drop = (x, y0, y1, w) => {
    const h = y1 - y0;
    const r = w / 2;
    const k = Math.sign(h) * r;
    return path(`M${x} ${y0} C${x + r * 0.5} ${y0 + h * 0.25} ${x + r} ${y0 + h * 0.45} ${x + r} ${y1 - k} C${x + r} ${y1 - k * 0.45} ${x + r * 0.55} ${y1} ${x} ${y1} C${x - r * 0.55} ${y1} ${x - r} ${y1 - k * 0.45} ${x - r} ${y1 - k} C${x - r} ${y0 + h * 0.45} ${x - r * 0.5} ${y0 + h * 0.25} ${x} ${y0} Z`);
  };
  /** Every inside corner filled and every outside corner rounded: nothing under 8 units. */
  const finish = (cs, inner = 4, outer = 4) => round(fillet(cs, inner), outer);
  /** The pieces of `cs` larger than `min` square units, or null. */
  const pieces = (cs, min) => {
    const big = cs.decompose().filter((p) => p.area() > min);
    return big.length ? union(big) : null;
  };
  /**
   * A traced silhouette from the sheet made to print at `size` millimetres, in the 100-unit box.
   * Two nozzle lines there are 2R units (7.2 at 12 mm, 5.4 at 16), and the drawing's lines and
   * white details are 3 to 5:
   *
   *   - in steps of half a unit, up to 4 each side, a stroke still thinner than 2R thickens, but
   *     not into a gap that is narrow too, and a gap still narrower than 2R (a white line, a
   *     slot) widens, but not into a stroke that is thin too. So each grows only as far as it
   *     needs to; where thin strokes and narrow gaps take turns (fine stripes) neither can, and
   *     the finish fills them in: the detail merges rather than vanishing. A piece no bigger than
   *     a corner's rounding is a corner, left to the finish;
   *   - finished as the drawn set is, rounding to R: nothing under 2R is left;
   *   - a piece too small to print on its own (2 mm² at `size`) is taken out: snow dots.
   *
   * The rest of `fix`, for one drawing's own detail: `fill` fills every gap narrower than it
   * first (a ring of fine petals' veins), `fatten` grows the whole drawing by it first (stars too
   * slight to fill their box), `keep` keeps only that many pieces, the largest.
   */
  const printable = (cs, { size = 12, fill = 0, fatten = 0, keep = 0 } = {}) => {
    const R = (3.6 * 12) / size;
    const STEP = 0.5;
    let out = fatten ? grow(cs, fatten) : cs;
    if (fill) out = fillet(out, fill / 2);
    for (let n = 0; n * STEP < 4; n++) {
      const thin = pieces(out.subtract(round(out, R)), 30);
      const narrow = pieces(fillet(out, R).subtract(out), 30);
      if (!thin && !narrow) break;
      if (thin) out = out.add(narrow ? grow(thin, STEP).subtract(narrow) : grow(thin, STEP));
      if (narrow) out = out.subtract(thin ? grow(narrow, STEP).subtract(thin) : grow(narrow, STEP));
      out = out.simplify(0.02);
    }
    out = finish(out, R, R);
    const { min, max } = out.bounds();
    const side = Math.max(max[0] - min[0], max[1] - min[1]);
    let parts = out.decompose().filter((p) => p.area() > 2 * (side / size) ** 2 * 1.1);
    if (keep) parts = parts.sort((a, b) => b.area() - a.area()).slice(0, keep);
    return union(parts);
  };

  const art = [
    ['christmas-tree', 'Christmas tree', 'holidays', 'christmas xmas fir pine evergreen star topper', () => {
      const tier = (top, bottom, half) => poly([[50, top], [50 + half, bottom], [50 - half, bottom]]);
      const tiers = union([tier(16, 40, 21), tier(27, 63, 30), tier(41, 87, 39)]);
      return finish(union([tiers, box(41, 80, 59, 99, 3), star(50, 12, 15, 7.5)]));
    }],

    ['bauble', 'Bauble', 'holidays', 'christmas xmas ornament ball decoration tree bulb', () => {
      const ball = circle(50, 60, 38);
      const shine = stroke(arc(50, 60, 25, 200, 250, 12), 9);
      return finish(union([ball.subtract(shine), box(38, 15, 62, 28, 3), circle(50, 11, 7)]));
    }],

    ['bauble-drop', 'Teardrop bauble', 'holidays', 'christmas xmas ornament finial drop decoration', () => {
      const body = path('M50 99 C44 88 25 72 25 50 C25 33 36 22 50 22 C64 22 75 33 75 50 C75 72 56 88 50 99 Z');
      const shine = stroke(arc(50, 54, 11, 190, 250, 10), 9);
      return finish(union([body.subtract(shine), box(39, 13, 61, 26, 3), circle(50, 8, 7)]));
    }],

    ['bell', 'Bell', 'holidays', 'christmas xmas jingle ring chime', () => {
      const body = path('M50 14 C63 14 71 23 72 36 L74 58 C75 66 80 71 88 74 C92 76 92 82 88 82 L12 82 C8 82 8 76 12 74 C20 71 25 66 26 58 L28 36 C29 23 37 14 50 14 Z');
      return finish(union([body.subtract(box(36, 61, 64, 70, 3)), circle(50, 88, 9.5), circle(50, 9, 6.5)]));
    }],

    ['candy-cane', 'Candy cane', 'holidays', 'christmas xmas sweet candy peppermint stick', () => {
      const cane = stroke([[64, 97], [64, 34], ...arc(44, 34, 20, 0, -180, 24).slice(1), [24, 48]], 19);
      // The stripes: diagonal cuts at even steps along the cane, from the foot.
      const at = (s) => {
        if (s <= 63) return { p: [64, 97 - s], t: -90 };
        const a = -(s - 63) / 20;
        return { p: [44 + 20 * Math.cos(a), 34 + 20 * Math.sin(a)], t: (Math.atan2(-Math.cos(a), Math.sin(a)) * 180) / Math.PI };
      };
      const stripes = union([28, 60, 94].map((s) => {
        const { p, t } = at(s);
        return box(-17, -4.5, 17, 4.5).rotate(t + 125).translate(p);
      }));
      return finish(cane.subtract(stripes));
    }],

    ['holly', 'Holly', 'nature', 'christmas xmas leaves berries leaf plant', () => {
      const L = 50;
      const one = (deg) => {
        let l = leaf([0, 0], [L, 0], 30);
        // The spikes: shallow bites along both edges, following the leaf's curve.
        for (const x of [9, 20, 31, 42]) {
          const w = 15 * (1 - ((x - L / 2) / (L / 2)) ** 2);
          for (const k of [-1, 1]) l = l.subtract(circle(x, k * (w + 3), 6.5));
        }
        return l.rotate(deg).translate([50, 50]);
      };
      const berries = union([circle(40, 40, 9.5), circle(60, 40, 9.5), circle(50, 25, 9.5)]);
      return finish(union([one(155), one(25), berries]));
    }],

    ['santa-hat', 'Santa hat', 'holidays', 'christmas xmas father claus cap hat', () => {
      const cone = path('M18 64 C18 40 32 14 56 11 C72 9 83 19 88 36 C78 33 72 44 76 64 Z');
      return finish(union([cone, circle(86, 40, 12), box(8, 73, 92, 94, 9)]));
    }],

    ['stocking', 'Stocking', 'holidays', 'christmas xmas sock gift hanging fireplace', () => {
      const leg = path('M34 35 H72 V72 C72 89 61 98 45 98 H21 C11 98 4 91 4 81 C4 71 11 64 21 64 H34 Z');
      return finish(union([leg, box(29, 4, 77, 26, 5)]));
    }],

    ['gingerbread-man', 'Gingerbread man', 'holidays', 'christmas xmas cookie biscuit gingerbread', () => {
      const body = union([
        circle(50, 24, 23),
        ellipse(50, 61, 21, 25),
        capsule([12, 55], [88, 55], 19),
        capsule([43, 72], [27, 92], 20),
        capsule([57, 72], [73, 92], 20),
      ]);
      const holes = union([circle(41, 22, 4.6), circle(59, 22, 4.6), circle(50, 53, 4.6), circle(50, 71, 4.6)]);
      return finish(fillet(body, 7).subtract(holes));
    }],

    ['candle', 'Candle', 'holidays', 'christmas xmas advent light flame wax', () => {
      const candle = union([box(32, 50, 68, 92, 3), capsule([31, 53], [31, 65], 10)]);
      return finish(union([drop(50, 2, 40, 26), candle, box(20, 88, 80, 98, 5)]));
    }],

    ['angel', 'Angel', 'holidays', 'christmas xmas wings halo nativity', () => {
      const dress = path('M50 40 C58 40 62 45 64 53 L79 92 C80 96 78 98 74 98 L26 98 C22 98 20 96 21 92 L36 53 C38 45 42 40 50 40 Z');
      const figure = union([dress, circle(50, 29, 12)]);
      const wing = turn(ellipse(24, 56, 15, 24), -28, 24, 56).subtract(grow(figure, 10));
      return finish(union([figure, wing, flip(wing), ellipse(50, 2, 16, 5.5)]));
    }],

    ['mitten', 'Mitten', 'holidays', 'christmas xmas glove winter warm knit', () => {
      const hand = union([box(40, 4, 84, 73, 22), capsule([46, 62], [26, 38], 18)]);
      return finish(turn(union([hand, box(36, 82, 88, 98, 6)]), -6));
    }],

    ['snowman', 'Snowman', 'holidays', 'christmas xmas winter snow frosty', () => {
      const figure = union([
        box(37, 0, 63, 16, 2),
        box(28, 13, 72, 22, 4),
        circle(50, 38, 22),
        circle(50, 80, 27),
        capsule([30, 74], [6, 58], 9),
        capsule([70, 74], [94, 58], 9),
      ]);
      const holes = union([circle(41.1, 36, 4.4), circle(58.9, 36, 4.4), circle(50, 72, 4.4), circle(50, 90, 4.4)]);
      return finish(figure.subtract(holes));
    }],

    ['wreath', 'Wreath', 'holidays', 'christmas xmas door garland ring leaves bow', () => {
      const ring = union(Array.from({ length: 14 }, (_, i) => {
        const a = (2 * Math.PI * i) / 14;
        return circle(50 + 33 * Math.cos(a), 46 + 33 * Math.sin(a), 12.5);
      })).subtract(circle(50, 46, 19));
      const bow = union([
        poly([[50, 83], [29, 71], [30, 95]]),
        poly([[50, 83], [71, 71], [70, 95]]),
        circle(50, 83, 7),
      ]);
      return finish(union([ring.subtract(grow(bow, 9)), bow]));
    }],

    ['snow-hare', 'Snow hare', 'animals', 'christmas xmas winter rabbit bunny hare snow', () => {
      const hare = union([
        ellipse(56, 68, 30, 25),
        circle(31, 42, 15),
        leaf([30, 34], [56, 1], 18),
        ellipse(50, 92, 20, 7),
        circle(87, 70, 8),
      ]);
      return finish(hare.subtract(circle(27, 40, 4.5)));
    }],

    ['dove', 'Dove', 'animals', 'christmas xmas peace bird wings flying', () => {
      const body = path('M8 44 C14 36 24 34 32 40 C42 48 60 52 74 46 L98 36 L92 52 L98 64 L74 58 C60 66 40 68 26 60 C18 56 12 52 8 44 Z');
      const wing = path('M34 46 C38 28 52 10 74 4 C70 14 70 24 64 34 C58 44 50 50 34 46 Z');
      const head = circle(22, 42, 12);
      const beak = poly([[12, 38], [0, 44], [12, 48]]);
      return finish(union([body, wing, head, beak]).subtract(circle(20, 39, 4.5)));
    }],

    ['sleigh', 'Sleigh', 'holidays', 'christmas xmas santa sled sledge', () => {
      const body = path('M8 20 C8 12 12 9 18 9 L26 9 C31 9 34 12 34 18 L34 36 L64 36 C70 36 73 33 77 27 L85 15 C89 9 95 9 97 14 C99 18 97 22 95 25 L83 46 C79 54 75 57 66 57 L18 57 C11 57 8 53 8 46 Z');
      const runner = stroke([[3, 82], [80, 82], ...arc(80, 72, 10, 90, -60, 12).slice(1)], 9);
      return finish(union([body, runner, box(20, 52, 29, 84), box(60, 52, 69, 84)]));
    }],

    ['hot-cocoa', 'Hot cocoa', 'food', 'christmas xmas mug cup drink chocolate cream steam', () => {
      const handle = circle(64, 66, 18).subtract(circle(64, 66, 9.2)).subtract(box(0, 0, 60, 100));
      const mug = union([box(12, 40, 64, 98, 9), handle]);
      const cream = union([circle(24, 37, 9), circle(38, 36, 10), circle(52, 37, 9)]);
      const heart = path('M38 85 C30 79 24 74 24 67.5 C24 63 27 60 31 60 C34 60 36 62 38 64.5 C40 62 42 60 45 60 C49 60 52 63 52 67.5 C52 74 46 79 38 85 Z');
      const steam = (x) => stroke(Array.from({ length: 9 }, (_, i) => [x + 3.5 * Math.sin((i / 8) * 2 * Math.PI), 13 - (i / 8) * 13]), 9);
      return finish(union([mug.add(cream).subtract(heart), steam(25), steam(51)]));
    }],

    ['penguin', 'Penguin', 'animals', 'christmas xmas winter bird ice antarctic', () => {
      const body = union([
        ellipse(50, 52, 29, 41),
        turn(ellipse(17, 61, 8, 20), 30, 17, 61),
        turn(ellipse(83, 61, 8, 20), -30, 83, 61),
        ellipse(38, 94, 12, 6),
        ellipse(62, 94, 12, 6),
      ]);
      const holes = union([ellipse(50, 63, 17, 20), circle(41, 28, 4.6), circle(59, 28, 4.6)]);
      return finish(body.subtract(holes));
    }],

    ['polar-bear', 'Polar bear', 'animals', 'christmas xmas winter bear arctic ice white', () => {
      return finish(union([
        ellipse(40, 50, 31, 19),
        circle(58, 41, 15),
        capsule([62, 45], [80, 55], 22),
        ellipse(83, 57, 13, 12),
        capsule([86, 61], [96, 64], 12),
        circle(77, 45, 6),
        box(9, 54, 22, 88, 5),
        box(31, 54, 44, 88, 5),
        box(53, 54, 66, 88, 5),
        box(75, 60, 88, 88, 5),
        circle(9, 44, 5),
      ]));
    }],

    ['owl', 'Owl', 'animals', 'christmas xmas bird night wise', () => {
      const body = union([
        box(10, 14, 90, 66, 24),
        ellipse(50, 62, 36, 34),
        poly([[12, 34], [10, 0], [38, 16]]),
        poly([[88, 34], [90, 0], [62, 16]]),
        ellipse(38, 97, 8, 4.5),
        ellipse(62, 97, 8, 4.5),
      ]);
      const eyes = union([circle(32.5, 40, 12), circle(67.5, 40, 12)]);
      const beak = poly([[43, 60], [57, 60], [50, 74]]);
      return finish(body.subtract(eyes).subtract(beak));
    }],

    ['robin', 'Robin', 'animals', 'christmas xmas bird garden winter', () => {
      const bird = union([
        circle(52, 52, 30),
        circle(32, 34, 18),
        poly([[17, 26], [1, 36], [17, 44]]),
        turn(box(70, 28, 100, 45, 6), -35, 76, 45),
        capsule([44, 78], [41, 97], 9),
        capsule([58, 78], [61, 97], 9),
      ]);
      return finish(bird.subtract(circle(30, 30, 4.6)));
    }],

    ['fox', 'Fox', 'animals', 'christmas xmas winter woodland animal face', () => {
      const head = poly([[50, 97], [17, 66], [3, 54], [15, 48], [9, 2], [40, 26], [60, 26], [91, 2], [85, 48], [97, 54], [83, 66]]);
      const eyes = union([turn(ellipse(36, 53, 5, 6.5), -20, 36, 53), turn(ellipse(64, 53, 5, 6.5), 20, 64, 53)]);
      return finish(head.subtract(eyes), 4, 5);
    }],

    ['snowflake', 'Snowflake', 'nature', 'christmas xmas winter snow ice frost crystal', () => {
      const arm = union([
        capsule([50, 50], [50, 6], 11),
        capsule([50, 22], [40.5, 16.5], 9),
        capsule([50, 22], [59.5, 16.5], 9),
        circle(50, 6, 7.5),
      ]);
      const hub = poly(Array.from({ length: 6 }, (_, i) => [50 + 7.5 * Math.cos((Math.PI * i) / 3), 50 + 7.5 * Math.sin((Math.PI * i) / 3)]));
      return finish(spin(arm, 6).subtract(hub));
    }],

    ['north-star', 'North star', 'shapes', 'christmas xmas twinkle sparkle shine star bethlehem', () => {
      return finish(path('M50 0 Q62 38 100 50 Q62 62 50 100 Q38 62 0 50 Q38 38 50 0 Z'));
    }],

    ['bow', 'Bow', 'holidays', 'christmas xmas ribbon gift present tie', () => {
      const loop = path('M50 40 C40 22 24 10 12 14 C2 18 2 34 8 44 C14 54 32 54 50 46 Z').subtract(
        path('M38 38 C31 30 24 25 19 27 C14 29 15 35 18 39 C22 43 30 42 38 40 Z'),
      );
      const tail = poly([[46, 46], [28, 94], [36, 88], [40, 98], [56, 52]]);
      return finish(union([loop, flip(loop), tail, flip(tail), box(40, 32, 60, 54, 6)]));
    }],

    ['snow-globe', 'Snow globe', 'holidays', 'christmas xmas globe snow tree souvenir', () => {
      const inside = circle(50, 44, 32).subtract(box(0, 58, 100, 100));
      const tree = union([poly([[50, 22], [64, 46], [36, 46]]), poly([[50, 31], [68, 60], [32, 60]])]);
      return finish(union([circle(50, 44, 42).subtract(inside), tree, path('M16 82 L84 82 L90 99 L10 99 Z')]));
    }],

    ['lantern', 'Lantern', 'holidays', 'christmas xmas light candle market lamp', () => {
      const handle = stroke(arc(50, 16, 16, 180, 360, 20), 9);
      const roof = poly([[18, 32], [50, 18], [82, 32]]);
      const frame = box(22, 30, 78, 88, 4).subtract(box(33, 40, 67, 78, 3));
      return finish(union([handle, roof, frame, drop(50, 49, 69, 13), box(16, 86, 84, 98, 4)]));
    }],

    ['poinsettia', 'Poinsettia', 'nature', 'christmas xmas flower star plant bloom', () => {
      const big = spin(leaf([50, 50], [50, 1], 26), 5);
      const small = spin(leaf([50, 50], [50, 14], 21), 5, 50, 50, 36);
      return finish(union([big, small]).subtract(circle(50, 50, 6)));
    }],

    ['teddy-bear', 'Teddy bear', 'holidays', 'christmas xmas toy bear gift child', () => {
      const bear = union([
        circle(50, 27, 22),
        circle(30, 9, 10),
        circle(70, 9, 10),
        ellipse(50, 68, 24, 24),
        turn(ellipse(25, 60, 9.5, 16), 35, 25, 60),
        turn(ellipse(75, 60, 9.5, 16), -35, 75, 60),
        circle(33, 90, 11),
        circle(67, 90, 11),
      ]);
      const holes = union([circle(41, 24, 4.4), circle(59, 24, 4.4), ellipse(50, 70, 11, 13)]);
      return finish(bear.subtract(holes));
    }],

    ['christmas-pudding', 'Christmas pudding', 'food', 'christmas xmas pudding cake dessert holly', () => {
      const dome = circle(50, 74, 42).intersect(box(0, 0, 100, 95));
      const drip = stroke(curve(0, 100, (x) => 52 + 9 * Math.sin((Math.PI * (x - 4)) / 30) ** 2, 40), 9);
      const sprig = union([leaf([50, 14], [21, 5], 16), leaf([50, 14], [79, 5], 16), circle(44, 16, 7.5), circle(56, 16, 7.5)]);
      return finish(union([dome.subtract(drip).subtract(grow(sprig, 9)), sprig]));
    }],

    ['candy', 'Candy', 'food', 'christmas xmas sweet wrapped treat bonbon', () => {
      const end = poly([[30, 43], [3, 28], [11, 50], [3, 72], [30, 57]]);
      const stripes = union([turn(box(36, 42, 45, 58), 25, 40.5, 50), turn(box(55, 42, 64, 58), 25, 59.5, 50)]);
      return finish(union([ellipse(50, 50, 25, 19).subtract(stripes), end, flip(end)]));
    }],

    ['ice-skate', 'Ice skate', 'sport', 'christmas xmas winter skating boot ice', () => {
      const boot = path('M24 4 L58 4 L58 46 C74 48 90 55 92 66 L92 76 L24 76 Z');
      const blade = stroke([[14, 90], [84, 90], ...arc(84, 82, 8, 90, -40, 10).slice(1)], 9);
      return finish(union([boot, blade, box(32, 72, 41, 92), box(74, 72, 83, 92)]));
    }],

    ['christmas-lights', 'Christmas lights', 'holidays', 'christmas xmas fairy lights string bulbs', () => {
      const wire = stroke(curve(2, 98, (x) => 8 + 10 * Math.sin((Math.PI * (x - 2)) / 32) ** 2, 48), 9);
      const bulb = (x) => union([box(x - 7, 15, x + 7, 30, 2), drop(x, 62, 25, 25)]);
      return finish(union([wire, bulb(18), bulb(50), bulb(82)]));
    }],
  ];
  const traced = (name) => {
    if (!SHEET_TRACES[name]) throw new Error(`vostok:${name} is not traced: run scripts/trace-sheet.mjs`);
    return new CS(pathRings(SHEET_TRACES[name]), 'EvenOdd').scale([0.1, 0.1]);
  };
  const sheet = SHEET.filter(([, , , , fix]) => !fix.out).map(([name, label, group, terms, fix]) => [name, label, group, terms, () => printable(traced(name), fix), fix.size]);
  return [...art, ...sheet].map(([name, label, group, terms, draw, size]) => ({ name, label, group, terms, draw, ...(size > 12 && { size }) }));
}
