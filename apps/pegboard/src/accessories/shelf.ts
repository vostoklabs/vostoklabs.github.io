// The Shelf: tall or flat, how wide and deep, its border, and solid or holes.
import { hangOptionsFor } from '@vostok/pegboard/solids';
import { SHELF_FLAT_MIN_WIDTH, SHELF_FLOOR, SHELF_THINGS, hexFits, shelfBack, type ShelfBack, type ShelfBorder, type ShelfHoles, type ShelfSpec, type ShelfThing } from '../geometry/shelf';
import { FILL, INK, url } from '../pictures';
import { MARK_SEED, REACH_BEHIND, coerceFields, controlsFor, defineAccessory, mm, rgb, sizeWords, HANGING, hangingSpec, type Hanging } from './common';

export interface ShelfSettings extends Hanging {
  back: ShelfBack;
  width: number;
  depth: number;
  border: ShelfBorder;
  holes: ShelfHoles;
  /** What is drawn standing on it: which ready-made it is. */
  thing: ShelfThing;
}
const DEFAULTS: ShelfSettings = { back: 'flat', width: 80, depth: 60, border: 'all', holes: 'solid', thing: 'none', hang: 'hooks', ...HANGING };

const BACKS: { value: ShelfBack; label: string }[] = [
  { value: 'tall', label: 'Tall' },
  { value: 'flat', label: 'Flat' },
];
const BORDERS: { value: ShelfBorder; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'front', label: 'Front' },
  { value: 'all', label: 'All round' },
  { value: 'gap', label: 'Front with cable gap' },
];
const HOLES: { value: ShelfHoles; label: string }[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'hex', label: 'Hex' },
];

// The shelf from the side against the board: a wall up the board with hooks at its top and foot, or a
// strip just a hook tall, hooked in level with the floor.
const HOOK_LINE = `fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"`;
const SIDE_BOARD = `<rect x="9" y="4" width="4" height="36" rx="1" fill="${INK}" fill-opacity=".55"/>`;
function backPicture(b: ShelfBack): string {
  const hook = (y: number) => `<path d="M15 ${y}H6V${y + 5}" ${HOOK_LINE}/>`;
  if (b === 'flat') return url(64, 44, `${SIDE_BOARD}<path d="M14 31.5V38H48V35.6H16.4V31.5Z" ${FILL}/>${hook(32.5)}`);
  return url(64, 44, `${SIDE_BOARD}<path d="M14 8V38H48V35.6H16.4V8Z" ${FILL}/>${hook(10)}${hook(32.5)}`);
}

// The shelf from above, its front edge at the foot of the picture.
const PLATE = `<rect x="10" y="7" width="44" height="30" rx="3" ${FILL}/>`;
const THICK = `fill="none" stroke="${INK}" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"`;
const BORDER_LINES: Record<ShelfBorder, string> = {
  none: '',
  front: `<path d="M10 34H54" ${THICK}/>`,
  all: `<rect x="10" y="7" width="44" height="30" rx="3" ${THICK}/>`,
  gap: `<path d="M10 34H26M38 34H54" ${THICK}/>`,
};
const borderPicture = (b: ShelfBorder) => url(64, 44, PLATE + BORDER_LINES[b]);
function holesPicture(h: ShelfHoles): string {
  if (h === 'solid') return url(64, 44, PLATE);
  const at = [[19, 16], [23.5, 28], [28, 16], [32.5, 28], [37, 16], [41.5, 28], [46, 16]];
  return url(64, 44, PLATE + at.map(([x, y]) => `<path transform="translate(${x} ${y})" d="M-3 0l1.5-2.6h3L3 0l-1.5 2.6h-3z" fill="${INK}"/>`).join(''));
}

const flat = (s: ShelfSettings) => s.back === 'flat';

export const shelf = defineAccessory<ShelfSettings>({
  id: 'shelf', name: 'Shelf', word: 'shelf', group: 'Basics', file: 'pegboard-shelf.3mf',
  defaults: DEFAULTS,
  coerce: (raw) => coerceFields(raw, DEFAULTS, { back: BACKS.map((b) => b.value), border: BORDERS.map((b) => b.value), holes: HOLES.map((h) => h.value), thing: SHELF_THINGS }),
  spec: (s, shared, board = true): ShelfSpec => ({
    kind: 'shelf', back: s.back, width: s.width, depth: s.depth, border: s.border, holes: s.holes, thing: s.thing, ...hangingSpec(s),
    fit: shared.fit, boardThickness: shared.boardThickness, color: rgb(shared.bodyColor), seed: MARK_SEED, board,
  }),
  controls(host) {
    // A shelf too shallow for a row of holes has no Holes to choose: every change re-reads which rows apply.
    const c = controlsFor({ ...host, syncHang: host.resync });
    return {
      // A new back starts with the engine's hooks: spots picked up a tall wall are not on a flat strip.
      back: c.tiles('back', {
        label: 'Back', help: 'Flat hangs on one row of hooks, level with the shelf: for light things.',
        options: BACKS.map((b) => ({ ...b, image: backPicture(b.value) })),
        after: () => { Object.assign(host.state(), { ...HANGING }); host.resync(); },
      }),
      width: c.slider('width', { label: 'Width', min: 40, max: 320, step: 40, unit: 'mm' }),
      depth: c.slider('depth', { label: 'Depth', min: 20, max: 200, step: 1, unit: 'mm' }),
      border: c.tiles('border', { label: 'Border', options: BORDERS.map((b) => ({ ...b, image: borderPicture(b.value) })) }),
      holes: c.tiles('holes', { label: 'Holes', options: HOLES.map((h) => ({ ...h, image: holesPicture(h.value) })) }),
    };
  },
  rail: { shape: ['back', 'border', 'holes'], size: ['width', 'depth'] },
  ready: [
    { id: 'plain', name: 'Plain shelf', settings: { back: 'flat', width: 80, depth: 60, border: 'all', holes: 'solid', thing: 'none' } },
    { id: 'deep', name: 'Deep shelf', settings: { back: 'tall', width: 160, depth: 100, border: 'all', holes: 'hex', thing: 'none' } },
    { id: 'phone', name: 'Phone', settings: { back: 'flat', width: 80, depth: 20, border: 'gap', thing: 'phone' } },
    { id: 'tablet', name: 'Tablet', settings: { back: 'flat', width: 200, depth: 20, border: 'gap', thing: 'tablet' } },
  ],
  readyHeading: 'Ready-made shelves',
  hangOptions: (s) => hangOptionsFor(s.width, shelfBack(s), flat(s) ? 'hooks' : s.hang),
  // A flat back's one row is counted across, not picked: the Hook's steppers.
  pickable: (s) => !flat(s),
  hooksOnly: flat,
  bounds(controls, s, room) {
    const slide = (key: string) => controls[key] as unknown as { setBounds(lo: number, hi: number): void };
    const narrowest = flat(s) ? SHELF_FLAT_MIN_WIDTH : 40;
    slide('width').setBounds(narrowest, Math.max(narrowest, Math.floor(room.w / 40) * 40));
    slide('depth').setBounds(20, Math.max(20, Math.min(200, Math.floor(room.d - REACH_BEHIND))));
  },
  refine(controls, s) {
    controls.holes!.hidden = !hexFits(s.depth);
  },
  headline: (b) => `${mm(b.s.width)} × ${mm(b.s.depth)} mm`,
  arrows(b) {
    const { width, depth } = b.s as ShelfSettings;
    return {
      min: [-width / 2, -depth, 0],
      max: [width / 2, 0, SHELF_FLOOR],
      labels: { x: `Width ${sizeWords(width)}`, y: `Depth ${sizeWords(depth)}` },
    };
  },
  sizes: { x: { key: 'width', name: 'Width' }, y: { key: 'depth', name: 'Depth' } },
});
