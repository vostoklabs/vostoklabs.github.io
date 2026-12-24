/* The generator as a customer uses it: old projects, colors, magnets, undo, downloads, and what
   will not print. */
import { DOMParser } from '@xmldom/xmldom';
import Module from 'manifold-3d';
import { strFromU8, unzipSync } from 'fflate';
import {
  all, answerWith, asked, body, check, drag, failing, field, files, finish, load, press, said, slider, status, type, settled, wait,
} from '../../../packages/ui-kit/tests/support/real-page';
import { shown } from './viewer.stand-in';
import { BLUE, inFile, picture, RED } from './pictures.stand-in';
import { buildMagnet } from '../src/geometry/buildMagnet';
import { mount } from '../src/mount';
import oldProject from './fixtures/project-old.json';

(globalThis as any).DOMParser = DOMParser;
const wasm = await (Module as any)();
wasm.setup();
answerWith((r) => buildMagnet(wasm, r.regions, r.outline, r.params));
// What the app logs about a file it refuses, or a build that failed, is expected here.
console.error = () => {};
const app = (globalThis as any).document.createElement('div');
app.id = 'app';
body().append(app);
const unmount = mount(app);

/** Past the wait for a trace, the build, and the quiet time that makes one undo step. */
const settle = () => settled(800);
const built = () => asked.at(-1).params;
/** The model on the magnet's shapes, in the project's own order of colors. */
const color = (part: string) => String(shown.parts.find((p) => p.name === part)?.color);
const inlays = () => shown.parts.filter((p) => p.name.startsWith('inlay-'));
const height = (part: string) => {
  const { positions: v, stride: numProp } = shown.parts.find((p) => p.name === part);
  let top = -Infinity;
  for (let i = 2; i < v.length; i += numProp) top = Math.max(top, v[i]);
  return top;
};
const corners = (part: string) => {
  const { positions: v, stride: numProp } = shown.parts.find((p) => p.name === part);
  return Array.from({ length: v.length / numProp }, (_, i) => [v[i * numProp], v[i * numProp + 1], v[i * numProp + 2]]);
};
const category = (label: string) => all('.vl-tool-rail__btn').find((b) => b.textContent.trim() === label).click();
const rail = () => all('.vl-tool-rail__btn').filter((b) => !b.hidden).map((b) => b.textContent.trim());
/** A setting is on screen, in the category it is in. */
const offered = (label: string) => {
  const seen = (e: any) => {
    for (; e && e !== app; e = e.parentNode) if (e.hidden) return false;
    return true;
  };
  return all('.vl-slider-row, .vl-field, .vl-control, .vl-switch-row, .vl-btn').some((e) => e.textContent.startsWith(label) && seen(e));
};
/** Bring a file in through the drop zone that takes it. */
async function bring(name: string, text: string, kind: string) {
  const input = all('input').find((i) => i.getAttribute('type') === 'file' && i.getAttribute('accept')?.includes(kind));
  input.files = [new File([text], name, { type: kind })];
  input.value = name;
  input.dispatchEvent({ type: 'change' });
  await settle();
}
/** Type a number and leave its field. */
const fill = (label: string, value: string) => {
  type(label, value);
  field(label).dispatchEvent({ type: 'change' });
};
const near = (a: number, b: number, by = 0.02) => Math.abs(a - b) < by;

await settle();
check('it opens on a sample, framed, with its size and colors',
  /^70\.0 × [\d.]+ × 3\.0 mm · \d colors$/.test(status()) && shown.refits.at(-1) === true, status());
check('nothing opens over it', all('.vl-dialog').length === 0, all('.vl-dialog').length);

/* ------------------------------------------------------------ old projects */
const saved = { ...oldProject, source: inFile(picture()) };
load(saved); await settle();
const p = built();
check('a project from the version before opens with its settings',
  p.fitSizeMm === 82 && p.thickness === 4.2 && p.baseShape === 'roundedRect' && p.cornerRadius === 9 && p.imageMargin === 2.5
  && p.magnetMode === 'embedded' && p.magnetX === 20 && p.magnetY === 5 && p.pocketFit === 0.25, p);
check('…with the color chosen for a row', color('inlay-0-0') === '0,174,66', inlays().map((x) => `${x.name} ${x.color}`));
check('…the shape recolored on its own', color('inlay-0-1') === '247,247,245' && color('inlay-1-0') === String(RED), inlays().map((x) => `${x.name} ${x.color}`));
check('…the colors that were raised', near(height('inlay-0-0'), 4.2 + 2 * 0.6) && near(height('inlay-2-0'), 4.2 + 0.6) && near(height('inlay-1-0'), 4.2), ['inlay-0-0', 'inlay-1-0', 'inlay-2-0'].map(height));
check('…and its magnets where they were put', JSON.stringify(p.magnets) === JSON.stringify(oldProject.settings.magnets) && p.magnetPlacement === 'manual');
check('…on its controls', slider('Size').value === '82' && slider('Thickness').value === '4.2' && slider('Margin').value === '2.5');
check('…with the camera on it', shown.refits.at(-1) === true);

press('Save'); await wait(30);
const again = JSON.parse(strFromU8(files.at(-1)!.bytes));
check('Save writes the file it always has', files.at(-1)!.name === 'magnet-project.json' && again.v === 2 && again.sourceMode === 'image'
  && again.source === saved.source && again.settings.magnets.length === 2, files.at(-1)!.name);
check('…with every setting the version before had', Object.keys(oldProject.settings).every((k) => k in again.settings), Object.keys(again.settings));
press('Reset'); await settle();
load(again); await settle();
check('…and it opens as the same magnet', color('inlay-0-1') === '247,247,245' && near(height('inlay-0-0'), 5.4) && built().fitSizeMm === 82);

const count = asked.length;
load({ app: 'name-keychain', text: 'x' }); await settle();
check("another generator's file is refused", asked.length === count && /saved by another generator/.test(said()), said());
load({ ...saved, settings: { ...saved.settings, fitSizeMm: 9000, baseShape: 'star', bodyRgb: 'red', magnetCount: -3 } }); await settle();
check('a value out of range is held to its slider, and one of the wrong kind is the default',
  built().fitSizeMm === 120 && slider('Size').value === '120' && built().baseShape === 'outline' && built().magnetCount === 1, [built().fitSizeMm, built().baseShape, built().magnetCount]);

/* ------------------------------------------------------------ undo and Reset */
load(saved); await settle();
drag('Size', 90); await settle();
check('a slider changes its setting without moving the camera', built().fitSizeMm === 90 && shown.refits.at(-1) === false);
check('a shape recolored on its own keeps its color at another size', color('inlay-0-1') === '247,247,245' && color('inlay-0-0') === '0,174,66', inlays().map((x) => `${x.name} ${x.color}`));
press('Undo'); await settle();
check('undo puts it back, model and slider', built().fitSizeMm === 82 && slider('Size').value === '82' && shown.refits.at(-1) === false);
press('Redo'); await settle();
check('…and redo does it again', built().fitSizeMm === 90);
press('Undo'); await settle();
drag('Smoothing', 0.8); await settle();
check('a new trace keeps the color chosen for a row', color('inlay-0-0') === '0,174,66' && inlays().every((x) => String(x.color) !== '247,247,245'));
press('Undo'); await settle();
check('…and its undo brings the recolored shape back', color('inlay-0-1') === '247,247,245' && slider('Smoothing').value === '0.35');
press('Reset'); await settle();
check('Reset puts the settings back and keeps the picture', built().fitSizeMm === 70 && built().magnetMode === 'glue-on' && built().magnetShape === 'disc'
  && color('inlay-0-0') === String(BLUE) && color('inlay-1-0') === String(RED) && inlays().length === 4, inlays().map((x) => `${x.name} ${x.color}`));
press('Undo'); await settle();
check('…and can be undone', built().fitSizeMm === 82 && color('inlay-0-0') === '0,174,66' && color('inlay-0-1') === '247,247,245');

/* ------------------------------------------------------------ clicking the model */
press('Reset'); await settle();
const partAt = (name: string) => shown.parts.findIndex((x) => x.name === name);
category('Size');
shown.click(partAt('inlay-0-0')); await settle();
check('a click does nothing where nothing is to be clicked', all('.vl-color-popover').length === 0);
category('Colors');
shown.click(partAt('inlay-0-0'));
all('.vl-color-popover__chip').at(-1).click(); await settle();
check('with Colors open, a click recolors one shape', color('inlay-0-0') !== String(BLUE) && color('inlay-0-1') === String(BLUE), [color('inlay-0-0'), color('inlay-0-1')]);
check('…and there is a way back', offered('Undo single shapes'));
press('Undo single shapes'); await settle();
check('…which takes it back', color('inlay-0-0') === String(BLUE) && !offered('Undo single shapes'));
category('Raise');
shown.click(partAt('inlay-2-0')); await settle();
check('with Raise open, a click lifts the color one step', near(height('inlay-2-0'), 3.6) && near(height('inlay-1-0'), 3), [height('inlay-2-0')]);
shown.click(partAt('body') < 0 ? 0 : partAt('body')); await settle();
check('…and the body stays as it is', near(height('inlay-2-0'), 3.6));

/* ------------------------------------------------------------ magnets */
press('Reset'); await settle();
category('Magnet');
check('Magnet shows the back, with the magnet marked', shown.views.at(-1) === 'bottom' && shown.markers.at.length === 1 && shown.markers.interactive);
await shown.dragMarker(0, 12, 5); await settle();
const { x: atX, y: atY } = shown.markers.at[0];
const at = [atX, atY];
check('a magnet goes where it is dragged', near(built().magnets[0].x, at[0], 0.11) && built().magnetPlacement === 'manual' && Math.hypot(at[0], at[1]) > 8, at);
check('…without moving the camera', shown.refits.at(-1) === false);
press('Undo'); await settle();
check('…as one step of undo', built().magnetPlacement === 'auto');
shown.click(0, -10, 4); await settle();
check('a click on the model puts it there', near(built().magnets[0].x, -10) && near(built().magnets[0].y, 4), built().magnets);
press('Place automatically'); await settle();
check('…and Place automatically takes it back', built().magnetPlacement === 'auto' && !offered('Place automatically'));
category('Colors');
check('Colors turns the front round again', shown.views.at(-1) === 'iso' && !shown.markers.interactive);

category('Shape'); press('Rounded'); category('Magnet'); press('Block');
fill('Width', '20'); fill('Length', '10'); drag('Fit', 0.2); await settle();
const block = corners(shown.parts[0].name);
const { x: cx, y: cy } = shown.markers.at[0];
check('a block magnet gets a pocket with square corners, wider by the fit',
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([a, b]) => block.some(([x, y]) => near(x, cx + a! * 10.1, 0.005) && near(y, cy + b! * 5.1, 0.005))), [cx, cy]);
check('…and only settings a block has', offered('Width') && !offered('Diameter') && !offered('Pocket') && offered('Turn'));

/* ------------------------------------------------------------ sliders */
press('Reset'); await settle();
category('Type'); press('Magnetic slider'); await settle();
check('a slider asks what to do about its size', all('.vl-dialog').length === 1);
all('.vl-dialog button').find((b) => b.textContent.startsWith('Rounded')).click(); await settle();
check('…and becomes two pieces that click', built().productType === 'slider' && built().baseShape === 'roundedRect' && shown.parts.some((x) => x.name.startsWith('piece2')));
check('…with a word about magnets too strong to slide', /too hard to slide/.test(status()), status());
fill('Diameter', '6'); await settle();
check('…until they are smaller', /^Two pieces, /.test(status()), status());
drag('Size', 120); await settle();
category('Magnet');
check('…and the hint says what a drag does there', all('.vl-stage__hint')[0].textContent === 'Drag a magnet to move them all.');
const stood = shown.markers.at[0];
await shown.dragMarker(0, 4, 0); await settle();
check('its magnets move together and stay where they were let go', near(shown.markers.at[0].x, stood.x + 4, 0.11) && near(built().sliderArrayOffset.x, 4), built().sliderArrayOffset);
await shown.dragMarker(0, 3, 0, { between: settle }); await settle();
check('…also when a build lands in the middle of the drag', near(built().sliderArrayOffset.x, 7), built().sliderArrayOffset);
await shown.dragMarker(0, 300, 0); await settle();
const edge = shown.markers.at[0].x;
await shown.dragMarker(0, -2, 0); await settle();
check('…and past the edge they stop at it, and come straight back', edge < 60 && near(shown.markers.at[0].x, edge - 2, 0.11), [edge, shown.markers.at[0].x]);
const second = shown.parts.findIndex((x) => /^piece2-inlay-1-0$/.test(x.name));
category('Colors');
shown.click(second);
all('.vl-color-popover__chip').at(-1).click(); await settle();
check('a click on the second piece recolors the shape, not the body', second > 0 && color('inlay-1-0') !== String(RED) && String(built().bodyRgb) !== color('inlay-1-0'), shown.parts.map((x) => x.name));

/* ------------------------------------------------------------ SVG and text */
press('Reset'); await settle();
await bring('mark.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60">
  <rect x="0" y="0" width="45" height="60" fill="#1f6feb"/><rect x="55" y="0" width="45" height="60" fill="#ff6a13"/></svg>`, 'image/svg+xml');
check('an SVG keeps its own colors', inlays().map((x) => String(x.color)).sort().join(' ') === '255,106,19 31,111,235', inlays().map((x) => String(x.color)));
check('…and hides what only a picture has', !offered('Smoothing') && !rail().includes('Font'));
press('Text'); await settle();
type('Text', 'Ann'); await settle();
check('text has a Font category', rail().includes('Font') && inlays().length > 0, rail());
press('Image'); await settle();
check('going back to the picture brings it back', inlays().length === 4, inlays().length);

/* ------------------------------------------------------------ downloads */
drag('Size', 64); press('Download 3MF'); await settle();
const zip = unzipSync(files.at(-1)!.bytes);
check('a download straight after an edit is the magnet just edited', files.at(-1)!.name === 'magnet-64mm.3mf' && built().fitSizeMm === 64, files.at(-1)!.name);
check('…with the body and every shape as parts', inlays().every((x) => Object.values(zip).some((b) => strFromU8(b).includes(x.name))));
fill('Height', '5'); await settle();
check('a thicker magnet brings a thicker body', built().thickness > 5 && slider('Thickness').value === String(built().thickness), built().thickness);
press('Reset'); await settle();
category('Shape'); press('Outline');
// A thin strip has no room for a big magnet at any place on it.
await bring('strip.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 10"><rect width="300" height="10" fill="#cc0000"/></svg>', 'image/svg+xml');
drag('Margin', 0); fill('Diameter', '20'); await settle();
const before = files.length;
press('Download 3MF'); await settle();
check('a magnet with no room for its pocket cannot be downloaded, and says why', files.length === before && status().length > 20 && !/ × /.test(status()), status());

/* ------------------------------------------------------------ shapes too small to print */
press('Image'); await settle();
await bring('speck.png', '', 'image/png'); press('Use this image'); await settle();
press('Reset'); await settle();
const blues = () => inlays().filter((p) => p.name.startsWith('inlay-0-'));
/** The big dot on the right, whatever its number is. */
const right = () => blues().find((p) => Math.min(...corners(p.name).map(([x]) => x)) > 0).name;
check('a magnet of 70 mm shows a tiny dot of the picture', blues().length === 3, inlays().map((x) => x.name));
category('Colors');
shown.click(partAt(right())); all('.vl-color-popover__chip').at(-1).click(); await settle();
const chosen = color(right()), number = right();
drag('Size', 20); await settle();
check('…and one of 20 mm leaves it out', blues().length === 2 && built().fitSizeMm === 20, inlays().map((x) => x.name));
check('…with the color chosen for another shape still on that shape', chosen !== String(BLUE) && right() !== number && color(right()) === chosen
  && blues().filter((p) => color(p.name) === chosen).length === 1, [number, right(), chosen]);
drag('Size', 70);
const saved70 = files.length;
press('Download 3MF'); await settle();
check('a download straight after a new size has the dot again', files.length === saved70 + 1 && blues().length === 3 && color(right()) === chosen, [files.length - saved70, inlays().map((x) => x.name)]);

/* ------------------------------------------------------------ failures */
press('Reset'); await settle();
failing.next = 1;
drag('Smoothing', 0.55); await settle();
check('a build that fails says so', /Could not build the model/.test(status()), status());
drag('Size', 82); await settle();
check('…and the next one is as good as ever', /^82\.0/.test(status()) && shown.refits.at(-1) === false, status());

press('Help');
const help = all('.vl-dialog').at(-1).textContent;
check('the help names the buttons there are', ['Colors', 'Raise', 'Magnet'].every((w) => rail().includes(w) && help.includes(`With ${w} open`))
  && all('button').some((b) => b.textContent.trim() === 'Download 3MF') && help.includes('Download 3MF'));

unmount();
check('taken down, it leaves nothing behind', app.childNodes.length === 0 && all('.vl-dialog').length === 0 && shown.disposed === 2);
finish();
