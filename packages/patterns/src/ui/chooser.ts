// The pattern chooser (@vostok/patterns/ui): every pattern the gallery offers, as picture tiles
// in one scroll box in the settings panel. One press changes the pattern; scrolling is the whole
// of browsing. With `allowNone` a "None" tile leads, so no pattern is a choice like any other
// and the app needs no on/off switch beside it. With `library`, an "All patterns" button on a
// heading line over the box opens the pattern library window (library.ts) for searching.
//
// The box is a fixed number of rows plus half of the next, so the cut-off row at its foot says
// there is more below. Several hundred tiles go in as cheap placeholders; a tile's picture is
// painted only when it scrolls near the visible part of the box, so opening the panel costs
// nothing and the tile library's geometry loads only when a library tile first comes into view.
//
// Beside `patternRow`, not instead of it: that one shows the chosen pattern as one large card,
// this one shows the choices. The tiles are the kit's thumb grid and the pictures are drawn by
// the gallery's own painter, so a tile here and a card in the gallery are the same picture.
import { ICONS, button, el, pickSection, svgEl, thumbGrid, thumbTile, type ThumbTileHandle } from '@vostok/ui-kit';
import { PATTERNS } from '../index';
import { TILE_INDEX, paintPattern, patternTitle, tileMeta } from './gallery';
import { openPatternLibrary } from './library';
import './chooser.css';

/** The value that stands for no pattern, when the chooser offers it. */
export const NO_PATTERN = 'none';

export interface PatternChooserOptions {
  /** The pattern shown as chosen: `pm-<slug>`, a procedural id, or `NO_PATTERN`. */
  value: string;
  /** The patterns listed first, in order; every other pattern follows them. */
  curated: readonly string[];
  /** Called with the pattern picked: an id, or `NO_PATTERN`. */
  onChange(id: string): void;
  /** A "None" tile first. Default false. */
  allowNone?: boolean;
  /** Accepted for compatibility; the chooser no longer offers "Surprise me". */
  onSurprise?: (values: Record<string, number>) => void;
  /** Accepted for compatibility; the chooser no longer offers "Surprise me". */
  seed?: () => number;
  /** Accepted for compatibility; the chooser shows no laser notes. */
  laserNotes?: boolean;
  /** How many whole rows of tiles the box shows; half of one more peeks in below. Default 3. */
  rows?: number;
  /** A heading line over the box with this caption, which then names the box for a screen
   *  reader. Default "Pattern" when `library` is given; with neither, there is no heading. */
  caption?: string;
  /** An "All patterns" button at the heading line's right end, opening the pattern library
   *  window (`openPatternLibrary`) under it. `curated` is its "Popular" category, default the
   *  chooser's own `curated`; `title` is the window's title. */
  library?: { label?: string; title?: string; curated?: readonly string[] };
  /** How "All patterns" looks: `'tonal'` makes it a clear accent button. Default `'ghost'`. */
  allButton?: 'ghost' | 'tonal';
}

export type PatternChooserHandle = HTMLElement & {
  /** Show a pattern chosen elsewhere (Load, Reset), scrolled into view. Never calls `onChange`. */
  setValue(id: string): void;
  getValue(): string;
};

/** A pattern id the chooser can draw: a procedural pattern or a library tile. */
const known = (id: string): boolean => PATTERNS.some((p) => p.id === id) || tileMeta(id) !== undefined;

/**
 * The tiles in order: "None" (when allowed), the curated ids, then every procedural pattern and
 * every library tile the gallery lists, each once. A chosen pattern the lists leave out (a
 * hidden tile a saved design still names) goes straight after the curated ones, so the choice is
 * always in the box.
 */
export function chooserIds(curated: readonly string[], allowNone: boolean, current: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (id: string) => {
    if (id === NO_PATTERN || seen.has(id)) return;
    seen.add(id);
    out.push(id);
  };
  for (const id of curated) add(id);
  if (current !== NO_PATTERN && known(current)) add(current);
  for (const p of PATTERNS) if (p.family !== 'library') add(p.id);
  for (const t of TILE_INDEX) if (!t.hidden) add(t.id);
  return allowNone ? [NO_PATTERN, ...out] : out;
}

let captions = 0;

/**
 * The box alone, or, with `caption` or `library`, the box under a heading line: the caption on
 * the left and "All patterns" on the right, the same line the kit's compact font and icon
 * choosers put over their boxes (the kit's `pickSection`).
 */
function heading(box: HTMLElement, opts: PatternChooserOptions, value: () => string, choose: (id: string) => void): HTMLElement {
  if (opts.caption === undefined && !opts.library) return box;
  const captionId = `vp-chooser-caption-${++captions}`;
  box.removeAttribute('aria-label');
  box.setAttribute('aria-labelledby', captionId);
  const library = opts.library;
  let all: HTMLElement | undefined;
  if (library) {
    const open = button({
      label: library.label ?? 'All patterns',
      icon: ICONS.search,
      emphasis: opts.allButton ?? 'ghost',
      onClick: () =>
        openPatternLibrary({
          value: value(),
          anchor: open,
          curated: library.curated ?? opts.curated,
          ...(library.title ? { title: library.title } : {}),
          onPick: choose,
        }),
    });
    all = open;
  }
  return pickSection(opts.caption ?? 'Pattern', captionId, box, all);
}

export function patternChooser(opts: PatternChooserOptions): PatternChooserHandle {
  let current = opts.value;
  const tiles = new Map<string, ThumbTileHandle>();
  /** Tiles waiting for their picture, by the art element the observer reports. */
  const unpainted = new Map<Element, string>();

  function tile(id: string): ThumbTileHandle {
    const none = id === NO_PATTERN;
    const name = none ? 'None' : patternTitle(id);
    const art = el('span', { className: `vp-chooser__art${none ? ' vp-chooser__art--none' : ''}` });
    if (none) art.append(svgEl(ICONS.ban));
    else unpainted.set(art, id);
    const node = thumbTile({ label: name, selected: id === current, className: 'vp-chooser__tile', onClick: () => pick(id) });
    // The picture is the whole tile: a pattern is chosen by its look. Its name is the tile's
    // tooltip and what a screen reader says (the kit tile's `label`).
    node.append(art);
    tiles.set(id, node);
    return node;
  }

  const ids = chooserIds(opts.curated, opts.allowNone === true, current);
  const box = thumbGrid({ tiles: ids.map(tile), minPx: 60, aspect: 'auto' });
  box.classList.add('vp-chooser__box');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Patterns');
  const rows = Math.max(1, Math.round(opts.rows ?? 3));
  box.style.setProperty('--vp-chooser-rows', String(rows));

  // Paint a tile when it comes within half a box of the visible part. Without an observer
  // (an old engine) every tile is painted at once, which is slower but still correct.
  const paint = (art: Element) => {
    const id = unpainted.get(art);
    if (id === undefined) return;
    unpainted.delete(art);
    paintPattern(art as HTMLElement, id);
  };
  const observer =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(
          (entries) => {
            for (const e of entries) {
              if (!e.isIntersecting) continue;
              observer!.unobserve(e.target);
              paint(e.target);
            }
          },
          { root: box, rootMargin: '50% 0px' },
        )
      : null;
  for (const art of [...unpainted.keys()]) {
    if (observer) observer.observe(art);
    else paint(art);
  }

  /* Scroll the box, never the page, so the chosen tile is in view. A box that is not laid out
     yet (its tab is closed) has no geometry to scroll by; it is revealed when it gets a size. */
  let revealPending = true;
  function reveal() {
    const node = tiles.get(current);
    if (!node) return;
    if (box.clientHeight === 0) {
      revealPending = true;
      return;
    }
    revealPending = false;
    const top = node.offsetTop;
    const bottom = top + node.offsetHeight;
    if (top < box.scrollTop || bottom > box.scrollTop + box.clientHeight) {
      box.scrollTop = Math.max(0, top - (box.clientHeight - node.offsetHeight) / 2);
    }
  }
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => {
      if (revealPending) reveal();
    }).observe(box);
  }

  function select(id: string) {
    tiles.get(current)?.setSelected(false);
    current = id;
    let node = tiles.get(id);
    if (!node && known(id)) {
      // A pattern the list left out: it joins straight after the curated ones.
      node = tile(id);
      const after = opts.curated.length + (opts.allowNone ? 1 : 0);
      const grid = box.firstElementChild!;
      grid.insertBefore(node, grid.children[after] ?? null);
      const art = node.querySelector('.vp-chooser__art');
      if (art) {
        if (observer) observer.observe(art);
        else paint(art);
      }
    }
    node?.setSelected(true);
  }

  function pick(id: string) {
    select(id);
    opts.onChange(id);
  }

  const section = heading(box, opts, () => current, (id) => {
    pick(id);
    reveal();
  });
  return Object.assign(el('div', { className: 'vp-chooser' }, [section]), {
    setValue(id: string) {
      select(id);
      reveal();
    },
    getValue: () => current,
  });
}
