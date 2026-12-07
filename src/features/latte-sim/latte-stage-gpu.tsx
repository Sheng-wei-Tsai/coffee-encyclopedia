import { Canvas, Fill, Group, Skia } from '@shopify/react-native-skia';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, Platform, StyleSheet, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';

import { createPourState, fillLevel, GPU_DRAG, isFull, planPour, SURFACE_DAMPING } from './core/pour';
import { createGpuFluid, type GpuFluid } from './gpu/gl-fluid';
import { cupLayout, surfaceRadius, type LatteStageProps } from './latte-types';
import { StonewareCup } from './stoneware-cup';
import { StreamMarker } from './stream-marker';
import { usePourGesture, type SurfaceGeometry } from './use-pour-gesture';

/** Finer on web (desktop GPUs); phones get a lighter grid. */
const GPU_OPTIONS =
  Platform.OS === 'web'
    ? { simSize: 192, dyeSize: 768, pressureIterations: 24, vorticity: 0 }
    : { simSize: 160, dyeSize: 512, pressureIterations: 20, vorticity: 0 };

export interface GpuStageProps extends LatteStageProps {
  /** Called once if this device cannot run the GPU solver. */
  onUnsupported: (reason: string) => void;
}

/**
 * GPU stage: the liquid is simulated and drawn in WebGL2 (expo-gl) under a
 * Skia overlay that paints the page and the cup everywhere except the liquid.
 */
export default function LatteStageGpu({ inputs, resetToken, onStats, background, onUnsupported }: GpuStageProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { cx, cy, rim, wallR, streamR } = cupLayout(size.width, size.height);

  const pourState = useRef(createPourState());
  const fluid = useRef<GpuFluid | null>(null);
  const geom = useRef<SurfaceGeometry>({ cx: 0, cy: 0, r: 0 });
  const layout = useRef({ width: 0, wallR: 0 });
  const { pan, touch, pitcher } = usePourGesture(geom);
  const surfaceR = useSharedValue(0);
  const center = useSharedValue({ x: 0, y: 0 });

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ width, height });
  };

  useEffect(() => {
    pourState.current = createPourState();
    fluid.current?.reset();
  }, [resetToken]);

  const onStatsRef = useRef(onStats);
  const onUnsupportedRef = useRef(onUnsupported);
  useEffect(() => {
    layout.current = { width: size.width, wallR };
    geom.current.cx = cx;
    geom.current.cy = cy;
    onStatsRef.current = onStats;
    onUnsupportedRef.current = onUnsupported;
    center.value = { x: cx, y: cy };
  }, [size.width, wallR, cx, cy, onStats, onUnsupported, center]);

  const raf = useRef(0);
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      fluid.current?.dispose();
      fluid.current = null;
    },
    [],
  );

  const onContextCreate = (gl: ExpoWebGLRenderingContext) => {
    let sim: GpuFluid | null = null;
    try {
      sim = createGpuFluid(gl, GPU_OPTIONS);
    } catch (err) {
      onUnsupportedRef.current(err instanceof Error ? err.message : String(err));
      return;
    }
    if (!sim) {
      onUnsupportedRef.current('no half-float render targets');
      return;
    }
    fluid.current = sim;

    let last = performance.now();
    let frames = 0;
    let simTotal = 0;
    let windowStart = last;

    const tick = (now: number) => {
      const f = fluid.current;
      if (!f) return false;
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      const t0 = performance.now();
      const state = pourState.current;
      const inp = inputs.current;
      const t = touch.current;

      if (t.active && !isFull(state)) {
        const plan = planPour(state, { x: t.x, y: t.y, height: inp.height, flow: inp.flow, vx: t.vx, vy: t.vy }, dt, GPU_DRAG);
        if (plan) f.splat(plan.splat);
      }
      f.step({ dt, gravity: inp.gravity, damping: SURFACE_DAMPING, surfaceDrift: 0.5 });

      const fill = fillLevel(state);
      const g = geom.current;
      g.r = g.cx > 0 ? surfaceRadius(layout.current.wallR, fill) : 0;
      surfaceR.value = g.r;
      // Layout points → drawing-buffer pixels.
      const scale = layout.current.width > 0 ? gl.drawingBufferWidth / layout.current.width : 1;
      f.render({ cx: g.cx * scale, cy: g.cy * scale, r: g.r * scale }, state.tint);
      gl.flush();
      gl.endFrameEXP?.();

      simTotal += performance.now() - t0;
      frames++;
      if (now - windowStart >= 500) {
        onStatsRef.current({
          fps: (frames * 1000) / (now - windowStart),
          simMs: simTotal / frames,
          fill,
          full: isFull(state),
          engine: 'gpu',
        });
        frames = 0;
        simTotal = 0;
        windowStart = now;
      }
      return true;
    };
    const frame = (now: number) => {
      if (tick(now)) raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
    // Dev-only hook so scripted checks can drive frames when the page is in the background.
    if (__DEV__) (globalThis as { __latteGpu?: unknown }).__latteGpu = { tick, touch, inputs, sim: () => fluid.current, state: () => pourState.current };
  };

  const liquid = useDerivedValue(() => {
    const r = surfaceR.value;
    const c = center.value;
    return Skia.RRectXY(Skia.XYWHRect(c.x - r, c.y - r, 2 * r, 2 * r), r, r);
  });

  return (
    <GestureDetector gesture={pan}>
      <View style={styles.root} onLayout={onLayout}>
        <GLView style={StyleSheet.absoluteFill} onContextCreate={onContextCreate} />
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Group clip={liquid} invertClip>
            <Fill color={background} />
            <StonewareCup cx={cx} cy={cy} r={rim} wallR={wallR} />
          </Group>
          <StreamMarker pitcher={pitcher} radius={streamR} />
        </Canvas>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
