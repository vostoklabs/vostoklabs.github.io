/* The generator as a customer uses it: old projects, undo, downloads, and what will not print. */
import Module from 'manifold-3d';
import { strFromU8, unzipSync } from 'fflate';
import {
  all, answerWith, asked, body, check, drag, failing, field, files, finish, load, press, said, slider, status, type, settled, wait,
} from '../../../packages/ui-kit/tests/support/real-page';
import { shown } from '../../../packages/ui-kit/tests/support/viewer.stand-in';
import { buildSign } from '../src/geometry/buildSign';
import { PRESETS } from '../src/state';
import oldProject from './fixtures/project-old.json';

const wasm = await Module();
wasm.setup();
answerWith((r) => buildSign(wasm, r.textContours, r.params, r.textLines, r.bed));
// What the app logs about a file it refuses, or a build that failed, is expected here.
console.error = () => {};
const app = (globalThis as any).document.createElement('div');
app.id = 'app';
body().append(app);
await import('../src/main');

/** Past the debounce, the build, and the quiet time that makes one undo step. */
const settle = () => settled(500);
const built = () => asked.at(-1).params;
const model = () => strFromU8(unzipSync(files.at(-1)!.bytes)['3D/3dmodel.model']!);
/** A slider's row is on screen: neither it nor the category it is in is taken away. */
const row = (label: string) => all('.vl-slider-row, .vl-field, .vl-seg-row, .vl-toggle').find((e) => e.textContent.startsWith(label));
const offered = (label: string) => !!row(label) && !row(label).hidden;

await settle();
check('it opens on a sign, framed, with its size', built().text === '12' && shown.refits.join() === 'true' && /^\d+ × \d+ × 6\.0 mm · 2 parts$/.test(status()), status());
check('…and pictures on every design', all('.vl-sample img').length === PRESETS.length, all('.vl-sample img').length);

/* ------------------------------------------------------------ projects */
await load(oldProject); await settle();
const p = built();
check('a project from the first version opens as the same sign',
  p.linePlacement === 'right' && p.divider === 'line' && p.lineThickness === 4 && p.lineOverhang === 3 && p.relief === 'recessed'
  && p.frameOn && p.frameWidth === 2.5 && p.frameFollowsText && p.frameColor === '#d9b77e' && p.mount === 'tape' && p.countersink === false, p);
check('…on its controls', slider('First line height').value === '55' && field('Second line').value === 'MAPLE STREET' && slider('Frame width').value === '2.5' && field('Shape').value === 'plaque');
check('…with the camera on it', shown.refits.at(-1) === true);
drag('Space round the text', 20); await settle();
check('a slider changes its setting without moving the camera', built().padding === 20 && shown.refits.at(-1) === false);
press('Undo'); await settle();
check('undo puts it back, model and slider', built().padding === 15 && slider('Space round the text').value === '15');
press('Redo'); await settle();
check('…and redo does it again', built().padding === 20);

press('Save'); await wait(20);
const saved = JSON.parse(strFromU8(files.at(-1)!.bytes));
check('Save writes the file it always has', files.at(-1)!.name === 'house-number.json' && saved.app === 'house-number' && saved.padding === 20 && saved.countersink === false, files.at(-1)!.name);
press('Reset'); await settle();
check('Reset keeps the text and puts the rest back', built().text === '24' && built().text2 === 'MAPLE STREET' && built().shape === 'rounded' && built().padding === 12);
const count = asked.length;
await load({ app: 'name-keychain', text: 'x', textSize: 3 }); await settle();
check("another generator's file is refused", asked.length === count && /saved by another generator/.test(said()), said());
await load({ ...oldProject, textSize: 900, shape: 'star', plateColor: 'red' }); await settle();
check('a value out of range is held to its slider, and one of the wrong kind is the default', built().textSize === 200 && slider('First line height').value === '200' && built().shape === 'rounded' && built().plateColor === '#161616');
await load({ ...oldProject, fontId: 'custom-gone' }); await settle();
check('a font that is not here falls back, and it says so', built().fontId === 'anton' && /uses a font of your own/.test(said()), built().fontId);

/* ------------------------------------------------------------ designs */
press('Reset'); type('First line', '108'); await settle();
all('.vl-sample').find((t) => t.textContent.includes('Apartment')).click(); await settle();
check('a design keeps the number and frames the sign', built().text === '108' && built().shape === 'pill' && shown.refits.at(-1) === true);
const chosen = () => all('.vl-sample').filter((t) => t.getAttribute('aria-pressed') === 'true').map((t) => t.textContent);
check('…and is marked', chosen().join() === 'Apartment', chosen());
drag('Space round the text', 13); await settle();
check('…until it is changed', chosen().length === 0, chosen());

/* ------------------------------------------------------------ only what applies */
press('Reset'); type('Second line', 'ELM'); await settle();
check('two lines across: both spacings', offered('Letter spacing') && offered('Line spacing'));
press('Down'); await settle();
check('down there is no second line, and one spacing that works', !offered('Second line') && !offered('Line spacing')
  && all('.vl-slider-row').filter((r) => r.textContent.startsWith('Letter spacing') && !r.hidden).length === 1);
press('Across');
field('Shape').value = 'none'; field('Shape').dispatchEvent({ type: 'change' }); await settle();
const rail = () => all('.vl-tool-rail__btn').filter((b) => !b.hidden).map((b) => b.textContent.trim());
check('with no plate, Mounting leaves the rail', !rail().includes('Mounting') && rail().includes('Borders'), rail());
check('…and the pieces are counted, not warned about', /loose pieces/.test(status()) || /separate pieces/.test(status()), status());

/* ------------------------------------------------------------ downloads */
press('Reset'); type('Second line', ''); await settle();
type('First line', '77'); press('Download 3MF'); await settle();
check('a download straight after typing is the sign just typed', files.at(-1)!.name === '77.3mf' && built().text === '77', files.at(-1)!.name);
check('…with the plate and the text as its parts', /name="plate"/.test(model()) || /plate/.test(Object.values(unzipSync(files.at(-1)!.bytes)).map((b) => strFromU8(b)).join()));
drag('Plate thickness', 6);
const swatch = all('.vl-swatches').find((r) => r.textContent.startsWith('Plate') || r.parentElement?.textContent.startsWith('Plate'));
[...swatch.querySelectorAll('button')].at(3).click();
await settle();
const [r, g, b] = shown.parts.find((x) => x.name === 'plate')?.color ?? [];
const hex = '#' + [r, g, b].map((n: number) => n.toString(16).padStart(2, '0')).join('');
check('a color picked while a sign is building is not lost', hex !== '#161616', hex);
press('Save'); await wait(20);
check('…and is the one that is saved', JSON.parse(strFromU8(files.at(-1)!.bytes)).plateColor === hex, hex);

const n = files.length;
type('First line', '  '); press('Download 3MF'); await settle();
check('nothing typed is not downloaded, and it says why', files.length === n && /There is no number to print/.test(status()), status());
type('First line', '9');
failing.next = 1; await settle();
check('a build that fails says so', /Could not build the sign/.test(status()), status());
drag('Plate thickness', 5); await settle();
check('…and the next one works', built().plateThickness === 5 && !/Could not/.test(status()), status());

/* ------------------------------------------------------------ problems */
press('Reset'); type('First line', '888'); await settle();
drag('Plate width', 30); drag('Plate height', 20); await settle();
check('a plate typed too small grows both ways, and says both', /Width raised to \d+ mm/.test(status()) && /Height raised to \d+ mm/.test(status()), status());
type('First line', '8愛'); await settle();
check('…beside a letter the font lacks', /every letter/.test(status()) && /Width raised/.test(status()), status());
press('Reset'); type('First line', '12'); press('Cut in'); drag('Letter depth', 2); await settle();
check('letters cut right through add nothing to the thickness', /× 4\.0 mm/.test(status()), status());
finish();
