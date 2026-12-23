/**
 * Two-step raster image editor (`openImageEditor`):
 *
 *  1. **Crop & adjust** — crop the source image and adjust tone/contrast/exposure/saturation/
 *     brightness live on the original picture, with a clear "Continue" button in the dialog footer.
 *  2. **Trace result** — inspect the traced multi-colour print shapes, adjust colours/background/
 *     smoothing, map filaments, and click any shape to remove or restore it with a clear inline tip.
 */
import { el } from '../dom';
import { ICONS, svgEl } from '../icons';
import { button, buttonRow, iconButton } from './button';
import { segmentedControl, sliderRow, stepperRow, toggleSwitch } from './controls';
import { cropBox, FULL_CROP, sameCrop, type CropRect } from './crop-box';
import { divider } from './elements';
import { FILAMENTS, paletteRow } from './filament';
import { splitDialog } from './split-dialog';
import { zoomControl } from './zoom-control';

export interface ImageEditorTone {
  contrast: number;
  exposure: number;
  saturation: number;
  brightness: number;
}

export interface ImageEditorLayer {
  /** Path data for this colour's traced rings (rendered with `evenodd`). */
  d: string;
  /** Detected colour in the source image, `#rrggbb`. */
  detected: string;
  /** Suggested or chosen filament hex, `#rrggbb`. */
  colour: string;
}

export interface ImageEditorTrace {
  viewBox: string;
  layers: ImageEditorLayer[];
  summary?: string;
}

export interface ImageEditorEdit {
  op: 'remove' | 'restore' | 'recolor';
  x: number;
  y: number;
  /** Target detected colour (`#rrggbb`) when `op === 'recolor'`. */
  colour?: string;
}

export interface ImageEditorState {
  colours: number;
  removeBg: boolean;
  smoothing: number;
  crop: CropRect | null;
  tone: ImageEditorTone;
  edits?: ImageEditorEdit[];
}

export interface ImageEditorMark {
  op: 'remove' | 'restore';
  edit: { op: 'remove' | 'restore'; x: number; y: number };
  image: HTMLCanvasElement;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageEditorResult {
  state: ImageEditorState;
  colours: string[];
  colourPicks: Record<string, string>;
}

export interface ImageEditorOptions {
  name: string;
  initial?: Partial<ImageEditorState>;
  initialColours?: string[];
  initialColourPicks?: Record<string, string>;
  minColours?: number;
  maxColours?: number;
  renderOriginal: (tone: ImageEditorTone) => HTMLCanvasElement;
  trace: (state: ImageEditorState) => ImageEditorTrace | null;
  confirmLabel?: string;
  markAt?: (state: ImageEditorState, x: number, y: number) => ImageEditorMark | null;
  maxEdits?: number;
  startWithCrop?: boolean;
}

const NS = 'http://www.w3.org/2000/svg';
const TAP_SLOP = 4;
const MIN_ZOOM = 1;
const MAX_ZOOM = 8;
const WHEEL_RATE = 0.0012;

function viewBoxOf(viewBox: string): { x: number; y: number; w: number; h: number } {
  const [x, y, w, h] = viewBox.trim().split(/[\s,]+/).map(Number);
  return w! > 0 && h! > 0 && Number.isFinite(x! + y!) ? { x: x!, y: y!, w: w!, h: h! } : { x: 0, y: 0, w: 1, h: 1 };
}

function onMark(mark: ImageEditorMark, x: number, y: number): boolean {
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

const colourKey = (hex: string) => hex.trim().toLowerCase();

function renderTraceSvg(traced: ImageEditorTrace, colourFor: (layer: ImageEditorLayer) => string): SVGSVGElement {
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

function zoomPan(surface: HTMLElement, layer: HTMLElement, skip: HTMLElement, onChange: (zoom: number) => void) {
  let scale = 1;
  let tx = 0;
  let ty = 0;

  const apply = () => {
    const maxX = ((scale - 1) * (layer.clientWidth || 0)) / 2;
    const maxY = ((scale - 1) * (layer.clientHeight || 0)) / 2;
    tx = Math.max(-maxX, Math.min(maxX, tx));
    ty = Math.max(-maxY, Math.min(maxY, ty));
    layer.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    layer.style.setProperty('--vl-zoom', String(scale));
    surface.classList.toggle('vl-imged__surface--zoomed', scale > MIN_ZOOM);
    onChange(scale);
  };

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
      /* ignore */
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
    surface.classList.add('vl-imged__surface--panning');
    tx += dx;
    ty += dy;
    apply();
  });
  const lift = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    pinch = pointers.size === 2 ? pinchNow() : null;
    if (pointers.size === 0) surface.classList.remove('vl-imged__surface--panning');
  };
  surface.addEventListener('pointerup', lift);
  surface.addEventListener('pointercancel', lift);

  apply();
  return { zoomAt, fit };
}

export function openImageEditor(opts: ImageEditorOptions): Promise<ImageEditorResult | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: ImageEditorResult | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const minColours = opts.minColours ?? 2;
    const maxColours = opts.maxColours ?? 4;
    const state: ImageEditorState = {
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
    const edits: ImageEditorEdit[] = (opts.initial?.edits ?? []).map((e) => ({ ...e }));
    const maxEdits = opts.maxEdits ?? 200;
    const snapshot = (): ImageEditorState => ({
      ...state,
      crop: state.crop ? { ...state.crop } : null,
      tone: { ...state.tone },
      edits: edits.map((e) => ({ ...e })),
    });

    let view: 'original' | 'result' = opts.startWithCrop ? 'original' : 'result';
    let hasTraced = !opts.startWithCrop;
    let traceDirty = true;
    let lastTrace: ImageEditorTrace | null = null;
    let mark: ImageEditorMark | null = null;
    const picks = new Map<string, string>();
    for (const [detected, hex] of Object.entries(opts.initialColourPicks ?? {})) picks.set(colourKey(detected), hex);
    let rowPicks: string[] | null = opts.initialColours ? [...opts.initialColours] : null;
    const colourFor = (layer: ImageEditorLayer) => picks.get(colourKey(layer.detected)) ?? layer.colour;

    // ---- Stage top bar: view switch + contextual tools ----
    const resetCropBtn = button({
      label: 'Reset crop',
      emphasis: 'secondary',
      onClick: () => {
        state.crop = null;
        crop.setValue(null);
        traceDirty = true;
        paintChrome();
      },
    });
    resetCropBtn.hidden = true;

    const recolorSwatches = el('div', { className: 'vl-imged__recolor-swatches' });
    const recolorBar = el('div', { className: 'vl-imged__recolor', attrs: { role: 'group', 'aria-label': 'Recolor selected part' } }, [
      el('span', { className: 'vl-imged__recolor-label', text: 'Color:' }),
      recolorSwatches,
    ]);
    recolorBar.hidden = true;

    const markBtn = button({ label: 'Remove part', emphasis: 'primary', onClick: () => applyMark() });
    const undoBtn = iconButton({
      icon: ICONS.undo,
      label: 'Undo last edit',
      onClick: () => {
        if (edits.pop()) retrace();
      },
    });
    const putBackBtn = iconButton({
      icon: ICONS.rotateRight,
      label: 'Reset all edits',
      onClick: () => {
        if (!edits.length) return;
        edits.length = 0;
        retrace();
      },
    });

    const viewSwitch = segmentedControl<'original' | 'result'>({
      ariaLabel: 'Editor step',
      value: view,
      options: [
        { value: 'original', label: 'Crop & adjust' },
        { value: 'result', label: 'Result' },
      ],
      onChange: (next) => switchTo(next),
    });

    const stageTools = el('div', { className: 'vl-imged__tools' }, [recolorBar, markBtn, undoBtn, putBackBtn, resetCropBtn]);
    const stageBar = el('div', { className: 'vl-imged__bar' }, [viewSwitch, stageTools]);

    // ---- Stage preview surface ----
    const resultHost = el('div', { className: 'vl-imged__result' });
    const resultFrame = el('div', { className: 'vl-imged__result-frame' });
    const origFrame = el('div', { className: 'vl-imged__orig-frame' });
    const origCanvasHost = el('div', { className: 'vl-imged__orig-canvas' });
    const crop = cropBox({
      label: 'Crop image',
      value: state.crop,
      passWhenFull: true,
      onChange: (rect, phase) => {
        const isFull = sameCrop(rect, FULL_CROP);
        state.crop = isFull ? null : rect;
        traceDirty = true;
        if (phase === 'end' || isFull) paintChrome();
      },
    });
    origFrame.append(origCanvasHost, crop);
    const origHost = el('div', { className: 'vl-imged__orig' }, [origFrame]);
    const zoomLayer = el('div', { className: 'vl-imged__zoom' }, [resultHost, origHost]);
    const zoomTools = zoomControl({
      onZoom: (factor) => zoomer.zoomAt(factor),
      onFit: () => zoomer.fit(),
    });
    const stageSurface = el('div', { className: 'vl-imged__surface' }, [zoomLayer, zoomTools.root]);
    const zoomer = zoomPan(stageSurface, zoomLayer, zoomTools.root, (zoom) => zoomTools.set(zoom));

    // ---- Clear info tip banner under the preview ----
    const tipIcon = el('span', { className: 'vl-imged__tip-icon', attrs: { 'aria-hidden': 'true' } }, [svgEl(ICONS.info)]);
    const tipText = el('span', { className: 'vl-imged__tip-text' });
    const tipBanner = el('div', { className: 'vl-imged__tip' }, [tipIcon, tipText]);

    const leftPane = el('div', { className: 'vl-imged__stage' }, [stageBar, stageSurface, tipBanner]);

    // Tap detection on result view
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
      paintChrome();
      paintResultOnly();
      if (mark) markBtn.focus({ preventScroll: true });
    }

    function applyMark() {
      if (!mark || edits.length >= maxEdits) return;
      edits.push({ ...mark.edit });
      retrace();
    }

    function applyRecolor(detectedHex: string) {
      if (!mark || mark.op !== 'remove' || edits.length >= maxEdits) return;
      edits.push({ op: 'recolor', x: mark.edit.x, y: mark.edit.y, colour: detectedHex });
      retrace();
    }

    function paintRecolorBar() {
      const show = view === 'result' && !!mark && mark.op === 'remove' && !!lastTrace && lastTrace.layers.length > 1;
      recolorBar.hidden = !show;
      if (!show || !lastTrace) return;
      recolorSwatches.replaceChildren(
        ...lastTrace.layers.map((layer, idx) => {
          const hex = colourFor(layer);
          const chip = el('button', {
            className: 'vl-imged__recolor-chip',
            attrs: {
              type: 'button',
              title: `Recolor part to Color ${idx + 1}`,
              'aria-label': `Recolor part to Color ${idx + 1}`,
            },
            on: { click: () => applyRecolor(layer.detected) },
          });
          chip.style.background = hex;
          return chip;
        }),
      );
    }

    // ---- Right pane: Crop & adjust group vs Trace result group ----
    const cropHeading = el('p', { className: 'vl-imged__group-title', text: 'Tone & contrast' });
    const cropDesc = el('p', {
      className: 'vl-imged__group-desc',
      text: 'Drag the frame to crop the area you want, and adjust tone so colors separate cleanly.',
    });

    const onToneInput = () => {
      traceDirty = true;
      paintOriginal();
      updateToneReset();
    };
    const contrastSlider = sliderRow({
      label: 'Contrast',
      min: -100,
      max: 100,
      step: 5,
      value: state.tone.contrast,
      onInput: (v) => {
        state.tone.contrast = v;
        onToneInput();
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
        onToneInput();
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
        onToneInput();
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
        onToneInput();
      },
    });
    const resetToneBtn = button({
      label: 'Reset adjustments',
      emphasis: 'secondary',
      onClick: () => {
        state.tone = { contrast: 0, exposure: 0, saturation: 0, brightness: 0 };
        contrastSlider.setValue(0);
        exposureSlider.setValue(0);
        satSlider.setValue(0);
        brightSlider.setValue(0);
        onToneInput();
      },
    });
    const resetToneRow = buttonRow(resetToneBtn);

    function updateToneReset() {
      const { contrast, exposure, saturation, brightness } = state.tone;
      resetToneRow.hidden = contrast === 0 && exposure === 0 && saturation === 0 && brightness === 0;
    }

    const cropPanel = el('div', { className: 'vl-imged__panel' }, [
      cropHeading,
      cropDesc,
      contrastSlider,
      exposureSlider,
      satSlider,
      brightSlider,
      resetToneRow,
    ]);

    // Result panel controls
    const resultHeading = el('p', { className: 'vl-imged__group-title', text: 'Print layers' });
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
    const paletteDivider = divider();
    const paletteList = el('div', { className: 'vl-imged__palette' });
    const paletteOptions = FILAMENTS.map(([name, hex]) => ({ name, hex }));

    const resultPanel = el('div', { className: 'vl-imged__panel' }, [
      resultHeading,
      colourStepper,
      bgToggle,
      smoothSlider,
      paletteDivider,
      paletteList,
    ]);

    const rightPane = el('div', { className: 'vl-imged__controls' }, [cropPanel, resultPanel]);
    const footerNote = el('span', { className: 'vl-imged__status' });

    let primaryBtn: HTMLButtonElement | null = null;

    function switchTo(next: 'original' | 'result') {
      view = next;
      viewSwitch.setValue(next);
      mark = null;
      if (next === 'result') {
        hasTraced = true;
        if (traceDirty || !lastTrace) retrace();
      }
      paintChrome();
      paintResultOnly();
    }

    function paintOriginal() {
      const canvas = opts.renderOriginal({ ...state.tone });
      origCanvasHost.replaceChildren(canvas);
      if (canvas.width > 0 && canvas.height > 0) {
        origFrame.style.setProperty('--vl-imged-ratio', String(canvas.width / canvas.height));
      }
    }

    function paintChrome() {
      const isOrig = view === 'original';
      resultHost.hidden = isOrig;
      origHost.hidden = !isOrig;
      cropPanel.hidden = !isOrig;
      resultPanel.hidden = isOrig;

      resetCropBtn.hidden = !isOrig || !state.crop;
      markBtn.hidden = isOrig || !mark;
      if (mark) markBtn.setLabel(mark.op === 'remove' ? 'Remove part' : 'Bring back');
      paintRecolorBar();
      undoBtn.hidden = isOrig || edits.length === 0;
      putBackBtn.hidden = undoBtn.hidden;

      // Tip banner
      tipBanner.classList.toggle('vl-imged__tip--active', !isOrig && !!mark);
      if (isOrig) {
        tipText.textContent = 'Drag the corners or edges to crop. Scroll to zoom, drag to pan.';
      } else if (!opts.markAt) {
        tipText.textContent = 'Preview of the traced print layers.';
      } else if (mark) {
        tipText.textContent =
          mark.op === 'remove'
            ? 'Shape selected — pick a color above to recolor it, or click "Remove part" (Delete).'
            : 'Removed area selected — click "Bring back" above to restore it.';
      } else if (edits.length >= maxEdits) {
        tipText.textContent = `Limit of ${maxEdits} edits reached — undo one to make another.`;
      } else {
        tipText.textContent = 'Tip: Click any shape in the preview to recolor or remove it, or click an empty spot to bring it back.';
      }

      // Footer note & primary button
      if (isOrig && !hasTraced) {
        footerNote.textContent = state.crop ? 'Custom crop ready — click Continue to trace.' : 'Full image selected — crop or click Continue to trace.';
        if (primaryBtn) {
          primaryBtn.textContent = 'Continue';
          primaryBtn.disabled = false;
        }
      } else if (isOrig) {
        footerNote.textContent = traceDirty ? 'Switch to Result to preview your updated crop & tone.' : (lastTrace?.summary ?? '');
        if (primaryBtn) {
          primaryBtn.textContent = 'View result';
          primaryBtn.disabled = false;
        }
      } else {
        const count = lastTrace?.layers.length ?? 0;
        footerNote.textContent =
          count > 0 && lastTrace
            ? (lastTrace.summary ?? (count === 1 ? 'Prints in 1 color.' : `Prints in ${count} colors.`))
            : 'No printable shapes found — try Crop & adjust to boost contrast, or turn off Remove background.';
        if (primaryBtn) {
          primaryBtn.textContent = opts.confirmLabel ?? 'Use image';
          primaryBtn.disabled = count === 0;
        }
      }
    }

    function markNode(vb: { x: number; y: number; w: number; h: number }): HTMLCanvasElement | null {
      if (!mark) return null;
      const node = mark.image;
      const share = (v: number) => `${(v * 100).toFixed(3)}%`;
      node.classList.add('vl-imged__mark');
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
            className: 'vl-imged__empty',
            text: 'No printable shapes found. Try turning off Remove background or boosting Contrast in Crop & adjust.',
          }),
        );
        return;
      }
      const vb = viewBoxOf(lastTrace.viewBox);
      resultFrame.style.setProperty('--vl-imged-ratio', String(vb.w / vb.h));
      const marked = markNode(vb);
      resultFrame.replaceChildren(renderTraceSvg(lastTrace, colourFor), ...(marked ? [marked] : []));
      resultHost.replaceChildren(resultFrame);
    }

    function paintPalette() {
      paletteList.replaceChildren();
      if (!lastTrace || lastTrace.layers.length === 0) {
        paletteList.hidden = true;
        paletteDivider.hidden = true;
        return;
      }
      paletteList.hidden = false;
      paletteDivider.hidden = false;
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
            paintRecolorBar();
          },
        });
        paletteList.append(row);
      });
    }

    function retrace() {
      mark = null;
      traceDirty = false;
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
      const present = new Set(layers.map((l) => colourKey(l.detected)));
      for (const detected of [...picks.keys()]) if (!present.has(detected)) picks.delete(detected);
      paintPalette();
      paintResultOnly();
      paintChrome();
    }

    const handle = splitDialog({
      title: `Prepare ${opts.name}`,
      stage: leftPane,
      controls: rightPane,
      footer: footerNote,
      size: 'xl',
      controlsWidth: 310,
      actions: [
        { label: 'Cancel', onClick: () => finish(null) },
        {
          label: view === 'original' ? 'Continue' : (opts.confirmLabel ?? 'Use image'),
          primary: true,
          onClick: () => {
            if (view === 'original') {
              switchTo('result');
              return false;
            }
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

    primaryBtn = handle.root.querySelector<HTMLButtonElement>('.vl-dialog__actions .vl-btn--primary');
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

    updateToneReset();
    paintOriginal();
    if (view === 'result') retrace();
    else paintChrome();
  });
}
