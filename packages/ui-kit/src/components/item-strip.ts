import { el } from '../dom';
import { ICONS, svgEl } from '../icons';
import { bareIconButton } from './elements';
import { openMenu } from './menu';
import { thumbTile, type ThumbTileHandle } from './sources';

/* A row of small square tiles, one per item a design is made of (a text, an icon, a picture on a
   lid), the picked one ringed in the accent, each with a remove cross, and a dashed plus tile at
   the end that opens a menu of things to add.

   Not `pictureStrip`: its tiles show an image address, it keeps the last item, and its add tile is
   one action. Here a tile shows any small node the app draws (an svg, an img, a glyph), every item
   can go, the last one too, and the plus offers a choice. The row wraps onto a second line rather
   than scrolling sideways, so every item stays in sight.

   Each tile and its cross are siblings in a cell: a button inside a button is not allowed.
   `setItems` keeps every cell whose id is still there and only swaps what changed, so an app can
   repaint the pictures on every edit without the focus or the selection ring jumping. */

export interface ItemStripItem {
  id: string;
  /** The tooltip and the tile's accessible name. */
  label: string;
  /** What the tile shows: any small node (an svg, an img, a text glyph). */
  picture: Node;
}

export interface ItemStripChoice {
  id: string;
  label: string;
  /** Raw SVG string from `ICONS`. */
  icon?: string;
  /** With `add.layout: 'cards'`: one short line under the label, saying what it adds. */
  description?: string;
}

export interface ItemStripOptions {
  /** The strip's accessible name. */
  label: string;
  items: ItemStripItem[];
  selected: string | null;
  onSelect: (id: string) => void;
  /** Offered on every item, the last one too. */
  onRemove: (id: string) => void;
  /** The plus tile and the menu it opens. No `add`, no plus tile.
   *
   *  `layout: 'cards'`: no plus tile; every choice is a card of its own under the row (its icon,
   *  its name and its `description`), with `label` as their heading, so what can be added is in
   *  sight rather than behind a plus. `root` is then a block holding the row and the cards; the
   *  row hides while there is nothing in it. Default `'menu'`: the strip as it always was. */
  add?: { label: string; choices: ItemStripChoice[]; onAdd: (choiceId: string) => void; layout?: 'menu' | 'cards' };
  /** The plus tile (or the cards) hides at this many items. */
  max?: number;
}

export interface ItemStripHandle {
  root: HTMLElement;
  setItems(items: ItemStripItem[], selected: string | null): void;
  setSelected(id: string | null): void;
}

interface Cell {
  cell: HTMLElement;
  tile: ThumbTileHandle;
  remove: HTMLButtonElement;
  label: string;
  picture: Node;
}

export function itemStrip(opts: ItemStripOptions): ItemStripHandle {
  const row = el('div', { className: 'vl-item-strip', attrs: { role: 'group', 'aria-label': opts.label } });
  const cells = new Map<string, Cell>();
  let selected: string | null = null;
  const cardsLayout = opts.add?.layout === 'cards';

  const addTile = opts.add && !cardsLayout
    ? thumbTile({
        label: opts.add.label,
        className: 'vl-item-strip__add',
        onClick: (tile) => {
          const add = opts.add!;
          openMenu({
            anchor: tile,
            entries: add.choices.map((c) => ({
              label: c.label,
              ...(c.icon ? { icon: c.icon } : {}),
              onSelect: () => add.onAdd(c.id),
            })),
          });
        },
      })
    : null;
  if (addTile) {
    addTile.append(svgEl(ICONS.plus));
    addTile.setAttribute('aria-haspopup', 'menu');
  }
  const addCell = addTile ? el('div', { className: 'vl-item-strip__cell' }, [addTile]) : null;

  // The cards: one button per choice, under a heading, in place of the plus tile.
  const cards =
    opts.add && cardsLayout
      ? el('div', { className: 'vl-item-strip__choices', attrs: { role: 'group', 'aria-label': opts.add.label } }, [
          el('p', { className: 'vl-label', text: opts.add.label }),
          el(
            'div',
            { className: 'vl-item-strip__choice-grid' },
            opts.add.choices.map((c) => {
              const card = el('button', {
                className: 'vl-item-strip__choice',
                attrs: { type: 'button', title: c.description ? `${c.label}: ${c.description}` : c.label },
                on: { click: () => opts.add!.onAdd(c.id) },
              });
              const mark = el('span', { className: 'vl-item-strip__choice-icon', attrs: { 'aria-hidden': 'true' } }, [svgEl(c.icon ?? ICONS.plus)]);
              const words = el('span', { className: 'vl-item-strip__choice-text' }, [
                el('span', { className: 'vl-item-strip__choice-label', text: c.label }),
                ...(c.description ? [el('span', { className: 'vl-item-strip__choice-desc', text: c.description })] : []),
              ]);
              card.append(mark, words);
              return card;
            }),
          ),
        ])
      : null;
  const root = cards ? el('div', { className: 'vl-item-strip-block' }, [row, cards]) : row;

  const makeCell = (item: ItemStripItem): Cell => {
    const tile = thumbTile({
      label: item.label,
      selected: false,
      className: 'vl-item-strip__tile',
      onClick: () => opts.onSelect(item.id),
    });
    tile.append(item.picture);
    const remove = bareIconButton({
      icon: ICONS.close,
      label: `Remove ${item.label}`,
      className: 'vl-item-strip__remove',
      onClick: () => opts.onRemove(item.id),
    });
    const cell = el('div', { className: 'vl-item-strip__cell' }, [tile, remove]);
    return { cell, tile, remove, label: item.label, picture: item.picture };
  };

  /** Bring one cell up to date in place: its name, its picture. */
  const update = (c: Cell, item: ItemStripItem) => {
    if (c.label !== item.label) {
      c.label = item.label;
      c.tile.setAttribute('aria-label', item.label);
      c.tile.setAttribute('title', item.label);
      c.remove.setAttribute('aria-label', `Remove ${item.label}`);
      c.remove.setAttribute('title', `Remove ${item.label}`);
    }
    if (c.picture !== item.picture) {
      c.picture = item.picture;
      c.tile.replaceChildren(item.picture);
    }
  };

  const paintSelected = () => {
    for (const [id, c] of cells) {
      const on = id === selected;
      c.tile.setSelected(on);
      c.cell.toggleAttribute('data-selected', on);
    }
  };

  const sync = (next: ItemStripItem[]) => {
    const active = document.activeElement as Node | null;
    let lostFocus = false;
    const keep = new Set(next.map((i) => i.id));
    for (const [id, c] of cells) {
      if (keep.has(id)) continue;
      if (active && c.cell.contains(active)) lostFocus = true;
      c.cell.remove();
      cells.delete(id);
    }
    const wanted: HTMLElement[] = next.map((item) => {
      let c = cells.get(item.id);
      if (c) update(c, item);
      else cells.set(item.id, (c = makeCell(item)));
      return c.cell;
    });
    if (addCell && (opts.max === undefined || next.length < opts.max)) wanted.push(addCell);
    else addCell?.remove();
    if (cards) {
      cards.hidden = opts.max !== undefined && next.length >= opts.max;
      row.hidden = next.length === 0;
    }
    // Move only the cells out of place: moving the focused one would take the focus with it.
    wanted.forEach((cell, i) => {
      const here = row.children[i] ?? null;
      if (here !== cell) row.insertBefore(cell, here);
    });
    paintSelected();
    // The cross that was pressed is gone with its item; the focus goes to the strip, not the page.
    if (lostFocus) (cells.get(selected ?? '')?.tile ?? cells.values().next().value?.tile ?? addTile ?? cards?.querySelector('button'))?.focus();
  };

  selected = opts.selected;
  sync(opts.items);

  return {
    root,
    setItems(next, nextSelected) {
      selected = nextSelected;
      sync(next);
    },
    setSelected(id) {
      selected = id;
      paintSelected();
    },
  };
}
