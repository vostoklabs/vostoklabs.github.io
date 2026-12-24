// The topper's 3MF, written by the shelf's writer (@vostok/export, "3MF export"): a part per
// color, on the plate the customer picked.
import { buildThreeMF, pauseForPocket, type ExportPart } from '@vostok/export';
import { plateSize, loadPlateChoice } from '@vostok/plates';
import { handPauses } from './geometry/noAms';
import type { TopperSettings } from './state';

/**
 * When the filament is changed by hand, the file asks for one filament and carries the pauses, so
 * a printer without an AMS takes it as it is. It then also carries the layer height the pauses
 * were worked out for: sliced at any other, they would miss the layer the letters start on.
 *
 * The heights come from the settings alone, so one list is right for every topper of a set.
 */
export function topperFile(parts: ExportPart[], s: TopperSettings, title: string): Uint8Array {
  const pauses = handPauses(s);
  // 0.2 mm is the profile's own height. Naming it would only show the profile as changed.
  const process = pauses.length && s.layerHeight !== 0.2 ? { layer_height: String(s.layerHeight) } : undefined;
  return buildThreeMF(pauses.length ? parts.map((p) => ({ ...p, extruder: 1 })) : parts, {
    title,
    generator: 'pen-topper',
    application: 'Vostok Labs Pen Topper Generator',
    buildId: import.meta.env.VITE_BUILD_ID,
    plateSize: plateSize(loadPlateChoice()),
    ...(process ? { process } : {}),
    ...(pauses.length ? { pauseAt: pauses.map((p) => pauseForPocket(p.z, process)) } : {}),
  });
}
