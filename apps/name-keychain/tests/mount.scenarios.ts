/*
  Scenarios for mount.test.mjs: settings that come from anywhere but a control (a project file, a
  share link, a desktop host, undo, Reset) reach every control and the model, or are refused.
*/
import { strFromU8, unzipSync } from 'fflate';
import { symbolById } from '@vostok/symbols';
import {
  all, answerWith, asked, body, check, drag, field, files, finish, load, press, said, setHash, slider, status, type, settled, wait,
} from '../../../packages/ui-kit/tests/support/real-page';
import { shown } from '../../../packages/ui-kit/tests/support/viewer.stand-in';
import Module from 'manifold-3d';
import { buildKeychain } from '../src/geometry/buildKeychain';
import { mount } from '../src/mount';
import oldProject from './fixtures/project-old.json';

const wasm = await Module();
wasm.setup();
answerWith((r) => buildKeychain(wasm, r.textContours, r.params));
// What the app logs about a file it refuses is expected here.
console.error = () => {};

const built = () => asked.at(-1).params;
/** Past the debounce, the build, and the quiet time that makes one undo step. */
const settle = () => settled(450);
/** Settings as the worker names them: the colours have names of their own there. */
const asBuilt = (s: any) => {
  const { plate, halo, text, haloOn, chamferOn, chamfer, symbolSet, app, line2Align, ...rest } = s;
  return { ...rest, plateColor: plate, haloColor: halo, textColor: text, chamfer: chamferOn ? chamfer : 0 };
};
const differs = (got: any, want: any) => Object.keys(want).filter((k) => got[k] !== want[k]);
const heart = symbolById('material:favorite')!.char!;
const upgraded = { ...oldProject, name: `Ann ${heart}` };

let unmount = mount(body());
await settle();
check('it opens on the default keychain, framed', built().name === 'Name' && shown.refits.join() === 'true', shown.refits);
check('…and says its size and colours', /^[\d.]+ × [\d.]+ × 4\.4 mm · 3 colors$/.test(status()), status());

load(oldProject);
await settle();
check('a project from before the app id opens with every value', !differs(built(), asBuilt(upgraded)).length, differs(built(), asBuilt(upgraded)));
check('…on its controls', slider('Letter height').value === '21' && slider('Border width').value === '3.1' && slider('Tab angle').value === '135' && field('Second line').value === 'Rocket' && field('Name').value === `Ann ${heart}`);
check('…with the camera on it', shown.refits.at(-1) === true);
check('…and where to pause, since it is printed by hand', body().textContent.includes('The printer pauses at 2.6 mm for the outline, then at 3.2 mm for the letters.'));
drag('Letter thickness', 2);
await settle();
check('one slider after a load changes that setting alone', !differs(built(), { ...asBuilt(upgraded), textThickness: 2 }).length);
check('…without moving the camera', shown.refits.at(-1) === false);

press('Undo');
await settle();
check('undo puts it back, model and slider', built().textThickness === 1.2 && slider('Letter thickness').value === '1.2');
press('Redo');
await settle();
check('…and redo does it again', built().textThickness === 2 && slider('Letter thickness').value === '2');

press('Save');
await wait(20);
const saved = files.at(-1)!;
const savedJson = JSON.parse(new TextDecoder().decode(saved.bytes));
check('Save writes the settings under the names they have always had', saved.name === 'ann--project.json' && !Object.keys(oldProject).some((k) => !(k in savedJson)), saved.name);
check('…and says which generator saved it', savedJson.app === 'name-keychain');

press('Reset');
await settle();
check('Reset puts the settings back and keeps the text', built().size === 18 && built().name === `Ann ${heart}` && built().secondLine === 'Rocket');
check('…with the camera on it', shown.refits.at(-1) === true);
load(savedJson);
await settle();
check('what Save wrote opens as it was', !differs(built(), { ...asBuilt(upgraded), textThickness: 2 }).length);

const before = asked.length;
load({ app: 'house-number', name: 'x', font: 'anton', baseThickness: 3 });
await settle();
load({ width: 40, height: 20 });
await settle();
check("another generator's file is refused, and nothing changes", asked.length === before && /saved by another generator/.test(said()) && /not a project file/.test(said()), said());

load({ ...oldProject, size: 400, boldness: 'very', layout: 'sideways', plate: 'red', ringPosX: 1e9, layerHeight: -1, secondLine: 7 });
await settle();
check('a value out of range is held to its slider, in the model too', built().size === 28 && slider('Letter height').value === '28' && built().ringPosX === 200 && built().layerHeight > 0);
check('…and one of the wrong kind is the default', built().boldness === 0 && built().layout === 'horizontal' && built().plateColor === '#1d2027' && built().secondLine === '');

load({ ...oldProject, font: 'custom-gone' });
await settle();
check('a font that is not here falls back, and it says so', built().font === 'luckiest-guy' && /uses a font of your own/.test(said()));

/* ------------------------------------------------------------ problems, downloads */
press('Reset');
type('Name', 'Ivy');
press('Download SVG');
await settle();
check('a download straight after typing is the keychain just typed', files.at(-1)!.name === 'ivy-keychain.svg' && built().name === 'Ivy', files.at(-1)!.name);
press('Download 3MF');
await settle();
check('…and the 3MF has the same name', files.at(-1)!.name === 'ivy-keychain.3mf');
const entries = () => unzipSync(files.at(-1)!.bytes);
const PAUSES = 'Metadata/custom_gcode_per_layer.xml';
const filaments = () => JSON.parse(strFromU8(entries()['Metadata/project_settings.config']!)).filament_colour.length;
check('…with a filament for each color, and no pause', !(PAUSES in entries()) && filaments() === 3);
press('By hand');
await settle();
check('changing by hand says where the printer pauses', all('.vl-hint').some((h) => !h.hidden && /pauses at 2\.0 mm for the outline, then at 2\.8 mm for the letters/.test(h.textContent)));
press('Download 3MF');
await settle();
const heights = [...strFromU8(entries()[PAUSES] ?? new Uint8Array()).matchAll(/top_z="([\d.]+)" type="1"/g)].map((m) => m[1]);
check('…and the 3MF pauses before the first layer of each, on one filament', heights.join() === '2.2,3' && filaments() === 1, [heights, filaments()]);
press('With an AMS');
press('Down');
await settle();
check('down, the tab points up', built().ringAngle === 90 && slider('Tab angle').value === '90', built().ringAngle);
press('Across');
await settle();
check('…and across, back to the side', built().ringAngle === 180);
drag('Tab angle', 45);
press('Down');
await settle();
check('…but a tab the customer turned stays turned', built().ringAngle === 45);
press('Reset');
const rowOf = (label: string) => all('.vl-slider-row').find((r) => r.textContent.startsWith(label));
/** How far the symbol's middle is above the middle of the H before it. An H is one ring. Level is
 *  within 1% of the letters: a drawn face's H may dip a little under its own baseline. */
const symbolMiddle = () => {
  const [h, ...symbol] = asked.at(-1).textContours as number[][][];
  const ys = (rings: number[][][]) => rings.flat().map((p) => p[1]!);
  const letter = ys([h!]);
  const middle = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
  return middle(ys(symbol)) - middle(letter);
};
type('Second line', '');
type('Name', 'H');
await settle();
check('without a symbol there is no symbol position to set', rowOf('Symbol position').hidden);
type('Name', `H${heart}`);
await settle();
check('a symbol is level with the letters', Math.abs(symbolMiddle()) < 0.01 * built().size, symbolMiddle());
check('…and its position can be set', !rowOf('Symbol position').hidden);
drag('Symbol position', 0.2);
await settle();
check('…which moves the symbol up by that share of the letters', Math.abs(symbolMiddle() - 0.2 * built().size) < 0.01 * built().size, symbolMiddle());
drag('Symbol position', 0);

type('Name', 'Ivy');
await settle();
const count = files.length;
type('Name', '   ');
type('Second line', '');
press('Download 3MF');
await settle();
check('a keychain with no letters is not downloaded, and it says why', files.length === count && /There are no letters to print/.test(status()), status());
type('Name', 'Ivy');
drag('Fill gaps', 0);
drag('Letter spacing', 0.4);
drag('Border width', 0.5);
drag('Boldness', -0.3);
await settle();
check('letters that stand apart are reported', /The plate is in \d separate pieces/.test(status()), status());
type('Name', 'I愛vy');
await settle();
check('…beside a letter the font lacks, both on screen', /every letter/.test(status()) && /separate pieces/.test(status()), status());

/* ------------------------------------------------------------ a share link, and a host */
unmount();
check('unmounting leaves the page empty', body().childNodes.every((n: any) => !n.classList?.contains('vl-app')));
setHash(oldProject);
unmount = mount(body());
await settle();
check('a share link opens the same design', !differs(built(), asBuilt(upgraded)).length, differs(built(), asBuilt(upgraded)));
unmount();
setHash(null);

let adapter: any;
unmount = mount(body(), { registerProject: (a: unknown) => { adapter = a; } } as never);
await settle();
await adapter.applyState(oldProject);
await settle();
check('a host opens a stored project', !differs(built(), asBuilt(upgraded)).length && slider('Letter height').value === '21');
check('…and gets the settings back as it gave them', !differs(adapter.getState(), upgraded).length && !('app' in adapter.getState()), differs(adapter.getState(), upgraded));
check('…with no Save button of our own beside its own', !all('button').some((b) => b.textContent.trim() === 'Save'));
unmount();

finish();
