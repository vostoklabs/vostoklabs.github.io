// The argument about who loves whom more, already won: a little envelope for the wallet with the
// answer inside. It opens like a book with a red spine.
import type { Gift } from '../gift';
import { caseBodies, drawOutside, envelopeFace, envelopeFolds, fitWords, foldingCase, inked, raised } from '../engines/envelope';

const FLOOR = 1.8;

export const gift: Gift = {
  id: 'love-you-more',
  group: 'cards',
  name: 'Love you more',
  line: 'Unfold it and win',
  words: [
    { key: 'front', label: 'On the front', sample: 'For {them|Mia}', max: 16 },
    { key: 'top', label: 'Inside, top', sample: 'I love you more', max: 24, kind: 'lines', rows: 2 },
    { key: 'bottom', label: 'Inside, bottom', sample: 'The end. I win. ♥', max: 24, kind: 'lines', rows: 2 },
  ],
  settings: [
    { kind: 'size', key: 'size', label: 'Width', min: 80, max: 120 },
    { kind: 'font', size: true },
    { kind: 'symbol', size: true, turn: true },
  ],
  slots: [{ key: 'body', label: 'Card' }, { key: 'text', label: 'Words' }],
  pair: 'snow',
  defaults: { size: 86, font: 'pacifico', symbol: 'heart' },
  views: [{ id: 'open', label: 'Open' }, { id: 'closed', label: 'Closed' }],
  look: [-0.3, -1.05, 1.45],
  tests: [{ front: 'For Alexandrina', symbolSize: 200 }, { front: '', symbol: 'none' }, { top: '', bottom: 'Yes', size: 120 }, { top: 'You', bottom: '', symbol: 'none' }],
  build(k, v) {
    const face = String(v.font);
    const { size } = k.how(v);
    const drawn = k.grow(Number(v.size), 120, (W) => {
      const c = foldingCase(k, { w: W, h: (W * 54) / 86, floor: FLOOR, deep: k.raise + 0.2, rim: 3.2, corner: 4.5 });
      const f = c.face.box();
      const inside = [c.coverTray, c.backTray].map((tray, i) => {
        const y = tray.box().cy;
        return fitWords(k, v[i ? 'bottom' : 'top'], face, tray.grow(-2.6), { y0: y - 2, y1: y + 2, lines: 2, max: W * 0.17, leading: 1.38, size });
      });
      // Two lines of one joke: near the same size, or one shouts the other down.
      const most = 1.2 * Math.min(...inside.map((w) => w?.cap ?? Infinity));
      const [top, bottom] = inside.map((w) => {
        if (!w || w.cap <= most) return w;
        const y = w.shape.box().cy;
        return { ...w, cap: most, shape: w.shape.move(0, -y).scale(most / w.cap).move(0, y) };
      });
      // The seal on the tip of the flap, pushed up by a name under it when it is large.
      const seal = k.mark(v, W * 0.2);
      const s = seal?.box() ?? { y0: 0, y1: 0, h: 0 };
      const front = fitWords(k, v.front, face, c.face.grow(-4.4), { y0: f.y0 + f.h * 0.165, y1: f.y0 + f.h * 0.2, max: W * 0.115, size });
      if ((k.has(v.front) && !front) || (k.has(v.top) && !top) || (k.has(v.bottom) && !bottom)) return null;
      const under = front ? front.shape.box().y1 + 2.4 : f.y0 + 5;
      const y = Math.min(f.y1 - 3 - s.y1, Math.max(f.y1 - f.h * 0.5, under - s.y0));
      return { c, f, seal, front, top, bottom, y };
    });
    if (!drawn) return { pieces: [], problems: ['These words are too long here. Shorten them or pick a narrower font.'] };
    const { size: W, made: { c, f, seal, front, top, bottom, y } } = drawn;
    const words = front && inked(front);
    const art = envelopeFace(k, c, { drop: (f.y1 - y + 1.2) / f.h, seal, words });
    const folds = envelopeFolds(k, c, [0, y], { seal, words, art });
    // Nothing to say at the bottom: the symbol says it.
    const t = c.backTray.box();
    const alone = k.has(v.bottom) ? null : k.mark({ ...v, symbolSize: 100 }, t.h * 0.62)?.move(0, t.cy);
    const inBack = bottom ? inked(bottom) : alone;
    return {
      pieces: [{
        id: 'card',
        name: 'Love you more card',
        moving: 2,
        bodies: caseBodies(c, ['body', 'text'], { open: c.pose(24), closed: c.shut }, {
          cover: drawOutside(k, c.cover.low, art.flipY(), folds.flipY()),
          inCover: top ? raised(k, inked(top), FLOOR) : undefined,
          inBack: inBack ? raised(k, inBack, FLOOR) : undefined,
        }),
      }],
      size: `Size ${Math.round(W)} × ${Math.round((W * 54) / 86)} × ${Math.round(2 * c.axis)} mm closed`,
      note: 'Prints flat, then folds',
    };
  },
};
