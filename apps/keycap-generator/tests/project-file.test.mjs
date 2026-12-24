/*
  The keycap's project file, saved and read back the way Save and Load do it.

    node apps/keycap-generator/tests/project-file.test.mjs      (part of pnpm test)

  Save writes `projectFileText(collectState())` and Load hands the picked file to the kit's
  `readProjectFile` with the keycap's `PROJECT_FILE` (src/projectFile.js, mount.js). This saves a
  project as collectState() writes one, reads it back, and offers Load the files it has to
  refuse: another generator's project, `{}`, and text that is not JSON. A file saved before the
  `app` key existed still opens.

  The keys Load insists on must be ones every Save writes, or no new file would open: that is
  checked on the file the running app's Save button gives (support/mount-bundle.mjs).

  The kit's toast needs a document; the kit's own stand-in (packages/ui-kit/tests/support) is the
  one every app test uses.
*/
import { build } from 'esbuild';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { bundleMount } from './support/mount-bundle.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = join(APP, 'node_modules', '.cache');
mkdirSync(cacheDir, { recursive: true });
const outfile = join(cacheDir, `project-file-${process.pid}.mjs`);
await build({
  stdin: {
    contents: [
      "export { PROJECT_FILE, projectFileText } from './src/projectFile.js';",
      "export { readProjectFile } from '@vostok/ui-kit';",
      "export { installDom } from '../../packages/ui-kit/tests/support/dom';",
    ].join('\n'),
    resolveDir: APP,
    sourcefile: 'project-file-entry.js',
    loader: 'js',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  logLevel: 'error',
});
const { PROJECT_FILE, projectFileText, readProjectFile, installDom } = await import(pathToFileURL(outfile).href);
rmSync(outfile, { force: true });

installDom();
let logged = 0;
console.error = () => { logged++; };

let pass = 0;
const fails = [];
const check = (name, ok, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fileOf = (text, name = 'keycap-project.json') => new File([text], name, { type: 'application/json' });

/** Load as mount.js does it: what `apply` was handed, and what readProjectFile returned. */
async function load(file) {
  const applied = [];
  const got = await readProjectFile(file, (data) => { applied.push(data); }, PROJECT_FILE);
  return { got, applied };
}

// ------------------------------------------------------------------ what Save writes
// The real Save button, on the cap the app opens with and again with every one of them changed.
const { mount, openPage } = await bundleMount({ tag: 'project-file-mount' });
const page = openPage(mount);
await page.settle();
const { app: savedApp, ...saved } = await page.save();
const savedKeys = Object.keys(saved);
check('Save marks the file as the keycap generator\'s', savedApp === PROJECT_FILE.app, savedApp);
check(
  'every key Load requires is one Save always writes, as a number',
  PROJECT_FILE.keys.every((k) => Number.isFinite(saved[k])),
  PROJECT_FILE.keys.map((k) => `${k} ${saved[k]}`).join(', '),
);
await page.load({ size: 6.5, depth: 0.4, rot: 15, profile: 'standard-profile', unit: '1u' });
const after = await page.save();
check(
  'a project from before the app key opens in the app, and Save writes what it held',
  after.size === 6.5 && after.depth === 0.4 && after.rot === 15,
  PROJECT_FILE.keys.map((k) => `${k} ${after[k]}`).join(', '),
);
page.unmount();

/** A project as collectState() writes one: every field it always writes, plus the legend. */
const state = {
  size: 8.4, depth: 0.55, rot: -15, offx: 0.5, offy: -1, stemTol: 0.06, capLower: 1.5, stemRecess: 0.4, wallHeight: null, stem: 'mx', shapeSize: null,
  capColor: '#161616', logoColor: '#f7f7f5',
  mirror: false, homingBump: true, through: false, single: false, raised: 0,
  profile: 'standard-profile', unit: '1u', wallGenerator: 'classic',
  fontId: 'helvetiker-regular', legendSource: { type: 'letter', text: 'A', fontId: 'helvetiker-regular' },
  legend: { contours: [[[0, 0], [10, 0], [10, 10]]], strokeGeoms: [], box: { min: { x: 0, y: 0 }, max: { x: 10, y: 10 } }, name: 'A-Roboto' },
};
check(
  'the test project carries every field Save writes',
  savedKeys.every((k) => k in state),
  savedKeys.filter((k) => !(k in state)).join(', ') || 'all there',
);

const text = projectFileText(state);
const written = JSON.parse(text);
check('the file names the keycap generator, first', Object.keys(written)[0] === 'app' && written.app === PROJECT_FILE.app, JSON.stringify(written.app));
check('the file is indented as Save has always written it', text.startsWith('{\n  "app": "keycap-generator",\n  "size": 8.4,'));
const { app: _app, ...rest } = written;
check('apart from app, the file is the project', same(rest, state));

// ------------------------------------------------------------------ what Load opens
const back = await load(fileOf(text));
check('Load opens it and hands the project over once', back.applied.length === 1 && back.got !== null);
check('what Load hands over is what was saved, without app', same(back.applied[0], state) && !('app' in back.applied[0]));

const older = await load(fileOf(JSON.stringify(state, null, 2)));
check('a project saved before the app key existed still opens', older.applied.length === 1 && same(older.applied[0], state));

check('nothing was refused so far', logged === 0, `${logged} logged`);

// ------------------------------------------------------------------ what Load refuses
const refused = async (name, file) => {
  const before = logged;
  const r = await load(file);
  check(name, r.got === null && r.applied.length === 0 && logged === before + 1, `returned ${JSON.stringify(r.got)}`);
};
await refused('{} is refused, not opened as the defaults', fileOf('{}'));
await refused('another generator\'s project is refused', fileOf(JSON.stringify({ app: 'clicker-generator', ...state })));
await refused('an older file from another generator, without the keycap\'s keys, is refused',
  fileOf(JSON.stringify({ style: 'tuck', lengthMm: 60, widthMm: 40, heightMm: 30 })));
await refused('text that is not JSON is refused', fileOf('size=8', 'notes.txt'));
await refused('a JSON list is refused', fileOf('[8, 0.5, 0]'));

console.log(fails.length ? `\n${fails.length} FAILED, ${pass} passed` : `\nall ${pass} project file checks pass`);
process.exit(fails.length ? 1 : 0);
