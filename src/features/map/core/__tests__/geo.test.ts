import { describe, expect, it } from '@jest/globals';

import routes from '../../../../../data/coffee-routes.json';
import {
  activeEvent,
  cumulativeLengths,
  fitMap,
  MAP_HEIGHT,
  MAP_WIDTH,
  project,
  routeProgress,
  toSvgPath,
  type LonLat,
} from '../geo';

describe('project', () => {
  it('maps the window corners to the map rectangle', () => {
    expect(project([-10, 50])).toEqual({ x: 0, y: 0 });
    const se = project([65, 0]);
    expect(se.x).toBeCloseTo(MAP_WIDTH);
    expect(se.y).toBeCloseTo(MAP_HEIGHT);
  });

  it('puts Istanbul north-west of Mocha', () => {
    const ist = project([28.98, 41.01]);
    const mocha = project([43.25, 13.3]);
    expect(ist.x).toBeLessThan(mocha.x);
    expect(ist.y).toBeLessThan(mocha.y);
  });
});

describe('toSvgPath', () => {
  it('builds move/line commands and closes on request', () => {
    const d = toSvgPath(
      [
        [-10, 50],
        [65, 50],
      ],
      true,
    );
    expect(d).toBe('M 0.0 0.0 L 1000.0 0.0 Z');
    expect(toSvgPath([])).toBe('');
  });
});

describe('routeProgress', () => {
  const line: LonLat[] = [
    [0, 10],
    [10, 10],
    [20, 10],
  ];
  const stops = [
    { waypoint: 0, year: 1000 },
    { waypoint: 1, year: 1100 },
    { waypoint: 2, year: 1500 },
  ];

  it('is empty before the first stop and full after the last', () => {
    expect(routeProgress(line, stops, 500)).toBe(0);
    expect(routeProgress(line, stops, 2000)).toBe(1);
  });

  it('reaches each stop in its year', () => {
    expect(routeProgress(line, stops, 1100)).toBeCloseTo(0.5);
  });

  it('grows linearly in time between stops', () => {
    expect(routeProgress(line, stops, 1050)).toBeCloseTo(0.25);
    expect(routeProgress(line, stops, 1300)).toBeCloseTo(0.75);
  });

  it('never goes backwards across the real route', () => {
    const route = routes.routes[0];
    const waypoints = route.waypoints as unknown as LonLat[];
    const s = route.stops.map((st) => ({
      waypoint: st.waypoint,
      year: routes.events.find((e) => e.placeId === st.placeId)!.year,
    }));
    let prev = -1;
    for (let y = 800; y <= 1600; y += 10) {
      const p = routeProgress(waypoints, s, y);
      expect(p).toBeGreaterThanOrEqual(prev);
      prev = p;
    }
    expect(prev).toBe(1);
  });
});

describe('route data', () => {
  it('has a stop and an event for every place on the route', () => {
    const route = routes.routes[0];
    for (const st of route.stops) {
      const place = routes.places.find((p) => p.id === st.placeId)!;
      expect(place).toBeDefined();
      expect(route.waypoints[st.waypoint]).toEqual([place.lon, place.lat]);
      expect(routes.events.some((e) => e.placeId === st.placeId)).toBe(true);
    }
    expect(cumulativeLengths(route.waypoints as unknown as LonLat[]).length).toBe(route.waypoints.length);
  });
});

describe('activeEvent', () => {
  const events = [{ year: 850 }, { year: 1450 }, { year: 1554 }];
  it('returns the latest event that has happened', () => {
    expect(activeEvent(events, 800)).toBeNull();
    expect(activeEvent(events, 850)).toBe(events[0]);
    expect(activeEvent(events, 1500)).toBe(events[1]);
    expect(activeEvent(events, 1600)).toBe(events[2]);
  });
});

describe('fitMap', () => {
  it('letterboxes and centres the map', () => {
    const f = fitMap(500, 1000);
    expect(f.scale).toBeCloseTo(0.5);
    expect(f.x).toBeCloseTo(0);
    expect(f.y).toBeCloseTo((1000 - MAP_HEIGHT * 0.5) / 2);
  });
});
