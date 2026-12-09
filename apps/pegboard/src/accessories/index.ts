// The accessories, in the order the Accessory stop shows them. Adding one is a module in this folder,
// a builder in `geometry/index.ts`, and a line here.
import { ACCESSORY_IDS, accessoryOf } from '../state';
import { bin } from './bin';
import { shelf } from './shelf';
import { hook } from './hook';
import { round } from './round';
import { headphones } from './headphones';
import { cables } from './cables';
import { tools } from './tools';
import { drivers } from './drivers';
import { tape } from './tape';
import { model } from './model';
import type { Accessory, AccessoryId, Group } from './common';

const ALL: Accessory[] = [bin, shelf, hook, round, headphones, cables, tools, drivers, tape, model];
export const ACCESSORIES: Accessory[] = ALL.filter((a) => !a.draft);
export const GROUPS: Group[] = ['Basics', 'Workshop'];
export const accessoryById = (id: AccessoryId): Accessory => ACCESSORIES.find((a) => a.id === id) ?? bin;
export type States = Record<AccessoryId, any>;

/** The ready-mades most people come for, most wanted first: the right panel's Popular. */
export const POPULAR_READY: { accessory: AccessoryId; ready: string }[] = [
  { accessory: 'bin', ready: 'small-parts' },
  { accessory: 'headphones', ready: 'headphones' },
  { accessory: 'tools', ready: 'controller' },
  { accessory: 'tools', ready: 'pliers' },
  { accessory: 'drivers', ready: 'screwdrivers' },
  { accessory: 'tools', ready: 'calipers' },
  { accessory: 'tape', ready: 'spool' },
  { accessory: 'cables', ready: 'usb' },
  { accessory: 'bin', ready: 'pen-cup' },
  { accessory: 'round', ready: 'spray-cans' },
  { accessory: 'tape', ready: 'masking' },
  { accessory: 'shelf', ready: 'phone' },
];

/** A fresh set of settings, one for each accessory. */
export const freshStates = (): States => Object.fromEntries(ACCESSORIES.map((a) => [a.id, { ...a.defaults }])) as States;

/** The whole project: which accessory is on the stage, and every accessory's settings. The Bin's are
 *  the file's top level; each of the others is under its own name. */
export function toProject(id: AccessoryId, states: States) {
  const file: Record<string, unknown> = { ...(bin.toFile!(states.bin) as object), accessory: id };
  for (const a of ACCESSORIES) if (a !== bin) file[a.id] = states[a.id];
  return file;
}
/** Read a project back: anything wrong in it falls back, setting by setting. */
export function fromProject(raw: unknown): { id: AccessoryId; states: States } {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const states = Object.fromEntries(ACCESSORIES.map((a) => [a.id, a === bin ? a.coerce(data) : a.coerce(data[a.id])])) as States;
  const id = accessoryOf(data);
  return { id: ACCESSORIES.some((a) => a.id === id) ? id : 'bin', states };
}
export { ACCESSORY_IDS };
