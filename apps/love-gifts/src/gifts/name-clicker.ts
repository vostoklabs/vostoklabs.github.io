// A name to click: a button for every letter, and a heart after it.
import { CLICKER_SLOTS, ROW_RING, rowClicker, type Mark, type Row } from '../engines/clicker';
import type { Gift } from '../gift';

const MOST = 8;

export const gift: Gift = {
  id: 'name-clicker',
  group: 'games',
  name: 'Name clicker',
  line: 'A button for every letter',
  words: [{ key: 'name', label: 'Name', sample: 'MIA', max: MOST, role: 'name' }],
  settings: [
    // Soft is the pillow button; the others are hard keycaps, by the names of their files.
    { kind: 'pick', key: 'keycap', label: 'Keycap', in: 'shape', pictures: true, options: [{ id: 'soft', label: 'Soft' }, { id: 'low', label: 'Low' }, { id: 'standard', label: 'Tall' }, { id: 'thocky', label: 'Faceted' }] },
    { kind: 'pick', key: 'frame', label: 'Base', in: 'shape', pictures: true, options: [{ id: 'open', label: 'Open' }, { id: 'walls', label: 'Walls' }] },
    { kind: 'font', size: true },
    { kind: 'symbol', size: true, turn: true },
    ROW_RING,
    { kind: 'fit' },
  ],
  slots: CLICKER_SLOTS,
  pair: 'blush',
  defaults: { font: 'archivo-black', symbol: 'heart' },
  views: [{ id: 'together', label: 'Together' }, { id: 'apart', label: 'Apart' }],
  cardView: 'card',
  look: [-0.15, -1.1, 1.35],
  parts: 'clicker',
  build(k, v) {
    const typed = String(v.name ?? '').toUpperCase().replace(/\s+/g, '');
    const letters = [...new Intl.Segmenter().segment(typed)].map((s) => s.segment).filter((s) => !k.line(s, String(v.font), 10).empty());
    if (!letters.length) return { pieces: [], problems: ['Type a name'] };
    if (letters.length > MOST) return { pieces: [], problems: [`${MOST} letters at most here. Shorten it.`] };
    const last = k.mark(v, 10);
    return rowClicker(k, v, {
      marks: [...letters.map((text): Mark => ({ text })), ...(last ? [{ symbol: last, swapped: true }] : [])],
      keys: { style: v.frame === 'walls' ? 'walls' : 'open', cap: v.keycap === 'soft' ? undefined : (v.keycap as NonNullable<Row['keys']>['cap']) },
    });
  },
};
