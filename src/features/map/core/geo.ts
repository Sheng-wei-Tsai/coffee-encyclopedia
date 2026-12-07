/**
 * Ancient-map geometry and timeline maths. Pure TypeScript, no React or Skia,
 * so it runs in tests and can be called from worklets.
 */

export type LonLat = readonly [lon: number, lat: number];
export interface Point {
  x: number;
  y: number;
}

/** Map window (degrees). Covers East Africa, Arabia, the Mediterranean and Anatolia. */
export const MAP_BOUNDS = { west: -10, east: 65, south: 0, north: 50 } as const;
/** Map units across the window; height follows from an equirectangular projection. */
export const MAP_WIDTH = 1000;
const UNITS_PER_DEGREE = MAP_WIDTH / (MAP_BOUNDS.east - MAP_BOUNDS.west);
export const MAP_HEIGHT = (MAP_BOUNDS.north - MAP_BOUNDS.south) * UNITS_PER_DEGREE;

/** Equirectangular projection into map units (y grows southward). */
export function project([lon, lat]: LonLat): Point {
  return {
    x: (lon - MAP_BOUNDS.west) * UNITS_PER_DEGREE,
    y: (MAP_BOUNDS.north - lat) * UNITS_PER_DEGREE,
  };
}

/** SVG path string through the projected points; `closed` adds a Z. */
export function toSvgPath(points: readonly LonLat[], closed = false): string {
  if (points.length === 0) return '';
  const parts = points.map((p, i) => {
    const { x, y } = project(p);
    return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  return parts.join(' ') + (closed ? ' Z' : '');
}

/** Cumulative length (map units) at each projected point; first entry is 0. */
export function cumulativeLengths(points: readonly LonLat[]): number[] {
  const out = [0];
  for (let i = 1; i < points.length; i++) {
    const a = project(points[i - 1]);
    const b = project(points[i]);
    out.push(out[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  return out;
}

export interface TimelineStop {
  /** Index into the route's waypoints. */
  waypoint: number;
  year: number;
}

/**
 * How much of the route (0–1, by length) is drawn in `year`. The line reaches
 * each stop exactly in that stop's year and grows linearly in time between
 * stops. Stops must be sorted by year and by waypoint.
 */
export function routeProgress(
  waypoints: readonly LonLat[],
  stops: readonly TimelineStop[],
  year: number,
): number {
  if (stops.length === 0 || waypoints.length < 2) return 0;
  const lengths = cumulativeLengths(waypoints);
  const total = lengths[lengths.length - 1];
  if (total === 0) return 0;

  const first = stops[0];
  const last = stops[stops.length - 1];
  if (year <= first.year) return lengths[first.waypoint] / total;
  if (year >= last.year) return lengths[last.waypoint] / total;

  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (year >= a.year && year <= b.year) {
      const t = b.year === a.year ? 1 : (year - a.year) / (b.year - a.year);
      const len = lengths[a.waypoint] + t * (lengths[b.waypoint] - lengths[a.waypoint]);
      return len / total;
    }
  }
  return lengths[last.waypoint] / total;
}

/** The latest event that has happened by `year`, or null before the first one. */
export function activeEvent<E extends { year: number }>(events: readonly E[], year: number): E | null {
  let best: E | null = null;
  for (const e of events) {
    if (e.year <= year && (best === null || e.year >= best.year)) best = e;
  }
  return best;
}

/**
 * Scale and offset that fit the whole map inside a view (letterboxed, centred).
 */
export function fitMap(viewWidth: number, viewHeight: number): { scale: number; x: number; y: number } {
  if (viewWidth <= 0 || viewHeight <= 0) return { scale: 1, x: 0, y: 0 };
  const scale = Math.min(viewWidth / MAP_WIDTH, viewHeight / MAP_HEIGHT);
  return {
    scale,
    x: (viewWidth - MAP_WIDTH * scale) / 2,
    y: (viewHeight - MAP_HEIGHT * scale) / 2,
  };
}
