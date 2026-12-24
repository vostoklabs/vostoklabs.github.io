/*
  The real mount(), driven in node the way a customer drives it: open a project, undo, Reset, Fit
  test, Download.

    node tests/mount.test.mjs [another copy of mount.js]

  Everything runs as it ships but what draws (support/mount-bundle.mjs).
*/
import { bundleMount } from './support/mount-bundle.mjs';

let failed = 0;
const check = (name, ok, got = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  (got ${got})`}`);
};
const warn = console.warn;
console.warn = (...a) => { if (!String(a[0]).includes('Multiple instances of Three')) warn(...a); };

const { mount, openPage, camera, setPhone, wait, until, holdFiles } = await bundleMount({ mountFile: process.argv[2] });
const page = openPage(mount);
await page.settle();

/** A project as Save writes it, without the outline it also carries. */
const saved = async () => { const s = await page.save(); delete s.legend; return s; };
const first = await saved();
const project = (fields) => ({ ...first, ...fields });
const value = (id) => Number(page.find(`#${id}`).value);
const turn = () => Number(page.slider('Rotation').value);
const text = (word) => ({ fontId: 'helvetiker-regular', legendSource: { type: 'letter', text: word, fontId: 'helvetiker-regular' } });

// ------------------------------------------------------------------------------ a wide key
{
  const wide = { unit: '6_25u-spacebar', size: 40, offx: -20, offy: 1, ...text('SPACE') };
  await page.load(project(wide));
  let s = await saved();
  check('a spacebar project opens on a small key with its size', s.size === 40, s.size);
  check('…and its position', s.offx === -20 && s.offy === 1, `${s.offx}, ${s.offy}`);
  check('…on the spacebar', s.unit === '6_25u-spacebar', s.unit);
  check('…and the number box shows the position', page.find('#offxNum').value === '-20' || Number(page.find('#offxNum').value) === -20, page.find('#offxNum').value);

  await page.load(project({}));
  s = await saved();
  check('back on a small key: its own size and position', s.unit === '1u' && s.size === first.size && s.offx === 0, `${s.unit} ${s.size} ${s.offx}`);

  // A size the profile on screen does not have at all.
  await page.load(project({ profile: 'choc-v1', unit: '1_5u', size: 7, depth: 0.4 }));
  await page.load(project({ unit: '2u-1stem', size: 13, offx: 9, legendSource: { type: 'icon', name: 'camera' } }));
  s = await saved();
  check('a size the last profile lacks still opens', s.unit === '2u-1stem' && s.size === 13 && s.offx === 9, `${s.unit} ${s.size} ${s.offx}`);

  // More than the cap can take is held to the cap.
  await page.load(project({ offx: 400 }));
  check('a position off the cap is held to its edge', value('offx') === Number(page.find('#offx').max), value('offx'));

  // A hand on the slider while the project is still loading.
  const release = holdFiles();
  await page.load(project({ ...wide, profile: 'thocky-profile', legendSource: { type: 'icon', name: 'anchor' }, size: 9 }), { settled: false });
  await until(() => page.find('#unitSelect').disabled, 'the cap on its way');
  page.input('#offx', 3);
  release();
  await page.settle();
  check('moving the legend while a project loads keeps the move', value('offx') === 3, value('offx'));
}

// ---------------------------------------------------------------- a keycap this version lacks
{
  await page.load(project({ profile: 'low-profile', size: 7 }));
  const before = page.toasts().length;
  await page.load(project({ profile: 'from-the-future', unit: '1u', size: 6 }));
  let s = await saved();
  const said = page.toasts().slice(before).join(' ');
  check('an unknown keycap is said', /keycap is not in this version/.test(said), said || 'nothing');
  check('…the keycap on screen stays', s.profile === 'low-profile' && s.unit === '1u', `${s.profile} ${s.unit}`);
  check('…and the rest of the project opens', s.size === 6, s.size);

  const again = page.toasts().length;
  await page.load(project({ unit: '9u' }));
  s = await saved();
  check('an unknown size is said and opens on 1u', /keycap size is not in this version/.test(page.toasts().slice(again).join(' ')) && s.unit === '1u' && s.profile === 'standard-profile', `${s.profile} ${s.unit}`);

  const quiet = page.toasts().length;
  await page.load(project({}));
  check('a known keycap says nothing', page.toasts().length === quiet, page.toasts().slice(quiet).join(' '));
}

// --------------------------------------------------------------- old files and strange files
{
  // From before sources, stems, shapes and heights were saved.
  await page.load({ size: 6, depth: 0.4, rot: 15, offx: 1, offy: -1, capColor: '#2b6cb0', logoColor: '#f6e05e', profile: 'standard-profile', unit: '1u' });
  const s = await saved();
  check('a project from an old version opens', s.size === 6 && s.rot === 15 && s.offx === 1 && s.offy === -1 && s.capColor === '#2b6cb0', JSON.stringify(s).slice(0, 160));
  await page.load({ app: 'another-generator', size: 3, depth: 1, rot: 0 });
  check('another generator\'s project changes nothing', JSON.stringify(await saved()) === JSON.stringify(s));
  await page.load('not a project');
  check('nor does a file that is not a project', JSON.stringify(await saved()) === JSON.stringify(s));
}

// ----------------------------------------------------------------------------- undo and Reset
{
  await page.load(project({}));
  page.input(page.slider('Rotation'), 45);
  await page.settle();
  check('a change can be undone', !page.button('Undo (Ctrl+Z)').disabled);
  page.button('Undo (Ctrl+Z)').click();
  await page.settle();
  check('undo puts the turn back', turn() === 0, turn());
  page.button('Redo (Ctrl+Shift+Z)').click();
  await page.settle();
  check('redo brings it again', turn() === 45, turn());

  await page.load(project({ unit: '6_25u-spacebar', size: 40, offx: -20, ...text('SPACE') }));
  await page.load(project({}));
  page.button('Undo (Ctrl+Z)').click();
  await page.settle();
  const s = await saved();
  check('undo back to a wide key brings its size and position', s.unit === '6_25u-spacebar' && s.size === 40 && s.offx === -20, `${s.unit} ${s.size} ${s.offx}`);

  const reset = page.button('Reset');
  check('Reset is there, under the settings', !!reset && page.shows(reset) && !!reset.closest('.vl-panel--left .vl-panel__footer'));
  reset.click();
  await page.settle();
  check('Reset puts everything back as the session started', JSON.stringify(await saved()) === JSON.stringify(first), JSON.stringify(await saved()));
  check('…and has nothing left to do', page.button('Reset').disabled);
}

// --------------------------------------------------------------------------------- Fit test
{
  const tab = (label) => page.all('.vl-settings-rail button').find((b) => b.textContent.trim() === label);
  const before = await camera();
  const blank = page.find('#exportBlank');
  const bump = page.find('#homingBumpRow');
  check('the homing bump is on offer', page.shows(bump));
  check('Export blank keycap is by Download', !!blank.closest('.vl-sidebar-footer') && page.shows(blank));

  page.button('Fit test').click();
  await wait(60);
  check('Fit test frames the stems', (await camera()) !== before);
  globalThis.__drawn.camera.position.x += 5; // the customer turns the row
  await wait(60);
  const inFit = await camera();
  for (const name of ['Legend', 'Style', 'Font']) check(`…without the ${name} category`, !page.shows(tab(name)));
  check('…nor the legend picker', !page.shows(page.find('.legend-section')));
  check('…nor the blank export', !page.shows(blank));
  check('…nor the homing bump', !page.shows(bump));
  check('…with Keycap and Colors still there', page.shows(tab('Keycap')) && page.shows(tab('Colors')));
  check('nothing is greyed', page.all('[inert]').length === 0 && page.all('.kc-fit-locked').length === 0);

  page.all('button').find((b) => b.getAttribute('aria-label') === 'Increase Stem fit tolerance').click();
  await wait(120);
  check('a new clearance does not move the camera', (await camera()) === inFit);
  const drawnBefore = page.status();
  page.all('#fitTestStepMount button').pop().click();
  await wait(120);
  check('the step changes the row', page.status() !== drawnBefore || (await saved()).stemTol !== 0, page.status());
  check('nor does a new step', (await camera()) === inFit);
  page.find('#profileSelect').value = 'low-profile';
  page.find('#profileSelect').dispatchEvent({ type: 'change' });
  await page.settle();
  check('nor a cap of the same size', (await camera()) === inFit);

  const fit = await page.download();
  check('Download gives the fit test', /fit/i.test(fit?.name ?? ''), fit?.name);

  page.all('button').filter((b) => b.textContent.trim() === 'Keycap').pop().click();
  await page.settle();
  check('Keycap again: the camera is where it was', (await camera()) === before, `${await camera()} / ${before}`);
  check('…and the legend settings are back', ['Legend', 'Style'].every((n) => page.shows(tab(n))) && page.shows(page.find('.legend-section')) && page.shows(blank));
}

// ----------------------------------------------------------------------------------- Colors
{
  await page.load(project({}));
  const color = page.find('#logoColorLabel');
  check('a flush legend has a color to pick', page.shows(color));
  await page.load(project({ single: true }));
  check('an engraved one has none', !page.shows(color));
}

// --------------------------------------------------------------------------------- Download
{
  await page.load(project({}));
  const a = await page.download();
  page.input(page.slider('Rotation'), 90);
  const b = await page.download(); // straight away, before the preview has caught up
  await page.settle();
  const c = await page.download();
  const bytes = async (f) => Buffer.from(f.data.arrayBuffer ? await f.data.arrayBuffer() : f.data);
  const [x, y, z] = await Promise.all([a, b, c].map(bytes));
  check('a download straight after an edit has the edit', x.length !== y.length || !x.equals(y));
  check('…the same file as after waiting', y.length === z.length, `${y.length} / ${z.length}`);

  const files = (globalThis.__downloads ??= []).length;
  const nudges = globalThis.__nudges;
  const blankFile = await page.download(page.find('#exportBlank'));
  check('Export blank keycap gives the bare cap', /blank/i.test(blankFile?.name ?? ''), blankFile?.name);
  check('…and brings the licence reminder', globalThis.__nudges === nudges + 1, `${nudges} → ${globalThis.__nudges}`);
  check('no other file came out', globalThis.__downloads.length === files);
}

// -------------------------------------------------------------------------------- the phone
{
  await page.load(project({ rot: 10 }));
  setPhone(true);
  await wait(20);
  const bar = page.find('.vl-panel--right .vl-panel__footer');
  check('on a phone Download is in the pinned bar', bar.contains(page.find('.vl-export')));
  check('…beside a Settings button', !!page.button('Settings'));
  page.button('Settings').click();
  await wait(20);
  const rail = page.find('.vl-settings-rail');
  check('Settings opens the settings outside the page frame', !!rail && !page.container.contains(rail));
  await page.load(project({ unit: '2u-1stem', size: 13, offx: 9, homingBump: false }));
  const s = await saved();
  check('a project opens there too', s.unit === '2u-1stem' && s.size === 13 && s.offx === 9, `${s.unit} ${s.size} ${s.offx}`);
  const f = await page.download();
  check('and downloads', !!f && /3mf$/.test(f.name), f?.name);
  setPhone(false);
  await wait(20);
  check('a wide window has the settings back in their panel', page.container.contains(page.find('.vl-settings-rail')));
  setPhone(true);
  page.button('Settings').click();
  page.unmount();
  check('closing the generator leaves nothing behind', !page.find('.vl-settings-rail') || page.container.contains(page.find('.vl-settings-rail')));
}

// ----------------------------------------------- a project opened before the app has settled
{
  const wide = { unit: '2u-1stem', size: 13, offx: 9, legendSource: { type: 'icon', name: 'camera' } };
  const state = async (p) => { const s = await p.save(); delete s.legend; return JSON.stringify(s); };
  const opens = async (when, p) => {
    await p.settle();
    const s = JSON.parse(await state(p));
    check(`a project opened ${when} opens`, s.unit === '2u-1stem' && s.size === 13 && s.offx === 9 && s.legendSource.name === 'camera', JSON.stringify(s));
    check('…and can be undone', !p.button('Undo (Ctrl+Z)').disabled && !p.button('Reset').disabled);
    p.button('Reset').click();
    await p.settle();
    check('…and Reset goes back to the opening keycap', (await state(p)) === JSON.stringify(first), await state(p));
    p.button('Undo (Ctrl+Z)').click();
    await p.settle();
    check('…which can be undone too', JSON.parse(await state(p)).unit === '2u-1stem');
    p.unmount();
    p.container.remove();
  };

  const quick = openPage(mount);
  await until(() => quick.status().startsWith('Ready'), 'the opening keycap');
  await quick.load(project(wide), { settled: false });
  await opens('straight after the first carve', quick);

  const release = holdFiles();
  const early = openPage(mount);
  await early.load(project(wide), { settled: false });
  await wait(50);
  release();
  await opens('before the keycaps are in', early);

  // The one a host opens the session with is how it started.
  let app;
  const params = project(wide);
  for (const [how, host] of [
    ['opened by the app', { initialProjectId: () => 'p1', loadProject: async () => ({ id: 'p1', name: 'Mine', params }) }],
    ['opened by the host', { initialProjectId: () => 'p1', registerProject: (api) => { app = api; } }],
  ]) {
    app = null;
    const hosted = openPage(mount, host);
    if (app) { await until(() => hosted.status().startsWith('Ready'), 'the opening keycap'); app.applyState(params); }
    await hosted.settle();
    check(`a session's own project (${how}) is its start`, hosted.button('Reset').disabled && hosted.button('Undo (Ctrl+Z)').disabled && hosted.find('#unitSelect').value === '2u-1stem');
    hosted.input(hosted.slider('Rotation'), 45);
    await hosted.settle();
    hosted.button('Reset').click();
    await hosted.settle();
    check('…so Reset goes back to it', Number(hosted.slider('Rotation').value) === 0 && hosted.find('#unitSelect').value === '2u-1stem' && Number(hosted.find('#offx').value) === 9);
    hosted.unmount();
    hosted.container.remove();
  }
}

console.log(failed ? `\n${failed} failed` : '\nmount: all passed');
process.exit(failed ? 1 : 0);
