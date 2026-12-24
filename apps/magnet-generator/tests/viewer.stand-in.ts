/* The 3D view as the scenarios see it, seen from straight above at one pixel a millimeter: what was
   shown, a hand that clicks its parts, and the magnets' markers with a hand that drags them. */
export const shown = {
  refits: [] as boolean[],
  views: [] as string[],
  parts: [] as any[],
  /** The markers on the model, as they were last drawn, or null. */
  markers: null as any,
  /** Click part `index` (null: beside the model) at a point of the body, mm. */
  click: (_index: number | null, _x = 0, _y = 0) => {},
  /** Take hold of a magnet and drag it this far, mm. `between`: what to wait for halfway. */
  async dragMarker(index: number, dx: number, dy: number, { between }: { between?: () => Promise<unknown> } = {}) {
    const { x, y } = shown.markers.at[index];
    const at = (part: number, phase: string) => onDrag(index, { from: [x, y], to: [x + dx * part, y + dy * part] }, phase);
    at(0, 'start');
    at(0.5, 'move');
    await between?.();
    at(1, 'move');
    at(1, 'end');
  },
  disposed: 0,
};
let onDrag: (index: number, drag: any, phase: string) => void = () => {};

const still = { clone: () => still, equals: () => true };

export function createViewer() {
  return {
    controls: { addEventListener() {} },
    camera: { position: still },
    setParts: (parts: any[], refit = false) => {
      shown.parts = parts;
      shown.refits.push(refit);
    },
    setView: (view: string) => void shown.views.push(view),
    onPartPick: (cb: (index: number | null, e: object) => void) => {
      shown.click = (index, x = 0, y = 0) => cb(index, { clientX: x, clientY: y });
    },
    pickPoint: (x: number, y: number) => [x, y, 0],
    clearHighlight() {},
    setPlate() {},
    dispose: () => void shown.disposed++,
  };
}

export function markers(_viewer: unknown, opts: { onDrag: typeof onDrag }) {
  onDrag = opts.onDrag;
  return {
    set: (m: unknown) => { shown.markers = m; },
    held: () => null,
    dispose: () => void shown.disposed++,
  };
}
