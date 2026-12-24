/*
  A rebuild frees everything it makes, and every starter preset names things that exist.

  manifold's objects live in its WASM heap, which only grows: an object a rebuild forgets to free
  stays for the life of the page, and dragging a slider rebuilds hundreds of times. Each kind of
  set below runs twice to warm up and then five times more, and the heap's bytes in use, counted
  chunk by chunk (packages/laser/tests/heap-probe.mjs), must not move.

  Run: pnpm --filter keychain-carabiner test
*/
import { createHash } from 'node:crypto';
import Module from 'manifold-3d';
import { iconById } from '@vostok/fonts/icons';
import { captureHeaps, heapInUse } from '../../../packages/laser/tests/heap-probe.mjs';
import { buildSet } from '../src/geometry/buildSet';
import { PRESETS } from '../src/presets';
import { BUILTIN_SHAPES } from '../src/shapes/builtin';
import { DEFAULT_SETTINGS, SHAPE_ICON_PREFIX, type SetSettings } from '../src/state';

// Before manifold loads: the meter finds its heap as the module is made.
const heaps = captureHeaps();
const wasm: any = await (Module as any)();
wasm.setup();
const heap = heaps[heaps.length - 1];

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  -  ${detail}` : ''}`);
};

const shape = (id: string) => {
  const s = BUILTIN_SHAPES.find((x) => x.id === id);
  if (!s) throw new Error(`no shape ${id}`);
  return { ring: s.ring, gate: s.gate, eye: s.eye, top: s.top };
};
/** A drawn symbol with a counter and a separate dot, so the font stays out of a node test. */
const GLYPH = [
  [[0, 0], [60, 0], [60, 70], [0, 70]],
  [[20, 20], [20, 50], [40, 50], [40, 20]],
  [[20, 80], [40, 80], [40, 100], [20, 100]],
];
const set = (over: Partial<SetSettings>) => () => {
  const s = { ...DEFAULT_SETTINGS, ...over };
  return buildSet(wasm, {
    ...s,
    hookGeom: shape(s.hookShape),
    linkGeom: shape(s.linkShape),
    charmGeom: shape(s.charmShape),
    iconContours: s.icon ? GLYPH : [],
    charmIconContours: s.charmIcon ? GLYPH : [],
    plate: [256, 256],
  } as never);
};

const charm = { charm: true, charmIcon: 'favorite' } as const;
const KINDS: [string, Partial<SetSettings>][] = [
  ['the opening set', {}],
  ['round edges', { edge: 'round' }],
  ['a plain loop', { attach: 'loop' }],
  ['no loop, a heart hook', { attach: 'none', hookShape: 'heart' }],
  ['a raised symbol, turned', { iconRaise: 2, iconRotate: 30 }],
  ['a charm with the symbol cut through', { ...charm, charmIconStyle: 'cut' }],
  ['a charm with the symbol engraved', { ...charm, charmIconStyle: 'engrave' }],
  ['a charm with the symbol raised', { ...charm, charmIconStyle: 'raise' }],
  ['a charm frame on a star', { charm: true, charmFill: 'frame', charmShape: 'star' }],
  ['a charm on the swivel, engraved', { ...charm, charmMount: 'swivel', charmIconStyle: 'engrave' }],
  ['a charm on the swivel, raised', { ...charm, charmMount: 'swivel', charmIconStyle: 'raise' }],
  ['star links', { linkShape: 'star', linkCount: 2, linkSize: 24, linkBar: 2.4 }],
  ['star links too small to be rings', { linkShape: 'star', linkCount: 2 }],
  ['a bar that swallows the hook', { hookBar: 6, hookSize: 25, linkBar: 5, linkSize: 10 }],
  ['print in place', { mode: 'pip' }],
  ['print in place from a plain loop', { mode: 'pip', attach: 'loop' }],
  ['print in place, the chain apart', { mode: 'pip', pipAttached: false }],
];

for (const [name, over] of KINDS) {
  const run = set(over);
  const { parts, marks } = run();
  run();
  const before = heapInUse(heap);
  for (let i = 0; i < 5; i++) run();
  const left = (heapInUse(heap) - before) / 5;
  check(`${name} leaves nothing behind`, left === 0 && parts.length > 0, `${left} bytes a rebuild`);
  // CARABINER_HASHES=1 prints what was built, to compare two versions of the geometry.
  if (process.env.CARABINER_HASHES) {
    const h = createHash('sha256');
    for (const p of parts) h.update(p.name).update(new Uint8Array(p.positions.buffer)).update(new Uint8Array(p.indices.buffer));
    console.log(`HASH  ${name}  ${h.digest('hex').slice(0, 16)}  marks ${marks}`);
  }
}

for (const preset of PRESETS) {
  const s = { ...DEFAULT_SETTINGS, ...preset.patch };
  for (const id of [s.icon, s.charmIcon]) {
    const known = !id || (id.startsWith(SHAPE_ICON_PREFIX)
      ? BUILTIN_SHAPES.some((x) => x.id === id.slice(SHAPE_ICON_PREFIX.length))
      : Boolean(iconById(id)));
    check(`${preset.name}: symbol "${id}" exists`, known);
  }
  for (const id of [preset.icon, s.hookShape, s.linkShape, s.charmShape]) {
    check(`${preset.name}: shape "${id}" exists`, BUILTIN_SHAPES.some((x) => x.id === id));
  }
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
