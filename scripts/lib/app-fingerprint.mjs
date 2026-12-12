// An app's fingerprint: one hash of everything its build reads, so a deploy can tell an app that
// has not changed since the last deploy and keep what that one built, instead of building every
// app on every push.
//
//   node scripts/lib/app-fingerprint.mjs <app folder> [--mode site|html] [--list]
//
// What an app's build reads: its own folder, and every workspace package it reaches, followed
// through declared dependencies, imports of a package by name, and relative paths that land in
// another package or outside every package (a Vite alias to packages/manifold-noeval, a file in
// scripts/). Plus the lockfile, the workspace settings, the root TypeScript config, the offline
// build scripts and this file. Tests and catalogues are left out: no build reads them. Files are read as git
// tracks them (the commit, in CI), so a file git does not track is never an input.
//
// Two things are left out on purpose. VITE_BUILD_ID: a reused build keeps the commit it was built
// from, which is the commit its code came from. And the root package.json's scripts: an app is
// built with `pnpm --filter`, which never reads them.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** Change it and every app builds once more. */
const VERSION = 'app-fingerprint 1';

/** Read by every build, whatever the app. */
const ALWAYS = ['pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.base.json', 'scripts/offline.mjs', 'scripts/offline-config.mjs', 'scripts/lib/app-fingerprint.mjs'];

/** The fields of the root package.json a build depends on. */
const ROOT_FIELDS = ['dependencies', 'devDependencies', 'pnpm', 'packageManager', 'engines', 'overrides', 'resolutions'];

const TEXT = /\.(?:[cm]?[jt]sx?|json|css|html)$/;
/** What no build reads: tests, and a package's catalogue.json (the shelf's index, for people). */
const TEST = /(?:^|\/)tests?\/|\.test\.[^/]+$|(?:^|\/)catalogue\.json$/;
const SPECIFIER = /(?:from\s*|import\s*\(\s*|require\s*\(\s*|@import\s+(?:url\(\s*)?)['"]([^'"\n]+)['"]/g;
const RELATIVE = /['"`](\.{1,2}\/[^'"`\n]*)['"`]/g;

const posix = (p) => p.split(sep).join('/');

/** Every tracked file and its blob, read once. */
function tracked() {
  const out = new Map();
  const raw = execFileSync('git', ['ls-files', '-s', '-z'], { cwd: ROOT, maxBuffer: 1 << 28 }).toString('utf8');
  for (const entry of raw.split('\0')) {
    const m = /^\d+ ([0-9a-f]+) \d\t(.+)$/s.exec(entry);
    if (m) out.set(m[2], m[1]);
  }
  return out;
}

/** The workspace's packages: their folders, and their folders by package name. */
function workspace(files) {
  const dirs = new Set();
  const byName = new Map();
  for (const path of files.keys()) {
    const m = /^((?:apps|packages)\/[^/]+|config)\/package\.json$/.exec(path);
    if (!m) continue;
    dirs.add(m[1]);
    const name = JSON.parse(readFileSync(join(ROOT, path), 'utf8')).name;
    if (name) byName.set(name, m[1]);
  }
  return { dirs, byName };
}

const packageOf = (path, dirs) => {
  for (const d of dirs) if (path === d || path.startsWith(d + '/')) return d;
  return null;
};

const bareName = (spec) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]);

/**
 * The fingerprint of `folder` (under apps/) for one kind of build: `site`, the app as the site
 * serves it (it reads VITE_SITE_FONTS), or `html`, the one-file copy.
 */
export function appFingerprint(folder, mode = 'site', files = tracked()) {
  const { dirs, byName } = workspace(files);
  const start = `apps/${folder}`;
  if (!dirs.has(start)) throw new Error(`no app at ${start}`);

  const reached = new Set();
  const extra = new Set(ALWAYS.filter((p) => files.has(p)));
  const queue = [start];
  while (queue.length) {
    const dir = queue.pop();
    if (reached.has(dir)) continue;
    reached.add(dir);
    const reach = (path) => {
      const pkg = packageOf(path, dirs);
      if (pkg) {
        // Shelf code never reaches into an app (check:layers holds it); a path that does is a
        // developer script borrowing a tool from the hub, which no build runs.
        if (pkg.startsWith('apps/') && pkg !== start) return;
        if (!reached.has(pkg)) queue.push(pkg);
        return;
      }
      // Outside every package: the file, or the tracked files of the folder, it names.
      if (files.has(path)) extra.add(path);
      else if (path && !['apps', 'packages'].includes(path)) for (const p of files.keys()) if (p.startsWith(path + '/') && !TEST.test(p)) extra.add(p);
    };
    const pkgJson = JSON.parse(readFileSync(join(ROOT, dir, 'package.json'), 'utf8'));
    for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      for (const name of Object.keys(pkgJson[field] ?? {})) if (byName.has(name)) reach(byName.get(name));
    }
    for (const path of files.keys()) {
      if (!path.startsWith(dir + '/') || TEST.test(path) || !TEXT.test(path)) continue;
      const text = readFileSync(join(ROOT, path), 'utf8');
      for (const m of text.matchAll(SPECIFIER)) {
        const name = bareName(m[1]);
        if (byName.has(name)) reach(byName.get(name));
      }
      for (const m of text.matchAll(RELATIVE)) {
        const target = posix(relative(ROOT, resolve(ROOT, dirname(path), m[1]))).replace(/\/$/, '');
        if (!target.startsWith('..') && target !== '' && !target.startsWith(dir + '/') && target !== dir) reach(target);
      }
    }
  }

  const inputs = [];
  for (const [path, blob] of files) {
    if (TEST.test(path)) continue;
    if (extra.has(path) || [...reached].some((d) => path.startsWith(d + '/'))) inputs.push([path, blob]);
  }
  inputs.sort((a, b) => (a[0] < b[0] ? -1 : 1));

  const rootPkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const hash = createHash('sha256');
  hash.update(`${VERSION}\n${mode}\n`);
  hash.update(`VITE_SITE_FONTS=${mode === 'site' ? (process.env.VITE_SITE_FONTS ?? '') : ''}\n`);
  hash.update(JSON.stringify(ROOT_FIELDS.map((f) => [f, rootPkg[f] ?? null])) + '\n');
  for (const [path, blob] of inputs) hash.update(`${blob} ${path}\n`);
  return { hash: hash.digest('hex').slice(0, 32), packages: [...reached].sort(), inputs: inputs.map(([p]) => p) };
}

/** Every app folder that builds (apps/<folder>/package.json with a build script), hub aside. */
export function appFolders(files = tracked()) {
  return [...workspace(files).dirs]
    .filter((d) => d.startsWith('apps/') && d !== 'apps/hub')
    .filter((d) => JSON.parse(readFileSync(join(ROOT, d, 'package.json'), 'utf8')).scripts?.build)
    .map((d) => d.slice('apps/'.length))
    .sort();
}

export { tracked };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const folder = args.find((a) => !a.startsWith('--'));
  const mode = args.includes('--mode') ? args[args.indexOf('--mode') + 1] : 'site';
  if (!folder || !existsSync(join(ROOT, 'apps', folder))) {
    console.error('usage: node scripts/lib/app-fingerprint.mjs <app folder> [--mode site|html] [--list]');
    process.exit(1);
  }
  const fp = appFingerprint(folder, mode);
  console.log(fp.hash);
  if (args.includes('--list')) {
    console.log(`packages: ${fp.packages.join(', ')}`);
    console.log(`${fp.inputs.length} files, outside packages: ${fp.inputs.filter((p) => !fp.packages.some((d) => p.startsWith(d + '/'))).join(', ')}`);
  }
}
