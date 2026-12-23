/*
  Collections: hand-picked runs of symbols across the sets, for a design with a theme. A
  collection is not one of the categories every picker lists: an app asks for it by id (the
  Symbol chooser's `featured`), and `listSymbols(id)` lists its members in this order.

  Christmas opens on the sheet of silhouettes drawn for the `vostok:` set, in the sheet's order
  (SHEET in scripts/vostok-art.mjs), then the earlier members nothing on the sheet stands in for.
  Love is what goes beside a heart: flowers, animals, sweets and small things. It holds no hearts.
  Every member is chosen to print: it reads as a filled silhouette raised on a curved or a flat
  surface, and the package's test holds each to the print rule at 12 mm, or at its own smallest
  size where it has one (tests/print-rule.mjs).
*/

export interface SymbolCollection {
  id: string;
  label: string;
}

/** Every collection, in the order a picker would list them. */
export const SYMBOL_COLLECTIONS: readonly SymbolCollection[] = [
  { id: 'christmas', label: 'Christmas' },
  { id: 'love', label: 'Love' },
];

/** Each collection's members, best first. Ids, so a member can come from any set. */
export const COLLECTION_MEMBERS: Readonly<Record<string, readonly string[]>> = {
  christmas: [
    'vostok:star', 'vostok:guiding-star', 'vostok:sparkle', 'vostok:sparkles',
    'vostok:snowflake-branch', 'vostok:snowflake-fern', 'vostok:snowflake-crystal',
    'vostok:snowflake-dots', 'vostok:fir-tree', 'vostok:snowy-tree', 'vostok:decorated-tree',
    'vostok:spiral-tree', 'vostok:garland-tree', 'vostok:forest', 'vostok:bare-tree',
    'vostok:snowy-house', 'vostok:church', 'vostok:cottage', 'vostok:christmas-bell', 'vostok:bell-bow',
    'vostok:bauble-waves', 'vostok:bauble-snowflake', 'vostok:bauble-star', 'vostok:bauble-stripes',
    'vostok:bauble-tree', 'vostok:bauble-finial', 'vostok:bauble-diamonds', 'vostok:gift',
    'vostok:present', 'vostok:ribbon-bow', 'vostok:striped-candy-cane', 'vostok:candy-canes',
    'vostok:lollipop', 'vostok:snowflake-stocking', 'vostok:striped-stocking',
    'vostok:snowflake-mitten', 'vostok:earmuffs', 'vostok:bobble-hat', 'vostok:santa-cap',
    'vostok:elf-hat', 'vostok:santa', 'vostok:mrs-claus', 'vostok:elf', 'vostok:jolly-snowman',
    'vostok:gingerbread-boy', 'vostok:gingerbread-girl', 'vostok:nutcracker', 'vostok:guardian-angel',
    'vostok:trumpet-angel', 'vostok:angel-wings', 'vostok:reindeer', 'vostok:fawn', 'vostok:stag-head',
    'vostok:santa-sleigh', 'vostok:rocking-horse', 'vostok:toy-train', 'vostok:drum', 'vostok:trumpet',
    'vostok:figure-skate', 'vostok:skis', 'vostok:house-snow-globe', 'vostok:snowman-snow-globe',
    'vostok:candle-lantern', 'vostok:candlestick', 'vostok:three-candles', 'vostok:cocoa-cream',
    'vostok:marshmallow-cocoa', 'vostok:steaming-mug', 'vostok:holly-sprig', 'vostok:mistletoe',
    'vostok:bow-wreath', 'vostok:poinsettia-flower', 'vostok:acorn', 'vostok:pine-branch',
    'vostok:cone-branch', 'vostok:berry-sprig', 'vostok:berry-branch', 'vostok:leafy-sprig',
    'vostok:pine-and-berries', 'vostok:robin-perched', 'vostok:cardinal', 'vostok:little-owl',
    'vostok:rabbit', 'vostok:curled-fox', 'vostok:walking-polar-bear', 'vostok:little-penguin',
    'vostok:seal', 'vostok:paw-print', 'vostok:heart', 'vostok:crescent-moon', 'vostok:snow-cloud',
    'vostok:wind', 'vostok:cold-thermometer', 'vostok:snowy-mountains', 'vostok:icicles',
    'vostok:snow-burst', 'vostok:starry-sky', 'vostok:fairy-lights', 'material:cookie',
    'vostok:christmas-pudding', 'vostok:candy', 'vostok:teddy-bear', 'vostok:dove',
    'material:fireplace',
  ],
  love: [
    'fluent:rose', 'vostok:ribbon-bow', 'vostok:teddy-bear', 'tabler:butterfly', 'tabler:cherry',
    'vostok:dove', 'material:crown', 'tabler:diamond', 'material:local_florist', 'fluent:sparkles',
    'tabler:moon', 'material:heart_smile', 'material:lock', 'material:key', 'material:mail',
    'tabler:gift', 'material:music_note', 'tabler:puzzle', 'vostok:bow', 'material:family_home',
    'vostok:rabbit', 'vostok:penguin', 'vostok:fox', 'vostok:owl', 'vostok:walking-polar-bear',
    'tabler:ghost', 'material:cake', 'material:icecream', 'material:cookie', 'vostok:candy',
    'vostok:hot-cocoa', 'material:wine_bar', 'material:spa', 'material:anchor', 'material:sailing',
    'material:flight', 'fluent:rocket', 'material:sports_esports', 'material:sports_soccer',
    'material:headphones', 'material:photo_camera', 'material:motorcycle', 'material:directions_car',
    'material:local_fire_department', 'tabler:bolt', 'tabler:leaf', 'material:cloud', 'material:loyalty',
  ],
};
