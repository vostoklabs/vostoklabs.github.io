// A page of a wall calendar on a key ring: the couple's words on a coloured band, the month under it,
// and their day in a heart.
import { hasSymbol } from '@vostok/ui-kit/symbol-rules';
import { atLeast, cutOut, halves, monthPage, sturdy } from '../engines/date-song';
import type { Gift } from '../gift';
import { BACK_LOOK, BACK_WORD, onBack } from '../engines/back';
import { shaved } from '../engines/stationery';
import { FOOT } from '../kit/kit';
import { keyRing } from '../kit/props';
import type { Pt, Section } from '../kit/section';

/** The numbers: narrow, because seven columns share the width. */
const NUMBERS = 'bebas-neue';
/** The body's colour left round the band, and round a hole in it. */
const RIM = 1.5;
const GROMMET = 1.3;
/** From a hole to the edge, mm. */
const WALL = 2.4;

export const gift: Gift = {
  id: 'our-date',
  group: 'keychains',
  name: 'Our date',
  line: 'A month with your day marked',
  words: [
    { key: 'day', label: 'Day', sample: '14', max: 2, role: 'date', kind: 'day' },
    { key: 'month', label: 'Month', sample: '2', max: 2, role: 'date', kind: 'month' },
    { key: 'year', label: 'Year', sample: '2024', max: 4, role: 'date', kind: 'year' },
    { key: 'top', label: 'Your words', sample: 'The day we met', max: 18 },
    BACK_WORD,
  ],
  settings: [
    { kind: 'pick', key: 'weekStart', label: 'Week starts', in: 'text', options: [{ id: 'sunday', label: 'Sunday' }, { id: 'monday', label: 'Monday' }] },
    { kind: 'size', key: 'size', label: 'Width', min: 60, max: 90 },
    { kind: 'slide', key: 'thick', label: 'Thickness', in: 'size', min: 2.4, max: 5, step: 0.2 },
    { kind: 'font' },
    { kind: 'ring' },
    BACK_LOOK,
  ],
  slots: [{ key: 'body', label: 'Keychain' }, { key: 'text', label: 'Words' }],
  pair: 'snow',
  defaults: { size: 64, thick: 3.2, font: 'fredoka', weekStart: 'monday', ring: 'hole' },
  look: [-0.25, -1.15, 1.9],
  faces: [NUMBERS],
  tests: [
    { day: '29', top: '' },
    { day: '28', year: '2015', top: 'Our day', weekStart: 'sunday' }, // four weeks
    { day: '31', month: '5', year: '2021', top: 'Our wedding day!', size: 60 }, // six weeks, two rows on top
    { day: '1', month: '9', top: 'You said yes', font: 'archivo-black', ring: 'hole', spot: 'left', slide: -20, hole: 8 },
    { top: 'Our wedding day', ring: 'hole', spot: 'right', slide: 20 },
    { top: '', ring: 'hole', back: 'Since 14.02.2024\nyou and me', backLook: 'color' },
    { day: '29', year: '2023' },
  ],
  build(k, v) {
    const T = Number(v.thick);
    const day = Number(v.day);
    const page = monthPage(Number(v.month), Number(v.year), v.weekStart === 'sunday' ? 0 : 1);
    if (!page) return { pieces: [], problems: ['Type the year with four digits.'] };
    if (!(day >= 1 && day <= page.days)) return { pieces: [], problems: [`${page.title} has ${page.days} days. Pick another day.`] };
    const face = String(v.font);
    // Without words of their own the month has the band.
    const own = k.has(v.top);
    const words = own ? String(v.top) : page.title;

    // Everything hangs from the top edge, which is at 0: how tall the card gets does not matter yet.
    const card = (W: number, H: number) => k.rect(W, H, (7 * W) / 64, 0, -H / 2);
    const hung = (W: number, H: number) => k.ring(card(W, H), v, { spots: { left: [-0.3 * W, 9], right: [0.3 * W, 9] }, wall: WALL });
    // Faces with small letters behind a big capital are drawn larger, so all read alike.
    const small = k.line('x', face, 1).box().h || 0.7;
    const largest = Math.max(6.4, Math.min(8.6, 4.4 / small));
    const drawn = k.grow(Number(v.size), 90, (W) => {
      const q = W / 64;
      const { ring } = hung(W, W);
      // The words go under a hole in the top edge. One slid down the side stays in the band, which gets
      // deeper for it, with the words beside it.
      const hole = ring?.kind === 'hole' ? ring : null;
      const aside = !!hole && hole.at[1] < -hole.r - WALL - 1.5;
      const above = hole && !aside ? 2 * hole.r + WALL + 1 : 4 * q;
      const deep = aside ? hole!.r + GROMMET + 0.8 - hole!.at[1] - RIM : 0;
      const room = k.clear(k.rect(W - 9 * q, 60 * q, 0, 0, -30 * q), hole, 2.4);
      for (const rows of [[words], halves(words)]) {
        if (!rows) continue;
        // Set a little wider than a page: these are gaps in a band, and gaps close up in print.
        const made = rows.map((r) => k.line(r, face, 1, 0.03));
        // From one row to the next, with room for a symbol in either.
        const step = made[1] ? Math.max(1.45, k.apart(made[0]!, made[1], 1)) : 0;
        const drawn = k.union(...made.map((s, i) => s.move(0, -1 - step * i)));
        if (drawn.empty()) continue;
        const [most, least] = rows.length > 1 ? [6.2 * q, 4.4] : [largest * q, 5];
        const widest = Math.min(most, (W - 9.6 * q) / drawn.box().w);
        const low = -drawn.box().y0;
        // A symbol stands a little higher than the capitals.
        const high = hasSymbol(words) ? Math.max(0, drawn.box().y1) : 0;
        for (let cap = widest; cap >= least; cap *= 0.96) {
          // Even above and below the capitals; a tail that hangs low makes the band deeper.
          const over = above + high * cap;
          const needs = over + Math.max(cap * (1 + step) + 4 * q, cap * low + 2.2);
          const band = Math.max(needs, deep);
          const top = -RIM - over - (band - needs) / 2;
          if (room.holds(drawn.scale(cap).move(0, top), 0.3)) return { W, q, ring, band, title: shaved(k, sturdy(drawn.scale(cap), 0.8)).move(0, top) };
        }
      }
      return null;
    });
    if (!drawn) return { pieces: [], problems: ['These words are too long here. Shorten them or pick a narrower font.'] };
    const { W, q, ring, band, title } = drawn.made;

    // The numbers: the rest is measured from them.
    const cap = 4.6 * q;
    const digit = [...'0123456789'].map((d) => k.line(d, NUMBERS, cap).move(0, -cap / 2).simplify(0.015));
    // A little wider and taller than the face draws them, so a stroke fills and a loop stays open.
    const digits = digit.map((s) => atLeast(s.scale(1.1, 1.05), 0.9, 0.1));
    // Cut into the heart, where a stroke is a gap: a little heavier, as wide as its loops need to stay open.
    const cut = digit.map((s) => shaved(k, s.scale(1.05, 1.06).grow(0.06)));
    const number = (n: number, digits: Section[]): { s: Section; x: number }[] => {
      const d = [...String(n)].map((c) => digits[Number(c)]!);
      const gap = 0.62 * Math.sqrt(q);
      const w = d.reduce((a, s) => a + s.box().w, 0) + gap * (d.length - 1);
      let x = -w / 2;
      return d.map((s) => { const at = x + s.box().w / 2; x += s.box().w + gap; return { s, x: at }; });
    };
    // Room for the heart in any place, a corner too.
    const M = 6 * q;
    const row = 8.8 * q;
    const pitch = 8.1 * q;
    const under = own ? 4.8 * q : 0;
    const month = RIM + band + 3.7 * q + under;
    const first = (own ? month + 5.2 * q : RIM + band + 4.8 * q) + cap / 2;
    const H = first + (page.weeks - 1) * row + cap / 2 + M;
    const spot = (n: number): Pt => {
      const i = n - 1 + page.first;
      return [((i % 7) - 3) * pitch, -first - Math.floor(i / 7) * row];
    };

    const hw = 10.8 * q;
    const [hx, hy] = spot(day);
    const inHeart = k.union(...number(day, cut).map((d) => d.s.move(hx + d.x, hy)));
    const sheet = card(W, H);
    let head = sheet.grow(-RIM).and(k.rect(W, band, 0, 0, -RIM - band / 2)).roundOut(1.2);
    if (ring?.kind === 'hole') head = head.sub(k.circle(ring.r + GROMMET, ...ring.at)).roundOut(0.6);
    const flat = [cutOut(k, k.heart(hw, { tall: 1 }).move(hx, hy - hw * 0.025), inHeart), cutOut(k, head, title)];
    if (own) flat.push(atLeast(k.line(page.title, NUMBERS, under, 0.06).scale(1.1, 1), 0.95, 0.12).move(0, -month));
    const raised = digits.map((s) => k.plate(s, T, k.raise, { top: { r: 0.2, kind: 'chamfer' } }));
    const others = Array.from({ length: page.days }, (_, i) => i + 1).filter((n) => n !== day);
    const numbers = others.flatMap((n) => {
      const [x, y] = spot(n);
      // The two beside the heart step aside a hair.
      const aside = y === hy && Math.abs(n - day) === 1 ? (n - day) * 0.85 * q : 0;
      return number(n, digits).map((d) => raised[digits.indexOf(d.s)]!.move(x + d.x + aside, y));
    });
    const body = k.pierce(hung(W, H).shape, ring);
    const model = {
      pieces: [{
        id: 'date',
        name: 'Our date',
        bodies: [
          { slot: 'body', name: 'Calendar', solid: k.plate(body, 0, T, { top: 0.5, bottom: FOOT }) },
          { slot: 'text', name: 'Numbers', solid: k.join(k.plate(k.union(...flat), T, k.raise, { top: { r: 0.2, kind: 'chamfer' } }), ...numbers) },
        ],
      }],
      props: keyRing(k, ring, T),
    };
    return onBack(k, v, model, [k.clear(sheet.grow(-3.5), ring, 2)], { slot: 'text' });
  },
};
