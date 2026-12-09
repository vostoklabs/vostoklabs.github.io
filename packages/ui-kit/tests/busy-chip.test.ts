/*
  busyChip(): where it floats and how long it waits, in the stand-in document (support/mini-dom.ts),
  with the kit's stylesheets cascaded onto it (support/cascade.ts).

  By default it floats at the stage's top centre and waits for nothing, as every chip so far has.
  `place: 'middle'` puts it over the middle of the stage, out of the pointer's way; `delay: 'wait'`
  takes the motion layer's wait tier.

    pnpm --filter @vostok/ui-kit test
*/
import './support/install-mini-dom';
import type { MiniElement } from './support/mini-dom';
import { kitRules, cssValue } from './support/cascade';
import { busyChip } from '../src/components/busy-chip';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` (${detail})`}`);
};
const rules = kitRules();
const v = (e: unknown, prop: string) => cssValue(e as MiniElement, prop, rules, 1440);

const plain = busyChip();
check('default class unchanged', plain.className === 'vl-busy', plain.className);
check('default: no wait', !plain.style.animationDelay);
check('default: hidden until shown', plain.hidden === true);
check('default floats at the top', v(plain, 'top') === '14px', String(v(plain, 'top')));
check('default takes the pointer as before', !v(plain, 'pointer-events') || v(plain, 'pointer-events') === 'auto', String(v(plain, 'pointer-events')));
plain.show('Building…');
check('show() shows it with its words', plain.hidden === false && plain.textContent?.includes('Building…') === true);
plain.hide();
check('hide() hides it', plain.hidden === true);

const ms = busyChip({ delay: 180 });
check('a delay in ms is kept as it was', ms.style.animationDelay === '180ms' && ms.style.animationFillMode === 'both', ms.style.animationDelay);

const middle = busyChip({ place: 'middle', delay: 'wait' });
check('middle: its own class', middle.className === 'vl-busy vl-busy--middle', middle.className);
check('wait: the wait tier', middle.style.animationDelay === 'var(--dur-wait)' && middle.style.animationFillMode === 'both', middle.style.animationDelay);
check('middle: over the middle of the stage', v(middle, 'top') === '50%', String(v(middle, 'top')));
check('middle: never takes the pointer', v(middle, 'pointer-events') === 'none', String(v(middle, 'pointer-events')));
check('middle: its own entrance', String(v(middle, 'animation-name')).includes('vl-busy-in-middle'), String(v(middle, 'animation-name')));

// The wait tier exists, so `var(--dur-wait)` resolves.
const root = rules.find((r) => r.selectors.includes(':root') && r.decls.some((d) => d.prop === '--dur-wait'));
check('the motion layer has a wait tier', !!root);

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
