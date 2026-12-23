// A small music player: a code that plays the song, its name, the line with a heart for a knob, and the
// buttons. Tall like a phone, the code on top; or wide, the code on the right.
import { atLeast, codeFor, codeSquares, contrast, halves, isLink, shortLink, sturdy } from '../engines/date-song';
import { BACK_LOOK, BACK_WORD, onBack } from '../engines/back';
import type { Gift, Model, Values } from '../gift';
import { FOOT, type Kit } from '../kit/kit';
import { keyRing } from '../kit/props';
import type { Pt, Section } from '../kit/section';
import { withoutSymbols } from '../text-symbols';

/** Clear squares a scanner needs round a code, and the smallest square two lines of the nozzle make. */
const QUIET = 4;
const SQUARE = 0.8;
/** The artist's line, small print: narrow capitals, set apart, whose strokes, eyes and gaps are all still
 *  wide enough for the nozzle at this size. */
const SMALL = 'bebas-neue';
const APART = 0.06;
const THIN = 0.74;
/** What it writes: the Latin letters of Europe, digits and signs. */
const WRITES = /^[\u0020-\u017f\u2010-\u2026\ufe0f\p{Extended_Pictographic}]*$/u;
/** What the picture's code says until there is a link. */
const SAMPLE = 'Paste your song link';
const WIDEST = { tall: 54, wide: 110 };

export const gift: Gift = {
  id: 'our-song',
  group: 'keychains',
  name: 'Our song',
  line: 'Scan it to play your song',
  words: [
    { key: 'link', label: 'Link to the song', sample: '', max: 150, role: 'link', kind: 'link', hint: 'https://', help: 'Copy it from Share in your music app.' },
    { key: 'song', label: 'Song', sample: 'First dance', max: 22, role: 'song' },
    { key: 'artist', label: 'Artist', sample: 'Leo & Mia', max: 22, role: 'artist' },
    BACK_WORD,
  ],
  settings: [
    { kind: 'shape', options: [{ id: 'tall', label: 'Tall' }, { id: 'wide', label: 'Wide' }] },
    { kind: 'slide', key: 'size', label: 'Width', in: 'size', min: 38, max: WIDEST.tall, when: (v) => v.shape !== 'wide' },
    { kind: 'slide', key: 'wide', label: 'Width', in: 'size', min: 78, max: WIDEST.wide, when: (v) => v.shape === 'wide' },
    { kind: 'slide', key: 'thick', label: 'Thickness', in: 'size', min: 2.4, max: 5, step: 0.2 },
    { kind: 'font' },
    // No hole: it would sit in the clear squares round the code.
    { kind: 'ring', kinds: ['tab', 'none'], spots: ['top', 'left'] },
    BACK_LOOK,
  ],
  slots: [{ key: 'body', label: 'Keychain' }, { key: 'text', label: 'Words' }],
  pair: 'ink',
  defaults: { shape: 'tall', size: 44, wide: 84, thick: 3.2, font: 'fredoka' },
  look: [-0.3, -1, 1.9],
  contrast: 4,
  faces: [SMALL],
  tests: [
    { shape: 'wide', wide: 78 },
    { shape: 'wide', wide: 110, spot: 'left' },
    { shape: 'wide', song: 'The night we danced', artist: 'Bartholomew & Maria', font: 'pacifico' },
    { shape: 'wide', song: '', artist: '', body: '#161616', text: '#f7f7f5' },
    { song: 'The night we danced', artist: 'Bartholomew & Maria', font: 'pacifico' },
    { song: 'Perfect', artist: 'Ella', body: '#161616', text: '#f7f7f5', link: 'https://open.spotify.com/track/1234567890abcdefghijkl' },
    { size: 38, link: `https://music.apple.com/us/album/${'our-first-dance-together-'.repeat(3)}/1440857781?i=1440857795` },
    { song: '', back: 'Our first dance\n14.02.2024', backLook: 'color' },
  ],
  build(k, v) {
    const T = Number(v.thick);
    const pasted = String(v.link ?? '').trim();
    const link = shortLink(pasted);
    const { ratio, firstIsLight } = contrast(String(v.body), String(v.text));
    if (pasted && !isLink(link)) return { pieces: [], problems: ['Start the link with https://'] };
    if (link.length > 150) return { pieces: [], problems: ['This link is too long. Use the Share link.'] };
    if (ratio < 4) return { pieces: [], problems: ['The code needs a darker and a lighter color'] };
    const code = codeFor(link || SAMPLE);
    const squaresWide = code.n + 2 * QUIET;

    // On a dark keychain the code is a light field with the squares left open; it keeps a dark rim.
    const RIM = firstIsLight ? 0 : 1.3;
    const player = new Player(k, String(v.font), String(v.song ?? ''), String(v.artist ?? ''));
    const tall = (W: number): Card | null => {
      const q = W / 42;
      const cell = (W - 2 * RIM) / squaresWide;
      if (cell < SQUARE) return null;
      // The words begin and end where the squares of the code do.
      const M = RIM + QUIET * cell;
      const top = W - RIM + (RIM ? 3.4 * q : 0);
      const at = player.under(W - 2 * M, q);
      const H = at && top + at.h + M;
      return at && H ? { W, H, cell, round: 6.5 * q, code: [0, H / 2 - W / 2], words: player.draw(at, W - 2 * M, q).move(-W / 2 + M, H / 2 - top) } : null;
    };
    const wide = (W: number): Card | null => {
      const q = W / 84;
      const H = 36 * q;
      const cell = (H - 2 * RIM) / squaresWide;
      if (cell < SQUARE) return null;
      const M = 4.6 * q;
      const w = W - H - M - (RIM ? 3.4 * q : 0);
      const at = player.beside(w, H - 2 * M, q);
      return at && { W, H, cell, round: 6 * q, code: [W / 2 - H / 2, 0], words: player.draw(at, w, q).move(-W / 2 + M, H / 2 - M) };
    };
    const drawn = v.shape === 'wide' ? k.grow(Number(v.wide), WIDEST.wide, wide) : k.grow(Number(v.size), WIDEST.tall, tall);
    if (!drawn) return { pieces: [], problems: ['The song or the artist is too long here. Shorten it or pick a narrower font.'] };
    const { W, H, cell, code: at, words } = drawn.made;
    // The corners stay out of the clear squares round the code.
    const round = Math.min(drawn.made.round, (QUIET + 0.25) * cell + RIM);
    const card = k.rect(W, H, round);
    const { shape, ring } = k.ring(card, v, { flare: 2.4 });
    const squares = codeSquares(k, code, cell).move(...at);
    const side = squaresWide * cell;
    const field = k.rect(side, side, round - RIM, ...at).sub(squares);
    const model: Model = {
      pieces: [{
        id: 'song',
        name: 'Our song',
        bodies: [
          { slot: 'body', name: 'Card', solid: k.plate(k.pierce(shape, ring), 0, T, { top: 0.5, bottom: FOOT }) },
          {
            slot: 'text',
            name: 'Player',
            // Dark squares stay low so they throw no shadow on their neighbours; a light field is
            // as high as the words, or the dark under it would grey it.
            solid: k.join(k.plate(words, T, k.raise, { top: 0.2 }), k.prism(firstIsLight ? squares : field, T, firstIsLight ? 0.4 : k.raise)),
          },
        ],
      }],
      props: keyRing(k, ring, T),
      waits: link ? undefined : 'Paste the link to your song to finish.',
      note: link ? 'Test the code before you gift it' : undefined,
    };
    const room = k.clear(card.grow(-3.5), ring);
    return onBack(k, v, model, [room], { slot: 'text' });
  },
};

/** A card laid out: its size, one square of the code and the middle of it, and all that is raised. */
interface Card {
  W: number;
  H: number;
  round: number;
  cell: number;
  code: Pt;
  words: Section;
}
interface Row {
  /** Drawn with capitals 1 mm high, its left edge at 0. */
  s: Section;
  w: number;
  /** How far a tail hangs below the baseline, and an accent stands over the capitals. */
  tail: number;
  head: number;
}
/** Words as they were typed, and broken over two rows where that is possible. */
interface Said {
  one: Row[];
  two: Row[] | null;
}
/** Words in their place: the height of a capital and where each baseline is. */
interface Lines {
  rows: Row[];
  cap: number;
  ys: number[];
}
interface Measures {
  song: Lines | null;
  artist: Lines | null;
  disc: number;
  knob: number;
  /** Middle of the line and of the buttons. */
  line: number;
  buttons: number;
  /** From the top of the first row to the foot of the buttons. */
  h: number;
}

/** The least air between two rows, tails and accents counted, mm. */
const CLEAR = 0.8;
/** From one baseline to the next: `leading` capitals, or more where tails and accents meet. */
const rowStep = (rows: Row[], cap: number, leading: number): number => Math.max(leading * cap, ...rows.slice(1).map((r, i) => (1 + rows[i]!.tail + r.head) * cap + CLEAR));

/** Song, artist, line and buttons under each other in a box whose top left corner is the origin. */
class Player {
  private readonly song: Said | null;
  private readonly artist: Said | null;
  private readonly largest: number;

  constructor(private readonly k: Kit, face: string, song: string, artist: string) {
    this.song = this.said(song, face);
    this.artist = WRITES.test(withoutSymbols(artist)) ? this.said(artist, SMALL, APART) : this.said(artist, face);
    this.largest = Math.max(5.2, Math.min(7.2, 3.5 / (k.line('x', face, 10).box().h / 10 || 0.7)));
  }

  private said(text: string, face: string, track = 0): Said | null {
    const row = (text: string): Row => {
      const s = this.k.line(text, face, 10, track).scale(0.1);
      const b = s.box();
      return { s: s.move(-b.x0, 0), w: b.w, tail: Math.max(0, -b.y0), head: Math.max(0, b.y1 - 1) };
    };
    const all = row(text);
    return all.s.empty() ? null : { one: [all], two: halves(text)?.map(row) ?? null };
  }

  /** Under the code: every part in its own size, as deep as they come. Null when the words do not fit
   *  `w`. */
  under(w: number, q: number): Measures | null {
    const [disc, knob] = [8.4 * q, 5.4 * q];
    let y = 0;
    // A tail that hangs low pushes on what is under it.
    let tail = 0;
    const put = (said: Said | null, most: number, two: number, least: number): Lines | null | false => {
      if (!said) return null;
      const size = (rows: Row[], most: number) => Math.min(most, ...rows.map((r) => w / r.w));
      let rows = said.one;
      let cap = size(rows, most);
      // Two rows where one comes out too small, unless they do no better.
      if (cap < two && said.two && size(said.two, most * 0.92) > cap) cap = size((rows = said.two), most * 0.92);
      if (cap < least) return false;
      if (y) y -= Math.max(2.5 * q, tail + rows[0]!.head * cap + CLEAR);
      const step = rowStep(rows, cap, 1.38);
      const ys = rows.map((_, i) => y - cap - step * i);
      y = ys.at(-1)!;
      tail = rows.at(-1)!.tail * cap;
      return { rows, cap, ys };
    };
    const song = put(this.song, this.largest * 1.08 * q, 4.4, 4.2);
    const artist = put(this.artist, 4 * q, 3.8, 3.6);
    if (song === false || artist === false) return null;
    const line = y - (y ? Math.max(3 * q, tail + 0.9) : 0) - knob / 2;
    const buttons = line - knob / 2 - 2.2 * q - disc / 2;
    return { song, artist, disc, knob, line, buttons, h: disc / 2 - buttons };
  }

  /** Beside the code, in the `h` there is. Null when the words do not fit `w` by `h`. */
  beside(w: number, h: number, q: number): Measures | null {
    const by = this.artist?.one[0];
    const fits = (rows: Row[] | null, tight: boolean): Measures | null => {
      const [disc, knob, gap, after, under] = (tight ? [6.2, 4.2, 1.2, 1.3, 1.5] : [7.2, 5, 1.8, 1.9, 2.2]).map((n) => n * q) as [number, number, number, number, number];
      const small = by ? Math.min((tight ? 3.7 : 4) * q, w / by.w) : 0;
      if (by && small < 3.6) return null;
      const most = rows ? Math.min((tight ? 4.8 : this.largest) * q, ...rows.map((r) => w / r.w)) : 0;
      const least = tight ? 3.7 : 4.3;
      if (rows && most < least) return null;
      for (let cap = most; ; cap = Math.max(least, cap * 0.96)) {
        const step = rowStep(rows ?? [], cap, 1.34);
        const ys = (rows ?? []).map((_, i) => -cap - step * i);
        const last = rows?.at(-1);
        let deep = last ? -ys.at(-1)! : 0;
        let ink = last ? deep + last.tail * cap : 0;
        if (by) {
          deep = Math.max(deep + under, ink + by.head * small + CLEAR) + small;
          ink = deep + by.tail * small;
        }
        const used = rows || by ? Math.max(deep + after, ink + 0.7) : 0;
        const spare = h - used - knob - gap - disc;
        if (spare >= 0) {
          // What is left over opens the gaps a little; the rest goes above and below.
          const open = Math.min(1.2 * q, spare / 4);
          const top = (spare - (used ? 2 : 1) * open) / 2;
          const line = -(top + used + (used ? open : 0) + knob / 2);
          return {
            song: rows && { rows, cap, ys: ys.map((y) => y - top) },
            artist: by ? { rows: [by], cap: small, ys: [-deep - top] } : null,
            disc, knob, line, buttons: line - knob / 2 - gap - open - disc / 2, h,
          };
        }
        if (cap <= least) return null;
      }
    };
    const [one, two] = [this.song?.one ?? null, this.song?.two];
    return fits(one, false) ?? (two ? fits(two, true) : null) ?? fits(one, true);
  }

  draw(m: Measures, w: number, q: number): Section {
    const { k } = this;
    const { disc, knob, line, buttons } = m;
    const at = w * 0.62;
    const heart = k.heart(knob).move(at, line);
    const triangle = (n: number) => k.shape([[-n * 0.42, -n * 0.5], [n * 0.5, 0], [-n * 0.42, n * 0.5]]).roundOut(0.1 * n);
    const n = disc * 0.5;
    const skip = triangle(n).move(-0.35 * q, 0).add(k.rect(1.05 * q, n * 0.9, 0.35, n * 0.5 + 0.25 * q, 0));
    const ink = (set: Lines | null, floor: number) => (set?.rows ?? []).map((r, i) => sturdy(r.s.scale(set!.cap), floor).move(0, set!.ys[i]!));
    return k.union(
      // As heavy as the small print under it, which is thickened until it prints.
      ...ink(m.song, 0.86).map((s) => atLeast(s, 0.2 * m.song!.cap, 0.16)),
      ...ink(m.artist, THIN),
      // Played so far, and the rest thinner.
      k.rect(at, 1.7 * q, 1, at / 2, line).sub(heart.grow(0.7)),
      k.rect(w - at, 0.95 * q, 0.5, (w + at) / 2, line).sub(heart.grow(0.7)),
      heart,
      k.circle(disc / 2, w / 2, buttons).sub(triangle(n * 1.05).move(w / 2 + 0.1 * q, buttons)),
      skip.move(w / 2 + disc * 1.5, buttons),
      skip.flipX().move(w / 2 - disc * 1.5, buttons),
    );
  }
}
