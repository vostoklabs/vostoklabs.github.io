/*
  The print estimate, pinned to its model.

    pnpm --filter @vostok/export check

  These pin the arithmetic of the model in src/estimate.ts, not a slicer's answer: the model is
  uncalibrated, and calibrating it changes its constants, and with them the numbers below.
*/
import { estimatePrint, formatEstimate, type EstimatePart, type EstimateOptions, type PrintEstimate } from '../src/index';
import { BAMBU_BASE, BAMBU_FILAMENT } from '../src/bambuProfile.generated';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean) => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
};
const close = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
const pair = (a: [number, number], b: [number, number]) => close(a[0], b[0]) && close(a[1], b[1]);

const part = (colour: string, volume: number, zMin: number, zMax: number, plate?: number): EstimatePart => ({ colour, volume, zMin, zMax, plate });

/* ------------------------------------------------------------------ the defaults */

// The defaults are the file's own: the layer, the filament and the tower the 3MF's profile carries.
const first = (v: unknown) => Number(Array.isArray(v) ? v[0] : v);
check('profile: 0.2 mm layers', first(BAMBU_BASE.layer_height) === 0.2);
check('profile: PLA at 1.26 g/cm³', first(BAMBU_FILAMENT.filament_density) === 1.26);
check('profile: a 35 mm prime tower', first(BAMBU_BASE.prime_tower_width) === 35);
check('profile: 45 mm³ primed per change', first(BAMBU_FILAMENT.filament_prime_volume) + first(BAMBU_FILAMENT.filament_minimal_purge_on_wipe_tower) === 45);

const G = 1.26 / 1000; // g per mm³
const PURGE: [number, number] = [(110 * 0.8 + 45) * G, (300 * 0.8 + 45) * G];
const TOWER_LAYER = 35 * 35 * 0.2 * 0.3 * G;

{
  const parts = [part('red', 1200, 0, 2), part('white', 600, 0, 2)];
  const explicit: EstimateOptions = { layer: 0.2, density: 1.26, flushMultiplier: 0.8, primeTowerWidth: 35, swapSeconds: [45, 90] };
  check('defaults: the same as giving them', JSON.stringify(estimatePrint(parts)) === JSON.stringify(estimatePrint(parts, explicit)));
}

/* ------------------------------------------------------------------ grams */

{
  const e = estimatePrint([part('red', 15000, 0, 82)], { density: 1.24 });
  check('grams: volume × density', close(e.grams, 18.6) && close(e.byColour[0]!.grams, 18.6));
}
{
  const e = estimatePrint([part('#FF0000', 1000, 0, 10), part('#FF0000', 500, 2, 6), part('#00FF00', 250, 0, 4)]);
  check(
    'grams: equal colour strings are one colour, in the order first seen',
    JSON.stringify(e.byColour.map((c) => c.colour)) === '["#FF0000","#00FF00"]' && close(e.byColour[0]!.grams, 1500 * G) && close(e.byColour[1]!.grams, 250 * G),
  );
  check('grams: the parts, the purge midpoint and the tower', close(e.grams, 1750 * G + (e.purge[0] + e.purge[1]) / 2 + e.tower));
}

/* ------------------------------------------------------------------ colour changes */

{
  const e = estimatePrint([part('red', 1000, 0, 10), part('red', 500, 2, 6)]);
  check('one colour: no changes', pair(e.changes, [0, 0]));
  check('one colour: no purge', pair(e.purge, [0, 0]));
  check('one colour: no tower', e.tower === 0);
  check('one colour: the parts are all the grams', close(e.grams, 1500 * G));
}
{
  // 7.4 mm of 0.2 mm layers is 37 layers.
  const e = estimatePrint([part('red', 1000, 0, 7.4), part('white', 500, 0, 7.4)]);
  check('two colours over 37 layers: 37 changes at best, 74 at worst', pair(e.changes, [37, 74]));
  check('two colours over 37 layers: purge per change, best with best', pair(e.purge, [37 * PURGE[0], 74 * PURGE[1]]));
  check('two colours over 37 layers: a tower 37 layers tall', close(e.tower, 37 * TOWER_LAYER));
}
{
  // Letters inside a body: the layers from 36 to 43.5 mm hold both, 37 of them; the tower stops at
  // the last of them, not at the top of the body.
  const e = estimatePrint([part('red', 15000, 0, 82), part('white', 600, 36, 43.5)]);
  check('a colour inside another: 37 changes at best, 74 at worst', pair(e.changes, [37, 74]));
  check('a colour inside another: the tower stops at the last change, 217 layers', close(e.tower, 217 * TOWER_LAYER));
}
{
  const all = estimatePrint([part('red', 1, 0, 4), part('white', 1, 0, 4), part('gold', 1, 0, 4)]);
  check('three colours over 20 layers: 2 changes a layer at best, 4 at worst', pair(all.changes, [40, 80]));
  // 0-2 mm red alone (10 layers), 2-3 mm red and white (5), 3-4 mm all three (5).
  const steps = estimatePrint([part('red', 1, 0, 4), part('white', 1, 2, 4), part('gold', 1, 3, 4)]);
  check('three colours, starting at different heights', pair(steps.changes, [5 * 1 + 5 * 2, 5 * 2 + 5 * 4]));
}
{
  // A part stacked on another: one change at the layer where the colour switches, on the tower.
  const e = estimatePrint([part('red', 1, 0, 2), part('white', 1, 2, 4)]);
  check('stacked colours: one change', pair(e.changes, [1, 1]));
  check('stacked colours: a tower up to the change, 11 layers', close(e.tower, 11 * TOWER_LAYER));
}

/* ------------------------------------------------------------------ plates */

{
  const e = estimatePrint([part('red', 1000, 0, 2, 1), part('gold', 500, 0, 2, 2)]);
  check('two plates: one change, where plate 2 starts on another colour', pair(e.changes, [1, 1]));
  check('two plates: that change needs no tower', e.tower === 0);
  check('two plates: counted', e.plates === 2);
  check('two plates: in plate order, whatever the order of the parts', JSON.stringify(estimatePrint([part('gold', 500, 0, 2, 2), part('red', 1000, 0, 2, 1)]).changes) === '[1,1]');
  check('two plates of one colour: no change', pair(estimatePrint([part('red', 1, 0, 2, 1), part('red', 1, 0, 2, 2)]).changes, [0, 0]));
}
{
  // Plate 2 starts on red, where plate 1 ended, and holds two colours: a tower on plate 2 only.
  const e = estimatePrint([part('red', 1, 0, 6, 1), part('red', 1, 0, 2, 2), part('gold', 1, 0, 2, 2)]);
  check('two plates, the second in two colours: its changes only', pair(e.changes, [10, 20]));
  check('two plates, the second in two colours: its tower only', close(e.tower, 10 * TOWER_LAYER));
}
check('no parts: nothing', JSON.stringify(estimatePrint([])) === JSON.stringify({ grams: 0, byColour: [], purge: [0, 0], tower: 0, changes: [0, 0], seconds: [0, 0], plates: 0 }));

/* ------------------------------------------------------------------ time */

{
  // 1200 mm³ at 12 mm³/s, plus 2 s for each of 10 layers.
  check('time: one colour, from the volume', pair(estimatePrint([part('red', 1200, 0, 2)]).seconds, [120, 120]));
  // 1800 mm³ over 10 layers is 170 s; a tower of 10 layers 30 s; 10 or 20 changes at 45 or 90 s.
  const e = estimatePrint([part('red', 1200, 0, 2), part('white', 600, 0, 2)]);
  check('time: two colours, the changes low with low and high with high', pair(e.seconds, [170 + 30 + 10 * 45, 170 + 30 + 20 * 90]));
  const slow = estimatePrint([part('red', 1200, 0, 2), part('white', 600, 0, 2)], { swapSeconds: [60, 120] });
  check('time: swapSeconds', pair(slow.seconds, [170 + 30 + 10 * 60, 170 + 30 + 20 * 120]));
}
{
  const calls: [number, number][] = [];
  const e = estimatePrint([part('red', 1, 0, 1, 1), part('gold', 1, 0, 0.4, 2)], {
    layerSeconds: (plate, z) => {
      calls.push([plate, z]);
      return 10;
    },
  });
  const want: [number, number][] = [[1, 0.1], [1, 0.3], [1, 0.5], [1, 0.7], [1, 0.9], [2, 0.1], [2, 0.3]];
  check('layerSeconds: once per printed layer, with its plate and mid-height', calls.length === want.length && calls.every((c, i) => c[0] === want[i]![0] && close(c[1], want[i]![1])));
  check('layerSeconds: replaces the default', pair(e.seconds, [70 + 45, 70 + 90]));
}

/* ------------------------------------------------------------------ the line */

const est = (grams: number, seconds: [number, number], changes: [number, number]): PrintEstimate => ({
  grams, byColour: [], purge: [0, 0], tower: 0, changes, seconds, plates: 1,
});
const LINES: [PrintEstimate, string][] = [
  [est(41.4, [10000, 12800], [37, 74]), 'About 41 g · 3 h 10 min · 37 colour changes'],
  [est(12.2, [2400, 3000], [0, 0]), 'About 12 g · 45 min'],
  [est(8.6, [3000, 3200], [1, 2]), 'About 9 g · 52 min · 1 colour change'],
  [est(100, [7180, 7220], [2, 4]), 'About 100 g · 2 h · 2 colour changes'],
  [est(0.3, [20, 30], [0, 0]), 'About 1 g · 1 min'],
];
for (const [e, want] of LINES) {
  const got = formatEstimate(e);
  check(`formatEstimate: "${want}"${got === want ? '' : `, got "${got}"`}`, got === want);
}

/* ------------------------------------------------------------------ a worked example */

{
  // A 15 cm³ red body 82 mm tall, 0.6 cm³ of white letters from 36 to 43.5 mm, and a 2 cm³ gold
  // part 10 mm tall alone on plate 2.
  const e = estimatePrint(
    [part('red', 15000, 0, 82), part('white', 600, 36, 43.5), part('gold', 2000, 0, 10, 2)],
    { swapSeconds: [45, 90] },
  );
  check('worked example: 37 changes inside plate 1, one onto plate 2', pair(e.changes, [38, 75]));
  console.log(`  worked example: ${formatEstimate(e)}`);
  console.log(`  ${JSON.stringify(e, (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v))}`);
}

/* ------------------------------------------------------------------ report */

console.log(`\nestimate: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
