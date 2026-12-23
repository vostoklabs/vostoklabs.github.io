// Three buttons to click: I, a heart, U.
import { CLICKER_SLOTS, ROW_RING, rowClicker, type Mark } from '../engines/clicker';
import type { Gift } from '../gift';

const MOST = 2;

export const gift: Gift = {
  id: 'love-clicker',
  group: 'games',
  name: 'Love clicker',
  line: 'Three buttons: I, a heart, U',
  words: [{ key: 'first', label: 'First button', sample: 'I', max: MOST }, { key: 'last', label: 'Last button', sample: 'U', max: MOST }],
  settings: [{ kind: 'font', size: true }, { kind: 'symbol', always: true, size: true, turn: true }, ROW_RING, { kind: 'fit' }],
  slots: CLICKER_SLOTS,
  pair: 'classic',
  defaults: { font: 'archivo-black', symbol: 'heart' },
  views: [{ id: 'together', label: 'Together' }, { id: 'apart', label: 'Apart' }],
  cardView: 'card',
  look: [-0.15, -1.1, 1.35],
  parts: 'clicker',
  build(k, v) {
    const [first, last] = [v.first, v.last].map((t) => String(t ?? '').toUpperCase().replace(/\s+/g, ''));
    if ([first!, last!].some((t) => [...new Intl.Segmenter().segment(t)].length > MOST)) return { pieces: [], problems: [`${MOST} letters at most on a button. Shorten it.`] };
    // A heart is a button of its own shape; any other symbol stands on a button like the letters'.
    const middle: Mark = v.symbol === 'heart' ? { heart: 31, symbol: k.mark(v, 13) } : { symbol: k.mark(v, 10) };
    return rowClicker(k, v, { marks: [{ text: first! }, middle, { text: last! }] });
  },
};
