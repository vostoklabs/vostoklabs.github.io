import { el } from '../dom';
import { ICONS, svgEl } from '../icons';
import { bareIconButton } from './elements';
import type { ItemStripChoice, ItemStripHandle, ItemStripItem, ItemStripOptions } from './item-strip';
import { openMenu } from './menu';
import { thumbTile, type ThumbTileHandle } from './sources';

/* Compact item strip (`compactItemStrip()`): a denser companion to `itemStrip()` built for
   multi-item right panels where 4–6 items, add cards, text input and a font picker need to fit
   comfortably without pushing the picker off-screen. Keeps the same structure and look at a
   tighter tile and card scale, without altering `itemStrip()` for other apps. */

export type {
  ItemStripChoice as CompactItemStripChoice,
  ItemStripHandle as CompactItemStripHandle,
  ItemStripItem as CompactItemStripItem,
  ItemStripOptions as CompactItemStripOptions,
};

interface Cell {
  cell: HTMLElement;
  tile: ThumbTileHandle;
  remove: HTMLButtonElement;
  label: string;
  picture: Node;
}

export function compactItemStrip(opts: ItemStripOptions): ItemStripHandle {
  const row = el('div', { className: 'vl-cstrip', attrs: { role: 'group', 'aria-label': opts.label } });
  const cells = new Map<string, Cell>();
  let selected: string | null = null;
  const cardsLayout = opts.add?.layout === 'cards';

  const addTile = opts.add && !cardsLayout
    ? thumbTile({
        label: opts.add.label,
        className: 'vl-cstrip__add',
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
  const addCell = addTile ? el('div', { className: 'vl-cstrip__cell' }, [addTile]) : null;

  const cards =
    opts.add && cardsLayout
      ? el('div', { className: 'vl-cstrip__choices', attrs: { role: 'group', 'aria-label': opts.add.label } }, [
          el('p', { className: 'vl-label', text: opts.add.label }),
          el(
            'div',
            { className: 'vl-cstrip__choice-grid' },
            opts.add.choices.map((c) => {
              const card = el('button', {
                className: 'vl-cstrip__choice',
                attrs: { type: 'button', title: c.description ? `${c.label}: ${c.description}` : c.label },
                on: { click: () => opts.add!.onAdd(c.id) },
              });
              const mark = el('span', { className: 'vl-cstrip__choice-icon', attrs: { 'aria-hidden': 'true' } }, [svgEl(c.icon ?? ICONS.plus)]);
              const words = el('span', { className: 'vl-cstrip__choice-text' }, [
                el('span', { className: 'vl-cstrip__choice-label', text: c.label }),
                ...(c.description ? [el('span', { className: 'vl-cstrip__choice-desc', text: c.description })] : []),
              ]);
              card.append(mark, words);
              return card;
            }),
          ),
        ])
      : null;
  const root = cards ? el('div', { className: 'vl-cstrip-block' }, [row, cards]) : row;

  const makeCell = (item: ItemStripItem): Cell => {
    const tile = thumbTile({
      label: item.label,
      selected: false,
      className: 'vl-cstrip__tile',
      onClick: () => opts.onSelect(item.id),
    });
    tile.append(item.picture);
    const remove = bareIconButton({
      icon: ICONS.close,
      label: `Remove ${item.label}`,
      className: 'vl-cstrip__remove',
      onClick: () => opts.onRemove(item.id),
    });
    const cell = el('div', { className: 'vl-cstrip__cell' }, [tile, remove]);
    return { cell, tile, remove, label: item.label, picture: item.picture };
  };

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
    wanted.forEach((cell, i) => {
      const here = row.children[i] ?? null;
      if (here !== cell) row.insertBefore(cell, here);
    });
    paintSelected();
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
