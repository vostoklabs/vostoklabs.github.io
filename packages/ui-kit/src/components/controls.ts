import { el, uid } from '../dom';
import { ICONS, svgEl } from '../icons';
import { badgePill } from './button';

/* Small parameter controls shared by every generator sidebar: the toggle, the
   labelled slider, the segmented control, the select field, and the "?" help
   tip. Markup mirrors the shipped clicker/keycap apps so a generator can drop
   these in without restyling. */

/**
 * A control's caption: a `<label>` pointed at the control, with its text in a span of its own.
 *
 * The control takes its accessible name from that span (`aria-labelledby`), not from the whole
 * label, because the label also holds the "?" tip and a name read from all of it would include
 * the tip's text. The `for` is what makes the caption clickable: tapping a switch's text flips
 * the switch, as it does on a phone's own settings screen.
 */
function caption(
  text: string,
  help: string | undefined,
  forId: string,
  className?: string,
): { label: HTMLLabelElement; text: HTMLSpanElement; textId: string } {
  const textId = uid('vl-cap');
  const textEl = el('span', { text, attrs: { id: textId } });
  const label = el('label', { className, attrs: { for: forId } }, [textEl]);
  if (help) label.append(helpTip(help));
  return { label, text: textEl, textId };
}

/**
 * The caption over a group (a segmented control, a nudge pad): a `<span>` rather than a
 * `<label>`, because a group has no one control to point a label at. The group takes its name
 * from the text span, not from the tip beside it.
 */
export function groupCaption(text: string | undefined, help: string | undefined): { line: HTMLElement; textId: string } {
  const textEl = el('span', { text: text ?? '', attrs: { id: uid('vl-cap') } });
  const line = el('span', { className: 'vl-control-label' }, [textEl]);
  if (help) line.append(helpTip(help));
  return { line, textId: textEl.id };
}

/** A control that can carry a small tag at the end of its caption line (see `setTag`). */
export interface Taggable {
  /**
   * Put a node at the end of the control's caption line, or take it off with `null`: a
   * `sourceTag()` saying which level the value comes from, typically. A second call replaces
   * the first node. Never called, the control's markup is what it always was.
   */
  setTag(node: HTMLElement | null): void;
}

/** A `ValueRow` that takes a tag on its caption line. */
export type TaggedRow<T> = ValueRow<T> & Taggable;

/**
 * `setTag` for one control: a slot made on the first call and placed by `place`, holding the
 * node. `line`, when given, is a caption that has to become a flex line while it holds the
 * slot (a caption over its control); a caption that already is one (a slider's head) passes
 * none. `null` takes the slot and the class away again, so the markup returns to what it was.
 */
export function tagSetter(place: (slot: HTMLElement) => void, line?: HTMLElement): (node: HTMLElement | null) => void {
  let slot: HTMLElement | null = null;
  return (node) => {
    if (!node) {
      if (!slot) return;
      slot.remove();
      slot = null;
      if (line) {
        line.classList.remove('vl-caption--tagged');
        if (!line.className) line.removeAttribute('class');
      }
      return;
    }
    if (!slot) {
      slot = el('span', { className: 'vl-tag-slot' });
      place(slot);
      line?.classList.add('vl-caption--tagged');
    }
    slot.replaceChildren(node);
  };
}

/** `setTag` for a control with no caption line to put a tag on. Loud, because silence would
 *  leave an app wondering where its tag went. */
export function noCaption(control: string): (node: HTMLElement | null) => void {
  return (node) => {
    if (node) throw new Error(`${control}: setTag needs a caption line; build it with a label`);
  };
}

/* ---------------- Toggle switch ---------------- */

export interface ToggleOptions {
  label: string;
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  /** Optional "?" tooltip shown next to the label. */
  help?: string;
  /**
   * The checkbox's id, for an app whose other code finds the switch by id (keycap's paid modes
   * listen to its cap switches that way). The caption follows it. Default: a fresh id.
   */
  id?: string;
  /**
   * A smaller label close to its switch, and a row that does not shrink: for switches set side by
   * side or stacked on the stage or under a preview (Fold-Up Box's dieline switches), where the
   * parent sizes the row to its content. Default false: the panel row, label and switch at its
   * two ends.
   */
  compact?: boolean;
}

/** A control row that Load-project can push a value back into. Still an
 *  HTMLElement, so existing `[toggleSwitch(...)]` usage is unchanged. */
export type ValueRow<T> = HTMLElement & {
  /** Set the displayed value. Does not fire the change handler unless `notify`. */
  setValue(value: T, notify?: boolean): void;
  /** What the control currently shows.
   *
   *  Added because a pair of controls that edit two halves of one value — a width and a
   *  height that go to the store together — needs each to read the other, and reaching into
   *  the row's `<input>` from the app is exactly the class-ladder mistake one level down:
   *  it works until the markup changes and then fails silently. */
  getValue(): T;
  /** Grey the control out and stop it taking input.
   *
   *  A control that has been superseded by another (Size, once the base size is locked) has
   *  to LOOK superseded. Leaving it live is how a slider goes on appearing functional while
   *  changing nothing, which is the bug the lock exists to fix — repeating it in the UI
   *  would be quite the joke. */
  setDisabled(disabled: boolean): void;
};

/** Wire the two accessors above onto a row, given how to read and disable it. */
export function withAccess<T>(
  row: ValueRow<T>,
  read: () => T,
  inputs: (HTMLInputElement | HTMLButtonElement | HTMLSelectElement)[],
): void {
  row.getValue = read;
  row.setDisabled = (disabled: boolean) => {
    row.classList.toggle('vl-control--disabled', disabled);
    row.setAttribute('aria-disabled', String(disabled));
    for (const i of inputs) i.disabled = disabled;
  };
}

/**
 * Push a whole state object into its controls, and take back what each control can show.
 *
 * Every path that changes settings without the user touching a control (Load project, a share
 * link, undo, a preset) needs both halves. `setValue` alone clamps only the DISPLAY: a project
 * saying `width: 400` put the slider at its 120 mm end while the app went on building and
 * exporting 400. Reading the value back makes each control's own range the rule for loaded
 * data, so the screen and the model cannot disagree. A dropdown or picker keeps its current
 * choice when handed one it does not offer, and that choice is what the state gets back.
 *
 * Keys without a control are left alone: derived settings (a toggle standing for `rim > 0`)
 * stay the caller's job. Slider ranges that follow other settings (`setBounds`) must be
 * updated before this runs, or values get clamped to the old range.
 *
 * A text field someone is typing in takes the value too (see `isSyncing`), or it would hand
 * the typed text back and the loaded value would be lost. So does a number field, and a slider's
 * or a stepper's number box, or leaving it would commit the typed number over the loaded one.
 *
 * Returns the keys that had to change to fit, so the caller can say so.
 */
export function syncControls<S extends object>(
  state: S,
  controls: { [K in keyof S]?: ValueRow<S[K]> },
): (keyof S)[] {
  const changed: (keyof S)[] = [];
  syncing++;
  try {
    for (const key of Object.keys(controls) as (keyof S)[]) {
      const control = controls[key];
      if (!control) continue;
      control.setValue(state[key]);
      const shown = control.getValue();
      if (!Object.is(shown, state[key])) {
        state[key] = shown;
        changed.push(key);
      }
    }
  } finally {
    syncing--;
  }
  return changed;
}

/** How many `syncControls` calls are under way. */
let syncing = 0;

/**
 * True while `syncControls` is pushing a state into its controls.
 *
 * `setValue` does not rewrite a text field, a number field, or a slider's or a stepper's number
 * box, while it has the focus, so a rebuild echoing the state back cannot replace what someone is
 * typing. A load, an undo or a preset is a new value on purpose: under `syncControls` the field
 * takes it.
 */
export function isSyncing(): boolean {
  return syncing > 0;
}

/** A labelled iOS-style switch (green when on). Returns the whole row. `setTag` puts a node
 *  between the caption and the switch, beside the switch. */
export function toggleSwitch(opts: ToggleOptions): TaggedRow<boolean> {
  const id = opts.id ?? uid('vl-switch');
  const cap = caption(opts.label, opts.help, id, 'vl-switch-label');
  const input = el('input', {
    attrs: { type: 'checkbox', role: 'switch', id, 'aria-labelledby': cap.textId },
  });
  input.checked = opts.checked ?? false;
  input.addEventListener('change', () => opts.onChange?.(input.checked));

  const toggle = el('label', { className: 'vl-toggle' }, [input, el('span', { className: 'vl-knob' })]);
  const row = el('div', { className: opts.compact ? 'vl-switch-row vl-switch-row--compact' : 'vl-switch-row' }, [
    cap.label,
    toggle,
  ]) as unknown as TaggedRow<boolean>;
  row.setValue = (value, notify = false) => {
    input.checked = value;
    if (notify) opts.onChange?.(value);
  };
  withAccess(row, () => input.checked, [input]);
  row.setTag = tagSetter((slot) => row.insertBefore(slot, toggle));
  return row;
}

/* ---------------- Slider ---------------- */

export interface BareSliderOptions {
  min: number;
  max: number;
  value: number;
  step?: number;
  /** Screen-reader name. A bare slider has no visible label of its own. */
  ariaLabel: string;
  /** Extra classes for *placement only* — a flex basis, a grid area. Never a restyle. */
  className?: string;
  /** Fired on every drag with the raw element value. */
  onInput?: (value: number) => void;
}

/** What `slider` returns: the range itself, plus the setter that keeps the fill honest. */
export type SliderHandle = HTMLInputElement & {
  /** Set the position. Always repaints the fill; `notify` re-fires `onInput`. */
  setValue(value: number, notify?: boolean): void;
};

/*
  The range on its own, without the label row around it.

  `sliderRow` is the value-editing shape — caption, editable box, track — and it is the
  right answer nearly everywhere. It is the wrong answer for a *transport*: foldbox's fold
  scrubber sits beside a play button under the stage and has no number to type. That app
  hand-built its own `<input type="range">`, which is how a control ends up styled by
  `accent-color` while every other slider in the product has a track, a thumb and a fill.

  So the track styling now hangs off `.vl-slider` rather than off `.vl-slider-row`'s
  descendants, and both components put that class on the element. One definition, two
  shapes — rather than a second stylesheet ladder nobody will remember.
*/
export function slider(opts: BareSliderOptions): SliderHandle {
  const step = opts.step ?? 1;
  const node = el('input', {
    className: `vl-slider${opts.className ? ` ${opts.className}` : ''}`,
    attrs: {
      type: 'range',
      min: String(opts.min),
      max: String(opts.max),
      step: String(step),
      value: String(opts.value),
      'aria-label': opts.ariaLabel,
    },
  }) as SliderHandle;

  const paint = () => {
    const span = opts.max - opts.min;
    const pct = span > 0 ? ((Number(node.value) - opts.min) / span) * 100 : 0;
    node.style.setProperty('--pct', `${Math.max(0, Math.min(100, pct))}%`);
  };

  node.setValue = (value, notify = false) => {
    node.value = String(value);
    paint();
    if (notify) opts.onInput?.(Number(node.value));
  };

  node.addEventListener('input', () => {
    paint();
    opts.onInput?.(Number(node.value));
  });
  paint();
  return node;
}

/* ---------------- The recommended value ---------------- */

/**
 * The small "↺ 3.2 mm" button that appears beside a caption once the row is showing
 * something other than what it shipped with.
 *
 * It exists because "Reset to defaults" is the wrong grain. Someone moved the carabiner's
 * bar width, decided he preferred the old one, and had no way back that did not also throw
 * away the shape, the chain and the colours he had spent ten minutes on — and, worse, no way
 * to even SEE what the advised number had been. A global reset answers "start again"; this
 * answers "what was it, and put that one back", which is the question people actually ask.
 *
 * So it is a readout first and a control second: the number is on the button, visible without
 * pressing anything. Hidden while the value matches, because a marker that is always there
 * marks nothing.
 */
function defaultMark(
  value: number | undefined,
  fmt: (v: number) => string,
  label: string,
  apply: (v: number) => void,
): { node: HTMLElement | null; sync(current: number): void } {
  if (value === undefined) return { node: null, sync() {} };
  const text = fmt(value);
  const btn = el('button', {
    className: 'vl-default-mark',
    attrs: {
      type: 'button',
      title: `Put ${label} back to the recommended ${text}`,
      'aria-label': `Put ${label} back to the recommended ${text}`,
    },
  }, [svgEl(ICONS.rotateLeft), el('span', { text })]) as HTMLButtonElement;
  btn.hidden = true;
  btn.addEventListener('click', () => apply(value));
  return {
    node: btn,
    sync(current) {
      btn.hidden = Math.abs(current - value) < 1e-9;
    },
  };
}

/* ---------------- Slider row ---------------- */

export interface SliderOptions {
  label: string;
  min: number;
  max: number;
  value: number;
  step?: number;
  /** Optional "?" tooltip text next to the label. */
  help?: string;
  /** Fired on every drag/type with the clamped, stepped value. */
  onInput?: (value: number) => void;
  /**
   * Fired when the user STOPS: pointer released, arrow-key settled, or the value box committed.
   * `onInput` still fires throughout the drag for the live preview.
   *
   * Use this for anything a drag must not do dozens of times. The case that forced it: the
   * clicker's "Mark size" slider ran an access check per tick, so one slow drag fired dozens
   * of them, and a single transient failure silently switched the mark off. Same distinction
   * `textField`'s `onCommit` already draws.
   */
  onCommit?: (value: number) => void;
  /**
   * Fired when a number typed in the value box was outside the range and was held at the nearest
   * end of it: with that end, and what was typed. For saying so ("Width goes up to 244 mm"):
   * without it a typed 400 becomes 244 and nothing says why. Absent, the row holds the value
   * without a word, as it always has.
   */
  onLimit?: (limit: number, typed: number) => void;
  /** Render the value-box text. Default: the number plus an optional unit. */
  format?: (value: number) => string;
  /** Appended to the default value display, e.g. 'mm'. Ignored if format is set. */
  unit?: string;
  /**
   * Turn what the user typed into the stored value — the inverse of `format`.
   *
   * Needed whenever the two differ: the clicker's smoothing slider stores 0–1 but displays a
   * percentage, so typing "50%" must become 0.5, not 50 clamped to the top of the range.
   * Receives the first number found in the box, and the raw text behind it — because some
   * formats are not one number: foldbox prints an imperial length as `3 1/2"`, and only the
   * raw string still has the fraction in it.
   */
  parse?: (typed: number, raw: string) => number;
  /**
   * What the app shipped with. Set it and the caption grows a "↺ 3.2 mm" button whenever the
   * row is showing anything else — see `defaultMark`. Omit it and the row is exactly what it
   * was, with no extra element.
   */
  defaultValue?: number;
}

/** The FIRST number in the box, not every digit in it run together.
 *
 *  `text.replace(/[^0-9.-]/g, '')` was the old reading and it is wrong for any format that
 *  puts a second number on screen. Foldbox writes a sheet as `2 layers · 0.40 mm`, which it
 *  smashed into `20.40`, and an imperial length as `3 1/2"`, which became `312`; both then
 *  clamp to the top of the range, so the box looks like it ignored what was typed. Anything
 *  a format leaves after the number — a unit, a `%`, a parenthetical — is now simply not
 *  part of it. */
export function firstNumber(text: string): number {
  const m = /-?\d*\.?\d+/.exec(text);
  return m ? Number(m[0]) : NaN;
}

/**
 * The editable readout that both row shapes hang off: the input, the wrapper that sizes it
 * to its own text, and the writer that keeps the two in step.
 *
 * `size: '1'` is not cosmetic. An <input>'s intrinsic width comes from `size`, and the
 * wrapper is a one-cell grid holding the input and a hidden copy of its text — at the
 * default size of 20 the INPUT would set the grid track and the copy would never matter.
 * See `.vl-val-fit` in components.css for why the width is done in CSS rather than by
 * measuring: a detached element has no computed font to measure from, so measuring is
 * wrong at exactly the moment it matters, the first paint.
 */
export function valueField(labelledBy: string, id = uid('vl-val')): {
  input: HTMLInputElement;
  fit: HTMLElement;
  show(text: string): void;
  edited(): boolean;
} {
  const input = el('input', {
    className: 'vl-val',
    attrs: { type: 'text', inputmode: 'decimal', size: '1', id, 'aria-labelledby': labelledBy },
  }) as HTMLInputElement;
  const fit = el('span', { className: 'vl-val-fit' }, [input]);
  // While someone is typing, the box is showing THEIR text rather than ours, so the copy
  // has to follow the keystrokes or a long entry scrolls out of its own field.
  input.addEventListener('input', () => {
    fit.dataset.value = input.value;
  });
  let shown = '';
  return {
    input,
    fit,
    /** Every assignment to `input.value` goes through here — one that did not would leave
     *  the field the width of the previous reading. */
    show(text) {
      input.value = text;
      fit.dataset.value = text;
      shown = text;
    },
    /** Whether the box holds text the row did not write: what someone typed. */
    edited: () => input.value !== shown,
  };
}

/** Label + editable value box + range, kept in sync both directions. */
/** A slider whose range and caption can be re-pointed after construction. */
export type SliderRowHandle = TaggedRow<number> & {
  /**
   * Re-point the slider at a different range, and optionally rename it.
   *
   * For a control that serves several mutually-exclusive settings: one row whose caption and
   * range follow the current subject, rather than four rows of which three are always
   * meaningless, or a row rebuilt on every change that loses focus with it.
   *
   * It was written for the clicker's shape directory, whose single "detail" knob was Sides on a
   * polygon and Points on a star; those moved to the clicker's shape picker. Its caller is now
   * the clicker's Model mode (`src/ui/modelPanel.ts`): "Where it splits" and "Flatten bottom" range over the uploaded model's own
   * height, which changes with every upload, turn and resize.
   */
  setBounds(min: number, max: number, label?: string): void;
  /** The range as it stands, after any `setBounds`: for a value that comes from somewhere else
   *  on the page (a size typed on the stage) and has to be checked against it. */
  getBounds(): { min: number; max: number };
};

export function sliderRow(opts: SliderOptions): SliderRowHandle {
  const step = opts.step ?? 1;
  const fmt = opts.format ?? ((v: number) => (opts.unit ? `${v} ${opts.unit}` : String(v)));

  // Mutable, because `setBounds` re-points the slider at a different range — see the handle.
  let lo = opts.min;
  let hiBound = opts.max;
  const clamp = (v: number) => Math.min(hiBound, Math.max(lo, v));
  const snap = (v: number) => {
    const snapped = Math.round((v - lo) / step) * step + lo;
    // Trim floating-point fuzz from the step maths.
    return Number(clamp(snapped).toFixed(6));
  };

  // `.vl-slider` is what the track, thumb and fill are styled from — see `slider` above.
  // It used to be `.vl-slider-row input[type='range']`, which meant the styling only
  // existed inside this one row shape.
  const rangeId = uid('vl-range');
  const cap = caption(opts.label, opts.help, rangeId);
  const range = el('input', {
    className: 'vl-slider',
    attrs: {
      type: 'range',
      id: rangeId,
      'aria-labelledby': cap.textId,
      min: String(opts.min),
      max: String(opts.max),
      step: String(step),
      value: String(opts.value),
    },
  });

  const { input: valBox, fit: valFit, show: showValue, edited } = valueField(cap.textId);
  showValue(fmt(opts.value));

  let current = opts.value;

  /* The filled portion of the track. The stylesheet paints it from `--pct`; without this
     the track is simply unfilled, which is a fine default rather than a broken one — so a
     hand-built range elsewhere degrades rather than breaking. */
  const paintFill = () => {
    const span = hiBound - lo;
    const pct = span > 0 ? ((current - lo) / span) * 100 : 0;
    range.style.setProperty('--pct', `${Math.max(0, Math.min(100, pct))}%`);
  };

  const commit = (v: number, syncRange = true, notify = true) => {
    current = snap(v);
    if (syncRange) range.value = String(current);
    showValue(fmt(current));
    paintFill();
    mark.sync(current);
    if (notify) opts.onInput?.(current);
  };

  const mark = defaultMark(opts.defaultValue, fmt, opts.label, (v) => {
    commit(v);
    opts.onCommit?.(v);
  });

  range.addEventListener('input', () => commit(Number(range.value), false));
  // `change` on a range fires once, when the drag ends — which is exactly the "user has decided"
  // moment `onCommit` is for.
  range.addEventListener('change', () => opts.onCommit?.(current));
  valBox.addEventListener('change', () => {
    // Only typing is committed. After a load has replaced a half-typed number (see `setValue`),
    // leaving the box fires `change` on the row's own text, which is already the value, and
    // reading it back can move it: `format` and `parse` need not round-trip.
    if (!edited()) return;
    const raw = valBox.value;
    const parsed = firstNumber(raw);
    if (!Number.isFinite(parsed)) return commit(current);
    const typed = opts.parse ? opts.parse(parsed, raw) : parsed;
    commit(typed);
    if (typed < lo || typed > hiBound) opts.onLimit?.(current, typed);
    opts.onCommit?.(current);
  });

  const head = el('div', { className: 'vl-slider-head' }, [cap.label]);
  if (mark.node) head.append(mark.node);
  head.append(valFit);

  const row = el('div', { className: 'vl-slider-row' }, [head, range]) as unknown as ValueRow<number>;
  /*
    A programmatic set must not clobber what someone is currently typing.

    Every app that hand-rolled this guarded it (`if (document.activeElement !== el)`) because
    the sliders are driven from app state on every rebuild: without the guard, a rebuild
    landing mid-keystroke replaces the half-typed number with the old value and the caret
    jumps. `commit()` deliberately keeps writing the box — that path is a drag or a committed
    edit, where the box SHOULD follow.

    A load is the exception (`isSyncing`): the box takes the loaded value, or leaving it would
    commit the half-typed number over the load.
  */
  row.setValue = (value, notify = false) => {
    const typing = document.activeElement === valBox && !isSyncing();
    current = snap(value);
    range.value = String(current);
    if (!typing) showValue(fmt(current));
    paintFill();
    mark.sync(current);
    if (notify) opts.onInput?.(current);
  };
  withAccess(row, () => current, [range, valBox]);
  const handle = row as SliderRowHandle;
  handle.getBounds = () => ({ min: lo, max: hiBound });
  handle.setBounds = (min: number, max: number, label?: string) => {
    if (min === lo && max === hiBound && (label === undefined || label === cap.text.textContent)) return;
    lo = min;
    hiBound = max;
    range.min = String(min);
    range.max = String(max);
    // The range and the box are both named from this span, so a rename reaches both.
    if (label !== undefined) cap.text.textContent = label;
    // Re-clamp: the current value may sit outside the new range, and a slider showing a number
    // its own track cannot reach is the "control that does nothing" bug in miniature.
    commit(current, true, false);
  };
  // The tag sits just before the value box, at the far end of the head from the caption.
  handle.setTag = tagSetter((slot) => head.insertBefore(slot, valFit));
  paintFill();
  mark.sync(current);
  return handle;
}

/* ---------------- Stepper row ---------------- */

export interface StepperRowOptions {
  label: string;
  min: number;
  max: number;
  value: number;
  /** How much one press moves it. Default 1. */
  step?: number;
  /** Optional "?" tooltip text next to the label. */
  help?: string;
  /** Fired on every press or committed edit, with the clamped, stepped value. */
  onInput?: (value: number) => void;
  /** Render the readout. Default: the number plus an optional unit. */
  format?: (value: number) => string;
  /** Appended to the default readout, e.g. 'mm'. Ignored if format is set. */
  unit?: string;
  /** Turn what the user typed into the stored value. See `SliderOptions.parse`. */
  parse?: (typed: number, raw: string) => number;
  /** What the app shipped with. See `SliderOptions.defaultValue`. */
  defaultValue?: number;
  /**
   * Render the pair as left/right arrows instead of −/+, for a value that IS a direction
   * rather than a count — the keychain's fine offset moves a point left or right along an
   * edge, and a −/+ pair asks the user to translate "which way is minus" every time. Same
   * control otherwise: same clamping, same disabled-at-the-ends behaviour, same contract.
   * Aria-labels become "Move left" / "Move right", matching `dpad()`'s own arrow buttons.
   */
  arrows?: 'horizontal';
  /**
   * The colour the value belongs to, `#rrggbb`: a dot before the caption, as a palette row's
   * `detected` dot. For a list of one value per colour (how far each colour of a picture is
   * raised), where the caption alone ("Orange") would not show which colour it means. A sample,
   * not a control. Default: no dot.
   */
  swatch?: string;
}

/**
 * Label, then a minus/plus pair around an editable readout.
 *
 * `sliderRow`'s sibling, for a value that is COUNTED rather than swept. A printed sheet is
 * two layers or three; there is no 2.4, and dragging a thumb across a range of eight to
 * move by one is both harder to land and easy to land wrongly. The rule of thumb: if the
 * whole range is small enough to press through, press it.
 *
 * Deliberately the same contract as `sliderRow` — a `ValueRow<number>` with the same
 * `format`, `parse` and `onInput` — so swapping one for the other is a one-word change at
 * the call site, and nothing downstream (a sync pass, Load-project) can tell the
 * difference.
 */
/** A stepper whose range can follow other settings, as a slider's can (`SliderRowHandle`). */
export type StepperRowHandle = TaggedRow<number> & {
  /** Re-point the stepper at a different range: a count that may go only as high as there is
   *  room for. The value is held to it, and a button at an end shows it cannot go further.
   *  Fires nothing. `label` renames it, as a slider's does: one row whose caption follows what it
   *  counts (Pegboard Studio's "Hooks across" is "Pegs across" on its Hook). */
  setBounds(min: number, max: number, label?: string): void;
};

export function stepperRow(opts: StepperRowOptions): StepperRowHandle {
  const step = opts.step ?? 1;
  const fmt = opts.format ?? ((v: number) => (opts.unit ? `${v} ${opts.unit}` : String(v)));
  let lo = opts.min;
  let hi = opts.max;


  const clamp = (v: number) => Math.min(hi, Math.max(lo, v));
  const snap = (v: number) => {
    const snapped = Math.round((v - lo) / step) * step + lo;
    return Number(clamp(snapped).toFixed(6));
  };

  const valId = uid('vl-val');
  const cap = caption(opts.label, opts.help, valId);
  const { input: valBox, fit: valFit, show: showValue, edited } = valueField(cap.textId, valId);
  let current = snap(opts.value);

  const minus = el('button', {
    className: 'vl-btn vl-btn--icon',
    attrs: { type: 'button', 'aria-label': opts.arrows ? 'Move left' : `Decrease ${opts.label}` },
  }) as HTMLButtonElement;
  const plus = el('button', {
    className: 'vl-btn vl-btn--icon',
    attrs: { type: 'button', 'aria-label': opts.arrows ? 'Move right' : `Increase ${opts.label}` },
  }) as HTMLButtonElement;
  if (opts.arrows) {
    minus.append(svgEl(ICONS.arrowLeft));
    plus.append(svgEl(ICONS.arrowRight));
  } else {
    minus.textContent = '−';
    plus.textContent = '+';
  }

  const mark = defaultMark(opts.defaultValue, fmt, opts.label, (v) => commit(v));

  const commit = (v: number, notify = true) => {
    current = snap(v);
    showValue(fmt(current));
    // The ends are shown, not just enforced: a button that still looks pressable and does
    // nothing reads as the control being broken.
    minus.disabled = current <= lo + 1e-9;
    plus.disabled = current >= hi - 1e-9;
    mark.sync(current);
    if (notify) opts.onInput?.(current);
  };

  minus.addEventListener('click', () => commit(current - step));
  plus.addEventListener('click', () => commit(current + step));
  valBox.addEventListener('change', () => {
    // Only typing is committed, as in `sliderRow`: after a load, the box holds the row's own text.
    if (!edited()) return;
    const raw = valBox.value;
    const parsed = firstNumber(raw);
    if (!Number.isFinite(parsed)) return commit(current, false);
    commit(opts.parse ? opts.parse(parsed, raw) : parsed);
  });

  // Painted through the CSSOM, as the palette row's dot: a host policy that refuses style
  // attributes still shows it.
  if (opts.swatch) {
    cap.label.prepend(el('span', {
      className: 'vl-row-swatch',
      attrs: { 'aria-hidden': 'true', style: `--swatch: ${opts.swatch}` },
    }));
  }

  // `.vl-slider-row` for the outer column, because the caption/control rhythm is the same
  // one and a second name for it would drift.
  const head = el('div', { className: 'vl-slider-head' }, [cap.label]);
  if (mark.node) head.append(mark.node);
  const row = el('div', { className: 'vl-slider-row' }, [
    head,
    el('div', { className: 'vl-stepper-bar' }, [minus, valFit, plus]),
  ]) as unknown as StepperRowHandle;
  // The head holds only the caption here (the box is in the bar below), so the tag ends it.
  row.setTag = tagSetter((slot) => head.append(slot));

  /* The +/- buttons already carry a bounds-driven disabled state, so an outer disable cannot
     simply write `.disabled` as well — the next `setValue` would undo it. It sets a flag both
     paths read instead. */
  let rowDisabled = false;
  const paintBounds = () => {
    minus.disabled = rowDisabled || current <= lo + 1e-9;
    plus.disabled = rowDisabled || current >= hi - 1e-9;
  };
  /** New ends, for a range only known later. The value is pulled inside them, silently. A
   *  `label` renames the row as `sliderRow`'s does: its caption and its buttons' names, for one
   *  row that serves several mutually-exclusive settings. */
  row.setBounds = (min, max, label) => {
    lo = min;
    hi = Math.max(min, max);
    if (label !== undefined && label !== cap.text.textContent) {
      cap.text.textContent = label;
      if (!opts.arrows) {
        minus.setAttribute('aria-label', `Decrease ${label}`);
        plus.setAttribute('aria-label', `Increase ${label}`);
      }
    }
    current = snap(current);
    showValue(fmt(current));
    paintBounds();
    mark.sync(current);
  };

  row.setValue = (value, notify = false) => {
    // Same guard as `sliderRow`: a rebuild landing mid-keystroke must not replace what is
    // being typed, or the caret jumps and the half-typed number is gone. A load still does.
    const typing = document.activeElement === valBox && !isSyncing();
    current = snap(value);
    if (!typing) showValue(fmt(current));
    paintBounds();
    mark.sync(current);
    if (notify) opts.onInput?.(current);
  };
  row.getValue = () => current;
  row.setDisabled = (disabled: boolean) => {
    rowDisabled = disabled;
    row.classList.toggle('vl-control--disabled', disabled);
    row.setAttribute('aria-disabled', String(disabled));
    valBox.disabled = disabled;
    paintBounds();
  };

  commit(current, false);
  return row;
}

/* ---------------- Segmented control ---------------- */

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: string;
  /** Inline SVG markup, shown before the label. Only meaningful with `variant: 'cards'` —
   *  a plain tab row has no room for one (see `min-width: 0` + ellipsis on `.vl-tab`). */
  icon?: string;
  /**
   * Only with `variant: 'cards'`: this card takes the whole row. For a label a half-width card
   * would wrap onto two or three lines ("Cut out of 3D model"), which stretches its row taller
   * than the others. The odd-count rule in components.css spans only the LAST card, so a picker
   * with a long label in the middle, or two full-row cards, needs this instead.
   */
  wide?: boolean;
  /**
   * Only with `variant: 'pictures'` or `'tiles'`: the option's picture, as an image URL (a data
   * URI from a render is fine). Leave it out while the picture is still being made, and hand it
   * over with `setOptionImage` when it lands: the slot pulses meanwhile instead of standing empty.
   */
  image?: string;
  /** Only with `variant: 'pictures'` or `'tiles'`: one line under the label, saying what the
   *  option gets you. */
  description?: string;
  /**
   * A small pill after the label marking the option as paid ('Pro'): the sparkle and word
   * `button({ badge })` draws, the same element. Every variant takes it. On a tab the label
   * gives way first (it ellipsises, the pill keeps its size); on a card the pill sits at the
   * trailing edge, as on a button; on a picture card it follows the name. Default: none, and
   * the option is built exactly as before.
   */
  badge?: string;
}

export interface SegmentedOptions<T extends string = string> {
  options: SegmentedOption<T>[];
  value?: T;
  onChange?: (value: T) => void;
  /** Grid columns. Defaults to one per option. */
  columns?: number;
  /** Optional caption above the tabs. */
  label?: string;
  /** Optional "?" tooltip next to the caption (implies a label row). */
  help?: string;
  /**
   * `'tabs'` (default): a pill row, one option always fills the width evenly. `'cards'`: each
   * option is a left-aligned row with room for an icon, wraps onto a grid (set `columns`) —
   * for a picker like "Image / SVG / Icon / Text / Blocks" where a plain tab would either
   * truncate the labels or hide the icon. When the option count is odd, the last card spans
   * the full row rather than sitting alone under a half-empty one.
   *
   * `'pictures'`: one option per row, a picture beside its label and a one-line description —
   * for a choice between results rather than settings, where the picture of what you would get
   * IS the explanation (the clicker's Split / Stand / Button, each shown cut from the user's own
   * model). One column unless `columns` says otherwise; the selection is a ring round the card,
   * because an accent fill behind a picture drowns it.
   *
   * `'tiles'`: the same picture cards in a grid, each picture ABOVE its name — for a choice whose
   * look is the whole difference (the styles of a box, its joints), where a row per option
   * would spend the panel on descriptions the pictures already give. Two columns unless
   * `columns` says otherwise.
   */
  variant?: 'tabs' | 'cards' | 'pictures' | 'tiles';
  /**
   * Only with `variant: 'cards'`: each card's icon over its name, centred — for a grid of short
   * names three or more to a row (the clicker's import sources), where an icon beside the name
   * would squeeze the name out.
   */
  stacked?: boolean;
  /**
   * `'fill'` (default): the row spans its container and the options share the width.
   * `'content'`: the row is as wide as its options, each as wide as the widest label: for a
   * switch in a bar beside other controls (the view and unit switches over a preview), where a
   * row that fills would push its neighbour out.
   */
  fit?: 'fill' | 'content';
  /**
   * `'compact'`: smaller labels and padding, a step smaller again on a phone: for a switch in a
   * bar over a picture rather than in a settings panel. With `variant: 'tiles'`, a smaller name
   * under each picture, for tiles three or more to a row in a side panel (keycap's profiles),
   * where a one-word name at the panel size is clipped. Default: the panel size.
   */
  size?: 'compact';
  /**
   * The group's name for a screen reader when it has no caption: a switch in a bar, where the
   * place names it for the eye and nothing names it for the ear ("View", "Units"). A caption
   * (`label`) names the group itself and wins. Default: none.
   */
  ariaLabel?: string;
  /**
   * Let nothing be picked: `clear()` lights no option and the pill stands down, until a click or
   * a `setValue` picks one again. For quick picks over a finer control (three sizes over a size
   * slider), where a value between them is none of them. Default false: exactly one option is
   * always lit, as before, and `clear()` does nothing.
   */
  allowNone?: boolean;
}

/** What `segmentedControl` returns: a `ValueRow` plus per-option visibility. */
export type SegmentedRow<T extends string = string> = TaggedRow<T> & {
  /**
   * Show or hide one option.
   *
   * Exists because a picker's options are not always all valid: the clicker hides "Outline"
   * in icon mode, because icon line-art makes a broken body. Hiding it in app CSS is not an
   * option — the grid's column count is set from the option count, so a `display: none`
   * child leaves a dead column and the sliding indicator lands on empty space.
   */
  setOptionVisible(value: T, visible: boolean): void;
  /** `variant: 'pictures'` and `'tiles'` only: swap one option's picture, or pass null to show
   *  it is being made again. */
  setOptionImage(value: T, src: string | null): void;
  /** `variant: 'pictures'` and `'tiles'` only: rename one option, for a tile whose subject changes
   *  while it is on screen (the shape in use when it is none of the ones offered). A badge stays. */
  setOptionLabel(value: T, label: string): void;
  /**
   * Put a badge on one option, or take it off with null: the tab is drawn as it would have been
   * built with that badge, or without one. For a badge that stops being true while the control
   * is on screen, a Pro mark once the pack is owned.
   */
  setBadge(value: T, badge: string | null): void;
  /** With `allowNone`: light no option (`getValue()` is then null). Without it, nothing. */
  clear(): void;
};

/** A segmented (tab-style) picker. Exactly one option is active.
 *
 *  It looks like tabs and behaves like a radio group, and that is how it announces itself:
 *  `radiogroup`, one `radio` per option, one Tab stop for the group, and the arrow keys move
 *  the choice. It picks a setting rather than switching between panels, so a screen reader
 *  calling it "tab, 1 of 3" told people to expect a panel that never came.
 *
 *  Returns a `ValueRow` like every other control here, so Load-project can push
 *  a saved value back into it. Widening the return type is backwards compatible:
 *  a `ValueRow` is still an HTMLElement, so existing `[segmentedControl(...)]`
 *  usage is unchanged. */
export function segmentedControl<T extends string = string>(
  opts: SegmentedOptions<T>,
): SegmentedRow<T> {
  // Tiles are picture cards laid out differently, so everything pictures do, they do.
  const tiles = opts.variant === 'tiles';
  const pictures = opts.variant === 'pictures' || tiles;
  const cols = opts.columns ?? (tiles ? 2 : pictures ? 1 : opts.options.length);
  // `minmax(0, 1fr)`, not `1fr`. A bare `1fr` is `minmax(auto, 1fr)`, and that `auto` floors
  // every column at its own min-content width — so a four-option control in a 333 px sidebar
  // could not shrink and simply ran off the panel with the last option clipped in half.
  const plainTabs = (opts.variant ?? 'tabs') === 'tabs';
  const root = el('div', {
    className:
      `vl-tabs vl-tabs--indicator${opts.variant === 'cards' ? ' vl-tabs--cards' : pictures ? ' vl-tabs--pictures' : ''}${tiles ? ' vl-tabs--tiles' : ''}${opts.variant === 'cards' && opts.stacked ? ' vl-tabs--stacked' : ''}` +
      `${opts.fit === 'content' ? ' vl-tabs--fit-content' : ''}${plainTabs && opts.size === 'compact' ? ' vl-tabs--compact' : ''}` +
      `${tiles && opts.size === 'compact' ? ' vl-tabs--tiles-compact' : ''}${opts.variant === 'cards' && cols === 1 ? ' vl-tabs--one-column' : ''}`,
    attrs: { role: 'radiogroup', style: `grid-template-columns: repeat(${cols}, minmax(0, 1fr))` },
  });

  /* One object the eye can track, instead of two things blinking.

     The selected tab used to swap `background` with no transition at all while only the
     label colour moved, so a change read as the old tab going out and a new one coming in.
     A single sliding pill means the selection is one object that moved — which is the
     whole difference between "assembled" and "designed" on a control this visible. */
  const indicator = el('span', { className: 'vl-tabs__indicator', attrs: { 'aria-hidden': 'true' } });
  root.append(indicator);

  // Null only with `allowNone`, once `clear()` has lit nothing.
  let active: T | null | undefined = opts.value ?? opts.options[0]?.value;
  const buttons = new Map<T, HTMLButtonElement>();
  const picturesByValue = new Map<T, HTMLElement>();
  /** A picture, or the skeleton pulse while there is none yet. */
  const showPicture = (slot: HTMLElement, src: string | null) => {
    // Swapped in place when there is one already, so a refreshed picture replaces the old one
    // rather than blinking through an empty slot.
    const img = slot.querySelector('img');
    if (src && img) {
      if (img.getAttribute('src') !== src) img.src = src;
    } else {
      slot.replaceChildren(...(src ? [el('img', { attrs: { src, alt: '', decoding: 'async' } })] : []));
    }
    slot.classList.toggle('vl-skeleton', !src);
  };

  /**
   * Move the pill onto the active tab.
   *
   * Measured rather than derived, because the grid's column widths depend on the panel
   * width and the label text. Deliberately NOT scheduled on requestAnimationFrame: rAF does
   * not fire while the tab is in the background, which would leave a generator opened in a
   * background tab showing its pill parked at the far left until the tab was focused.
   *
   * `animate: false` is the mount and resize case — the pill must appear where it belongs
   * rather than sliding there from nowhere. Suppressing the transition inline and flushing
   * with a forced reflow is what makes that deterministic in the same task.
   */
  const place = (animate: boolean) => {
    const btn = buttons.get(active as T);
    if (!btn) {
      // Nothing picked (`allowNone`): the pill stands down rather than staying on the last pick.
      if (opts.allowNone) indicator.classList.remove('is-ready');
      return;
    }
    const box = btn.getBoundingClientRect();
    /* Zero width means the active tab is not being rendered — the control is still detached,
       sits in a `display: none` panel, or the active option has been hidden by
       `setOptionVisible`. In every case the pill has nothing to point at, so it stands down
       and the active tab paints its own background again (see the `.is-ready ~` rule in
       components.css). Leaving it parked on its last position would point at a gap. */
    if (box.width === 0) {
      indicator.classList.remove('is-ready');
      return;
    }

    const frame = root.getBoundingClientRect();
    const cs = getComputedStyle(root);
    const x = box.left - frame.left - parseFloat(cs.borderLeftWidth);
    const y = box.top - frame.top - parseFloat(cs.borderTopWidth);

    if (!animate) indicator.style.transition = 'none';
    indicator.style.width = `${box.width}px`;
    indicator.style.height = `${box.height}px`;
    indicator.style.transform = `translate(${x}px, ${y}px)`;
    indicator.classList.add('is-ready');
    if (!animate) {
      void indicator.offsetWidth; // flush, so the *next* change still animates
      indicator.style.transition = '';
    }
  };

  /* Fires on first layout as well as on every resize, which is what makes the mount case
     work without a frame callback.

     It is not a guarantee, though: ResizeObserver is delivered as part of the rendering
     steps, so it does not fire at all while the document is not being rendered. That is
     why `.vl-tab.active` keeps painting its own background until the pill reports itself
     `is-ready` — the selection stays visible whether or not this ever runs. */
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => place(false)).observe(root);
  }

  const hidden = new Set<T>();

  /* One Tab stop for the whole group, on the chosen option — or, while that one is hidden, on
     the first option that is showing, so the group can never drop out of the Tab order. */
  const syncTabStop = () => {
    const showing = opts.options.map((o) => o.value).filter((v) => !hidden.has(v));
    const stop = showing.includes(active as T) ? active : showing[0];
    for (const [val, b] of buttons) b.tabIndex = val === stop ? 0 : -1;
  };

  /** Repaint the active tab. Shared by clicks and setValue so the two cannot
   *  drift — a programmatic change has to look identical to a click. */
  const paint = () => {
    for (const [val, b] of buttons) {
      const on = val === active;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', String(on));
    }
    syncTabStop();
    place(true);
  };

  const choose = (value: T) => {
    if (value === active) return;
    active = value;
    paint();
    opts.onChange?.(active);
  };

  // The radio-group keys: arrows step through the options that are showing and can be used,
  // wrapping at the ends, and Home/End jump to the first and last. A step chooses, as a click does.
  root.addEventListener('keydown', (e) => {
    const k = (e as KeyboardEvent).key;
    const step = k === 'ArrowRight' || k === 'ArrowDown' ? 1 : k === 'ArrowLeft' || k === 'ArrowUp' ? -1 : 0;
    if (!step && k !== 'Home' && k !== 'End') return;
    const order = opts.options.map((o) => o.value).filter((v) => !hidden.has(v) && !buttons.get(v)!.disabled);
    if (!order.length) return;
    e.preventDefault();
    const at = order.indexOf(active as T);
    // From nowhere (the chosen option is hidden), forward lands on the first, back on the last.
    const from = at === -1 ? (step > 0 ? -1 : 0) : at;
    const next =
      k === 'Home' ? order[0]! :
      k === 'End' ? order[order.length - 1]! :
      order[(from + step + order.length) % order.length]!;
    choose(next);
    buttons.get(next)?.focus();
  });

  /** A tab without a picture: its icon, its label, and the badge's pill after it. */
  const fillPlain = (btn: HTMLElement, opt: SegmentedOption<T>, badge: string | null | undefined) => {
    if (badge) {
      // A label longer than a number gives the pill's word up sooner, so it keeps more of itself
      // (see the `vl-tab` container rules in components.css).
      if ([...opt.label].length > 3) btn.classList.add('vl-tab--badged-long');
      if (opt.icon) btn.append(svgEl(opt.icon));
      btn.append(el('span', { className: 'vl-tab__name', text: opt.label }), badgePill(badge));
    } else if (opt.icon) btn.append(svgEl(opt.icon), el('span', { text: opt.label }));
    else btn.textContent = opt.label;
  };

  for (const opt of opts.options) {
    const btn = el('button', {
      className: `vl-tab${opt.wide ? ' vl-tab--wide' : ''}${opt.value === active ? ' active' : ''}`,
      attrs: { type: 'button', role: 'radio', 'aria-checked': String(opt.value === active) },
      on: { click: () => choose(opt.value) },
    });
    // Two render paths rather than always building children: `text` (the default `el()` path)
    // trims/collapses nothing extra, so a plain tab with no icon stays byte-identical to before
    // this option existed.
    // A badge is the one addition, and only when asked for: the label moves into a span of its
    // own (so it can ellipsise while the pill keeps its size) and the pill follows it.
    if (opt.badge) btn.classList.add('vl-tab--badged');
    if (pictures) {
      const slot = el('span', { className: 'vl-tab__picture' });
      showPicture(slot, opt.image ?? null);
      picturesByValue.set(opt.value, slot);
      const name = el('span', { className: 'vl-tab__label', text: opt.label });
      if (opt.badge) name.append(badgePill(opt.badge));
      const text = el('span', { className: 'vl-tab__text' }, [name]);
      if (opt.description) text.append(el('span', { className: 'vl-tab__desc', text: opt.description }));
      btn.append(slot, text);
    } else fillPlain(btn, opt, opt.badge);
    buttons.set(opt.value, btn);
    root.append(btn);
  }
  syncTabStop();

  // Cheap attempt for the common case of building into a panel that is already laid out.
  // Bails harmlessly when it is not, and the observer picks it up later.
  place(false);

  let outer = root;
  let lab: HTMLElement | null = null;
  if (opts.label || opts.help) {
    // The group is named from the caption's own text, not the help tip beside it.
    const cap = groupCaption(opts.label, opts.help);
    lab = cap.line;
    if (opts.label) root.setAttribute('aria-labelledby', cap.textId);
    outer = el('div', { className: 'vl-control' }, [lab, root]);
  }
  if (opts.ariaLabel && !opts.label) root.setAttribute('aria-label', opts.ariaLabel);

  const row = outer as unknown as SegmentedRow<T>;
  const line = lab;
  row.setTag = line ? tagSetter((slot) => line.append(slot), line) : noCaption('segmentedControl');
  // An unknown value is ignored rather than clearing the selection: a loaded
  // project can carry an option this build no longer has, and a picker with
  // nothing active is worse than one showing a stale-but-valid choice.
  row.setValue = (value: T, notify = false) => {
    if (!buttons.has(value) || value === active) return;
    active = value;
    paint();
    if (notify) opts.onChange?.(value);
  };
  row.clear = () => {
    if (!opts.allowNone || active === null) return;
    active = null;
    paint();
  };
  withAccess(row, () => active, [...buttons.values()]);

  row.setOptionVisible = (value: T, visible: boolean) => {
    const btn = buttons.get(value);
    if (!btn) return;
    if (visible) hidden.delete(value);
    else hidden.add(value);
    btn.style.display = visible ? '' : 'none';
    // Re-track the grid to the options that are actually showing, or the row keeps a dead
    // column and the indicator travels to a gap. A picture list is one card per row whatever
    // shows, so its columns stay put; and a row given its `columns` never grows past them
    // (cards one to a line stay one to a line when an option comes or goes).
    const shown = opts.options.length - hidden.size;
    const across = Math.max(1, Math.min(opts.columns ?? shown, shown));
    if (!pictures) root.style.gridTemplateColumns = `repeat(${across}, minmax(0, 1fr))`;
    syncTabStop();
    place(false);
  };
  row.setOptionImage = (value: T, src: string | null) => {
    const slot = picturesByValue.get(value);
    if (slot) showPicture(slot, src);
  };
  row.setOptionLabel = (value: T, label: string) => {
    const name = pictures ? buttons.get(value)?.querySelector('.vl-tab__label') : null;
    if (!name) return;
    const badge = name.querySelector('.vl-btn__badge');
    name.textContent = label;
    if (badge) name.append(badge);
  };
  row.setBadge = (value: T, badge: string | null) => {
    const btn = buttons.get(value);
    const opt = opts.options.find((o) => o.value === value);
    if (!btn || !opt) return;
    btn.classList.remove('vl-tab--badged', 'vl-tab--badged-long');
    if (badge) btn.classList.add('vl-tab--badged');
    if (pictures) {
      const name = btn.querySelector('.vl-tab__label');
      name?.querySelector('.vl-btn__badge')?.remove();
      if (badge) name?.append(badgePill(badge));
    } else {
      btn.textContent = '';
      fillPlain(btn, opt, badge);
    }
    place(false);
  };

  return row;
}

/* ---------------- Select field ---------------- */

export interface SelectFieldOptions<T extends string = string> {
  label: string;
  /** `group` puts the option under a native `<optgroup>` of that name. `disabled` shows it
   *  greyed and unpickable: a choice that exists but not here (a board this profile cannot
   *  build), which a list that silently omits it would hide. */
  options: { value: T; label: string; group?: string; disabled?: boolean }[];
  value?: T;
  onChange?: (value: T) => void;
  /** Optional "?" tooltip shown next to the label. */
  help?: string;
  /** The `<select>`'s id, for an app whose other code finds it by id; the caption follows it.
   *  Default: a fresh id. */
  id?: string;
}

/**
 * Labelled dropdown, styled to match the app's fields.
 *
 * Typed by its options, like `segmentedControl`: a dropdown listing a setting's values is a
 * `ValueRow` of that setting, so `syncControls` takes it without a cast. A list built from
 * plain strings stays a `ValueRow<string>`. `setFieldOptions` can swap in values the type
 * does not know, so a field whose list changes is typed by the whole set it can show.
 */
export function selectField<T extends string = string>(opts: SelectFieldOptions<T>): TaggedRow<T> {
  const id = opts.id ?? uid('vl-select');
  const cap = caption(opts.label, opts.help, id);
  const select = el('select', { attrs: { id, 'aria-labelledby': cap.textId } });
  /* A `group` on an option puts it under a native `<optgroup>`. Consecutive options sharing a
     group share one heading, so the caller states the grouping in the same list it already
     writes rather than in a second, parallel structure — and a list with no groups renders
     exactly as it did before. */
  const groups = new Map<string, HTMLElement>();
  for (const o of opts.options) {
    const option = el('option', { text: o.label, attrs: { value: o.value } }) as HTMLOptionElement;
    if (o.value === opts.value) option.selected = true;
    if (o.disabled) option.disabled = true;
    if (o.group) {
      let g = groups.get(o.group);
      if (!g) {
        g = el('optgroup', { attrs: { label: o.group } });
        groups.set(o.group, g);
        select.append(g);
      }
      g.append(option);
    } else select.append(option);
  }
  // The `<select>` only offers the option values it was given, which are `T`s.
  const current = () => select.value as T;
  select.addEventListener('change', () => opts.onChange?.(current()));

  const row = el('div', { className: 'vl-field' }, [cap.label, select]) as unknown as TaggedRow<T>;
  row.setTag = tagSetter((slot) => cap.label.append(slot), cap.label);
  // The other three controls in this file have had `setValue` since Load-project
  // needed it; the dropdown was the one that did not, so every generator that has to
  // move a dropdown from code reaches through the DOM for its `<select>` instead —
  // and one that reaches for `.setValue` gets `undefined` and silently does nothing.
  //
  // An unknown value is ignored rather than clearing the selection, matching
  // `segmentedControl`: a loaded project can carry an option this build dropped.
  row.setValue = (value: T, notify = false) => {
    if (!Array.from(select.options).some((o) => o.value === value)) return;
    if (select.value === value) return;
    select.value = value;
    if (notify) opts.onChange?.(value);
  };
  withAccess(row, current, [select]);
  return row;
}

/** Swap a select field's options after it has been built.
 *
 *  A generator whose styles share one control but not one vocabulary needs this: the
 *  same "hang tab" dropdown offers a slot in the back wall on a carton and a slot in
 *  the lid on a mailer, and an option list that does not follow the style is a menu
 *  entry that describes a panel the box does not have. Rebuilding the field instead
 *  would drop it out of whatever layout is holding it and lose its listeners.
 *
 *  Keeps the current value when it survives the swap, otherwise falls back to `value`
 *  and then to the first option — and fires `onChange` only when the value it lands on
 *  is not the one it had, so a plain relabel is silent. */
export function setFieldOptions(
  field: HTMLElement,
  options: { value: string; label: string; disabled?: boolean }[],
  value?: string,
): void {
  const select = field.querySelector('select');
  if (!select || !options.length) return;
  const want = value ?? select.value;
  const had = select.value;
  select.replaceChildren(
    ...options.map((o) => {
      const option = el('option', { text: o.label, attrs: { value: o.value } }) as HTMLOptionElement;
      if (o.disabled) option.disabled = true;
      return option;
    }),
  );
  select.value = options.some((o) => o.value === want) ? want : (options[0] as { value: string }).value;
  if (select.value !== had) select.dispatchEvent(new Event('change'));
}

/* ---------------- Help tip ---------------- */

/** A "?" badge that reveals a bubble on hover/focus. Inline; drop it after a
 *  label. The bubble is fixed-positioned so it escapes narrow sidebars. */
export function helpTip(text: string): HTMLElement {
  const badge = el('button', {
    className: 'vl-help',
    text: '?',
    attrs: { type: 'button', 'aria-label': text },
  });

  let bubble: HTMLElement | null = null;
  const show = () => {
    if (bubble) return;
    bubble = el('div', { className: 'vl-help-bubble', text });
    document.body.append(bubble);
    const r = badge.getBoundingClientRect();
    const b = bubble.getBoundingClientRect();
    let left = r.left + r.width / 2 - b.width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - b.width - 8));
    const top = r.top - b.height - 8;
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top < 8 ? r.bottom + 8 : top}px`;
    /* Fade in, once placed. The reflow read is what gives the transition a start value —
       without it the element is created and marked open in the same task and the browser
       computes only the final state, so it would appear at full opacity. Deliberately a
       forced reflow rather than a frame callback, which never fires in a background tab. */
    void bubble.offsetHeight;
    bubble.setAttribute('data-open', '');
  };
  const hide = () => {
    const leaving = bubble;
    bubble = null;
    if (!leaving) return;
    leaving.removeAttribute('data-open');
    /* Let the fade finish before removing it. Timed rather than gated on `transitionend`:
       under reduced motion the duration collapses to ~1ms and a missed event would leave
       the bubble on screen forever. */
    setTimeout(() => leaving.remove(), 200);
  };

  badge.addEventListener('mouseenter', show);
  badge.addEventListener('mouseleave', hide);
  badge.addEventListener('focus', show);
  badge.addEventListener('blur', hide);
  return badge;
}

/* ---------------- Colour swatch & checkbox ---------------- */

export interface ColorSwatchOptions {
  /** `#rrggbb`. */
  value: string;
  /** Accessible name — there is no visible label, so this is the only one. */
  label: string;
  onChange?: (hex: string) => void;
}

/**
 * A bare colour well.
 *
 * `filamentRow()` has one embedded in it, but a caller that wants a single swatch in a dense
 * list had no component and reached for `<input type="color">` — which is what the drift
 * check's budget note means by "the colour wells the kit has no component for yet". Splitting
 * it out means the well is defined once and every list of parts, layers or slots gets the
 * same one.
 */
export function colorSwatch(opts: ColorSwatchOptions): ValueRow<string> {
  const input = el('input', {
    className: 'vl-swatch-well',
    attrs: { type: 'color', value: opts.value, 'aria-label': opts.label, title: opts.label },
  }) as HTMLInputElement;
  input.addEventListener('input', () => opts.onChange?.(input.value));
  const row = input as unknown as ValueRow<string>;
  row.setValue = (v, notify = false) => {
    input.value = v;
    if (notify) opts.onChange?.(v);
  };
  withAccess(row, () => input.value, [input]);
  return row;
}
