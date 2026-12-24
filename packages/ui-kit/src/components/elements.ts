import { el, uid } from '../dom';
import { ICONS, svgEl } from '../icons';
import { helpTip, isSyncing, withAccess } from './controls';

/* The primitives the kit was missing, as components.

   Styling lives in `elements.css`. These functions exist for the reason every other
   one in this kit does: a class ladder with no factory behind it is something every call
   site has to remember, and the catalogue has already proved it will not. */

/* ---------------- Chip ---------------- */

export interface ChipOptions {
  label: string;
  /** Renders pressed. A chip is a toggle, not a button. */
  pressed?: boolean;
  disabled?: boolean;
  /** Raw SVG string from `ICONS`, shown before the label. */
  icon?: string;
  className?: string;
  /** Fired with the NEW pressed state. Omit for a static tag. */
  onToggle?: (pressed: boolean) => void;
  /**
   * The label in the middle of the chip, for a chip stretched wider than its label: a cell of a
   * grid of chips, such as a map of a box's sides. Default false: the label starts at the left,
   * which is the same thing for a chip only as wide as its label.
   */
  centered?: boolean;
  /**
   * A number after the label, in a quieter weight: how many things the chip stands for ("Numbers
   * 10"). Default: none, and the chip is built exactly as before.
   */
  count?: number | string;
}

export type ChipHandle = HTMLButtonElement & {
  setPressed(pressed: boolean): void;
  /** Change the number after the label, add one, or take it away with `null`. */
  setCount(count: number | string | null): void;
};

/** A small filter/tag toggle. Reports state through `aria-pressed`, which is also what the
 *  stylesheet keys the filled look off — so the two cannot disagree. */
export function chip(opts: ChipOptions): ChipHandle {
  const node = el('button', {
    className: `vl-chip${opts.centered ? ' vl-chip--centered' : ''}${opts.className ? ` ${opts.className}` : ''}`,
    attrs: { type: 'button', 'aria-pressed': String(opts.pressed ?? false) },
  }) as ChipHandle;

  if (opts.icon) node.append(svgEl(opts.icon));
  node.append(document.createTextNode(opts.label));
  if (opts.disabled) node.disabled = true;

  let countNode: HTMLElement | null = null;
  node.setCount = (count) => {
    if (count == null || count === '') {
      countNode?.remove();
      countNode = null;
      return;
    }
    if (!countNode) {
      countNode = el('span', { className: 'vl-chip__count' });
      node.append(countNode);
    }
    countNode.textContent = String(count);
  };
  if (opts.count != null) node.setCount(opts.count);

  node.setPressed = (pressed) => node.setAttribute('aria-pressed', String(pressed));
  if (opts.onToggle) {
    node.addEventListener('click', () => {
      const next = node.getAttribute('aria-pressed') !== 'true';
      node.setPressed(next);
      opts.onToggle!(next);
    });
  }
  return node;
}

/* ---------------- Empty state ---------------- */

export interface EmptyStateOptions {
  title: string;
  /** One sentence on what to do about it. */
  body?: string;
  /** Raw SVG string from `ICONS`. */
  icon?: string;
  /** A call to action — pass a `button()`. */
  action?: HTMLElement;
}

/** The "nothing here yet" panel. Always says what to do next, never just "no results". */
export function emptyState(opts: EmptyStateOptions): HTMLElement {
  const children: (Node | string)[] = [];
  if (opts.icon) {
    const icon = svgEl(opts.icon);
    icon.classList.add('vl-empty__icon');
    children.push(icon);
  }
  children.push(el('h3', { className: 'vl-empty__title', text: opts.title }));
  if (opts.body) children.push(el('p', { className: 'vl-empty__body', text: opts.body }));
  if (opts.action) children.push(opts.action);
  return el('div', { className: 'vl-empty' }, children);
}

/* ---------------- Progress ---------------- */

export interface ProgressOptions {
  /** 0–1. Omit for the indeterminate travelling sliver. */
  value?: number;
  /** Accessible name, e.g. 'Carving keycaps'. */
  label?: string;
}

export type ProgressHandle = HTMLElement & {
  /** 0–1, or `null` to go back to indeterminate. */
  setValue(value: number | null): void;
};

/**
 * A determinate or indeterminate progress bar.
 *
 * Indeterminate is the honest default for work whose length is unknown — a bar parked at a
 * guessed percentage is worse than one that admits it does not know.
 */
export function progressBar(opts: ProgressOptions = {}): ProgressHandle {
  const fill = el('div', { className: 'vl-progress__fill' });
  const root = el('div', {
    className: 'vl-progress',
    attrs: {
      role: 'progressbar',
      'aria-valuemin': '0',
      'aria-valuemax': '1',
      ...(opts.label ? { 'aria-label': opts.label } : {}),
    },
  }, [fill]) as unknown as ProgressHandle;

  root.setValue = (value) => {
    if (value === null) {
      root.classList.add('vl-progress--indeterminate');
      fill.style.width = '';
      root.removeAttribute('aria-valuenow');
      return;
    }
    const clamped = Math.max(0, Math.min(1, value));
    root.classList.remove('vl-progress--indeterminate');
    fill.style.width = `${clamped * 100}%`;
    root.setAttribute('aria-valuenow', String(clamped));
  };
  root.setValue(opts.value ?? null);
  return root;
}

/* ---------------- Skeleton ---------------- */

/** A loading placeholder. Give it the size of the thing it stands in for. */
export function skeleton(opts: { width?: string; height?: string; className?: string } = {}): HTMLElement {
  const node = el('div', { className: `vl-skeleton${opts.className ? ` ${opts.className}` : ''}` });
  if (opts.width) node.style.width = opts.width;
  node.style.height = opts.height ?? '1em';
  node.setAttribute('aria-hidden', 'true');
  return node;
}

/** A thin wordless line across a settings panel: the few settings most people change above it,
 *  the rest under it. */
export function divider(): HTMLElement {
  return el('hr', { className: 'vl-divider', attrs: { 'aria-hidden': 'true' } });
}

/* ---------------- Checkbox ---------------- */

export interface CheckboxOptions {
  label: string;
  checked?: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
}

export type CheckboxHandle = HTMLElement & {
  setValue(checked: boolean, notify?: boolean): void;
  readonly checked: boolean;
};

/**
 * A checkbox, which is not the same control as `toggleSwitch()`.
 *
 * A switch means "this setting is on now"; a checkbox means "include this when I commit".
 * Generators need both, and picking the wrong one is how a form ends up feeling like it
 * already applied something it has not.
 *
 * Wraps the native input rather than replacing it, so keyboard, form semantics and the
 * platform's own accessibility all still work; the visible box is a sibling span.
 */
export function checkbox(opts: CheckboxOptions): CheckboxHandle {
  const input = el('input', { attrs: { type: 'checkbox' } }) as HTMLInputElement;
  input.checked = opts.checked ?? false;
  input.disabled = opts.disabled ?? false;
  input.addEventListener('change', () => opts.onChange?.(input.checked));

  const tick = svgEl(
    '<svg class="vl-check__tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
  );
  const box = el('span', { className: 'vl-check' }, [tick]);

  const row = el('label', { className: 'vl-check-row' }, [
    input,
    box,
    el('span', { className: 'vl-check-label', text: opts.label }),
  ]) as unknown as CheckboxHandle;

  Object.defineProperty(row, 'checked', { get: () => input.checked });
  row.setValue = (checked, notify = false) => {
    input.checked = checked;
    if (notify) opts.onChange?.(checked);
  };
  return row;
}

/* ---------------- Textarea field ---------------- */

export interface TextareaFieldOptions {
  label: string;
  value?: string;
  placeholder?: string;
  rows?: number;
  disabled?: boolean;
  onInput?: (value: string) => void;
  /** Optional "?" tooltip shown next to the label. */
  help?: string;
  /** Hard cap on characters, enforced by the browser. */
  maxLength?: number;
  /**
   * A word or a name rather than a list: drops the 140 px floor to something a two-line
   * legend fits in, and stops the drag handle widening it out of a sidebar column.
   *
   * The default stays tall because the first caller was a list people keep adding to, and
   * changing that default now would resize every one of those.
   */
  compact?: boolean;
  /**
   * Off by default. Text destined to be carved is a legend, not prose — a browser
   * "correcting" a deliberately odd name has no way to know better, and the red underline
   * under someone's own surname reads as an error the app is reporting.
   */
  spellcheck?: boolean;
}

export type TextareaHandle = HTMLElement & {
  setValue(value: string, notify?: boolean): void;
  /** What the field holds: with `setDisabled`, the `ValueRow` pair, so a multi-line field sits in
   *  an app's controls map and `syncControls` shows it like every other control. */
  getValue(): string;
  setDisabled(disabled: boolean): void;
  /** Says something else above the field (one field that means different things in different
   *  modes of an app), keeping its "?" help. */
  setLabel(text: string): void;
  readonly value: string;
  /** The element itself, for the callers that measure or focus it. */
  readonly field: HTMLTextAreaElement;
};

/** A labelled multi-line field, sharing `.vl-field` with `selectField()`. */
export function textareaField(opts: TextareaFieldOptions): TextareaHandle {
  const area = el('textarea', {
    className: opts.compact ? 'vl-textarea--compact' : '',
    attrs: {
      rows: String(opts.rows ?? 3),
      autocomplete: 'off',
      spellcheck: String(opts.spellcheck ?? false),
      ...(opts.placeholder ? { placeholder: opts.placeholder } : {}),
      ...(opts.maxLength ? { maxlength: String(opts.maxLength) } : {}),
    },
  }) as HTMLTextAreaElement;
  area.value = opts.value ?? '';
  area.disabled = opts.disabled ?? false;
  area.addEventListener('input', () => opts.onInput?.(area.value));

  const label = el('label', { text: opts.label });
  const areaTip = opts.help ? helpTip(opts.help) : null;
  if (areaTip) label.append(areaTip);
  const id = uid('vl-ta');
  area.id = id;
  label.setAttribute('for', id);

  const root = el('div', { className: 'vl-field' }, [label, area]) as unknown as TextareaHandle;
  Object.defineProperty(root, 'value', { get: () => area.value });
  Object.defineProperty(root, 'field', { get: () => area });
  root.setValue = (value, notify = false) => {
    area.value = value;
    if (notify) opts.onInput?.(value);
  };
  root.getValue = () => area.value;
  root.setDisabled = (disabled) => {
    root.setAttribute('aria-disabled', String(disabled));
    area.disabled = disabled;
  };
  root.setLabel = (text) => {
    label.textContent = text;
    if (areaTip) label.append(areaTip);
  };
  return root;
}

/* ---------------- List row ---------------- */

export interface ListRowOptions {
  /** The row's main text. Truncates with an ellipsis rather than wrapping. */
  label: string;
  /** Optional image URL for the leading thumbnail. */
  thumb?: string;
  /** Optional trailing detail — a date, a size, a count. */
  meta?: string;
  /** Renders as the current selection (`data-active`). */
  active?: boolean;
  disabled?: boolean;
  /** Layout-only extra classes. */
  className?: string;
  onClick?: () => void;
}

export type ListRowHandle = HTMLButtonElement & { setActive(active: boolean): void };

/**
 * A full-width list row: thumbnail, label, trailing meta.
 *
 * Deliberately not a `button()` variant. A row is left-aligned, square-cornered and lays out
 * flexed children; it is not a step on the emphasis ladder, which is why forcing one into a
 * button always looked wrong — and why four apps grew their own (`mg-project-row`,
 * `nk-project-row`, `mg-fb__row`, `nk-fb__row`) instead of reaching for one.
 *
 * Still a real `<button>`, so keyboard and focus come free. Append extra children to the
 * returned node if a row needs more than these three slots.
 */
export function listRow(opts: ListRowOptions): ListRowHandle {
  const node = el('button', {
    className: `vl-list-row${opts.className ? ` ${opts.className}` : ''}`,
    attrs: { type: 'button' },
  }) as ListRowHandle;

  if (opts.thumb) {
    const img = el('img', { className: 'vl-list-row__thumb', attrs: { src: opts.thumb, alt: '' } });
    node.append(img);
  }
  node.append(el('span', { className: 'vl-list-row__label', text: opts.label }));
  if (opts.meta) node.append(el('span', { className: 'vl-list-row__meta', text: opts.meta }));

  if (opts.active) node.setAttribute('data-active', '');
  if (opts.disabled) node.disabled = true;
  if (opts.onClick) node.addEventListener('click', () => opts.onClick!());

  node.setActive = (active) => {
    if (active) node.setAttribute('data-active', '');
    else node.removeAttribute('data-active');
  };
  return node;
}

/* ---------------- Bare icon button ---------------- */

export interface BareIconButtonOptions {
  /** Raw SVG string from `ICONS`. */
  icon: string;
  /** Required — the button has no text, so this is its whole accessible name. */
  label: string;
  disabled?: boolean;
  className?: string;
  onClick?: () => void;
}

/**
 * A quiet, borderless icon button — a close X, a clear-the-field cross, a stepper arrow.
 *
 * Distinct from `iconButton()`, which is a real bordered button on the emphasis ladder. This
 * one is invisible until the cursor reaches it, which is what stops a toolbar of them
 * reading as clutter.
 */
export function bareIconButton(opts: BareIconButtonOptions): HTMLButtonElement {
  const node = el('button', {
    className: `vl-icon-btn${opts.className ? ` ${opts.className}` : ''}`,
    attrs: { type: 'button', 'aria-label': opts.label, title: opts.label },
  });
  node.append(svgEl(opts.icon));
  if (opts.disabled) node.disabled = true;
  if (opts.onClick) node.addEventListener('click', () => opts.onClick!());
  return node;
}

/* ---------------- Text field ---------------- */

export interface TextFieldOptions {
  label: string;
  value?: string;
  placeholder?: string;
  /** `search` renders the platform's clear affordance. Default `text`. */
  type?: 'text' | 'search';
  /** The longest text it takes, in characters. Typing stops there, and a longer value set from
   *  code (a project, a share link) is cut to it, so `syncControls()` hands the cut text back to
   *  the state. Default: no limit. */
  maxLength?: number;
  disabled?: boolean;
  /** Native tooltip / longer explanation. */
  title?: string;
  /** Optional "?" tooltip shown next to the label. */
  help?: string;
  onInput?: (value: string) => void;
  /** Fired on Enter and on blur, i.e. when the value is meant to be acted on. */
  onCommit?: (value: string) => void;
}

export type TextFieldHandle = HTMLElement & {
  setValue(value: string, notify?: boolean): void;
  /** Same pair as every other `ValueRow` in the kit, so a text field can stand in for one —
   *  house-number's controls map already declares this as a `ValueRow<string>`. */
  getValue(): string;
  setDisabled(disabled: boolean): void;
  /** Says something else above the field, keeping its "?" help; a field made without a label
   *  takes it as its accessible name. */
  setLabel(text: string): void;
  readonly value: string;
  /** The input itself, for callers that focus, select or measure it. */
  readonly field: HTMLInputElement;
};

/**
 * A labelled single-line field, sharing `.vl-field` with `selectField()` and
 * `textareaField()`.
 *
 * `onCommit` exists because a text field has two moments: every keystroke, and the point the
 * user means it. Apps that only had `oninput` ended up rebuilding geometry on every letter.
 */
export function textField(opts: TextFieldOptions): TextFieldHandle {
  // The browser's own limit counts UTF-16 units and holds only what is typed. This counts the
  // same way, and never leaves half of an emoji behind.
  const fit = (text: string) =>
    opts.maxLength === undefined || text.length <= opts.maxLength
      ? text
      : text.slice(0, opts.maxLength).replace(/[\uD800-\uDBFF]$/, '');
  const input = el('input', {
    attrs: {
      type: opts.type ?? 'text',
      ...(opts.placeholder ? { placeholder: opts.placeholder } : {}),
      ...(opts.title ? { title: opts.title } : {}),
      ...(opts.maxLength !== undefined ? { maxlength: String(opts.maxLength) } : {}),
    },
  }) as HTMLInputElement;
  input.value = fit(opts.value ?? '');
  input.disabled = opts.disabled ?? false;

  input.addEventListener('input', () => opts.onInput?.(input.value));
  input.addEventListener('change', () => opts.onCommit?.(input.value));
  input.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Enter') {
      e.preventDefault();
      opts.onCommit?.(input.value);
      input.blur();
    }
  });

  const id = uid('vl-tf');
  input.id = id;
  const label = el('label', { text: opts.label });
  label.setAttribute('for', id);
  const tip = opts.help ? helpTip(opts.help) : null;
  if (tip) label.append(tip);
  if (!opts.label) input.setAttribute('aria-label', opts.placeholder ?? opts.title ?? 'Text');

  const root = el('div', { className: 'vl-field' }, [
    ...(opts.label ? [label] : []),
    input,
  ]) as unknown as TextFieldHandle;
  Object.defineProperty(root, 'value', { get: () => input.value });
  Object.defineProperty(root, 'field', { get: () => input });
  root.setValue = (value, notify = false) => {
    // Never fight a typist, the same guard sliderRow carries, except for a load: under
    // `syncControls` the field takes the value, or the sync reads the typed text back.
    if (document.activeElement === input && !isSyncing()) return;
    input.value = fit(value);
    if (notify) opts.onInput?.(input.value);
  };
  root.getValue = () => input.value;
  root.setDisabled = (disabled: boolean) => {
    root.classList.toggle('vl-control--disabled', disabled);
    root.setAttribute('aria-disabled', String(disabled));
    input.disabled = disabled;
  };
  root.setLabel = (text) => {
    if (!opts.label) {
      input.setAttribute('aria-label', text);
      return;
    }
    label.textContent = text;
    if (tip) label.append(tip);
  };
  return root;
}

/* ---------------- Search field ---------------- */

export interface SearchFieldOptions {
  /** The accessible name. There is no visible label: the magnifier and the placeholder say
   *  what the box is, and a label above a search bar is a line of chrome that says it twice. */
  label: string;
  /** Say what can be found, with examples — "Search 44 designs — keychain, wedding, QR". */
  placeholder?: string;
  value?: string;
  /** Every keystroke, and the clear button / Escape (with ''). */
  onInput?: (value: string) => void;
  /** Placement only. */
  className?: string;
}

export type SearchFieldHandle = HTMLElement & {
  setValue(value: string, notify?: boolean): void;
  readonly value: string;
  /** The input itself, for callers that focus it. */
  readonly field: HTMLInputElement;
};

/**
 * A live-filter search box: a magnifier, the input, and a clear button that shows only while
 * there is something to clear. Escape clears too, and only when there is something to clear,
 * so an Escape meant for a dialog behind it still gets there.
 *
 * Not `textField({ type: 'search' })`: that one is a labelled form row, and the platform's
 * own clear cross it relies on is WebKit-only and draws differently everywhere it exists.
 */
export function searchField(opts: SearchFieldOptions): SearchFieldHandle {
  const input = el('input', {
    attrs: {
      type: 'search',
      autocomplete: 'off',
      spellcheck: 'false',
      'aria-label': opts.label,
      ...(opts.placeholder ? { placeholder: opts.placeholder } : {}),
    },
  }) as HTMLInputElement;
  input.value = opts.value ?? '';

  const icon = svgEl(ICONS.search);
  icon.classList.add('vl-search__icon');
  icon.setAttribute('aria-hidden', 'true');

  const sync = () => root.classList.toggle('vl-search--filled', input.value !== '');
  const set = (value: string) => {
    input.value = value;
    sync();
    opts.onInput?.(value);
  };
  const clear = bareIconButton({
    icon: ICONS.close,
    label: 'Clear search',
    className: 'vl-search__clear',
    onClick: () => { set(''); input.focus(); },
  });

  input.addEventListener('input', () => { sync(); opts.onInput?.(input.value); });
  input.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key !== 'Escape' || input.value === '') return;
    e.preventDefault();
    e.stopPropagation();
    set('');
  });

  const root = el('div', {
    className: `vl-search${opts.className ? ` ${opts.className}` : ''}`,
  }, [icon, input, clear]) as unknown as SearchFieldHandle;
  Object.defineProperty(root, 'value', { get: () => input.value });
  Object.defineProperty(root, 'field', { get: () => input });
  root.setValue = (value, notify = false) => {
    input.value = value;
    sync();
    if (notify) opts.onInput?.(value);
  };
  sync();
  return root;
}

/* ---------------- Number field ---------------- */

export interface NumberFieldOptions {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  /** Shown after the input, e.g. 'mm'. Not part of the value. */
  unit?: string;
  disabled?: boolean;
  help?: string;
  /** Fired with the clamped value on every change. */
  onInput?: (value: number) => void;
  /**
   * Report every keystroke that reads as a number, not only the commit: for a field whose result
   * is on screen beside it, such as a running total. The value is clamped for `onInput` and the
   * box is left as typed, so a "12" is not the minimum while its "2" is still coming. A commit
   * that changes nothing reports nothing more. Default false: only a commit reports.
   */
  live?: boolean;
  /**
   * What an empty box means. Set it and the box may be left empty: emptying it commits this
   * value, and this value shows as an empty box (with `placeholder`) rather than as a number, so
   * there is no "0" to select and delete before typing. Default: none, and an emptied box is put
   * back to the last value.
   */
  emptyValue?: number;
  /** Shown in an empty box. */
  placeholder?: string;
  /**
   * Give the unit a fixed width (room for "Kč/kWh"), so the boxes of fields stacked in a column
   * end on one line whatever their units say. Default false: the unit takes its own width.
   */
  alignUnit?: boolean;
}

export type NumberFieldHandle = HTMLElement & {
  setValue(value: number, notify?: boolean): void;
  /** Same pair as every other `ValueRow` in the kit, so a number field can be handed to
   *  `syncControls` with the rest of a controls map. */
  getValue(): number;
  setDisabled(disabled: boolean): void;
  /** Change the unit after the box (a currency switched elsewhere on the page); `''` takes it away. */
  setUnit(unit: string): void;
  readonly value: number;
  readonly field: HTMLInputElement;
};

/**
 * A labelled numeric field with an optional unit suffix.
 *
 * Distinct from `sliderRow()`: a slider is for a value you explore by feel within a known
 * range, a number field is for one you already know and want to type. The magnet generator
 * grew its own `numberField()` helper for exactly this, which is why it lives here now.
 *
 * Clamping happens on commit rather than on keystroke — clamping mid-type makes "12" briefly
 * become the minimum while you are still reaching for the "0".
 */
export function numberField(opts: NumberFieldOptions): NumberFieldHandle {
  const input = el('input', {
    attrs: {
      type: 'number',
      ...(opts.min !== undefined ? { min: String(opts.min) } : {}),
      ...(opts.max !== undefined ? { max: String(opts.max) } : {}),
      ...(opts.step !== undefined ? { step: String(opts.step) } : {}),
      ...(opts.placeholder ? { placeholder: opts.placeholder } : {}),
    },
  }) as HTMLInputElement;
  input.disabled = opts.disabled ?? false;
  /** The text the field last wrote into itself, so `change` can tell it from typing. */
  let shown = '';
  const show = (v: number) => {
    input.value = opts.emptyValue !== undefined && v === opts.emptyValue ? '' : String(v);
    shown = input.value;
  };
  show(opts.value);

  const clamp = (n: number) => {
    let v = n;
    if (opts.min !== undefined) v = Math.max(opts.min, v);
    if (opts.max !== undefined) v = Math.min(opts.max, v);
    return v;
  };

  let current = opts.value;
  /** The box's number, clamped, or null for text that is not one. An empty box is `emptyValue`. */
  const read = (): number | null => {
    if (opts.emptyValue !== undefined && input.value.trim() === '') return clamp(opts.emptyValue);
    const parsed = parseFloat(input.value);
    return Number.isFinite(parsed) ? clamp(parsed) : null;
  };
  const commit = () => {
    const next = read();
    if (next === null) {
      show(current); // reject rubbish rather than storing NaN
      return;
    }
    const changed = next !== current;
    current = next;
    show(current);
    // A live field has already reported what was typed.
    if (changed || !opts.live) opts.onInput?.(current);
  };
  if (opts.live) {
    input.addEventListener('input', () => {
      const next = read();
      if (next === null || next === current) return;
      current = next;
      opts.onInput?.(current);
    });
  }
  // Only typing is committed, as in `sliderRow`. After a load has replaced a half-typed number
  // (see `setValue`), or Enter has committed and rewritten the field, leaving it can still fire
  // `change` on the field's own text, which is already the value.
  input.addEventListener('change', () => {
    if (input.value === shown) return;
    commit();
  });
  input.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Enter') {
      e.preventDefault();
      commit();
      input.blur();
    }
  });

  const id = uid('vl-nf');
  input.id = id;
  const label = el('label', { text: opts.label });
  label.setAttribute('for', id);
  if (opts.help) label.append(helpTip(opts.help));

  const row = el('div', { className: `vl-number-row${opts.alignUnit ? ' vl-number-row--align-unit' : ''}` }, [input]);
  let unit: HTMLElement | null = null;
  const setUnit = (text: string) => {
    if (!text) {
      unit?.remove();
      unit = null;
      return;
    }
    if (!unit) {
      unit = el('span', { className: 'vl-number-unit' });
      row.append(unit);
    }
    unit.textContent = text;
  };
  if (opts.unit) setUnit(opts.unit);

  const root = el('div', { className: 'vl-field' }, [label, row]) as unknown as NumberFieldHandle;
  Object.defineProperty(root, 'value', { get: () => current });
  Object.defineProperty(root, 'field', { get: () => input });
  root.setUnit = setUnit;
  root.setValue = (value, notify = false) => {
    // Never fight a typist, except for a load: under `syncControls` the field takes the value,
    // or leaving it would commit the typed number over the loaded one.
    if (document.activeElement === input && !isSyncing()) return;
    current = clamp(value);
    show(current);
    if (notify) opts.onInput?.(current);
  };
  withAccess(root, () => current, [input]);
  return root;
}
