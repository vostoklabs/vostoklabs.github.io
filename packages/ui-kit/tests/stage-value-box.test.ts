/*
  A size that can be pressed and typed where it is read: `dimensionLine({ onPress })` and
  `stageValueBox()`, in the stand-in document (support/mini-dom.ts).

    pnpm --filter @vostok/ui-kit test
*/
import './support/install-mini-dom';
import { miniDocument, type MiniElement } from './support/mini-dom';
import { kitRules, cssValue } from './support/cascade';
import { dimensionLine } from '../src/components/dimension-line';
import { stageValueBox } from '../src/components/stage';
import { el } from '../src/dom';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  —  ${detail}` : ''}`);
};

const host = el('div') as unknown as HTMLElement & MiniElement;
miniDocument.body.append(host as unknown as MiniElement);

type Key = 'Enter' | 'Escape' | 'a';
const press = (node: MiniElement, key: Key) => node.dispatchEvent({ type: 'keydown', key, preventDefault() {}, stopPropagation() {} } as never);
const inputOf = (root: HTMLElement) => (root as unknown as MiniElement).querySelector('input') as unknown as HTMLInputElement & MiniElement;
const type = (i: HTMLInputElement & MiniElement, text: string) => {
  i.value = text;
  i.dispatchEvent({ type: 'input' });
};

{
  const got: number[] = [];
  const box = stageValueBox({ host, at: [200, 100], label: 'Width', value: 80, unit: 'mm', onCommit: (v) => got.push(v) });
  const i = inputOf(box.root);
  const root = box.root as unknown as MiniElement;
  check('opens in the host, with the number in the slider\'s own box', root.parentElement === (host as unknown as MiniElement) && i.value === '80' && root.querySelector('.vl-val-fit') !== null);
  check('says what it changes, and the unit', root.textContent === 'Widthmm', root.textContent);
  check('the box is named by its label', !!i.getAttribute('aria-labelledby') && root.querySelector('.vl-stage-value__name')?.id === i.getAttribute('aria-labelledby'));
  check('takes the focus at once', miniDocument.activeElement === (i as unknown as MiniElement));
  check('placed through the CSSOM, never a style attribute', !root.hasAttribute('style') || root.getAttribute('style') === null, String(root.getAttribute('style')));
  type(i, '64');
  press(i, 'Enter');
  check('Enter commits what was typed, once', got.join() === '64', got.join());
  check('and takes the box away', root.parentElement === null);
}
{
  const got: number[] = [];
  const box = stageValueBox({ host, at: [10, 10], label: 'Depth', value: 60, onCommit: (v) => got.push(v) });
  const i = inputOf(box.root);
  type(i, '75');
  press(i, 'Escape');
  check('Escape leaves it as it was', got.length === 0 && (box.root as unknown as MiniElement).parentElement === null);
  i.dispatchEvent({ type: 'blur' });
  check('nothing commits after it has gone', got.length === 0);
}
{
  const got: number[] = [];
  const box = stageValueBox({ host, at: [10, 10], label: 'Height', value: 60, unit: 'mm', onCommit: (v) => got.push(v) });
  const i = inputOf(box.root);
  type(i, '42 mm');
  i.dispatchEvent({ type: 'blur' });
  check('pressing elsewhere commits, the number read past its unit', got.join() === '42', got.join());
}
for (const [what, text] of [['words', 'tall'], ['nothing', ''], ['the same number', '60']] as const) {
  const got: number[] = [];
  const box = stageValueBox({ host, at: [10, 10], label: 'Height', value: 60, onCommit: (v) => got.push(v) });
  const i = inputOf(box.root);
  type(i, text);
  press(i, 'Enter');
  check(`${what}: no commit`, got.length === 0);
}
{
  const got: number[] = [];
  const first = stageValueBox({ host, at: [10, 10], label: 'A', value: 1, onCommit: (v) => got.push(v) });
  type(inputOf(first.root), '2');
  const second = stageValueBox({ host, at: [10, 10], label: 'B', value: 3, onCommit: (v) => got.push(v) });
  check('one open at a time: a new one closes the old without committing', (first.root as unknown as MiniElement).parentElement === null && got.length === 0);
  second.close();
  check('close() takes it away without committing', (second.root as unknown as MiniElement).parentElement === null && got.length === 0);
}
{
  const rules = kitRules();
  const box = stageValueBox({ host, at: [10, 10], label: 'A', value: 1, onCommit: () => {} });
  const css = (prop: string) => cssValue(box.root as unknown as MiniElement, prop, rules, 1280);
  check('css: floats over the stage', css('position') === 'absolute' && css('z-index') === '30');
  box.close();
}

// The dimension line, pressable and not.
{
  const svg = miniDocument.createElementNS('http://www.w3.org/2000/svg', 'svg') as unknown as SVGElement & MiniElement;
  const line = dimensionLine(svg as unknown as Element);
  const g = line.g as unknown as MiniElement;
  const hit = () => g.children.find((c) => c.getAttribute('class') === 'vl-size-arrows__hit');
  line.set({ a: [0, 50], b: [200, 50], label: 'Width 80 mm' });
  check('by default there is nothing to press', !hit() && g.children.length === 5, String(g.children.length));
  const at: (readonly [number, number])[] = [];
  line.set({ a: [0, 50], b: [200, 50], label: 'Width 80 mm', onPress: (p) => at.push(p) });
  const h = hit()!;
  check('asked to, it has a target over the words', !!h && h.getAttribute('role') === 'button' && h.getAttribute('tabindex') === '0');
  check('the target is at least a fingertip across', Number(h.getAttribute('width')) >= 44 && Number(h.getAttribute('height')) >= 24 && Number(h.getAttribute('x')) + Number(h.getAttribute('width')) / 2 === 100);
  check('named for a screen reader', h.getAttribute('aria-label') === 'Change Width 80 mm', h.getAttribute('aria-label') ?? '');
  let reached = 0;
  svg.addEventListener('pointerdown', () => reached++);
  h.dispatchEvent({ type: 'pointerdown' });
  check('a press stops at it: the drawing under it does not pan or pick', reached === 0);
  h.dispatchEvent({ type: 'click' });
  check('a press gives the middle of the line', at.length === 1 && at[0]![0] === 100 && at[0]![1] === 50, JSON.stringify(at));
  press(h, 'Enter');
  check('Enter is a press', at.length === 2);
  h.dispatchEvent({ type: 'keydown', key: 'x', preventDefault() {}, stopPropagation() {} } as never);
  check('other keys are not', at.length === 2);
  line.set({ a: [0, 50], b: [200, 50], label: 'Width 80 mm', labelAt: 0.25, onPress: (p) => at.push(p) });
  const words = g.children.find((c) => c.getAttribute('class') === 'vl-size-arrows__label')!;
  check('the words can sit along the line', words.getAttribute('x') === '50.0');
  h.dispatchEvent({ type: 'click' });
  check('and a press gives the point they sit on', at[2]![0] === 50, JSON.stringify(at[2]));
  line.set({ a: [0, 50], b: [200, 50], label: 'Width 80 mm' });
  check('asked no more, the target stands down', h.getAttribute('display') === 'none');
  const rules = kitRules();
  check('css: the target is the one part that takes a press', cssValue(h, 'pointer-events', rules, 1280) === 'all');
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log(fails.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}
