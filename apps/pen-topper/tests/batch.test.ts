/*
  A set of names, as the slicer sees it: one object per topper, its colours inside it.

  Every part once got a group of its own, so a set of two-colour toppers opened in the slicer as
  a loose plate and loose letters for every name.

  Run: pnpm --filter pen-topper test
*/
import { strFromU8, unzipSync } from 'fflate';
import { buildThreeMF } from '@vostok/export';
import { setParts } from '../src/batch';
import type { PartMesh, SetTopper } from '../src/types';

let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  -  ${detail}` : ''}`);
};

/** A tetrahedron at `x`: the smallest thing a 3MF will hold. */
const part = (name: string, x: number, color: [number, number, number]): PartMesh => ({
  name,
  positions: new Float32Array([x, 0, 0, x + 5, 0, 0, x, 5, 0, x, 0, 5]),
  indices: new Uint32Array([0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3]),
  color,
});
const topper = (label: string, plate: number, x: number): SetTopper => ({
  label, plate, parts: [part('Body', x, [20, 20, 20]), part('Text', x, [250, 250, 250])],
});

// Two children called Sam, one Ada, and one name on the second plate.
const set = [topper('Sam', 0, 0), topper('Sam', 0, 10), topper('Ada', 0, 20), topper('Eve', 1, 0)];
const plate1 = setParts(set, 0);
const groups = [...new Set(plate1.map((p) => p.group))];

check('plate 1 holds its three toppers, two parts each', plate1.length === 6);
check('one group per topper, the two Sams apart', groups.length === 3, groups.join(' | '));
check('a topper keeps its colours together', groups.every((g) => plate1.filter((p) => p.group === g).length === 2));
check('plate 2 holds only its own', setParts(set, 1).length === 2);

const model = strFromU8(unzipSync(buildThreeMF(plate1 as never, { title: 'set', designer: 'Test', application: 'Test', license: 'Test', generator: 'pen-topper', baseName: 'set' } as never))['3D/3dmodel.model']!);
check('the 3MF puts three objects on the plate', (model.match(/<item /g) ?? []).length === 3);
check('each object holds both its parts', [...model.matchAll(/<components>(.*?)<\/components>/g)].every((m) => m[1]!.split('<component ').length === 3));

console.log(failed ? `\n${failed} failed` : '\nall passed');
if (failed) process.exit(1);
