import { el, svgNode } from '../dom';
import { groupCaption, noCaption, tagSetter, type TaggedRow } from './controls';
import {
  PROFILE_GAP,
  PROFILE_MAX_POINTS,
  PROFILE_MIN_POINTS,
  cleanOutline,
  cleanProfile,
  outlineXAt,
  profileDepthAt,
  profileOutline,
  samePoints,
  type OutlineRules,
  type ProfilePoint,
  type ProfileValue,
} from './profile-editor-math';

export { profileDepthAt, type ProfilePoint, type ProfileValue } from './profile-editor-math';

/*
  An editor for one repeat of a repeating cross-section: one rib of a pattern. The repeat sits in
  the middle of a wide, short box, the solid under its surface line and the air over it, with
  half of the next repeat drawn faint on each side, so the customer sees how neighbours join.

  Drag a grip to shape it. A grip moves between its neighbours, never past them, and up and down
  between the crest and the deepest. The two end grips are the joins between repeats: they move
  only up and down, and together. Arrow keys move the focused grip 1 % (Shift 5 %), Tab goes from
  grip to grip. A double-click (or a double tap) on the box adds a point there on the curve; on a
  grip, or Delete or Backspace, takes that point away, never below three points or above nine.

  `onInput` fires on every move of a drag and `onCommit` once on release, the split `sliderRow()`
  draws, so an app can build coarsely while dragging and fully on release. A key press, an added
  point and a removed one fire both.

  It is a `ValueRow`, so it goes in an app's `controls` map and `syncControls()` reads it like any
  other control. Round or straight is not a control in here: the app pairs the editor with the
  kit's own `toggleSwitch()`, and `setValue({ points, round })` redraws it.

  The drawing stretches to the box (its lines keep one width) and every grip is placed in percent
  through the CSSOM, so it is right before it is measured and under a policy that refuses style
  attributes. What a press takes is decided here: the nearest grip within reach.

  With `outline`, it edits the half outline of a shape turned round an axis instead, in real
  units and true to scale: a grid, the floor, the axis dashed down the middle, the outline on its
  right and its mirror faint on its left. A point is `[x, y]`, out from the axis and up from the
  floor, and the points rise. A drag snaps to `step` (Shift drags free); the arrow keys move the
  focused grip one step (Shift five). The first point stays on the floor and moves only across;
  the last may be where a neck starts (`neck`). A double-click adds a point on the outline at
  that height, or takes one away. `setTrace()` hands it the shape as it will be made (the curve
  through the points, held to whatever rules the maker has), drawn as the solid; without one it
  draws straight lines between the points.
*/

/** The frame and rules of an outline (`ProfileEditorOptions.outline`), in the points' units. */
export interface ProfileOutlineOptions {
  /** How far from the axis the frame reaches. */
  width: number;
  /** How high it reaches. */
  height: number;
  /** A drag snaps to this, and an arrow key moves a point by it. Default 1. */
  step?: number;
  /** Grid lines this far apart. Default 10. */
  grid?: number;
  /** The fewest and the most points. Default 4 and 10. */
  minPoints?: number;
  maxPoints?: number;
  /** What the units are called, in each grip's description. Default "mm". */
  unit?: string;
  /** The last point is where a neck starts: never nearer the axis than `radius`, and at least
   *  `height` under the frame's top, for the neck the trace draws over it. */
  neck?: { radius: number; height: number };
}

export interface ProfileEditorOptions {
  /** Caption over the box. */
  label?: string;
  /** Optional "?" tooltip next to the caption (implies a caption line). */
  help?: string;
  /** The box's accessible name when there is no label. Default "Profile". */
  ariaLabel?: string;
  /** The profile it starts with. A list it cannot use (see `cleanProfile`) starts it as a V; an
   *  outline it cannot use (see `cleanOutline`), as a straight-sided one. */
  points: readonly (readonly [number, number])[];
  /** A smooth curve through the points instead of straight lines. Default false. With `outline`
   *  it is carried in the value for the maker, which draws the curve with `setTrace()`. */
  round?: boolean;
  /** Edit a turned outline in real units instead of one repeat of a profile. Default: off. */
  outline?: ProfileOutlineOptions;
  /** Every change: each move of a drag, a key press, a point added or taken away. */
  onInput?: (value: ProfileValue) => void;
  /** The customer has let go: a drag released, a key press, a point added or taken away. */
  onCommit?: (value: ProfileValue) => void;
}

/** What `setValue` takes: `round` left out keeps the one shown. */
export interface ProfileInput {
  points: readonly (readonly [number, number])[];
  round?: boolean;
}

export type ProfileEditorHandle = TaggedRow<ProfileValue> & {
  /**
   * Show this profile, clamped to the rules (`cleanProfile`, or `cleanOutline`); a list with no
   * profile in it keeps the one shown. Does not fire `onInput` unless `notify`. A profile that
   * kept the rules is handed back by `getValue()` as the very object given, so `syncControls()`
   * sees no change.
   */
  setValue(value: ProfileInput, notify?: boolean): void;
  /** Outline only: the shape the points make as it will be made, `[x, y]` rising from the
   *  floor, drawn as the solid with its mirror; null draws straight lines through the points.
   *  Hand it a new one on every `onInput`. */
  setTrace(line: readonly (readonly [number, number])[] | null): void;
  /** Outline only: a new frame (a new Size, say). The points are pulled into it; nothing fires. */
  setFrame(frame: { width: number; height: number }): void;
};

/** Half a repeat drawn faint each side of the one being edited. */
const SIDE = 0.5;
/** Room over the crest and under the deepest, as a share of the box's height. */
const PAD = 0.16;
/** How far from a grip a press still takes it, px: a 24 px target for a mouse, 44 px for a finger. */
const REACH_MOUSE = 12;
const REACH_TOUCH = 22;
/** Two presses this close in time, and within reach of each other, are a double press. */
const DOUBLE_MS = 400;
const KEY_STEP = 0.01;
const KEY_STEP_SHIFT = 0.05;
/** Up is shallower: depth 0 is drawn at the top. */
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const FALLBACK: ProfilePoint[] = [[0, 0], [0.5, 1], [1, 0]];

/** Across the box, 0..1, of a place `u` repeats along. */
const xOf = (u: number) => (u + SIDE) / (1 + 2 * SIDE);
/** Down the box, 0..1, of a depth. */
const yOf = (d: number) => PAD + d * (1 - 2 * PAD);
const pct = (v: number) => `${+(v * 100).toFixed(4)}%`;
const n3 = (v: number) => +v.toFixed(3);
/** Edits are kept to four places: a key press of 0.01 adds no float fuzz to a saved profile. */
const round4 = (v: number) => Math.round(v * 1e4) / 1e4;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The solid under a stretch of surface, and the surface line itself, in the box's 0..100. */
function pieces(line: ProfilePoint[]): { solid: string; surface: string } {
  const at = line.map(([u, d]) => `${n3(xOf(u) * 100)} ${n3(yOf(d) * 100)}`);
  const left = n3(xOf(line[0]![0]) * 100);
  const right = n3(xOf(line[line.length - 1]![0]) * 100);
  return { solid: `M${left} 100L${at.join('L')}L${right} 100Z`, surface: `M${at.join('L')}` };
}

/* ------------------------------------------------------------------ outline mode -- */

/** Room under the floor, as a share of the frame's height, so the floor line shows. */
const OUTLINE_FLOOR = 0.04;
/** At most this many labels up the side; more grid lines than that are labelled every other. */
const OUTLINE_TICKS = 8;
const OUTLINE_FALLBACK = (w: number, h: number): ProfilePoint[] => [[w / 2, 0], [w * 0.8, h / 3], [w * 0.8, (2 * h) / 3], [w / 4, h]];
/** Outline edits are kept to two places of the unit: no float fuzz in a saved outline. */
const round2 = (v: number) => Math.round(v * 100) / 100;

/** An outline's frame and rules, resolved; the box is the frame mirrored round the axis, with a
 *  little room under the floor. */
interface Frame extends OutlineRules {
  step: number;
  grid: number;
  unit: string;
  /** Room under the floor, units. */
  pad: number;
}

function frameOf(o: ProfileOutlineOptions): Frame {
  return {
    width: o.width,
    height: o.height,
    minPoints: o.minPoints ?? 4,
    maxPoints: o.maxPoints ?? 10,
    neck: o.neck ?? null,
    step: o.step ?? 1,
    grid: o.grid ?? 10,
    unit: o.unit ?? 'mm',
    pad: OUTLINE_FLOOR * o.height,
  };
}

/** The solid between the axis and a line, and the line, in the frame's units (y drawn upward). */
function outlinePieces(line: readonly (readonly number[])[], side: 1 | -1): { solid: string; surface: string } {
  const at = line.map(([x, y]) => `${n3(side * x!)} ${n3(-y!)}`);
  const y0 = n3(-line[0]![1]!);
  const y1 = n3(-line[line.length - 1]![1]!);
  return { solid: `M0 ${y0}L${at.join('L')}L0 ${y1}Z`, surface: `M${at.join('L')}` };
}

export function profileEditor(opts: ProfileEditorOptions): ProfileEditorHandle {
  let frame: Frame | null = opts.outline ? frameOf(opts.outline) : null;
  const clean = (points: unknown) => (frame ? cleanOutline(points, frame) : cleanProfile(points));
  let pts: ProfilePoint[] = clean(opts.points) ??(frame ? OUTLINE_FALLBACK(frame.width, frame.height) : FALLBACK.map((p): ProfilePoint => [p[0], p[1]]));
  let round = opts.round ?? false;
  /** What `getValue()` hands out. Never changed in place: every edit makes a new one. */
  let value: ProfileValue = { points: pts.map((p): ProfilePoint => [p[0], p[1]]), round };
  let disabled = false;
  /** Outline only: the shape as it will be made, or null. */
  let trace: ProfilePoint[] | null = null;

  const solid = svgNode('path', { class: 'vl-profile-editor__solid' });
  const solidFaint = svgNode('path', { class: 'vl-profile-editor__solid vl-profile-editor__solid--faint' });
  const surface = svgNode('path', { class: 'vl-profile-editor__surface' });
  const surfaceFaint = svgNode('path', { class: 'vl-profile-editor__surface vl-profile-editor__surface--faint' });
  // Outline only: the grid, the floor and the axis, under the drawing.
  const grid = frame ? svgNode('path', { class: 'vl-profile-editor__grid' }) : null;
  const floor = frame ? svgNode('path', { class: 'vl-profile-editor__floor' }) : null;
  const axis = frame ? svgNode('path', { class: 'vl-profile-editor__axis' }) : null;
  const art = svgNode(
    'svg',
    { class: 'vl-profile-editor__art', viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' },
    grid && floor && axis ? [grid, floor, solidFaint, solid, surfaceFaint, surface, axis] : [solidFaint, solid, surfaceFaint, surface],
  );
  const box = el('div', { className: 'vl-profile-editor__box', attrs: { role: 'group' } }, [art]);
  const root = el('div', { className: frame ? 'vl-control vl-profile-editor vl-profile-editor--outline' : 'vl-control vl-profile-editor' }) as unknown as ProfileEditorHandle;
  if (opts.label || opts.help) {
    const cap = groupCaption(opts.label, opts.help);
    root.append(cap.line);
    root.setTag = tagSetter((slot) => cap.line.append(slot), cap.line);
    if (opts.label) box.setAttribute('aria-labelledby', cap.textId);
  } else {
    root.setTag = noCaption('profileEditor');
  }
  if (!box.hasAttribute('aria-labelledby')) box.setAttribute('aria-label', opts.ariaLabel ?? 'Profile');
  root.append(box);

  let grips: HTMLElement[] = [];
  /** Outline only: the labels up the side. */
  let ticks: HTMLElement[] = [];

  /** Where a point is drawn, as shares of the box across and down. */
  const boxAt = (p: readonly number[]): [number, number] =>
    frame ? [(p[0]! + frame.width) / (2 * frame.width), (frame.height - p[1]!) / (frame.height + frame.pad)] : [xOf(p[0]!), yOf(p[1]!)];

  /** One grip per point, in order, so Tab walks them left to right. Keeps the focus on the same
   *  place in the list when the count changes under it. */
  const syncGrips = () => {
    if (grips.length === pts.length) return;
    const focused = grips.indexOf(document.activeElement as HTMLElement);
    for (const g of grips) g.remove();
    grips = pts.map(() =>
      el('div', {
        className: 'vl-profile-editor__grip',
        attrs: { role: 'slider', tabindex: disabled ? '-1' : '0', 'aria-orientation': 'vertical', 'aria-valuemin': '0', 'aria-valuemax': '100' },
      }),
    );
    if (frame) {
      // The first point stays on the floor and moves across; the last moves anywhere.
      grips[0]!.classList.add('vl-profile-editor__grip--floor');
    } else {
      grips[0]!.classList.add('vl-profile-editor__grip--end');
      grips[grips.length - 1]!.classList.add('vl-profile-editor__grip--end');
    }
    box.append(...grips);
    if (focused >= 0) focusGrip(Math.min(focused, grips.length - 1));
  };

  /** Outline only: the box to the frame's proportions, the drawing in its units, the grid, the
   *  floor, the axis and the labels up the side. */
  const layoutFrame = () => {
    if (!frame || !grid || !floor || !axis) return;
    const { width: W, height: H, pad, grid: step } = frame;
    box.style.setProperty('--vl-profile-ratio', String(+((2 * W) / (H + pad)).toFixed(5)));
    art.setAttribute('viewBox', `${n3(-W)} ${n3(-H)} ${n3(2 * W)} ${n3(H + pad)}`);
    const lines: string[] = [];
    for (let x = step; x < W; x += step) lines.push(`M${n3(x)} ${n3(-H)}V${n3(pad)}M${n3(-x)} ${n3(-H)}V${n3(pad)}`);
    for (let y = step; y < H; y += step) lines.push(`M${n3(-W)} ${n3(-y)}H${n3(W)}`);
    grid.setAttribute('d', lines.join(''));
    floor.setAttribute('d', `M${n3(-W)} 0H${n3(W)}`);
    axis.setAttribute('d', `M0 ${n3(-H)}V${n3(pad)}`);
    for (const t of ticks) t.remove();
    const every = step * Math.max(1, Math.ceil(H / step / OUTLINE_TICKS));
    ticks = [];
    for (let y = every; y < H - every / 4; y += every) {
      const t = el('span', { className: 'vl-profile-editor__tick', text: String(+y.toFixed(2)), attrs: { 'aria-hidden': 'true' } });
      t.style.top = pct(boxAt([0, y])[1]);
      ticks.push(t);
    }
    box.append(...ticks);
  };

  const paint = () => {
    if (frame) {
      const line = trace ?? pts;
      const right = outlinePieces(line, 1);
      const left = outlinePieces(line, -1);
      solid.setAttribute('d', right.solid);
      surface.setAttribute('d', right.surface);
      solidFaint.setAttribute('d', left.solid);
      surfaceFaint.setAttribute('d', left.surface);
      const u = frame.unit;
      pts.forEach((p, i) => {
        const g = grips[i]!;
        const [fx, fy] = boxAt(p);
        g.style.left = pct(fx);
        g.style.top = pct(fy);
        g.setAttribute('aria-label', `Point ${i + 1} of ${pts.length}`);
        g.setAttribute('aria-valuemax', String(+frame!.height.toFixed(2)));
        g.setAttribute('aria-valuenow', String(+p[1].toFixed(2)));
        g.setAttribute('aria-valuetext', `${+p[1].toFixed(1)} ${u} up, ${+p[0].toFixed(1)} ${u} out`);
      });
      return;
    }
    const mid = pieces(profileOutline(value, 0, 1));
    const before = pieces(profileOutline(value, -SIDE, 0));
    const after = pieces(profileOutline(value, 1, 1 + SIDE));
    solid.setAttribute('d', mid.solid);
    surface.setAttribute('d', mid.surface);
    solidFaint.setAttribute('d', `${before.solid}${after.solid}`);
    surfaceFaint.setAttribute('d', `${before.surface}${after.surface}`);
    pts.forEach(([u, d], i) => {
      const g = grips[i]!;
      g.style.left = pct(xOf(u));
      g.style.top = pct(yOf(d));
      const deep = Math.round(d * 100);
      g.setAttribute('aria-label', `Point ${i + 1} of ${pts.length}`);
      g.setAttribute('aria-valuenow', String(deep));
      g.setAttribute('aria-valuetext', `${deep} % deep`);
    });
  };

  /** The points changed: a new value to hand out, and the drawing to match. */
  const edited = () => {
    value = { points: pts.map((p): ProfilePoint => [p[0], p[1]]), round };
    syncGrips();
    paint();
  };
  const tell = (commit: boolean) => {
    opts.onInput?.(value);
    if (commit) opts.onCommit?.(value);
  };

  function focusGrip(i: number) {
    grips[i]?.focus({ preventScroll: true });
  }

  /** Outline only: put point i at (x, y), snapped to the step unless `free`, inside its rules: in
   *  the frame, at least a step above the point under it and below the one over it, the first on
   *  the floor, the last out to the neck and under it. Whether anything moved. */
  const placeAt = (f: Frame, i: number, x: number, y: number, free: boolean): boolean => {
    const last = pts.length - 1;
    const snap = (v: number) => round2(free ? v : Math.round(v / f.step) * f.step);
    const across = clamp(snap(x), i === last && f.neck ? Math.min(f.neck.radius, f.width) : 0, f.width);
    let up = 0;
    if (i > 0) {
      const lo = pts[i - 1]![1] + f.step;
      const hi = i === last ? f.height - (f.neck?.height ?? 0) : pts[i + 1]![1] - f.step;
      // Squeezed between its neighbours with no room: it stays where it is, up and down.
      up = lo <= hi ? clamp(snap(y), lo, hi) : pts[i]![1];
    }
    if (across === pts[i]![0] && up === pts[i]![1]) return false;
    pts[i] = [across, up];
    edited();
    return true;
  };

  /** Put point i at (u, d) inside its rules. The joins move only up and down, and together.
   *  Whether anything moved. */
  const moveTo = (i: number, u: number, d: number, free = false): boolean => {
    if (frame) return placeAt(frame, i, u, d, free);
    const last = pts.length - 1;
    const depth = round4(clamp(d, 0, 1));
    if (i === 0 || i === last) {
      if (depth === pts[0]![1]) return false;
      pts[0] = [0, depth];
      pts[last] = [1, depth];
    } else {
      const across = round4(clamp(u, pts[i - 1]![0] + PROFILE_GAP, pts[i + 1]![0] - PROFILE_GAP));
      if (across === pts[i]![0] && depth === pts[i]![1]) return false;
      pts[i] = [across, depth];
    }
    edited();
    return true;
  };

  /** Outline only: a point at height `y` (snapped) on the outline as drawn, so adding one changes
   *  nothing until it is moved. Not within a step of another point, not past the ends. */
  const addOnOutline = (f: Frame, y: number): boolean => {
    const up = round2(Math.round(y / f.step) * f.step);
    if (pts.length >= f.maxPoints) return false;
    const i = pts.findIndex((p) => p[1] > up);
    if (i <= 0 || up - pts[i - 1]![1] < f.step || pts[i]![1] - up < f.step) return false;
    pts.splice(i, 0, [round2(outlineXAt(trace ?? pts, up)), up]);
    edited();
    focusGrip(i);
    return true;
  };

  /** A point at `u` on the curve as drawn, so adding one changes nothing until it is moved. */
  const addAt = (u: number): boolean => {
    if (pts.length >= PROFILE_MAX_POINTS || u <= 0 || u >= 1) return false;
    const i = pts.findIndex((p) => p[0] > u);
    if (u - pts[i - 1]![0] < PROFILE_GAP || pts[i]![0] - u < PROFILE_GAP) return false;
    pts.splice(i, 0, [round4(u), round4(profileDepthAt(value, u))]);
    edited();
    focusGrip(i);
    return true;
  };

  const removeAt = (i: number): boolean => {
    if (i <= 0 || i >= pts.length - 1 || pts.length <= (frame ? frame.minPoints : PROFILE_MIN_POINTS)) return false;
    pts.splice(i, 1);
    edited();
    focusGrip(i - 1);
    return true;
  };

  // ---------------------------------------------------------------------- pointer --
  let drag: { pointer: number; index: number; u: number; d: number; x: number; y: number; moved: boolean } | null = null;
  let lastPress: { time: number; x: number; y: number } | null = null;

  /** The grip nearest a point on the page, within `reach` px of it, or -1. */
  const nearest = (r: DOMRect, x: number, y: number, reach: number): number => {
    let best = -1;
    let bestDist = reach;
    pts.forEach((p, i) => {
      const [fx, fy] = boxAt(p);
      const dist = Math.hypot(r.left + fx * r.width - x, r.top + fy * r.height - y);
      if (dist <= bestDist) {
        best = i;
        bestDist = dist;
      }
    });
    return best;
  };

  box.addEventListener('pointerdown', (ev) => {
    const e = ev as PointerEvent;
    if (disabled || drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const r = box.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return;
    const mouse = e.pointerType === 'mouse';
    const reach = mouse ? REACH_MOUSE : REACH_TOUCH;
    /* A finger takes a grip only on the grip (its reach in the stylesheet is what stops the page
       scrolling); anywhere else on the box the page scrolls as usual. */
    const onGrip = grips.indexOf((e.target as Element | null)?.closest?.('.vl-profile-editor__grip') as HTMLElement);
    let index = mouse || onGrip >= 0 ? nearest(r, e.clientX, e.clientY, reach) : -1;
    if (index < 0) index = onGrip;

    const time = typeof e.timeStamp === 'number' ? e.timeStamp : performance.now();
    const double = !!lastPress && time - lastPress.time < DOUBLE_MS && Math.hypot(e.clientX - lastPress.x, e.clientY - lastPress.y) <= reach;
    lastPress = double ? null : { time, x: e.clientX, y: e.clientY };
    if (double) {
      e.preventDefault();
      let done = false;
      if (index >= 0) done = removeAt(index);
      else if (!frame) done = addAt(((e.clientX - r.left) / r.width) * (1 + 2 * SIDE) - SIDE);
      // On an outline, a press on its own side adds at that height; the mirror adds nothing.
      else if (e.clientX - r.left >= r.width / 2) done = addOnOutline(frame, frame.height - ((e.clientY - r.top) / r.height) * (frame.height + frame.pad));
      if (done) tell(true);
      return;
    }
    if (index < 0) return;
    e.preventDefault();
    focusGrip(index);
    const [u, d] = pts[index]!;
    drag = { pointer: e.pointerId, index, u, d, x: e.clientX, y: e.clientY, moved: false };
    try {
      grips[index]!.setPointerCapture?.(e.pointerId);
    } catch {
      /* Not captured: the drag still follows the pointer while it is over the box. */
    }
  });

  box.addEventListener('pointermove', (ev) => {
    const e = ev as PointerEvent;
    if (!drag || e.pointerId !== drag.pointer) return;
    const r = box.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return;
    if (frame) {
      // Up the screen is up the outline. Shift drags free of the step.
      const dx = ((e.clientX - drag.x) / r.width) * 2 * frame.width;
      const dy = (-(e.clientY - drag.y) / r.height) * (frame.height + frame.pad);
      if (!moveTo(drag.index, drag.u + dx, drag.d + dy, !!e.shiftKey)) return;
    } else {
      const du = ((e.clientX - drag.x) / r.width) * (1 + 2 * SIDE);
      const dd = (e.clientY - drag.y) / (r.height * (1 - 2 * PAD));
      if (!moveTo(drag.index, drag.u + du, drag.d + dd)) return;
    }
    drag.moved = true;
    // A press that dragged is not the first half of a double press.
    lastPress = null;
    tell(false);
  });

  const letGo = (ev: Event) => {
    const e = ev as PointerEvent;
    if (!drag || e.pointerId !== drag.pointer) return;
    const { moved, index } = drag;
    drag = null;
    if (grips[index]?.hasPointerCapture?.(e.pointerId)) grips[index]!.releasePointerCapture(e.pointerId);
    if (moved) opts.onCommit?.(value);
  };
  box.addEventListener('pointerup', letGo);
  box.addEventListener('pointercancel', letGo);

  // --------------------------------------------------------------------- keyboard --
  box.addEventListener('keydown', (ev) => {
    const e = ev as KeyboardEvent;
    const i = grips.indexOf(e.target as HTMLElement);
    if (i < 0 || disabled) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      if (removeAt(i)) tell(true);
      return;
    }
    const dir = ARROWS[e.key];
    if (!dir) return;
    e.preventDefault();
    e.stopPropagation();
    if (frame) {
      // One step (Shift: five) along the arrow, onto the grid; up is up. The other way stays put.
      const s = (e.shiftKey ? 5 : 1) * frame.step;
      const onGrid = (v: number, d: number) => (d ? Math.round((v + d * s) / frame!.step) * frame!.step : v);
      if (moveTo(i, onGrid(pts[i]![0], dir[0]), onGrid(pts[i]![1], -dir[1]), true)) tell(true);
      return;
    }
    const step = e.shiftKey ? KEY_STEP_SHIFT : KEY_STEP;
    if (moveTo(i, pts[i]![0] + dir[0] * step, pts[i]![1] + dir[1] * step)) tell(true);
  });

  // ------------------------------------------------------------------------ value --
  root.setValue = (next: ProfileInput, notify = false) => {
    const cleaned = clean(next?.points);
    if (typeof next?.round === 'boolean') round = next.round;
    if (cleaned) pts = cleaned;
    // A drag cannot go on over a different list of points.
    if (drag && pts.length !== grips.length) drag = null;
    const kept = !!cleaned && next.round === round && samePoints(cleaned, next.points);
    value = kept ? (next as ProfileValue) : { points: pts.map((p): ProfilePoint => [p[0], p[1]]), round };
    syncGrips();
    paint();
    if (notify) opts.onInput?.(value);
  };
  root.getValue = () => value;
  root.setDisabled = (off: boolean) => {
    disabled = off;
    if (off) drag = null;
    root.classList.toggle('vl-control--disabled', off);
    root.setAttribute('aria-disabled', String(off));
    for (const g of grips) g.setAttribute('tabindex', off ? '-1' : '0');
  };
  root.setTrace = (line) => {
    if (!frame) return;
    const kept = (line ?? []).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    trace = kept.length >= 2 ? kept.map((p): ProfilePoint => [p[0], p[1]]) : null;
    paint();
  };
  root.setFrame = (next) => {
    if (!frame || !(next.width > 0 && next.height > 0)) return;
    frame = { ...frame, width: next.width, height: next.height, pad: OUTLINE_FLOOR * next.height };
    drag = null;
    const fitted = cleanOutline(pts, frame);
    if (fitted) pts = fitted;
    value = samePoints(pts, value.points) ? value : { points: pts.map((p): ProfilePoint => [p[0], p[1]]), round };
    layoutFrame();
    syncGrips();
    paint();
  };

  layoutFrame();
  syncGrips();
  paint();
  return root;
}
