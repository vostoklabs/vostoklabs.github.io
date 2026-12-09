// A body that ends in a finial instead of its neck (`BodyOptions.finial`), held to its rules:
//   - the default changes nothing: every style but the Icicle at 50, 70 and 120, as drawn and as a
//     dragged curve, gives the outline it gave before the option existed (digests recorded from
//     that code), and `finial: null` is no finial;
//   - on every style that stands on its foot or its mouth, at 50, 70 and 120, and on a drawn curve,
//     a stem finial and a knob finial: the outline below where it leaves the neck's radius is the
//     neck's own (the words and the pattern stay where they were); nothing widens upwards faster
//     than the rule; nothing comes nearer the axis than the shoulder carried on at the rule (so the
//     wall over the cavity is never thinner than the shoulder's); it narrows to its waist and
//     ends at its head's top; the aspect is judged where the neck's top was;
//   - a body that prints standing on its neck takes no finial; bodyMesh does not turn one; the
//     relief's outside and its cavity build round one.
//
// Run: node packages/turned/tests/run.mjs finial
import { createHash } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { BODY, BODY_STYLES, bodyBase, bodyMesh, bodyOutline, styleCurve, type BodyFinial, type BodyOutline, type BodyStyle } from '../src/body';
import { reliefCavity, reliefMesh } from '../src/relief';
import { solidFromMesh } from '../../manifold/src/index';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const Module = (await import(pathToFileURL(`${root}packages/manifold-noeval/manifold.js`).href)).default;
const wasm = await Module();
wasm.setup();

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
  if (!ok || process.env.VERBOSE) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};
const digest = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
/** The Classic's second point pulled 2 mm out: a drawn curve. */
function dragged(style: BodyStyle, size: number) {
  const c = styleCurve(style, size);
  c.points[1] = [c.points[1]![0] + 2, c.points[1]![1]];
  return c;
}

// ---- the default changes nothing ----------------------------------------------------------------
// Recorded 2026-11-22 from body.ts as it was before the option, the same digests the code with it
// gives (JSON of the whole outline). The Icicle is left out: its own outline is being redrawn.
const BEFORE: Record<string, string> = {
  'classic:50:style': '253bc16fb17340c0', 'classic:50:curve': '42cd8e4320d8ac91', 'classic:70:style': 'b595daa39dd1b412', 'classic:70:curve': '49773eda9e8055b2', 'classic:120:style': '3c69764857048730', 'classic:120:curve': 'f875b8480ef7ead0',
  'drop:50:style': '9a4d13231876b292', 'drop:50:curve': '97248c72c41d6067', 'drop:70:style': '71ad8480e446baa0', 'drop:70:curve': '8228cdcf624ea6bd', 'drop:120:style': '4cc0a2f112849f7c', 'drop:120:curve': '718b5e25fc3c8359',
  'egg:50:style': '0701557e6d66f26c', 'egg:50:curve': '0a7bc6363e94b827', 'egg:70:style': '20aef669ad87a9ed', 'egg:70:curve': '905bfd021181732b', 'egg:120:style': 'd7784f152e0aa248', 'egg:120:curve': '0fa64e4942bba070',
  'onion:50:style': '81e33432190f2109', 'onion:50:curve': '8cb9ad2d6590f904', 'onion:70:style': '31b275c9e5e8cc18', 'onion:70:curve': 'bcd765eefe37c637', 'onion:120:style': '68291ca8327458de', 'onion:120:curve': 'fac9c10d7e9b1331',
  'lantern:50:style': '90fcfcc87fd9b099', 'lantern:50:curve': '1f2b837aadfb505e', 'lantern:70:style': '36447e48dd1d1adb', 'lantern:70:curve': 'fe5d422576848bd1', 'lantern:120:style': '2b95482bd178036b', 'lantern:120:curve': '3beebdcdf0bf9c37',
  'spindle:50:style': 'b80a35b80381cc4d', 'spindle:50:curve': '2231e7e39ac69050', 'spindle:70:style': '7d17eb418717a028', 'spindle:70:curve': 'ad87afc926643059', 'spindle:120:style': 'd1b696cccb0cd23e', 'spindle:120:curve': '522f0baf6a45f378',
  'bell:50:style': '8b9ffe9582544291', 'bell:50:curve': 'c61ab44d750f89df', 'bell:70:style': '8e003673d4e6e4ee', 'bell:70:curve': '3e1f3fbeef597b22', 'bell:120:style': 'da72cd9876039da2', 'bell:120:curve': 'f0e4f5801daa5fc5',
  'open-bell:50:style': '89ae838fbcf29a91', 'open-bell:50:curve': 'd531df91e2597941', 'open-bell:70:style': 'e65c63612eb67d79', 'open-bell:70:curve': 'd64bf0ea5d5c7970', 'open-bell:120:style': '198fe2f3f96e356f', 'open-bell:120:curve': 'bcfe21f1e9b98d09',
  // The Jingle bell's, recorded again after its outline was redrawn (the double-bead band).
  'sleigh-bell:50:style': '138e41658d3cfe2e', 'sleigh-bell:50:curve': '71a2c90d00a824b4', 'sleigh-bell:70:style': '08b96b9a61e77db9', 'sleigh-bell:70:curve': '8e0d98680a66e51b', 'sleigh-bell:120:style': '109ba326fa1af409', 'sleigh-bell:120:curve': 'ece711734b2346eb',
  'snowman:50:style': '11687b786b60e1e0', 'snowman:50:curve': '0ad8b31c386b6dd2', 'snowman:70:style': '2542d4eada049e6b', 'snowman:70:curve': '023a6ebda0c46dcb', 'snowman:120:style': '0dddb72b7a482812', 'snowman:120:curve': '1856a327d8800cb2',
  'tree:50:style': 'a952e615edbd4dd9', 'tree:50:curve': '28df45c7d7c6c075', 'tree:70:style': '430051afe15359ce', 'tree:70:curve': 'a7fcf13a9513dd28', 'tree:120:style': '5465d734a9208261', 'tree:120:curve': '99da85f6d8478719',
};
for (const [key, want] of Object.entries(BEFORE)) {
  const [style, size, kind] = key.split(':') as [BodyStyle, string, string];
  const curve = kind === 'curve' ? dragged(style, Number(size)) : null;
  const plain = bodyOutline({ style, size: Number(size), curve });
  const nulled = bodyOutline({ style, size: Number(size), curve, finial: null });
  check(`${key}: the outline as before the option`, digest(plain) === want && digest(nulled) === want && !('finial' in plain), `${digest(plain)} / ${digest(nulled)} vs ${want}`);
}

// ---- two finials, every style that stands on its foot or its mouth ------------------------------
const STEM: BodyFinial = { waist: 4.3, lean: 0.4, sweep: 4, rise: 6, head: [[4.3, 0], [4.3, 1]] };
const knobHead: [number, number][] = [[3.8, 0], [3.8, 0.6]];
{
  const R = 5.5;
  const c = 0.6 + 2 * R * Math.SQRT1_2 - 3.8;
  for (let a = -45; a < 90; a += 5) knobHead.push([R * Math.cos((a * Math.PI) / 180), c + R * Math.sin((a * Math.PI) / 180)]);
  knobHead.push([0.3, c + Math.sqrt(R * R - 0.09)]);
}
const KNOB: BodyFinial = { waist: 3.8, lean: 0.4, sweep: 4, head: knobHead };
const L = 1 / Math.tan((BODY.alphaDefault * Math.PI) / 180);

/** r of the outline at z (rising), by its polyline. */
function rAt(o: BodyOutline, z: number): number {
  const P = o.outer;
  for (let i = 1; i < P.length; i++)
    if (P[i]!.z >= z) {
      const a = P[i - 1]!;
      const b = P[i]!;
      return a.r + ((b.r - a.r) * (z - a.z)) / (b.z - a.z || 1);
    }
  return P[P.length - 1]!.r;
}

const rows: string[] = [];
for (const style of BODY_STYLES.filter((s) => bodyBase(s) !== 'point'))
  for (const size of [50, 70, 120])
    for (const curve of size === 70 ? [false, true] : [false])
      for (const [name, f] of [['stem', STEM], ['knob', KNOB]] as const) {
        const tag = `${name} on ${style} ${size}${curve ? ' (drawn)' : ''}`;
        const c = curve ? dragged(style, size) : null;
        const plain = bodyOutline({ style, size, curve: c });
        const o = bodyOutline({ style, size, curve: c, finial: f });
        const fin = o.finial;
        check(`${tag}: says where it starts, its head no lower than its rise`, !!fin && fin.base >= plain.neckStart - 0.06 && fin.head >= fin.base + (f.rise ?? 0) - 1e-9 && fin.head > fin.base, fin ? `${fin.base.toFixed(2)} / ${fin.head.toFixed(2)}` : 'none');
        if (!fin) continue;
        // Below the finial, the neck's own outline, point for point.
        let worst = 0;
        for (const p of o.outer) if (p.z < fin.base - 1) worst = Math.max(worst, Math.abs(p.r - rAt(plain, p.z)));
        check(`${tag}: the outline below it as the neck's`, worst < 1e-9, `${worst.toExponential(1)} mm`);
        check(`${tag}: the neck's start, the bore and the refusals as they were`, o.neckStart === plain.neckStart && o.boreBottom === plain.boreBottom && o.diagnostics.refused === plain.diagnostics.refused && o.diagnostics.brim === plain.diagnostics.brim);
        // Widening upwards no faster than the rule; never nearer the axis than the shoulder carried
        // on at the rule from where the outline leaves the neck's radius.
        let steep = 0;
        let thin = Infinity;
        let narrowest = Infinity;
        const P = o.outer;
        for (let i = 1; i < P.length; i++) {
          const a = P[i - 1]!;
          const b = P[i]!;
          if (a.z < fin.base) continue;
          const dz = b.z - a.z;
          if (dz > 1e-9) steep = Math.max(steep, (b.r - a.r) / dz);
          if (b.z < o.height - 0.5) {
            thin = Math.min(thin, b.r - (o.neckR - L * (b.z - fin.base)));
            if (b.z > fin.base + 1 && b.z < fin.head + f.head[1]![1] + 0.5) narrowest = Math.min(narrowest, b.r);
          }
        }
        check(`${tag}: nothing widening upwards flatter than 40°`, steep <= L + 0.02, `${steep.toFixed(2)} mm/mm, the rule ${L.toFixed(2)}`);
        check(`${tag}: never inside the shoulder carried on at the rule`, thin >= -0.02, `${thin.toFixed(3)} mm`);
        check(`${tag}: narrows to its waist, the head on it`, narrowest >= f.waist - 0.02 && narrowest <= f.waist + 0.5, `${narrowest.toFixed(2)} mm, the waist ${f.waist}`);
        const last = P[P.length - 1]!;
        const hEnd = f.head[f.head.length - 1]!;
        check(`${tag}: ends on its head's top`, Math.abs(last.z - (fin.head + hEnd[1])) < 1e-9 && last.r === hEnd[0] && o.height === last.z, `${last.r} at ${last.z.toFixed(2)}`);
        if (size === 70 && !curve) rows.push(`${tag.padEnd(26)} leaves the neck's radius ${(fin.base - o.neckStart).toFixed(1)} over its start, head ${(fin.head - fin.base).toFixed(1)} over that, top ${(o.height - plain.height).toFixed(1)} over the neck's`);
      }

// ---- what takes no finial, and what builds round one ---------------------------------------------
{
  let threw = false;
  try {
    bodyOutline({ style: 'icicle', size: 70, finial: STEM });
  } catch {
    threw = true;
  }
  check('a body printed standing on its neck takes no finial', threw);
  threw = false;
  try {
    bodyMesh(bodyOutline({ style: 'classic', size: 70, finial: KNOB }));
  } catch {
    threw = true;
  }
  check('bodyMesh does not turn a finial', threw);
  for (const pattern of ['smooth', 'ridges'] as const)
    for (const f of [STEM, KNOB]) {
      const o = bodyOutline({ style: 'classic', size: 70, finial: f });
      const { mesh, plan } = reliefMesh(o, { pattern }, 'coarse');
      const shell = solidFromMesh(wasm, mesh);
      const cavity = solidFromMesh(wasm, reliefCavity(o, plan, { segments: 48 }));
      const body = shell.subtract(cavity);
      check(`the relief's outside (${pattern}) and its cavity round a ${f === STEM ? 'stem' : 'knob'}`, shell.status() === 'NoError' && body.status() === 'NoError' && Math.abs(shell.boundingBox().max[2] - o.height) < 1e-3, `${shell.status()} / ${body.status()}`);
      for (const x of [shell, cavity, body]) x.delete();
    }
}

console.log(rows.join('\n'));
console.log(`\nfinial: ${pass}/${pass + fails.length} checks passed`);
if (fails.length) {
  console.log(fails.join('\n'));
  process.exit(1);
}
