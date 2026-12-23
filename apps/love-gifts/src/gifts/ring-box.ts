// A heart that opens like a real ring box: soft outside, a plump cushion that holds the ring
// upright, and a lid that stands behind it with a few words on its inside. Without the cushion it
// is a heart box for anything small.
import type { Gift, Pose } from '../gift';
import { clam, clamBodies, clamPlan, lidArt, lidWords, shutSize, type ClamOptions } from '../engines/clam';
import { RING_BAND, RING_ROOM, cushion, ringIn, slitsIn } from '../engines/cushion';

const FLOOR = 2;
/** Height of each half: the largest ring stands inside, under the words in the lid. */
const HALF = Math.ceil((RING_ROOM + 2 * FLOOR + 0.6) / 0.4) * 0.2;
const MOST = 90;

export const gift: Gift = {
  id: 'ring-box',
  group: 'boxes',
  name: 'Ring box',
  line: 'For a ring or a small gift',
  words: [
    // First the words seen in the view it opens in.
    { key: 'inside', label: 'In the lid', sample: 'Love, {you|Leo}', max: 24 },
    { key: 'name', label: 'On the lid', sample: 'Mia', max: 12, role: 'them' },
  ],
  settings: [
    { kind: 'pick', key: 'rings', label: 'Inside', in: 'shape', options: [{ id: 'one', label: '1 ring' }, { id: 'two', label: '2 rings' }, { id: 'empty', label: 'Empty' }] },
    { kind: 'size', key: 'size', label: 'Width', min: 60, max: MOST },
    { ...RING_BAND, when: (v) => v.rings !== 'empty' },
    { kind: 'font', size: true },
    { kind: 'symbol', size: true, turn: true },
  ],
  slots: [{ key: 'box', label: 'Box' }, { key: 'soft', label: 'Words', labelWhen: (v) => (v.rings === 'empty' ? 'Words' : 'Words and cushion') }],
  pair: 'classic',
  defaults: { rings: 'one', size: 66, band: 3, font: 'pacifico', symbol: 'none' },
  views: [{ id: 'open', label: 'Open' }, { id: 'closed', label: 'Closed' }],
  look: [-0.35, -1.1, 0.9],
  tests: [
    { rings: 'two', band: 6, size: 60 }, { rings: 'two', band: 8, size: 62 }, { rings: 'two', band: 8, size: 90 }, { name: 'Christopher', symbol: 'heart' }, { name: '', symbol: 'heart' }, { symbol: 'heart', symbolSize: 200 }, { name: '', symbol: 'star', symbolSize: 200, symbolTurn: 40 }, { name: 'Christopher', symbol: 'flower', symbolSize: 200, textSize: 150 }, { name: '' },
    { inside: 'Happy anniversary!', size: 60 }, { inside: 'Yours', name: 'Jo', symbol: 'star', symbolSize: 200 }, { rings: 'empty', size: 60 }, { rings: 'empty', size: 90, name: 'Christopher', symbol: 'heart' },
  ],
  build(k, v) {
    const rings = { one: 1, two: 2 }[String(v.rings)] ?? 0;
    const drawn = k.grow(Number(v.size), MOST, (W) => {
      const o: ClamOptions = {
        shape: k.heart(W, { tip: 0.09 }), half: HALF, wall: 3, floor: FLOOR, edge: 9.5,
        hinge: { at: 0.252 * W, width: 15, r: 2.6, pin: 1.25, stands: true }, lip: { high: 2.4, from: 24 }, beads: { out: 0.38, long: 12 },
      };
      const plan = clamPlan(k, o);
      const art = lidArt(k, v, v.name, plan.face, W);
      const said = art && lidWords(k, v, v.inside, plan.inside, W * 0.2);
      const slits = said && slitsIn(k, plan.room, Number(v.band), rings, plan.room.box().cy + (rings > 1 ? 1.2 : 4), plan.foot);
      return art && said && slits && { W, o, plan, art, said, slits };
    });
    if (!drawn) return { pieces: [], problems: ['These words are too long here. Shorten them or pick a narrower font.'] };
    const { W, o, plan, art, said, slits } = drawn.made;
    const c = clam(k, o, plan);

    const dx = W + 6;
    const home: Pose = { move: [-dx, 0, FLOOR] };
    const lid = { closed: c.turned(180), open: c.turned(68) };
    return {
      pieces: [
        {
          id: 'box',
          name: 'Ring box',
          moving: 2,
          bodies: clamBodies(k, c, FLOOR, { art, said }, ['box', 'soft'], lid),
        },
        ...(rings ? [{ id: 'cushion', name: 'Cushion', bodies: [{ slot: 'soft', name: 'Cushion', solid: cushion(k, plan.room, Number(v.band), slits, plan.foot).move(dx) }], show: { closed: home, open: home } }] : []),
      ],
      props: slits.flatMap((at, n) => ringIn(k, at, FLOOR, Number(v.band), ['open'], n > 0)),
      size: `Size ${shutSize(c)}`,
    };
  },
};
