import {
  SYMBOL_CATEGORIES,
  SYMBOL_COLLECTIONS,
  SYMBOL_SETS,
  listSymbols,
  outlinePath,
  searchSymbols,
  symbolById,
  symbolPath,
  symbolShapes,
  type Shapes,
  type SymbolEntry,
  type SymbolFilter,
  type SymbolSetId,
} from '@vostok/symbols';
import { svgNode } from '../dom';
import { ICONS } from '../icons';
import { button, type ButtonHandle } from './button';
import type { TextFieldHandle } from './elements';
import { chooserWithMyIcons } from './my-icons';
import { openSymbolLibrary, type SymbolLibraryEntry, type SymbolLibraryHandle, type SymbolLibraryOptions } from './symbol-library';

/** For an app that brings an icon in through a flow of its own (an SVG field, not the window's
 *  upload): keep it, or read them, under the same key and by the same rules as `myIcons`. */
export { keepMyIcon, readMyIcons, type MyIcon } from './my-icons';

/*
  THE symbol picker: the symbol library window over every set the shelf has (Material Symbols,
  Tabler Icons, Fluent Emoji and our own drawings), with its categories and its one search,
  handing back the symbol as closed shapes ready to cut, engrave or extrude. `featured` opens it
  on a collection (Christmas) listed ahead of the categories.

  An app needs nothing else: no list of its own, no tracer, no font. The tile a customer clicks
  is drawn from the same shapes `onPick` receives, so what they pick is what they export. Shapes
  come centred, longest side 1, Y up; scale them to the size the design wants. Keep the `id` in a
  project to name the symbol again later; keep the shapes too if the design must open exactly
  as it was.
*/

export interface SymbolChoice {
  /** `set:name`, e.g. `fluent:cat-face`: what `symbolById` / `symbolShapes` take. A pick from My
   *  icons carries the icon's own id, which only its shapes stand for: keep them. */
  id: string;
  label: string;
  /** `mine` for a pick from My icons, `app` for one of the app's own (`first`). */
  set: SymbolSetId | 'mine' | 'app';
  /** Islands (an outer ring, then its holes), centred, longest side 1, Y up. */
  shapes: Shapes;
  /** Material only: the icon font's character, for an app that types the symbol into text. */
  char?: string;
}

export interface SymbolChooserOptions extends SymbolFilter {
  /** The library has closed by the time this runs, unless it stays open. A rejection is reported
   *  as a toast. */
  onPick(choice: SymbolChoice): void | Promise<void>;
  /** Stay open after a pick, for text that takes several symbols in a row. Default false. */
  stayOpen?: boolean;
  /** Shapes of the app's own, listed first in Popular and found by the search: an id no library
   *  symbol has, and shapes in the symbol frame (centred, longest side 1, Y up). */
  first?: readonly { id: string; label: string; shapes: Shapes }[];
  /** The button that opened it: on a wide screen the window opens as a dropdown under it. */
  anchor?: HTMLElement;
  /** Default 'Symbols & icons'. */
  title?: string;
  /** Default 'popular', or the `featured` collection when there is one. */
  initialCategory?: string;
  /** A collection of the library (`SYMBOL_COLLECTIONS`, e.g. 'christmas') listed first, ahead of
   *  every category, and opened on: a design with a theme starts on its symbols, and the rest of
   *  the library is still one click or one search away. Default none. An id that is no
   *  collection is ignored. */
  featured?: string;
  /** An "Import your own SVG" button beside the search; the app traces the file and does with it
   *  what it does. With `myIcons`, the icon `onFile` resolves to (the traced file: its `label` and
   *  `shapes`, and an `id` if the app names it) is kept under My icons. Its shapes are in the
   *  symbol frame, as a pick's are (centred, longest side 1, Y up): My icons draws them in that
   *  frame, so shapes in millimetres would show as one clipped corner. */
  upload?: {
    label?: string;
    accept?: string;
    onFile(file: File, close: () => void): Promise<{ id?: string; label: string; shapes: Shapes } | null | void>;
  };
  /**
   * "My icons": the icons the customer imported, kept in this browser under `key`
   * (localStorage), newest first, 40 at most. They are a category after Popular and are searched
   * with the rest; a pick from them comes back with `set: 'mine'`. Off by default.
   */
  myIcons?: { key: string };
}

const SOURCE = new Map(SYMBOL_SETS.map((s) => [s.id, s.label]));
const entryOf = (e: SymbolEntry): SymbolLibraryEntry => ({ id: e.id, label: e.label, source: SOURCE.get(e.set) });

/** Path data in the symbol frame, about tile size, in the text colour. */
const drawn = (d: string): SVGSVGElement =>
  svgNode('svg', { viewBox: '-0.55 -0.55 1.1 1.1', 'aria-hidden': 'true', focusable: 'false' }, [svgNode('path', { d, fill: 'currentColor' })]);

/** A symbol's drawing, about tile size, in the text colour: by its id, or from its shapes (a pick
 *  from My icons, which no id in the library names). */
export async function symbolDrawing(symbol: string | Shapes): Promise<SVGSVGElement> {
  return drawn(typeof symbol === 'string' ? await symbolPath(symbol) : outlinePath(symbol));
}

/** Open the symbol picker. */
export function openSymbolChooser(opts: SymbolChooserOptions): SymbolLibraryHandle {
  const filter: SymbolFilter = { sets: opts.sets, solidOnly: opts.solidOnly };
  const featured = SYMBOL_COLLECTIONS.find((c) => c.id === opts.featured);
  const own = new Map((opts.first ?? []).map((s) => [s.id, s]));
  const ownEntries = (query = ''): SymbolLibraryEntry[] =>
    [...own.values()].filter((s) => s.label.toLowerCase().includes(query.toLowerCase())).map(({ id, label }) => ({ id, label }));
  const library: SymbolLibraryOptions = {
    title: opts.title ?? 'Symbols & icons',
    categories: [...SYMBOL_CATEGORIES],
    initialCategory: opts.initialCategory ?? featured?.id ?? 'popular',
    list: (category) => [...(category === 'popular' ? ownEntries() : []), ...listSymbols(category, filter).map(entryOf)],
    search: (query) => [...ownEntries(query), ...searchSymbols(query, filter).map(entryOf)],
    renderTile: (entry) => symbolDrawing(own.get(entry.id)?.shapes ?? entry.id),
    onPick: async (entry) => {
      const mine = own.get(entry.id);
      if (mine) return void (await opts.onPick({ ...mine, set: 'app' }));
      const e = symbolById(entry.id)!;
      await opts.onPick({ id: e.id, label: e.label, set: e.set, shapes: await symbolShapes(e.id), ...(e.char ? { char: e.char } : {}) });
    },
    anchor: opts.anchor,
    upload: opts.upload,
    stayOpen: opts.stayOpen,
  };
  const woven = chooserWithMyIcons(library, opts.myIcons, (shapes) => drawn(outlinePath(shapes)), opts.onPick);
  // The featured collection goes ahead of Popular, so My icons stays where it always is, after it.
  return openSymbolLibrary(featured ? { ...woven, categories: [{ id: featured.id, label: featured.label }, ...woven.categories] } : woven);
}

export interface InsertSymbolOptions {
  /** The text fields a symbol can go into. A hidden one is skipped. */
  fields: readonly TextFieldHandle[];
  /** Keep the window open for the next symbol. Default false: it closes, and the field takes the
   *  focus back. */
  stayOpen?: boolean;
  /** Default 'Insert symbol'. */
  label?: string;
}

/**
 * The button that types a symbol into a text field: at the caret of the field last used, as the
 * character the text's symbol font draws. It offers the Material set, the one that font holds.
 * The field reports it as typed (`onInput`), past any limit it puts on typing.
 */
export function insertSymbolButton(opts: InsertSymbolOptions): ButtonHandle {
  let lastUsed = opts.fields[0]!;
  for (const field of opts.fields) {
    const input = field.field;
    // The caret of a field nobody has used sits before its text; a symbol belongs after it.
    input.setSelectionRange(input.value.length, input.value.length);
    input.addEventListener('focus', () => { lastUsed = field; });
  }
  const insert = (char: string) => {
    const input = (lastUsed.hidden ? opts.fields.find((f) => !f.hidden) ?? lastUsed : lastUsed).field;
    const from = input.selectionStart ?? input.value.length;
    const to = input.selectionEnd ?? from;
    input.value = input.value.slice(0, from) + char + input.value.slice(to);
    // The focus stays in a window that stays open: on a phone, taking it brings up the keyboard.
    if (!opts.stayOpen) input.focus();
    // After the symbol, so the next one lands behind it.
    input.setSelectionRange(from + char.length, from + char.length);
    input.dispatchEvent(new Event('input'));
  };
  const root: ButtonHandle = button({
    label: opts.label ?? 'Insert symbol',
    icon: ICONS.heart,
    emphasis: 'secondary',
    block: true,
    onClick: () => void openSymbolChooser({
      sets: ['material'],
      title: 'Insert a symbol',
      anchor: root,
      stayOpen: opts.stayOpen,
      onPick: ({ char }) => { if (char) insert(char); },
    }),
  });
  return root;
}
