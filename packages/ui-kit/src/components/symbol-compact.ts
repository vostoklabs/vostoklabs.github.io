import { SYMBOL_CATEGORIES, listSymbols, symbolById, symbolShapes } from '@vostok/symbols';
import { openSymbolChooser, symbolDrawing } from './symbol-chooser';
import { compactSymbolGrid, type CompactSymbolChooserHandle, type CompactSymbolChooserOptions } from './symbol-grid';

/*
  `@vostok/ui-kit/symbol-compact`: the compact icon chooser, its own package entry as the symbol
  chooser is (`@vostok/ui-kit/symbols`), so an app that never shows an icon carries none of the
  icon data. The grid is symbol-grid.ts; this hands it the symbol library and the chooser.
*/

export type { CompactSymbolChooserOptions, CompactSymbolChooserHandle } from './symbol-grid';

/** The icon block for a narrow panel: a scroll box of icons as pictures, popular first, then
 *  every category, and "All icons" on the caption's line opening the symbol chooser. */
export function compactSymbolChooser(opts: CompactSymbolChooserOptions): CompactSymbolChooserHandle {
  return compactSymbolGrid(opts, {
    categories: SYMBOL_CATEGORIES,
    list: listSymbols,
    byId: symbolById,
    shapes: (id) => symbolShapes(id),
    drawing: symbolDrawing,
    open: openSymbolChooser,
  });
}
