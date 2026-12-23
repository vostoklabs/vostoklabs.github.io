// A chunky candy heart with a message: press it and it clicks.
import { CLICKER_SLOTS, HEART_RING, heartClicker } from '../engines/clicker';
import type { Gift } from '../gift';

export const gift: Gift = {
  id: 'candy-clicker',
  group: 'games',
  name: 'Candy clicker',
  line: 'A candy heart that clicks',
  words: [{ key: 'words', label: 'Words', sample: 'HUG ME', max: 14 }],
  // Smaller, the skirt meets the switch on its way down.
  settings: [{ kind: 'size', key: 'size', label: 'Width', min: 42, max: 65 }, { kind: 'font', size: true, turn: true }, HEART_RING, { kind: 'fit' }],
  // The candy takes the pastel; its words and the base take the strong colour.
  slots: [...CLICKER_SLOTS].reverse(),
  pair: 'blush',
  defaults: { size: 48, font: 'lilita-one' },
  views: [{ id: 'together', label: 'Together' }, { id: 'apart', label: 'Apart' }],
  cardView: 'card',
  look: [-0.3, -1.15, 1.25],
  parts: 'clicker',
  // The roof over the hollow of the largest candy, from the post to the skirt.
  limits: { bridge: 20 },
  build: (k, v) => heartClicker(k, v, {
    text: String(v.words ?? ''),
    tooLong: 'These words are too long here. Shorten them or pick a narrower font.',
    stacked: true,
    // Wide and blunt, and puffier than the heart clicker, as the sweets are.
    shape: { tall: 0.88, tip: 0.18 },
    face: 8,
    pillow: { r: 4.6, h: 6 },
  }),
};
