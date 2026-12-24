/** The kit's 3D view stand-in, with what this generator also asks of a viewer: a camera, which steps
 *  back for a larger model as the real one does, and pictures. */
import { createViewer as kitViewer, shown } from '../../../packages/ui-kit/tests/support/viewer.stand-in';

export { shown };
export const seen = { anchors: [] as [number, number, number][], pictures: 0, camera: null as any };

const point = (x: number, y: number, z: number) => ({
  x, y, z,
  clone() { return point(this.x, this.y, this.z); },
  copy(p: { x: number; y: number; z: number }) { Object.assign(this, { x: p.x, y: p.y, z: p.z }); return this; },
});

export function createViewer() {
  const base = kitViewer();
  const camera = { position: point(100, -100, 75) };
  seen.camera = camera;
  return {
    ...base,
    camera,
    controls: { addEventListener() {}, target: point(0, 0, 0) },
    setParts(parts: any[], refit: boolean, anchor: [number, number, number]) {
      base.setParts(parts, refit);
      seen.anchors.push(anchor);
      camera.position.x += 5;
    },
    setPlateVisible() {},
    setPartPose() {},
    setPartOffset() {},
    setOrbitEnabled() {},
    onPartPick() {},
    pickPart: () => null,
    pickOnPlane: () => null,
    renderToPng: async () => null,
    renderThumbnail: () => `data:image/png;base64,${seen.pictures++}`,
  };
}
