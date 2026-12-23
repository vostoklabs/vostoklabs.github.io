// A tiny heart box for the keys. It opens like a ring box and keeps a ring safe at the gym; the
// words inside are found only by who opens it.
import type { Gift } from '../gift';
import { clam, clamBodies, clamPlan, lidArt, lidWords, shutSize, type ClamOptions, type Plan } from '../engines/clam';
import { GOLD, WITH_RING, keyRing } from '../kit/props';
import type { Kit } from '../kit/kit';
import { WALL } from '../kit/ring';
import { signedDistance } from '../kit/soft';

const FLOOR = 1.4;
const MOST = 64;
/** The eye for the key ring is this thick, and stands in the dip between the two hinges. */
const EYE = 4;

export const gift: Gift = {
  id: 'keychain-box',
  group: 'boxes',
  name: 'Keychain box',
  line: 'Keeps a ring safe at the gym',
  words: [
    { key: 'name', label: 'On the lid', sample: 'Mia', max: 12, role: 'them' },
    { key: 'inside', label: 'Inside', sample: 'I love you', max: 24 },
  ],
  settings: [
    { kind: 'size', key: 'size', label: 'Width', min: 46, max: MOST },
    { kind: 'font', size: true },
    { kind: 'symbol', size: true, turn: true },
    { kind: 'ring', kinds: ['tab', 'none'], fixed: true },
  ],
  slots: [{ key: 'box', label: 'Box' }, { key: 'text', label: 'Words' }],
  pair: 'blush',
  defaults: { size: 54, font: 'pacifico', symbol: 'none' },
  views: [{ id: 'closed', label: 'Closed' }, { id: 'open', label: 'Open' }],
  cardView: WITH_RING,
  look: [-0.35, -1.1, 1.1],
  tests: [{ name: 'Christopher', symbol: 'heart' }, { name: '', symbol: 'heart', size: 46 }, { symbol: 'heart', symbolSize: 200 }, { name: '', symbol: 'star', symbolSize: 200, symbolTurn: 40 }, { name: 'Christopher', symbol: 'flower', symbolSize: 200, textSize: 150 }, { inside: 'Be back at seven', size: 46 }, { size: 64, ring: 'none' }],
  build(k, v) {
    const drawn = k.grow(Number(v.size), MOST, (W) => {
      const half = W > 54 ? 10 : 8;
      const o: ClamOptions = {
        shape: k.heart(W, { tip: 0.09 }), half, wall: 2.8, floor: FLOOR, edge: 5.2,
        hinge: { at: 0.252 * W, width: 11, r: 2.5, pin: 1.1 }, lip: { high: 2, from: W * 0.4 },
      };
      const plan = clamPlan(k, o);
      const art = lidArt(k, v, v.name, plan.face, W);
      const said = art && lidWords(k, v, v.inside, plan.inside, W * 0.2);
      return art && said && { W, o, plan, art, said };
    });
    if (!drawn) return { pieces: [], problems: ['These words are too long here. Shorten them or pick a narrower font.'] };
    const { W, o, plan, art, said } = drawn.made;
    const c = clam(k, o, plan);

    const { ring } = k.ring(plan.outline, v);
    // The eye reaches under the soft edge, so it is one with the box.
    const tab = (back: number) => k.circle(ring!.r + WALL, ring!.at[0], ring!.at[1] - back);
    const eye = ring && k.plate(k.pierce(k.hull(tab(0), tab(6)), ring), 0, EYE, { top: 0.6, bottom: 0.4 }).sub(k.prism(plan.room, FLOOR, 99));

    const whole = eye ? { ...c, base: c.base.add(eye) } : c;
    const lid = { closed: c.turned(180), open: c.turned(62), [WITH_RING]: c.turned(180) };
    const [y, across] = widest(k, plan);
    // A plain band lying in it, for the picture: a common size, or the largest a small box holds.
    const band = k.lathe(k.rect(1.8, 3, 0.8, Math.min(21.6, across) / 2 - 0.9, 1.5), 96).move(0, y, FLOOR + 0.02);
    return {
      pieces: [{
        id: 'box',
        name: 'Keychain box',
        moving: 2,
        bodies: clamBodies(k, whole, FLOOR, { art, said }, ['box', 'text'], lid),
      }],
      props: [...keyRing(k, ring, EYE), { solid: band, colour: GOLD, finish: 'metal', views: ['open'] }],
      size: `Size ${shutSize(whole)} · Holds a ring ${Math.floor(across)} mm across`,
    };
  },
};

/** The largest ring that lies flat on the floor, inside its rounded corner and clear of the leaf: its
 *  middle and how far across. */
function widest(k: Kit, { room, foot, leaf }: Plan): [y: number, across: number] {
  const free = room.grow(-foot[0]).and(k.rect(200, leaf - 2.2, 0, 0, (2.2 - leaf) / 2)).rings();
  let best: [number, number] = [0, 0];
  for (let y = -leaf; y < 0; y += 0.25) {
    const across = 2 * signedDistance(free, 0, y);
    if (across > best[1]) best = [y, across];
  }
  return best;
}
