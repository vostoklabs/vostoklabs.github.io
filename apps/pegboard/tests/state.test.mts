// The settings' one path in and out: a project file round trip, bad input made good, the ready-made
// bins fitting their own boxes, and the controls map in the order a settings sync needs.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { minBox, solve } from '@vostok/layout';
import { FILAMENTS } from '../../../packages/ui-kit/src/components/filament';
import { DEFAULT_HOOK, DEFAULT_SETTINGS, HOOK_REACH, READY_BINS, READY_HOOKS, WALL_PRESETS, accessoryOf, coerceHook, coerceSettings, dividerOf, toFile, type BinSettings } from '../src/state';
import { ACCESSORIES, GROUPS, freshStates, fromProject, toProject } from '../src/accessories/index';
import { insideOf, lineWall, rulesOf } from '../src/geometry/build';

let failures = 0;
let checks = 0;
function check(ok: boolean, what: string) {
  checks++;
  if (!ok) {
    failures++;
    console.error('FAIL', what);
  }
}
const shape = (s: BinSettings) => JSON.stringify(solve(s.layout, insideOf(s.width, s.depth, dividerOf(s)), rulesOf(dividerOf(s))));

// A project file round trip keeps every setting, the layout by its sections.
for (const r of READY_BINS) {
  const s: BinSettings = { ...DEFAULT_SETTINGS, ...r.settings, bodyColor: '#8e44ad', hang: 'hooks', hangCount: { across: 2, rows: 1 }, fit: 'loose', walls: 'custom', wallCustom: 1.05, measure: 'inside' };
  const back = coerceSettings(JSON.parse(JSON.stringify(toFile(s))));
  const { layout: _a, ...rest } = s;
  const { layout: _b, ...restBack } = back;
  check(JSON.stringify(rest) === JSON.stringify(restBack) && shape(s) === shape(back), `${r.name}: a saved project loads back the same`);
}

// Bad input becomes the defaults, setting by setting.
const junk = coerceSettings({ width: 'wide', depth: NaN, height: 70, bodyColor: 'orange', layout: { v: 1, root: ['x', [1, 1], [1, 1]] }, lean: 7, extra: 1 });
check(junk.width === DEFAULT_SETTINGS.width && junk.depth === DEFAULT_SETTINGS.depth && junk.height === 70, 'wrong types fall back, right ones stay');
check(junk.bodyColor === DEFAULT_SETTINGS.bodyColor, 'a colour that is not a hex falls back');
check(junk.layout.root.kind === 'leaf', 'a malformed layout is one section');
check(!('extra' in junk), 'unknown keys are dropped');
check(junk.hangCount === null, 'no count is Auto');
for (const bad of [{ across: 0, rows: 2 }, { across: 'two', rows: 1 }, { across: 2 }, 3, 'auto'])
  check(coerceSettings({ hangCount: bad }).hangCount === null, `a count that is not two whole numbers is Auto: ${JSON.stringify(bad)}`);
check(JSON.stringify(coerceSettings({ hangCount: { across: 2.4, rows: 3 } }).hangCount) === '{"across":2,"rows":3}', 'a count is whole');
check(coerceSettings(null).width === DEFAULT_SETTINGS.width && coerceSettings('x').layout.root.kind === 'leaf', 'no object at all gives the defaults');
// Print with supports: on until switched off, kept in a project, and on again for anything that is not a yes or a no.
check(DEFAULT_SETTINGS.supports === true && coerceSettings({}).supports === true, 'supports are on by default, and in a project from before the setting');
check(coerceSettings(JSON.parse(JSON.stringify(toFile({ ...DEFAULT_SETTINGS, supports: false })))).supports === false, 'supports switched off come back off from a project');
for (const bad of ['no', 0, null]) check(coerceSettings({ supports: bad }).supports === true, `supports that are not a yes or a no are on: ${JSON.stringify(bad)}`);
check(fromProject(JSON.parse(JSON.stringify(toProject('shelf', { ...freshStates(), bin: { ...DEFAULT_SETTINGS, supports: false } })))).states.bin.supports === false, 'supports off survive a whole project, whatever is on the stage');

// The default colour is one of the filament shelf's, so its swatch reads as chosen.
check(FILAMENTS.some(([, hex]) => hex === DEFAULT_SETTINGS.bodyColor) && FILAMENTS.find(([, hex]) => hex === DEFAULT_SETTINGS.bodyColor)![0] === 'Blue', `the default colour is the shelf's Blue (${DEFAULT_SETTINGS.bodyColor})`);

// Walls: three named thicknesses in nozzle lines, or Custom for any number; a thing that is neither
// is the default. Whether the sizes are the outside or the inside: a thing that is neither is the outside.
check(WALL_PRESETS.thin === lineWall(2) && WALL_PRESETS.standard === lineWall(3) && WALL_PRESETS.strong === lineWall(4), 'walls: Thin, Standard and Strong are 2, 3 and 4 lines');
check(dividerOf({ walls: 'thin', wallCustom: 2 }) === lineWall(2) && dividerOf({ walls: 'custom', wallCustom: 2.13 }) === 2.13, 'walls: a named thickness, or the Custom number');
check(coerceSettings({ walls: 'huge' }).walls === 'standard' && coerceSettings({ walls: 3 }).walls === 'standard', 'walls: a thing that is not one of the four falls back');
check(coerceSettings({ walls: 'custom', wallCustom: 1.11 }).wallCustom === 1.11 && coerceSettings({ wallCustom: 'thick' }).wallCustom === DEFAULT_SETTINGS.wallCustom, 'walls: a Custom number comes back, a wrong type does not');
check(coerceSettings({ measure: 'inside' }).measure === 'inside' && coerceSettings({ measure: 'middle' }).measure === 'outside' && coerceSettings({}).measure === 'outside', 'measure: inside comes back, anything else is the outside');

// What is being made: a whole project comes back with its accessory and every accessory's work.
{
  const states = freshStates();
  states.bin = { ...DEFAULT_SETTINGS, width: 91 };
  states.hook = { ...DEFAULT_HOOK, shape: 'double', reach: 77, hang: 'clips', hangCount: { across: 2, rows: 1 } };
  const saved = JSON.parse(JSON.stringify(toProject('hook', states)));
  const back = fromProject(saved);
  check(accessoryOf(saved) === 'hook' && back.id === 'hook' && back.states.hook.shape === 'double' && back.states.hook.reach === 77 && back.states.bin.width === 91, 'project: the accessory and every set of settings come back');
  check(back.states.hook.hang === 'clips' && JSON.stringify(back.states.hook.hangCount) === '{"across":2,"rows":1}', 'project: how the hook hangs comes back');
  check(accessoryOf({ width: 80 }) === 'bin' && accessoryOf(null) === 'bin' && accessoryOf({ accessory: 'drawer' }) === 'bin', 'project: a file from before, or anything else, is a bin');
  check(JSON.stringify(coerceHook(undefined)) === JSON.stringify(DEFAULT_HOOK) && coerceHook({ shape: 'spoon', reach: 'far' }).shape === DEFAULT_HOOK.shape && coerceHook({ shape: 'spoon', reach: 'far' }).reach === DEFAULT_HOOK.reach, 'project: a hook that is not one falls back');
  check(READY_HOOKS.every((h) => h.settings.reach >= HOOK_REACH.min && h.settings.reach <= HOOK_REACH.max), 'every ready-made hook is in reach of its slider');
  check(new Set(READY_HOOKS.map((h) => h.id)).size === READY_HOOKS.length, 'ready-made hooks each have their own id');
  check(coerceHook({ hang: 'welded' }).hang === 'hooks' && coerceHook({ hangCount: { across: 0, rows: 1 } }).hangCount === null, 'project: a hook hanging some other way falls back');
}

// Every accessory: its pieces in order, a project round trip, junk made good.
{
  check(new Set(ACCESSORIES.map((a) => a.id)).size === ACCESSORIES.length, 'registry: every accessory has its own id');
  check(new Set(ACCESSORIES.map((a) => a.file)).size === ACCESSORIES.length, 'registry: every accessory exports under its own name');
  check(ACCESSORIES.every((a) => (a.id === 'model' ? !a.group : GROUPS.includes(a.group!))), 'registry: every accessory is in a group, but for My model and its own stop');
  check(fromProject({ accessory: 'own' }).id === 'bin', 'registry: a project of an accessory that is gone is a Bin');
  for (const a of ACCESSORIES) {
    const raw = JSON.parse(JSON.stringify(a.toFile ? a.toFile(a.defaults) : a.defaults));
    const again = a.coerce(raw);
    const same = (x: unknown) => JSON.stringify(a.toFile ? a.toFile(x) : x);
    check(same(again) === same(a.defaults), `${a.id}: the defaults come back from a file`);
    check(same(a.coerce(null)) === same(a.defaults) && same(a.coerce('rubbish')) === same(a.defaults), `${a.id}: nothing at all gives the defaults`);
    check(a.coerce({ hang: 'welded', hangCount: 'lots' }).hangCount === null, `${a.id}: a wrong count is Auto`);
    check(new Set(a.ready.map((r) => r.id)).size === a.ready.length, `${a.id}: its ready-mades each have their own id`);
    const keys = Object.values(a.rail).flat();
    check(new Set(keys).size === keys.length, `${a.id}: no control on two stops`);
    check((a.ready.length === 0 || a.readyHeading.length > 0) && a.word.length > 0 && a.name.length > 0, `${a.id}: named`);
  }
}

// Every ready-made bin's sections fit its box, with every wall setting.
for (const r of READY_BINS) {
  for (const walls of [lineWall(2), lineWall(3), lineWall(4), lineWall(5), lineWall(6)]) {
    const m = minBox(r.settings.layout, rulesOf(walls));
    const inside = insideOf(r.settings.width, r.settings.depth, walls);
    check(m.w <= inside.w && m.d <= inside.d, `${r.name}: its sections fit at walls ${walls}`);
  }
}

// Invariant 8, the app's half: the layout is fitted to the box, so the box (and the walls that
// make its inside) must be synced first. syncControls walks the controls map in key order.
const bin = readFileSync(join(process.cwd(), 'src', 'accessories', 'bin.ts'), 'utf8');
const block = bin.slice(bin.indexOf('  controls = {'), bin.indexOf('\n  };', bin.indexOf('  controls = {')));
const keys = [...block.matchAll(/^    (\w+):/gm)].map((m) => m[1]!);
const at = (k: string) => keys.indexOf(k);
check(keys.length > 5 && at('layout') > 0, `the controls map was read: ${keys.join(', ')}`);
check(['measure', 'width', 'depth', 'height', 'walls', 'wallCustom'].every((k) => at(k) >= 0 && at(k) < at('layout')), `the size and the walls come before layout (${keys.join(', ')})`);
// The hook counts are clamped to what the box carries, so the accessory's own settings come first.
const main = readFileSync(join(process.cwd(), 'src', 'main.ts'), 'utf8');
const own = main.indexOf('syncControls(state(), controlsOf[a.id])'), hanging = main.indexOf('syncControls(state(), hanging)');
check(own > 0 && hanging > own, 'the accessory is synced before the hook counts that follow it');

if (failures) {
  console.error(`${failures} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`state: ${checks} checks passed`);
