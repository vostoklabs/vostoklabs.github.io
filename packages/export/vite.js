// The MakerLab build, for an app's vite.config.ts (`import { makerlabSeam, makerworldBuildId }
// from '@vostok/export/vite'`). Plain JavaScript, because Vite hands a config's bare imports to
// Node as they are.

import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

/** What the stand-in answers in every build but MakerLab's: nothing is embedded, nothing is
 *  connected, nothing is unlocked. One stub for every app, so it can name more than one app
 *  imports; a name nobody imports costs nothing. */
const STUB = [
  'export const MAKERLAB = false;',
  'export const isEmbedded = () => false;',
  'export async function initMakerlab() { return null; }',
  'export const isReady = () => false;',
  'export const can = () => false;',
  'export const needsUpdate = () => false;',
  'export async function sdkExport() { throw new Error("Not available in this build"); }',
  'export const isExportCancelled = () => false;',
  'export async function sdkToast() {}',
  'export async function buyMeACoffee() {}',
  'export const isUnlocked = () => false;',
  'export async function ensureAccess() { return false; }',
  'export const currentPrice = () => null;',
  // The app's own licence control inside MakerLab, built by its glue; none anywhere else.
  'export const licenceButton = () => null;',
].join('\n');

/** `virtual:makerlab`, the seam between an app and the MakerLab host.
 *
 *  In the MakerLab build (`enabled`) it is the app's own glue, `<appDir>/src/makerlab/glue.ts`,
 *  which is gitignored because it imports the host's SDK. In every other build it is the stub
 *  above, whose `MAKERLAB` is the literal `false`: no glue enters the module graph, so the site
 *  and the offline page carry none of it, and a clone without the glue still builds. */
export function makerlabSeam(enabled, appDir) {
  const STUB_ID = '\0virtual:makerlab-stub';
  return {
    name: 'vostok:makerlab',
    resolveId(id) {
      if (id !== 'virtual:makerlab') return null;
      return enabled ? join(appDir, 'src', 'makerlab', 'glue.ts') : STUB_ID;
    },
    load(id) {
      return id === STUB_ID ? STUB : null;
    },
  };
}

/** The MakerLab build's id, `mw-<commit>-<yyyymmdd>` (UTC), for the provenance mark: a file found
 *  in the wild can be traced to the submission it came from. `VITE_BUILD_ID` set from outside
 *  wins; outside a git checkout the commit reads `nogit` and the date still tells builds apart. */
export function makerworldBuildId(appDir) {
  if (process.env.VITE_BUILD_ID) return process.env.VITE_BUILD_ID;
  let commit = 'nogit';
  try {
    commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: appDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || commit;
  } catch {
    // A copied folder, not a checkout.
  }
  return `mw-${commit}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;
}
