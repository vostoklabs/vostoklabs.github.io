import { el } from '../dom';

/*
  The stage's helper: a small two-column list of what you can do with the mouse on the 3D view
  and what it does, in the stage's bottom-right corner. A list rather than one sentence, so a
  generator can say more than rotate, pan and zoom (a lid that opens when dragged) without the
  line growing across the stage.

  Beside `.vl-stage__hint` rather than in place of it: that paragraph and its rule stay as they
  are for the apps that use them. It takes no pointer events, so a drag that starts on it turns
  the view, and it is hidden where it would cover the model: a small window or a short one
  (stage-help.css).
*/

export interface StageHelpRow {
  /** What the person does: "Drag", "Right-drag", "Scroll". */
  input: string;
  /** What it does: "Rotate", "Open or close". */
  does: string;
}

export interface StageHelpOptions {
  rows: StageHelpRow[];
  /** The list's accessible name. Default "Mouse controls". */
  label?: string;
}

export type StageHelpHandle = HTMLElement & {
  /** Replace the rows, e.g. without the lid rows when the model has no lid. */
  setRows(rows: StageHelpRow[]): void;
};

/** `stage.append(stageHelp({ rows: [{ input: 'Drag', does: 'Rotate' }, …] }))`. */
export function stageHelp(opts: StageHelpOptions): StageHelpHandle {
  const root = el('dl', { className: 'vl-stage-help', attrs: { 'aria-label': opts.label ?? 'Mouse controls' } }) as unknown as StageHelpHandle;
  root.setRows = (rows) => {
    root.replaceChildren(
      ...rows.flatMap((r) => [
        el('dt', { className: 'vl-stage-help__input', text: r.input }),
        el('dd', { className: 'vl-stage-help__does', text: r.does }),
      ]),
    );
  };
  root.setRows(opts.rows);
  return root;
}
