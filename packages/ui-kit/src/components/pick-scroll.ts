import { el } from '../dom';

/*
  The scroll box the compact choosers share (pick-scroll.css): the font list and the icon grid.
  Internal to the kit: each chooser is the block, this is the part they have in common.

  - `pickScroll()` builds the box, `rows` whole rows tall plus half a row.
  - `pickSection()` puts the caption and the chooser's "All ..." button on one line over the box,
    so every compact chooser reads the same way: what it is on the left, the way to the whole
    library on the right.
  - `nearView()` runs a callback once for each item when it first comes near the visible part of
    the box, so a font file or a drawing is fetched only for what is about to be seen.
  - `revealIn()` scrolls the box, and only the box, until an item is inside it. `scrollIntoView`
    would scroll every scrolling ancestor too, the panel and the page with them.
*/

/** The box. `rows` is the number of whole rows shown; half of the next one peeks under them. */
export function pickScroll(className: string, rows: number | undefined): HTMLElement {
  const box = el('div', { className: `vl-pick-scroll ${className}`, attrs: { role: 'group' } });
  if (rows !== undefined && Number.isFinite(rows) && rows >= 1) box.style.setProperty('--pick-rows', String(Math.round(rows)));
  return box;
}

/**
 * The heading line and the box under it. The caption gets `captionId`, which the box's
 * `aria-labelledby` names; `action` (a kit button, "All fonts" and the like) sits at the line's
 * right end. The line and the box are one grid item, so the block's own gap goes between this
 * pair and whatever follows the box.
 */
export function pickSection(caption: string, captionId: string, box: HTMLElement, action?: HTMLElement): HTMLElement {
  const head = el('div', { className: 'vl-pick-scroll__head' }, [
    el('p', { className: 'vl-label', text: caption, attrs: { id: captionId } }),
    ...(action ? [action] : []),
  ]);
  return el('div', { className: 'vl-pick-scroll__section' }, [head, box]);
}

export interface NearView {
  /** Run `fn` once, the first time `item` comes within a few rows of the visible part. */
  watch(item: HTMLElement, fn: () => void): void;
  /** Forget every item not yet seen (the list is being rebuilt). */
  reset(): void;
}

/** Items near the visible part of `box`. Without IntersectionObserver every item counts as near. */
export function nearView(box: HTMLElement): NearView {
  const pending = new Map<Element, () => void>();
  const IO = (globalThis as { IntersectionObserver?: typeof IntersectionObserver }).IntersectionObserver;
  const observer = IO
    ? new IO(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const fn = pending.get(entry.target);
            pending.delete(entry.target);
            observer!.unobserve(entry.target);
            fn?.();
          }
        },
        // About five rows above and below what shows: a flick of the wheel lands on loaded rows.
        { root: box, rootMargin: '200px 0px' },
      )
    : null;
  return {
    watch(item, fn) {
      if (!observer) return fn();
      pending.set(item, fn);
      observer.observe(item);
    },
    reset() {
      observer?.disconnect();
      pending.clear();
    },
  };
}

/**
 * Scroll `box` until `item` is inside it, by the least distance, keeping the box's own inset
 * at the edge it stops at. A box that is not laid out (hidden, or not yet in the page) has no
 * height: it reports false and the caller asks again once it has one.
 */
export function revealIn(box: HTMLElement, item: HTMLElement): boolean {
  const view = box.clientHeight || 0;
  if (!view) return false;
  const inset = (box.firstElementChild as HTMLElement | null)?.offsetTop || 0;
  const top = item.offsetTop || 0;
  const bottom = top + (item.offsetHeight || 0);
  if (top - inset < box.scrollTop) box.scrollTop = Math.max(0, top - inset);
  else if (bottom + inset > box.scrollTop + view) box.scrollTop = bottom + inset - view;
  return true;
}

/** Call `fn` whenever `box` goes from no height to a height: shown after being hidden. */
export function onShown(box: HTMLElement, fn: () => void): void {
  const RO = (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
  if (!RO) return;
  let had = false;
  new RO(() => {
    const has = (box.clientHeight || 0) > 0;
    if (has && !had) fn();
    had = has;
  }).observe(box);
}
