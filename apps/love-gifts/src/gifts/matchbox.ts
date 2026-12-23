// A matchbox: a drawer in a sleeve, with a paper label on top and rough strips to strike along its
// sides. The label is a plate of its own that slides into the top, so it prints flat and in two colours.
import type { Gift, Piece, Pose, Values } from '../gift';
import { sweets } from '../engines/heart-lid';
import type { Kit } from '../kit/kit';
import type { Section } from '../kit/section';
import type { Solid } from '../kit/solid';

/** The drawer: its long sides, its ends, its floor. */
const SIDE = 1.6;
const END = 2.4;
const FLOOR = 1.8;
/** The sleeve: its sides, its floor, and its top, which the label lies in. */
const WALL = 2.2;
const BASE = 1.8;
const TOP = 3.2;
const LABEL = 1.8;
/** From the edge of the box to the label, and how far the label's edges lean in, under the rim that holds it. */
const RAIL = 4.4;
const LEAN = 1.1;
/** Air round the label in its slot. */
const LABEL_AIR = 0.12;
/** How thick the label is at the front, where it is cut under. */
const LIP = 0.6;
/** Shut, the drawer rests on a bump in the sleeve's floor, in a dent of its own: how much higher the bump is
 *  than the drawer has air to lift, so the floors bend a little and it clicks; and how far from the
 *  middle it is, share of the length. Pulled out, the drawer is off it. */
const BITE = 0.22;
const REST = 0.3;
const MOST = 120;
/** How far the drawer is shown pulled out at the most, share of its length: the rest of it still lies in the
 *  sleeve. The words in its middle are no longer than one can read then. */
const OUT = 0.84;

export const gift: Gift = {
  id: 'matchbox',
  group: 'boxes',
  name: 'Matchbox',
  line: 'Slide it open',
  words: [
    { key: 'top', label: 'On the label', sample: 'A little\nsomething', max: 24, kind: 'lines', rows: 2 },
    { key: 'inside', label: 'In the drawer', sample: 'I love you', max: 24, kind: 'lines', rows: 2 },
  ],
  settings: [
    { kind: 'slide', key: 'size', label: 'Width', in: 'size', min: 40, max: 80 },
    { kind: 'slide', key: 'long', label: 'Length', in: 'size', min: 50, max: MOST },
    { kind: 'slide', key: 'height', label: 'Height', in: 'size', min: 12, max: 40 },
    { kind: 'font', size: true },
    { kind: 'symbol', size: true, turn: true },
    { kind: 'fit' },
  ],
  slots: [{ key: 'box', label: 'Box' }, { key: 'drawer', label: 'Label, drawer' }],
  pair: 'classic',
  defaults: { size: 62, long: 88, height: 14, font: 'lobster', symbol: 'heart' },
  views: [{ id: 'closed', label: 'Closed' }, { id: 'open', label: 'Open' }],
  cardView: 'open',
  look: [-0.42, -1, 1.55],
  tests: [{ top: '' }, { top: '', symbol: 'none' }, { size: 40, long: 50, height: 12, inside: '' }, { size: 80, long: 120, height: 40 }],
  build(k, v) {
    const gap = { loose: 0.3, normal: 0.2, tight: 0.14 }[String(v.fit)] ?? 0.2;
    const [w, h] = [Number(v.size), Number(v.height)];
    const [dW, dH] = [w + 2 * SIDE, h + FLOOR];
    const oW = dW + 2 * (gap + WALL);
    const oH = dH + 2 * gap + BASE + TOP;
    const faceW = oW - 2 * RAIL;
    const drawn = k.grow(Number(v.long), MOST, (l) => {
      const art = label(k, v, l + 2 * END, faceW);
      const note = k.has(v.inside) ? k.words(String(v.inside), String(v.font), k.rect((2 * OUT - 1) * (l + 2 * END) - 8, w - 10), { y0: 0, y1: 0, lines: 2, max: w * 0.28 }) : null;
      return art && (note || !k.has(v.inside)) ? { l, art, note } : null;
    });
    if (!drawn) return { pieces: [], problems: ['These words are too long here. Shorten them or pick a narrower font.'] };
    const { l, art, note } = drawn.made;
    const L = l + 2 * END;

    // The sleeve stands on its end: across the box is x, up is y, along is z.
    const skin = k.rect(oW, oH, 1.6, 0, oH / 2).sub(k.rect(dW + 2 * gap, dH + 2 * gap, 0.3, 0, BASE + gap + dH / 2));
    const wide = (y: number) => faceW / 2 + LABEL_AIR - (LEAN * y) / LABEL;
    const slot = k.prism(k.shape([[-wide(-LABEL_AIR), -LABEL_AIR], [wide(-LABEL_AIR), -LABEL_AIR], [wide(9), 9], [-wide(9), 9]]).move(0, oH - LABEL), -1, L + 2);
    // At the front the slot rises in a slope, and the label is cut under to match: it stops there, and its
    // face still reaches the end of the box.
    const along = (s: Section, x0: number, x1: number) => k.prism(s, x0, x1 - x0).turn(0, -90, 0);
    const stop = along(k.shape([[-2, 0], [-2, oH - LIP - LABEL_AIR], [0, oH - LIP - LABEL_AIR], [LABEL - LIP, oH - LABEL - LABEL_AIR], [LABEL - LIP, 0]]), -oW, oW);
    const bump = along(k.shape([[-4, -0.3], [4, -0.3], [0.6, 2 * gap + BITE], [-0.6, 2 * gap + BITE]]), -7, 7).move(0, BASE, L * (0.5 + REST));
    const sleeve = k.plate(skin, 0, L, { bottom: 0.4, top: 0.4 }).sub(slot.sub(stop), ...strips(k, oW, oH, L)).add(bump);

    const drawer = tray(k, L, dW, dH, w, l, 2 * gap + BITE + 0.2);

    const slid = -Math.max(L * 0.66, note ? L / 2 + note.shape.box().w / 2 + 4 : 0);
    const [y1, y2] = [-(dW + faceW) / 2 - 6, (dW + oH) / 2 + 8];
    const inBox = (x: number): Pose => ({ move: [x, 0, BASE + gap] });
    /** The sleeve lies as it is used, its front to the left. */
    const lying: Pose = { about: [0, y2, 0], turn: [90, 0, 90], move: [-L / 2, -y2, 0] };
    const on: Pose = { move: [0, -y1, oH - LABEL] };
    const pieces: Piece[] = [
      { id: 'drawer', name: 'Drawer', bodies: [{ slot: 'drawer', name: 'Drawer', solid: drawer }, { slot: 'box', name: 'Words inside', solid: k.plate(note?.shape ?? k.none(), FLOOR, k.raise, { top: 0.25 }) }], show: { closed: inBox(0), open: inBox(slid) } },
      { id: 'sleeve', name: 'Sleeve', bodies: [{ slot: 'box', name: 'Sleeve', solid: sleeve.move(0, y2) }], show: { closed: lying, open: lying } },
      { id: 'label', name: 'Label', bodies: [{ slot: 'drawer', name: 'Label', solid: labelPlate(k, L, faceW).move(0, y1) }, { slot: 'box', name: 'Words', solid: k.plate(art.ink, LABEL, k.raise, { top: 0.25 }).move(0, y1) }], show: { closed: on, open: on } },
    ];
    return {
      pieces,
      props: sweets(k, { inner: k.rect(l, w, 1.5), h, floor: FLOOR }, note?.shape ?? null, false).map((p) => ({ ...p, solid: p.solid.move(slid, 0, BASE + gap) })),
      size: `Room inside ${Math.round(l)} × ${w} × ${h} mm`,
      note: art.left ? 'No room for the symbol' : 'Slide the label in from the back',
    };
  },
};

/** The drawer, with a heart cut into both its ends and a dent under each that the bump clicks into. */
function tray(k: Kit, L: number, W: number, H: number, w: number, l: number, dent: number): Solid {
  const body = k.plate(k.rect(L, W, 1.2), 0, H, { bottom: 0.6, top: { r: 0.4, kind: 'chamfer' } }).sub(k.plate(k.rect(l, w, 1.5), FLOOR, H, { bottom: 1 }));
  const heart = k.heart(Math.min(16, H * 0.62), { tip: 0.08 });
  const cut = k.prism(heart, -1, 3).turn(90, 0, 90);
  const rest = k.prism(k.shape([[-5.6, -1], [5.6, -1], [1.1, dent], [-1.1, dent]]), -7.4, 14.8).turn(90, 0, 0);
  // Both ends the same, so it goes in either way round.
  return body.sub(cut.move(-L / 2 - 1, 0, H * 0.5), cut.move(L / 2, 0, H * 0.5), rest.move(-REST * L), rest.move(REST * L));
}

/** The paper: its long edges lean in under the rails, its front is cut under, and two fine ribs near its back
 *  hold it in the slot. */
function labelPlate(k: Kit, L: number, W: number): Solid {
  const strip = (more: number, x0: number, x1: number) => k.prism(k.shape([[-W / 2 - more, 0], [W / 2 + more, 0], [W / 2 + more - LEAN, LABEL], [-W / 2 - more + LEAN, LABEL]]), x0, x1 - x0).turn(90, 0, 90);
  const front = k.prism(k.shape([[-L / 2 + LABEL - LIP + 0.1, 0], [L / 2, 0], [L / 2, LABEL], [-L / 2 + 0.1, LABEL], [-L / 2 + 0.1, LABEL - LIP]]), -W, 2 * W).turn(90, 0, 0);
  return strip(0, -L / 2, L / 2 - 0.1).and(front).add(strip(LABEL_AIR + 0.08, L / 2 - 7, L / 2 - 6));
}

/** What is printed on the label: a frame with cut-in corners, the words, and a match that burns with the
 *  symbol; two crossed ones where there are no words. Null when the words do not fit. */
function label(k: Kit, v: Values, L: number, W: number): { ink: Section; left: boolean } | null {
  const [a, b] = [L - 7, W - 2 * LEAN - 5];
  const paper = k.rect(a, b).sub(...[[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => k.circle(4.4, (x! * a) / 2, (y! * b) / 2)));
  const inner = paper.grow(-3.2);
  const frame = paper.sub(paper.grow(-1.1)).add(inner.sub(inner.grow(-0.95)));
  const room = inner.grow(-3);
  const r = room.box();
  const flame = k.mark(v, Math.min(13, b * 0.3));
  // The flame gets smaller where the words would not fit beside it, and is left off where it still does not.
  const burning = (by: number, long: number) => match(k, flame!.scale(by), Math.min(1, b / 52), long).centre();
  if (!k.has(v.top)) {
    if (!flame) return { ink: frame, left: false };
    const one = burning(1, 30);
    return { ink: frame.add(one.turn(34).move(-2).add(one.turn(-34).move(2)).fit(r.w * 0.7, r.h)), left: false };
  }
  const said = (x: number) => k.words(String(v.top), String(v.font), room, { x, y0: 0, y1: 0, lines: 2, max: W * 0.3, leading: 1.45, size: k.how(v).size });
  for (const by of flame ? [1, 0.8, 0.6, 0.45] : []) {
    const m = burning(by, 20).turn(14).centre();
    const { w, h } = m.box();
    const words = h > r.h ? null : said((w + 4) / 2);
    if (words) return { ink: frame.add(words.shape, m.move(words.shape.box().x0 - 4 - w / 2)), left: false };
  }
  const words = said(0);
  return words && { ink: frame.add(words.shape), left: !!flame };
}

/** A match standing up, its flame the picked symbol. `by` is how much smaller than a large label's it is. */
function match(k: Kit, flame: Section, by: number, long: number): Section {
  const f = flame.box();
  const thick = Math.max(1.2, 2 * by);
  const head = k.circle(1).scale(thick, thick * 1.3);
  return k.rect(thick, long * by, thick * 0.3, 0, (-long * by) / 2).add(head, flame.move(-f.cx, thick * 1.3 + 1 - f.y0));
}

/** What is cut out of the two long sides: a band of small diamonds that leaves a fine net standing, as on a
 *  strip to strike matches on. */
function strips(k: Kit, W: number, H: number, L: number): Solid[] {
  const [step, deep] = [3, 0.6];
  const r = step / 2 - 0.42;
  const rows = Math.floor((H * 0.56) / step);
  const n = Math.floor((L - 3) / step);
  const one = k.shape([[r, 0], [0, r], [-r, 0], [0, -r]]);
  const all = Array.from({ length: 2 * rows - 1 }, (_, j) => Array.from({ length: n - (j % 2) }, (_, i) => one.move((i - (n - 1 - (j % 2)) / 2) * step, ((j - rows + 1) * step) / 2))).flat();
  const band = k.prism(k.union(...all), 0, 2 * deep).turn(0, -90, 0).move(W / 2 + deep, H / 2, L / 2);
  return [band, band.flip([1, 0, 0])];
}
