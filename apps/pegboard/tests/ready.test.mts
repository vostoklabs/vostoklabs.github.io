// Every ready-made of every accessory, as a press makes it: one sound part that fits a 256 mm plate, and
// what it holds drawn clear of it. And Popular: every one of its tiles is a real ready-made.
import { ACCESSORIES, POPULAR_READY, accessoryById } from '../src/accessories/index';
import { DEFAULT_SETTINGS } from '../src/state';
import { buildAny } from '../src/geometry/index';
import { check, checkHeap, checkPart, done, solidOf, wasm } from './support.mts';

const SHARED = { bodyColor: DEFAULT_SETTINGS.bodyColor, fit: DEFAULT_SETTINGS.fit, boardThickness: DEFAULT_SETTINGS.boardThickness };
const HELD = ['round', 'cables', 'tools', 'drivers', 'tape'];
/** Ready-mades that hold something too fussy to draw. */
const UNDRAWN = ['tools calipers', 'tools controller'];

for (const a of ACCESSORIES) {
  for (const r of a.ready) {
    const name = `${a.id} ${r.id}`;
    const s = { ...a.defaults, ...r.settings };
    check(JSON.stringify(a.coerce(JSON.parse(JSON.stringify(a.toFile ? a.toFile(s) : s)))) === JSON.stringify(a.coerce(a.toFile ? a.toFile(s) : s)), `${name}: comes back from a file`);
    // The app's builds bury no voids now (the mark goes on the file at export), so the seed is the test's.
    const built = buildAny(wasm, { ...a.spec(s, SHARED, false), seed: 'test-seed' } as never);
    // A hook lies on its side to print, so its mounts are not behind its back.
    if (a.id !== 'hook') checkPart(built, name);
    const part = solidOf(built.parts[0]!), b = part.boundingBox();
    check([0, 1].every((i) => b.max[i] - b.min[i] <= 244) && b.max[2] - b.min[2] <= 250, `${name}: fits a 256 mm plate`);
    if (HELD.includes(a.id)) check(UNDRAWN.includes(name) ? !built.item : built.item?.length === 1, `${name}: what it holds is drawn`);
    // Resting on it is a sliver shared between two faceted rounds; running into it is far more.
    for (const m of built.item ?? []) {
      const held = solidOf(m), clash = part.intersect(held);
      check(held.status() === 'NoError' && clash.volume() < 25, `${name}: what it holds is clear of it (${clash.volume().toFixed(3)} mm3)`);
      [held, clash].forEach((x) => x.delete());
    }
    part.delete();
  }
}
for (const id of HELD) checkHeap((i) => { const a = accessoryById(id as never), r = a.ready[i % a.ready.length]!; return buildAny(wasm, a.spec({ ...a.defaults, ...r.settings }, SHARED, false)); }, `${id}: heap`);

check(POPULAR_READY.length === 12 && new Set(POPULAR_READY.map((p) => `${p.accessory}/${p.ready}`)).size === 12, 'Popular: twelve, each once');
check(POPULAR_READY.every((p) => accessoryById(p.accessory).id === p.accessory && accessoryById(p.accessory).ready.some((r) => r.id === p.ready)), 'Popular: every one is a ready-made');
done('ready');
