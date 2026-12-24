import { outlinePath, resolveSymbolId, symbolById, symbolShapes } from '@vostok/symbols';
import { button, el, thumbGrid, thumbTile, ICONS, type ThumbTileHandle } from '@vostok/ui-kit';
import { openSymbolChooser } from '@vostok/ui-kit/symbols';
import { hasShape, shapeById, thumbOf } from './shapes';
import { SHAPE_ICON_PREFIX } from './state';

/*
  The symbols on the hook and the charm. An id is either one of this generator's own silhouettes
  ("shape:heart", the outlines the parts are made from) or a symbol of the shared library
  ("tabler:crown"); designs saved before the library had sets name a symbol without one ("crown").
*/

/** The silhouettes that read as a symbol at a few millimetres. */
const OWN = ['heart', 'star', 'diamond', 'skull'];
/** The library's symbols shown beside them; the rest are behind "More symbols". */
const FROM_LIBRARY = ['tabler:crown', 'material:bolt', 'tabler:moon', 'tabler:flame', 'tabler:cherry', 'tabler:ghost', 'tabler:puzzle', 'fluent:black-cat'];

const ownShape = (id: string) => (id.startsWith(SHAPE_ICON_PREFIX) ? id.slice(SHAPE_ICON_PREFIX.length) : null);

/** Whether the symbol can be drawn: '' is no symbol, which always can. */
export function symbolExists(id: string): boolean {
  const own = ownShape(id);
  return !id || (own === null ? !!symbolById(id) : hasShape(own));
}

/** A symbol's outline as the worker takes it: plain polygons of any size, Y up. */
export async function symbolContours(id: string): Promise<number[][][]> {
  if (!id || !symbolExists(id)) return [];
  const own = ownShape(id);
  if (own !== null) return [shapeById(own).ring.map(([x, y]) => [x * 100, y * 100])];
  return (await symbolShapes(id, 100)).flat();
}

/** The symbol as a tile's picture: a path in a 40 × 40 box, Y down. */
async function tilePath(id: string): Promise<string> {
  const own = ownShape(id);
  if (own !== null) return thumbOf(shapeById(own));
  const inBox = (await symbolShapes(id)).map((island) => island.map((ring) => ring.map(([x, y]): [number, number] => [20 + x * 32, y * 32 - 20])));
  return outlinePath(inBox);
}

const nameOf = (id: string) => {
  const own = ownShape(id);
  return own === null ? symbolById(id)?.label ?? id : shapeById(own).name;
};

/** Pick a symbol: a dozen as tiles, and the way to every one that prints as a single piece. */
export function symbolPicker(value: string, onPick: (id: string) => void): { root: HTMLElement; setValue(id: string): void } {
  let current = value;
  const slot = el('div');
  const picks = [...OWN.map((id) => SHAPE_ICON_PREFIX + id), ...FROM_LIBRARY];
  const tiles = new Map<string, ThumbTileHandle>();
  const pick = (id: string) => { setValue(id); onPick(id); };
  /** One name for a symbol: an old id and the library's own are the same tile. */
  const key = (id: string) => resolveSymbolId(id) ?? id;

  let drawing = 0;
  async function draw() {
    const turn = ++drawing;
    // One picked from the whole library gets a tile of its own, so the choice always shows, or takes
    // the place of the tile with its name (another set's drawing of the same thing).
    const twin = picks.findIndex((id) => nameOf(id) === nameOf(current));
    const ids = !current || !symbolExists(current) || picks.includes(key(current)) ? picks
      : twin >= 0 ? picks.map((id, i) => (i === twin ? current : id))
      : [current, ...picks];
    const paths = await Promise.all(ids.map((id) => tilePath(id).catch(() => null)));
    if (turn !== drawing) return;
    tiles.clear();
    ids.forEach((id, i) => {
      const svgPath = paths[i];
      if (svgPath) tiles.set(key(id), thumbTile({ svgPath, label: nameOf(id), selected: false, onClick: () => pick(id) }));
    });
    slot.replaceChildren(thumbGrid({ minPx: 44, tiles: [...tiles.values()] }));
    mark();
  }
  function mark() {
    for (const [id, tile] of tiles) tile.setSelected(id === key(current));
  }
  function setValue(id: string) {
    current = id;
    if (!id || tiles.has(key(id))) mark();
    else void draw();
  }

  const more = button({
    label: 'More symbols',
    icon: ICONS.grid,
    emphasis: 'secondary',
    block: true,
    onClick: () => openSymbolChooser({
      title: 'Choose a symbol',
      // Only the ones that print as one piece.
      solidOnly: true,
      first: OWN.map((id) => ({ id: SHAPE_ICON_PREFIX + id, label: shapeById(id).name, shapes: [[shapeById(id).ring]] })),
      anchor: more,
      onPick: ({ id }) => pick(id),
    }),
  });

  void draw();
  return { root: el('div', { className: 'kc-stack' }, [slot, more]), setValue };
}
