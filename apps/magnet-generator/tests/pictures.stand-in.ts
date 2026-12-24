/* Pictures for the scenarios, in place of the browser's decoder: drawn here, by name. And a canvas
   that keeps its pixels, so a project's picture goes into its file and comes back out. */
import { MiniElement } from '../../../packages/ui-kit/tests/support/mini-dom';

export interface RgbaImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

type Rgb = [number, number, number];
export const RED: Rgb = [200, 16, 46];
export const BLUE: Rgb = [10, 92, 213];
export const YELLOW: Rgb = [245, 197, 24];

/** On white: a red plate with two blue dots and a yellow bar. `wide` is without the bar. `speck` has a
 *  third blue dot, first in the picture and too small to print on a small magnet. */
export function picture(kind = 'plain'): RgbaImage {
  const width = 200;
  const height = kind === 'wide' ? 100 : 160;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  if (kind === 'empty') return { data, width, height };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x < 10 || x >= 190 || y < 10 || y >= height - 10) continue;
      let color = RED;
      if (Math.hypot(x - 60, y - 50) < 20 || Math.hypot(x - 140, y - 50) < 20) color = BLUE;
      if (kind === 'speck' && Math.hypot(x - 30, y - 22) < 2.6) color = BLUE;
      if (kind !== 'wide' && x > 40 && x < 160 && y > 100 && y < 125) color = YELLOW;
      data.set([...color, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

export const drawToImageData = picture;
export const loadUrlToImage = async () => picture();
export const loadFileToImage = async (file: File) => picture(file.name.replace(/\.\w+$/, ''));

const g = globalThis as any;
// The document's own events are plain objects; node's do not let it say what was pressed.
g.Event = class {
  constructor(public type: string, init?: object) { Object.assign(this, init); }
};
g.ImageData ??= class {
  constructor(public data: Uint8ClampedArray, public width: number, public height: number) {}
};
Object.assign(MiniElement.prototype, {
  setPointerCapture() {},
  getContext(this: any) {
    const canvas = this;
    return {
      createImageData: (w: number, h: number) => new g.ImageData(new Uint8ClampedArray(w * h * 4), w, h),
      putImageData: (d: RgbaImage) => { canvas.pixels = d; },
      drawImage: (d: { pixels: RgbaImage }) => { canvas.pixels = d.pixels; },
      getImageData: () => canvas.pixels,
    };
  },
  toDataURL(this: any) {
    const { data, width, height } = this.pixels as RgbaImage;
    return `data:test;${width}x${height},${Buffer.from(data).toString('base64')}`;
  },
});
g.Image = class {
  pixels!: RgbaImage;
  onload?: () => void;
  onerror?: () => void;
  set src(url: string) {
    const [, w, h, bytes] = /^data:test;(\d+)x(\d+),(.*)$/.exec(url) ?? [];
    if (!bytes) { setTimeout(() => this.onerror?.()); return; }
    this.pixels = { width: Number(w), height: Number(h), data: new Uint8ClampedArray(Buffer.from(bytes, 'base64')) };
    setTimeout(() => this.onload?.());
  }
  get naturalWidth() { return this.pixels.width; }
  get naturalHeight() { return this.pixels.height; }
};
/** The picture as a project file holds it. */
export const inFile = (p: RgbaImage) => `data:test;${p.width}x${p.height},${Buffer.from(p.data).toString('base64')}`;
