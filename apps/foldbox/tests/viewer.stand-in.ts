/** The 3D view as a mount test sees it: the boxes shown, which of them asked for the camera, and
 *  the options it was made with. */
export const shown = { refits: [] as boolean[], plate: '', settles: 0, paused: false, options: {} as Record<string, unknown> };
let turned: (() => void)[] = [];
/** Someone turns the model by hand. */
export const turn = () => turned.forEach((fn) => fn());

export function createViewer(_container: unknown, options: Record<string, unknown> = {}) {
  shown.options = options;
  turned = [];
  return {
    controls: { addEventListener: (type: string, fn: () => void) => void (type === 'start' && turned.push(fn)) },
    setFoldRig: (_rig: unknown, refit = false) => void shown.refits.push(refit),
    settleFoldRig: () => void shown.settles++,
    setPlate: (plate: string) => void (shown.plate = plate),
    setPaused: (on: boolean) => void (shown.paused = on),
    renderCoverPng: async () => null,
    setTheme() {},
    dispose() {},
  };
}
