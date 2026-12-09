/*
  profileEditor(): its maths (src/components/profile-editor-math.ts) in node, then the editor in
  the stand-in document (support/mini-dom.ts). That has no layout, so a drag is driven with a
  measured size given to the box by hand (300 x 100 px); the rest is held to what needs none:
  its grips, names, keys, what it reports and when, the value round trip, and its stylesheet.
  Then the outline mode (a turned shape's half outline in mm, on a 300 x 312 px box): the frame,
  grid, axis and labels, snapping and Shift, the pinned ends, adding on the line or the trace,
  the counts, setTrace, setFrame and the settings sync; and that the profile mode has none of it.

    pnpm --filter @vostok/ui-kit test
*/
import './support/install-mini-dom';
import { miniDocument, type MiniElement } from './support/mini-dom';
import { kitRules, cssValue } from './support/cascade';
import {
  PROFILE_GAP,
  PROFILE_MAX_POINTS,
  cleanProfile,
  profileDepthAt,
  profileOutline,
  type ProfilePoint,
  type ProfileValue,
} from '../src/components/profile-editor-math';
import { profileEditor } from '../src/components/profile-editor';
import { syncControls } from '../src/components/controls';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` (${detail})`}`);
};
const show = (v: unknown) => JSON.stringify(v);
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

/* ------------------------------------------------- cleanProfile: the rules a profile keeps */

{
  const ok: ProfilePoint[] = [[0, 0.2], [0.3, 0.6], [1, 0.2]];
  const same = cleanProfile(ok);
  check('clean: a profile that keeps the rules comes back with the same numbers', show(same) === show(ok), show(same));
  check('clean: and as a copy, never the list it was given', same !== ok && same![1] !== ok[1]);
  const ends = cleanProfile([[0.1, 0.3], [0.5, 1], [0.9, 0.7]]);
  check('clean: the first point moves to u = 0 and the last to u = 1, with the first one\'s depth', show(ends) === show([[0, 0.3], [0.5, 1], [1, 0.3]]), show(ends));
  const order = cleanProfile([[1, 0], [0.6, 0.4], [0, 0], [0.3, 0.8]]);
  check('clean: points are put in order across the repeat', show(order) === show([[0, 0], [0.3, 0.8], [0.6, 0.4], [1, 0]]), show(order));
  const clamped = cleanProfile([[-1, -2], [0.5, 3], [2, 0.5]]);
  check('clean: depths and places outside 0..1 are pulled in', show(clamped) === show([[0, 0], [0.5, 1], [1, 0]]), show(clamped));
  const crowded = cleanProfile([[0, 0], [0.01, 0.5], [0.5, 0.5], [0.51, 0.9], [0.99, 0.2], [1, 0]]);
  check('clean: a point closer than the gap to the one before it, or to the far join, is dropped', show(crowded) === show([[0, 0], [0.5, 0.5], [1, 0]]), show(crowded));
  check('clean: fewer than three points is no profile', cleanProfile([[0, 0], [1, 0]]) === null);
  check('clean: more than nine is no profile', cleanProfile(Array.from({ length: 10 }, (_, i) => [i / 9, 0.5])) === null);
  check('clean: junk is no profile', cleanProfile('nope') === null && cleanProfile(null) === null && cleanProfile([[0, 0], ['a', 1], [1, 0]]) === null);
  check('clean: nine points is the most it keeps', cleanProfile(Array.from({ length: 9 }, (_, i) => [i / 8, 0.5]))?.length === PROFILE_MAX_POINTS);
}

/* ------------------------------------------------- profileDepthAt: the curve drawn */

{
  const pts: ProfilePoint[] = [[0, 0], [0.25, 1], [0.5, 0.4], [1, 0]];
  const straight = { points: pts, round: false };
  const round = { points: pts, round: true };
  check('straight: through every point', pts.every(([u, d]) => near(profileDepthAt(straight, u), d)));
  check('straight: a line between them', near(profileDepthAt(straight, 0.125), 0.5) && near(profileDepthAt(straight, 0.75), 0.2));
  check('round: through every point', pts.every(([u, d]) => near(profileDepthAt(round, u), d)), show(pts.map(([u]) => profileDepthAt(round, u))));
  check('round: not the straight line between them', !near(profileDepthAt(round, 0.75), 0.2, 1e-3));
  check('it repeats: u = 1.3 is u = 0.3, and -0.3 is 0.7', near(profileDepthAt(round, 1.3), profileDepthAt(round, 0.3)) && near(profileDepthAt(round, -0.3), profileDepthAt(round, 0.7)));
  // A join half way down, so the hold inside 0..1 plays no part in the slope.
  const midJoin = { points: [[0, 0.5], [0.3, 0.9], [0.6, 0.2], [1, 0.5]] as ProfilePoint[], round: true };
  const h = 1e-6;
  const leaving = (profileDepthAt(midJoin, h) - profileDepthAt(midJoin, 0)) / h;
  const entering = (profileDepthAt(midJoin, 1) - profileDepthAt(midJoin, 1 - h)) / h;
  check('round: smooth across the join, the slope out of one repeat is the slope into the next', near(leaving, entering, 1e-3) && Math.abs(leaving) > 0.1, `${leaving} / ${entering}`);
  let inside = true;
  const steep = { points: [[0, 0], [0.1, 1], [0.15, 1], [0.2, 0], [1, 0]] as ProfilePoint[], round: true };
  for (let i = 0; i <= 1000; i++) {
    const d = profileDepthAt(steep, i / 1000);
    if (!(d >= 0 && d <= 1)) inside = false;
  }
  check('round: a curve that would swing past the crest or the deepest is held inside 0..1', inside);
  const line = profileOutline({ points: pts, round: false }, 0, 1);
  check('outline, straight: exactly the points, for sharp corners', show(line) === show(pts), show(line));
  const curve = profileOutline({ points: pts, round: true }, 0, 1, 16);
  check('outline, round: 16 steps between each pair', curve.length === 3 * 16 + 1, String(curve.length));
  const side = profileOutline({ points: pts, round: false }, -0.5, 0);
  check('outline: half a repeat to the left is the end of the one before', side[0]![0] === -0.5 && near(side[0]![1], profileDepthAt(straight, 0.5)) && side.at(-1)![0] === 0, show(side));
}

/* ------------------------------------------------- the editor in a document */

const START: ProfilePoint[] = [[0, 0.2], [0.25, 0.5], [0.5, 0.9], [0.75, 0.5], [1, 0.2]];
/* On a 300 x 100 box a point (u, d) sits at x = 150 (u + 0.5), y = 16 + 68 d. */
const X = (u: number) => 150 * (u + 0.5);
const Y = (d: number) => 16 + 68 * d;
const noStyleAttribute = (node: MiniElement): boolean =>
  !node.attributeNames.includes('style') && node.children.every((child) => noStyleAttribute(child));

let now = 0;
const said: { kind: 'input' | 'commit'; value: ProfileValue }[] = [];
const inputs = () => said.filter((s) => s.kind === 'input').length;
const commits = () => said.filter((s) => s.kind === 'commit').length;

const editor = profileEditor({
  label: 'Rib shape',
  help: 'Drag a point; double-click to add or take one away.',
  points: START,
  onInput: (value) => said.push({ kind: 'input', value }),
  onCommit: (value) => said.push({ kind: 'commit', value }),
});
const root = editor as unknown as MiniElement;
miniDocument.body.replaceChildren(root);
const box = root.querySelector('.vl-profile-editor__box')!;
(box as unknown as { getBoundingClientRect: () => unknown }).getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, width: 300, height: 100, right: 300, bottom: 100 });
const grips = () => box.querySelectorAll('.vl-profile-editor__grip');
const points = () => editor.getValue().points;
const ptr = (node: MiniElement, type: string, clientX: number, clientY: number, pointerType = 'mouse') =>
  node.dispatchEvent({ type, pointerId: 1, pointerType, button: 0, clientX, clientY, timeStamp: now });
/** A press and release that never moved, `gap` ms after the last one. */
const tap = (node: MiniElement, x: number, y: number, gap = 1000, pointerType = 'mouse') => {
  now += gap;
  ptr(node, 'pointerdown', x, y, pointerType);
  ptr(box, 'pointerup', x, y, pointerType);
};
/** Press at (x, y), move by (dx, dy), let go. */
const drag = (x: number, y: number, dx: number, dy: number, node: MiniElement = box, pointerType = 'mouse') => {
  now += 1000;
  ptr(node, 'pointerdown', x, y, pointerType);
  ptr(box, 'pointermove', x + dx, y + dy, pointerType);
  ptr(box, 'pointerup', x + dx, y + dy, pointerType);
};
const key = (node: MiniElement, k: string, shiftKey = false) => node.dispatchEvent({ type: 'keydown', key: k, shiftKey });

{
  const g = grips();
  check('drawn: one grip per point, in order', g.length === 5 && g.every((grip) => grip.parentNode === box));
  check('drawn: each grip placed in percent of the box', g[2]!.style.getPropertyValue('left') === '50%' && g[2]!.style.getPropertyValue('top') === '77.2%' && g[0]!.style.getPropertyValue('left') === '25%' && g[4]!.style.getPropertyValue('left') === '75%', g[2]!.style.cssText);
  check('drawn: no style attribute anywhere, which a strict style-src would refuse', noStyleAttribute(root));
  check('a11y: the box is a group named by its caption', box.getAttribute('role') === 'group' && !!box.getAttribute('aria-labelledby') && miniDocument.body.querySelector(`#${box.getAttribute('aria-labelledby')}`)?.textContent === 'Rib shape');
  check('a11y: each grip takes the focus and says which point it is', g.every((grip, i) => grip.getAttribute('tabindex') === '0' && grip.getAttribute('role') === 'slider' && grip.getAttribute('aria-label') === `Point ${i + 1} of 5`));
  check('a11y: and how deep it is, in percent', g[2]!.getAttribute('aria-valuetext') === '90 % deep' && g[2]!.getAttribute('aria-valuenow') === '90', g[2]!.getAttribute('aria-valuetext') ?? '');
  check('drawn: the two ends are marked as the joins', g[0]!.classList.contains('vl-profile-editor__grip--end') && g[4]!.classList.contains('vl-profile-editor__grip--end') && !g[2]!.classList.contains('vl-profile-editor__grip--end'));
  const surface = root.querySelector('.vl-profile-editor__surface:not(.vl-profile-editor__surface--faint)')!;
  const vertices = (surface.getAttribute('d') ?? '').split(/[ML]/).filter(Boolean);
  check('drawn: the middle surface goes through the five points, straight', vertices.length === 5 && vertices[2] === '50 77.2', show(vertices));
  const faint = root.querySelector('.vl-profile-editor__surface--faint')!;
  check('drawn: a faint repeat each side, half of it', (faint.getAttribute('d') ?? '').split('M').filter(Boolean).length === 2 && (faint.getAttribute('d') ?? '').startsWith('M0 '), faint.getAttribute('d') ?? '');
  const solid = root.querySelector('.vl-profile-editor__solid:not(.vl-profile-editor__solid--faint)')!;
  check('drawn: the solid fills under the surface to the foot of the box', (solid.getAttribute('d') ?? '').startsWith('M25 100L25 29.6') && (solid.getAttribute('d') ?? '').endsWith('L75 100Z'), solid.getAttribute('d') ?? '');
  check('getValue: the points it was given', show(points()) === show(START) && editor.getValue().round === false);
}

/* A drag: live while it moves, one commit on release, held between its neighbours. */
{
  said.length = 0;
  now += 1000;
  ptr(box, 'pointerdown', X(0.5), Y(0.9));
  ptr(box, 'pointermove', X(0.5) + 30, Y(0.9));
  ptr(box, 'pointermove', X(0.5) + 300, Y(0.9) + 200);
  check('drag: every move is an onInput, nothing committed yet', inputs() === 2 && commits() === 0, show(said.map((s) => s.kind)));
  check('drag: the press took the focus, so its grip shows in the accent', miniDocument.activeElement === grips()[2]);
  ptr(box, 'pointerup', X(0.5) + 300, Y(0.9) + 200);
  check('release: one onCommit, with the last value', commits() === 1 && said.at(-1)!.kind === 'commit' && said.at(-1)!.value === editor.getValue());
  check('drag: stops short of the next point by the gap, and at the deepest', show(points()[2]) === show([0.75 - PROFILE_GAP, 1]), show(points()[2]));
  drag(X(points()[2]![0]), Y(1), -600, -600);
  check('drag: and short of the point before it, and at the crest', show(points()[2]) === show([0.25 + PROFILE_GAP, 0]), show(points()[2]));
  check('drag: the grip is drawn where the point went', grips()[2]!.style.getPropertyValue('left') === `${(0.27 + 0.5) * 50}%`, grips()[2]!.style.getPropertyValue('left'));
  said.length = 0;
  drag(X(0.27), Y(0), 0, 0);
  check('a press that never moved says nothing', said.length === 0);
  ptr(box, 'pointermove', 200, 50);
  check('after release the pointer moves nothing', said.length === 0 && show(points()[2]) === show([0.27, 0]));
  drag(X(0.27) + 40, Y(0) + 40, 50, 0);
  check('a press away from every grip moves nothing', said.length === 0 && show(points()[2]) === show([0.27, 0]));
  drag(X(0.27) + 8, Y(0) + 6, 15, 34);
  check('a press within reach of a grip (10 px) takes it, and it does not jump to the pointer', show(points()[2]) === show([0.37, 0.5]), show(points()[2]));
}

/* The ends are the joins: up and down only, and together. */
{
  said.length = 0;
  drag(X(0), Y(0.2), 60, 34);
  check('end: moves only up and down', points()[0]![0] === 0 && points()[0]![1] === 0.7, show(points()[0]));
  check('end: the other end moves with it', show(points().at(-1)) === show([1, 0.7]), show(points().at(-1)));
  check('end: one commit for the pair', commits() === 1);
  drag(X(1), Y(0.7), -90, -200);
  check('the far end moves both too, and stops at the crest', show(points()[0]) === show([0, 0]) && show(points().at(-1)) === show([1, 0]), show(points()));
  check('end: its grip is drawn where it went, the other with it', grips()[0]!.style.getPropertyValue('top') === '16%' && grips()[4]!.style.getPropertyValue('top') === '16%');
}

/* Keys: the focused grip, 1 % a press (Shift 5 %); each press is one input and one commit. */
{
  editor.setValue({ points: START, round: false });
  said.length = 0;
  const g = grips();
  key(g[1]!, 'ArrowDown');
  check('ArrowDown: deeper by 1 %', show(points()[1]) === show([0.25, 0.51]), show(points()[1]));
  check('a key press is one input and one commit', inputs() === 1 && commits() === 1, show(said.map((s) => s.kind)));
  key(g[1]!, 'ArrowUp', true);
  check('Shift+ArrowUp: shallower by 5 %, with no float fuzz', show(points()[1]) === show([0.25, 0.46]), show(points()[1]));
  key(g[1]!, 'ArrowRight');
  check('ArrowRight: across by 1 %', show(points()[1]) === show([0.26, 0.46]), show(points()[1]));
  key(g[1]!, 'ArrowLeft', true);
  key(g[1]!, 'ArrowLeft', true);
  key(g[1]!, 'ArrowLeft', true);
  key(g[1]!, 'ArrowLeft', true);
  key(g[1]!, 'ArrowLeft', true);
  check('ArrowLeft: stops short of the join by the gap', show(points()[1]) === show([PROFILE_GAP, 0.46]), show(points()[1]));
  said.length = 0;
  key(g[0]!, 'ArrowLeft');
  check('an end does not move across, and says nothing', said.length === 0 && points()[0]![0] === 0);
  key(g[4]!, 'ArrowDown');
  check('an end moves down with the other end', show(points()[0]) === show([0, 0.21]) && show(points().at(-1)) === show([1, 0.21]) && commits() === 1, show(points()));
  key(g[1]!, 'Enter');
  check('another key: nothing', commits() === 1);
  check('a key on a grip goes no further than the editor', (() => {
    let reached = false;
    miniDocument.body.addEventListener('keydown', () => { reached = true; });
    key(g[2]!, 'ArrowUp');
    return !reached;
  })());
}

/* Adding and taking away points: three at the least, nine at the most. */
{
  editor.setValue({ points: START, round: false });
  said.length = 0;
  const before = editor.getValue();
  tap(box, X(0.125), 6);
  tap(box, X(0.125), 6, 200);
  check('double-click on the box: a point there, on the curve, so nothing else changes', points().length === 6 && show(points()[1]) === show([0.125, 0.35]), show(points()));
  check('the new point takes the focus, and its grip is in order', grips().length === 6 && miniDocument.activeElement === grips()[1] && grips()[1]!.getAttribute('aria-label') === 'Point 2 of 6');
  check('adding is one input and one commit', inputs() === 1 && commits() === 1, show(said.map((s) => s.kind)));
  check('the value before the add is untouched', before.points.length === 5);
  said.length = 0;
  tap(box, X(0.6), 6);
  tap(box, X(0.6), 6, 600);
  check('two presses too far apart in time are not a double-click', points().length === 6 && said.length === 0);
  tap(box, X(-0.25), Y(0.5));
  tap(box, X(-0.25), Y(0.5), 200);
  check('a double-click on a faint repeat adds nothing', points().length === 6 && said.length === 0);
  tap(box, X(0.5), Y(0.9));
  tap(box, X(0.5), Y(0.9), 200);
  check('double-click on a grip: that point goes', points().length === 5 && !points().some(([u]) => u === 0.5) && commits() === 1, show(points()));
  check('the point before it takes the focus', miniDocument.activeElement === grips()[2]);
  said.length = 0;
  key(grips()[2]!, 'Delete');
  check('Delete on a grip: that point goes', points().length === 4 && commits() === 1, show(points()));
  key(grips()[0]!, 'Backspace');
  key(grips()[3]!, 'Delete');
  check('the ends are never taken away', points().length === 4 && commits() === 1);
  key(grips()[1]!, 'Backspace');
  check('Backspace takes one away too, down to three', points().length === 3);
  key(grips()[1]!, 'Delete');
  tap(box, X(points()[1]![0]), Y(points()[1]![1]));
  tap(box, X(points()[1]![0]), Y(points()[1]![1]), 200);
  check('never fewer than three points', points().length === 3);
  for (const u of [0.1, 0.2, 0.3, 0.4, 0.6, 0.7, 0.8, 0.9]) {
    tap(box, X(u), 3);
    tap(box, X(u), 3, 200);
  }
  check('never more than nine points', points().length === PROFILE_MAX_POINTS && grips().length === PROFILE_MAX_POINTS, String(points().length));
  editor.setValue({ points: [[0, 0], [0.5, 1], [1, 0]] });
  tap(box, X(0.51), 3);
  tap(box, X(0.51), 3, 200);
  check('no point closer than the gap to another', points().length === 3, show(points()));
}

/* A finger takes a grip only on the grip, so a swipe elsewhere on the box scrolls the page. */
{
  editor.setValue({ points: START, round: false });
  said.length = 0;
  drag(X(0.5) + 5, Y(0.9), 30, 0, box, 'touch');
  check('touch on the box beside a grip: no drag', said.length === 0 && show(points()[2]) === show([0.5, 0.9]));
  drag(X(0.5) + 5, Y(0.9), 30, 0, grips()[2]!, 'touch');
  check('touch on the grip: it drags', show(points()[2]) === show([0.7, 0.9]) && commits() === 1, show(points()[2]));
}

/* setValue / getValue, round, and the settings sync. */
{
  said.length = 0;
  const loaded: ProfileValue = { points: [[0, 0.1], [0.4, 0.8], [0.6, 0.8], [1, 0.1]], round: true };
  editor.setValue(loaded);
  check('setValue: says nothing', said.length === 0);
  check('getValue: hands back the very profile it was given, when it kept the rules', editor.getValue() === loaded);
  check('setValue: a new count of points gets its grips', grips().length === 4 && grips()[3]!.getAttribute('aria-label') === 'Point 4 of 4');
  const surface = root.querySelector('.vl-profile-editor__surface:not(.vl-profile-editor__surface--faint)')!;
  check('round: the line is drawn as a curve, many steps between the points', (surface.getAttribute('d') ?? '').split('L').length === 3 * 16 + 1, String((surface.getAttribute('d') ?? '').split('L').length));
  editor.setValue({ points: loaded.points });
  check('setValue without round: keeps the one shown', editor.getValue().round === true && show(points()) === show(loaded.points));
  editor.setValue({ ...editor.getValue(), round: false });
  check('setValue with round from a switch: straight again, same points', editor.getValue().round === false && show(points()) === show(loaded.points));
  editor.setValue({ points: [[0, 0], [1, 0]] as ProfilePoint[] });
  check('setValue with no profile in it: keeps the one shown', show(points()) === show(loaded.points));
  editor.setValue(loaded, true);
  check('setValue(…, true): one onInput', inputs() === 1 && commits() === 0);

  const state = { profile: loaded, other: 3 };
  check('syncControls: a profile that keeps the rules is no change', syncControls(state, { profile: editor }).length === 0 && state.profile === loaded);
  const wild = { profile: { points: [[0, 0.3], [0.5, 4], [0.9, 0.1]] as ProfilePoint[], round: true } };
  const changed = syncControls(wild, { profile: editor });
  check('syncControls: one that breaks them is clamped in the state too', changed.length === 1 && show(wild.profile.points) === show([[0, 0.3], [0.5, 1], [1, 0.3]]), show(wild.profile));
}

/* Disabled, and the caption's tag. */
{
  editor.setValue({ points: START, round: false });
  said.length = 0;
  editor.setDisabled(true);
  check('disabled: greyed through the shared class, grips out of the Tab order', root.classList.contains('vl-control--disabled') && grips().every((g) => g.getAttribute('tabindex') === '-1'));
  drag(X(0.5), Y(0.9), 30, 30);
  key(grips()[2]!, 'ArrowDown');
  check('disabled: takes no drag and no key', said.length === 0 && show(points()) === show(START));
  editor.setDisabled(false);
  check('enabled again: back in the Tab order', grips().every((g) => g.getAttribute('tabindex') === '0'));
  const tag = miniDocument.createElement('span');
  editor.setTag(tag as unknown as HTMLElement);
  check('setTag: on the caption line', tag.parentNode?.parentNode === root.querySelector('.vl-control-label'));
  const bare = profileEditor({ points: START, ariaLabel: 'Groove' });
  const bareBox = (bare as unknown as MiniElement).querySelector('.vl-profile-editor__box')!;
  check('no label: the box takes its name from ariaLabel, and there is no caption line', bareBox.getAttribute('aria-label') === 'Groove' && !(bare as unknown as MiniElement).querySelector('.vl-control-label'));
  let threw = false;
  try {
    bare.setTag(tag as unknown as HTMLElement);
  } catch {
    threw = true;
  }
  check('no label: setTag says it needs one', threw);
  const junk = profileEditor({ points: [[0, 0]], ariaLabel: 'x' });
  check('a start it cannot use: a V', show(junk.getValue().points) === show([[0, 0], [0.5, 1], [1, 0]]));
}

/* What the stylesheet makes of it. */
{
  const rules = kitRules();
  const css = (node: MiniElement | null, prop: string) => (node ? cssValue(node, prop, rules, 1280) : '');
  const g = grips()[1]!;
  check('css: a wide, short box', css(box, 'aspect-ratio') === '3 / 1' && css(box, 'position') === 'relative', css(box, 'aspect-ratio'));
  const field = miniDocument.createElement('input');
  field.className = 'vl-val';
  miniDocument.body.append(field);
  check('css: the air is the ground a value box has', css(box, 'background') !== '' && css(box, 'background') === css(field, 'background'), `${css(box, 'background')} / ${css(field, 'background')}`);
  field.remove();
  check('css: a swipe on the box still scrolls the page; a drag on a grip never does', css(box, 'touch-action') === 'pan-y' && css(g, 'touch-action') === 'none');
  check('css: round grips, sized from a token', css(g, 'border-radius') === '50%' && css(g, 'inline-size') === '14px' && css(g, 'block-size') === '14px', css(g, 'inline-size'));
  check('css: the joins say they move up and down', css(grips()[0]!, 'cursor') === 'ns-resize' && css(g, 'cursor') === 'grab');
  check('css: colour changes on the hover tier, with an easing', css(g, 'transition').includes('110ms') && css(g, 'transition').includes('cubic-bezier'), css(g, 'transition'));
  check('css: the drawing lets every press through to the box', css(root.querySelector('.vl-profile-editor__art'), 'pointer-events') === 'none');
  check('css: its lines keep one width as the box stretches', css(root.querySelector('.vl-profile-editor__surface'), 'vector-effect') === 'non-scaling-stroke');
}

/* The drawn-rib editor carries none of the outline mode: no grid, axis, labels or floor grip. */
{
  const svg = root.querySelector('.vl-profile-editor__art')!;
  check('profile: unchanged by the outline mode (its drawing, its frame, its class)',
    svg.getAttribute('viewBox') === '0 0 100 100' && svg.children.length === 4 && svg.children.every((c) => c.tagName.toLowerCase() === 'path') &&
    !root.querySelector('.vl-profile-editor__grid') && !root.querySelector('.vl-profile-editor__tick') && !root.querySelector('.vl-profile-editor__grip--floor') &&
    !root.classList.contains('vl-profile-editor--outline') && box.style.getPropertyValue('--vl-profile-ratio') === '');
}

/* ------------------------------------------------- outline: a turned shape's half outline */

{
  const OUT: ProfilePoint[] = [[12, 0], [30, 20], [34, 40], [20, 60], [7.25, 70]];
  const frame = { width: 50, height: 100, step: 1, grid: 10, minPoints: 4, maxPoints: 10, neck: { radius: 7.25, height: 7 } };
  const heard: { kind: 'input' | 'commit'; value: ProfileValue }[] = [];
  const ed = profileEditor({
    label: 'Outline',
    points: OUT,
    round: true,
    outline: frame,
    onInput: (value) => heard.push({ kind: 'input', value }),
    onCommit: (value) => heard.push({ kind: 'commit', value }),
  });
  const r = ed as unknown as MiniElement;
  miniDocument.body.replaceChildren(r);
  const b = r.querySelector('.vl-profile-editor__box')!;
  /* The frame is 100 across (50 each side of the axis) and 104 high (4 under the floor): on a
     300 x 312 box a point (x, y) sits at X = 150 + 3x, Y = 300 - 3y. */
  (b as unknown as { getBoundingClientRect: () => unknown }).getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, width: 300, height: 312, right: 300, bottom: 312 });
  const OX = (x: number) => 150 + 3 * x;
  const OY = (y: number) => 300 - 3 * y;
  const og = () => b.querySelectorAll('.vl-profile-editor__grip');
  const opts = () => ed.getValue().points;
  let t = 0;
  const op = (node: MiniElement, type: string, x: number, y: number, extra: Record<string, unknown> = {}) =>
    node.dispatchEvent({ type, pointerId: 2, pointerType: 'mouse', button: 0, clientX: x, clientY: y, timeStamp: t, ...extra });
  const odrag = (x: number, y: number, dx: number, dy: number, extra: Record<string, unknown> = {}) => {
    t += 1000;
    op(b, 'pointerdown', x, y);
    op(b, 'pointermove', x + dx, y + dy, extra);
    op(b, 'pointerup', x + dx, y + dy);
  };
  const otap = (x: number, y: number, gap = 1000) => {
    t += gap;
    op(b, 'pointerdown', x, y);
    op(b, 'pointerup', x, y);
  };
  const okey = (node: MiniElement, k: string, shiftKey = false) => node.dispatchEvent({ type: 'keydown', key: k, shiftKey });
  const heardKinds = () => heard.map((h) => h.kind).join(',');

  const svg = r.querySelector('.vl-profile-editor__art')!;
  check('outline: marked as one, the box to the frame\'s proportions, the drawing in its units', r.classList.contains('vl-profile-editor--outline') && b.style.getPropertyValue('--vl-profile-ratio') === String(+(100 / 104).toFixed(5)) && svg.getAttribute('viewBox') === '-50 -100 100 104', `${b.style.getPropertyValue('--vl-profile-ratio')} ${svg.getAttribute('viewBox')}`);
  check('outline: a grid every 10, the floor, and the axis down the middle', (r.querySelector('.vl-profile-editor__grid')!.getAttribute('d') ?? '').startsWith('M10 -100V4M-10 -100V4') && r.querySelector('.vl-profile-editor__floor')!.getAttribute('d') === 'M-50 0H50' && r.querySelector('.vl-profile-editor__axis')!.getAttribute('d') === 'M0 -100V4');
  const tk = b.querySelectorAll('.vl-profile-editor__tick');
  check('outline: heights up the side, every 20 when 10 would be more than eight', tk.map((x) => x.textContent).join(' ') === '20 40 60 80' && tk[0]!.style.getPropertyValue('top') === `${+((80 / 104) * 100).toFixed(4)}%` && tk.every((x) => x.getAttribute('aria-hidden') === 'true'), tk.map((x) => x.textContent).join(' '));
  const g0 = og();
  check('outline: one grip per point, placed in percent, the floor\'s one marked, no joins', g0.length === 5 && g0[2]!.style.getPropertyValue('left') === '84%' && g0[2]!.style.getPropertyValue('top') === `${+((60 / 104) * 100).toFixed(4)}%` && g0[0]!.classList.contains('vl-profile-editor__grip--floor') && !g0.some((x) => x.classList.contains('vl-profile-editor__grip--end')), g0[2]!.style.cssText);
  check('outline: each grip says where it is, in mm', g0[2]!.getAttribute('aria-valuetext') === '40 mm up, 34 mm out' && g0[2]!.getAttribute('aria-valuenow') === '40' && g0[2]!.getAttribute('aria-valuemax') === '100', g0[2]!.getAttribute('aria-valuetext') ?? '');
  const solid = r.querySelector('.vl-profile-editor__solid:not(.vl-profile-editor__solid--faint)')!;
  const mirror = r.querySelector('.vl-profile-editor__solid--faint')!;
  check('outline: with no trace, straight lines through the points, closed down the axis', solid.getAttribute('d') === 'M0 0L12 0L30 -20L34 -40L20 -60L7.25 -70L0 -70Z', solid.getAttribute('d') ?? '');
  check('outline: and its mirror, faint, on the other side', mirror.getAttribute('d') === 'M0 0L-12 0L-30 -20L-34 -40L-20 -60L-7.25 -70L0 -70Z', mirror.getAttribute('d') ?? '');
  check('outline: no style attribute anywhere', noStyleAttribute(r));
  check('outline: getValue, the points it was given, round carried', show(opts()) === show(OUT) && ed.getValue().round === true);

  // A drag snaps to the step; Shift drags free.
  heard.length = 0;
  odrag(OX(34), OY(40), 9.6, -6.6);
  check('outline drag: snapped to 1 mm, up the screen is up', show(opts()[2]) === show([37, 42]), show(opts()[2]));
  check('outline drag: live while it moves, one commit on release', heardKinds() === 'input,commit', heardKinds());
  odrag(OX(37), OY(42), 4.5, -1.2, { shiftKey: true });
  check('outline drag with Shift: free of the step', show(opts()[2]) === show([38.5, 42.4]), show(opts()[2]));
  odrag(OX(38.5), OY(42.4), 300, -300);
  check('outline drag: held in the frame and a step under the point over it', show(opts()[2]) === show([50, 59]), show(opts()[2]));
  odrag(OX(50), OY(59), 0, 600);
  check('outline drag: and a step over the point under it', show(opts()[2]) === show([50, 21]), show(opts()[2]));
  odrag(OX(12), OY(0), 15, -60);
  check('outline drag: the first point stays on the floor, moving across', show(opts()[0]) === show([17, 0]), show(opts()[0]));
  odrag(OX(7.25), OY(70), -90, -600);
  check('outline drag: the last point stays out to the neck and its height under the top', show(opts()[4]) === show([7.25, 93]), show(opts()[4]));

  // Keys: one step along the arrow onto the grid, Shift five; the other way stays put.
  ed.setValue({ points: [[12.4, 0], [30, 20], [34.6, 40.3], [20, 60], [7.25, 70]] });
  heard.length = 0;
  const gk = og();
  okey(gk[2]!, 'ArrowUp');
  check('outline key ArrowUp: up a step onto the grid, across left as it was', show(opts()[2]) === show([34.6, 41]), show(opts()[2]));
  check('outline key: one input and one commit', heardKinds() === 'input,commit');
  okey(gk[2]!, 'ArrowRight', true);
  check('outline key Shift+ArrowRight: five out', show(opts()[2]) === show([40, 41]), show(opts()[2]));
  heard.length = 0;
  okey(gk[0]!, 'ArrowUp');
  check('outline key: the floor point does not leave the floor, and says nothing', heard.length === 0 && show(opts()[0]) === show([12.4, 0]));
  okey(gk[0]!, 'ArrowLeft');
  check('outline key: it moves across', show(opts()[0]) === show([11, 0]), show(opts()[0]));
  heard.length = 0;
  okey(gk[4]!, 'ArrowLeft');
  check('outline key: the last point stops at the neck', heard.length === 0 && opts()[4]![0] === 7.25);

  // Adding and taking away: on the outline at that height; four at the least, ten at the most.
  ed.setValue({ points: OUT });
  heard.length = 0;
  otap(OX(40), OY(50));
  otap(OX(40), OY(50), 200);
  check('outline double-click: a point at that height, on the line as drawn', opts().length === 6 && show(opts()[3]) === show([27, 50]) && heardKinds() === 'input,commit', show(opts()));
  check('outline: the new point takes the focus', miniDocument.activeElement === og()[3]);
  ed.setTrace([[12, 0], [36, 30], [40, 50], [7.25, 77]]);
  check('outline trace: drawn as the solid, the points still on their grips', solid.getAttribute('d') === 'M0 0L12 0L36 -30L40 -50L7.25 -77L0 -77Z' && og().length === 6, solid.getAttribute('d') ?? '');
  otap(OX(40), OY(30.4));
  otap(OX(40), OY(30.4), 200);
  check('outline double-click: with a trace, the point goes on the trace', show(opts()[2]) === show([36, 30]), show(opts()));
  heard.length = 0;
  otap(OX(-30), OY(45));
  otap(OX(-30), OY(45), 200);
  check('outline double-click on the mirror: nothing', opts().length === 7 && heard.length === 0);
  otap(OX(36), OY(30));
  otap(OX(36), OY(30), 200);
  check('outline double-click on a grip: that point goes', opts().length === 6 && !opts().some((p) => p[1] === 30), show(opts()));
  otap(OX(12), OY(0));
  otap(OX(12), OY(0), 200);
  otap(OX(7.25), OY(70));
  otap(OX(7.25), OY(70), 200);
  check('outline: the ends are never taken away', opts().length === 6);
  okey(og()[1]!, 'Delete');
  okey(og()[1]!, 'Delete');
  okey(og()[1]!, 'Delete');
  check('outline: never fewer than four', opts().length === 4, show(opts()));
  ed.setTrace(null);
  for (const y of [5, 10, 15, 25, 35, 45, 55, 65]) {
    otap(OX(40), OY(y));
    otap(OX(40), OY(y), 200);
  }
  check('outline: never more than ten', opts().length === 10 && og().length === 10, String(opts().length));
  check('outline trace: null draws the points again', (solid.getAttribute('d') ?? '').split('L').length === 10 + 2, solid.getAttribute('d') ?? '');

  // setValue, setFrame, and the settings sync.
  heard.length = 0;
  const loaded: ProfileValue = { points: [[10, 0], [25, 30], [7.25, 60], [30, 15]], round: false };
  ed.setValue(loaded);
  check('outline setValue: in order up the outline', show(opts()) === show([[10, 0], [30, 15], [25, 30], [7.25, 60]]) && heard.length === 0, show(opts()));
  const ok: ProfileValue = { points: [[10, 0], [30, 15], [25, 30], [7.25, 60]], round: false };
  ed.setValue(ok);
  check('outline setValue: one that keeps the rules comes back as the very object', ed.getValue() === ok);
  ed.setValue({ points: [[1, 1], [2, 2]] });
  check('outline setValue: no outline in it keeps the one shown', show(opts()) === show(ok.points));
  const state = { curve: { points: [[5, 3], [80, 20], [20, 40], [3, 99]] as ProfilePoint[], round: true } };
  const changed = syncControls(state, { curve: ed });
  check('outline syncControls: a wild one is pulled into the frame, in the state too', changed.length === 1 && show(state.curve.points) === show([[5, 0], [50, 20], [20, 40], [7.25, 93]]), show(state.curve.points));
  heard.length = 0;
  ed.setFrame({ width: 30, height: 60 });
  check('outline setFrame: the box, the drawing and the grid follow, the points are pulled in, nothing fires', svg.getAttribute('viewBox') === '-30 -60 60 62.4' && show(opts()) === show([[5, 0], [30, 20], [20, 40], [7.25, 53]]) && heard.length === 0, `${svg.getAttribute('viewBox')} ${show(opts())}`);
  check('outline setFrame: labels for the new height', b.querySelectorAll('.vl-profile-editor__tick').map((x) => x.textContent).join(' ') === '10 20 30 40 50');
  const junk = profileEditor({ points: [[0, 0]], ariaLabel: 'x', outline: { width: 40, height: 80 } });
  check('outline: a start it cannot use is a plain one inside the frame', junk.getValue().points.length === 4 && junk.getValue().points.every(([x, y]) => x >= 0 && x <= 40 && y >= 0 && y <= 80) && junk.getValue().points[0]![1] === 0);
  check('outline: setTrace and setFrame do nothing to a profile', (() => {
    editor.setTrace([[0, 0], [1, 1]]);
    editor.setFrame({ width: 1, height: 1 });
    return (root.querySelector('.vl-profile-editor__art')!.getAttribute('viewBox') ?? '') === '0 0 100 100';
  })());

  const rules = kitRules();
  const css = (node: MiniElement | null, prop: string) => (node ? cssValue(node, prop, rules, 1280) : '');
  check('outline css: the box keeps the frame\'s proportions, centred', css(b, 'aspect-ratio') === '0.6 / 1' || css(b, 'aspect-ratio') === String(+(60 / 62.4).toFixed(5)), css(b, 'aspect-ratio'));
  check('outline css: the axis is dashed, the lines keep one width', css(r.querySelector('.vl-profile-editor__axis'), 'stroke-dasharray') !== '' && css(r.querySelector('.vl-profile-editor__grid'), 'vector-effect') === 'non-scaling-stroke');
  check('outline css: the floor point says it moves across', css(og()[0]!, 'cursor') === 'ew-resize' && css(og()[2]!, 'cursor') === 'grab');
  const tk2 = b.querySelectorAll('.vl-profile-editor__tick');
  check('outline css: the labels are small, muted and let presses through', css(tk2[0]!, 'pointer-events') === 'none' && css(tk2[0]!, 'font-size') === '11px', css(tk2[0]!, 'font-size'));
}

miniDocument.body.replaceChildren();
console.log(`\nprofile editor: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
