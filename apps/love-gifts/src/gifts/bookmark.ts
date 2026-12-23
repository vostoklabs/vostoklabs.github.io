// A clip for a page: the tongue with the name lies in front of it, the loop round the tongue behind
// it, and the symbol on top looks out of the book.
import type { Gift, Prop } from '../gift';
import type { Kit } from '../kit/kit';
import type { Section } from '../kit/section';

/** Thin enough for a closed book: five layers, and two more for what is drawn on them. */
const THICK = 1;
/** The tongue, the gap round it, and the loop, mm. */
const TONGUE = 17;
const GAP = 1;
const LOOP = 3;
const WIDE = TONGUE + 2 * (GAP + LOOP);
/** The row of symbols down the tongue, and the least space over each, mm. */
const SMALL = [9.5, 8.7, 8, 7.3, 6.7, 6.1, 5.6];
const SPACE = 4.5;

export const gift: Gift = {
  id: 'bookmark',
  group: 'home',
  name: 'Bookmark',
  line: 'A heart that keeps the page',
  words: [{ key: 'name', label: 'Name', sample: 'Nora', max: 14, role: 'name', more: true }],
  settings: [
    { kind: 'shape', label: 'End', options: [{ id: 'point', label: 'Pointed' }, { id: 'round', label: 'Round' }] },
    { kind: 'pick', key: 'top', label: 'Top', in: 'shape', pictures: true, options: [{ id: 'filled', label: 'Filled' }, { id: 'open', label: 'Open' }] },
    { kind: 'size', key: 'size', label: 'Length', min: 100, max: 170 },
    { kind: 'slide', key: 'head', label: 'Symbol width', in: 'size', min: 30, max: 50 },
    { kind: 'font', size: true },
    { kind: 'symbol', always: true, turn: true },
  ],
  slots: [{ key: 'body', label: 'Bookmark' }, { key: 'text', label: 'Words' }],
  pair: 'lilac',
  defaults: { shape: 'point', top: 'filled', size: 130, head: 37, font: 'pacifico', symbol: 'heart' },
  views: [{ id: 'page', label: 'On a page' }],
  look: [-0.22, -0.9, 1.9],
  tests: [{ name: 'Christopher', size: 100, head: 50 }, { name: 'Mary Ann' }, { name: '', size: 100, head: 50 }, { symbol: 'paw', top: 'open' }, { symbol: 'star', top: 'open', head: 30 }, { symbol: 'infinity', top: 'open', shape: 'round' }, { symbol: 'flower', top: 'open' }],
  build(k, v) {
    const drawn = k.grow(Number(v.size), 170, (H) => {
      const { head, inner } = top(k, v);
      const b = head.box();
      // The gap begins just under the symbol, and the tongue is free from there.
      const root = b.y0 - 3.5;
      const low = b.y1 - H;
      const strip = band(k, v.shape === 'point', b.y0 + Math.min(b.w * 0.36, b.h * 0.5), low);
      const loop = strip.grow(-LOOP);
      const tongue = loop.grow(-GAP).roundOut(1.2);
      const free = tongue.and(k.rect(WIDE, H, 0, 0, root - H / 2));
      const art = drawing(k, v, free, root - 3.5);
      if (!art) return null;
      const whole = head.add(strip);
      // Flared where the strip leaves the symbol; the symbol's own dips, further up, stay.
      const outline = whole.add(whole.roundIn(6).and(strip.grow(9)));
      const gap = loop.sub(tongue).and(k.rect(WIDE, H, 0, 0, root - H / 2)).roundOut(GAP / 2 - 0.02);
      return { outline: outline.sub(gap), inner, art, tongue, root, low };
    });
    if (!drawn) return { pieces: [], problems: ['This name is too long here. Shorten it or pick a narrower font.'] };
    const { outline, inner, art, tongue, root, low } = drawn.made;
    const open = v.top === 'open';
    return {
      pieces: [{
        id: 'bookmark',
        name: 'Bookmark',
        bodies: [
          { slot: 'body', name: 'Bookmark', solid: k.plate(open ? outline.sub(inner) : outline, 0, THICK, { top: 0.3, bottom: 0.2 }) },
          { slot: 'text', name: 'Name', solid: k.plate(open ? art : art.add(inner), THICK, k.oneColour ? 0.6 : 0.4, { top: 0.15 }) },
        ],
      }],
      props: page(k, tongue, root, low),
    };
  },
};

/** The symbol on top and the plate round it: with the symbol raised on it, or cut out of it. */
function top(k: Kit, v: Gift['defaults']): { head: Section; inner: Section } {
  const edge = v.top === 'open' ? 3.4 : 1.8;
  const drawn = k.mark({ ...v, symbolSize: 100 }, Number(v.head) - 2 * edge)!;
  // What is cut out must not leave a piece lying loose in it.
  const inner = v.top === 'open' ? drawn.fillHoles().roundOut(0.8).roundIn(0.8) : drawn;
  return { head: k.backer(inner, edge, 2.5), inner };
}

/** The strip under it, down to a soft point or a round end. */
function band(k: Kit, point: boolean, high: number, low: number): Section {
  const w = WIDE / 2;
  if (!point) return k.hull(k.rect(WIDE, 1, 0, 0, high), k.circle(w, 0, low + w, 96));
  const [tip, soft] = [WIDE * 0.42, 2.4];
  // Drawn longer by what its rounding takes off.
  const end = low - soft * (Math.hypot(w, tip) / w - 1);
  return k.shape([[-w, high], [-w, end + tip], [0, end], [w, end + tip], [w, high]]).roundOut(soft);
}

/** What is on the tongue: the name down it, the way it stands on a book's back, and under it the
 *  symbol once more, as often as there is room, each a little smaller. Null when the name does not
 *  fit. */
function drawing(k: Kit, v: Gift['defaults'], tongue: Section, high: number): Section | null {
  const low = tongue.box().y0 + (v.shape === 'point' ? 6 : 4.5);
  let y = high;
  let name = k.none();
  const line = k.line(String(v.name ?? ''), String(v.font), 10).turn(-90);
  if (!line.empty()) {
    const b = line.box();
    const [across, along] = [(TONGUE - 2.6) / b.w, (high - low - SMALL[0]! - SPACE) / b.h];
    const most = Math.min(across, along);
    if (most < 0.5) return null;
    // By itself a name leaves a little air at its sides, which Text size may use up.
    const size = Math.min(across * 0.92, along, 1.15) * k.how(v).size;
    name = k.printable(line.centre().scale(Math.max(0.5, Math.min(most, size))), 0.8);
    name = name.move(0, high - name.box().h / 2);
    y = name.box().y0;
  }
  // The row reaches down to the end: as many as leave SPACE over each, then evenly spread.
  const room = y - low;
  const first = name.empty() ? 0 : 1;
  const row: Section[] = [];
  let used = 0;
  for (const size of SMALL) {
    const one = k.mark({ ...v, symbolSize: 100 }, size)!.centre();
    if (row.length && used + one.box().h + (row.length + first) * SPACE > room) break;
    row.push(one);
    used += one.box().h;
  }
  const space = (room - used) / Math.max(1, row.length - 1 + first);
  y -= first * space;
  return name.add(...row.map((one) => {
    const { h } = one.box();
    y -= h + space;
    return one.move(0, y + space + h / 2);
  }));
}

/** The page it keeps, for the picture: over the loop, under the tongue. */
function page(k: Kit, tongue: Section, high: number, low: number): Prop[] {
  const wide = 74;
  const [y1, y0] = [high - 1, low - 10];
  const rows: Section[] = [];
  for (let y = y1 - 9, i = 0; y > y0 + 6; y -= 5, i++) {
    const w = wide * (i % 6 === 5 ? 0.3 : 0.8);
    rows.push(k.rect(w, 0.9, 0.3, (w - wide * 0.8) / 2, y));
  }
  return [
    { solid: k.prism(k.rect(wide, y1 - y0, 0.8, 0, (y1 + y0) / 2).sub(tongue.grow(0.05)), THICK, 0.1), colour: '#fbf7ee', views: ['page'] },
    { solid: k.prism(k.union(...rows).sub(tongue.grow(1.6)), THICK + 0.1, 0.02), colour: '#cfc8bb', views: ['page'] },
  ];
}
