/*
  The layout options on the kit's blocks, in a stand-in document (support/mini-dom.ts).

  Every option is off by default, and off means the block builds exactly what it built before the
  option existed: for each one, the default and the option turned off explicitly serialize the
  same, and turned on the option adds its class and nothing else. None of them writes an inline
  style (a MakerLab host's CSP refuses style attributes): turned on, a block carries exactly the
  styles it carried off.

    pnpm --filter @vostok/ui-kit test
*/
import './support/install-mini-dom';
import { html, miniDocument, type MiniElement } from './support/mini-dom';
import { el } from '../src/dom';
import { ICONS } from '../src/icons';
import { sourceCards } from '../src/components/sources';
import { stagePanel, stageStatus, stageRow } from '../src/components/stage';
import { segmentedControl, toggleSwitch, selectField, setFieldOptions } from '../src/components/controls';
import { appShell, phoneShell } from '../src/components/app-shell';
import { settingsRail } from '../src/components/settings-rail';
import { studioView } from '../src/components/editor-shell';
import { chip } from '../src/components/elements';
import { generatorHeader } from '../src/components/generator-chrome';
import { sidebarFooter } from '../src/components/sidebar-footer';
import { drawer } from '../src/components/drawer';
import { galleryCard, galleryGrid } from '../src/components/gallery';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` (${detail})`}`);
};

/** Markup with the counter ids renumbered from the start, so two builds compare. */
function norm(node: unknown): string {
  const seen = new Map<string, string>();
  return html(node as MiniElement).replace(/\b(vl-[a-z]+)-(\d+)\b/g, (m, prefix: string) => {
    if (!seen.has(m)) seen.set(m, `${prefix}-#${seen.size}`);
    return seen.get(m)!;
  });
}
/** The same markup with one class taken out wherever it appears. */
const without = (markup: string, cls: string) => markup.replace(new RegExp(` ${cls}(?=[ "])`, 'g'), '');
const styles = (markup: string) => (markup.match(/ style="/g) ?? []).length;
const has = (node: unknown, cls: string) => !!node && (node as MiniElement).classList.contains(cls);
const mini = (node: unknown) => node as MiniElement;

/** Off by default; off when turned off; on, its class and nothing more. */
function option(name: string, cls: string, build: (on: boolean | undefined) => unknown) {
  const byDefault = norm(build(undefined));
  const off = norm(build(false));
  const on = norm(build(true));
  check(`${name}: off by default (no ${cls})`, !byDefault.includes(cls));
  check(`${name}: turned off builds what the default builds`, off === byDefault);
  check(`${name}: on adds ${cls}`, on.includes(cls));
  check(`${name}: on adds nothing but the class`, without(on, cls) === byDefault);
  check(`${name}: on writes no inline style`, styles(on) === styles(byDefault));
}

/* ----------------------- source tiles, a hidden panel title, the status at the top, compact switches */

const SOURCES = [
  { value: 'tuck', label: 'Tuck carton', icon: ICONS.box },
  { value: 'mailer', label: 'Mailer' },
];
option('sourceCards layout', 'vl-source-grid--tiles', (on) =>
  sourceCards({ options: SOURCES, value: 'tuck', onChange() {}, ...(on === undefined ? {} : { layout: on ? 'tiles' : 'row' }) }).root,
);
{
  const tiles = sourceCards({ options: SOURCES, layout: 'tiles', onChange() {} });
  let picked = '';
  const cards = (tiles.root as unknown as MiniElement).querySelectorAll('.vl-source-card');
  const second = sourceCards({ options: SOURCES, layout: 'tiles', onChange: (v) => (picked = v) });
  (second.root as unknown as MiniElement).querySelectorAll('.vl-source-card')[1]!.click();
  check('sourceCards tiles: one card per source, each its own label', cards.length === 2 && cards[1]!.textContent === 'Mailer');
  check('sourceCards tiles: a click still picks', picked === 'mailer' && has((second.root as unknown as MiniElement).querySelectorAll('.vl-source-card')[1], 'is-active'));
}

option('stagePanel titleHidden', 'vl-stage-panel--title-hidden', (on) =>
  stagePanel({ title: 'Fold', body: [el('div', { text: 'scrubber' })], hint: 'Small print.', open: true, ...(on === undefined ? {} : { titleHidden: on }) }).root,
);
{
  const bare = stagePanel({ title: 'Fold', titleHidden: true, open: true });
  const title = (bare.root as unknown as MiniElement).querySelector('.vl-stage-panel__title');
  check('stagePanel titleHidden: the title stays in the panel for screen readers', title?.textContent === 'Fold');
  bare.setOpen(false);
  check('stagePanel titleHidden: setOpen still hides it', bare.root.hidden && has(bare.root, 'vl-stage-panel--title-hidden'));
}

option('stageRow wide', 'vl-stage__row--wide', (on) =>
  stageRow([el('div', { text: 'chips' })], on === undefined ? undefined : { wide: on }),
);

option('stageStatus position', 'vl-stage-status--top', (on) =>
  stageStatus('Building…', on === undefined ? undefined : { position: on ? 'top' : 'bottom' }).root,
);
{
  const top = stageStatus('Building…', { position: 'top' });
  top.set('Letters are thin.', 'warn');
  check('stageStatus top: a warning keeps the position', top.root.className === 'vl-stage-status vl-stage-status--top vl-stage-status--warn');
  top.set('Ready');
  check('stageStatus top: an idle message keeps the position', top.root.className === 'vl-stage-status vl-stage-status--top');
  top.setDiagnostics([{ level: 'error', message: 'Off the sheet.' }], 'ok');
  check('stageStatus top: diagnostics keep the position', top.root.className === 'vl-stage-status vl-stage-status--top vl-stage-status--error' && top.root.textContent === 'Off the sheet.');
  const bottom = stageStatus('x');
  bottom.set('y', 'busy');
  check('stageStatus default: set() writes the classes it always wrote', bottom.root.className === 'vl-stage-status vl-stage-status--busy');

  const working = stageStatus('Reading');
  const root = working.root as unknown as MiniElement;
  const plain = norm(root);
  working.setProgress(null);
  check('stageStatus: no bar until one is asked for', norm(root) === plain && !root.querySelector('.vl-progress'));
  working.setProgress(0.25);
  const bar = root.querySelector('.vl-progress');
  check('setProgress: the bar sits under the words', root.children.length === 2 && root.children[1] === bar && root.textContent === 'Reading' && bar?.getAttribute('aria-valuenow') === '0.25');
  working.set('Fitting', 'busy');
  check('setProgress: new words leave the bar where it is', root.querySelector('.vl-progress') === bar && root.textContent === 'Fitting' && root.className === 'vl-stage-status vl-stage-status--busy vl-stage-status--progress');
  working.setProgress(null);
  check('setProgress(null): the bar goes, the words and their colour stay', !root.querySelector('.vl-progress') && root.textContent === 'Fitting' && root.className === 'vl-stage-status vl-stage-status--busy');
}

// stageStatus folded: the message behind a button. Off (or false), the line is built as before.
{
  check('stageStatus folded: false builds what the default builds',
    norm(stageStatus('Ready', { folded: false }).root) === norm(stageStatus('Ready').root));
  const s = stageStatus('', { folded: true });
  const root = mini(s.root);
  const btn = root.querySelector('.vl-stage-status__btn')!;
  const busy = root.querySelector('.vl-stage-status__busy')!;
  const said = root.querySelector('.vl-stage-status__said')!;
  check('stageStatus folded: nothing to say, nothing on the stage', root.hidden && has(root, 'vl-stage-status--folded'));
  s.set('Building clicker…', 'busy');
  check('stageStatus folded: busy is the spinner alone', !root.hidden && !busy.hidden && btn.hidden);
  check('stageStatus folded: the text is still in the live region', root.getAttribute('aria-live') === 'polite' && said.textContent === 'Building clicker…');
  s.set('Sample: Star.');
  check('stageStatus folded: news is a button, and no paragraph', !btn.hidden && busy.hidden && btn.getAttribute('aria-label') === 'Show the message' && !root.querySelector('p'));
  s.set('Too thin to print. · Base widened.', 'warn');
  check('stageStatus folded: a warning colours the button and says so', has(root, 'vl-stage-status--warn') && btn.getAttribute('aria-label') === 'Show the warning');
  btn.click();
  const pop = mini(document.body).querySelector('.vl-popover');
  const lines = pop?.querySelectorAll('.vl-stage-status__lines > p') ?? [];
  check('stageStatus folded: pressed, the whole message opens a line a part',
    lines.length === 2 && lines[0]!.textContent === 'Too thin to print.' && lines[1]!.textContent === 'Base widened.');
  s.set('Off the sheet.', 'error');
  const after = mini(document.body).querySelectorAll('.vl-popover .vl-stage-status__lines > p');
  check('stageStatus folded: an open message follows the line', after.length === 1 && after[0]!.textContent === 'Off the sheet.' && has(root, 'vl-stage-status--error'));
  s.set('');
  check('stageStatus folded: cleared, the button goes', root.hidden && btn.hidden);
  const d = stageStatus('', { folded: true });
  d.setDiagnostics([{ level: 'warn', message: 'One.' }, { level: 'error', message: 'Two.' }, { level: 'info', message: 'Note.' }], 'ok');
  check('stageStatus folded: diagnostics hand over every problem, not the worst',
    mini(d.root).querySelector('.vl-stage-status__said')!.textContent === 'One. · Two.' && has(d.root, 'vl-stage-status--error'));
  check('stageStatus folded: no inline style', styles(norm(s.root)) === 0);
}

option('segmentedControl tiles compact', 'vl-tabs--tiles-compact', (on) =>
  segmentedControl({ variant: 'tiles', options: SOURCES, value: 'tuck', ...(on === undefined ? {} : on ? { size: 'compact' } : {}) }),
);
option('toggleSwitch compact', 'vl-switch-row--compact', (on) =>
  toggleSwitch({ label: 'Panel names', checked: true, help: 'A tip.', ...(on === undefined ? {} : { compact: on }) }),
);
{
  let seen: boolean | null = null;
  const sw = toggleSwitch({ label: 'Sheet outline', compact: true, onChange: (v) => (seen = v) });
  const input = (sw as unknown as MiniElement).querySelector('input')!;
  input.checked = true;
  input.dispatchEvent({ type: 'change' });
  sw.setValue(false);
  check('toggleSwitch compact: still a switch (change, setValue, getValue)', seen === true && sw.getValue() === false);
}
{
  // `id`: the checkbox takes it and the caption points at it; without it, a fresh id as before.
  const named = toggleSwitch({ label: 'Mirror', id: 'mirror' }) as unknown as MiniElement;
  const plain = toggleSwitch({ label: 'Mirror' }) as unknown as MiniElement;
  const namedInput = named.querySelector('input')!, plainInput = plain.querySelector('input')!;
  check('toggleSwitch id: the checkbox has it and the caption is for it',
    namedInput.id === 'mirror' && named.querySelector('label')!.getAttribute('for') === 'mirror', namedInput.id);
  const field = selectField({ label: 'Size', id: 'unitSelect', options: [{ value: '1u', label: '1u' }] }) as unknown as MiniElement;
  const plainField = selectField({ label: 'Size', options: [{ value: '1u', label: '1u' }] }) as unknown as MiniElement;
  check('selectField id: the select has it and the caption is for it',
    field.querySelector('select')!.id === 'unitSelect' && field.querySelector('label')!.getAttribute('for') === 'unitSelect');
  check('selectField without id: a fresh vl-select id, as before', /^vl-select-\d+$/.test(plainField.querySelector('select')!.id));
  check('toggleSwitch without id: a fresh vl-switch id, as before',
    /^vl-switch-\d+$/.test(plainInput.id) && plain.querySelector('label')!.getAttribute('for') === plainInput.id, plainInput.id);

  // A disabled option: shown, greyed, unpickable; an option without the flag is built as before.
  const opts = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }];
  const off = selectField({ label: 'Board', options: [opts[0]!, { ...opts[1]!, disabled: true }], value: 'a' }) as unknown as MiniElement;
  const on = selectField({ label: 'Board', options: opts, value: 'a' }) as unknown as MiniElement;
  const offOpts = off.querySelectorAll('option'), onOpts = on.querySelectorAll('option');
  check('selectField disabled: the option is there and disabled', offOpts.length === 2 && !!(offOpts[1] as unknown as HTMLOptionElement).disabled);
  check('selectField disabled: the others are not', !(offOpts[0] as unknown as HTMLOptionElement).disabled);
  check('selectField without disabled: no option is', onOpts.every((o) => !(o as unknown as HTMLOptionElement).disabled));
  on.querySelector('select')!.value = 'a'; // the stand-in select keeps no value of its own
  setFieldOptions(on as unknown as HTMLElement, [opts[0]!, { ...opts[1]!, disabled: true }, { value: 'c', label: 'C' }], 'a');
  const swapped = on.querySelectorAll('option');
  check('setFieldOptions disabled: carried into the new list', swapped.length === 3 && !!(swapped[1] as unknown as HTMLOptionElement).disabled && !(swapped[2] as unknown as HTMLOptionElement).disabled);
}

/* ------------------------- a rail panel's chrome, compact tabs, a centred chip, a compact header */

const leftPanel = (compact: boolean | undefined) => ({
  header: [el('p', { text: 'header' })],
  scroll: [el('p', { text: 'rail' })],
  footer: [el('p', { text: 'reset' })],
  credit: el('div', { className: 'vl-panel-credit' }),
  ...(compact === undefined ? {} : { compact }),
});
option('appShell left PanelOptions.compact', 'vl-panel--compact', (on) =>
  appShell({ topbar: el('header', { className: 'vl-topbar' }), left: leftPanel(on), stage: [], right: { scroll: [] } }).root,
);
option('appShell right PanelOptions.compact', 'vl-panel--compact', (on) =>
  appShell({ right: { scroll: [el('p', { text: 'r' })], ...(on === undefined ? {} : { compact: on }) } }).root,
);
option('appShell pageStage', 'vl-app--page-stage', (on) =>
  appShell({ topbar: el('header', { className: 'vl-topbar' }), stage: [el('p', { text: 'form' })], right: { scroll: [] }, ...(on === undefined ? {} : { pageStage: on }) }).root,
);
option('studioView PanelOptions.compact', 'vl-panel--compact', (on) => studioView({ left: leftPanel(on), right: { scroll: [] } }).root);
{
  const shell = appShell({ left: leftPanel(true), right: { scroll: [] } });
  const left = (shell.root as unknown as MiniElement).querySelector('.vl-panel--left')!;
  check(
    'PanelOptions.compact: only the panel that asked is compact',
    has(left, 'vl-panel--compact') && !has((shell.root as unknown as MiniElement).querySelector('.vl-panel--right'), 'vl-panel--compact'),
  );
  check(
    'PanelOptions.compact: header, scroll, credit and footer keep their order in the DOM',
    left.children.map((c) => c.className).join(' | ') === 'vl-panel__header | vl-panel__scroll | vl-panel-credit | vl-panel__footer',
  );
}

const RAIL = () => [
  { id: 'shape', label: 'Shape', icon: ICONS.box, body: [el('p', { text: 'a' })] },
  { id: 'text', label: 'Text', icon: ICONS.text, divider: true, body: [el('p', { text: 'b' })] },
];
option('settingsRail flush', 'vl-settings-rail--flush', (on) => settingsRail({ items: RAIL(), ...(on === undefined ? {} : { flush: on }) }));
option('settingsRail fitHeight', 'vl-settings-rail--fit', (on) => settingsRail({ items: RAIL(), ...(on === undefined ? {} : { fitHeight: on }) }));
{
  const fit = settingsRail({ items: RAIL(), fitHeight: true });
  const btn = mini(fit).querySelector('[data-tool="text"]')!;
  check('settingsRail fitHeight: each button keeps its word for the tooltip and the label',
    btn.getAttribute('title') === 'Text' && btn.querySelector('.vl-tool-rail__label')?.textContent === 'Text');
  check('settingsRail fitHeight: with flush, both classes', has(settingsRail({ items: RAIL(), flush: true, fitHeight: true }), 'vl-settings-rail--flush'));
}
{
  const opened: string[] = [];
  const rail = settingsRail({ items: RAIL(), flush: true, onChange: (id) => opened.push(id) });
  rail.open('text');
  check('settingsRail flush: still opens a category', rail.getValue() === 'text' && opened[opened.length - 1] === 'text');
}
{
  // setLabel: one category renamed, word, tooltip and heading; the other untouched.
  const rail = settingsRail({ items: RAIL() });
  const before = rail.querySelector('[data-tool="shape"]')!.outerHTML;
  const b = rail.querySelector('[data-tool="text"]')!;
  const boxPath = /M12 3 3 7\.5v9L12 21l9-4\.5v-9L12 3z/;
  const hadBox = boxPath.test(html(b as unknown as MiniElement));
  rail.setLabel('text', 'Words', { title: 'Words on it', icon: ICONS.box });
  const panel = rail.panel('text')!;
  const after = html(b as unknown as MiniElement);
  check('settingsRail setLabel: the word under the icon, the tooltip, the heading and the icon',
    b.querySelector('.vl-tool-rail__label')?.textContent === 'Words' && b.getAttribute('title') === 'Words on it'
      && panel.querySelector('.vl-label')?.textContent === 'Words on it'
      && !hadBox && boxPath.test(after) && (after.match(/<svg/g) ?? []).length === 1 && after.indexOf('<svg') < after.indexOf('Words<'));
  check('settingsRail setLabel: the other category is as it was', rail.querySelector('[data-tool="shape"]')!.outerHTML === before);
  rail.setLabel('text', 'Text');
  check('settingsRail setLabel: without a title, the heading is the label', panel.querySelector('.vl-label')?.textContent === 'Text' && b.getAttribute('title') === 'Text');
}
{
  // reset: a category's own Reset at its foot; none without the option; never counted as a row.
  check('settingsRail reset: none without the option', !mini(settingsRail({ items: RAIL() })).querySelector('.vl-settings-rail__reset'));
  let resets = 0;
  const hideMe = el('p', { text: 'c' });
  const rail = settingsRail({
    items: [
      { id: 'shape', label: 'Shape', icon: ICONS.box, body: [el('p', { text: 'a' })], reset: { label: 'Reset shape', onReset: () => resets++ } },
      { id: 'text', label: 'Text', icon: ICONS.text, body: [hideMe], reset: { label: 'Reset text', onReset: () => resets++ } },
    ],
  });
  const shapePanel = mini(rail.panel('shape'));
  const foot = shapePanel.querySelector('.vl-settings-rail__reset');
  const btn = foot?.querySelector('button');
  check('settingsRail reset: a kit button saying what it resets, after the rows',
    !!btn && btn.textContent?.trim() === 'Reset shape' && btn.classList.contains('vl-btn--ghost')
      && !shapePanel.querySelector('.vl-section__body .vl-settings-rail__reset')
      && (shapePanel.children[shapePanel.children.length - 1] as unknown) === (foot as unknown));
  btn?.click();
  check('settingsRail reset: a press calls only its own category', resets === 1);
  hideMe.hidden = true;
  rail.refresh();
  check('settingsRail reset: a category with every row hidden still leaves the rail', mini(rail).querySelector('[data-tool="text"]')?.hidden === true);
}

const VIEWS = [
  { value: 'design', label: '2D Design' },
  { value: 'three', label: '3D Preview' },
  { value: 'file', label: 'Export Preview' },
];
option('segmentedControl fit', 'vl-tabs--fit-content', (on) =>
  segmentedControl({ options: VIEWS, value: 'three', ...(on === undefined ? {} : { fit: on ? 'content' : 'fill' }) }),
);
option('segmentedControl size', 'vl-tabs--compact', (on) =>
  segmentedControl({ options: VIEWS, value: 'three', ...(on ? { size: 'compact' as const } : {}) }),
);
// allowNone: clear() lights nothing until something is picked again; left out, clear() does nothing.
{
  const lit = (c: unknown) => (mini(c).querySelectorAll('[role=radio]') as unknown as MiniElement[]).filter((b) => b.getAttribute('aria-checked') === 'true').length;
  const plain = segmentedControl({ options: VIEWS, value: 'three' });
  const plainBefore = norm(plain);
  plain.clear();
  check('segmentedControl allowNone: left out, clear() changes nothing', norm(plain) === plainBefore && plain.getValue() === 'three' && lit(plain) === 1);
  const picks = segmentedControl({ options: VIEWS, value: 'three', allowNone: true });
  check('segmentedControl allowNone: built with a value, it is lit as before', norm(picks) === plainBefore && lit(picks) === 1);
  picks.clear();
  check('segmentedControl allowNone: clear() lights none', lit(picks) === 0 && picks.getValue() === null);
  picks.setValue('file');
  check('segmentedControl allowNone: setValue lights one again', lit(picks) === 1 && picks.getValue() === 'file');
}
{
  const both = segmentedControl({ options: VIEWS, value: 'design', fit: 'content', size: 'compact' });
  check('segmentedControl: fit and size together', has(both, 'vl-tabs--fit-content') && has(both, 'vl-tabs--compact'));
  const labelled = segmentedControl({ label: 'View', options: VIEWS, fit: 'content', size: 'compact' }) as unknown as MiniElement;
  const tabs = labelled.querySelector('.vl-tabs')!;
  check('segmentedControl: with a caption the classes go on the tabs, not the wrapper', has(tabs, 'vl-tabs--compact') && !has(labelled, 'vl-tabs--compact'));
  const cards = segmentedControl({ variant: 'cards', options: VIEWS, size: 'compact' });
  check('segmentedControl: size is for tabs; cards keep their own size', !has(cards, 'vl-tabs--compact'));
  let picked = '';
  const live = segmentedControl({ options: VIEWS, value: 'design', size: 'compact', fit: 'content', onChange: (v) => (picked = v) }) as unknown as MiniElement;
  live.querySelectorAll('.vl-tab')[2]!.click();
  check('segmentedControl compact: still picks', picked === 'file');

  const plain = mini(segmentedControl({ options: VIEWS, value: 'three', fit: 'content', size: 'compact' }));
  const named = mini(segmentedControl({ options: VIEWS, value: 'three', fit: 'content', size: 'compact', ariaLabel: 'View' }));
  check('segmentedControl ariaLabel: no name by default, as before', plain.getAttribute('aria-label') === null);
  check('segmentedControl ariaLabel: names the radio group', named.getAttribute('role') === 'radiogroup' && named.getAttribute('aria-label') === 'View');
  check('segmentedControl ariaLabel: adds the name and nothing else', norm(named).replace(' aria-label="View"', '') === norm(plain));
  const captioned = mini(segmentedControl({ label: 'View', ariaLabel: 'Views', options: VIEWS })).querySelector('.vl-tabs')!;
  check('segmentedControl ariaLabel: a caption names the group instead', captioned.getAttribute('aria-label') === null && !!captioned.getAttribute('aria-labelledby'));
}

option('chip centered', 'vl-chip--centered', (on) => chip({ label: 'Lid', pressed: true, className: 'vl-row', ...(on === undefined ? {} : { centered: on }) }));
option('generatorHeader compact', 'vl-app-header--compact', (on) =>
  generatorHeader({ title: 'Laser Studio', description: 'Pick a design.', ...(on === undefined ? {} : { compact: on }) }),
);

/* ------------------------------------------------------------- the phone layout */

{
  const shellWith = (phone: boolean | undefined, withFooter = true) => {
    const left = { header: [el('p', { text: 'name' })], scroll: [el('p', { text: 'rail' }), el('p', { text: 'more' })], footer: [el('p', { text: 'reset' })] };
    const footer = sidebarFooter({ formats: [{ id: 'svg', label: 'SVG' }], onExport() {}, onSave() {}, onLoad() {}, theme: false });
    return appShell({
      left,
      stage: [],
      right: { scroll: [el('p', { text: 'size' })], ...(withFooter ? { footer: [footer] } : {}) },
      ...(phone === undefined ? {} : { phone }),
    });
  };
  const byDefault = norm(shellWith(undefined).root);
  check('appShell phone: off by default (no vl-app--phone, no phone bar)', !byDefault.includes('vl-app--phone') && !byDefault.includes('vl-app__phone-bar'));
  check('appShell phone: turned off builds what the default builds', norm(shellWith(false).root) === byDefault);

  const narrow = window.matchMedia('(max-width: 900px)') as unknown as { set(m: boolean): void };
  narrow.set(false);
  const shell = shellWith(true);
  const root = mini(shell.root);
  const leftScroll = mini(shell.leftScroll);
  const rightScroll = mini(shell.rightScroll);
  const footer = root.querySelector('.vl-panel--right > .vl-panel__footer')!;
  const bar = footer.querySelector('.vl-app__phone-bar')!;
  const projectFooter = root.querySelector('.vl-sidebar-footer')!;
  const exportBlock = root.querySelector('.vl-export')!;
  check('appShell phone: the class is on the frame', has(root, 'vl-app--phone'));
  check('appShell phone: Settings in a bar at the start of the right footer', footer.firstElementChild === bar && bar.textContent.includes('Settings'));
  check('appShell phone: on a wide screen the footer and its export stay where they were', projectFooter.parentNode === footer && exportBlock.parentNode === projectFooter && projectFooter.firstElementChild === exportBlock);
  check('appShell phone: no inline style', styles(html(root)) === styles(byDefault));

  narrow.set(true);
  check('appShell phone: narrow, the export buttons go beside Settings', bar.firstElementChild === exportBlock && bar.children.length === 2);
  const tail = root.querySelector('.vl-app__phone-tail');
  check('appShell phone: narrow, Save and Load follow the panel’s content, just after its scroll', !!tail && projectFooter.parentNode === tail && rightScroll.nextElementSibling === tail);
  rightScroll.append(el('p', { text: 'added later' }));
  const order = root.querySelector('.vl-panel--right')!.textContent;
  check('appShell phone: narrow, content added to the scroll later still comes before them', order.indexOf('added later') < order.indexOf('Save'));

  const settingsButton = bar.querySelectorAll('button').find((b) => b.textContent.includes('Settings'))!;
  settingsButton.click();
  const sheet = mini(document.body).querySelector('.vl-drawer');
  const sheetBody = sheet?.querySelector('.vl-app__phone-sheet');
  check('appShell phone: Settings opens a drawer titled Settings', !!sheet && sheet.getAttribute('aria-label') === 'Settings');
  check('appShell phone: the drawer holds the left panel’s settings, then its footer', sheetBody?.textContent === 'railmorereset' && leftScroll.childNodes.length === 0);
  check('appShell phone: the sheet takes the focus as it opens', !!sheet && sheet.contains(miniDocument.activeElement));
  const drawers = () => mini(document.body).querySelectorAll('.vl-drawer').map((d) => d.getAttribute('aria-label')).join();
  const picker = drawer({ title: 'Symbols', content: 'A grid' });
  check('appShell phone: a picker opened from the sheet goes over it, and the sheet stays', drawers() === 'Settings,Symbols' && sheetBody?.textContent === 'railmorereset');
  picker.close();
  check('appShell phone: the sheet is still there when the picker closes', drawers() === 'Settings' && leftScroll.childNodes.length === 0);
  settingsButton.click();
  check('appShell phone: a second press opens no second drawer', mini(document.body).querySelectorAll('.vl-drawer').length === 1);
  sheet!.querySelector('.vl-drawer__close')!.click();
  const leftFooter = root.querySelector('.vl-panel--left > .vl-panel__footer')!;
  check('appShell phone: closing puts the settings back, in order', leftScroll.textContent === 'railmore' && leftFooter.textContent === 'reset' && !mini(document.body).querySelector('.vl-drawer'));

  settingsButton.click();
  narrow.set(false);
  check('appShell phone: going wide closes the drawer and puts the settings back', !mini(document.body).querySelector('.vl-drawer') && leftScroll.textContent === 'railmore');
  check('appShell phone: going wide puts the export and the footer back', footer.lastElementChild === projectFooter && projectFooter.firstElementChild === exportBlock && bar.children.length === 1);
  check('appShell phone: going wide leaves the holder empty', !!tail && tail.childNodes.length === 0);

  // A footer with more in it than the sidebar footer: on a wide screen nothing moves, at the
  // start or after a trip to a narrow screen and back.
  const note = el('p', { className: 'vl-hint', text: 'note' });
  const busy = sidebarFooter({ formats: [{ id: 'svg', label: 'SVG' }], onExport() {}, onSave() {}, onLoad() {}, theme: false });
  const withNote = appShell({ phone: true, left: { scroll: [el('p')] }, right: { scroll: [], footer: [busy, note] } });
  const noteFooter = mini(withNote.root).querySelector('.vl-panel--right > .vl-panel__footer')!;
  const roles = () => noteFooter.children.map((c) => c.className.split(' ')[0]).join();
  check('appShell phone, wide at the start: the footer keeps its order, the bar in front', roles() === 'vl-app__phone-bar,vl-sidebar-footer,vl-hint', roles());
  narrow.set(true);
  narrow.set(false);
  check('appShell phone: after narrow and back, the same order', roles() === 'vl-app__phone-bar,vl-sidebar-footer,vl-hint' && mini(busy).firstElementChild!.classList.contains('vl-export'), roles());

  const bare = shellWith(true, false);
  const made = mini(bare.root).querySelector('.vl-panel--right > .vl-panel__footer');
  check('appShell phone: with no right footer, one is made for the bar alone', !!made && made.children.length === 1 && has(made.firstElementChild, 'vl-app__phone-bar'));
  const twoCol = appShell({ right: { scroll: [] }, phone: true });
  check('appShell phone: needs a left panel; without one it does nothing', !has(twoCol.root, 'vl-app--phone') && !mini(twoCol.root).querySelector('.vl-app__phone-bar'));
}

// phoneShell: the same layout over panels an app stamped itself (the clicker's template), and
// what it returns stops it.
{
  const narrowQ = window.matchMedia('(max-width: 900px)') as unknown as { set(m: boolean): void };
  narrowQ.set(false);
  const leftScroll = el('div', { className: 'vl-panel__scroll' }, [el('p', { text: 'rail' })]);
  const leftPanel = el('aside', { className: 'vl-panel vl-panel--left' }, [leftScroll]);
  const rightScroll = el('div', { className: 'vl-panel__scroll' }, [el('p', { text: 'source' })]);
  const projectFooter = sidebarFooter({ formats: [{ id: '3mf', label: '3MF' }], onExport() {}, onSave() {}, onLoad() {}, theme: false });
  const pinned = el('div', { className: 'vl-panel__footer' }, [projectFooter]);
  const rightPanel = el('aside', { className: 'vl-panel vl-panel--right' }, [rightScroll, pinned]);
  const root = el('main', { className: 'vl-app' }, [leftPanel, el('div', { className: 'vl-stage' }), rightPanel]);
  const before = styles(html(mini(root)));
  const stop = phoneShell(root, { panel: leftPanel, scroll: leftScroll }, { panel: rightPanel, scroll: rightScroll, footer: pinned });
  const r = mini(root);
  const bar = mini(pinned).querySelector('.vl-app__phone-bar')!;
  const exportBlock = r.querySelector('.vl-export')!;
  check('phoneShell: the class is on the frame, Settings leads the pinned footer', has(r, 'vl-app--phone') && mini(pinned).firstElementChild === bar && bar.textContent.includes('Settings'));
  check('phoneShell: no inline style', styles(html(r)) === before);
  narrowQ.set(true);
  check('phoneShell: narrow, the export goes beside Settings', bar.firstElementChild === exportBlock);
  bar.querySelectorAll('button').find((b) => b.textContent.includes('Settings'))!.click();
  const sheet = mini(document.body).querySelector('.vl-drawer');
  check('phoneShell: Settings opens a drawer holding the left panel’s settings', sheet?.querySelector('.vl-app__phone-sheet')?.textContent === 'rail' && mini(leftScroll).childNodes.length === 0);
  narrowQ.set(false);
  check('phoneShell: going wide puts them back', !mini(document.body).querySelector('.vl-drawer') && mini(leftScroll).textContent === 'rail' && mini(projectFooter).firstElementChild === exportBlock);
  stop();
  narrowQ.set(true);
  check('phoneShell: stopped, the class goes and a narrow window moves nothing', !has(r, 'vl-app--phone') && mini(projectFooter).firstElementChild === exportBlock);
  narrowQ.set(false);
}


// appShell phoneKeep: header nodes kept in reach on a narrow screen, and put back on a wide one.
{
  const narrowQ = window.matchMedia('(max-width: 900px)') as unknown as { set(m: boolean): void };
  narrowQ.set(false);
  const back = el('p', { text: 'All designs' });
  const name = el('p', { text: 'Snapshot' });
  const other = el('p', { text: 'other' });
  const shell = appShell({ phone: true, phoneKeep: [back, name], left: { header: [back, name, other], scroll: [el('p')] }, right: { scroll: [el('p', { text: 'words' })] } });
  const r = mini(shell.root);
  const leftHeader = r.querySelector('.vl-panel--left > .vl-panel__header')!;
  const head = r.querySelector('.vl-panel--right > .vl-app__phone-head');
  check('appShell phoneKeep: wide, the header is as given and the holder is empty', leftHeader.textContent === 'All designsSnapshotother' && !!head && head.childNodes.length === 0);
  narrowQ.set(true);
  check('appShell phoneKeep: narrow, the kept nodes lead the right panel', !!head && head.textContent === 'All designsSnapshot' && head.nextElementSibling === mini(shell.rightScroll), head?.textContent ?? 'no holder');
  check('appShell phoneKeep: narrow, the rest of the header stays', leftHeader.textContent === 'other');
  narrowQ.set(false);
  check('appShell phoneKeep: wide again, they go back in their order', leftHeader.textContent === 'All designsSnapshotother' && head!.childNodes.length === 0, leftHeader.textContent);
  const plain = norm(appShell({ phone: true, left: { header: [el('p')], scroll: [] }, right: { scroll: [] } }).root);
  check('appShell phoneKeep: left out, no holder is made', !plain.includes('vl-app__phone-head'));
}

// galleryGrid aspect: the cards' picture shape, set on the grid; left out, the grid is as it was.
{
  const cards = () => [galleryCard({ name: 'One', onClick() {} })];
  const plain = norm(galleryGrid({ cards: cards() }));
  check('galleryGrid aspect: left out, no aspect is written', !plain.includes('--vl-gallery-aspect'));
  const portrait = galleryGrid({ cards: cards(), aspect: '4 / 5' });
  check('galleryGrid aspect: given, the grid carries it for its cards', mini(portrait).style.getPropertyValue('--vl-gallery-aspect') === '4 / 5');
  check('galleryGrid aspect: given, nothing else changes', norm(portrait).replace(/ style=\"--vl-gallery-aspect: 4 \/ 5;?\"/, '').replace(/ ?--vl-gallery-aspect: ?4 \/ 5;?/, '') === plain);
}

console.log(`\nlayout options: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
