// A little hardcover book that is a box. It prints in one piece, open and flat: back cover, spine and
// front cover in a row on two hinges, and the pages standing on the back cover with a heart cut deep
// into them. Folded up the first time, the spine clicks into the pages and stays; from then on only
// the front cover moves. It shuts with two small tongues and, open, leans back and stands.
import type { Pose } from '../gift';
import type { Kit } from '../kit/kit';
import type { Section } from '../kit/section';
import type { Solid, V3 } from '../kit/solid';
import { drawOutside } from './envelope';
import { LEAN, clearOf, evenKnuckles, hinge } from './hinge';

/** Thickness of the covers and the spine. */
const COVER = 3;
/** The hinge: its axis above the plate, its knuckles, its pin, and how near to it the covers come. */
const AXIS = COVER + 0.1;
const KNUCKLE = AXIS - 0.2;
const NEAR = clearOf(KNUCKLE);
/** The covers stand out round the pages. */
const EDGE = 2;
/** The paper: a line every so many mm, half of it a groove; and the hollow of the fore-edge. */
const SHEET = 0.8;
const GROOVE = 0.35;
const BOW = 1.1;
/** The heart gets narrower on its way down, a step at a time, as if cut page by page. */
const STEP = { in: 0.45, down: 2.6, n: 7 };
/** How deep the colour of the first page lies in the front cover, and how far its hollow corners reach: the
 *  tongues stand in them, in the colour of the cover. */
const PRINT = 0.6;
const NOOK = 9.8;

/** What a gift fits its words in, before anything is built. */
export interface BookPlan {
  tall: number;
  wide: number;
  /** Thickness of the pages: also from one hinge to the other. */
  thick: number;
  /** The front cover and the spine as one reads them, centred on the origin. */
  cover: Section;
  spine: Section;
  /** The first page, inside the front cover, where it prints: upright behind what is in the book. */
  page: Section;
  /** The part of it that holds words. */
  lines: Section;
  /** The bottom of the hollow, where it prints, on the back cover at height `floor`, and how much height
   *  there is over it once the book is shut. */
  hollow: Section;
  floor: number;
  free: number;
}
export interface Book {
  /** What stays on the table: the back cover, and the pages on it. */
  back: Solid;
  pages: Solid;
  /** The spine, what is drawn on it, and the edges of the paper on its inside with the hooks. */
  spine: Solid;
  spineInk: Solid | null;
  paper: Solid;
  /** The front cover with the tongues, what is drawn on it, and the first page. */
  front: Solid;
  frontInk: Solid | null;
  first: Solid | null;
  /** Where each part is when the front cover is turned up by `lid` degrees from its place on the shut
   *  book, which lies with its spine at the back; turned by 90 its spine is at the left. */
  pose(part: 'back' | 'spine' | 'front', lid: number, turned: number): Pose;
  /** The same for what prints `dx` beside the book, on the plate, and lies in the hollow. */
  inside(dx: number, turned: number): Pose;
  /** As far as the front cover opens, and the point the shut book turns round, in y. */
  open: number;
  middle: number;
}

/** The tongues at the outer corners of the front cover: how far from the edge of the pages, across. */
const TONGUE = { at: 5, w: 6, thick: 1, gap: 0.25, bite: 0.2, click: 5 };
/** The slope of what clicks: so far along for each mm across, which opens it softly. */
const SOFT = 1.4;
/** The hooks that hold the spine: the same thing lying down. `up` is their height over the hinge. */
const SPINE_HOOK = { at: 6.8, w: 6, thick: 1, gap: 0.25, bite: 0.25, up: 27, lip: 1.2 };

export function bookPlan(k: Kit, tall: number, wide: number, thick: number): BookPlan {
  const [y0, y1] = [-NEAR - wide + EDGE, -NEAR - 0.1];
  const top = Math.min(tall - 2 * EDGE - 7, (y1 - y0 - 4.8) / 0.92);
  const whole = k.heart(top, { tip: 0.07 });
  const leaf = k.rect(tall - 2 * EDGE - 0.4, wide - EDGE - 1.6, 0, 0, thick + NEAR + (wide - EDGE + 1.6) / 2);
  const q = leaf.box();
  const page = leaf.sub(...[q.x0, q.x1].flatMap((x) => [q.y0, q.y1].map((y) => k.circle(NOOK, x, y))));
  return {
    tall, wide, thick, page,
    cover: k.rect(wide, tall),
    spine: k.rect(tall, thick - 2 * NEAR),
    lines: page.grow(-3.4),
    hollow: whole.grow(-STEP.in * STEP.n).move(0, (y0 + y1) / 2),
    floor: COVER,
    free: thick + 2 * (AXIS - COVER),
  };
}

/** `cover` and `spine` are drawn on them as one reads them; `words` stand on the first page, in the
 *  colour of the cover. */
export function book(k: Kit, p: BookPlan, art: { cover: Section; spine: Section; words: Section }): Book {
  const { tall: H, wide: W, thick: L } = p;
  const joint = hinge(k, { axis: AXIS, r: KNUCKLE, pin: 1.25, arm: COVER, reach: NEAR, knuckles: evenKnuckles(H), stops: true });
  /** The far hinge is the near one turned round. */
  const across = (s: Solid) => s.turn(0, 0, 180).move(0, L);
  const board = (s: Section) => k.plate(s, 0, COVER, { bottom: 0.5, top: 0.4 });
  // Round at the fore-edge, square at the spine.
  const back0 = k.rect(H, W, 2.2, 0, -NEAR - W / 2).add(k.rect(H, 6, 0, 0, -NEAR - 3));

  // The pages, a sheet at a time.
  const [y0, y1] = [-NEAR - W + EDGE, -NEAR - 0.1];
  const leaf = (z: number) => {
    const bow = BOW * (1 - (2 * (z / L) - 1) ** 2);
    return k.rect(H - 2 * EDGE, y1 - y0 - bow, 0.8, 0, (y0 + bow + y1) / 2).add(k.rect(H - 2 * EDGE, 9, 0, 0, y1 - 4.5));
  };
  const sheets: Solid[] = [];
  for (let z = 0; z < L - 0.01; z += SHEET) {
    const s = leaf(z + SHEET / 2);
    sheets.push(k.prism(s, COVER + z, Math.min(SHEET / 2, L - z)));
    if (z + SHEET / 2 < L - 0.01) sheets.push(k.prism(s.grow(-GROOVE), COVER + z + SHEET / 2 - 0.001, Math.min(SHEET / 2, L - z - SHEET / 2) + 0.002));
  }
  const top = COVER + L;
  const steps = Array.from({ length: STEP.n + 1 }, (_, i) => k.prism(i ? p.hollow.grow(STEP.in * i) : p.hollow, i ? top - STEP.down * (STEP.n + 1 - i) : COVER - 1, L));

  // The front cover shut lies at SHUT over the plate. A tongue is drawn from the side: how far from the
  // hinge, and how far under the cover.
  const side = (pts: [number, number][], x: number, w: number) => k.prism(k.shape(pts), 0, w).turn(90, 0, 90).move(x - w / 2);
  const shut = 2 * AXIS + L - COVER;
  const t = TONGUE;
  const out = -(y0 + 3.1);
  const n = t.gap + t.bite;
  const h1 = t.click + shut - top - t.gap * SOFT + 0.1;
  const h2 = h1 + n * SOFT;
  const at = [-1, 1].map((s) => s * (H / 2 - EDGE - t.at));
  const tongues = at.map((x) => side([[out, -0.3], [out, h2 + 1.2], [out - t.thick + 0.2, h2 + 1.2], [out - t.thick - n, h2 + 0.2], [out - t.thick - n, h2], [out - t.thick, h1], [out - t.thick, 0.5], [out - t.thick - 0.5, 0], [out - t.thick - 0.5, -0.3]].map(([d, h]) => [L + d!, COVER + h!]), x, t.w));
  const lip = out - t.thick - t.gap;
  const slots = at.map((x) => side([[out + 0.7, 1], [out + 0.7, -7.6], [lip - n - 0.15, -7.6], [lip - n - 0.15, -t.click - (n + 0.15) * SOFT], [lip, -t.click], [lip, -0.5], [lip - 0.5, 0], [lip - 0.5, 1]].map(([d, z]) => [-d!, top + z!]), x, t.w + 0.7));

  // The hooks, drawn from the side too: how high over the hinge, and how far from the spine.
  const g = SPINE_HOOK;
  const face = AXIS - COVER - y1;
  const m = g.gap + g.bite;
  const g1 = face + g.lip - g.gap + 0.1;
  const hold = [-1, 1].map((s) => s * (H / 2 - EDGE - g.at));
  const hooks = hold.map((x) => side([[g.up + g.thick + 0.6, -0.3], [g.up + g.thick + 0.6, 0], [g.up + g.thick, 0.6], [g.up + g.thick, g1 + m + 1.1], [g.up + 0.2, g1 + m + 1.1], [g.up - m, g1 + m + 0.2], [g.up - m, g1 + m], [g.up, g1], [g.up, -0.3]].map(([y, h]) => [y!, COVER + h!]), x, g.w));
  const low = AXIS + g.up - g.gap;
  const deep = y1 - g.lip;
  const pockets = hold.map((x) => side([[y1 + 1, low], [deep, low], [deep, low - m - 0.2], [deep - 2.6, low - m - 0.2], [deep - 2.6, low + g.thick + 1.7], [y1 + 1, low + g.thick + 1.7]], x, g.w + 0.7));
  const pages = k.join(...sheets).sub(...steps, ...slots, ...pockets);

  // The edges of the paper once more on the inside of the spine, so no gap shows beside it.
  const ends = Array.from({ length: Math.ceil(L / SHEET) }, (_, i) => k.rect(H + 2, SHEET / 2, 0, 0, COVER - AXIS + (i + 0.75) * SHEET));
  const bed = k.rect(H - 2 * EDGE, L - 2 * NEAR, 0, 0, L / 2);
  const paper = k.prism(bed.sub(k.union(...ends).sub(k.rect(H - 2 * EDGE - 2 * GROOVE, L * 2))), COVER, face - 0.45)
    .sub(...hold.map((x) => k.prism(k.rect(g.w + 1.6, 4.2, 0, x, g.up + 0.5), COVER, 9)))
    .add(...hooks);

  const spine = board(p.spine.move(0, L / 2)).add(joint.turning, across(joint.turning));
  const drawnSpine = drawOutside(k, spine, art.spine.flipX().move(0, L / 2));
  const front = board(back0.flipY().move(0, L)).add(across(joint.fixed));
  // As read, right is away from the spine and up is along it; on the plate one looks at it from below.
  const drawnFront = drawOutside(k, front, art.cover.flipX().turn(-90).move(0, L + NEAR + W / 2));
  const print = k.prism(k.oneColour ? art.words : p.page.sub(art.words), COVER - PRINT, PRINT + 0.4);

  const middle = (AXIS - NEAR - W) / 2;
  const pose: Book['pose'] = (part, lid, turned) => {
    const fold = part === 'back' ? 0 : part === 'spine' ? 90 : 180 - lid;
    // The far hinge stands over the near one once the spine is up.
    const about: V3 = part === 'front' ? [0, L, AXIS] : [0, 0, AXIS];
    const to: V3 = part === 'front' ? [0, 0, AXIS + L] : about;
    const [c, d] = [Math.cos((turned * Math.PI) / 180), Math.sin((turned * Math.PI) / 180)];
    const off = to[1] - middle;
    return { turn: [fold, 0, turned], about, move: [-off * d - about[0], middle + off * c - about[1], to[2] - about[2]] };
  };
  return {
    back: board(back0).add(joint.fixed), pages,
    spine: drawnSpine.solid.sub(paper), spineInk: drawnSpine.ink, paper,
    front: drawnFront.solid.sub(print).add(...tongues), frontInk: drawnFront.ink, first: k.oneColour ? null : print.below(COVER),
    pose, open: 90 + LEAN, middle,
    inside: (dx, turned) => ({ turn: [0, 0, turned], about: [dx, middle, 0], move: [-dx, 0, COVER] }),
  };
}
