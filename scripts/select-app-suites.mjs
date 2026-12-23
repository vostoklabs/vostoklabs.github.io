#!/usr/bin/env node
// Picks which slow geometry `app-suites` jobs in .github/workflows/check.yml need to run for a
// commit range. A suite runs if its own directory or any workspace package it depends on changed,
// or if shared repo/CI config changed. When in doubt (workflow_dispatch, missing base commit,
// force-push), runs all suites.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

// Ornament Studio's suite is left out: it builds every design the app offers and took 12 to 17
// minutes a run, longer than every other job, while the deploy waited on it. It still runs locally:
// `pnpm --filter ornament-studio test`.
export const SUITES = [
  { name: 'business-card', dir: 'apps/business-card' },
  { name: 'photo-frame', dir: 'apps/photo-frame' },
  { name: 'pegboard', dir: 'apps/pegboard' },
  { name: 'box-generator', dir: 'apps/box-generator' },
  { name: 'love-gifts', dir: 'apps/love-gifts' },
  { name: '@vostok/turned', dir: 'packages/turned' },
];

const GLOBAL_FILES = new Set([
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig.base.json',
  '.github/workflows/check.yml',
  'scripts/select-app-suites.mjs',
]);

// `config/` (@vostok/brand) only holds URLs, prices and copy strings; `pnpm typecheck` in `check`
// covers it without re-running 17 minutes of 3D geometry suites.
const IGNORED_DEP_DIRS = new Set(['config']);

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function loadWorkspacePackages() {
  const byName = new Map();
  for (const parent of ['packages', 'apps']) {
    const base = join(ROOT, parent);
    if (!existsSync(base)) continue;
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pkgPath = join(base, entry.name, 'package.json');
      if (!existsSync(pkgPath)) continue;
      const pkg = readJson(pkgPath);
      if (pkg.name) {
        byName.set(pkg.name, {
          name: pkg.name,
          dir: `${parent}/${entry.name}`,
          deps: Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }),
        });
      }
    }
  }
  return byName;
}

function watchedDirsFor(suite, packagesByName) {
  const dirs = new Set([suite.dir]);
  const visited = new Set([suite.name]);
  const queue = [suite.name];
  let usesManifold = false;

  while (queue.length) {
    const pkg = packagesByName.get(queue.shift());
    if (!pkg) continue;
    for (const dep of pkg.deps) {
      if (dep === 'manifold-3d' || dep === '@vostok/manifold') usesManifold = true;
      const target = packagesByName.get(dep);
      if (!target || IGNORED_DEP_DIRS.has(target.dir) || visited.has(dep)) continue;
      visited.add(dep);
      dirs.add(target.dir);
      queue.push(dep);
    }
  }

  if (usesManifold) dirs.add('packages/manifold-noeval');
  return [...dirs];
}

export function selectSuites(changedFiles) {
  const normalized = changedFiles.map((f) => f.replace(/\\/g, '/').trim()).filter(Boolean);
  if (normalized.some((f) => GLOBAL_FILES.has(f))) {
    return SUITES.map((s) => s.name);
  }
  const packagesByName = loadWorkspacePackages();
  const selected = [];
  for (const suite of SUITES) {
    const dirs = watchedDirsFor(suite, packagesByName);
    const hit = normalized.some((f) => dirs.some((d) => f === d || f.startsWith(`${d}/`)));
    if (hit) selected.push(suite.name);
  }
  return selected;
}

function changedFilesSince(base) {
  if (!base || /^0+$/.test(base)) return null;
  try {
    const out = execFileSync('git', ['diff', '--name-only', `${base}..HEAD`], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return out.split(/\r?\n/).filter(Boolean);
  } catch {
    return null;
  }
}

function main() {
  const args = process.argv.slice(2);
  let base = '';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--base' && args[i + 1]) base = args[++i];
  }

  const changed = changedFilesSince(base);
  const suites = changed === null ? SUITES.map((s) => s.name) : selectSuites(changed);
  if (changed === null) {
    console.error('select-app-suites: no usable base commit; running all suites.');
  } else {
    console.error(`select-app-suites: ${changed.length} changed file(s) -> ${JSON.stringify(suites)}`);
  }
  process.stdout.write(JSON.stringify(suites) + '\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
