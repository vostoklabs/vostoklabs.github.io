import type { Shapes, SymbolEntry, SymbolFilter } from '@vostok/symbols';
import { el, uid } from '../dom';
import { ICONS } from '../icons';
import { button } from './button';
import { nearView, onShown, pickScroll, pickSection, revealIn } from './pick-scroll';
import { thumbTile, type ThumbTileHandle } from './sources';
import type { SymbolChoice, SymbolChooserOptions } from './symbol-chooser';
import { toast } from './toast';

/*
  The icon block for a narrow panel, the font list's sibling: one scroll box of fixed height
  holding a grid of icons as pictures, the popular ones first and then every category under a
  small heading. The name is the tooltip and the accessible label. On the caption's line, "All
  icons" opens the symbol chooser with its categories and search.

  The block is `compactSymbolChooser()` in symbol-compact.ts, its own package entry
  (`@vostok/ui-kit/symbol-compact`), as the symbol chooser has, so an app that never shows an icon
  carries none of the icon data. This file is the grid itself, handed the library as
  `SymbolGridLibrary`: it loads none of @vostok/symbols, whose font registry a node test cannot
  load, so the tests hand it a stand-in.

  The box is `rows` rows tall plus half a row (pick-scroll.css), whatever the value. A tile is
  drawn only when it first comes near the visible part of the box: drawings come from the set's
  outlines, which load on first use.
*/

export interface CompactSymbolChooserOptions extends SymbolFilter {
  /** The chosen icon's id (`set:name`); an older form of one is read too. */
  value: string;
  /** A pick, here or in "All icons": the same choice `openSymbolChooser`'s `onPick` hands back.
   *  A rejection is reported as a toast. */
  onChange(choice: SymbolChoice): void | Promise<void>;
  /** Tiles of the app's own ahead of the library's, in this order: "None", or a shape the app draws
   *  itself. A pick calls `onOwn` with its id, and `setValue` takes that id too. */
  own?: { id: string; label: string; draw(): SVGElement | HTMLElement }[];
  onOwn?(id: string): void;
  /** A collection of the symbol library (its id, e.g. 'love') listed next, ahead of the popular
   *  icons, and featured in "All icons". */
  featured?: string;
  /** Whole rows visible in the box; half of the next one shows under them. Default 5. */
  rows?: number;
  /** The heading over the grid. Default "Icon". */
  caption?: string;
  /** The title of the "All icons" window. Default 'Symbols & icons'. */
  title?: string;
  /** What the button to the whole library says. Default "All icons". */
  allLabel?: string;
  /** How "All icons" looks. Default `'tonal'`, a clear accent button. */
  allButton?: 'secondary' | 'tonal';
}

export type CompactSymbolChooserHandle = HTMLElement & {
  /** Show an icon chosen elsewhere (Load project, undo), scrolled into view. Never fires
   *  `onChange`. */
  setValue(id: string): void;
  getValue(): string;
};

/** What the grid reads from the symbol library and the symbol chooser. */
export interface SymbolGridLibrary {
  categories: readonly { id: string; label: string }[];
  list(category: string, filter?: SymbolFilter): SymbolEntry[];
  byId(id: unknown): SymbolEntry | undefined;
  shapes(id: string): Promise<Shapes>;
  drawing(symbol: string | Shapes): Promise<SVGSVGElement>;
  open(opts: SymbolChooserOptions): unknown;
}

interface Tile {
  tile: ThumbTileHandle;
  id: string;
}

export function compactSymbolGrid(opts: CompactSymbolChooserOptions, lib: SymbolGridLibrary): CompactSymbolChooserHandle {
  const filter: SymbolFilter = { sets: opts.sets, solidOnly: opts.solidOnly };
  const resolve = (id: string) => lib.byId(id)?.id ?? id;
  let value = resolve(opts.value);

  const captionId = uid('vl-icon-compact');
  const box = pickScroll('vl-icon-compact__grid', opts.rows);
  box.setAttribute('aria-labelledby', captionId);
  const near = nearView(box);
  const root = el('div', { className: 'vl-icon-compact' }) as unknown as CompactSymbolChooserHandle;

  /** Tiles in grid order, and by id. */
  const order: Tile[] = [];
  const tiles = new Map<string, Tile>();

  function tile(id: string, label: string, draw: () => Promise<SVGSVGElement>): Tile {
    const t = thumbTile({
      label,
      selected: id === value,
      className: 'vl-pick-scroll__item vl-icon-compact__tile',
      onClick: () => void pick(id),
    });
    t.tabIndex = -1;
    near.watch(t, () => {
      draw().then((svg) => t.replaceChildren(svg), () => {});
    });
    const made = { tile: t, id };
    tiles.set(id, made);
    return made;
  }

  // The app's own first, then its collection and the popular ones, all with no heading; then each
  // category under its name, without repeats.
  const parts: HTMLElement[] = [];
  const own = new Set((opts.own ?? []).map((o) => o.id));
  for (const o of opts.own ?? []) {
    const t = tile(o.id, o.label, async () => o.draw() as SVGSVGElement);
    order.push(t);
    parts.push(t.tile);
  }
  const add = (entries: SymbolEntry[]) => {
    for (const e of entries) {
      if (tiles.has(e.id)) continue;
      const t = tile(e.id, e.label, () => lib.drawing(e.id));
      order.push(t);
      parts.push(t.tile);
    }
  };
  if (opts.featured) add(lib.list(opts.featured, filter));
  add(lib.list('popular', filter));
  for (const cat of lib.categories) {
    if (cat.id === 'popular' || cat.id === 'all') continue;
    const fresh = lib.list(cat.id, filter).filter((e) => !tiles.has(e.id));
    if (!fresh.length) continue;
    parts.push(el('p', { className: 'vl-icon-compact__heading', text: cat.label, attrs: { 'aria-hidden': 'true' } }));
    add(fresh);
  }
  box.replaceChildren(...parts);

  /** A choice the grid does not hold (a pick from My icons, or a symbol in no category) takes
   *  the first place, after the app's own and ahead of Popular, until another one replaces it. */
  let extra: Tile | null = null;
  /** The pick from "All icons" the extra place shows, handed back again when it is clicked. */
  let held: SymbolChoice | null = null;
  function hold(choice: { id: string; label: string; draw: () => Promise<SVGSVGElement> }) {
    if (tiles.has(choice.id)) return;
    if (extra) {
      extra.tile.remove();
      tiles.delete(extra.id);
      order.splice(own.size, 1);
    }
    extra = tile(choice.id, choice.label, choice.draw);
    order.splice(own.size, 0, extra);
    box.insertBefore(extra.tile, box.children[own.size] ?? null);
  }

  /** The selection and the one tab stop, in place. */
  function mark() {
    const chosen = tiles.has(value) ? value : order[0]?.id;
    for (const [id, t] of tiles) {
      t.tile.setSelected(id === value);
      t.tile.tabIndex = id === chosen ? 0 : -1;
    }
  }

  let revealLater = false;
  function reveal() {
    const t = tiles.get(value);
    revealLater = !!t && !revealIn(box, t.tile);
  }
  onShown(box, () => {
    if (revealLater) reveal();
  });

  function show(id: string) {
    value = resolve(id);
    if (!tiles.has(value)) {
      const e = lib.byId(value);
      if (e) hold({ id: e.id, label: e.label, draw: () => lib.drawing(e.id) });
    }
    mark();
    reveal();
  }

  /** A tile of the grid chosen: marked at once, handed to the app with its shapes. */
  async function pick(id: string) {
    show(id);
    if (own.has(id)) return opts.onOwn?.(id);
    const e = lib.byId(id);
    try {
      if (!e) {
        if (held?.id === id) await opts.onChange(held);
        return;
      }
      const shapes = await lib.shapes(e.id);
      // A later pick has taken over while this one loaded.
      if (value !== e.id) return;
      await opts.onChange({ id: e.id, label: e.label, set: e.set, shapes, ...(e.char ? { char: e.char } : {}) });
    } catch {
      toast('Could not load this symbol.', { kind: 'error' });
    }
  }

  // One tab stop. Left and Right step through the grid; Up and Down go to the nearest tile in
  // the row above or below.
  box.addEventListener('keydown', (e) => {
    const key = (e as KeyboardEvent).key;
    const at = order.findIndex((t) => t.id === value);
    let next: Tile | undefined;
    if (key === 'ArrowLeft' || key === 'ArrowRight') next = order[at + (key === 'ArrowRight' ? 1 : -1)];
    else if (key === 'ArrowUp' || key === 'ArrowDown') next = across(at, key === 'ArrowDown');
    else return;
    e.preventDefault();
    if (!next || next.id === value) return;
    void pick(next.id);
    next.tile.focus();
  });

  /** The tile in the next row up or down closest under `order[at]`, from the layout. */
  function across(at: number, down: boolean): Tile | undefined {
    const from = order[at]?.tile;
    if (!from) return order[0];
    const step = down ? 1 : -1;
    let row: number | null = null;
    let best: Tile | undefined;
    for (let i = at + step; i >= 0 && i < order.length; i += step) {
      const t = order[i]!;
      if (t.tile.offsetTop === from.offsetTop) continue;
      if (row === null) row = t.tile.offsetTop;
      if (t.tile.offsetTop !== row) break;
      if (!best || Math.abs(t.tile.offsetLeft - from.offsetLeft) < Math.abs(best.tile.offsetLeft - from.offsetLeft)) best = t;
    }
    return best;
  }

  const all = button({
    label: opts.allLabel ?? 'All icons',
    icon: ICONS.search,
    emphasis: opts.allButton ?? 'tonal',
    onClick: () => {
      lib.open({
        ...filter,
        ...(opts.title ? { title: opts.title } : {}),
        ...(opts.featured ? { featured: opts.featured } : {}),
        anchor: all,
        onPick: (choice) => {
          held = choice;
          if (!tiles.has(choice.id)) {
            hold({
              id: choice.id,
              label: choice.label,
              draw: () => lib.drawing(choice.set === 'mine' ? choice.shapes : choice.id),
            });
          }
          show(choice.id);
          return opts.onChange(choice);
        },
      });
    },
  });

  root.append(pickSection(opts.caption ?? 'Icon', captionId, box, all));

  root.setValue = (id) => show(id);
  root.getValue = () => value;

  show(value);
  return root;
}
