/*
  Collections: hand-picked runs of symbols across the sets, for a design with a theme. A
  collection is not one of the categories every picker lists: an app asks for it by id (the
  Symbol chooser's `featured`), and `listSymbols(id)` lists its members in this order.

  Christmas is chosen to print: every member reads as a bold filled silhouette when it is raised
  about a centimetre tall on a curved or a flat surface, and the package's test holds each to the
  print rule at 12 mm (tests/print-rule.mjs). Most are our own drawings (`vostok:`); the rest are
  the icon sets' symbols that already pass. No reindeer: the set leaves antlered animals out.
*/

export interface SymbolCollection {
  id: string;
  label: string;
}

/** Every collection, in the order a picker would list them. */
export const SYMBOL_COLLECTIONS: readonly SymbolCollection[] = [{ id: 'christmas', label: 'Christmas' }];

/** Each collection's members, best first. Ids, so a member can come from any set. */
export const COLLECTION_MEMBERS: Readonly<Record<string, readonly string[]>> = {
  christmas: [
    'vostok:christmas-tree', 'tabler:star', 'vostok:snowflake', 'vostok:bauble', 'tabler:gift', 'vostok:bell',
    'vostok:candy-cane', 'vostok:holly', 'vostok:santa-hat', 'vostok:stocking', 'vostok:gingerbread-man', 'vostok:candle',
    'vostok:angel', 'tabler:heart', 'vostok:snowman', 'vostok:mitten', 'vostok:wreath', 'vostok:bow',
    'vostok:poinsettia', 'vostok:north-star', 'tabler:moon', 'material:star_shine', 'material:ac_unit', 'vostok:bauble-drop',
    'vostok:sleigh', 'vostok:snow-globe', 'vostok:lantern', 'vostok:christmas-lights', 'vostok:hot-cocoa', 'material:cookie',
    'vostok:christmas-pudding', 'vostok:candy', 'vostok:teddy-bear', 'vostok:ice-skate', 'vostok:penguin', 'vostok:polar-bear',
    'vostok:owl', 'vostok:robin', 'vostok:fox', 'vostok:snow-hare', 'vostok:dove', 'material:park',
    'material:cottage', 'material:church', 'material:fireplace',
  ],
};
