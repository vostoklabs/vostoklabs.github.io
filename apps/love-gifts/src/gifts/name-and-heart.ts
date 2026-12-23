// Chunky letters and a heart on a plate with straight sides and round ends. With a border, the letters
// stand on a field of a third colour, one even rim in from the edge.
import type { Gift } from '../gift';
import { bandOn, bandShape, chunkyLine, plateEnd, sized } from '../engines/lettering';
import { AIR, FOOT, SMALL } from '../kit/kit';
import { keyRing } from '../kit/props';

/** How long a keychain gets, in its heights, before its letters get smaller; and what still lies on the
 *  smallest plate, mm. */
const LONG = 4.75;
const LONGEST = 170;
/** What a tab adds to its length, mm. */
const TAB = 7;
const BORDER = 0.8;

export const gift: Gift = {
  id: 'name-and-heart',
  group: 'keychains',
  name: 'Name keychain',
  line: 'Thick letters and a heart',
  words: [{ key: 'name', label: 'Name', sample: 'Sofia', max: 12, role: 'name', more: true }],
  settings: [
    { kind: 'pick', key: 'look', label: 'Border', in: 'shape', pictures: true, options: [{ id: 'plain', label: 'No border' }, { id: 'border', label: 'Border' }] },
    { kind: 'size', key: 'size', label: 'Height', min: 14, max: 32 },
    { kind: 'slide', key: 'thick', label: 'Thickness', in: 'size', min: 2.4, max: 5, step: 0.2 },
    { kind: 'font' },
    { kind: 'symbol', size: true, turn: true },
    { kind: 'ring', spots: ['left', 'top', 'right'] },
  ],
  slots: [{ key: 'body', label: 'Keychain' }, { key: 'text', label: 'Words' }, { key: 'border', label: 'Border' }],
  pair: 'blush',
  defaults: { look: 'plain', size: 20, thick: 3, font: 'fredoka', symbol: 'heart' },
  tests: [{ name: 'Mary Ann' }, { name: 'Christopher', size: 14 }, { name: 'WWWWMMMMWWWW', size: 14, font: 'archivo-black' }, { name: 'Gypsy', font: 'pacifico', size: 32, spot: 'right' }],
  build(k, v) {
    const face = String(v.font);
    const bordered = v.look === 'border';
    // The height asked for is the plate's, from under the lowest tail to over the tallest letter.
    const H = Number(v.size);
    const rim = bordered ? Math.max(1.6, H * 0.085) : 0;
    const M = rim + (bordered ? Math.max(1.4, H * 0.075) : Math.max(1.8, H * 0.13));
    const C = H - 2 * M;
    const mark = sized(k, v, C * 0.86);
    if (!k.has(v.name) && !mark) return { pieces: [], problems: ['Type a name or pick a symbol.'] };
    const lay = (air: number) => {
      const letters = chunkyLine(k, String(v.name), face, C, air);
      const b = letters.empty() ? null : letters.box();
      // The symbol stands level with the capitals, a little lower beside tails.
      const beside = mark?.move(b ? b.x1 + C * 0.2 + mark.box().w / 2 : 0, b ? (C * 0.48 + b.cy) / 2 : 0);
      const row = beside ? letters.add(beside) : letters;
      const flat = row.simplify(0.05);
      const long = (s: number) => {
        const { x0, x1 } = bandOn(flat.scale(s), M);
        return x1 - x0 + TAB;
      };
      /** The size at which it is `most` long. */
      const at = (most: number) => {
        let s = Math.min(1.5, C / row.box().h);
        for (let i = 0; i < 6; i++) s *= Math.min(1, (most - 2 * M - TAB) / (long(s) - 2 * M - TAB));
        return s;
      };
      // A long name makes the keychain longer, up to what is still a keychain; then its letters get
      // smaller, down to the smallest that read, and only then it goes on growing.
      return { letters, beside, s: Math.max(at(LONG * H), Math.min(5 / C, at(LONGEST))) };
    };
    let line = lay(0);
    if (C * line.s < SMALL) line = lay(AIR);
    const { letters, beside, s } = line;
    if (C * s < 4.99) return { pieces: [], problems: ['This name is too long here. Shorten it or pick a narrower font.'] };
    const name = letters.empty() ? letters : k.printable(letters.scale(s), 1).simplify(0.015);
    const ink = beside ? name.add(beside.scale(s)) : name;
    const near = bandShape(k, bandOn(ink, M));
    const { shape, ring } = plateEnd(k, near, v);
    const T = Number(v.thick);
    const top = bordered ? T + BORDER : T;
    return {
      pieces: [{
        id: 'name',
        name: 'Name keychain',
        bodies: [
          { slot: 'body', name: 'Plate', solid: k.plate(k.pierce(shape, ring), 0, T, { top: 0.5, bottom: FOOT }) },
          ...(bordered ? [{ slot: 'border', name: 'Border', solid: k.plate(near.grow(-rim), T, BORDER, { top: 0.25 }) }] : []),
          { slot: 'text', name: 'Name', solid: k.plate(ink, top, k.raise + (bordered ? 0.2 : 0.6), { top: 0.4 }) },
        ],
      }],
      props: keyRing(k, ring, T),
    };
  },
};
