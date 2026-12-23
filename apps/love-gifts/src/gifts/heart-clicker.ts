// A soft heart standing in a heart: press it and it clicks.
import { CLICKER_SLOTS, HEART_RING, heartClicker } from '../engines/clicker';
import type { Gift } from '../gift';

export const gift: Gift = {
  id: 'heart-clicker',
  group: 'games',
  name: 'Heart clicker',
  line: 'Press the heart, it clicks',
  words: [{ key: 'name', label: 'Name', sample: 'Mia', max: 12, role: 'name' }],
  settings: [{ kind: 'size', key: 'size', label: 'Width', min: 40, max: 65 }, { kind: 'font', size: true, turn: true }, { kind: 'symbol', size: true, turn: true }, HEART_RING, { kind: 'fit' }],
  slots: CLICKER_SLOTS,
  pair: 'classic',
  defaults: { size: 46, font: 'pacifico', symbol: 'heart' },
  views: [{ id: 'together', label: 'Together' }, { id: 'apart', label: 'Apart' }],
  cardView: 'card',
  look: [-0.3, -1.15, 1.25],
  parts: 'clicker',
  // The roof over the hollow of the largest heart, from the post to the skirt.
  limits: { bridge: 22 },
  build: (k, v) => heartClicker(k, v, { text: String(v.name ?? ''), tooLong: 'This name is too long here. Shorten it or pick a narrower font.' }),
};
