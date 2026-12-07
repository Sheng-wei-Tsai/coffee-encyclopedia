import * as Haptics from 'expo-haptics';
import { useRef } from 'react';
import { Platform } from 'react-native';
import { usePanGesture } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';

/** Where the liquid surface is on screen, in layout points. Updated by the stage. */
export interface SurfaceGeometry {
  cx: number;
  cy: number;
  r: number;
}

/** The finger as a pour point, in cup coordinates ([0, 1], y down) and cup-widths/s. */
export interface PourTouch {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/**
 * The pour gesture shared by both stages: finger = where the stream lands.
 * `touch` is read by the sim loop; `pitcher` (screen points) drives the stream marker.
 */
export function usePourGesture(geom: { current: SurfaceGeometry }) {
  const touch = useRef<PourTouch>({ active: false, x: 0.5, y: 0.5, vx: 0, vy: 0 });
  const pitcher = useSharedValue({ x: 0, y: 0, on: 0 });

  const toCup = (x: number, y: number) => {
    const { cx, cy, r } = geom.current;
    if (r <= 0) return null;
    const nx = (x - (cx - r)) / (2 * r);
    const ny = (y - (cy - r)) / (2 * r);
    const inside = (nx - 0.5) ** 2 + (ny - 0.5) ** 2 <= 0.25;
    return { nx, ny, inside, r };
  };

  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onBegin: (e) => {
      const p = toCup(e.x, e.y);
      touch.current = { active: !!p?.inside, x: p?.nx ?? 0.5, y: p?.ny ?? 0.5, vx: 0, vy: 0 };
      pitcher.value = { x: e.x, y: e.y, on: p?.inside ? 1 : 0 };
      if (p?.inside && Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    onUpdate: (e) => {
      const p = toCup(e.x, e.y);
      if (!p) return;
      touch.current = {
        active: p.inside,
        x: p.nx,
        y: p.ny,
        vx: e.velocityX / (2 * p.r),
        vy: e.velocityY / (2 * p.r),
      };
      pitcher.value = { x: e.x, y: e.y, on: p.inside ? 1 : 0 };
    },
    onFinalize: () => {
      touch.current.active = false;
      pitcher.value = { ...pitcher.value, on: 0 };
    },
  });

  return { pan, touch, pitcher };
}
