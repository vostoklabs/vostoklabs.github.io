/**
 * The image import wizard: prepare a raster image (PNG/JPG/WebP) and see the traced multi-colour
 * print shapes before putting them onto the model.
 *
 * Built on `splitDialog()`, matching `openSvgImport()` in structure and keeping `@vostok/ui-kit`
 * free of any tracer dependency: the caller supplies `renderOriginal` (adjusted image canvas) and
 * `trace` (traced paths + detected colours), and this window owns the layout, view switch, crop
 * box, zoom and pan, controls, filament mapping, and modal lifecycle. With `markAt` a tap on the
 * result marks a part, and a button takes it out or brings it back; the caller says what a tap
 * marks, and gets the changes back as places in the picture (`state.edits`).
 */
import { el } from '../dom';
import { ICONS } from '../icons';
import { button, buttonRow, iconButton } from './button';
import { segmentedControl, sliderRow, stepperRow, toggleSwitch } from './controls';
import { cropBox, FULL_CROP, sameCrop, type CropRect } from './crop-box';
import { FILAMENTS, paletteRow } from './filament';
import { collapsibleSection } from './section';
import { splitDialog } from './split-dialog';
import { zoomControl } from './zoom-control';

const NS = 'http://www.w3.org/2000/svg';

export interface ImageImportTone {
  contrast: number;
  exposure: number;
  saturation: number;
  brightness: number;
}

/** A part taken out of the picture, or put back: the place that was tapped, as fractions 0..1 of
 *  the picture's width and height. A place, never a traced shape, so it still means the same part
 *  after the colours or the smoothing change. */
export interface ImageImportEdit {
  op: 'remove' | 'restore';
  x: number;
  y: number;
}

export interface ImageImportState {
  colours: number;
  removeBg: boolean;
  smoothing: number;
  crop: CropRect | null;
  tone: ImageImportTone;
  /** What was taken out or put back, in the order it was done. Only ever filled when the caller
   *  gives `markAt`; the window always hands back an array. */
  edits?: ImageImportEdit[];
}

/** What a tap on the result marked. */
export interface ImageImportMark {
  /** What the button does with it: take the part out, or bring it back. */
  op: 'remove' | 'restore';
  /** The change kept when the button is pressed. */
  edit: ImageImportEdit;
  /** The part as a picture, and the box it covers in the units of the trace's `viewBox`. */
  image: HTMLCanvasElement;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageImportLayer {
  /** Path data for this colour's traced rings (rendered with `evenodd`). */
  d: string;
  /** Detected colour in the source image, `#rrggbb`. */
  detected: string;
  /** Suggested or chosen filament hex, `#rrggbb`. */
  colour: string;
}

export interface ImageImportTrace {
  viewBox: string;
  layers: ImageImportLayer[];
  summary?: string;
}

export interface ImageImportResult {
  state: ImageImportState;
  /** Final filament hex chosen for each traced layer, in layer order. */
  colours: string[];
  /** The filament colours picked in the window, keyed by the layer's detected colour (lower
   *  case). Hand it back as `initialColourPicks` on reopening: unlike `colours`, it still fits
   *  when the trace comes back in another order or with another number of colours. */
  colourPicks: Record<string, string>;
}

export interface ImageImportOptions {
  /** File name shown in the dialog heading: "Prepare <name>". */
  name: string;
  /** Starting settings (for a first import or when reopening on the same picture). */
  initial?: Partial<ImageImportState>;
  /** Starting filament colour overrides, by layer index of the first trace, when reopening. */
  initialColours?: string[];
  /** Starting filament colour picks keyed by detected colour (`colourPicks` of an earlier
   *  result). Wins over `initialColours` for a layer both name. */
  initialColourPicks?: Record<string, string>;
  /** Colour count bounds. Default 2..4. */
  minColours?: number;
  maxColours?: number;
  /** Render the tone-adjusted source picture into a canvas for the Original + Crop view. */
  renderOriginal: (tone: ImageImportTone) => HTMLCanvasElement;
  /** Trace the picture with the current wizard state; return null when nothing printable was found. */
  trace: (state: ImageImportState) => ImageImportTrace | null;
  /** Primary button label. Default "Use image". */
  confirmLabel?: string;
  /** What a tap on the result marks at (`x`, `y`), in the units of the last trace's `viewBox`: a
   *  part to take out, a part to bring back, or nothing. With it the result takes taps and
   *  `state.edits` carries what was changed; without it the window is as it always was. */
  markAt?: (state: ImageImportState, x: number, y: number) => ImageImportMark | null;
  /** The most changes a picture keeps. Default 200. */
  maxEdits?: number;
  /**
   * Open on the picture itself with its crop frame, and an OK button: the picture is cropped
   * first, then OK traces it and moves on to the result with its colours. For a picture just
   * brought in, where what part of it to use is the first question. Default false: the window
   * opens on the result, as it always has.
   */
  startWithCrop?: boolean;
}

const CROP_HINT = 'Drag the corners or edges to crop.';
const CROP_FIRST_HINT = 'Drag the corners or edges to crop, then press OK.';
const CROP_FIRST_NOTE = 'Crop the picture to the part you want on your design, then press OK to see how it prints.';
const RESULT_HINT = 'Preview of the traced print layers.';
const TAP_HINT = 'Tap a part to remove it, or an empty spot to bring it back.';
/** A press that moved less than this, in px, is a tap; more is a pan. */
const TAP_SLOP = 4;

/** A viewBox as numbers. A broken one reads as a unit square, so nothing divides by zero. */
function viewBoxOf(viewBox: string): { x: number; y: number; w: number; h: number } {
  const [x, y, w, h] = viewBox.trim().split(/[\s,]+/).map(Number);
  return w! > 0 && h! > 0 && Number.isFinite(x! + y!) ? { x: x!, y: y!, w: w!, h: h! } : { x: 0, y: 0, w: 1, h: 1 };
}

/** Whether the point (`x`, `y`), in viewBox units, is on a painted pixel of the mark. */
function onMark(mark: ImageImportMark, x: number, y: number): boolean {
  const u = (x - mark.x) / mark.width;
  const v = (y - mark.y) / mark.height;
  if (!(u >= 0 && u < 1 && v >= 0 && v < 1)) return false;
  try {
    const px = mark.image.getContext('2d')?.getImageData(Math.floor(u * mark.image.width), Math.floor(v * mark.image.height), 1, 1);
    return !!px && px.data[3]! > 0;
  } catch {
    return false;
  }
}

/** A pick is keyed by its detected colour, written one way so `#ABCDEF` and `#abcdef` meet. */
const colourKey = (hex: string) => hex.trim().toLowerCase();

function renderTraceSvg(traced: ImageImportTrace, colourFor: (layer: ImageImportLayer) => string): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', traced.viewBox);
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  for (const layer of traced.layers) {
    if (!layer.d) continue;
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', layer.d);
    path.setAttribute('fill', colourFor(layer));
    path.setAttribute('fill-rule', 'evenodd');
    svg.appendChild(path);
  }
  return svg;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 8;
/** How fast the wheel zooms: one notch (deltaY 100) is about 1.13x. */
const WHEEL_RATE = 0.0012;

/**
 * Zoom and pan for the preview: `layer` is scaled and moved inside `surface`, which clips it.
 * The wheel zooms about the pointer, a drag pans while zoomed in, two fingers pinch. Panning is
 * held so the picture's box never leaves the frame, which also brings it back to the centre as
 * it zooms out to 1x. A press the crop box takes never reaches here: it stops its own presses.
 */
function zoomPan(surface: HTMLElement, layer: HTMLElement, skip: HTMLElement, onChange: (zoom: number) => void) {
  let scale = 1;
  let tx = 0;
  let ty = 0;

  const apply = () => {
    // The farthest the scaled box can move before an edge comes inside the frame.
    const maxX = ((scale - 1) * (layer.clientWidth || 0)) / 2;
    const maxY = ((scale - 1) * (layer.clientHeight || 0)) / 2;
    tx = Math.max(-maxX, Math.min(maxX, tx));
    ty = Math.max(-maxY, Math.min(maxY, ty));
    layer.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    // The crop box's grips divide by this, so they stay one size on screen at any zoom.
    layer.style.setProperty('--vl-zoom', String(scale));
    surface.classList.toggle('vl-imgprev__surface--zoomed', scale > MIN_ZOOM);
    onChange(scale);
  };

  /** Zoom by `factor` keeping the point at (x, y), from the frame's centre, where it is. */
  const zoomAt = (factor: number, x = 0, y = 0) => {
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale * factor));
    const ratio = next / scale;
    tx = x - (x - tx) * ratio;
    ty = y - (y - ty) * ratio;
    scale = next;
    apply();
  };

  const fit = () => {
    scale = 1;
    tx = 0;
    ty = 0;
    apply();
  };

  const fromCentre = (clientX: number, clientY: number) => {
    const r = surface.getBoundingClientRect();
    return { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 };
  };

  surface.addEventListener(
    'wheel',
    (e: WheelEvent) => {
      e.preventDefault();
      const at = fromCentre(e.clientX, e.clientY);
      zoomAt(Math.exp(-e.deltaY * WHEEL_RATE), at.x, at.y);
    },
    { passive: false },
  );

  const pointers = new Map<number, { x: number; y: number }>();
  /** The pinch as it stood at the last move: finger spread and midpoint. */
  let pinch: { dist: number; x: number; y: number } | null = null;
  const pinchNow = () => {
    const [a, b] = [...pointers.values()];
    return { dist: Math.hypot(a!.x - b!.x, a!.y - b!.y), x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 };
  };

  surface.addEventListener('pointerdown', (e: PointerEvent) => {
    if (skip.contains(e.target as Node)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      surface.setPointerCapture?.(e.pointerId);
    } catch {
      /* A pointer the browser will not capture still pans while it is over the frame. */
    }
    pinch = pointers.size === 2 ? pinchNow() : null;
  });
  surface.addEventListener('pointermove', (e: PointerEvent) => {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    last.x = e.clientX;
    last.y = e.clientY;
    if (pointers.size >= 2 && pinch) {
      const now = pinchNow();
      const at = fromCentre(now.x, now.y);
      tx += now.x - pinch.x;
      ty += now.y - pinch.y;
      if (pinch.dist > 0) zoomAt(now.dist / pinch.dist, at.x, at.y);
      else apply();
      pinch = now;
      return;
    }
    if (scale <= MIN_ZOOM || (dx === 0 && dy === 0)) return;
    surface.classList.add('vl-imgprev__surface--panning');
    tx += dx;
    ty += dy;
    apply();
  });
  const lift = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    pinch = pointers.size === 2 ? pinchNow() : null;
    if (pointers.size === 0) surface.classList.remove('vl-imgprev__surface--panning');
  };
  surface.addEventListener('pointerup', lift);
  surface.addEventListener('pointercancel', lift);

  apply();
  return { zoomAt, fit };
}

export function openImageImport(opts: ImageImportOptions): Promise<ImageImportResult | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: ImageImportResult | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const minColours = opts.minColours ?? 2;
    const maxColours = opts.maxColours ?? 4;
    const state: ImageImportState = {
      colours: Math.max(minColours, Math.min(maxColours, opts.initial?.colours ?? 3)),
      removeBg: opts.initial?.removeBg ?? true,
      smoothing: opts.initial?.smoothing ?? 2,
      crop: opts.initial?.crop ? { ...opts.initial.crop } : null,
      tone: {
        contrast: opts.initial?.tone?.contrast ?? 0,
        exposure: opts.initial?.tone?.exposure ?? 0,
        saturation: opts.initial?.tone?.saturation ?? 0,
        brightness: opts.initial?.tone?.brightness ?? 0,
      },
    };
    /** What was taken out or put back, oldest first. */
    const edits: ImageImportEdit[] = (opts.initial?.edits ?? []).map((e) => ({ ...e }));
    const maxEdits = opts.maxEdits ?? 200;
    /** The state as the caller gets it: its own copy, so nothing it keeps changes under it. */
    const snapshot = (): ImageImportState => ({
      ...state,
      crop: state.crop ? { ...state.crop } : null,
      tone: { ...state.tone },
      edits: edits.map((e) => ({ ...e })),
    });

    let view: 'result' | 'original' = opts.startWithCrop ? 'original' : 'result';
    /** The window opened on the crop (`startWithCrop`) and OK has not been pressed yet. */
    let cropStep = !!opts.startWithCrop;
    let lastTrace: ImageImportTrace | null = null;
    /** The part a tap marked; any new trace takes it off, since it was cut from the last one. */
    let mark: ImageImportMark | null = null;
    /* The filament picked for a traced colour, keyed by the colour the tracer DETECTED, never by
       the row it sits in: a retrace can return the colours in another order or another number,
       and a pick keyed by row would land on whatever colour took that row. A colour that is gone
       after a retrace drops its pick. */
    const picks = new Map<string, string>();
    for (const [detected, hex] of Object.entries(opts.initialColourPicks ?? {})) picks.set(colourKey(detected), hex);
    /** `initialColours` is by row; it is read against the first trace only, then forgotten. */
    let rowPicks: string[] | null = opts.initialColours ? [...opts.initialColours] : null;
    const colourFor = (layer: ImageImportLayer) => picks.get(colourKey(layer.detected)) ?? layer.colour;

    // ---- Left pane: view switcher + checkerboard stage ----
    const resetCropBtn = button({
      label: 'Reset crop',
      emphasis: 'ghost',
      onClick: () => {
        state.crop = null;
        crop.setValue(null);
        resetCropBtn.hidden = true;
        retrace();
      },
    });
    resetCropBtn.hidden = true;

    // What is marked gets the one button; Undo and "Put everything back" once something changed.
    const markBtn = button({ label: 'Remove', emphasis: 'secondary', onClick: () => applyMark() });
    const undoBtn = iconButton({
      icon: ICONS.undo,
      label: 'Undo',
      onClick: () => {
        if (edits.pop()) retrace();
      },
    });
    const putBackBtn = iconButton({
      icon: ICONS.rotateRight,
      label: 'Put everything back',
      onClick: () => {
        if (!edits.length) return;
        edits.length = 0;
        retrace();
      },
    });

    const viewSwitch = segmentedControl<'result' | 'original'>({
      ariaLabel: 'Preview mode',
      value: view,
      options: [
        { value: 'result', label: 'Result' },
        { value: 'original', label: 'Crop image' },
      ],
      onChange: (next) => {
        view = next;
        mark = null;
        paintStage();
        paintResultOnly();
      },
    });

    const okBtn = button({ label: 'OK', icon: ICONS.check, emphasis: 'primary', onClick: () => endCropStep() });
    const stageTools = el('div', { className: 'vl-imgprev__tools' }, [markBtn, undoBtn, putBackBtn, resetCropBtn, okBtn]);
    const stageHead = el('div', { className: 'vl-imgprev__bar' }, [viewSwitch, stageTools]);
    const resultHost = el('div', { className: 'vl-imgprev__result' });
    // The trace's own box, as big as fits: a place on it is a place in the trace's viewBox.
    const resultFrame = el('div', { className: 'vl-imgprev__result-frame' });
    const origFrame = el('div', { className: 'vl-imgprev__orig-frame' });
    const origCanvasHost = el('div', { className: 'vl-imgprev__orig-canvas' });
    const crop = cropBox({
      label: 'Crop image',
      value: state.crop,
      // A press inside a box that is still the whole picture pans the zoomed picture; the grips
      // always crop.
      passWhenFull: true,
      onChange: (rect, phase) => {
        const isFull = sameCrop(rect, FULL_CROP);
        state.crop = isFull ? null : rect;
        resetCropBtn.hidden = view !== 'original' || !state.crop;
        if (phase === 'end') retrace();
      },
    });
    origFrame.append(origCanvasHost, crop);
    const origHost = el('div', { className: 'vl-imgprev__orig' }, [origFrame]);
    // Both views sit in one zoomed layer, so switching between them keeps the zoom and the place.
    const zoomLayer = el('div', { className: 'vl-imgprev__zoom' }, [resultHost, origHost]);
    const zoomTools = zoomControl({
      onZoom: (factor) => zoomer.zoomAt(factor),
      onFit: () => zoomer.fit(),
    });
    const stageSurface = el('div', { className: 'vl-imgprev__surface' }, [zoomLayer, zoomTools.root]);
    const zoomer = zoomPan(stageSurface, zoomLayer, zoomTools.root, (zoom) => zoomTools.set(zoom));
    const stageHint = el('p', { className: 'vl-imgprev__hint' });
    const leftPane = el('div', { className: 'vl-imgprev__stage' }, [stageHead, stageSurface, stageHint]);

    // A press that does not move is a tap; one that moves pans (see `zoomPan`). A second finger
    // makes it a pinch, never a tap. The crop box stops its own presses, so none reach here.
    let press: { id: number; x: number; y: number } | null = null;
    stageSurface.addEventListener('pointerdown', (e: PointerEvent) => {
      const usable = !press && !zoomTools.root.contains(e.target as Node) && !(e.pointerType === 'mouse' && e.button !== 0);
      press = usable ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
    });
    stageSurface.addEventListener('pointerup', (e: PointerEvent) => {
      const was = press;
      press = null;
      if (!was || was.id !== e.pointerId || Math.hypot(e.clientX - was.x, e.clientY - was.y) > TAP_SLOP) return;
      tapAt(e.clientX, e.clientY);
    });
    stageSurface.addEventListener('pointercancel', () => {
      press = null;
    });

    /** A tap on the result: mark what is there. Off the picture, on the mark again, or with no
     *  room for another change, the mark goes. */
    function tapAt(clientX: number, clientY: number) {
      if (view !== 'result' || !opts.markAt || !lastTrace || lastTrace.layers.length === 0) return;
      const r = resultFrame.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return;
      const fx = (clientX - r.left) / r.width;
      const fy = (clientY - r.top) / r.height;
      const vb = viewBoxOf(lastTrace.viewBox);
      const x = vb.x + fx * vb.w;
      const y = vb.y + fy * vb.h;
      const off = fx < 0 || fx > 1 || fy < 0 || fy > 1 || edits.length >= maxEdits || (!!mark && onMark(mark, x, y));
      const next = off ? null : opts.markAt(snapshot(), x, y);
      if (!next && !mark) return;
      mark = next;
      paintTools();
      paintResultOnly();
      // The keyboard goes to the button for what was marked: Enter presses it, and Delete is
      // heard inside the window. A tap on the picture itself would leave the keys with the page.
      if (mark) markBtn.focus({ preventScroll: true });
    }

    /** The button for what is marked: keep the change and trace the picture again. */
    function applyMark() {
      if (!mark || edits.length >= maxEdits) return;
      edits.push({ ...mark.edit });
      retrace();
    }

    const footerNote = el('span', { className: 'vl-imgprev__status' });

    // ---- Right pane: essential controls + collapsible tone ----
    const colourStepper = stepperRow({
      label: 'Colors',
      min: minColours,
      max: maxColours,
      step: 1,
      value: state.colours,
      onInput: (v) => {
        state.colours = v;
        picks.clear();
        rowPicks = null;
        retrace();
      },
    });

    const bgToggle = toggleSwitch({
      label: 'Remove background',
      checked: state.removeBg,
      help: 'Strips solid outer backgrounds so only the foreground shapes print.',
      onChange: (on) => {
        state.removeBg = on;
        retrace();
      },
    });

    const smoothSlider = sliderRow({
      label: 'Smoothing',
      min: 0,
      max: 4,
      step: 0.5,
      value: state.smoothing,
      onInput: (v) => {
        state.smoothing = v;
        retrace();
      },
    });

    const paletteList = el('div', { className: 'vl-imgprev__palette' });
    const paletteOptions = FILAMENTS.map(([name, hex]) => ({ name, hex }));

    const contrastSlider = sliderRow({
      label: 'Contrast',
      min: -100,
      max: 100,
      step: 5,
      value: state.tone.contrast,
      onInput: (v) => {
        state.tone.contrast = v;
        updateToneDetail();
        paintOriginal();
        retrace();
      },
    });
    const exposureSlider = sliderRow({
      label: 'Exposure',
      min: -100,
      max: 100,
      step: 5,
      value: state.tone.exposure,
      onInput: (v) => {
        state.tone.exposure = v;
        updateToneDetail();
        paintOriginal();
        retrace();
      },
    });
    const satSlider = sliderRow({
      label: 'Saturation',
      min: -100,
      max: 100,
      step: 5,
      value: state.tone.saturation,
      onInput: (v) => {
        state.tone.saturation = v;
        updateToneDetail();
        paintOriginal();
        retrace();
      },
    });
    const brightSlider = sliderRow({
      label: 'Brightness',
      min: -100,
      max: 100,
      step: 5,
      value: state.tone.brightness,
      onInput: (v) => {
        state.tone.brightness = v;
        updateToneDetail();
        paintOriginal();
        retrace();
      },
    });
    const resetToneBtn = button({
      label: 'Reset tone',
      emphasis: 'ghost',
      onClick: () => {
        state.tone = { contrast: 0, exposure: 0, saturation: 0, brightness: 0 };
        contrastSlider.setValue(0);
        exposureSlider.setValue(0);
        satSlider.setValue(0);
        brightSlider.setValue(0);
        updateToneDetail();
        paintOriginal();
        retrace();
      },
    });

    const toneSection = collapsibleSection({
      title: 'Tone & contrast',
      open: false,
      body: [contrastSlider, exposureSlider, satSlider, brightSlider, buttonRow(resetToneBtn)],
    });

    function updateToneDetail() {
      const { contrast, exposure, saturation, brightness } = state.tone;
      const dirty = contrast !== 0 || exposure !== 0 || saturation !== 0 || brightness !== 0;
      toneSection.setDetail(dirty ? 'Adjusted' : 'Default');
    }

    const cropNote = el('p', { className: 'vl-hint', text: CROP_FIRST_NOTE });
    const rightPane = el('div', { className: 'vl-imgprev__controls' }, [
      cropNote,
      colourStepper,
      bgToggle,
      smoothSlider,
      paletteList,
      toneSection,
    ]);

    /** OK on the crop: trace the picture as cropped and show the result with its settings. */
    function endCropStep() {
      if (!cropStep) return;
      cropStep = false;
      view = 'result';
      viewSwitch.setValue('result');
      paintStage();
      retrace();
    }

    let confirmBtn: HTMLButtonElement | null = null;

    function paintOriginal() {
      const canvas = opts.renderOriginal({ ...state.tone });
      origCanvasHost.replaceChildren(canvas);
      // Lock the crop frame to the picture's exact aspect ratio so cropBox coordinates stay 1:1.
      // The stylesheet sizes the frame from this, so it fits the stage both ways and every grip
      // of the crop box is in view.
      if (canvas.width > 0 && canvas.height > 0) {
        origFrame.style.setProperty('--vl-imgprev-ratio', String(canvas.width / canvas.height));
      }
    }

    function paintStage() {
      const isOrig = view === 'original';
      resultHost.hidden = isOrig;
      origHost.hidden = !isOrig;
      paintTools();
    }

    /** The tools and the one line under the preview. Each view shows only its own. */
    function paintTools() {
      const onResult = view === 'result';
      // The crop comes first: only the crop, its reset and OK until OK is pressed.
      okBtn.hidden = !cropStep;
      viewSwitch.hidden = cropStep;
      cropNote.hidden = !cropStep;
      for (const node of [colourStepper, bgToggle, smoothSlider, toneSection]) node.hidden = cropStep;
      if (cropStep) paletteList.hidden = true;
      if (confirmBtn) confirmBtn.hidden = cropStep;
      markBtn.hidden = !onResult || !mark;
      if (mark) markBtn.setLabel(mark.op === 'remove' ? 'Remove' : 'Bring back');
      undoBtn.hidden = !onResult || edits.length === 0;
      putBackBtn.hidden = undoBtn.hidden;
      resetCropBtn.hidden = onResult || !state.crop;
      stageHint.textContent = !onResult
        ? cropStep
          ? CROP_FIRST_HINT
          : CROP_HINT
        : !opts.markAt
          ? RESULT_HINT
          : edits.length >= maxEdits
            ? `${maxEdits} changes is the most a picture keeps: undo one to make another.`
            : TAP_HINT;
    }

    /** The marked part, laid over the result where it sits in the trace's viewBox. */
    function markNode(vb: { x: number; y: number; w: number; h: number }): HTMLCanvasElement | null {
      if (!mark) return null;
      const node = mark.image;
      const share = (v: number) => `${(v * 100).toFixed(3)}%`;
      node.classList.add('vl-imgprev__mark');
      node.style.left = share((mark.x - vb.x) / vb.w);
      node.style.top = share((mark.y - vb.y) / vb.h);
      node.style.width = share(mark.width / vb.w);
      node.style.height = share(mark.height / vb.h);
      return node;
    }

    function paintResultOnly() {
      if (!lastTrace || lastTrace.layers.length === 0) {
        resultHost.replaceChildren(
          el('p', {
            className: 'vl-imgprev__empty',
            text: 'No printable shapes found. Try turning off Remove background or boosting Contrast.',
          }),
        );
        return;
      }
      const vb = viewBoxOf(lastTrace.viewBox);
      resultFrame.style.setProperty('--vl-imgprev-ratio', String(vb.w / vb.h));
      const marked = markNode(vb);
      resultFrame.replaceChildren(renderTraceSvg(lastTrace, colourFor), ...(marked ? [marked] : []));
      resultHost.replaceChildren(resultFrame);
    }

    function paintPalette() {
      paletteList.replaceChildren();
      if (!lastTrace || lastTrace.layers.length === 0) {
        paletteList.hidden = true;
        return;
      }
      paletteList.hidden = false;
      paletteList.append(el('span', { className: 'vl-label', text: 'Filament colors' }));
      lastTrace.layers.forEach((layer, idx) => {
        const row = paletteRow({
          label: `Color ${idx + 1}`,
          value: colourFor(layer),
          detected: layer.detected,
          options: paletteOptions,
          onChange: (hex) => {
            picks.set(colourKey(layer.detected), hex);
            paintResultOnly();
          },
        });
        paletteList.append(row);
      });
    }

    function retrace() {
      mark = null;
      // Nothing is traced until the crop is settled.
      if (cropStep) {
        paintTools();
        return;
      }
      lastTrace = opts.trace(snapshot());
      const layers = lastTrace?.layers ?? [];
      const count = layers.length;
      if (rowPicks && count > 0) {
        layers.forEach((l, idx) => {
          const hex = rowPicks![idx];
          if (hex && !picks.has(colourKey(l.detected))) picks.set(colourKey(l.detected), hex);
        });
        rowPicks = null;
      }
      // A colour the trace no longer has takes its pick with it.
      const present = new Set(layers.map((l) => colourKey(l.detected)));
      for (const detected of [...picks.keys()]) if (!present.has(detected)) picks.delete(detected);
      if (count > 0 && lastTrace) {
        footerNote.textContent =
          lastTrace.summary ?? (count === 1 ? 'Prints in 1 color.' : `Prints in ${count} colors.`);
      } else {
        footerNote.textContent = 'No printable shapes found — adjust background removal or contrast.';
      }
      if (confirmBtn) confirmBtn.disabled = count === 0;
      paintPalette();
      paintResultOnly();
      paintTools();
    }

    const handle = splitDialog({
      title: `Prepare ${opts.name}`,
      stage: leftPane,
      controls: rightPane,
      footer: footerNote,
      size: 'xl',
      controlsWidth: 300,
      actions: [
        { label: 'Cancel', onClick: () => finish(null) },
        {
          label: opts.confirmLabel ?? 'Use image',
          primary: true,
          onClick: () => {
            if (!lastTrace || lastTrace.layers.length === 0) return false;
            finish({
              state: snapshot(),
              colours: lastTrace.layers.map(colourFor),
              colourPicks: Object.fromEntries(picks),
            });
          },
        },
      ],
      onClose: () => finish(null),
    });

    confirmBtn = handle.root.querySelector<HTMLButtonElement>('.vl-dialog__actions .vl-btn--primary');
    if (confirmBtn && cropStep) confirmBtn.hidden = true;
    // With a part marked to take out, Delete takes it out. (Escape is the window's own: it closes.)
    handle.root.addEventListener(
      'keydown',
      (e: KeyboardEvent) => {
        if (!mark || mark.op !== 'remove' || (e.key !== 'Delete' && e.key !== 'Backspace')) return;
        if ((e.target as Element | null)?.closest?.('input, textarea, select')) return;
        e.preventDefault();
        applyMark();
      },
      true,
    );
    updateToneDetail();
    paintOriginal();
    paintStage();
    retrace();
  });
}
