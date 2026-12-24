// The build worker: the geometry is made here, so the screen stays free to follow a drag while a
// build runs. A generator that uses manifold-3d loads it here too, inside the handler: a load
// that fails then fails that build, and reaches the status line.
import { answerRequests } from '@vostok/ui-kit/build-loop';
import { buildTag, type TagBuild, type TagText } from './geometry';
import type { TagSettings } from './state';

/** Everything a build needs, as plain data: a parsed font cannot be sent to a worker, so the
 *  text comes as outlines. */
export interface BuildRequest {
  settings: TagSettings;
  text: TagText;
}

answerRequests<BuildRequest, TagBuild>(({ settings, text }) => buildTag(settings, text), {
  // The meshes move to the screen rather than being copied.
  transfer: (built) => built.parts.flatMap((p) => [p.positions.buffer, p.indices.buffer] as Transferable[]),
});
