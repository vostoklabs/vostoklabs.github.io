// The "All patterns" window (@vostok/patterns/ui): every pattern as a large picture tile, a
// search on top and the categories down the left, opened as a dropdown under the button that
// asked for it. It is the kit's library window (`openSymbolLibrary`, the one "All icons" opens),
// handed the patterns and asked for large tiles, so the two windows behave as one; one click
// picks and closes.
//
// Categories: the caller's popular picks first, then one per family of procedural pattern, then
// the tile library. The kit window draws at most its first 120 entries of a category, and the
// tile library holds more than that, so a tile past the first 120 is reached by the search,
// which matches any part of a pattern's name.
//
// A tile is a cheap placeholder until it comes near the visible part of the window; only then
// is its picture painted, by the same painter as the chooser's tiles, so opening the window does
// not paint (or load the geometry for) hundreds of pictures at once.
import { el, openSymbolLibrary, type SymbolLibraryEntry, type SymbolLibraryHandle } from '@vostok/ui-kit';
import { FAMILY_LABELS, PATTERNS, type PatternFamily } from '../index';
import { TILE_INDEX, paintPattern, patternTitle, tileMeta } from './gallery';
import './chooser.css';

export interface PatternLibraryOptions {
  /** The pattern chosen now; the window opens on the category that holds it. */
  value: string;
  /** Called once, with the id of the pattern clicked. The window has closed by then. */
  onPick(id: string): void;
  /** The button that opened it: on a wide screen the window drops down under it. */
  anchor?: HTMLElement;
  /** Patterns shown first, in order, as the "Popular" category. */
  curated?: readonly string[];
  /** The window's title. Default "Choose a pattern". */
  title?: string;
}

const POPULAR = 'popular';
const LIBRARY = 'library';

/** A procedural pattern or a listed library tile: something a tile can be drawn for. */
const known = (id: string): boolean => PATTERNS.some((p) => p.id === id && p.family !== 'library') || tileMeta(id) !== undefined;

/** The category a pattern lives in: its family, or the tile library. */
function familyOf(id: string): string | undefined {
  if (tileMeta(id)) return LIBRARY;
  return PATTERNS.find((p) => p.id === id)?.family;
}

/** The categories, in order, with the ids each one lists. Empty ones are left out. */
export function patternLibraryCategories(curated: readonly string[] = []): { id: string; label: string; ids: string[] }[] {
  const out: { id: string; label: string; ids: string[] }[] = [];
  const popular = [...new Set(curated)].filter(known);
  if (popular.length) out.push({ id: POPULAR, label: 'Popular', ids: popular });
  for (const family of Object.keys(FAMILY_LABELS) as PatternFamily[]) {
    if (family === 'library') continue;
    const ids = PATTERNS.filter((p) => p.family === family).map((p) => p.id);
    if (ids.length) out.push({ id: family, label: FAMILY_LABELS[family], ids });
  }
  const tiles = TILE_INDEX.filter((t) => !t.hidden).map((t) => t.id);
  if (tiles.length) out.push({ id: LIBRARY, label: FAMILY_LABELS.library, ids: tiles });
  return out;
}

/** Every pattern whose name holds `query`, ignoring case, each once, in category order. */
export function searchPatterns(query: string, curated: readonly string[] = []): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const seen = new Set<string>();
  for (const c of patternLibraryCategories(curated)) for (const id of c.ids) if (!seen.has(id) && patternTitle(id).toLowerCase().includes(q)) seen.add(id);
  return [...seen];
}

/** Open the "All patterns" window. */
export function openPatternLibrary(opts: PatternLibraryOptions): SymbolLibraryHandle {
  const categories = patternLibraryCategories(opts.curated);
  const byId = new Map(categories.map((c) => [c.id, c.ids] as const));
  const entry = (id: string): SymbolLibraryEntry => ({ id, label: patternTitle(id) });
  const home = byId.get(POPULAR)?.includes(opts.value) ? POPULAR : familyOf(opts.value);

  // Paint a tile when it comes within a few rows of the visible part. Without an observer (an
  // old engine) every tile is painted at once, which is slower but still correct.
  const unpainted = new Map<Element, string>();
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
          { rootMargin: '200px 0px' },
        )
      : null;

  return openSymbolLibrary({
    title: opts.title ?? 'Choose a pattern',
    categories: categories.map(({ id, label }) => ({ id, label })),
    ...(home && byId.has(home) ? { initialCategory: home } : {}),
    list: (category) => (byId.get(category) ?? []).map(entry),
    search: (query) => searchPatterns(query, opts.curated).map(entry),
    renderTile: (e) => {
      const art = el('span', { className: 'vp-chooser__art' });
      unpainted.set(art, e.id);
      if (observer) observer.observe(art);
      else paint(art);
      return art;
    },
    onPick: (e) => {
      observer?.disconnect();
      unpainted.clear();
      opts.onPick(e.id);
    },
    ...(opts.anchor ? { anchor: opts.anchor } : {}),
    // A pattern is chosen by how it looks: large tiles, the picture filling each.
    tiles: 'large',
    labels: {
      region: 'Patterns',
      categories: 'Pattern categories',
      search: 'Search patterns',
      placeholder: 'Try hexagon, waves, stars…',
      one: 'pattern',
      many: 'patterns',
    },
  });
}
