// A heart with a crack through it, a name on each half. Both halves are lids: thumbs in the hollow at the
// notch push them apart, each swings aside on its own pin at the point of the heart, and a little heart
// pressed on the pins holds them down.
import type { Gift, Pose } from '../gift';
import { COUPLE_WORDS, nameFitter, seamedPlates, sizeForNames, TOO_LONG, turning, turnToFit } from '../engines/couple';
import { FORMS, formed } from '../engines/hearts';
import { sweets } from '../engines/heart-lid';
import { bend, loft } from '../engines/loft';
import type { Kit } from '../kit/kit';
import type { Pt, Section } from '../kit/section';

const WALL = 2.4;
const FLOOR = 2;
/** How thick the lids are, and how far they open. */
const LID = 3.4;
const OPEN = 72;
/** The pins: how thick, how far left and right of the middle, and the round end of a lid about each. */
const PIN = 2.7;
const SIDE = 5.5;
const EYE = 5.3;
/** Air: between the halves, round the still point of the heart, over and under a lid. */
const CRACK = 0.3;
const STILL = 0.25;
const UNDER = 0.1;
const OVER = 0.1;
/** The catch: a bump on a corner of the box beside the notch, in a dent under each lid. To pass it a lid bends
 *  up at its far end: higher than its air lets it tip, so shut stays shut. How high it is, its radius at the
 *  foot and at the top, and how far in from the edge of the heart. */
const BUMP = { high: 1.3, foot: 1.5, top: 0.4, inset: 2.9 };
/** The hollow for two thumbs, half in each lid: how deep. */
const DISH = 2.2;
/** The little heart on the pins: how high, and how deep they go into it. */
const PUFF = 7;
const GRIP = 4.6;
/** The least width of it that has room for the pins. */
const BUTTON = 24;

export const gift: Gift = {
  id: 'open-heart',
  group: 'boxes',
  name: 'Opening heart',
  line: 'Two halves swing open',
  words: [...COUPLE_WORDS, { key: 'inside', label: 'Inside', sample: 'You are my\nfavorite person', max: 40, kind: 'lines', rows: 3 }],
  settings: [
    { kind: 'size', key: 'size', label: 'Width', min: 75, max: 130 },
    { kind: 'size', key: 'height', label: 'Height', min: 28, max: 54 },
    ...turning(),
    { kind: 'font', size: true },
    { kind: 'fit' },
  ],
  slots: [{ key: 'left', label: 'Left' }, { key: 'right', label: 'Right' }],
  pair: 'classic',
  tests: [{ you: 'Christopher', them: 'Al' }, { you: 'Christopher', them: 'Alexandra', size: 75 }, { size: 75, height: 54, fit: 'tight' }, { size: 130, height: 28 }, { size: 75, inside: 'Open this heart whenever you miss me most' }, { inside: '' }],
  defaults: { size: 90, height: 32, autoTurn: true, font: 'pacifico' },
  views: [{ id: 'closed', label: 'Closed' }, { id: 'open', label: 'Open' }],
  look: [-0.2, -1, 2.1],
  limits: { press: 4 },
  build(k, v) {
    const play = { loose: 0.3, normal: 0.2, tight: 0.12 }[String(v.fit)] ?? 0.2;
    const H = Number(v.height) - PUFF - OVER - LID - UNDER;
    const how = k.how(v);
    const fit = nameFitter(k, String(v.font), [v.you, v.them]);
    const each = [[v.you, ''], ['', v.them]].map((one) => nameFitter(k, String(v.font), one));
    const make = (W: number) => {
      const f = form(k, W);
      const free = f.button.grow(3).add(f.dish.grow(1.8));
      const rooms = f.lids.map((s) => ({ room: s.grow(-2.8).sub(free) }));
      const place = { ys: [0.15, 0.12, 0.19].map((q) => q * W), max: W * 0.17, size: how.size };
      const level = fit(rooms, place);
      const names = turnToFit(v, (turn) => (turn ? fit(rooms, { ...place, turn }) : level));
      // Beside a name that has to turn, one that is large enough level stays level.
      const draw = () => names.draw().map((s, i) => {
        const own = v.autoTurn && names !== level && each[i]!(rooms, { ...place, max: Math.min(place.max, names.free * 1.5) });
        return own && own.free >= 7 ? own.draw()[i]! : s;
      });
      return { f, names: { ...names, draw } };
    };
    // As large as the names need it, and then as the words inside do.
    const named = sizeForNames(k, v, { from: Number(v.size), most: 130 }, make);
    const drawn = named && k.grow(named.size, 130, (W) => {
      const { f, names } = W === named.size ? named : make(W);
      const write = (room: Section, y0: number, y1: number) => k.words(String(v.inside), String(v.font), room, { y0, y1, lines: 3, max: W * 0.075, leading: 1.4 });
      const floor = f.inner.grow(-3.5);
      const y = Math.max(W * 0.13, 13);
      // Where the little heart hides nothing of them, or else as near it as they fit. A taller box hides more.
      const low = f.button.box().y1 + Number(v.height) * 0.56;
      const note = k.has(v.inside) ? (write(floor.and(k.rect(W, W, 0, 0, low + W / 2)), low + W * 0.2, low + 6) ?? write(floor, y + W * 0.04, y - W * 0.04)) : null;
      return k.has(v.inside) && !note ? null : { f, W, names, note };
    });
    if (!drawn) return { pieces: [], problems: [named ? 'The words inside are too long here. Shorten them.' : TOO_LONG] };
    const { f, W, names, note } = drawn.made;

    const wall = loft(k, [
      { of: f.heart, steps: [...bend([2.4, 0], [0, 3.4], 'start', 40), [0, H - 0.4], [0.4, H]] },
      { of: f.heart.grow(-WALL), soft: 2, steps: [[-0.2, H], [0, H - 0.2], ...bend([2.4, FLOOR], [0, FLOOR + 5], 'start', 30).reverse()] },
    ]);
    const top = H + UNDER + LID;
    const pins = [-SIDE, SIDE].map((x) => k.rod(PIN, [x, f.py, H - 1], [x, f.py, top + OVER + GRIP - 0.6], 48).add(k.rod(PIN, [x, f.py, top + OVER + GRIP - 0.6], [x, f.py, top + OVER + GRIP - 0.1], 48, PIN - 0.5)));
    // The bump stands on a corner that grows out of the wall in a slope.
    const catches = f.catches.flatMap(({ edge: [ex, ey], at: [x, y] }) => {
      const wide = BUMP.inset + BUMP.foot + 0.6;
      return [k.rod(0.1, [ex, ey, H - wide], [ex, ey, H], 48, wide).and(k.prism(f.heart.grow(-1), 0, H)), k.rod(BUMP.foot, [x, y, H - 0.2], [x, y, H + BUMP.high], 32, BUMP.top)];
    });
    const box = wall.add(...catches, k.prism(f.heel, 1, H - 1), k.plate(f.point, H - 0.4, LID + UNDER + 0.4, { top: { r: 0.9, h: 0.8 } }), ...pins);

    const letters = names.draw();
    const dish = k.plate(f.dish, LID - DISH, DISH + 1, { bottom: { r: 0.8, kind: 'round' } }).add(k.plate(f.dish.grow(0.4), LID - 0.4, 2, { bottom: 0.4 }));
    const lids = seamedPlates(k, f.lids, f.heart, LID).map((s, i) => {
      const [x, [cx, cy]] = [(i ? 1 : -1) * SIDE, f.catches[i]!.at];
      return s.sub(k.rod(PIN + play, [x, f.py, -1], [x, f.py, LID + 1], 48), dish, k.rod(BUMP.foot + 0.2, [cx, cy, -0.01], [cx, cy, BUMP.high + 0.1], 32, BUMP.top + 0.2));
    });
    // A flat heart with a soft edge and a fine line round it. The ribs that hold it bite as hard as the fit says.
    const face = f.button.move(0, -f.py);
    const button = k.plate(face, 0, PUFF, { top: { r: 2.6, h: 2.2 }, bottom: 0.4 }).sub(k.prism(k.frame(face, 4.2, 1.1), PUFF - 0.6, 2), ...[-SIDE, SIDE].map((x) => k.prism(gripped(k, x, 0.3 - play / 2), -1, GRIP + 1)));

    const [dx, dy] = [W + 6, face.box().y1 + 9 - f.py];
    const swung = (i: number, deg: number): Pose => {
      const x = (i ? 1 : -1) * SIDE;
      return { turn: [0, 0, i ? -deg : deg], about: [dx + (i ? 3 : -3) + x, f.py, 0], move: [-dx - (i ? 3 : -3), 0, H + UNDER] };
    };
    const on: Pose = { move: [-dx, dy + f.py, top + OVER] };
    return {
      pieces: [
        { id: 'box', name: 'Box', bodies: [{ slot: 'left', name: 'Box', solid: box }, { slot: 'right', name: 'Words inside', solid: k.plate(note?.shape ?? k.none(), FLOOR, k.raise, { top: 0.25 }) }] },
        ...lids.map((s, i) => ({
          id: i ? 'right' : 'left',
          name: i ? 'Right half' : 'Left half',
          bodies: [
            { slot: i ? 'right' : 'left', name: 'Lid', solid: s.move(dx + (i ? 3 : -3)) },
            { slot: i ? 'left' : 'right', name: 'Name', solid: k.plate(letters[i] ?? k.none(), LID, k.raise, { top: 0.25 }).move(dx + (i ? 3 : -3)) },
          ],
          show: { closed: swung(i, 0), open: swung(i, OPEN) },
        })),
        { id: 'button', name: 'Little heart', bodies: [{ slot: 'right', name: 'Little heart', solid: button.move(dx, -dy) }], show: { closed: on, open: on } },
      ],
      props: sweets(k, { inner: f.inner, h: H, floor: FLOOR }, note?.shape ?? null, false),
      size: `${Math.round(W)} mm wide, ${Number(v.height)} mm high`,
      note: 'Press the little heart on, then push the halves apart',
    };
  },
};

/** The outlines at one width: the pins keep their size, whatever the heart's. */
function form(k: Kit, W: number) {
  const heart = k.heart(W, { tip: Math.min(0.1, 9 / W) });
  const b = heart.box();
  // As near the point as the round end of a lid has room, touching the edge.
  let py = b.y0;
  while (!heart.holds(k.circle(EYE, -SIDE, py, 64), 0.001)) py += 0.05;
  const pin: Pt = [-SIDE, py];
  const touch = heart.rings().flat().reduce((a, p) => (Math.hypot(p[0] - pin[0], p[1] - py) < Math.hypot(a[0] - pin[0], a[1] - py) ? p : a));

  // The crack: from the notch down to between the two round ends.
  const notch = heart.and(k.rect(0.02, W * 4)).box().y1;
  const [y0, steps, swing] = [py + 7, 5, W * 0.045];
  const zig = Array.from({ length: steps - 1 }, (_, i): Pt => [(i % 2 ? -1 : 1) * swing, y0 + ((i + 1) * (notch - y0)) / steps]);
  const cut = k.shape([[0, b.y0 - 9], [0, y0], ...zig, [0, notch + 0.4], [0, W], [-W, W], [-W, b.y0 - 9]]).roundIn(0.6).roundOut(0.6);
  // What lies above the line from the edge over the pin to the middle turns; the point below it stays.
  const [ex, ey] = [touch[0] - pin[0], touch[1] - py];
  const over = k.shape([[-SIDE + ex * 30, py + ey * 30], pin, [W, py], [W, W * 2], [-W * 3, W * 2], [-W * 3, py + ey * 30]]);
  const half = (own: Section, above: Section, x: number) => heart.and(own).and(above).add(k.circle(EYE, x, py, 72)).roundOut(0.8);
  const lids = [half(cut.grow(-CRACK / 2), over, -SIDE), half(k.rect(W * 4, W * 4).sub(cut.grow(CRACK / 2)), over.flipX(), SIDE)];
  // The point keeps clear of both as they turn.
  const swept = lids.flatMap((s, i) => {
    const x = (i ? 1 : -1) * SIDE;
    const wide = s.grow(STILL).simplify(0.03).move(-x, -py);
    return Array.from({ length: 15 }, (_, n) => wide.turn(((i ? -1 : 1) * n * (OPEN + 3)) / 14).move(x, py));
  });
  const point = heart.and(k.rect(W * 2, W, 0, 0, py + 4 - W / 2)).sub(...swept).roundOut(0.5).islands().reduce((a, s) => (s.area() > a.area() ? s : a));
  const heel = k.hull(k.circle(EYE + 1.2, -SIDE, py), k.circle(EYE + 1.2, SIDE, py), k.circle(1, 0, b.y0 - 20)).and(heart.grow(-1.9));
  const inner = heart.grow(-WALL).sub(heel.grow(0.01)).roundOut(2);
  // The catches: where the edge climbs from the notch to the top of a lobe, which a lid leaves behind first.
  const [nx, ny] = [-0.71, 0.7];
  const [ex2, ey2] = heart.rings().flat().filter((p) => p[0] > 0).reduce((a, p) => (p[0] * nx + p[1] * ny > a[0] * nx + a[1] * ny ? p : a));
  const catches = [-1, 1].map((m) => ({ edge: [m * ex2, ey2] as Pt, at: [m * (ex2 - nx * BUMP.inset), ey2 - ny * BUMP.inset] as Pt }));
  const wide = Math.max(14, Math.min(24, W * 0.18));
  const dish = k.heart(wide, { tip: 0.1 }).move(0, notch - wide * 0.27);
  const button = formed(k, Math.max(BUTTON, W * 0.27), FORMS.round!);
  const c = button.box();
  return { heart, py, lids, catches, dish, point, heel, inner, button: button.move(0, b.y0 + 0.3 - c.y0) };
}

/** The hole for a pin in the little heart: three fine ribs reach `bite` into the pin and hold it. */
function gripped(k: Kit, x: number, bite: number): Section {
  const ribs = [90, 210, 330].map((a) => k.circle(0.5, PIN + 0.5 - bite, 0, 16).turn(a));
  return k.circle(PIN + 0.05, 0, 0, 48).sub(...ribs).move(x);
}
