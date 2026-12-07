import AncientMapCanvas, { type AncientMapCanvasProps } from './ancient-map-canvas';

export type { AncientMapCanvasProps, MapMarker } from './ancient-map-canvas';

/** Native: Skia is available synchronously. */
export function AncientMap(props: AncientMapCanvasProps) {
  return <AncientMapCanvas {...props} />;
}
