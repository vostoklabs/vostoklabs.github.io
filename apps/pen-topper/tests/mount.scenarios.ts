/*
  Scenarios for mount.test.mjs: settings that come from anywhere but a control (a project file, a
  share link, a desktop host, undo, Reset) reach every control and the model or are refused, a set
  of names follows them, and a download is what is on the screen.
*/
import { strFromU8, unzipSync } from 'fflate';
import Module from 'manifold-3d';
import {
  all, answerWith, asked, body, check, drag, failing, field, files, finish, load, press, said, setHash, slider, status, type, settled, wait,
} from '../../../packages/ui-kit/tests/support/real-page';
import { shown } from '../../../packages/ui-kit/tests/support/viewer.stand-in';
import { buildTopper } from '../src/geometry/buildTopper';
import { mount } from '../src/mount';
import oldProject from './fixtures/project-old.json';

const wasm = await Module();
wasm.setup();
answerWith((r) => buildTopper(wasm, r.textContours, r.params));
// What the app logs about a file it refuses, or a build that failed, is expected here.
console.error = () => {};

// The stand-in document sends events of its own kind: node's own cannot be given a target.
(globalThis as any).Event = class { constructor(readonly type: string) {} };

const built = () => asked.at(-1).params;
/** Past the debounce, the build, and the quiet time that makes one undo step. */
const settle = () => settled(450);
/** Until the status line says this: a set takes as long as its names. */
async function until(says: RegExp) {
  for (let i = 0; i < 1500 && !says.test(status()); i++) await wait(10);
}
const differs = (got: any, want: any) => Object.keys(want).filter((k) => got[k] !== want[k]);
/** A pen that is no longer in the list is a size of its own; a rib from before is the new Normal. */
const upgraded = { ...oldProject, pen: 'custom', fit: 'normal', ribHeight: 0.3 };
const shownHints = () => all('.vl-hint').filter((h) => !h.hidden).map((h) => h.textContent).join(' | ');
const button = (label: string) => all('button').find((b) => b.textContent.trim() === label);
async function download() {
  const n = files.length;
  press('Download 3MF');
  for (let i = 0; i < 1500 && files.length === n; i++) await wait(10);
  return files.at(-1)!;
}
const PAUSES = 'Metadata/custom_gcode_per_layer.xml';
function read(bytes: Uint8Array) {
  const entries = unzipSync(bytes);
  const profile = JSON.parse(strFromU8(entries['Metadata/project_settings.config']!));
  return {
    filaments: profile.filament_colour.length,
    layer: profile.layer_height,
    pauses: [...strFromU8(entries[PAUSES] ?? new Uint8Array()).matchAll(/top_z="([\d.]+)"/g)].map((m) => Number(m[1])),
    objects: [...strFromU8(entries['Metadata/model_settings.config']!).matchAll(/<object [^>]*>\s*<metadata key="name" value="([^"]*)"/g)].map((m) => m[1]),
  };
}

/* ------------------------------------------------------------ one topper */
let unmount = mount(body());
await settle();
check('it opens on the default topper, framed', built().name === 'Alex' && shown.refits.join() === 'true', shown.refits);
check('…and says its size and colors', /^[\d.]+ × [\d.]+ × [\d.]+ mm · 2 colors$/.test(status()), status());

load(oldProject);
await settle();
check('a project from before the app id opens with every value', !differs(built(), upgraded).length, differs(built(), upgraded));
check('…on its controls', slider('Letter height').value === '11.5' && slider('Pen width').value === '11' && slider('Pen angle').value === '-40' && field('Second line').value === 'Room 4');
check('…with its symbol in the text', field('Name').value === oldProject.name);
check('…with the camera on it', shown.refits.at(-1) === true);
drag('Hole wall', 2.4);
await settle();
check('one slider after a load changes that setting alone', !differs(built(), { ...upgraded, wallThickness: 2.4 }).length);
check('…without moving the camera', shown.refits.at(-1) === false);

press('Undo');
await settle();
check('undo puts it back, model and slider', built().wallThickness === 1.8 && slider('Hole wall').value === '1.8');
press('Redo');
await settle();
check('…and redo does it again', built().wallThickness === 2.4 && slider('Hole wall').value === '2.4');

press('Save');
await wait(20);
const saved = files.at(-1)!;
const savedJson = JSON.parse(strFromU8(saved.bytes));
check('Save writes the settings under the names they have always had', saved.name === `${oldProject.name}-topper.json` && !Object.keys(oldProject).some((k) => !(k in savedJson)) && savedJson.app === 'pen-topper', saved.name);

press('Reset');
await settle();
check('Reset puts the settings back and keeps the text', built().size === 13 && built().name === oldProject.name && built().secondLine === 'Room 4');
check('…with the camera on it', shown.refits.at(-1) === true);
press('Undo');
await settle();
check('…and undo takes it back', built().size === 11.5 && built().wallThickness === 2.4);
press('Reset');
load(savedJson);
await settle();
check('what Save wrote opens as it was', !differs(built(), { ...upgraded, wallThickness: 2.4 }).length);

const before = asked.length;
load({ app: 'house-number', name: 'x', font: 'anton' });
await settle();
load({ width: 40, height: 20 });
await settle();
check("another generator's file is refused, and nothing changes", asked.length === before && /saved by another generator/.test(said()) && /not a project file/.test(said()), said());

load({ ...oldProject, size: 400, boldness: 'very', layout: 'sideways', plateColor: 'red', boreClearance: 99, layerHeight: -1, secondLine: 7 });
await settle();
check('a value out of range is held to its slider, in the model too', built().size === 26 && slider('Letter height').value === '26' && built().boreClearance === 1 && built().layerHeight === 0.08);
check('…and one of the wrong kind is the default', built().boldness === 0 && built().layout === 'horizontal' && built().plateColor === '#1d2027' && built().secondLine === '');
load({ ...oldProject, fit: 'none', ribCount: 0 });
await settle();
check('a project saved with no grip still has none', built().ribCount === 0 && slider('Grip ribs').value === '0', built().ribCount);
load({ ...oldProject, font: 'custom-gone' });
await settle();
check('a font that is not here falls back, and it says so', built().font === 'luckiest-guy' && /uses a font of your own/.test(said()));

/* ------------------------------------------------------------ the pen */
press('Reset');
field('Fits').value = 'hex-pencil';
field('Fits').dispatchEvent({ type: 'change' });
await settle();
check('a hex pencil brings its size and its hole', built().barrelDia > 7.9 && built().holeShape === 'hex' && /sharpened end/.test(shownHints()), shownHints());
const normal = built().ribHeight;
press('Snug');
await settle();
const snug = built().ribHeight;
press('Loose');
await settle();
check('the three fits are three rib heights', snug > normal && normal > built().ribHeight && slider('Rib height').value === String(built().ribHeight), [snug, normal, built().ribHeight]);
drag('Grip ribs', 0);
await settle();
check('with no ribs there is no rib height to choose', all('.vl-slider-row').find((r) => r.textContent.startsWith('Rib height')).hidden);

/* ------------------------------------------------------------ symbols */
press('Reset');
type('Name', 'Alex');
type('Second line', '');
field('Name').setSelectionRange(4, 4);
press('Insert symbol');
await wait(200);
const tiles = () => all('.vl-symbol-library__tile');
for (const i of [0, 1]) {
  tiles()[i].click();
  await wait(200);
}
check('two symbols go in one after the other, with the window still open', /^Alex[\uE000-\uF8FF]{2}$/.test(field('Name').value) && tiles().length > 0, field('Name').value.length);
await settle();
check('…and into the model', built().name === field('Name').value, [built().name, status()]);
const symbolRow = () => all('.vl-slider-row').find((r) => r.textContent.startsWith('Symbol position'));
check('…with a position to set', !symbolRow().hidden);
press('Done');
await wait(50);

/* ------------------------------------------------------------ problems, downloads */
type('Name', 'Ivy');
let file = await download();
check('a download straight after typing is the topper just typed', file.name === 'ivy-pen-topper.3mf' && built().name === 'Ivy', file.name);
check('…with a filament for each color, and no pause', read(file.bytes).filaments === 2 && !read(file.bytes).pauses.length);
check('…and the license window opens', all('.vl-license-prompt').length === 1);
press('By hand');
await settle();
const says = /The printer pauses at ([\d.]+) mm for the letters\./;
check('changing by hand says where the printer pauses', says.test(shownHints()), shownHints());
let one = read((await download()).bytes);
let at = Number(says.exec(shownHints())![1]);
check('…and the file pauses before the layer that starts there, on one filament', one.filaments === 1 && one.pauses.length === 1 && Math.abs(one.pauses[0]! - at - 0.2) < 1e-6, [one, at]);
drag('Layer height', 0.12);
await settle();
one = read((await download()).bytes);
at = Number(says.exec(shownHints())![1]);
check('…at another layer height too, which the file then carries', one.layer === '0.12' && Math.abs(one.pauses[0]! - at - 0.12) < 1e-6 && Math.abs((at - 0.2) / 0.12 - Math.round((at - 0.2) / 0.12)) < 1e-6, [one, at]);

let count = files.length;
type('Name', '   ');
press('Download 3MF');
await settle();
check('a topper with no letters is not downloaded, and it says why', files.length === count && /There are no letters to print/.test(status()), status());
type('Name', 'I愛vy');
drag('Hole wall', 1);
await settle();
check('two problems are both on the screen', /every letter/.test(status()) && /can crack/.test(status()), status());
failing.next = 1;
drag('Hole wall', 2);
press('Download 3MF');
await settle();
check('a build that fails says so and stops the download', files.length === count && /Could not build the model/.test(status()), status());
press('Reset');
type('Name', 'Alex');
await settle();
check('…and the next change builds again', /2 colors$/.test(status()), status());

/* ------------------------------------------------------------ a set of names */
async function makeSet(names: string[]) {
  press(button('Change the names') ? 'Change the names' : 'Make a set of names');
  const area = all('textarea')[0];
  area.value = names.join('\n');
  area.dispatchEvent({ type: 'input' });
  press('Make the set');
}
const students = (n: number) => Array.from({ length: n }, (_, i) => `Student ${i + 1}`);
await makeSet(['Ada', 'Eve', 'Olivia']);
await until(/toppers on/);
check('a set of names is on one plate, framed', /^3 toppers on 1 plate · 2 colors$/.test(status()) && shown.refits.at(-1) === true && shown.parts.length === 6, status());
file = await download();
check('…and downloads as one object for each name', read(file.bytes).objects.map((o) => o!.split(' ')[0]).join() === 'Ada,Eve,Olivia', [file.name, read(file.bytes).objects]);
const stem = file.name;

let from = asked.length;
drag('Letter height', 9);
file = await download();
check('a setting changes every topper of the set, and a download straight after waits for it', file.name === stem && asked.slice(from).map((a) => `${a.params.name} ${a.params.size}`).join() === 'Ada 9,Eve 9,Olivia 9', asked.slice(from).map((a) => a.params.name));
check('…without moving the camera', shown.refits.at(-1) === false);
await settle();
press('Undo');
await download();
check('…and undo changes them back, still a set', built().size === 13 && built().name === 'Olivia' && /^3 toppers/.test(status()), built().size);

press('By hand');
await settle();
one = read((await download()).bytes);
check('a set changed by hand carries the pause too', one.filaments === 1 && one.pauses.length === 1, one);
press('With an AMS');

drag('Letter height', 24);
await makeSet(students(16));
await until(/^16 toppers on/);
const plates = Number(/on (\d+) plates/.exec(status())?.[1]);
check('a big set takes more than one plate', plates > 1, status());
file = await download();
const zipped = Object.entries(unzipSync(file.bytes));
check('…and downloads as a file for each', /\.zip$/.test(file.name) && zipped.length === plates && zipped.every(([n]) => /-plate-\d+\.3mf$/.test(n)), zipped.map(([n]) => n));
check('…with every name in one of them', zipped.flatMap(([, b]) => read(b).objects).length === 16);

all('.vl-plate-picker__item').find((b) => /A1 mini/.test(b.textContent)).click();
await download();
check('…and is laid out again for the plate that is picked', Number(/on (\d+) plates/.exec(status())?.[1]) > plates, status());

/** The heights the toppers were made at since `from`, and how many of each. */
const made = () => asked.slice(from).reduce((n, a) => ({ ...n, [a.params.size]: (n[a.params.size] ?? 0) + 1 }), {} as Record<string, number>);
from = asked.length;
drag('Letter height', 9.5);
await wait(200);
drag('Letter height', 10);
await download();
check('a change while the set is made starts it again', made()['9.5']! > 0 && made()['9.5']! < 16 && made()['10'] === 16, made());

from = asked.length;
drag('Letter height', 8);
await wait(300);
press('Cancel');
await settle();
await settle();
check('Cancel stops a set, and leaves the one topper', made()['8']! < 16 && built().name === 'Alex' && / mm · 2 colors$/.test(status()), [made(), status()]);

await makeSet(['Ada', 'Eve']);
await until(/^2 toppers/);
load(oldProject);
await settle();
check('a project opened over a set is the topper on the screen', built().name === oldProject.name && / mm · 3 colors$/.test(status()) && shown.refits.at(-1) === true, status());
file = await download();
check('…and in the download', /^ann-+pen-topper\.3mf$/.test(file.name), file.name);
unmount();
check('unmounting leaves the page empty', body().childNodes.every((n: any) => !n.classList?.contains('vl-app')));

/* ------------------------------------------------------------ a share link, and a host */
setHash(oldProject);
unmount = mount(body());
await settle();
check('a share link opens the same design', !differs(built(), upgraded).length, differs(built(), upgraded));
unmount();
setHash(null);

let adapter: any;
let kept: any;
unmount = mount(body(), {
  registerProject: (a: unknown) => { adapter = a; },
  exportToLibrary: async (f: unknown) => { kept = f; return { indexed: true }; },
} as never);
await settle();
await adapter.applyState(oldProject);
await settle();
check('a host opens a stored project', !differs(built(), upgraded).length && slider('Letter height').value === '11.5');
check('…and gets the settings back as it gave them', !differs(adapter.getState(), upgraded).length && !('app' in adapter.getState()), differs(adapter.getState(), upgraded));
check('…with no Save button of our own beside its own', !button('Save'));
count = files.length;
press('Download 3MF');
await settle();
check('…and the download goes to its library', files.length === count && /pen-topper\.3mf$/.test(kept?.name), kept?.name);
unmount();

finish();
