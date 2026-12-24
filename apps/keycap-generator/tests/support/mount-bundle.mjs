/*
  The real mount() and the page it runs in (mount-page.js), bundled for node. Everything is the
  app's own but what draws: three's WebGL renderer, the profile pictures' viewer and the build
  plate. The scene, the camera and OrbitControls are three's, so a test can read where the camera
  is.

  `mountFile` runs another copy of the source, for comparing two versions.
*/
import { dirname } from 'node:path';
import { APP, bundleApp } from './app-bundle.mjs';

const RENDERER = `
export * from 'three';
export class WebGLRenderer {
  constructor() { this.domElement = document.createElement('canvas'); }
  setPixelRatio() {} setSize() {} setClearColor() {} dispose() {} forceContextLoss() {}
  render(scene, camera) { globalThis.__drawn = { scene, camera }; }
}`;
const PLATE = `export const createBuildPlate = (THREE) => ({
  object: new THREE.Group(), setChoice() {}, setTheme() {}, setGhosted() {}, dispose() {},
});`;
const VIEWER = `export const createViewer = () => ({
  controls: { addEventListener() {} }, setParts() {}, renderThumbnail: () => '', dispose() {},
});`;

export function bundleMount({ mountFile = './src/mount.js', tag = 'mount' } = {}) {
  const src = mountFile.startsWith('.') ? null : dirname(mountFile);
  const standIns = {
    name: 'nothing-draws',
    setup(b) {
      const fromMount = (a) => a.importer.replace(/\\/g, '/').endsWith('/src/mount.js');
      const give = (filter, name, contents) => {
        b.onResolve({ filter }, (a) => (fromMount(a) ? { path: name, namespace: 'nothing-draws' } : null));
        b.onLoad({ filter: new RegExp(`^${name}$`), namespace: 'nothing-draws' }, () => ({ contents, loader: 'js', resolveDir: APP }));
      };
      give(/^three$/, 'renderer', RENDERER);
      give(/^@vostok\/plates\/three$/, 'plate', PLATE);
      give(/^@vostok\/viewer$/, 'viewer', VIEWER);
      give(/^virtual:pro-pack$/, 'pro', 'export const mountProFeatures = () => null; export const PRO_CHANGELOG = [];');
      b.onResolve({ filter: /\.css$/ }, (a) => ({ path: a.path, namespace: 'empty' }));
      b.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: '', loader: 'js' }));
      // Another copy of the source sits outside the app: its packages are the app's.
      b.onResolve({ filter: /^[^.]/ }, (a) => (
        src && a.pluginData !== 'app' && a.kind !== 'entry-point' && a.resolveDir.replace(/\\/g, '/').startsWith(src.replace(/\\/g, '/'))
          && !/^(virtual:|manifold-3d|[A-Za-z]:)/.test(a.path) && !(a.path === '@vostok/export' && /\/(exports|mount)\.js$/.test(a.importer.replace(/\\/g, '/')))
          && !(a.path === '@vostok/ui-kit' && /\/exports\.js$/.test(a.importer.replace(/\\/g, '/')))
          ? b.resolve(a.path, { resolveDir: APP, kind: a.kind, pluginData: 'app' }) : null));
    },
  };
  return bundleApp([
    "export * from './tests/support/mount-page.js';",
    `export { mount } from ${JSON.stringify(mountFile)};`,
  ], tag, { plugins: [standIns], define: { 'import.meta.glob': '__viteGlob', 'import.meta.env': '{}' } });
}
