/*
  Several build plates on the stage (`setPlateSpots`): one is drawn where it always was, more of
  them stand at the places given, sharing one mesh, and the floor reaches as far as they do.

    pnpm --filter @vostok/viewer test
*/
import * as THREE from 'three';
import { createBuildPlate } from '@vostok/plates/three';
import { getPlate } from '@vostok/plates';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  —  ${detail}` : ''}`);
};
const slabs = (g: THREE.Group) => g.children.filter((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh[];
const at = (o: THREE.Object3D) => `${o.position.x},${o.position.y}`;

const plate = createBuildPlate(THREE);
plate.setChoice('a1');
const { width, depth } = getPlate('a1')!.mesh;
check('one plate, at the origin, unless told otherwise', slabs(plate.object).length === 1 && at(slabs(plate.object)[0]!) === '0,0');
check('and it reaches half its longer side', plate.radius() === Math.max(width, depth) / 2, String(plate.radius()));

plate.setSpots([[-138, 0], [138, 0], [-138, -276]]);
const three = slabs(plate.object);
check('three plates stand at their places', three.map(at).join(' ') === '-138,0 138,0 -138,-276', three.map(at).join(' '));
check('they share one mesh and one material', three.every((m) => m.geometry === three[0]!.geometry && m.material === three[0]!.material));
check('each has its lines', plate.object.children.length === 6);
check('the floor reaches the farthest one', plate.radius() === 276 + Math.max(width, depth) / 2);

plate.setGhosted(true);
check('seen from below they all fade', (three[2]!.material as THREE.Material).transparent);
plate.setGhosted(false);
plate.setTheme('light');
check('a theme change keeps them', slabs(plate.object).length === 3);
plate.setChoice('grid');
check('the plain grid stays one, wide enough for all', plate.object.children.length === 1 && plate.radius() === 150 + 280, String(plate.radius()));
plate.setChoice('a1');
plate.setSpots([]);
check('none given: back to one at the origin', slabs(plate.object).length === 1 && at(slabs(plate.object)[0]!) === '0,0');

console.log(`\n${pass} pass, ${fails.length} fail`);
if (fails.length) process.exit(1);
