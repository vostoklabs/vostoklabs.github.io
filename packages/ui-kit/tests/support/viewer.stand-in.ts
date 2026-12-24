/** The 3D view as `runInPage` scenarios see it: what was shown, and which models asked for the camera. */
export const shown = { refits: [] as boolean[], parts: [] as any[] };

export function createViewer() {
  return {
    controls: { addEventListener() {} },
    setParts: (parts: any[], refit = false) => {
      shown.parts = parts;
      shown.refits.push(refit);
    },
    setView() {},
    setPlate() {},
    setPartColor() {},
    setTheme() {},
    dispose() {},
  };
}
