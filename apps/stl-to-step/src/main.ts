import '@vostok/ui-kit/styles.css';
import './style.css';

import {
  appShell,
  topbarLinks,
  generatorHeader,
  section,
  collapsibleSection,
  dropZone,
  exportPanel,
  button,
  buttonRow,
  buttonGrid,
  segmentedControl,
  iconButton,
  ICONS,
  stageStatus,
  stageTools,
  stageRow,
  previewBar,
  buildLoop,
  workerClient,
  toast,
  FILAMENTS,
  el,
} from '@vostok/ui-kit';
import { createViewer, type RGB, type Viewer } from '@vostok/viewer';
import { buildStl, downloadFile, modelFormatOf, type ModelFormat } from '@vostok/export';
import type { ConvertProgress, FaceKind, PreviewMesh, ReviewFace } from '@vostok/mesh-to-cad';
import type { ConvertRequest, ConvertResult, EditedResult, MadeResult, ReadResult } from './worker';

/*
  Mesh to STEP: hybrid workspace — full-bleed STEP hero stage by default (Concept B) with
  one-click Split comparison (Concept A), Source view, and interactive Edit mode for relabeling
  and joining faces before export.
*/

const SAMPLE = 'plate-holes.stl';

const KINDS = [
  { kind: 'plane', name: 'Flat', filament: 'Silver' },
  { kind: 'cylinder', name: 'Cylinder', filament: 'Cyan' },
  { kind: 'cone', name: 'Cone', filament: 'Orange' },
  { kind: 'sphere', name: 'Sphere', filament: 'Green' },
  { kind: 'torus', name: 'Torus', filament: 'Purple' },
  { kind: 'revolution', name: 'Revolved', filament: 'Pink' },
  { kind: 'extrusion', name: 'Extruded', filament: 'Yellow' },
  { kind: 'bspline', name: 'Free-form', filament: 'Red' },
];

const EDIT_KINDS: { kind: FaceKind; label: string }[] = [
  { kind: 'plane', label: 'Flat' },
  { kind: 'cylinder', label: 'Cylinder' },
  { kind: 'cone', label: 'Cone' },
  { kind: 'sphere', label: 'Sphere' },
  { kind: 'torus', label: 'Torus' },
  { kind: 'free-form', label: 'Free-form' },
];

const hexOf = (kind: string) => {
  const key = kind === 'free-form' ? 'bspline' : kind;
  const filament = KINDS.find((k) => k.kind === key)?.filament ?? 'Gray';
  return FILAMENTS.find(([name]) => name === filament)![1];
};
const nameOf = (kind: string) => {
  if (kind === 'free-form') return 'Free-form';
  return KINDS.find((k) => k.kind === kind)?.name ?? kind;
};
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;

/** Neighbouring faces of one kind in slightly different shades, so a face found in two pieces shows. */
function shade(c: RGB, i: number): RGB {
  const f = 0.86 + 0.28 * ((i * 0.618034) % 1);
  return c.map((x) => Math.min(255, Math.round(x * f))) as RGB;
}

const PART_COLOUR = rgb(FILAMENTS.find(([name]) => name === 'Gray')![1]);
const stem = (name: string) => name.replace(/\.(stl|obj|3mf)$/i, '') || 'part';
const fmtMm = (x: number) => (x < 1e-4 ? '< 0.0001 mm' : `${x.toFixed(4)} mm`);
const fmtShortMm = (x: number) => (x < 0.001 ? '< 0.001' : x.toFixed(3));

type StageMode = 'step' | 'split' | 'source' | 'edit';
type ShadeMode = 'surfaces' | 'edges';
type QualityMode = 'clean' | 'strict';

let stageMode: StageMode = 'step';
let shadeMode: ShadeMode = 'surfaces';
let qualityMode: QualityMode = 'clean';
let currentFile: { name: string; format: ModelFormat; triangles: number } | null = null;
let currentMesh: PreviewMesh | null = null;
let currentReview: ReviewFace[] = [];
let selectedFaces: number[] = [];
let activeKindFilter: string | null = null;
let centre: [number, number, number] = [0, 0, 0];
let reads = 0;

// ---------------------------------------------------------------------------
// WORKER & BUILD LOOP
// ---------------------------------------------------------------------------
const worker = workerClient<ConvertRequest, ConvertResult>(
  () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
  {
    onEvent: (data) => {
      const p = data as ConvertProgress;
      status.setProgress(p.done);
      status.set(p.text);
    },
  },
);

type Made = MadeResult & { fileName: string };

const loop = buildLoop<Made>({
  run: async () => {
    const f = currentFile;
    if (!f) throw new Error('Drop an STL, OBJ or 3MF on the right.');
    const r = (await worker.call({ op: 'make', name: stem(f.name) })) as MadeResult;
    return { ...r, fileName: f.name };
  },
  onStart: () => {
    status.setProgress(0);
    status.set('Making the STEP…');
  },
  onIdle: () => status.setProgress(null),
  onResult: (r) => showStep(r),
  onError: (err) => {
    if (stageMode !== 'edit') viewer.setParts([]);
    healthSection.hidden = true;
    extraExports.hidden = true;
    status.set(`Could not make the STEP: ${err.message}`, 'error');
  },
});

/** Anchor X/Y to the model's horizontal centre and Z to its bottom (`lo[2]`) so it sits on top of the grid. */
function middle(positions: Float32Array): [number, number, number] {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], positions[i]);
    hi[i % 3] = Math.max(hi[i % 3], positions[i]);
  }
  return [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]];
}

// ---------------------------------------------------------------------------
// VIEWPORT RENDERING & MODE SWITCHING (never refits on mode/shade switches)
// ---------------------------------------------------------------------------
function drawMainViewer(refit: boolean) {
  if (stageMode === 'edit') {
    viewer.setParts(
      currentReview.map((f, i) => ({
        name: `Face ${i + 1}`,
        positions: f.positions,
        indices: f.indices,
        edges: f.edges,
        color: shadeMode === 'edges' ? PART_COLOUR : shade(rgb(hexOf(f.kind)), i),
      })),
      refit,
      centre,
    );
    if (selectedFaces.length) viewer.highlightParts(selectedFaces);
    return;
  }
  const latest = loop.latest;
  if (!latest) return;
  viewer.setParts(
    latest.faces.map((f, i) => ({
      name: `Face ${i + 1}`,
      positions: f.positions,
      indices: f.indices,
      edges: f.edges,
      color: shadeMode === 'edges' ? PART_COLOUR : shade(rgb(hexOf(f.kind)), i),
    })),
    refit,
    centre,
  );
  if (selectedFaces.length) viewer.highlightParts(selectedFaces);
}

function copyCamera(from: Viewer, to: Viewer) {
  following = true;
  to.camera.position.copy(from.camera.position);
  to.camera.quaternion.copy(from.camera.quaternion);
  to.controls.target.copy(from.controls.target);
  to.controls.update();
  following = false;
}

function applyStageMode(next: StageMode) {
  const prev = stageMode;
  stageMode = next;
  const showSource = next === 'split' || next === 'source';
  const showStepPane = next !== 'source';

  stageCanvas.classList.toggle('sts-stage-canvas--split', next === 'split');
  sourcePane.hidden = !showSource;
  stepPane.hidden = !showStepPane;
  sourceLabel.hidden = next !== 'split';
  stepLabel.hidden = next !== 'split';
  stepLabel.textContent = next === 'edit' ? 'EDIT · FACES' : 'STEP · B-REP';

  // Sync camera from whichever viewer was active before pausing/unpausing.
  if (prev === 'source' && showStepPane) copyCamera(stlViewer, viewer);
  else if (prev !== 'source' && showSource) copyCamera(viewer, stlViewer);

  stlViewer.setPaused(!showSource);
  viewer.setPaused(!showStepPane);

  if ((prev === 'edit') !== (next === 'edit')) {
    selectedFaces = [];
    activeKindFilter = null;
    viewer.clearHighlight();
    drawMainViewer(false);
    renderSelection();
    renderSurfaces();
  }

  hint.textContent = next === 'edit'
    ? 'Click a face to inspect or relabel · Shift+click adjacent faces to join · Drag to orbit.'
    : 'Click a face to inspect · Drag to orbit · Scroll to zoom.';
}

// ---------------------------------------------------------------------------
// RIGHT PANEL: FILE CARD, HEALTH & ACCURACY, SELECTED FACE, SURFACES, EXPORT
// ---------------------------------------------------------------------------
const dropEl = dropZone({
  title: 'Drop an STL, OBJ or 3MF',
  text: 'or click to choose a file',
  note: 'Exported from a CAD program. It stays on your computer.',
  accept: '.stl,.obj,.3mf',
  onFiles: (files) => void openFiles(files),
});

const fileCardName = el('span', { className: 'sts-file-card__name' });
const fileCardSub = el('span', { className: 'sts-file-card__sub' });
const replaceBtn = button({
  label: 'Replace',
  emphasis: 'secondary',
  onClick: () => dropEl.querySelector<HTMLInputElement>('input[type="file"]')?.click(),
});
const fileCard = el('div', { className: 'sts-file-card' }, [
  el('div', { className: 'sts-file-card__meta' }, [fileCardName, fileCardSub]),
  replaceBtn,
]);
fileCard.hidden = true;

// Allow dragging a replacement file directly onto the compact file card.
fileCard.addEventListener('dragover', (e) => {
  e.preventDefault();
  fileCard.classList.add('sts-file-card--drag');
});
fileCard.addEventListener('dragleave', () => fileCard.classList.remove('sts-file-card--drag'));
fileCard.addEventListener('drop', (e) => {
  e.preventDefault();
  fileCard.classList.remove('sts-file-card--drag');
  if (e.dataTransfer?.files?.length) void openFiles([...e.dataTransfer.files]);
});

const qualityControl = segmentedControl<QualityMode>({
  label: 'Reconstruction',
  help: 'Clean CAD merges smooth blends and extrusions into fewer editable faces; Strict holds raw mesh vertices tightly.',
  options: [
    { value: 'clean', label: 'Clean CAD' },
    { value: 'strict', label: 'Strict' },
  ],
  value: qualityMode,
  onChange: (next) => {
    qualityMode = next;
    if (currentFile) void reparseCurrent();
  },
});
qualityControl.hidden = true;

const fileSection = section({ title: 'Model', body: [dropEl, fileCard, qualityControl] });

// Health & accuracy card (collapsed by default so the sidebar stays compact and calm)
const healthBody = el('div', { className: 'sts-kinds' });
const healthSection = collapsibleSection({ title: 'Health & accuracy', open: false, body: [healthBody] });
healthSection.hidden = true;

// Selected face inspector (hidden until a face is clicked)
const faceBody = el('div', { className: 'sts-kinds' });
const faceSection = section({ title: 'Selected face', body: [faceBody] });
faceSection.hidden = true;

// Surfaces breakdown (clickable to highlight faces by kind)
const kindList = el('div', { className: 'sts-kinds' });
const kindSection = collapsibleSection({ title: 'Surfaces', open: true, body: [kindList] });
kindSection.hidden = true;

// Export footer (Concept B: primary Download STEP + secondary Cleaned STL / Report JSON row)
const exporter = exportPanel({
  formats: [{ id: 'step', label: 'STEP' }],
  onExport: async () => {
    const r = await loop.settled();
    downloadFile(r.step, `${stem(r.fileName)}.step`, 'model/step');
  },
});

const cleanedStlBtn = button({
  label: 'Cleaned STL',
  emphasis: 'secondary',
  onClick: () => {
    if (!currentMesh || !currentFile) return;
    const bytes = buildStl(
      [{ name: stem(currentFile.name), positions: currentMesh.positions, indices: currentMesh.indices, color: PART_COLOUR }],
      'Vostok Labs cleaned mesh',
    );
    downloadFile(bytes, `${stem(currentFile.name)}-cleaned.stl`, 'model/stl');
  },
});
cleanedStlBtn.hidden = true;

const reportBtn = button({
  label: 'Report JSON',
  emphasis: 'secondary',
  onClick: async () => {
    const r = await loop.settled();
    const payload = JSON.stringify({ fileName: r.fileName, format: currentFile?.format ?? 'stl', ...r.report }, null, 2);
    downloadFile(payload, `${stem(r.fileName)}-report.json`, 'application/json');
  },
});

const extraExports = buttonRow(cleanedStlBtn, reportBtn);
extraExports.hidden = true;
const footerStack = el('div', { className: 'sts-footer-stack' }, [exporter, extraExports]);

// ---------------------------------------------------------------------------
// RENDERERS FOR PANEL CARDS
// ---------------------------------------------------------------------------
function metricRow(label: string, value: string): HTMLElement {
  return el('div', { className: 'sts-kind' }, [
    el('span', { text: label }),
    el('span', { className: 'sts-kind__count', text: value }),
  ]);
}

function kpiCell(label: string, value: string): HTMLElement {
  return el('div', { className: 'sts-kpi' }, [
    el('span', { className: 'sts-kpi__label', text: label }),
    el('span', { className: 'sts-kpi__value', text: value }),
  ]);
}

function renderSurfaces() {
  const counts: Record<string, number> = {};
  if (stageMode === 'edit') {
    for (const f of currentReview) {
      const k = f.kind === 'free-form' ? 'bspline' : f.kind;
      counts[k] = (counts[k] ?? 0) + 1;
    }
  } else if (loop.latest) {
    Object.assign(counts, loop.latest.report.faces);
  }
  const rows = KINDS.filter((k) => counts[k.kind]).map((k) => {
    const active = activeKindFilter === k.kind;
    const row = el('div', {
      className: `sts-kind sts-kind--pickable${active ? ' sts-kind--active' : ''}`,
      on: {
        click: () => {
          activeKindFilter = activeKindFilter === k.kind ? null : k.kind;
          if (!activeKindFilter) {
            selectedFaces = [];
            viewer.clearHighlight();
          } else {
            const list = stageMode === 'edit' ? currentReview : (loop.latest?.faces ?? []);
            selectedFaces = list.reduce<number[]>((acc, f, idx) => {
              const fk = f.kind === 'free-form' ? 'bspline' : f.kind;
              if (fk === activeKindFilter) acc.push(idx);
              return acc;
            }, []);
            viewer.highlightParts(selectedFaces);
          }
          renderSelection();
          renderSurfaces();
        },
      },
    }, [
      el('span', { className: 'sts-kind__dot', attrs: { style: `background: ${hexOf(k.kind)}` } }),
      el('span', { text: k.name }),
      el('span', { className: 'sts-kind__count', text: String(counts[k.kind]) }),
    ]);
    return row;
  });
  kindList.replaceChildren(...rows);
  kindSection.hidden = rows.length === 0;
}

function renderSelection() {
  if (!selectedFaces.length) {
    faceSection.hidden = true;
    return;
  }
  faceSection.hidden = false;

  if (stageMode === 'edit') {
    const first = currentReview[selectedFaces[0]];
    if (!first) { faceSection.hidden = true; return; }
    const head = el('div', { className: 'sts-face-head' }, [
      el('span', { className: 'sts-kind__dot', attrs: { style: `background: ${hexOf(first.kind)}` } }),
      el('span', { text: selectedFaces.length === 1 ? `Face #${selectedFaces[0] + 1} · ${first.text}` : `${selectedFaces.length} faces selected` }),
    ]);
    const totalTris = selectedFaces.reduce((a, i) => a + (currentReview[i]?.triangles ?? 0), 0);
    const subText = selectedFaces.length === 1
      ? `${totalTris.toLocaleString()} triangles${first.err > 0 ? ` · ${fmtMm(first.err)} err` : ''}`
      : `${totalTris.toLocaleString()} triangles combined`;
    const sub = el('p', { className: 'sts-face-sub', text: subText });

    const kindBtns = EDIT_KINDS.map((opt) => button({
      label: opt.label,
      emphasis: selectedFaces.length === 1 && first.kind === opt.kind ? 'tonal' : 'secondary',
      onClick: () => void applyFaceEdit({ op: 'setKind', ids: [...selectedFaces], kind: opt.kind }),
    }));
    const grid = buttonGrid({ buttons: kindBtns, columns: 3 });

    const items: HTMLElement[] = [head, sub, grid];
    if (selectedFaces.length >= 2) {
      items.push(button({
        label: `Join ${selectedFaces.length} faces`,
        emphasis: 'primary',
        block: true,
        onClick: () => void applyFaceEdit({ op: 'join', ids: [...selectedFaces] }),
      }));
    } else {
      items.push(el('p', { className: 'vl-hint', text: 'Shift+click adjacent faces to join them into one.' }));
    }
    faceBody.replaceChildren(...items);
    return;
  }

  // STEP / Split inspection mode
  const faces = loop.latest?.faces ?? [];
  const first = faces[selectedFaces[0]];
  if (!first) { faceSection.hidden = true; return; }
  const head = el('div', { className: 'sts-face-head' }, [
    el('span', { className: 'sts-kind__dot', attrs: { style: `background: ${hexOf(first.kind)}` } }),
    el('span', { text: selectedFaces.length === 1 ? `Face #${selectedFaces[0] + 1} · ${nameOf(first.kind)}` : `${selectedFaces.length} faces selected` }),
  ]);
  const editBtn = button({
    label: 'Edit / relabel faces',
    emphasis: 'secondary',
    block: true,
    onClick: () => {
      stageBar.setValue('edit');
      applyStageMode('edit');
    },
  });
  faceBody.replaceChildren(head, editBtn);
}

async function applyFaceEdit(req: { op: 'setKind'; ids: number[]; kind: FaceKind } | { op: 'join'; ids: number[] }) {
  try {
    const res = (await worker.call(req)) as EditedResult;
    currentReview = res.review;
    toast(res.edit.message, { kind: res.edit.ok ? 'ok' : 'error' });
    if (!res.edit.ok) return;
    selectedFaces = [];
    activeKindFilter = null;
    viewer.clearHighlight();
    drawMainViewer(false);
    renderSelection();
    renderSurfaces();
    // Rebuild STEP automatically so Download STEP stays in sync with the edited reading.
    loop.invalidate();
    loop.request();
  } catch (err) {
    toast(err instanceof Error ? err.message : 'Face edit failed', { kind: 'error' });
  }
}

function showStep(r: Made) {
  if (stageMode !== 'edit') drawMainViewer(false);
  renderSurfaces();
  renderSelection();

  const rep = r.report;
  const c = rep.check;
  const totalFaces = r.faces.length;
  const analyticCount = totalFaces - (rep.faces.bspline ?? 0);
  const analyticPct = totalFaces > 0 ? Math.round((analyticCount / totalFaces) * 100) : 100;

  const badges: HTMLElement[] = [
    el('span', {
      className: `sts-badge ${c.wideGaps === 0 ? 'sts-badge--ok' : 'sts-badge--warn'}`,
      text: c.wideGaps === 0 ? 'Watertight solid' : `${c.wideGaps} wide gap${c.wideGaps === 1 ? '' : 's'}`,
    }),
  ];
  if (rep.holes > 0) badges.push(el('span', { className: 'sts-badge', text: `${rep.holes} hole${rep.holes === 1 ? '' : 's'} patched` }));
  if (rep.droppedSheets > 0) badges.push(el('span', { className: 'sts-badge', text: `${rep.droppedSheets} stray sheet${rep.droppedSheets === 1 ? '' : 's'} removed` }));
  if (rep.cavities > 0) badges.push(el('span', { className: 'sts-badge', text: `${rep.cavities} cavit${rep.cavities === 1 ? 'y' : 'ies'} preserved` }));

  const kpis = el('div', { className: 'sts-kpis' }, [
    kpiCell('Max dev', `${fmtShortMm(rep.offMesh)} mm`),
    kpiCell('Analytic', `${analyticPct}%`),
    kpiCell('Faces', String(totalFaces)),
  ]);

  const rows: HTMLElement[] = [
    metricRow('Max surface error', fmtMm(rep.maxError)),
    metricRow('Worst edge gap', fmtMm(c.worstGap)),
  ];
  if (rep.snapped > 0) rows.push(metricRow('Dimensions snapped', String(rep.snapped)));

  healthBody.replaceChildren(
    el('div', { className: 'sts-badges' }, badges),
    kpis,
    ...rows,
    ...(c.notes.length ? c.notes : ['Every edge meets both of its faces.']).map((note) => el('p', { className: 'vl-hint', text: note })),
  );
  healthSection.setDetail(`${analyticPct}% analytic · ${totalFaces}`);
  healthSection.hidden = false;

  const showCleanedStl = Boolean(currentMesh) && (rep.holes > 0 || rep.droppedSheets > 0 || currentFile?.format !== 'stl');
  cleanedStlBtn.hidden = !showCleanedStl;
  extraExports.hidden = false;
  status.set(`${r.fileName} · ${totalFaces} ${totalFaces === 1 ? 'face' : 'faces'} · ${(rep.ms / 1000).toFixed(1)} s`);
}

// ---------------------------------------------------------------------------
// OPENING A FILE
// ---------------------------------------------------------------------------
async function open(bytes: ArrayBuffer, name: string) {
  const read = ++reads;
  const format = modelFormatOf(name) ?? 'stl';
  currentFile = { name, format, triangles: 0 };
  currentMesh = null;
  currentReview = [];
  selectedFaces = [];
  activeKindFilter = null;
  sourceLabel.textContent = `SOURCE · ${format.toUpperCase()}`;

  fileCardName.textContent = name;
  fileCardSub.textContent = `${format.toUpperCase()} · Reading…`;
  dropEl.hidden = true;
  fileCard.hidden = false;
  qualityControl.hidden = false;

  loop.invalidate();
  viewer.clearHighlight();
  viewer.setParts([]);
  kindSection.hidden = true;
  healthSection.hidden = true;
  faceSection.hidden = true;
  extraExports.hidden = true;
  status.setProgress(0);
  status.set(`Reading ${name}…`);

  try {
    const r = (await worker.call({ op: 'read', bytes, name, clean: qualityMode === 'clean' })) as ReadResult;
    if (read !== reads) return;
    currentFile.triangles = r.triangles;
    currentMesh = r.stl;
    currentReview = r.review;
    fileCardSub.textContent = `${format.toUpperCase()} · ${r.triangles.toLocaleString()} tris`;

    centre = middle(r.stl.positions);
    stlViewer.setParts([{ name: format.toUpperCase(), positions: r.stl.positions, indices: r.stl.indices, color: PART_COLOUR }], true, centre);
    // Show the reading immediately in the main viewer (with refit on new file) while STEP builds.
    viewer.setParts(
      r.review.map((f, i) => ({
        name: `Face ${i + 1}`,
        positions: f.positions,
        indices: f.indices,
        edges: f.edges,
        color: shadeMode === 'edges' ? PART_COLOUR : shade(rgb(hexOf(f.kind)), i),
      })),
      true,
      centre,
    );
    loop.request();
  } catch (err) {
    if (read !== reads) return;
    status.setProgress(null);
    stlViewer.setParts([]);
    viewer.setParts([]);
    dropEl.hidden = false;
    fileCard.hidden = true;
    qualityControl.hidden = true;
    status.set(`Could not read this ${format.toUpperCase()}: ${(err as Error).message}`, 'error');
  }
}

async function reparseCurrent() {
  if (!currentFile) return;
  const read = ++reads;
  selectedFaces = [];
  activeKindFilter = null;
  loop.invalidate();
  viewer.clearHighlight();
  faceSection.hidden = true;
  status.setProgress(0);
  status.set(`Rebuilding (${qualityMode === 'clean' ? 'Clean CAD' : 'Strict'})…`);
  try {
    const r = (await worker.call({ op: 'reparse', clean: qualityMode === 'clean' })) as ReadResult;
    if (read !== reads) return;
    currentMesh = r.stl;
    currentReview = r.review;
    if (stageMode === 'edit') drawMainViewer(false);
    loop.request();
  } catch (err) {
    if (read !== reads) return;
    status.setProgress(null);
    status.set(`Could not rebuild: ${(err as Error).message}`, 'error');
  }
}

async function openFiles(files: File[]) {
  const f = files[0];
  if (!f) return;
  if (!modelFormatOf(f.name)) {
    status.set('Open an STL, OBJ or 3MF file.', 'error');
    return;
  }
  void open(await f.arrayBuffer(), f.name);
}

// ---------------------------------------------------------------------------
// STAGE TOOLBAR, VIEWPORTS & SHELL ASSEMBLY
// ---------------------------------------------------------------------------
const status = stageStatus('Loading the sample…');

const stageBar = previewBar<StageMode>({
  label: 'View',
  modes: {
    options: [
      { value: 'step', label: 'STEP' },
      { value: 'split', label: 'Split' },
      { value: 'source', label: 'Source' },
      { value: 'edit', label: 'Edit' },
    ],
    value: stageMode,
    onChange: (v) => applyStageMode(v),
  },
});

const shadeBar = previewBar<ShadeMode>({
  label: 'Shading',
  modes: {
    options: [
      { value: 'surfaces', label: 'Surfaces' },
      { value: 'edges', label: 'Edges' },
    ],
    value: shadeMode,
    onChange: (v) => {
      shadeMode = v;
      drawMainViewer(false);
    },
  },
});

const resetCamBtn = iconButton({
  icon: ICONS.target,
  label: 'Reset camera view',
  onClick: () => {
    viewer.setView('iso');
    stlViewer.setView('iso');
  },
});

const stlCanvas = el('div', { className: 'sts-view' });
const stepCanvas = el('div', { className: 'sts-view' });
const sourceLabel = el('span', { className: 'sts-pane__name', text: 'SOURCE · STL' });
const stepLabel = el('span', { className: 'sts-pane__name', text: 'STEP · B-REP' });
sourceLabel.hidden = true;
stepLabel.hidden = true;

const sourcePane = el('div', { className: 'sts-pane' }, [stlCanvas, sourceLabel]);
const stepPane = el('div', { className: 'sts-pane' }, [stepCanvas, stepLabel]);
sourcePane.hidden = true; // Concept B default: full-bleed STEP hero stage

const stageCanvas = el('div', { className: 'sts-stage-canvas' }, [sourcePane, stepPane]);
const hint = el('p', {
  className: 'vl-stage__hint',
  text: 'Click a face to inspect · Drag to orbit · Scroll to zoom.',
});

const shell = appShell({
  topbar: topbarLinks({ themeToggle: true, themeStorageKey: 'stl-to-step-theme' }),
  stage: [stageCanvas, stageTools([stageRow([stageBar.root, shadeBar.root, resetCamBtn])]), status.root, hint],
  right: {
    header: [generatorHeader({ title: 'Mesh to STEP', hideCredit: true })],
    scroll: [fileSection, healthSection, faceSection, kindSection],
    footer: [footerStack],
  },
});
document.getElementById('app')!.append(shell.root);

// Initialize viewers: main viewer supports click & Shift+click face selection with crisp outlines.
const stlViewer = createViewer(stlCanvas, { frame: { fill: 0.78 } });
const viewer = createViewer(stepCanvas, { frame: { fill: 0.78 }, multiSelect: true, outline: true });
stlViewer.setPlate('grid');
viewer.setPlate('grid');
stlViewer.setPaused(true);

viewer.onPartPick(() => {
  activeKindFilter = null;
  selectedFaces = viewer.selection();
  renderSelection();
  renderSurfaces();
});

// Synchronized cameras between Source and STEP panes when both are visible.
let following = false;
for (const [from, to] of [[stlViewer, viewer], [viewer, stlViewer]]) {
  from.controls.addEventListener('change', () => {
    if (following || stageMode !== 'split') return;
    following = true;
    to.camera.position.copy(from.camera.position);
    to.camera.quaternion.copy(from.camera.quaternion);
    to.controls.target.copy(from.controls.target);
    to.controls.update();
    following = false;
  });
}

// Drag-and-drop anywhere on the stage opens a new file.
stageCanvas.addEventListener('dragover', (e) => e.preventDefault());
stageCanvas.addEventListener('drop', (e) => {
  e.preventDefault();
  if (e.dataTransfer?.files?.length) void openFiles([...e.dataTransfer.files]);
});

// Load the default sample immediately so the first screen is a finished conversion.
void (async () => {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}samples/${SAMPLE}`);
    if (!res.ok) throw new Error(String(res.status));
    void open(await res.arrayBuffer(), SAMPLE);
  } catch {
    status.set('Drop an STL, OBJ or 3MF on the right.');
  }
})();
