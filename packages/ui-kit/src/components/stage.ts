// The floating furniture on the 3D stage. Every generator grows the same three
// overlays, always in the same slots — this keeps them there.
//
// Stage slot map (all positioned against `.vl-stage`, which is `position:
// relative`), so new overlays don't collide with the ones already there:
//
//   top-left      `.vl-stage__label`     "Live 3D Preview" — or `stageTools()`, which
//                                        takes the slot over (hide the label then); its
//                                        rows (`stageRow()`) hold a `previewBar()` and the like
//   top-centre    `modeBar()`            what a click on the model does
//   on the model  `stageHandle()`        a grip placed by the viewer, off any slot
//   top-right     the build-plate picker (@vostok/plates)
//   bottom-left   `stageStatus()`        what the generator is doing; with `position:
//                                        'top'`, top-left under the label instead
//   bottom-centre `.vl-stage__hint` / `stagePanel()` — the panel replaces the
//                 hint while a mode is active; don't show both at once
import { el, uid } from '../dom';
import { ICONS, svgEl } from '../icons';
import type { Diagnostic } from '../diagnostics';
import { badgePill, iconButton } from './button';
import { firstNumber, valueField } from './controls';
import { popover, type PopoverHandle } from './editor-shell';
import { progressBar, type ProgressHandle } from './elements';

// --------------------------------------------------------------- mode bar --

export interface ModeOption<T extends string = string> {
  value: T;
  label: string;
  /** Inline SVG markup. Optional. */
  icon?: string;
}

export interface ModeBarOptions<T extends string = string> {
  modes: ModeOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

export interface ModeBar<T extends string = string> {
  root: HTMLElement;
  /** Reflect a mode set elsewhere. Does not fire `onChange`. */
  setValue(value: T): void;
}

/** Top-centre pill that switches what clicking the model does. */
export function modeBar<T extends string = string>(opts: ModeBarOptions<T>): ModeBar<T> {
  const buttons = new Map<T, HTMLButtonElement>();
  const root = el('div', { className: 'vl-mode-bar', attrs: { role: 'group' } });
  const indicator = el('span', { className: 'vl-mode-bar__indicator', attrs: { 'aria-hidden': 'true' } });
  root.append(indicator);

  for (const m of opts.modes) {
    const b = el('button', {
      className: 'vl-mode-btn',
      attrs: { type: 'button', 'data-mode': m.value, 'aria-pressed': 'false' },
      on: { click: () => { setValue(m.value); opts.onChange(m.value); } },
    }) as HTMLButtonElement;
    if (m.icon) b.append(svgEl(m.icon));
    b.append(el('span', { text: m.label }));
    buttons.set(m.value, b);
    root.append(b);
  }

  let current = opts.value;

  /* Move the pill onto the active mode. Measured, because the buttons are label-width.
     Not scheduled on requestAnimationFrame: rAF does not fire in a background tab, and a
     mode bar whose pill sits at the far left until the tab is focused is worse than one
     that simply appears in place. */
  const place = (animate: boolean) => {
    const btn = buttons.get(current);
    if (!btn) return;
    const box = btn.getBoundingClientRect();
    if (box.width === 0) {
      indicator.classList.remove('is-ready');
      return;
    }
    const frame = root.getBoundingClientRect();
    const cs = getComputedStyle(root);
    const x = box.left - frame.left - parseFloat(cs.borderLeftWidth);
    if (!animate) indicator.style.transition = 'none';
    indicator.style.width = `${box.width}px`;
    indicator.style.transform = `translateX(${x}px)`;
    indicator.classList.add('is-ready');
    if (!animate) {
      void indicator.offsetWidth;
      indicator.style.transition = '';
    }
  };

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => place(false)).observe(root);
  }

  function setValue(value: T) {
    current = value;
    for (const [v, b] of buttons) {
      const on = v === value;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    }
    place(true);
  }
  setValue(opts.value);
  place(false);

  return { root, setValue };
}

// ------------------------------------------------------------ stage tools --

/**
 * Top-left: how the preview is shown, floating on the stage.
 *
 * For a mode that keeps its rail to one decision (the clicker's Cut out of 3D model), the
 * view's own switches — together or apart, the switch shown, cut open — are questions about
 * the stage, so they sit on it. Pass the kit's controls: `modeBar().root` for the one choice
 * and a `chip()` per toggle. This only places them; `.vl-stage__tools` gives the chips the mode
 * bar's floating face and an on/off dot. It takes the label's slot, so hide the label.
 */
export function stageTools(nodes: HTMLElement[]): HTMLElement {
  return el('div', { className: 'vl-stage__tools' }, nodes);
}

export interface StageRowOptions {
  /**
   * Use the stage's whole width. The top-right corner belongs to the plate picker, so the tools
   * keep clear of it; a row below the first is under the picker, not beside it, and a long row
   * there (a chip per group) would otherwise wrap into three. The other rows keep clear as
   * before. Default false.
   */
  wide?: boolean;
}

/** One line of `stageTools()`: several rows stack, each starting at the left edge. */
export function stageRow(nodes: HTMLElement[], opts: StageRowOptions = {}): HTMLElement {
  return el('div', { className: opts.wide ? 'vl-stage__row vl-stage__row--wide' : 'vl-stage__row' }, nodes);
}

// ------------------------------------------------------------ stage header --

export interface StageHeaderView<T extends string = string> {
  value: T;
  label: string;
  /** Raw SVG string from `ICONS`, before the label. */
  icon?: string;
}

export interface StageHeaderOptions<T extends string = string> {
  /** The bar's accessible name. */
  label?: string;
  /** The views the stage can be in (3D, a flat design view), as the bar's big switch. */
  views: { options: StageHeaderView<T>[]; value: T; onChange(value: T): void; label?: string };
  /** At the bar's right end: the build-plate picker and the like (`end` is where they go). */
  end?: HTMLElement[];
  /** Under the bar, floating on the stage: how the view in use is shown. */
  below?: HTMLElement[];
}

export interface StageHeader<T extends string = string> {
  root: HTMLElement;
  /** The bar's right end, for a block that mounts itself into a container (the plate picker). */
  end: HTMLElement;
  /** Reflect a view set elsewhere. Fires nothing. */
  setValue(value: T): void;
  /** Show or hide a view: one the thing on the stage has no use for goes away. Fires nothing. */
  setViewVisible(value: T, on: boolean): void;
}

export function stageHeader<T extends string = string>(opts: StageHeaderOptions<T>): StageHeader<T> {
  const buttons = new Map<T, HTMLButtonElement>();
  const groupAttrs: Record<string, string> = { role: 'group' };
  if (opts.views.label) groupAttrs['aria-label'] = opts.views.label;
  const views = el('div', { className: 'vl-stage-header__views', attrs: groupAttrs });
  const setValue = (value: T) => {
    for (const [v, b] of buttons) {
      b.classList.toggle('is-active', v === value);
      b.setAttribute('aria-pressed', String(v === value));
    }
  };
  for (const o of opts.views.options) {
    const b = el('button', {
      className: 'vl-stage-header__view',
      attrs: { type: 'button', 'aria-pressed': 'false' },
      on: {
        click: () => {
          setValue(o.value);
          opts.views.onChange(o.value);
        },
      },
    }) as HTMLButtonElement;
    if (o.icon) b.append(svgEl(o.icon));
    b.append(el('span', { text: o.label }));
    buttons.set(o.value, b);
    views.append(b);
  }
  setValue(opts.views.value);

  const end = el('div', { className: 'vl-stage-header__end' }, opts.end ?? []);
  const barAttrs: Record<string, string> = { role: 'toolbar' };
  if (opts.label) barAttrs['aria-label'] = opts.label;
  const bar = el('div', { className: 'vl-stage-header__bar', attrs: barAttrs }, [views, end]);
  const below = el('div', { className: 'vl-stage-header__below' }, opts.below ?? []);
  const root = el('div', { className: 'vl-stage-header' }, [bar, below]);
  return {
    root,
    end,
    setValue,
    setViewVisible: (value, on) => {
      const b = buttons.get(value);
      if (b) b.hidden = !on;
    },
  };
}

// ------------------------------------------------------------- preview bar --

export interface PreviewBarToggle {
  id: string;
  label: string;
  pressed: boolean;
  /** The tooltip: what the switch shows, in one sentence. */
  title?: string;
  onToggle(on: boolean): void;
}

/** One mode of a `previewBar()`. */
export interface PreviewBarMode<T extends string = string> extends ModeOption<T> {
  /**
   * A small pill after the label marking the mode as paid ('Pro'): the sparkle and word
   * `button({ badge })` draws, the same element. Default: none, and the mode is built exactly
   * as before.
   */
  badge?: string;
}

export interface PreviewBarOptions<T extends string = string> {
  /** A choice of how the preview is arranged — Assembled / Exploded — drawn as a filled pill. */
  modes?: { options: PreviewBarMode<T>[]; value: T; onChange(value: T): void; label?: string };
  /** On/off switches after a divider, each a dot and its name; the dot fills when on. */
  toggles?: PreviewBarToggle[];
  /** Anything else after a divider, such as a bare slider. */
  extra?: HTMLElement[];
  /** The group's accessible name. */
  label?: string;
}

export interface PreviewBar<T extends string = string> {
  root: HTMLElement;
  /** Reflect a mode set elsewhere. Fires nothing. */
  setValue(value: T): void;
  /** Reflect a switch set elsewhere. Fires nothing. */
  setPressed(id: string, on: boolean): void;
  /** Show or hide a switch: one that does not apply to what is on the stage goes away rather than
   *  greying out, and the divider before the switches goes with the last of them. */
  setToggleVisible(id: string, on: boolean): void;
  /** Give a mode a badge, change its word, or take it away with `null`: a paid mode the user
   *  has since bought. Fires nothing. */
  setBadge(value: T, badge: string | null): void;
  /** Show or hide a mode: one the thing on the stage cannot be shown as (a 2D layout view for a
   *  model with no flat top) goes away rather than greying out. The app moves the value off a
   *  hidden mode itself; this fires nothing. */
  setModeVisible(value: T, on: boolean): void;
}

/**
 * How the preview is shown, as one bar on the stage: the arrangement as a pill pair, then the
 * preview-only switches. Deliberately unlike `modeBar()`: that one says what a CLICK on the model
 * does, this one only changes what you see, and the two sit together on the stage.
 */
export function previewBar<T extends string = string>(opts: PreviewBarOptions<T>): PreviewBar<T> {
  const attrs: Record<string, string> = { role: 'toolbar' };
  if (opts.label) attrs['aria-label'] = opts.label;
  const root = el('div', { className: 'vl-preview-bar', attrs });
  const modeButtons = new Map<T, HTMLButtonElement>();
  const toggleButtons = new Map<string, HTMLButtonElement>();
  const rule = () => el('span', { className: 'vl-preview-bar__rule', attrs: { 'aria-hidden': 'true' } });

  const setValue = (value: T) => {
    for (const [v, b] of modeButtons) {
      b.classList.toggle('is-active', v === value);
      b.setAttribute('aria-pressed', String(v === value));
    }
  };

  if (opts.modes) {
    const modes = opts.modes;
    const groupAttrs: Record<string, string> = { role: 'group' };
    if (modes.label) groupAttrs['aria-label'] = modes.label;
    const group = el('div', { className: 'vl-preview-bar__modes', attrs: groupAttrs });
    for (const m of modes.options) {
      const b = el('button', {
        className: 'vl-preview-bar__btn',
        attrs: { type: 'button', 'aria-pressed': 'false' },
        on: { click: () => { setValue(m.value); modes.onChange(m.value); } },
      }) as HTMLButtonElement;
      if (m.icon) b.append(svgEl(m.icon));
      b.append(document.createTextNode(m.label));
      if (m.badge) b.append(badgePill(m.badge));
      modeButtons.set(m.value, b);
      group.append(b);
    }
    root.append(group);
    setValue(modes.value);
  }

  let toggleRule: HTMLElement | null = null;
  for (const t of opts.toggles ?? []) {
    if (root.childNodes.length && !toggleButtons.size) root.append((toggleRule = rule()));
    const btnAttrs: Record<string, string> = { type: 'button', 'aria-pressed': String(t.pressed) };
    if (t.title) btnAttrs.title = t.title;
    const b = el('button', { className: 'vl-preview-bar__btn vl-preview-bar__toggle', attrs: btnAttrs }) as HTMLButtonElement;
    b.addEventListener('click', () => {
      const on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(on));
      t.onToggle(on);
    });
    b.append(el('span', { className: 'vl-preview-bar__dot', attrs: { 'aria-hidden': 'true' } }), document.createTextNode(t.label));
    toggleButtons.set(t.id, b);
    root.append(b);
  }

  if (opts.extra && opts.extra.length) {
    if (root.childNodes.length) root.append(rule());
    root.append(...opts.extra);
  }

  return {
    root,
    setValue,
    setPressed: (id, on) => toggleButtons.get(id)?.setAttribute('aria-pressed', String(on)),
    setToggleVisible: (id, on) => {
      const b = toggleButtons.get(id);
      if (!b) return;
      b.hidden = !on;
      if (toggleRule) toggleRule.hidden = ![...toggleButtons.values()].some((x) => !x.hidden);
    },
    setBadge: (value, badge) => {
      const b = modeButtons.get(value);
      if (!b) return;
      b.querySelector('.vl-btn__badge')?.remove();
      if (badge) b.append(badgePill(badge));
    },
    setModeVisible: (value, on) => {
      const b = modeButtons.get(value);
      if (b) b.hidden = !on;
    },
  };
}

// ----------------------------------------------------------- stage handle --

export interface StageHandleOptions {
  /** The value it carries, e.g. "29 mm". */
  label: string;
  /** What dragging it does — the tooltip. */
  title: string;
  /** The grip's picture, an SVG string: `ICONS.move` for something that drags every way. Default:
   *  the double arrow of a cut that moves up and down. */
  icon?: string;
  /** Arrow keys while it has focus: +1 for up or right, -1 for down or left. */
  onStep?: (delta: -1 | 1) => void;
}

export type StageHandle = HTMLButtonElement & {
  setLabel(text: string): void;
  /** Hang it off a point on the stage (px from its top-left corner): its left edge a little
   *  right of the point, centred on it vertically. Null hides it. */
  place(at: { x: number; y: number } | null): void;
};

const HANDLE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" ' +
  'stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M7 8l5-5 5 5M7 16l5 5 5-5"/></svg>';

/**
 * A vertical grip on the model itself, with its value on it: "29 mm" on a cut line.
 *
 * A sheet through the model with nothing on it does not look like something to grab, so the
 * only visible way to move a cut used to be a number field. This is the thing to grab. It is
 * placed by whoever owns the 3D maths (the viewer projects the point it hangs off, every
 * frame) and dragged by them too — they listen for `pointerdown` on it. Moved by transform
 * through the CSSOM, never a style attribute, which a strict CSP can forbid.
 */
export function stageHandle(opts: StageHandleOptions): StageHandle {
  const text = el('span', { text: opts.label });
  const node = el('button', {
    className: 'vl-stage-handle',
    attrs: { type: 'button', title: opts.title },
  }, [svgEl(opts.icon ?? HANDLE_ICON), text]) as StageHandle;
  node.hidden = true;
  node.setLabel = (t) => { text.textContent = t; };
  node.place = (at) => {
    node.hidden = !at;
    if (at) node.style.transform = `translate(${Math.round(at.x + 10)}px, ${Math.round(at.y)}px) translateY(-50%)`;
  };
  if (opts.onStep) {
    node.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      opts.onStep!(d);
    });
  }
  return node;
}

// ------------------------------------------------------- stage value box --

export interface StageValueBoxOptions {
  /** The positioned element it floats in; `at` is measured from its top left. */
  host: HTMLElement;
  /** Where to put its middle, px. Held inside the host, clear of its edges. */
  at: readonly [number, number];
  /** What it changes, shown in the box: "Width". */
  label: string;
  value: number;
  /** Shown after the number: "mm". */
  unit?: string;
  /** Fired once with what was typed, if it is a number and a new one. The app clamps it, as it
   *  would a value from anywhere else. */
  onCommit(value: number): void;
}

export interface StageValueBox {
  root: HTMLElement;
  /** Take it away without committing. */
  close(): void;
}

/** The box open in each host: there is one at a time. */
const openBoxes = new WeakMap<HTMLElement, StageValueBox>();

/** Clear of the host's edges, px. */
const VALUE_BOX_MARGIN = 8;

/**
 * A number typed where it is read: a size on the stage, pressed, opens this over it with the number
 * selected. Enter, or pressing anywhere else, commits it; Escape leaves it as it was. The number box
 * is the slider's own.
 */
export function stageValueBox(opts: StageValueBoxOptions): StageValueBox {
  openBoxes.get(opts.host)?.close();
  const name = el('span', { className: 'vl-stage-value__name', text: opts.label, attrs: { id: uid('vl-stage-value') } });
  const { input, fit, show } = valueField(name.id);
  show(String(opts.value));
  const root = el('div', { className: 'vl-stage-value' }, [name, fit]);
  if (opts.unit) root.append(el('span', { className: 'vl-stage-value__unit', text: opts.unit }));

  let done = false;
  const finish = (commit: boolean) => {
    if (done) return;
    done = true;
    if (openBoxes.get(opts.host) === box) openBoxes.delete(opts.host);
    const typed = firstNumber(input.value);
    root.remove();
    if (commit && Number.isFinite(typed) && typed !== opts.value) opts.onCommit(typed);
  };
  const box: StageValueBox = { root, close: () => finish(false) };
  openBoxes.set(opts.host, box);

  input.addEventListener('keydown', (e) => {
    const key = (e as KeyboardEvent).key;
    if (key !== 'Enter' && key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    finish(key === 'Enter');
  });
  input.addEventListener('blur', () => finish(true));

  opts.host.append(root);
  // Through the CSSOM, never a style attribute, which a strict CSP can forbid.
  const hold = (v: number, half: number, size: number) => Math.max(half + VALUE_BOX_MARGIN, Math.min(size - half - VALUE_BOX_MARGIN, v));
  root.style.left = `${Math.round(hold(opts.at[0], root.offsetWidth / 2, opts.host.clientWidth))}px`;
  root.style.top = `${Math.round(hold(opts.at[1], root.offsetHeight / 2, opts.host.clientHeight))}px`;
  input.focus();
  input.select();
  return box;
}

// ------------------------------------------------------------ stage panel --

export interface StagePanelOptions {
  title: string;
  /** Body rows — controls, readouts, whatever the mode edits. */
  body?: (Node | string)[];
  /** Small print at the bottom of the panel. */
  hint?: string;
  /** Panels start hidden unless their mode is already active. */
  open?: boolean;
  /**
   * The title stays for screen readers and comes off the screen: for a panel whose one control
   * names itself (Fold-Up Box's play button and fold scrubber), where a heading over it only made
   * the panel taller, on top of the model. Default false: the title shows.
   */
  titleHidden?: boolean;
}

export interface StagePanel {
  root: HTMLElement;
  /** The element to append extra rows to. */
  body: HTMLElement;
  setOpen(open: boolean): void;
}

/** Bottom-centre floating panel for whatever the current mode is editing. */
export function stagePanel(opts: StagePanelOptions): StagePanel {
  const body = el('div', { className: 'vl-stage-panel__body' }, opts.body ?? []);
  const root = el('div', { className: opts.titleHidden ? 'vl-stage-panel vl-stage-panel--title-hidden' : 'vl-stage-panel' }, [
    el('p', { className: 'vl-stage-panel__title', text: opts.title }),
    body,
  ]);
  if (opts.hint) root.append(el('p', { className: 'vl-stage-panel__hint', text: opts.hint }));
  root.toggleAttribute('hidden', !opts.open);
  return {
    root,
    body,
    setOpen: (open) => root.toggleAttribute('hidden', !open),
  };
}

export interface StepperOptions {
  /** Text between the two buttons, e.g. "2.4 mm". */
  readout?: string;
  onStep: (delta: -1 | 1) => void;
}

export interface Stepper {
  root: HTMLElement;
  setReadout(text: string): void;
  setEnabled(minus: boolean, plus: boolean): void;
}

/** The centred −/+ pair used inside stage panels. */
export function stepper(opts: StepperOptions): Stepper {
  const minus = el('button', {
    className: 'vl-btn vl-btn--icon', text: '−',
    attrs: { type: 'button', 'aria-label': 'Decrease' },
    on: { click: () => opts.onStep(-1) },
  }) as HTMLButtonElement;
  const plus = el('button', {
    className: 'vl-btn vl-btn--icon', text: '+',
    attrs: { type: 'button', 'aria-label': 'Increase' },
    on: { click: () => opts.onStep(1) },
  }) as HTMLButtonElement;
  const readout = el('span', { className: 'vl-stepper__readout', text: opts.readout ?? '' });
  const root = el('div', { className: 'vl-stepper' }, [minus, readout, plus]);
  return {
    root,
    setReadout: (text) => { readout.textContent = text; },
    setEnabled: (m, p) => { minus.disabled = !m; plus.disabled = !p; },
  };
}

// ----------------------------------------------------------------- status --

export type StatusKind = 'idle' | 'busy' | 'warn' | 'error';

export interface StageStatus {
  root: HTMLElement;
  set(text: string, kind?: StatusKind): void;
  /**
   * What a build found: the worst error or warning in its colour, and how many there are when
   * there is more than one. Notes are left to `diagnosticsList()`; with no error or warning the
   * line reads `ok`, the app's own summary of the build.
   *
   * It takes the whole list on purpose. There is no way to hand it one warning, so it cannot
   * show the first of several and say nothing of the rest, which is what six generators did.
   */
  setDiagnostics(list: readonly Diagnostic[], ok: string): void;
  /**
   * A bar under the words, for work long enough to watch: 0–1, or `null` to take it away. While
   * it shows, the card sits in the middle of the stage, a size up, and the views behind it blur.
   */
  setProgress(value: number | null): void;
}

export interface StageStatusOptions {
  /**
   * `'bottom'` (default): the bottom-left corner, the stage's slot for it. `'top'`: the top-left,
   * under the stage label, where the eye enters the frame: for a stage whose bottom centre holds a
   * panel for good (Fold-Up Box's fold scrubber), where on a narrow stage the status line and the
   * panel overlapped every time. Not on a stage whose top-left holds `stageTools()`.
   */
  position?: 'bottom' | 'top';
  /**
   * `setDiagnostics` writes every error and warning, each on a line of its own with its fix,
   * errors first, in the colour of the worst. For an app that shows no `diagnosticsList()`, so
   * the status line is the one place every problem is shown. Default false: the worst one and
   * how many there are.
   */
  every?: boolean;
  /**
   * The message folds behind one small round button instead of lying over the model as text: an
   * "i" for news, a "!" in the warning or error colour for a problem, and only a spinner while
   * busy. Pressing the button opens the whole message under it, one line for each part of it
   * (the parts a message joins with " · "), and `setDiagnostics` hands it every problem, not the
   * worst. The text stays in the live region, so a screen reader still hears it as it arrives.
   * Default false: the line shows its text.
   */
  folded?: boolean;
}

/** Bottom-left one-liner: what the generator is doing, or warning about. A live region, so a
 *  build error or a warning is read out when it appears, not only when someone goes looking. */
export function stageStatus(initial = '', opts: StageStatusOptions = {}): StageStatus {
  if (opts.folded) return foldedStatus(initial, opts);
  // `set()` rewrites the class on every message, so the position goes into the base it starts from.
  const base =
    (opts.position === 'top' ? 'vl-stage-status vl-stage-status--top' : 'vl-stage-status') +
    (opts.every ? ' vl-stage-status--every' : '');
  const root = el('p', {
    className: base,
    text: initial,
    attrs: { role: 'status', 'aria-live': 'polite' },
  });
  // While a bar shows, the words sit in their own span beside it, so new words leave the bar be.
  let bar: ProgressHandle | null = null;
  let words: HTMLElement | null = null;
  const set = (text: string, kind: StatusKind = 'idle') => {
    if (!words) root.textContent = text;
    else if (words.textContent !== text) words.textContent = text;
    root.className =
      base + (kind === 'idle' ? '' : ` vl-stage-status--${kind}`) + (bar ? ' vl-stage-status--progress' : '');
  };
  return {
    root,
    set,
    setProgress(value) {
      if (value === null) {
        if (!words) return;
        root.textContent = words.textContent;
        bar = words = null;
        root.classList.remove('vl-stage-status--progress');
        return;
      }
      if (!bar) {
        bar = progressBar({ label: 'Progress' });
        words = el('span', { text: root.textContent ?? '' });
        root.replaceChildren(words, bar);
        root.classList.add('vl-stage-status--progress');
      }
      bar.setValue(value);
    },
    setDiagnostics(list, ok) {
      const problems = list.filter((d) => d.level !== 'info');
      const worst = problems.find((d) => d.level === 'error') ?? problems[0];
      if (!worst) return set(ok);
      if (opts.every) {
        const lines = [...problems.filter((d) => d.level === 'error'), ...problems.filter((d) => d.level !== 'error')];
        return set(lines.map((d) => (d.fix ? `${d.message} ${d.fix}` : d.message)).join('\n'), worst.level === 'error' ? 'error' : 'warn');
      }
      const count = problems.length > 1 ? `${problems.length} problems · ` : '';
      set(count + worst.message, worst.level === 'error' ? 'error' : 'warn');
    },
  };
}

/** `stageStatus(text, { folded: true })`: the message behind a button. */
function foldedStatus(initial: string, opts: StageStatusOptions): StageStatus {
  const base = `vl-stage-status vl-stage-status--folded${opts.position === 'top' ? ' vl-stage-status--top' : ''}`;
  // The live region: the message itself, read out as it arrives, never painted.
  const said = el('span', { className: 'vl-stage-status__said' });
  const busy = el('span', { className: 'vl-stage-status__busy', attrs: { 'aria-hidden': 'true' } }, [
    el('span', { className: 'vl-busy__spinner' }),
  ]);
  let text = '';
  let shownIcon = ICONS.info;
  let shown: PopoverHandle | null = null;
  const lines = el('div', { className: 'vl-stage-status__lines' });
  const fill = () => lines.replaceChildren(...text.split(' · ').map((line) => el('p', { text: line })));
  const btn = iconButton({
    icon: ICONS.info,
    label: 'Show the message',
    className: 'vl-stage-status__btn',
    onClick: () => {
      if (shown) return shown.close();
      fill();
      shown = popover({ anchor: btn, content: lines, align: 'start', onClose: () => { shown = null; } });
    },
  });
  btn.setAttribute('aria-haspopup', 'dialog');
  const root = el('div', { className: base, attrs: { role: 'status', 'aria-live': 'polite' } }, [said, busy, btn]);

  const set = (next: string, kind: StatusKind = 'idle') => {
    const changed = next !== text;
    text = next;
    said.textContent = next;
    root.className = base + (kind === 'idle' ? '' : ` vl-stage-status--${kind}`);
    busy.hidden = kind !== 'busy';
    btn.hidden = kind === 'busy' || !next;
    root.hidden = kind !== 'busy' && !next;
    // Swapped only when it changes: a status set on every repaint must not rebuild the button.
    const icon = kind === 'warn' || kind === 'error' ? ICONS.alert : ICONS.info;
    if (icon !== shownIcon) btn.setIcon((shownIcon = icon));
    btn.setLabel(kind === 'error' ? 'Show the error' : kind === 'warn' ? 'Show the warning' : 'Show the message');
    // An open message follows the line: rewritten in place, closed when there is none to show.
    if (shown && btn.hidden) shown.close();
    else if (shown && changed) fill();
  };
  set(initial);
  return {
    root,
    set,
    // A folded status shows no bar: while work runs it is the spinner alone ('busy').
    setProgress() {},
    setDiagnostics(list, ok) {
      const problems = list.filter((d) => d.level !== 'info');
      if (!problems.length) return set(ok);
      set(problems.map((d) => d.message).join(' · '), problems.some((d) => d.level === 'error') ? 'error' : 'warn');
    },
  };
}
