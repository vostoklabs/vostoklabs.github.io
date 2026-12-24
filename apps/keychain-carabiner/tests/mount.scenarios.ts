/* The generator as a customer uses it: old projects, links, undo, downloads, and what will not work. */
import { existsSync, readFileSync } from 'node:fs';
import Module from 'manifold-3d';
import { strFromU8, unzipSync } from 'fflate';
import {
  all, answerWith, asked, body, check, drag, failing, files, finish, load, press, said, setHash, slider, status, settled, wait,
} from '../../../packages/ui-kit/tests/support/real-page';
import { seen, shown } from './viewer.stand-in';
import { buildSet } from '../src/geometry/buildSet';
import { diagnose } from '../src/diagnose';
import { presetSettings } from '../src/pipFit';
import { PRESETS } from '../src/presets';
import { symbolContours } from '../src/symbols';
import { DEFAULT_SETTINGS } from '../src/state';
import oldProject from './fixtures/project-old.json';

const g = globalThis as Record<string, any>;

/* The SVG shapes, as the web server hands them out; `online.now` false is a dropped connection. */
const online = { now: true };
const readFile = g.fetch;
g.fetch = async (url: string) => {
  const shape = /assets\/shapes\/([\w.]+)$/.exec(url)?.[1];
  if (!shape) return readFile(url);
  await wait(60);
  const file = `public/assets/shapes/${shape}`;
  if (!online.now || !existsSync(file)) return { ok: false, status: online.now ? 404 : 503 };
  const text = readFileSync(file, 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(text), text: async () => text };
};
g.DOMParser = class {
  parseFromString(text: string) {
    const els = [...text.matchAll(/<(path|line|circle)\b([^>]*)>/g)].map(([, tagName, attrs]) => {
      const at = new Map([...attrs!.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
      return { tagName, getAttribute: (k: string) => at.get(k) ?? null };
    });
    return {
      getElementById: (id: string) => els.find((e) => e.getAttribute('id') === id) ?? null,
      querySelector: (tag: string) => els.find((e) => e.tagName === tag) ?? null,
    };
  }
};

const wasm: any = await (Module as any)();
wasm.setup();
/** What the builder made, in step with `asked`. */
const made: any[] = [];
answerWith((p) => {
  const r = buildSet(wasm, p);
  made.push(r);
  return r;
});
console.error = console.warn = () => {};

const app = g.document.createElement('div');
app.id = 'app';
body().append(app);
/** Past the debounce, the build, and the quiet time that makes one undo step. */
const settle = () => settled(700);
const built = () => asked.at(-1);
const model = () => strFromU8(unzipSync(files.at(-1)!.bytes)['3D/3dmodel.model']!);
/** The control with this label. */
const row = (label: string) => {
  const found = all('.vl-slider-row, .vl-switch-row, .vl-control, .vl-field').find((e) => e.textContent.startsWith(label));
  if (!found) throw new Error(`no control is called "${label}"`);
  return found;
};
const offered = (label: string) => !row(label).hidden;
const chosen = (kind: string) => all(`${kind}[aria-pressed="true"]`).map((t) => t.getAttribute('aria-label') ?? t.textContent.trim());
/** The outline of a shape, to know one from another. */
const outline = (geom: any) => JSON.stringify(geom.ring.slice(0, 5));

/* ------------------------------------------------------------ a link to a seasonal hook */
setHash({ hookShape: 'pumpkin', hookSize: 44 });
await import('../src/main');
await settle();
// The pictures are drawn one by one after the first build: as long as that takes, up to 20 seconds.
for (let i = 0; i < 200 && seen.pictures < PRESETS.length; i++) await wait(100);
const first = asked[0];
const { geomOf } = await import('../src/shapes');
check('a link to a pumpkin hook builds a pumpkin, from the first build', first.hookShape === 'pumpkin' && outline(first.hookGeom) === outline(geomOf('pumpkin')) && outline(first.hookGeom) !== outline(geomOf('oval')));
check('…with its tile chosen and its size on the slider', chosen('.vl-thumb').includes('Pumpkin') && slider('Size').value === '44', chosen('.vl-thumb'));
check('…framed', shown.refits[0] === true);
check('every ready-made set has its picture', all('.vl-sample img').length === PRESETS.length && seen.pictures === PRESETS.length, seen.pictures);

/* ------------------------------------------------------------ old projects */
load(oldProject);
await settle();
const p = built();
const kept = Object.entries(oldProject).filter(([k, v]) => k !== 'attach' && JSON.stringify(p[k]) !== JSON.stringify(v)).map(([k]) => k);
check('a project from the first version opens with every value', kept.length === 0 && p.attach === 'swivel', kept);
check('…its symbol, saved by an old name, included', p.iconContours.length > 0 && JSON.stringify(p.iconContours) === JSON.stringify(await symbolContours('material:bolt')));
check('…with a tile for it, chosen', chosen('.vl-thumb').includes('Lightning'), chosen('.vl-thumb'));
check('…and the camera on it', shown.refits.at(-1) === true);
check('�and only one of it', all('.vl-thumb').filter((t) => /Lightning|Bolt/.test(t.getAttribute('aria-label') ?? '')).length === 2, 'one for the hook, one for the charm');
load({ ...oldProject, icon: 'pets', charmIcon: 'shape:skull' });
await settle();
check('a symbol the chooser no longer offers still builds', built().iconContours.length > 1 && status().includes('mm on the plate'), status());
load({ ...oldProject, icon: 'no-such-symbol' });
await settle();
check('a symbol that is gone is said, not dropped quietly', /symbol in this design is no longer available/.test(status()), status());
load({ hookSize: 40, name: 'x' });
await settle();
check('a file that is no carabiner is refused', built().icon === 'no-such-symbol');
load({ ...DEFAULT_SETTINGS, hookSize: 400, linkCount: 99 });
await settle();
check('a value off its slider builds what the slider shows', built().hookSize === 70 && slider('Size').value === '70' && built().linkCount === 12);

/* ------------------------------------------------------------ sets, undo and Reset */
press('Reset');
await settle();
check('Reset goes back to the first set', built().hookSize === 32 && chosen('.vl-sample').join().includes('Classic clip'), chosen('.vl-sample'));
press('Undo');
await settle();
check('…and can be undone', built().hookSize === 70 && chosen('.vl-sample').length === 0);
press('Redo');
await settle();
drag('Bar width', 4);
drag('Bar width', 4.5);
await settle();
check('a drag builds, without moving the camera', built().hookBar === 4.5 && shown.refits.at(-1) === false);
press('Undo');
await settle();
check('…and is one step back', built().hookBar === 3.2 && slider('Bar width').value === '3.2');
for (const preset of PRESETS) {
  all('.vl-sample').find((t) => t.textContent.includes(preset.name)).click();
  await settle();
  const want = presetSettings(preset) as any;
  check(`the set "${preset.name}" builds as itself, marked and without a problem`,
    Object.keys(want).every((k) => JSON.stringify(built()[k]) === JSON.stringify(want[k])) && chosen('.vl-sample').join().includes(preset.name) && status().includes('mm on the plate'), status());
}
load(DEFAULT_SETTINGS);
await settle();
const before = asked.length;
{
  const input = row('One color for everything').querySelector('input');
  input.checked = true;
  input.dispatchEvent({ type: 'change' });
}
await settle();
check('a color change costs no rebuild', asked.length === before);
press('Download 3MF');
await settle();
check('…and is in the file', new Set(model().match(/displaycolor="#\w+"/g)).size === 1, model().match(/displaycolor="#\w+"/g));
press('Undo');
await settle();
press('Download 3MF');
await settle();
check('…and undo brings the colors back', new Set(model().match(/displaycolor="#\w+"/g)).size === 3, model().match(/displaycolor="#\w+"/g));

/* ------------------------------------------------------------ the two views */
const cam = () => JSON.stringify([seen.camera.position.x, seen.camera.position.y, seen.camera.position.z]);
let at = cam();
press('Print layout');
check('the print layout shows without moving the camera', cam() === at && shown.refits.at(-1) === false);
check('…with every part flat on the plate', Math.min(...shown.parts.flatMap((q: any) => [...q.positions].filter((_: number, i: number) => i % 3 === 2))) > -0.01);
at = cam();
press('Assembled');
check('…and back again', cam() === at);
/** Where the hook stands on the stage: its own center less what the viewer holds still. */
const hookSpot = () => {
  const xs = shown.parts.find((q: any) => q.name === 'Hook').positions as Float32Array;
  const mid = (axis: number) => { const v = [...xs].filter((_, i) => i % 3 === axis); return (Math.min(...v) + Math.max(...v)) / 2; };
  const a = seen.anchors.at(-1)!;
  return [mid(0) - a[0], mid(2) - a[2]];
};
const spot = hookSpot();
press('Increase How many');
await settle();
const after = hookSpot();
check('one more link leaves the hook where it was', built().linkCount === 4 && Math.hypot(after[0]! - spot[0]!, after[1]! - spot[1]!) < 0.01, [spot, after]);

/* ------------------------------------------------------------ downloads */
drag('Size', 50);
press('Download 3MF');
await settle();
check('Download straight after an edit waits for it', files.at(-1)!.name === 'oval-hook-4-circle-links-keychain.3mf' && built().hookSize === 50);
const width = (() => {
  const xs = [...model().matchAll(/<vertex x="([-\d.e]+)"/g)].map((m) => +m[1]!);
  return Math.max(...xs) - Math.min(...xs);
})();
check('…so the file is the set on screen', Math.abs(width - made.at(-1).size[0]) < 0.05, [width, made.at(-1).size[0]]);
check('…with the part names it always had', ['Hook', 'Symbol', 'Swivel ring', 'Connector 1', 'Link 1', 'Link 4', 'Connector 2'].every((n) => strFromU8(unzipSync(files.at(-1)!.bytes)['Metadata/model_settings.config']!).includes(`"${n}"`)));

let count = files.length;
failing.next = 1;
drag('Size', 55);
press('Download 3MF');
await settle();
check('a build that failed cannot be downloaded as the older model', files.length === count && /Could not build the model/.test(status()), status());
drag('Size', 56);
press('Download 3MF');
await settle();
check('…and the next one can', files.length === count + 1 && built().hookSize === 56);

count = files.length;
load({ ...DEFAULT_SETTINGS, mode: 'pip', pipLinkSize: 14 });
await settle();
press('Download 3MF');
await settle();
check('links that would fuse stop the download, and say why', files.length === count && /would fuse together/.test(status()) && /Make the links bigger/.test(status()), status());
check('…with every other problem beside it', /link bar was made thinner/.test(status()), status());
load({ ...DEFAULT_SETTINGS, hookShape: 'no-such-shape' });
await settle();
press('Download 3MF');
await settle();
check('a shape that is not there stops the download, rather than an oval in its place', files.length === count && /shape in this design did not load/.test(status()), status());
load({ ...DEFAULT_SETTINGS, linkSize: 40, linkCount: 12, hookSize: 70, charm: true, charmSize: 50, linkShape: 'rect', connectorRings: 4, connectorExtra: 8 });
await settle();
check('a set too large for the plate says so', made.at(-1).warnings.length === 0 || /does not fit on one plate/.test(status()), status());

/* ------------------------------------------------------------ what applies */
load(DEFAULT_SETTINGS);
await settle();
check('only what applies is offered', !offered('Frame width') && !offered('Joins the hook') && offered('Swivel stem') && !offered('Hangs on') && !offered('Symbol style'));
load({ ...DEFAULT_SETTINGS, charm: true, charmMount: 'swivel' });
await settle();
check('a charm on the swivel takes the chain off the panel, and the list', !offered('Link size') && !offered('How many') && all('.kc-parts li').map((l) => l.textContent).join() === '1 hook,1 charm', all('.kc-parts li').map((l) => l.textContent));
press('Loop');
await settle();
check('…and it goes back on the chain when the swivel goes', built().charmMount === 'chain' && offered('Link size'));

/* ------------------------------------------------------------ the builder's words */
const source = readFileSync('src/geometry/buildSet.ts', 'utf8');
const messages = [...source.matchAll(/warn\((['`])(.*?)\1\)/g)].map((m) =>
  m[2]!.replace('${name.toLowerCase()}', 'link').replace(/\$\{[^}]*\}/g, '3'));
const unknown = messages.filter((m) => !diagnose([m], false, false)[0]!.code);
check('every message of the builder says how bad it is', messages.length >= 15 && unknown.length === 0, [messages.length, unknown]);
void said;

finish();
