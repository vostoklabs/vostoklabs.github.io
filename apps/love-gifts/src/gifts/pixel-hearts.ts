// The heart of an old video game, twice: a whole one for each player. The raised squares round it, the
// light on it, the name and the player's number are all in the second colour.
import type { Gift, Piece } from '../gift';
import { COUPLE_WORDS, nameFitter, sizeForNames, THICK, TOO_LONG } from '../engines/couple';
import { FOOT, type Kit } from '../kit/kit';
import { keyRing, WITH_RING } from '../kit/props';
import { SPLIT, WALL } from '../kit/ring';
import type { Section } from '../kit/section';

const HEART = [
  '..###...###..',
  '.#####.#####.',
  '#############',
  '#############',
  '#############',
  '#############',
  '.###########.',
  '..#########..',
  '...#######...',
  '....#####....',
  '.....###.....',
  '......#......',
];
const [N, ROWS] = [HEART[0]!.length, HEART.length];
const row = (r = '') => r.padEnd(N, '.');
/** The squares of it that have a free side. */
const EDGE = HEART.map((line, y) => [...line].map((c, x) => (c === '#' && [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([a, b]) => HEART[y + b!]?.[x + a!] !== '#') ? '#' : '.')).join(''));
/** The light on it: the detail these hearts always have. */
const SHINE = Array.from({ length: ROWS }, (_, y) => row(['', '', '..##', '..#'][y]));
/** The players' numbers, in squares too: no font has letters this small that print. */
const P1 = ['### .#.', '#.# ##.', '### .#.', '#.. .#.', '#.. ###'];
const P2 = ['### ###', '#.# ..#', '### ###', '#.. #..', '#.. ###'];

/** The squares of a drawing, `p` wide each, about its middle. Squares that only meet at their corners
 *  reach `lap` into each other, so they print as one. */
function squares(k: Kit, map: string[], p: number, lap = 0): Section {
  const w = Math.max(...map.map((r) => r.length));
  return k.union(...map.flatMap((row, y) => [...row.matchAll(/#+/g)].map((r) => k.rect(r[0].length * p + 0.004 + lap, p + 0.004 + lap, 0, (r.index + r[0].length / 2 - w / 2) * p, (map.length / 2 - y - 0.5) * p)))).simplify(0.006);
}

export const gift: Gift = {
  id: 'pixel-hearts',
  group: 'couples',
  name: 'Pixel hearts',
  line: 'A game heart for each player',
  words: COUPLE_WORDS,
  settings: [
    { kind: 'size', key: 'size', label: 'Width', min: 44, max: 70 },
    THICK,
    { kind: 'switch', key: 'players', label: 'Player numbers', in: 'text' },
    { kind: 'font', size: true },
    { kind: 'ring', spots: ['right', 'left'] },
  ],
  slots: [{ key: 'heart', label: 'Hearts' }, { key: 'words', label: 'Words' }],
  pair: 'classic',
  defaults: { size: 48, thick: 4, players: true, font: 'jersey-15', ring: 'hole', spot: 'right' },
  look: [-0.2, -1.1, 1.9],
  tests: [{ you: 'Christopher', them: 'Al' }, { you: '', them: 'Christopher' }, { players: false, you: '', them: '' }, { players: false, ring: 'tab', spot: 'left' }, { size: 44, you: 'Christopher', them: 'Al' }],
  build(k, v) {
    const T = Number(v.thick);
    const { size } = k.how(v);
    const fit = nameFitter(k, String(v.font), [v.you, v.them]);
    const drawn = sizeForNames(k, v, { from: Number(v.size), most: 70, spot: 'right' }, (W, at) => {
      const p = W / N;
      const heart = squares(k, HEART, p);
      const edge = squares(k, EDGE, p, 0.65).and(heart);
      // In the middle of a lobe, under the squares round it: the edge stays whole.
      const { ring } = k.ring(heart, at, { spots: { left: [-3 * p, W], right: [3 * p, W] }, wall: p + 0.7 });
      const light = squares(k, SHINE, p).sub(edge);
      const shine = k.clear(ring?.kind === 'hole' && ring.at[0] < 0 ? light.flipX() : light, ring, 0.7);
      const room = { room: k.clear(heart.sub(edge.grow(0.9), shine.grow(1)), ring, 1.4).and(k.rect(W, W, 0, 0, W / 2 - (v.players ? 1.1 * p : 2.6 * p))), x: 0 };
      return { p, heart, edge, shine, ring, names: fit([room, room], { ys: (v.players ? [0.45, 0.25, 0.65] : [0, 0.3, 0.6]).map((y) => y * p), max: W * 0.19, size }) };
    });
    if (!drawn) return { pieces: [], problems: [TOO_LONG] };
    const { p, heart, edge, shine, ring } = drawn;
    const names = drawn.names.draw();
    // A tab is square here, and its hole too, with the raised edge round it.
    const side = ring ? 2 * ring.r : 0;
    const hole = !ring ? k.none() : ring.kind === 'tab' ? k.rect(side, side, 0.3, ...ring.at) : k.circle(ring.r, ...ring.at);
    const tab = ring?.kind === 'tab' ? k.rect(side + 2 * WALL, side + 2 * WALL, 0, ...ring.at) : k.none();
    const flat = heart.add(tab).sub(hole);
    const rim = edge.add(tab).sub(hole.grow(ring?.kind === 'tab' ? 0.3 : 0.7));
    const away = (N * p) / 2 + 1.5;
    // A key ring that hangs out sideways reaches over the other heart: with it they lie further apart.
    const aside = ring ? Math.max(0, Math.abs(ring.at[0] + 2 * SPLIT * ring.out[0]) + 3 - away) / 2 : 0;
    const pieces = [P1, P2].map((number, i): Piece => {
      const digits = v.players ? (names[i] ? squares(k, number, p * 0.31).move(0, -2.3 * p) : squares(k, number, p * 0.6).move(0, -0.4 * p)) : k.none();
      const ink = k.union(shine, digits, ...(names[i] ? [names[i]!] : []));
      return {
        id: `player${i + 1}`,
        name: `Player ${i + 1}`,
        bodies: [
          { slot: 'heart', name: 'Heart', solid: k.plate(flat, 0, T, { top: 0.2, bottom: FOOT }) },
          { slot: 'words', name: 'Edge', solid: k.plate(rim, T, k.raise + 0.4, { top: 0.25 }) },
          { slot: 'words', name: 'Name and light', solid: k.plate(ink, T, k.raise, { top: 0.25 }) },
        ].map((b) => ({ ...b, solid: b.solid.move(i ? away : -away, 0) })),
        show: { [WITH_RING]: { move: [i ? aside : -aside, 0, 0] } },
      };
    });
    return {
      pieces,
      props: [-away - aside, away + aside].flatMap((x) => keyRing(k, ring && { ...ring, at: [ring.at[0] + x, ring.at[1]] }, T)),
      ...(ring ? { note: '2 key rings, not included' } : {}),
    };
  },
};
