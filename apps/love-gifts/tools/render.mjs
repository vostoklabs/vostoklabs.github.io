// Dev only: hands shots to a private headless Chrome and writes the pictures. One browser, ended by
// its own process id whatever happens.
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { mkdirSync, rmSync, statSync } from 'node:fs';
import { APP, esbuild, join, writeFileSync } from './lib.mjs';
let js;
async function page() {
  if (!js) js = (await esbuild.build({ entryPoints: [join(APP, 'tools/studio.ts')], bundle: true, write: false, format: 'iife', target: 'es2022', logLevel: 'error' })).outputFiles[0].text;
  return js;
}
const LOCK = join(APP, 'node_modules', '.cache', 'studio.lock');
/** Only one browser at a time on this computer: wait for the one before. */
async function turn() {
  for (let i = 0; i < 900; i++) {
    try { mkdirSync(LOCK); return; } catch { try { if (Date.now() - statSync(LOCK).mtimeMs > 130000) rmSync(LOCK, { recursive: true, force: true }); } catch {} }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('waited too long for the studio');
}
/** shots: { name: Shot }, out(name) -> file path. Returns the names that failed. */
export async function render(shots, out, timeout = 110000) {
  await turn();
  try { return await run(shots, out, timeout); } finally { rmSync(LOCK, { recursive: true, force: true }); }
}
async function run(shots, out, timeout) {
  const code = await page();
  const failed = [];
  const profile = join(process.env.SCRATCH ?? tmpdir(), `lg-${process.pid}`);
  await new Promise((done, bad) => {
    let child;
    let timer;
    const end = (e) => { clearTimeout(timer); try { execFileSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore' }); } catch {} srv.close(); srv.closeAllConnections?.(); setTimeout(() => { try { rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch {} e ? bad(e) : done(); }, 150); };
    const srv = http.createServer((q, r) => {
      const body = []; q.on('data', (d) => body.push(d)); q.on('end', () => {
        const [, what, name] = q.url.split('/').map(decodeURIComponent);
        if (!what) { r.setHeader('content-type', 'text/html'); r.end('<!doctype html><meta charset=utf-8><body><script src="/js"></script>'); }
        else if (what === 'js') { r.setHeader('content-type', 'text/javascript'); r.end(code); }
        else if (what === 'shots') r.end(JSON.stringify(Object.keys(shots)));
        else if (what === 'shot') r.end(JSON.stringify(shots[name]));
        else if (what === 'pic') { writeFileSync(out(name), Buffer.from(Buffer.concat(body).toString().split(',')[1], 'base64')); r.end(); }
        else if (what === 'fail') { failed.push(name); console.log('FAILED', name, Buffer.concat(body).toString().slice(0, 300)); r.end(); }
        else if (what === 'done') { r.end(); setTimeout(() => end(), 30); }
        else { r.statusCode = 404; r.end(); }
      });
    });
    srv.listen(0, '127.0.0.1', () => {
      child = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--no-first-run', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--window-size=600,600', `--user-data-dir=${profile}`, `http://127.0.0.1:${srv.address().port}/`], { stdio: 'ignore' });
      timer = setTimeout(() => end(new Error('the studio took too long')), timeout);
    });
  });
  return failed;
}
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
/** A built gift as the studio's parts, in a view ('plate': as it prints, nothing else). */
export function partsOf(built, colours, view = 'plate') {
  const out = [];
  for (const p of built.pieces) for (const b of p.bodies) out.push({ p: b64(b.positions), i: b64(b.indices), c: colours[b.slot] ?? '#cccccc', m: b.show?.[view] ?? p.show?.[view] ?? null, crease: b.crease });
  for (const q of built.props) if (q.views ? q.views.includes(view) : view !== 'plate') out.push({ p: b64(q.positions), i: b64(q.indices), c: q.colour, f: q.finish });
  return out;
}
