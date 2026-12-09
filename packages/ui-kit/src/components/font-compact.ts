import { el, uid } from '../dom';
import { ICONS } from '../icons';
import { button } from './button';
import { dialog } from './dialog';
import { fontPicker, type FontPickerFont } from './font-picker';
import { nearView, onShown, pickScroll, pickSection, revealIn } from './pick-scroll';
import { thumbTile, uploadCta, type ThumbTileHandle } from './sources';
import { toast } from './toast';

/*
  The font block for a narrow panel: one scroll box of fixed height holding every face as a row,
  the customer's own text drawn in that face with the face's name small at the row's end. The
  curated faces come first, then the rest of the library, so every face is a scroll away. On the
  caption's line, "All fonts" opens the library with its search and categories; under the box,
  "Use your own font" takes a file.

  A separate block rather than an option on `fontChooser`, so the apps already using that one
  keep exactly what they have. It reuses the library dialog's picker (`fontPicker`) as it is.

  The box is `rows` rows tall plus half a row (pick-scroll.css), whatever the value. A row sets
  its face only when it first comes near the visible part of the box, so the browser fetches a
  font file for the rows about to be seen and not for the whole library at once.
*/

export interface CompactFontChooserOptions {
  /** The whole library: every face is a row. */
  fonts: FontPickerFont[];
  /** The faces listed first, in order; the rest of the library follows them. */
  curated: string[];
  value: string;
  /** What every row shows: the customer's text, often shortened. */
  sample: string;
  /** The text the missing-glyph check reads, when it is not the sample. Default: the sample. */
  checkText?: string;
  onChange(id: string): void;
  /** Flags a face that lacks a glyph for `checkText` (or the sample). Marked, never hidden. */
  supports?: (font: FontPickerFont, text: string) => boolean;
  /** Shows "Use your own font". Returns the fonts the file brought, or those and the names of any
   *  that would not load. Throw, or return none, for a file that is not a font. */
  onImport?: (file: File) => Promise<FontPickerFont[] | { fonts: FontPickerFont[]; failed?: string[] }>;
  /** Default ".ttf,.otf,.woff,.zip". */
  importAccept?: string;
  /** The heading over the list. Default "Font". */
  caption?: string;
  /** The heading over the curated faces in the library dialog. Default "Popular". */
  featuredLabel?: string;
  /** Whole rows visible in the box; half of the next one shows under them. Default 5. */
  rows?: number;
  /** How "All fonts" looks: `'tonal'` makes it a clear accent button. Default `'ghost'`. */
  allButton?: 'ghost' | 'tonal';
}

export type CompactFontChooserHandle = HTMLElement & {
  /** Show a font chosen elsewhere (Load project, undo), scrolled into view. Fires `onChange`
   *  only with `notify`. */
  setValue(id: string, notify?: boolean): void;
  getValue(): string;
  /** The customer's text changed: every row shows `sample`; the marks follow `checkText`. */
  setSample(sample: string, checkText?: string): void;
};

interface Row {
  tile: ThumbTileHandle;
  font: FontPickerFont;
  /** The face's name at the row's end; the warning mark goes in front of it. */
  name: HTMLElement;
}

export function compactFontChooser(opts: CompactFontChooserOptions): CompactFontChooserHandle {
  let fonts = [...opts.fonts];
  let curated = [...opts.curated];
  let value = opts.value;
  let sample = opts.sample || 'Aa';
  let checkText = opts.checkText;

  const captionId = uid('vl-font-compact');
  const box = pickScroll('vl-font-compact__list', opts.rows);
  box.setAttribute('aria-labelledby', captionId);
  const near = nearView(box);
  const root = el('div', { className: 'vl-font-compact' }) as unknown as CompactFontChooserHandle;

  /** Rows in list order, and by font id. */
  let order: Row[] = [];
  const rows = new Map<string, Row>();

  /** The curated faces that exist, then the rest of the library in its own order. */
  function listOrder(): FontPickerFont[] {
    const byId = new Map(fonts.map((f) => [f.id, f]));
    const first = curated.map((id) => byId.get(id)).filter((f): f is FontPickerFont => !!f);
    const seen = new Set(first.map((f) => f.id));
    return [...first, ...fonts.filter((f) => !seen.has(f.id))];
  }

  function row(font: FontPickerFont): Row {
    const tile = thumbTile({
      text: sample,
      label: font.label,
      selected: font.id === value,
      className: 'vl-pick-scroll__item vl-font-compact__row',
      onClick: () => choose(font.id, true),
    });
    tile.tabIndex = -1;
    const name = el('span', { className: 'vl-font-compact__name', text: font.label, attrs: { 'aria-hidden': 'true' } });
    tile.append(name);
    // The face is set when the row comes near the visible part, which is when its file loads.
    const text = tile.querySelector<HTMLElement>('.vl-thumb__text');
    near.watch(tile, () => {
      if (text) text.style.fontFamily = font.family;
    });
    return { tile, font, name };
  }

  function build() {
    near.reset();
    rows.clear();
    order = listOrder().map((f) => {
      const r = row(f);
      rows.set(f.id, r);
      return r;
    });
    box.replaceChildren(...order.map((r) => r.tile));
    mark();
  }

  /** The selection, the one tab stop and the missing-glyph marks, in place. */
  function mark() {
    const chosen = rows.has(value) ? value : order[0]?.font.id;
    for (const [id, { tile, font, name: nameEl }] of rows) {
      tile.setSelected(id === value);
      tile.tabIndex = id === chosen ? 0 : -1;
      const ok = opts.supports ? opts.supports(font, checkText ?? sample) : true;
      const warn = tile.querySelector('.vl-font-compact__warn');
      if (!ok && !warn) {
        tile.insertBefore(el('span', { className: 'vl-font-compact__warn', text: '⚠', attrs: { 'aria-hidden': 'true' } }), nameEl);
      } else if (ok && warn) warn.remove();
      const name = ok ? font.label : `${font.label} (characters missing)`;
      tile.title = name;
      tile.setAttribute('aria-label', name);
    }
  }

  /** Bring the chosen row into the box. A box with no height yet asks again when it is shown. */
  let revealLater = false;
  function reveal() {
    const r = rows.get(value);
    revealLater = !!r && !revealIn(box, r.tile);
  }
  onShown(box, () => {
    if (revealLater) reveal();
  });

  function choose(id: string, notify: boolean) {
    value = id;
    mark();
    reveal();
    if (notify) opts.onChange(id);
  }

  // One tab stop: Up and Down move the choice along the list.
  box.addEventListener('keydown', (e) => {
    const key = (e as KeyboardEvent).key;
    if (key !== 'ArrowUp' && key !== 'ArrowDown') return;
    e.preventDefault();
    const at = order.findIndex((r) => r.font.id === value);
    const next = order[Math.max(0, Math.min(order.length - 1, at + (key === 'ArrowDown' ? 1 : -1)))];
    if (!next || next.font.id === value) return;
    choose(next.font.id, true);
    next.tile.focus();
  });

  const accept = opts.importAccept ?? '.ttf,.otf,.woff,.zip';
  const all = button({ label: 'All fonts', icon: ICONS.search, emphasis: opts.allButton ?? 'ghost', onClick: openLibrary });
  root.append(pickSection(opts.caption ?? 'Font', captionId, box, all));
  if (opts.onImport) {
    const input = el('input', { attrs: { type: 'file', accept, hidden: '' } }) as HTMLInputElement;
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      input.value = '';
      if (file) void importFile(file, () => {});
    });
    root.append(
      el('div', { className: 'vl-pick-scroll__actions' }, [
        button({ label: 'Use your own font', icon: ICONS.upload, emphasis: 'ghost', onClick: () => input.click() }),
        input,
      ]),
    );
  }

  /** The whole library, with the import under it. Picking a face closes it. */
  function openLibrary() {
    let handle: { close(): void } | null = null;
    const picker = fontPicker({
      fonts,
      value,
      sample,
      layout: 'cards',
      featured: curated,
      ...(opts.featuredLabel ? { featuredLabel: opts.featuredLabel } : {}),
      ...(opts.supports ? { supports: (f: FontPickerFont, shown: string) => opts.supports!(f, checkText ?? shown) } : {}),
      onChange: (id) => {
        handle?.close();
        choose(id, true);
      },
    });
    const parts: HTMLElement[] = [picker];
    if (opts.onImport) {
      parts.push(
        uploadCta({
          label: 'Use your own font (.ttf, .otf, .woff, .zip)',
          accept,
          onFiles: ([file]) => {
            if (file) void importFile(file, () => handle?.close());
          },
        }),
      );
    }
    handle = dialog({
      title: 'Choose a font',
      content: el('div', { className: 'vl-font-compact__library' }, parts),
      wide: true,
      actions: [{ label: 'Close' }],
    });
    picker.querySelector<HTMLInputElement>('input')?.focus();
  }

  async function importFile(file: File, done: () => void) {
    try {
      const result = await opts.onImport!(file);
      const added = Array.isArray(result) ? result : result.fonts;
      const failed = Array.isArray(result) ? [] : (result.failed ?? []);
      if (failed.length) toast(`Could not read ${failed.join(', ')}.`, { kind: 'warn' });
      if (!added.length) {
        if (!failed.length) toast(`No font found in ${file.name}.`, { kind: 'error' });
        return;
      }
      const ids = new Set(added.map((f) => f.id));
      fonts = [...added, ...fonts.filter((f) => !ids.has(f.id))];
      // The customer's own faces lead the list and the library's featured faces.
      curated = [...added.map((f) => f.id), ...curated.filter((id) => !ids.has(id))];
      done();
      value = added[added.length - 1]!.id;
      build();
      reveal();
      opts.onChange(value);
      toast(added.length === 1 ? `Imported ${added[0]!.label}` : `Imported ${added.length} fonts`, { kind: 'ok' });
    } catch (err) {
      toast(`Could not read ${file.name}: ${(err as Error).message}`, { kind: 'error' });
    }
  }

  root.setValue = (id, notify = false) => choose(id, notify);
  root.getValue = () => value;
  root.setSample = (text, check) => {
    sample = text || 'Aa';
    checkText = check;
    for (const { tile } of order) tile.setText(sample);
    mark();
  };

  build();
  reveal();
  return root;
}
