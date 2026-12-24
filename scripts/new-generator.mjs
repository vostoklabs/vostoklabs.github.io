#!/usr/bin/env node
/*
  pnpm new:generator <id> ["Display Name"] ["one-line description"]

  Copies apps/generator-template into apps/<id> and performs the whole rename
  checklist from the template's README — the strings that are *wrong* rather
  than merely generic, three of which silently collide with the template if they
  are missed (the theme key, the export provenance id, the project file's id).

  It exists because the checklist was a manual ritual, and a manual ritual is one
  that gets half-followed: the shipped generators drifted apart on exactly the
  items below, and two of them shipped with the browser's default serif because
  the copy step was skipped altogether.

  Nothing here touches geometry. After this runs, the new app builds and exports a
  real 3MF; the work is replacing src/geometry.ts and the settings in src/state.ts.
*/

import { existsSync, readdirSync, mkdirSync, copyFileSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { licenseMarkdown } from './licenses.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATE = join(ROOT, 'apps', 'generator-template');
const SKIP = new Set(['node_modules', 'dist', '.turbo', '.vite']);

const [rawId, rawTitle, rawDescription] = process.argv.slice(2);

if (!rawId) {
  console.error('usage: pnpm new:generator <id> ["Display Name"] ["one-line description"]');
  process.exit(1);
}

const id = rawId.trim();
if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id)) {
  console.error(`"${id}" is not a valid id — use lowercase kebab-case, e.g. cable-clip.`);
  process.exit(1);
}

const appDir = join(ROOT, 'apps', id);
if (existsSync(appDir)) {
  console.error(`apps/${id} already exists. Pick another id or delete it first.`);
  process.exit(1);
}

const title = rawTitle?.trim() || titleCase(id);
const description = rawDescription?.trim() || `One line on what ${title} makes and who it is for.`;
const prefix = cssPrefix(id);
const camel = id.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());

// ---------------------------------------------------------------------------
// 1. Copy the template
// ---------------------------------------------------------------------------
copyDir(TEMPLATE, appDir);

// ---------------------------------------------------------------------------
// 2. The rename checklist
// ---------------------------------------------------------------------------
edit('package.json', (s) => {
  const pkg = JSON.parse(s);
  pkg.name = id;
  pkg.description = description;
  return JSON.stringify(pkg, null, 2) + '\n';
});

edit('index.html', (s) =>
  s
    .replace('<title>Generator Template · Vostok Labs</title>', `<title>${escapeHtml(title)} · Vostok Labs</title>`)
    .replace(
      'content="Starter template for a Vostok Labs parametric generator."',
      `content="${escapeHtml(description)}"`,
    ),
);

edit(
  'src/main.ts',
  (s) =>
    s
      // These collide with the template (and with each other across apps) if missed.
      .replace("themeStorageKey: 'template-theme'", `themeStorageKey: '${id}-theme'`)
      .replace("generator: 'generator-template'", `generator: '${id}'`)
      // The id written into every saved project. Missed, the app and the template open each
      // other's project files.
      .replace("app: 'generator-template'", `app: '${id}'`)
      // Provenance + what the user sees in their Downloads folder.
      .replace("application: 'Vostok Labs Generator Template'", `application: 'Vostok Labs ${title}'`)
      .replace("title: 'Tag',", `title: '${title}',`)
      .replace("}, 'tag.3mf');", `}, '${id}.3mf');`)
      .replace("'tag-project.json'", `'${id}-project.json'`)
      .replace("title: 'Generator Template help'", `title: '${title} help'`)
      // Both of them: the header and the credit strip pinned at the panel's foot carry the name.
      // The header is the name alone; the description goes in index.html and package.json.
      .replaceAll("title: 'My Generator',", `title: '${title}',`)
      .replaceAll('tpl-', `${prefix}-`),
  [
    "'template-theme'",
    // The template's id, anywhere: the provenance id and the project file's both carry it.
    "'generator-template'",
    "'Vostok Labs Generator Template'",
    "title: 'Tag',",
    "'tag.3mf'",
    "'tag-project.json'",
    "'Generator Template help'",
    "'My Generator'",
  ],
);

edit('src/style.css', (s) => s.replaceAll('tpl-', `${prefix}-`));

// The template's README documents the template itself; the new app gets a stub that
// points back at it rather than a copy that will rot.
edit('README.md', () => appReadme({ id, title, description }));

// Same reason, and it matters more here: a copied LICENSE.md would carry another app's
// name and a stale price into a legal document. Generated from brand instead — see
// scripts/licenses.mjs, and `pnpm gen:licenses` to rewrite them all.
edit('LICENSE.md', () => licenseMarkdown({ title }));

// ---------------------------------------------------------------------------
// 3. Wire it into the repo: launch config
// ---------------------------------------------------------------------------
const launchPath = join(ROOT, '.claude', 'launch.json');
let port = null;
if (existsSync(launchPath)) {
  const launch = JSON.parse(readFileSync(launchPath, 'utf8'));
  const used = new Set(launch.configurations.map((c) => c.port).filter(Boolean));
  port = 5199;
  while (used.has(port)) port -= 1;
  launch.configurations.push({
    name: id,
    runtimeExecutable: 'pnpm',
    // No `--` separator: pnpm 10 forwards it literally, vite reads it as a positional
    // argument and quietly ignores the port that follows — so the preview opens a tab on
    // a port nothing is serving. Every entry in this file had that bug.
    runtimeArgs: ['--filter', id, 'dev', '--port', String(port), '--strictPort'],
    port,
  });
  writeFileSync(launchPath, JSON.stringify(launch, null, 2) + '\n');
}

// No root package.json scripts: that file is tracked, so a dev:/build: entry would publish the
// name of an app that is still private. Add them on the day it ships.

// ---------------------------------------------------------------------------
console.log(`
Created apps/${id} from the generator template.

  name        ${id}
  title       ${title}
  css prefix  ${prefix}-
  dev port    ${port ?? '(no .claude/launch.json — add one yourself)'}

Next:
  1. pnpm install                       (links the workspace deps)
  2. pnpm --filter ${id} dev
  3. Decide the rail's categories before the first slider: one thing the customer
     would name per category, an icon that pictures it, every setting in the
     category it changes ("Categories and settings that make sense" in
     apps/generator-template/README.md).
  4. Replace src/geometry.ts, the settings in src/state.ts and tests/geometry.test.mts —
     everything else (shell, rail, viewer, plate, export, licence nudge) already works.
  5. Ship: add the entry to generators.json and a build+copy step to
     .github/workflows/deploy.yml, or the hub card is a 404.

The one rule that is easiest to break and hardest to undo:

  Every control is a kit component. button(), iconButton(), buttonRow(),
  toggleSwitch(), sliderRow(), segmentedControl(), selectField(), dpad(),
  dropZone(), dialog(), toast(). Never a bare <button>, and never
  el('button', { className: 'vl-btn' }) — a class ladder is not a component,
  which is how the catalogue grew 163 hand-built buttons wearing class names
  the kit has never defined. If the kit cannot express your control, widen the
  kit; the answer is never a local class. \`pnpm check:ui\` enforces it.

Unpublished: apps/${id} stays out of git (apps/ is private by default) until the day it ships — then add "!apps/${id}/" to .gitignore, its generators.json entry, root dev:${camel}/build:${camel} scripts, and its build+copy steps in .github/workflows/deploy.yml.
`);

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
function copyDir(from, to) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from)) {
    if (SKIP.has(entry)) continue;
    const src = join(from, entry);
    const dest = join(to, entry);
    if (statSync(src).isDirectory()) copyDir(src, dest);
    else copyFileSync(src, dest);
  }
}

/** Rewrite one file of the new app. `gone` lists template text the edit must have replaced: a
 *  `.replace()` whose target the template no longer contains changes nothing and says nothing,
 *  which is how every scaffolded app came to save its project as `tag-project.json`. */
function edit(relative, fn, gone = []) {
  const path = join(appDir, relative);
  const after = fn(readFileSync(path, 'utf8'));
  const left = gone.filter((text) => after.includes(text));
  if (left.length) {
    throw new Error(`apps/${id}/${relative}: the template changed, so these were not renamed: ${left.join(', ')}. Update scripts/new-generator.mjs.`);
  }
  writeFileSync(path, after);
}

function titleCase(value) {
  return value
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/** Short, app-local class prefix: initials for a multi-word id, first letters otherwise.
 *  Never `vl` — that belongs to the kit. */
function cssPrefix(value) {
  const parts = value.split('-');
  const candidate = parts.length > 1 ? parts.map((p) => p[0]).join('') : value.slice(0, 2);
  return candidate === 'vl' ? value.slice(0, 3) : candidate;
}

function escapeHtml(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function appReadme({ id, title, description }) {
  return `# ${title}

${description}

\`\`\`bash
pnpm --filter ${id} dev
\`\`\`

Scaffolded from \`apps/generator-template\` with \`pnpm new:generator\`. That template's
[README](../generator-template/README.md) is still the reference for the layout, the rules
for the rail's categories and the settings in them, the numbered \`main.ts\` walkthrough, the
export rules and the "nothing may jump" bar — read it there rather than copying it here, so
it stays true when the kit moves.

## What is app-specific here

- \`src/geometry.ts\` — the builder. Emits \`{ name, positions, indices, color }\` parts, and says
  what is wrong with them (\`diagnose\`).
- \`src/worker.ts\` — runs the builder off the screen's thread.
- \`src/state.ts\` — the settings object; Save/Load serialise exactly this.
- \`src/main.ts\` — the controls, the rail's categories and what goes on the right.
- \`tests/geometry.test.mts\` — what the geometry promises, checked without a browser.
- \`src/style.css\` — only what is unique to this app. Anything a second generator could
  want belongs in \`@vostok/ui-kit\`.
`;
}
