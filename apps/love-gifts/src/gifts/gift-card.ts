// An envelope for a gift card, or a long one for money, which lies in it flat and at full length. Two
// ribbons across the corners hold what is inside like a photo in an album, and the seal, once more
// inside the lid, presses it down.
import type { Gift, Prop } from '../gift';
import { caseBodies, drawOutside, envelopeFace, fitWords, foldingCase, inked } from '../engines/envelope';
import type { Kit } from '../kit/kit';
import type { Pt, Section } from '../kit/section';

const RIM = 3.2;
/** The pocket, and how thick what lies in it may be, mm. A bank card is 85.6 x 54 x 0.8. The longest note
 *  one is given is 160, the tallest 77. `ribbon`: where the two edges of a ribbon across a corner cut
 *  the sides of the pocket, from the corner. `tuck`: how far the far edge goes in under the rim. */
const FOR = {
  card: { w: 86.4, h: 54.8, floor: 1.8, deep: 1.2, thick: 0.9, hingeRim: 1.2, ribbon: [8.5, 15.5], tuck: 0 },
  cash: { w: 161.5, h: 76.5, floor: 1.4, deep: 1.6, thick: 0.5, hingeRim: 1, ribbon: [9, 17.6], tuck: 1.95 },
} as const;
const RIBBON_H = 0.8;

export const gift: Gift = {
  id: 'gift-card',
  group: 'boxes',
  name: 'Gift card holder',
  line: 'Dresses up a card or cash',
  words: [{ key: 'front', label: 'On the front', sample: 'For {them|Ben}', max: 16 }],
  settings: [
    { kind: 'shape', label: 'Made for', options: [{ id: 'card', label: 'Gift card' }, { id: 'cash', label: 'Cash' }] },
    { kind: 'font', size: true },
    { kind: 'symbol', size: true, turn: true },
  ],
  slots: [{ key: 'body', label: 'Envelope' }, { key: 'text', label: 'Words' }],
  pair: 'blush',
  defaults: { shape: 'card', font: 'pacifico', symbol: 'heart' },
  views: [{ id: 'closed', label: 'Closed' }, { id: 'open', label: 'Open' }],
  cardView: 'open',
  look: [-0.3, -1.05, 1.45],
  tests: [
    { shape: 'cash', front: 'For Alexandrina' }, { shape: 'cash', front: '', symbol: 'none' }, { shape: 'cash', symbolSize: 200, textSize: 150 }, { shape: 'cash', symbol: 'fluent:rose', symbolTurn: 30 },
    { shape: 'cash', body: '#c8102e', text: '#c8102e' }, { front: 'For Alexandrina', symbolSize: 200 }, { front: '', symbol: 'none' }, { front: '', symbolSize: 200 },
  ],
  build(k, v) {
    const cash = v.shape === 'cash';
    const p = FOR[cash ? 'cash' : 'card'];
    const { floor } = p;
    const deep = Math.max(p.deep, k.raise + 0.2);
    // From the axis: the play beside the hinge, the thin rim, the pocket, the rim at the far edge.
    const r = floor + deep - 0.1;
    const W = p.w + 2 * RIM;
    const H = 2 * r + 0.35 + p.hingeRim + p.h + RIM;
    const c = foldingCase(k, { w: W, h: H, floor, deep, rim: RIM, hingeRim: p.hingeRim, hingeDye: 0.9, corner: 5 });
    const T = c.top;

    const t = c.backTray.box();
    if (p.tuck) c.back.high = c.back.high.sub(tucked(k, t.x1, t.y0, floor, p.tuck));
    /** What lies nearer to a far corner than a line across it, `d` along both sides. */
    const corner = (side: number, d: number) => k.shape([[side * (t.x1 + 9), t.y0 - 9], [side * (t.x1 - d - 9), t.y0 - 9], [side * (t.x1 + 9), t.y0 + d + 9]]);
    const ribbons = k.union(...[-1, 1].map((side) => corner(side, p.ribbon[1]).sub(corner(side, p.ribbon[0])))).and(c.backTray.grow(2));
    c.back.high = c.back.high.add(k.plate(ribbons, T, RIBBON_H, { top: 0.25 }));
    c.cover.high = c.cover.high.sub(k.prism(ribbons.flipY().grow(0.4), T - RIBBON_H - 0.2, 9));

    // A window in the back, for a finger: it pushes the card up and out from under the ribbons.
    if (!cash) {
      const y = t.y1 - 20;
      c.back.low = c.back.low.sub(k.prism(v.symbol === 'heart' ? k.heart(17).move(0, y) : k.circle(8, 0, y), -1, floor + 2));
    }

    // The seal on the tip of the flap, pushed up by the words under it when it is large.
    const f = c.face.box();
    const seal = k.mark(v, cash ? 24 : W * 0.165);
    const s = seal?.box() ?? { y0: 0, y1: 0 };
    const front = fitWords(k, v.front, String(v.font), c.face.grow(-5), { y0: f.y0 + f.h * 0.18, y1: f.y0 + f.h * 0.22, max: cash ? 20 : W * 0.112, size: k.how(v).size });
    if (k.has(v.front) && !front) return { pieces: [], problems: ['These words are too long here. Shorten them or pick a narrower font.'] };
    const words = front && inked(front);
    const y = Math.min(f.y1 - 3 - s.y1, Math.max(f.y1 - f.h * 0.48, (words ? words.box().y1 + 2.6 : f.y0 + 5) - s.y0));
    const art = envelopeFace(k, c, { drop: (f.y1 - y + 1.2) / f.h, seal, words, round: true });

    // The seal again in the lid, or a heart, high enough to hold what is inside down.
    const lid = c.coverTray.box();
    const press = 2 * deep + 0.2 - p.thick - 0.3;
    const wide = Math.min(lid.w, lid.h) * 0.56;
    const big = k.mark({ ...v, symbolSize: 100 }, wide) ?? k.heart(wide);
    const inCover = k.plate(big.move(0, lid.cy), floor, Math.round(press / 0.2) * 0.2, { top: 0.6 });

    return {
      pieces: [{
        id: 'envelope',
        name: cash ? 'Money envelope' : 'Gift card holder',
        moving: 2,
        bodies: caseBodies(c, ['body', 'text'], { closed: c.shut, open: c.pose(24) }, { cover: drawOutside(k, c.cover.low, art.flipY()), inCover }),
      }],
      props: cash ? notes(k, [t.x0 + 0.4, t.y0 - p.tuck + 0.2], floor) : card(k, t.y0 + 0.4, floor),
      size: `Size ${Math.round(W)} × ${Math.round(H)} × ${Math.round(2 * c.axis)} mm closed`,
      ...(cash ? { note: 'Holds notes up to 160 mm long' } : {}),
    };
  },
};

/** What is cut from the rim along the far edge of the pocket: it leans over the edge of the notes and
 *  holds them. Beside the catch, where the rim is cut free to bend, all of it goes. */
function tucked(k: Kit, x: number, y: number, floor: number, by: number) {
  const lean = k.prism(k.shape([[y + 1, floor], [y - by, floor], [y - by, floor + 0.4], [y, floor + 0.4 + by], [y + 1, floor + 0.4 + by]]), 0, 2 * x).turn(90, 0, 90).move(-x);
  return lean.add(...[-1, 1].map((s) => k.prism(k.rect(7.5, 2.6, 0, s * 9.8, y - 0.6), floor, 9)), k.prism(k.rect(14, 1.2, 0, 0, y + 0.3), floor, 9));
}

/** A gift card in the pocket, for the picture. */
function card(k: Kit, y0: number, floor: number): Prop[] {
  const views = ['open'];
  const all = k.rect(85.6, 54, 3.2, 0, y0 + 27);
  const loop = k.heart(12.5, { tall: 1.15 });
  const bow = k.union(loop.turn(-90).move(7, 0), loop.turn(90).move(-7, 0), k.circle(2.6)).turn(-10);
  const ribbon = k.union(k.rect(5, 60), k.rect(200, 5)).sub(bow.grow(0.8)).add(bow).move(20, y0 + 29);
  return [
    { solid: k.prism(all, floor, 0.76), colour: '#fbf3e6', views },
    { solid: k.prism(all.and(ribbon), floor + 0.76, 0.03), colour: '#d9a441', views },
  ];
}

/** Two notes in a corner of the pocket, where a short one is held too. Play money, drawn from nothing
 *  but lines, waves and hearts. */
function notes(k: Kit, [x0, y0]: Pt, floor: number): Prop[] {
  const [w, h] = [156, 66.3];
  /** A closed line round the middle that swings in and out `n` times. */
  const rosette = (r: number, swing: number, n: number, phase: number, line: number): Section => {
    const ring = (q: number) => k.shape([Array.from({ length: 360 }, (_, i): Pt => {
      const a = (i * Math.PI) / 180;
      const d = q + swing * Math.cos(n * a + phase);
      return [d * Math.cos(a), d * Math.sin(a)];
    })]);
    return ring(r + line / 2).sub(ring(r - line / 2));
  };
  const wave = (y: number, phase: number): Section => {
    const at = Array.from({ length: 141 }, (_, i): Pt => [(i / 140 - 0.5) * (w - 14), y + 3.3 * Math.sin((i / 140) * Math.PI * 14 + phase)]);
    return k.shape([[...at.map(([x, q]): Pt => [x, q - 0.17]), ...at.reverse().map(([x, q]): Pt => [x, q + 0.17])]]);
  };
  const sheet = k.rect(w, h, 0.5);
  const oval = (r: number) => k.circle(r, 0, 0, 96).scale(0.82, 1);
  const corners = [-1, 1].flatMap((x) => [-1, 1].map((y): Pt => [x * (w / 2 - 16.5), y * (h / 2 - 14.5)]));
  const every = (s: Section) => corners.map(([x, y]) => s.move(x, y));
  const pale = k.union(...[-3, -2, -1, 0, 1, 2, 3].flatMap((i) => [wave(i * 7.2, 0), wave(i * 7.2, Math.PI)])).and(k.rect(w - 15, h - 15)).sub(oval(27), ...every(k.circle(10)));
  const ink = k.union(
    k.frame(sheet, 3.4, 1.3), k.frame(sheet, 5.5, 0.5),
    ...[0, 1, 2].flatMap((i) => [rosette(21.6, 2.6, 18, (i * 2 * Math.PI) / 3, 0.34).scale(0.82, 1)]),
    k.frame(oval(17.6), 0, 0.9), k.heart(17),
    ...every(rosette(7.4, 1.1, 9, 0, 0.5)), ...every(k.circle(6).sub(k.heart(6.4))),
  );
  const lay = (s: Section, under: boolean) => s.turn(under ? 1.3 : 0).move(x0 + w / 2 + (under ? 2.6 : 0), y0 + h / 2 + (under ? 3.2 : 0));
  return [true, false].flatMap((under): Prop[] => {
    const z = floor + (under ? 0 : 0.24);
    const thin = (s: Section, colour: string, from: number, high: number): Prop => ({ solid: k.prism(lay(s, under), z + from, high), colour, views: ['open'] });
    return [thin(sheet, under ? '#a9c6a0' : '#c3dbb8', 0, 0.2), thin(pale, '#94ba92', 0.2, 0.02), thin(ink, '#4f8259', 0.2, 0.03), ...(under ? [] : [thin(k.rect(0.35, h), '#a4c49c', 0.2, 0.035)])];
  });
}
