// My model: bring a model file and it hangs by its largest flat side that stands upright, or by the
// side you press on it. The hooks are picked on its back like every other accessory's. It has a
// stop of its own on the rail: a file brought in goes on the stage whatever was on it. A project whose
// file is not here shows a sample pen cup.
import { button, dropZone, el, ICONS, sourceTag, uploadCta, type ValueRow } from '@vostok/ui-kit';
import { modelFormatOf } from '@vostok/export/read';
import type { ModelSpec, Vec3 } from '../geometry/model';
import { SAMPLE } from '../model/words';
import { addModelFile, ensureInWorker, forgetModelFile, modelFile } from '../model-files';
import { HANGING, MARK_SEED, coerceFields, defineAccessory, finite, hangingSpec, mm, rgb, sizeWords, type Hanging, type Host } from './common';

export interface ModelSettings extends Hanging {
  /** The model on the stage: a file brought in this visit, by its key; '' for the sample. */
  model: string;
  /** The side against the board, a direction in the model's own frame; null for its largest flat
   *  side that stands upright. */
  back: Vec3 | null;
}

const DEFAULTS: ModelSettings = { model: SAMPLE, back: null, hang: 'hooks', ...HANGING };
const ACCEPT = '.stl,.3mf,.obj';
/** Bringing a file in from elsewhere on the page: `controls` fills it in. */
export const modelUpload = { accept: ACCEPT, take: (_files: File[]) => {} };
/** The largest file read: past this a phone's tab does not survive the parse. */
const MAX_BYTES = 100 * 1024 * 1024;

/** A side from a project file: a direction, or the engine's (null). */
function coerceBack(raw: unknown): Vec3 | null {
  if (!Array.isArray(raw) || raw.length !== 3 || !raw.every(finite)) return null;
  const [x, y, z] = raw as Vec3;
  const l = Math.hypot(x, y, z);
  return l > 1e-9 ? [x / l, y / l, z / l] : null;
}

/** The file on the stage, or the sample when the one named is not here (a loaded project). */
const keyOf = (s: ModelSettings) => (modelFile(s.model) ? s.model : SAMPLE);

/** A new model, or a new side of it: the hooks start again from the engine's. */
const freshSide = (s: ModelSettings, change: Partial<ModelSettings>) => Object.assign(s, { back: null, hangAt: null, moveAcross: 0, moveUp: 0, ...change });

function controls(host: Host<ModelSettings>) {
  const done = () => {
    host.resync();
    host.changed(true);
    host.commit();
  };

  // ---- the file: the big target while the sample shows, a slim row to replace one of yours ----
  async function take(file?: File) {
    if (!file) return;
    if (!modelFormatOf(file.name)) return host.say(`${file.name} is not a model file: bring an STL, 3MF or OBJ.`);
    if (file.size > MAX_BYTES) return host.say(`${file.name} is too big to read here: keep it under 100 MB.`);
    const added = addModelFile(file.name, await file.arrayBuffer());
    try {
      await ensureInWorker(host.ask, added.key);
    } catch (err) {
      forgetModelFile(added.key);
      return host.say(`Could not read ${file.name}: ${(err as Error).message}`);
    }
    freshSide(host.state(), { model: added.key });
    host.takeStage();
    done();
  }
  const onFiles = (files: File[]) => void take(files[0]);
  modelUpload.take = onFiles;
  const drop = dropZone({ title: 'Drop your model here', text: 'STL, 3MF or OBJ, or click to browse', note: 'Hooks go on its flattest side', accept: ACCEPT, onFiles });
  const replace = uploadCta({ label: 'Replace model', icon: ICONS.upload, accept: ACCEPT, onFiles });
  // Something else is on the stage: the way back to the model.
  const show = button({ label: 'Back to my model', onClick: () => host.takeStage() });
  const fileLine = el('p', { className: 'vl-hint' });
  const source = el('div', { className: 'pe-model' }, [drop, show, replace, fileLine]) as unknown as ValueRow<string>;
  let shown = SAMPLE;
  source.setValue = (key) => {
    shown = key;
    const file = modelFile(key), on = host.onStage();
    drop.hidden = !!file;
    replace.hidden = !file;
    show.hidden = !file || on;
    fileLine.hidden = !file && !on;
    fileLine.textContent = file ? [file.name, ...(file.info?.notes ?? [])].join(' ') : 'A sample pen cup, until you bring your own.';
  };
  source.getValue = () => shown;
  source.setDisabled = () => {};

  // ---- the side against the board: the engine's, or one pressed on the model ----
  let choosing = false;
  const sideLine = el('p', { className: 'vl-hint' });
  const sideTag = sourceTag({ label: 'Auto', onReset: () => (freshSide(host.state(), {}), done()) });
  const choose = button({
    label: 'Choose the side for the board',
    icon: ICONS.target,
    emphasis: 'secondary',
    onClick: () => {
      if (choosing) return host.cancelPick();
      choosing = true;
      paintChoose();
      host.pickOnPart('Click the flat side that goes against the board.', async (point) => {
        choosing = false;
        paintChoose();
        if (!point) return;
        const s = host.state();
        const dir = (await host.ask({ kind: 'model-face', key: keyOf(s), back: s.back, point })) as Vec3 | null;
        if (!dir) return;
        freshSide(host.state(), { back: dir });
        done();
      });
    },
  });
  const paintChoose = () => choose.setLabel(choosing ? 'Cancel' : 'Choose the side for the board');
  const side = el('div', { className: 'pe-model' }, [el('div', { className: 'pe-hang-line' }, [sideLine, sideTag]), choose]) as unknown as ValueRow<Vec3 | null>;
  let back: Vec3 | null = null;
  side.setValue = (v) => {
    back = v;
    sideLine.textContent = v ? 'Hangs by the side you chose.' : 'Hangs by its largest flat side.';
    sideTag.set({ label: v ? 'Yours' : 'Auto', local: !!v });
  };
  side.getValue = () => back;
  side.setDisabled = () => {};

  return { model: source, back: side };
}

export const model = defineAccessory<ModelSettings>({
  id: 'model', name: 'My model', word: 'model', file: 'pegboard-model.3mf',
  defaults: DEFAULTS,
  coerce: (raw) => {
    const s = coerceFields(raw, DEFAULTS);
    s.back = coerceBack((raw as { back?: unknown } | null)?.back);
    return s;
  },
  spec: (s, shared, board = true): ModelSpec => ({
    kind: 'model', key: keyOf(s), back: keyOf(s) === s.model ? s.back : null, ...hangingSpec(s),
    fit: shared.fit, boardThickness: shared.boardThickness, color: rgb(shared.bodyColor), seed: MARK_SEED, board,
  }),
  controls,
  rail: { model: ['model', 'back'] },
  ready: [],
  readyHeading: '',
  // Picked on its back: the steppers never show.
  hangOptions: () => ({ auto: { across: 1, rows: 1 }, min: { across: 1, rows: 1 }, max: { across: 1, rows: 1 } }),
  resetKeeps: ['model'],
  sourceModel: (s) => modelFile(s.model)?.name,
  headline: (b) => `${mm(b.result.report.size[0])} × ${mm(b.result.report.size[1])} × ${mm(b.result.report.size[2])} mm`,
  arrows(b) {
    const r = b.result.report;
    if (!r.bounds) return null;
    return {
      min: r.bounds.min,
      max: r.bounds.max,
      labels: { x: `Width ${sizeWords(r.size[0])}`, y: `Depth ${sizeWords(r.size[1])}`, z: `Height ${sizeWords(r.size[2])}` },
    };
  },
  // Its sizes are the file's: none of them is typed here.
  sizes: {},
});
