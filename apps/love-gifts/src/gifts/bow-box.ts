// A present with a real ribbon: pull its four ends off their hooks and the whole top lifts off as one. The peg
// under the bow holds bow, tag, ribbons and lid together, and the ribbons hook under the box and hold it shut.
import type { Body, Gift, Piece, Pose } from '../gift';
import { cushion, liftIn, ringIn, RING_BAND, RING_TALL } from '../engines/cushion';
import { band, bow, BOW, notch, PEG, RIBBON, TOP } from '../engines/ribbon';
import { FOOT, type Kit } from '../kit/kit';
import type { Solid, V3 } from '../kit/solid';

const WALL = 2.6;
const FLOOR = 2;
const LID = 3;
/** The rim under the lid: how high and how thick. */
const RIM = { high: 4, thick: 1.8 };
/** How deep the peg goes into the lid, and the block under the lid that it goes into. */
const GRIP = 4.6;
const BLOCK = 3.2;
/** How deep a ribbon lies in the sides of the box, and the air beside it there. */
const SUNK = 1.2;
const AIR = 0.2;
/** Its ends stop short of the table, so the box stands on its own floor. */
const LIFT = 0.4;
/** The least height that takes a ring, stone and all. */
const RING_HIGH = 38;
const TAG = 1.6;

export const gift: Gift = {
  id: 'bow-box',
  group: 'boxes',
  name: 'Gift box with a bow',
  line: 'The top lifts off, bow too',
  words: [{ key: 'tag', label: 'On the tag', sample: 'For\n{them|Mia}', max: 16, kind: 'lines', rows: 2 }],
  settings: [
    { kind: 'pick', key: 'holds', label: 'Inside', in: 'shape', options: [{ id: 'empty', label: 'Empty' }, { id: 'ring', label: 'Ring' }] },
    { kind: 'size', key: 'size', label: 'Width', min: 40, max: 90 },
    { kind: 'size', key: 'height', label: 'Height', min: 30, max: 90 },
    { ...RING_BAND, when: (v) => v.holds === 'ring' },
    { kind: 'font', size: true },
    { kind: 'fit' },
  ],
  slots: [{ key: 'box', label: 'Box' }, { key: 'ribbon', label: 'Ribbon' }],
  pair: 'classic',
  defaults: { holds: 'empty', size: 50, height: 45, band: 3, font: 'pacifico' },
  views: [{ id: 'closed', label: 'Closed' }, { id: 'open', label: 'Open' }],
  look: [-0.8, -1, 0.95],
  limits: { press: 7 },
  tests: [{ holds: 'ring' }, { holds: 'ring', band: 8, size: 90, height: 90 }, { holds: 'ring', band: 8, size: 40, height: 30 }, { size: 90, height: 30, tag: '' }, { size: 40, height: 90, fit: 'tight', tag: 'Christopher' }, { size: 90, tag: 'Merry\nChristmas' }],
  build(k, v) {
    const S = Number(v.size);
    const O = S + 2 * WALL;
    const ring = v.holds === 'ring';
    const H = ring ? Math.max(Number(v.height), RING_HIGH) : Number(v.height);
    const gap = { loose: 0.35, normal: 0.25, tight: 0.18 }[String(v.fit)] ?? 0.25;
    const top = H + LID;
    // The ring stands as high as the block under the lid lets it.
    const lift = liftIn(H - FLOOR - BLOCK);

    const channels = (h: number) => round(k, k.block(9, RIBBON + 2 * AIR, h + 2, [O / 2 - SUNK + 4.5, 0, -1]));
    const outer = k.rect(O, O, 3);
    const box = k.plate(outer, 0, H, { bottom: 0.6, top: { r: 0.3, kind: 'chamfer' } }).sub(k.plate(k.rect(S, S, 1.5), FLOOR, H, { bottom: 1 }), channels(H), round(k, notch(k, RIBBON + 2 * AIR).move(O / 2 - SUNK)));
    const rim = k.rect(S - 2 * gap, S - 2 * gap, 1.4);
    const lid = k.plate(outer, 0, LID, { bottom: 0.6, top: { r: 0.3, kind: 'chamfer' } })
      .sub(channels(LID))
      .add(k.plate(rim.sub(rim.grow(-RIM.thick)), LID - 0.2, RIM.high + 0.2, { top: { r: 0.5, kind: 'chamfer' } }), k.plate(k.rect(PEG + 5, RIBBON + 1, 1.5), LID - 0.2, BLOCK + 0.2, { top: 0.4 }))
      .sub(k.prism(k.rect(PEG + 0.3, BOW + 0.3, 0.3), -1, GRIP + 1.4));

    const L = Math.min(35, O * 0.53);
    const named = k.has(v.tag);
    const seat = top + TOP + (named ? TAG : 0);
    const tied = bow(k, L, L * 0.72, seat - top + GRIP, { loose: 0.2, normal: 0.27, tight: 0.34 }[String(v.fit)] ?? 0.27);

    const pieces: Piece[] = [];
    // Once its four ends are unhooked the whole top comes off as one, and stands on the ribbons beside the box.
    const aside: V3 = [O * 1.32 + 6, -O * 0.4, -LIFT];
    /** One more piece, drawn standing where it prints at `at`, and how it goes on the box. */
    const add = (id: string, name: string, bodies: Body[], at: [number, number], turn: V3, to: V3, off: V3 = aside) => {
      const on = ([x, y, z]: V3): Pose => ({ turn, about: [at[0], at[1], 0], move: [to[0] - at[0] + x, to[1] - at[1] + y, to[2] + z] });
      pieces.push({ id, name, bodies: bodies.map((b) => ({ ...b, solid: b.solid.move(at[0], at[1]) })), show: { closed: on([0, 0, 0]), open: on(off) } });
    };
    const D = O + 8;
    const [under, over] = [false, true].map((up) => band(k, O / 2 - SUNK + AIR, top, LIFT, up)) as [Solid, Solid];
    add('box', 'Box', [{ slot: 'box', name: 'Box', solid: box }], [0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]);
    add('lid', 'Lid', [{ slot: 'box', name: 'Lid', solid: lid }], [D, 0], [180, 0, 0], [0, 0, top]);
    add('ribbon1', 'Ribbon', [{ slot: 'ribbon', name: 'Ribbon', solid: under }], [0, -O / 2 - top - 8], [90, 0, 0], [0, RIBBON / 2, 0]);
    add('ribbon2', 'Ribbon on top', [{ slot: 'ribbon', name: 'Ribbon', solid: over }], [D, -O / 2 - top - 8], [90, 0, 90], [-RIBBON / 2, 0, 0]);
    if (named) {
      const T = tag(k, v.tag, String(v.font), k.how(v).size, O);
      if (!T) return { pieces: [], problems: ['These words are too long for the tag. Shorten them or pick a narrower font.'] };
      add('tag', 'Tag', [{ slot: 'ribbon', name: 'Tag', solid: T.body }, { slot: 'box', name: 'Words', solid: T.words }], [-D, 0], [0, 0, -45], [0, 0, top + TOP]);
    }
    add('bow1', 'Bow, lower half', [{ slot: 'ribbon', name: 'Bow', solid: tied.lower }], [0, O / 2 + 8], [90, 0, 90], [-BOW / 2, 0, seat]);
    add('bow2', 'Bow, upper half', [{ slot: 'ribbon', name: 'Bow', solid: tied.upper }], [D, O / 2 + 20], [90, 0, 0], [0, BOW / 2, seat]);
    if (ring) {
      const pillow = cushion(k, k.rect(S, S, 1.5), Number(v.band), [[0, 0]], [1.4, 1.8], lift);
      add('cushion', 'Cushion', [{ slot: 'ribbon', name: 'Cushion', solid: pillow }], [2 * D, 0], [0, 0, 0], [0, 0, FLOOR], [0, 0, 0]);
    }
    return {
      pieces,
      props: ring ? ringIn(k, [0, 0], FLOOR + lift, Number(v.band), ['open']) : [],
      size: `Room inside ${S} × ${S} × ${Math.floor(H - FLOOR - BLOCK)} mm${ring ? ` · Holds a ring ${RING_TALL} mm tall` : ''}`,
      note: H > Number(v.height) ? `Made ${H} mm high for the ring` : `${pieces.length} pieces, no glue`,
    };
  },
};

/** The same thing on all four sides. */
const round = (k: Kit, s: Solid): Solid => k.join(...[0, 90, 180, 270].map((d) => s.turn(0, 0, d)));

/** A luggage tag that hangs from the peg on its string and lies over a corner of the lid: all of it shows
 *  between two loops of the bow. */
function tag(k: Kit, text: unknown, font: string, size: number, O: number): { body: Solid; words: Solid } | null {
  const snip = 6;
  const W0 = Math.max(26, O * 0.42);
  const drawn = k.grow(W0, W0 + 18, (W) => {
    const [h, y] = [W0 * 0.8, -(BOW * Math.SQRT1_2 + 1 + W / 2 - snip)];
    const [w, b] = [W / 2, y - h];
    const plate = k.shape([[-w + snip, y], [-w, y - snip], [-w, b], [w, b], [w, y - snip], [w - snip, y]]).roundOut(1.6);
    const room = plate.grow(-2.2);
    const said = k.words(String(text), font, room, { y0: y - h * 0.44, y1: y - h * 0.6, lines: 2, max: W0 * 0.3, leading: 1.4, size });
    return said && { plate, said, y };
  });
  if (!drawn) return null;
  const { plate, said, y } = drawn.made;
  const eye = k.circle(8.2).add(k.rect(5, -y, 0, 0, y / 2 - 1));
  const hole = k.rect(PEG + 0.7, BOW + 0.6, 0.3).turn(45);
  return { body: k.plate(plate.add(eye).roundIn(2).sub(hole), 0, TAG, { top: 0.3, bottom: FOOT }), words: k.plate(said.shape, TAG, k.raise, { top: 0.25 }) };
}
