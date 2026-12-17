import type { Object3D } from 'three';

/** Maps equipment tag -> its root object, for camera framing and selection boxes. */
export const registry = new Map<string, Object3D>();
