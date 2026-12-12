// One app's build for the site, made only when something it reads has changed.
//
//   node scripts/site-app.mjs <app folder>   apps/<folder>/dist, built or kept
//   node scripts/site-app.mjs --key          one hash of every app's fingerprint
//
// The deploy keeps each app's last build in .app-cache/site/<folder>/ (restored from the Actions
// cache under --key, the newest one when no key matches) beside the fingerprint it was built from
// (scripts/lib/app-fingerprint.mjs). When the fingerprint still matches, that build is the app's
// dist/ again; otherwise the app builds with `pnpm --filter` and the cache takes the new one. An
// app nobody changed keeps the very same files, so its installed copies have nothing to update.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { ROOT, appFingerprint, appFolders, tracked } from './lib/app-fingerprint.mjs';

const CACHE = join(ROOT, '.app-cache', 'site');
const arg = process.argv[2];

if (arg === '--key') {
  const files = tracked();
  const all = createHash('sha256');
  for (const folder of appFolders(files)) all.update(`${folder} ${appFingerprint(folder, 'site', files).hash}\n`);
  console.log(all.digest('hex').slice(0, 32));
  process.exit(0);
}
if (!arg || !existsSync(join(ROOT, 'apps', arg, 'package.json'))) {
  console.error('usage: node scripts/site-app.mjs <app folder> | --key');
  process.exit(1);
}

const folder = arg;
const fingerprint = appFingerprint(folder, 'site').hash;
const kept = join(CACHE, folder);
const dist = join(ROOT, 'apps', folder, 'dist');
const keptPrint = join(kept, 'fingerprint');

rmSync(dist, { recursive: true, force: true });
if (existsSync(keptPrint) && readFileSync(keptPrint, 'utf8').trim() === fingerprint && existsSync(join(kept, 'dist'))) {
  cpSync(join(kept, 'dist'), dist, { recursive: true });
  console.log(`site app: ${folder} unchanged (${fingerprint}), kept its last build`);
} else {
  console.log(`site app: building ${folder} (${fingerprint})`);
  execFileSync('pnpm', ['--filter', `./apps/${folder}`, 'build'], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
  if (!existsSync(dist)) {
    console.error(`site app: ${folder} built no dist/`);
    process.exit(1);
  }
  rmSync(kept, { recursive: true, force: true });
  mkdirSync(kept, { recursive: true });
  cpSync(dist, join(kept, 'dist'), { recursive: true });
  writeFileSync(keptPrint, fingerprint + '\n');
}
