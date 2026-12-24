// "Adjust image": crop and tune a picture before it is traced, with the result beside the sliders.
// Removing the background stays a setting (Colors): this window only shows whether anything would
// be left of the picture without it.
import { el, segmentedControl, sliderRow, splitDialog } from '@vostok/ui-kit';
import { preprocessImage, stripBackground, type CropRatio, type PreprocessParams, type RgbaImage } from '@vostok/trace';

export interface AdjustOptions {
  /** The picture as it came in: every change starts from it, never from an earlier result. */
  base: RgbaImage;
  /** Where the sliders start. `keepBackground`: every pixel counts as the picture. */
  adjust: PreprocessParams;
  onDone(image: RgbaImage, adjust: PreprocessParams): void;
}

type Tone = Exclude<keyof PreprocessParams, 'cropRatio' | 'keepBackground' | 'thicknessMm'>;
const TONES: [Tone, string][] = [
  ['exposure', 'Exposure'],
  ['contrast', 'Contrast'],
  ['saturation', 'Saturation'],
  ['brightness', 'Brightness'],
  ['whiteBalance', 'White balance'],
  ['highlights', 'Highlights'],
  ['shadows', 'Shadows'],
];
const RATIOS: CropRatio[] = ['free', '1:1', '4:3', '3:2', '16:9'];

const ALPHA_THRESHOLD = 128;

/** Something is left to trace once the background goes, as the trace itself will find. */
function hasShape(img: RgbaImage, keepBackground: boolean): boolean {
  if (keepBackground) return true;
  const copy = { data: new Uint8ClampedArray(img.data), width: img.width, height: img.height };
  stripBackground(copy);
  let solid = 0;
  for (let p = 3; p < copy.data.length; p += 4) if (copy.data[p] >= ALPHA_THRESHOLD) solid++;
  return solid > 8; // a few stray pixels are not a shape
}

export function openAdjustImage(opts: AdjustOptions): void {
  const adjust = { ...opts.adjust };
  let result = opts.base;
  let usable = true;

  const canvas = el('canvas') as HTMLCanvasElement;
  const problem = el('p', { className: 'vl-hint', text: 'Nothing is left to print. Adjust the image and try again.' });
  const draw = () => {
    result = preprocessImage(opts.base, adjust);
    canvas.width = result.width;
    canvas.height = result.height;
    canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(result.data), result.width, result.height), 0, 0);
    usable = hasShape(result, adjust.keepBackground);
    problem.hidden = usable;
  };
  // A slider can report many times a frame; one drawing of the picture does for all of them.
  let frame = 0;
  const drawSoon = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  };

  splitDialog({
    title: 'Adjust image',
    stage: el('div', { className: 'mg-picture' }, [canvas]),
    controls: el('div', { className: 'mg-stack' }, [
      el('p', { className: 'vl-hint', text: 'Flat colors and bold shapes print best. Photos rarely do.' }),
      segmentedControl<CropRatio>({
        label: 'Crop',
        options: RATIOS.map((value) => ({ value, label: value === 'free' ? 'Free' : value })),
        value: adjust.cropRatio,
        onChange: (v) => { adjust.cropRatio = v; draw(); },
      }),
      ...TONES.map(([key, label]) => sliderRow({
        label, min: 0, max: 2, step: 0.05, value: adjust[key],
        format: (v) => `${Math.round(v * 100)}%`,
        parse: (typed) => typed / 100,
        onInput: (v) => { adjust[key] = v; drawSoon(); },
      })),
    ]),
    footer: problem,
    onClose: () => cancelAnimationFrame(frame),
    actions: [
      { label: 'Cancel' },
      {
        label: 'Use this image',
        primary: true,
        onClick: () => {
          draw(); // a slider let go a moment ago may not be drawn yet
          if (!usable) return false;
          opts.onDone(result, adjust);
          return undefined;
        },
      },
    ],
  });
  draw();
}
