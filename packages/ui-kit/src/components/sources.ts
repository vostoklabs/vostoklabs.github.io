// Input-side patterns every generator repeats: pick a source, drop a file,
// pick a sample. Each one owns its markup so the styling and alignment are the
// same in every generator instead of being re-derived per app.
import { el } from '../dom';
import { svgEl, svgPathEl } from '../icons';
import { toast } from './toast';
import { collapsibleSection } from './section';

/** A host's file picker, run from a press: `dropZone`'s and `uploadCta`'s `pick`. */
type Pick = (browse: () => void) => Promise<File | null>;

/** Run `pick` now, inside the press, so a dialog it opens still counts as the person's own doing;
 *  a throw or a rejection is said in a toast rather than lost, and a plain value (a caller in
 *  JavaScript) is taken as it is. */
function runPick(pick: Pick, browse: () => void, onFile: (file: File) => void): void {
  new Promise<File | null>((resolve) => resolve(pick(browse))).then(
    (file) => {
      if (file) onFile(file);
    },
    (err: unknown) => toast(err instanceof Error && err.message ? `Could not open a file: ${err.message}` : 'Could not open a file.', { kind: 'error' }),
  );
}

// ---------------------------------------------------------------- sources --

export interface SourceOption<T extends string = string> {
  value: T;
  label: string;
  /** Inline SVG markup, e.g. `ICONS.upload`. Optional. */
  icon?: string;
}

export interface SourceCardsOptions<T extends string = string> {
  options: SourceOption<T>[];
  /** Which card starts active. Omit for none. */
  value?: T;
  onChange: (value: T) => void;
  /**
   * `'row'` (default): each card's icon beside its label, right for the three or so sources at
   * the top of an input panel. `'tiles'`: small tiles, the icon over a centred label that may
   * take two lines and is never hyphenated: for a picker with more sources than a row has room
   * for (Fold-Up Box's eight box styles), where a 70 px card clipped its label ("Maile") or
   * broke it mid-word ("Tuck car-ton").
   */
  layout?: 'row' | 'tiles';
}

export interface SourceCards<T extends string = string> {
  root: HTMLElement;
  /** Reflect a choice made elsewhere. Does not fire `onChange`. */
  setValue(value: T | null): void;
}

/** The row of "Image / SVG / Text" cards at the top of an input panel, or with `layout: 'tiles'`
 *  a grid of small tiles for a longer list. */
export function sourceCards<T extends string = string>(opts: SourceCardsOptions<T>): SourceCards<T> {
  const buttons = new Map<T, HTMLButtonElement>();
  const className = opts.layout === 'tiles' ? 'vl-source-grid vl-source-grid--tiles' : 'vl-source-grid';
  const root = el('div', { className, attrs: { role: 'group' } });

  for (const o of opts.options) {
    const card = el('button', {
      className: 'vl-source-card',
      attrs: { type: 'button', 'aria-pressed': 'false' },
      on: { click: () => { setValue(o.value); opts.onChange(o.value); } },
    }) as HTMLButtonElement;
    if (o.icon) card.append(el('span', { className: 'vl-source-card__icon' }, [svgEl(o.icon)]));
    card.append(el('span', { className: 'vl-source-card__label', text: o.label }));
    buttons.set(o.value, card);
    root.append(card);
  }

  function setValue(value: T | null) {
    for (const [v, b] of buttons) {
      const on = v === value;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    }
  }
  if (opts.value !== undefined) setValue(opts.value);

  return { root, setValue };
}

// --------------------------------------------------------------- dropzone --

export interface DropZoneOptions {
  /** Big line, e.g. "Drop an image". */
  title: string;
  /** Second line, e.g. "or click to browse". */
  text?: string;
  /** Small print, e.g. "PNG, JPG or SVG". */
  note?: string;
  /** `accept` for the hidden file input, e.g. `'image/*'`. */
  accept?: string;
  multiple?: boolean;
  /** Inline SVG for the big icon; defaults to an upload arrow. */
  icon?: string;
  onFiles: (files: File[]) => void;
  /**
   * A file picker of the host's own, opened instead of the browser's file dialog when the zone
   * is clicked or activated from the keyboard. The file it gives goes to `onFiles`; null (the
   * person backed out) does nothing. It is handed `browse`, which opens the browser's dialog,
   * for when there is no host: `pick: (browse) => chooseFile(host, { kind: 'image' }, browse)`.
   */
  pick?: Pick;
  /**
   * Leave a drop to the page's own drop handler, one on the window that sorts every dropped
   * file by its type, instead of taking it: the zone still shows it is a target, and `onFiles`
   * gets only what a click picks. Default false: the zone takes the drop and stops it there.
   */
  bubble?: boolean;
}

const UPLOAD_ICON =
  '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ' +
  'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v13"/></svg>';

/** Click-or-drag file target. Handles the drag styling and the hidden input. */
export function dropZone(opts: DropZoneOptions): HTMLElement {
  const input = el('input', {
    attrs: { type: 'file', ...(opts.accept ? { accept: opts.accept } : {}), ...(opts.multiple ? { multiple: '' } : {}) },
  }) as HTMLInputElement;

  const root = el('div', {
    className: 'vl-drop',
    attrs: { role: 'button', tabindex: '0' },
  });
  root.append(el('div', { className: 'vl-drop__icon' }, [svgEl(opts.icon ?? UPLOAD_ICON)]));
  root.append(el('div', { className: 'vl-drop__title', text: opts.title }));
  if (opts.text) root.append(el('div', { className: 'vl-drop__text', text: opts.text }));
  if (opts.note) root.append(el('span', { className: 'vl-drop__note', text: opts.note }));
  root.append(input);

  const emit = (files: FileList | null) => {
    const list = files ? [...files] : [];
    if (list.length) opts.onFiles(opts.multiple ? list : list.slice(0, 1));
  };

  const browse = () => input.click();
  const open = () => {
    if (!opts.pick) return browse();
    runPick(opts.pick, browse, (file) => opts.onFiles([file]));
  };

  // The hidden input's own click (from `browse`) bubbles back up here: it is not a second press.
  root.addEventListener('click', (e) => {
    if (e.target !== input) open();
  });
  root.addEventListener('keydown', (e) => {
    const k = (e as KeyboardEvent).key;
    if (k === 'Enter' || k === ' ') {
      e.preventDefault();
      // A key held down repeats; it is still one press.
      if (!(e as KeyboardEvent).repeat) open();
    }
  });
  input.addEventListener('change', () => {
    emit(input.value ? input.files : null);
    // Reset so picking the same file twice in a row still fires.
    input.value = '';
  });
  // dragover must be cancelled or the browser navigates to the dropped file.
  root.addEventListener('dragover', (e) => {
    e.preventDefault();
    root.classList.add('is-over');
  });
  root.addEventListener('dragleave', () => root.classList.remove('is-over'));
  root.addEventListener('drop', (e) => {
    e.preventDefault();
    root.classList.remove('is-over');
    // `bubble`: the page's own handler takes the drop, and sorts it by type.
    if (opts.bubble) return;
    /* Stop here. A zone that has taken a drop owns it: `onFiles` is required, so there is
       never a caller waiting for the event further up. Without this the clicker's window-level
       drop handler (its catch-all for files dropped anywhere on the page) ALSO received a logo
       dropped on the Seller tools' zone and imported it as the main design, so one drop opened
       two import wizards — the second of them replacing the user's artwork with their logo. */
    e.stopPropagation();
    emit((e as DragEvent).dataTransfer?.files ?? null);
  });

  return root;
}

export interface UploadCtaOptions {
  label: string;
  accept?: string;
  multiple?: boolean;
  icon?: string;
  onFiles: (files: File[]) => void;
  /** A file picker of the host's own, opened instead of the browser's dialog, as `dropZone`'s:
   *  the file it gives goes to `onFiles`, null does nothing, and it is handed `browse`. */
  pick?: Pick;
}

/** The slim "replace this file" row shown once something is already loaded. */
export function uploadCta(opts: UploadCtaOptions): HTMLElement {
  const input = el('input', {
    attrs: { type: 'file', ...(opts.accept ? { accept: opts.accept } : {}), ...(opts.multiple ? { multiple: '' } : {}) },
  }) as HTMLInputElement;
  const root = el('label', { className: 'vl-upload-cta' });
  if (opts.icon) root.append(svgEl(opts.icon));
  root.append(el('span', { text: opts.label }), input);
  input.addEventListener('change', () => {
    if (input.files?.length) opts.onFiles([...input.files]);
    input.value = '';
  });
  const pick = opts.pick;
  if (pick) {
    // A press on the label would open the input's dialog; the host's picker opens instead. The
    // `browse` it is handed clicks the input, whose own click is let through to the dialog.
    root.addEventListener('click', (e) => {
      if (e.target === input) return;
      e.preventDefault();
      runPick(pick, () => input.click(), (file) => opts.onFiles([file]));
    });
  }
  return root;
}

// ---------------------------------------------------------------- samples --

export interface SampleItem {
  /** Thumbnail URL — an import, a data URI, anything an <img> takes. Empty: the tile shows its
   *  name over an empty frame until `setPicture` brings the picture (one still being made). */
  src: string;
  label: string;
  /** Passed back on pick; use it to load the full-size asset. */
  id?: string;
}

export interface SampleGridOptions {
  /** Optional heading above the grid, e.g. "Or try a sample". */
  heading?: string;
  items: SampleItem[];
  onPick: (item: SampleItem, index: number) => void;
  /** One row that scrolls sideways, so the tiles' height never changes. Default: a grid. */
  row?: boolean;
  /**
   * Fold the grid under its heading, starting open or closed. Absent: the heading is plain
   * text and the grid is always shown, as before. Needs a `heading` (a fold needs a name to
   * click); without one it is ignored. A folded grid opens by itself when `setSelected` names
   * one of its tiles, so the loaded sample is never hidden in a closed group.
   */
  fold?: 'open' | 'closed';
  /**
   * The pictures are renders on a clear ground (a 3D model shot on a transparent background), so
   * they sit straight on the tile's own colour, in either theme. Default false: each picture gets
   * the light backing that line art needs, as before.
   */
  bare?: boolean;
  /** Smallest tile width before the grid drops a column, in px, as `thumbGrid`'s. Default 70. */
  minPx?: number;
}

export type SampleGridHandle = HTMLDivElement & {
  /** Mark one tile (by its `SampleItem.id`) as the loaded one, or clear the mark with null.
   *  Only items given an `id` can be marked — a grid whose items have none simply has nothing
   *  for this to select, the same opt-in `thumbTile()` uses for `aria-pressed`. */
  setSelected(id: string | null): void;
  /** Put a picture on a tile (by its `SampleItem.id`) once it is made: the names show at once and
   *  nothing waits on the slowest picture. */
  setPicture(id: string, src: string): void;
};

export interface ThumbTileOptions {
  /** Thumbnail URL — an import, a data URI, a blob URL. Omit when `svgPath` is given. */
  src?: string;
  /**
   * An SVG path `d` in a 40x40 box, drawn INSTEAD of an image.
   *
   * A path rather than a data-URI image, for the same reason the symbol picker's tiles are:
   * it inherits `currentColor`, so a generated silhouette follows the theme instead of being
   * a fixed-colour bitmap that goes invisible in dark mode. The clicker's base shapes have no
   * image files at all — they are ring generators — so `src` cannot express them.
   */
  svgPath?: string;
  /**
   * Rendered INSTEAD of an image: a tile whose thumbnail is TYPE.
   *
   * A font picker is the case this exists for, and it is the third one in the product — the
   * keychain's, the magnet generator's, and now the fold-up box's logo. All three want the
   * same thing and none of them could ask for it: a grid of font NAMES tells you nothing
   * about what your own word will look like, so each hand-rolled a `<div>` of text with a
   * click listener, which is not focusable and announces as nothing.
   *
   * `fontFamily` is the face to draw it in — pass `fontFamilyFor(id)` from `@vostok/fonts`.
   * Set through the CSSOM rather than a `style` attribute, which a strict CSP can forbid.
   */
  text?: string;
  fontFamily?: string;
  /** The tile's whole accessible name; also its tooltip. */
  label: string;
  /** Renders as the current choice, and reports it as `aria-pressed`. */
  selected?: boolean;
  /** Extra class for placement or app-specific sizing. Never a restyle. */
  className?: string;
  onClick?: (tile: ThumbTileHandle) => void;
}

export type ThumbTileHandle = HTMLButtonElement & {
  setSelected(on: boolean): void;
  /** Swap the previewed text. A font picker re-renders every tile as the user types, and
   *  rebuilding the grid instead would take the focus ring with it. */
  setText(text: string): void;
};

/**
 * One focusable image tile.
 *
 * `sampleGrid` above builds a fixed handful of these from a list. A gallery cannot: the clicker
 * renders ~1,500 Lucide icons, adds uploaded SVGs one at a time, and filters them as you type,
 * so it needs the tile without the grid around it. Lacking one, it hand-rolled a `<div class=
 * "icon">` with a click listener — which is not focusable, announces as nothing, and does not
 * respond to Enter or Space. About fifteen hundred of them, and they were the only route to the
 * icon library.
 *
 * Lazy loading here, unlike `sampleGrid`: a gallery is long and most of it is below the fold.
 */
export function thumbTile(opts: ThumbTileOptions): ThumbTileHandle {
  const btn = el('button', {
    className: `vl-thumb${opts.className ? ` ${opts.className}` : ''}`,
    attrs: { type: 'button', title: opts.label, 'aria-label': opts.label },
  }) as ThumbTileHandle;
  // `aria-pressed` ONLY when the caller is using selection. Setting it unconditionally would
  // turn every tile into a toggle button as far as a screen reader is concerned — including
  // the clicker's 1,500-icon gallery, where each tile inserts a symbol and none of them are
  // "pressed". A tile that reports a state it does not have is worse than one that reports
  // nothing.
  if (opts.selected !== undefined) btn.setAttribute('aria-pressed', String(opts.selected));
  let textNode: HTMLElement | null = null;
  if (opts.svgPath) btn.append(svgPathEl(opts.svgPath));
  else if (opts.src) {
    btn.append(el('img', { attrs: { src: opts.src, alt: '', decoding: 'async', loading: 'lazy' } }));
  } else if (opts.text !== undefined) {
    textNode = el('span', { className: 'vl-thumb__text', text: opts.text });
    if (opts.fontFamily) textNode.style.fontFamily = opts.fontFamily;
    btn.append(textNode);
  }
  // `aria-pressed` is both the announcement and what the stylesheet keys the chosen look off,
  // so the two cannot disagree — the same arrangement `chip()` uses.
  btn.setSelected = (on) => btn.setAttribute('aria-pressed', String(on));
  btn.setText = (text) => {
    if (textNode) textNode.textContent = text;
  };
  if (opts.onClick) btn.addEventListener('click', () => opts.onClick!(btn));
  return btn;
}

export interface ThumbGridOptions {
  /** Optional heading above the grid. */
  heading?: string;
  tiles: HTMLElement[];
  /** Smallest tile width before the grid drops a column, in px. Default 64. */
  minPx?: number;
  /**
   * Tile shape, as `aspect-ratio`. Default 1 — square, which is right for a picture and
   * wrong for a word: a font tile showing "Hello" in a square box is mostly empty box.
   * `'auto'` lets the content set the height.
   */
  aspect?: number | 'auto';
  /**
   * Show at most this many rows; the rest scroll inside the grid, half of the next row showing so
   * it reads as more. For a long gallery in a side panel (a hundred symbols), where the rows under
   * it must stay in reach. Measured from the tiles as drawn, so it follows the panel's width.
   * Default: every row, as before.
   */
  rows?: number;
}

/**
 * A grid of `thumbTile`s.
 *
 * `.vl-thumb` carries the button reset and the focus ring and nothing else, on purpose —
 * a 1,500-item icon gallery and a six-item sample row want different sizes. That left the
 * GRID to every caller, and by the third one (the clicker's icon gallery, its shape
 * editor's rail, and now its base-shape picker) the three had drifted into three different
 * column counts, paddings and hover treatments for the same picture-in-a-box.
 *
 * So the grid is here and the size is a number, not a class: `minPx` moves the column
 * count without anybody writing a new rule. The tile look — square, bordered, filled on
 * hover — comes with it, scoped to children of the grid so the bare `thumbTile` callers
 * that predate this are untouched.
 */
export function thumbGrid(opts: ThumbGridOptions): HTMLElement {
  const wrap = el('div');
  if (opts.heading) wrap.append(el('span', { className: 'vl-samples__heading', text: opts.heading }));
  const grid = el('div', { className: 'vl-thumb-grid' }, opts.tiles);
  if (opts.minPx) grid.style.setProperty('--thumb-min', `${opts.minPx}px`);
  if (opts.aspect !== undefined) grid.style.setProperty('--thumb-aspect', String(opts.aspect));
  if (opts.rows) {
    grid.classList.add('vl-thumb-grid--rows');
    const rows = opts.rows;
    // The cap follows a tile's drawn height, which follows the panel's width. Until it is
    // measured (or where nothing measures, a tab in the background) every row shows.
    const fit = () => {
      const first = grid.firstElementChild as HTMLElement | null;
      const h = first?.getBoundingClientRect().height ?? 0;
      if (!h) return;
      const gap = parseFloat(getComputedStyle(grid).rowGap) || 0;
      grid.style.maxHeight = `${Math.round(rows * (h + gap) + h / 2)}px`;
    };
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(grid);
  }
  wrap.append(grid);
  return wrap;
}

/** Square sample thumbnails. Returns a fragment holder, heading included. */
export function sampleGrid(opts: SampleGridOptions): SampleGridHandle {
  const wrap = el('div') as SampleGridHandle;
  const folds = !!opts.fold && !!opts.heading;
  if (opts.heading && !folds) wrap.append(el('span', { className: 'vl-samples__heading', text: opts.heading }));
  const grid = el('div', {
    className: ['vl-samples', opts.row && 'vl-samples--row', opts.bare && 'vl-samples--bare'].filter(Boolean).join(' '),
  });
  if (opts.minPx) grid.style.setProperty('--sample-min', `${opts.minPx}px`);
  // Keyed by id rather than index: items across several grids (one per pack, plus the
  // bundled-sample grid) share nothing but their ids, and `setSelected` is called once with
  // whatever is loaded — each grid has to work out on its own whether that is one of its tiles.
  const byId = new Map<string, HTMLElement>();
  /** Each tile's picture, or the empty frame that holds its place. */
  const frameById = new Map<string, { item: SampleItem; at: HTMLElement }>();
  // Not lazy: a sample grid is a handful of small thumbnails sitting at the
  // top of a panel, and lazy ones stay blank until the panel is scrolled.
  const picture = (item: SampleItem, src: string) => el('img', { attrs: { src, alt: item.label, decoding: 'async' } });
  opts.items.forEach((item, i) => {
    const btn = el('button', {
      className: 'vl-sample',
      attrs: {
        type: 'button',
        title: item.label,
        // `aria-pressed` ONLY when the item carries an id — see `thumbTile`'s own version of
        // this guard. An id-less tile has no state `setSelected` could ever put it in, so
        // announcing "not pressed" forever would be reporting a fact that does not apply.
        ...(item.id !== undefined ? { 'aria-pressed': 'false' } : {}),
      },
      on: { click: () => opts.onPick(item, i) },
    });
    // A picture still being made: an empty frame of the picture's own size, so the tile is the
    // same size before and after. Never an <img> without a `src`: a browser draws that as a
    // broken picture beside its alt text, in a box the size of the text.
    const at = item.src ? picture(item, item.src) : el('span', { className: 'vl-sample__blank', attrs: { 'aria-hidden': 'true' } });
    btn.append(at, el('span', { text: item.label }));
    grid.append(btn);
    if (item.id !== undefined) {
      byId.set(item.id, btn);
      frameById.set(item.id, { item, at });
    }
  });
  const fold = folds
    ? collapsibleSection({ title: opts.heading!, body: [grid], open: opts.fold === 'open' })
    : null;
  wrap.append(fold ?? grid);
  // Opens the fold only when the loaded id CHANGES to one of this grid's tiles: a customer who
  // folds the group holding their picture keeps it folded while they work.
  let lastId: string | null = null;
  wrap.setSelected = (id) => {
    for (const [itemId, btn] of byId) btn.setAttribute('aria-pressed', String(itemId === id));
    if (fold && id !== lastId && id !== null && byId.has(id)) fold.open = true;
    lastId = id;
  };
  wrap.setPicture = (id, src) => {
    const frame = frameById.get(id);
    if (!frame) return;
    if (frame.at.tagName === 'IMG') return void frame.at.setAttribute('src', src);
    const img = picture(frame.item, src);
    frame.at.replaceWith(img);
    frame.at = img;
  };
  return wrap;
}

