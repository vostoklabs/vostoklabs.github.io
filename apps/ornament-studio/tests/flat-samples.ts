// The words the flat pictures and tests show on each shape: the app's own samples, the words each
// outline opens with (src/flat-samples.ts), so a picture shows what the customer sees first.
import type { FlatShapeId } from '../src/geometry/flatTypes';
import { FLAT_SAMPLES } from '../src/flat-samples';

export const SAMPLE_WORDS: Partial<Record<FlatShapeId, string>> = FLAT_SAMPLES;
