/* The generator as a customer uses it: old projects, undo, Reset, downloads, and what will not
   fold. The same scenarios for each build where they apply; `BUILD` says which one this is. */
import { BUILD } from './page';
import { strFromU8, unzipSync } from 'fflate';
import {
  all, body, check, drag, field, files, finish, load, press, said, slider, status, type, settled, wait,
} from '../../../packages/ui-kit/tests/support/real-page';
import { shown, turn } from './viewer.stand-in';
import { sent } from './makerlab.stand-in';
import { mount } from '../src/mount';

const HOST = BUILD === 'makerlab';
const CUTS = BUILD !== 'print';
// What the app logs about a file it refuses is expected here.
console.error = () => {};
const unmount = mount(body());

/** Past the typing pause, the font, the build, and the quiet time that makes one undo step. */
const settle = () => settled(900);
const gone = (e: any): boolean => !!e && (e.hidden || e.classList?.contains('hidden') || gone(e.parentNode));
const visible = (sel: string) => all(sel).filter((e) => !gone(e));
const button = (word: string) => visible('button').find((b) => b.textContent.trim().startsWith(word));
/** Press the one Download there is, and wait for what it makes. */
async function download() {
  const out: unknown[] = HOST ? sent : files;
  const had = out.length;
  const b = button(HOST ? 'Export ' : 'Download');
  b.click();
  for (let i = 0; i < 300 && out.length === had; i++) await wait(5);
  return out.length > had ? (out.at(-1) as any) : null;
}
async function saved() {
  const had = files.length;
  press('Save');
  for (let i = 0; i < 100 && files.length === had; i++) await wait(5);
  return JSON.parse(strFromU8(files.at(-1)!.bytes));
}
const open = async (project: Record<string, unknown>) => { load(project); await settle(); };
/** Type into a slider's value box, and leave it. */
function typeSize(label: string, text: string) {
  const box = all('.vl-slider-row').find((r) => r.textContent.startsWith(label)).querySelector('.vl-val');
  box.value = text;
  box.dispatchEvent({ type: 'input' });
  box.dispatchEvent({ type: 'change' });
}
const tabs = () => visible('.vl-settings-rail button').map((b) => b.textContent.trim());
/** The headings of the settings on the right, those showing. */
const onTheRight = () => visible('.vl-section').map((s) => s.querySelector('.vl-label')?.textContent.trim()).filter((t) => t === 'Card and cutting' || t === 'Printing').join();
const MAILER = { app: 'foldbox', style: 'mailer', lengthMm: 90, widthMm: 60, heightMm: 25 };

await settle();

/* ------------------------------------------------------------ the first screen */
check('it opens on a box, framed, with the size of its blank', shown.refits[0] === true && /^196 × 196 mm blank · fits/.test(status()), status());
check('a still box is not drawn over and over', shown.options.onDemand === true);
check('one download, for the way the box is made',
  visible('button').filter((b) => /^(Download|Export )/.test(b.textContent)).map((b) => b.textContent.trim()).length === 1,
  visible('button').map((b) => b.textContent.trim()).filter((t) => /^(Download|Export )/.test(t)));
check('how it is made is on the right, not on the rail', onTheRight() === (CUTS ? 'Card and cutting' : 'Printing')
  && !['Card', 'Cutting', 'Printing'].some((t) => tabs().includes(t)), [onTheRight(), ...tabs()]);

/* ------------------------------------------------------------ settings, undo, Reset */
drag('Length', 120); await settle();
check('a slider changes the box without moving the camera', /^226 × 196 mm/.test(status()) && shown.refits.at(-1) === false, status());
press('Undo'); await settle();
check('undo puts it back, box and slider', /^196 × 196 mm/.test(status()) && slider('Length').value === '90' && shown.refits.at(-1) === false, status());
press('Redo'); await settle();
check('…and redo does it again', slider('Length').value === '120' && /^226/.test(status()));

press('Flat'); await settle();
check('the 3D view rests behind the flat one', shown.paused === true);
press('3D'); await settle();
check('…and comes back', shown.paused === false);

press('Text'); type('Words', 'IVY'); await settle();
check('words make a Font category', tabs().includes('Font'));
type('Words', 'IVYX'); press('Undo'); await settle();
check('undo takes back words typed a moment ago', field('Words').value === 'IVY', field('Words').value);

drag('Height', 40); await settle();
press('Reset'); await settle();
check('Reset puts the sizes back, frames the box and keeps the words',
  slider('Length').value === '90' && slider('Height').value === '25' && field('Words').value === 'IVY' && shown.refits.at(-1) === true);
press('Undo'); await settle();
check('…and can be undone', slider('Length').value === '120' && slider('Height').value === '40');
press('Redo'); await settle();

/* ------------------------------------------------------------ inches */
press('in'); await wait(20);
check('inches are fractions, on the sliders and in the status line', /^7 11\/16 × 7 11\/16" blank/.test(status()), status());
typeSize('Length', '13/16"'); await settle();
check('13/16 is thirteen sixteenths, not 1 3/16', slider('Length').value === '21', slider('Length').value);
typeSize('Length', '3 1/2'); await settle();
check('…and 3 1/2 is three and a half', slider('Length').value === '89', slider('Length').value);
press('mm'); await settle();

/* ------------------------------------------------------------ downloads */
drag('Length', 100);
const first = await download();
if (HOST) {
  check('an export straight after an edit is that edit', /100x60x25/.test(JSON.stringify(first?.artifacts)), first?.artifacts);
} else if (CUTS) {
  check('a download straight after an edit is that edit', first?.name === 'mailer-box-100x60x25.zip', first?.name);
  check('…with the files it always held', Object.keys(unzipSync(first.bytes)).join() === 'mailer-box-100x60x25.svg,mailer-box-100x60x25.dxf,mailer-box-100x60x25.lac,README.txt', Object.keys(unzipSync(first.bytes)));
} else {
  check('a download straight after an edit is that edit', first?.name === 'mailer-100x60x25-printable.3mf', first?.name);
}
// MakerLab has its own license line: a window with a link that cannot open is not shown there.
check('the license window opens after the first download', (all('.vl-license-header').length === 1) === !HOST, all('.vl-license-header').length);
await settle();

if (CUTS) {
  const refits = shown.refits.length;
  press('3D print it'); await settle();
  check('switching to printing leaves the camera, and the settings on the right and the download follow',
    !shown.refits.slice(refits).includes(true) && onTheRight() === 'Printing' && /3MF/.test(button(HOST ? 'Export ' : 'Download').textContent), onTheRight());
  const printed = await download();
  check('…to a 3MF', HOST ? !!printed && printed !== first : /-printable\.3mf$/.test(printed?.name), printed?.name);
  press('Cut from card'); await settle();
}

if (!HOST) {
  /* ---------------------------------------------------------- projects */
  await open({ ...MAILER, window: true, windowFace: 'ml-front', heightMm: 8 });
  const made = files.length;
  const refused = await download();
  check('a box that would not fold is not downloaded, and the reason is on the right',
    refused === null && files.length === made && visible('.fb-notes')[0].textContent.includes('no room for a window'), visible('.fb-notes')[0].textContent);

  await open(MAILER);
  check('a project from the first version opens as the same box, framed', /^196 × 196 mm/.test(status()) && shown.refits.slice(-2).includes(true), status());
  check('…with nothing to undo', all('button').find((b) => b.getAttribute('aria-label')?.startsWith('Undo')).disabled === true);
  drag('Width', 70); await settle();
  check('…and the next change leaves the camera', shown.refits.at(-1) === false);

  load({ ...MAILER, logo: 'text', logoText: 'HI' }); await wait(30); turn(); await settle();
  check('someone turning the box keeps their angle when the project lands', shown.refits.at(-1) === false);

  const before = await saved();
  await open({ app: 'name-keychain', style: 'mailer', lengthMm: 40, widthMm: 40, heightMm: 40 });
  check("another generator's file is refused", (await saved()).lengthMm === before.lengthMm && /another generator/.test(said()), said());

  await open({
    ...MAILER, style: 'cube', lengthMm: 'big', widthMm: 9000, heightMm: null, foldMode: 'score', machineId: 'h2d-blade',
    logoSvgModes: 'x', logoRotation: 45, hangTab: 'double', caliperMm: 99, layerHeightMm: 0.21, units: 'miles', stockId: 7,
  });
  const safe = await saved();
  check('a damaged project opens with safe values', safe.style === 'mailer' && safe.lengthMm === 90 && safe.widthMm === 260 && safe.heightMm === 25
    && safe.foldMode === 'perf' && safe.logoRotation === 0 && safe.hangTab === 'none' && safe.caliperMm === 2 && safe.layerHeightMm === 0.2
    && safe.units === 'mm' && safe.stockId === 'card300' && Object.keys(safe.logoSvgModes).length === 0, safe);

  await open({ ...MAILER, logo: 'text', logoText: 'HI', logoFont: 'gone' });
  check('a font that is not here falls back, and it says so', (await saved()).logoFont === 'anton' && /does not have the font/.test(said()), said());

  await open({ ...MAILER, makeMode: 'print', sheetId: 'plate-a1mini' });
  check('a printed project keeps its plate', (await saved()).sheetId === 'plate-a1mini' && shown.plate === 'a1mini', shown.plate);
  await open({ ...MAILER, makeMode: 'print', sheetId: 'a4' });
  check('a sheet of card under a printed box becomes a plate', (await saved()).sheetId === 'plate-256');

  await open({ ...MAILER, style: 'sleeve' });
  if (!CUTS) check('a structure this build does not have opens as a mailer', (await saved()).style === 'mailer');

  /* ---------------------------------------------------------- a pick another box does not have */
  await open({ ...MAILER, style: 'cake-box', window: true, windowFace: 'cb-front' });
  check('the window list shows the panel the window is on', field('Window on').value === 'cb-front', field('Window on').value);
  await open({ ...MAILER, style: 'cake-box', window: true });
  check('a list showing its choices is not a change to undo', all('button').find((b) => b.getAttribute('aria-label')?.startsWith('Undo')).disabled === true && (await saved()).windowFace === '');
} else {
  check('MakerLab shows no Save or Load of its own', !button('Save') && !button('Load'));
}

/* ------------------------------------------------------------ taken down */
const drawn = shown.refits.length;
type('Words', 'LATE');
unmount();
await settle();
check('nothing is built after it is taken down', shown.refits.length === drawn && body().children.length === 0);

finish();
