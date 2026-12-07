import {
  AlphaType,
  Canvas,
  Circle,
  ColorType,
  FilterMode,
  Group,
  Image,
  MipmapMode,
  Skia,
  type SkImage,
} from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, Platform, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';

import { createCup, DEFAULT_CUP, fillLevel, isFull, paint, pour, settle } from './core/pour';

export interface LatteInputs {
  /** Pitcher height 0 (low) – 1 (high). */
  height: number;
  /** Flow 0–1. */
  flow: number;
  /** Cup tilt as gravity on the surface, cup-widths/s². */
  gravity: { x: number; y: number };
}

export interface LatteStats {
  fps: number;
  /** Average simulation + paint time per frame, ms. */
  simMs: number;
  fill: number;
  full: boolean;
}

export interface LatteStageProps {
  /** Read every frame; mutate `.current` instead of re-rendering. */
  inputs: { current: LatteInputs };
  /** Change to start a new cup. */
  resetToken: number;
  onStats: (stats: LatteStats) => void;
}

const N = DEFAULT_CUP.gridSize;
const IMAGE_INFO = {
  width: N,
  height: N,
  alphaType: AlphaType.Opaque,
  colorType: ColorType.RGBA_8888,
};
/** Finger speed → pitcher push, scaled down so a wiggle ripples rather than splashes. */
const VELOCITY_SCALE = 0.5;

/**
 * The cup: runs the fluid sim on the JS thread each animation frame and draws
 * the foam field with Skia. Loaded lazily on web, after CanvasKit.
 */
export default function LatteStage({ inputs, resetToken, onStats }: LatteStageProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const cx = size.width / 2;
  const cy = size.height / 2;
  const rim = Math.max(Math.min(size.width, size.height) / 2 - 8, 0);

  const cupRef = useRef(createCup());
  const pixels = useRef(new Uint8Array(N * N * 4));
  const recent = useRef<SkImage[]>([]);
  const touch = useRef({ active: false, x: 0.5, y: 0.5, vx: 0, vy: 0 });
  const geom = useRef({ cx: 0, cy: 0, r: 0 });

  const image = useSharedValue<SkImage | null>(null);
  const surfaceR = useSharedValue(0);
  const center = useSharedValue({ x: 0, y: 0 });
  const pitcher = useSharedValue({ x: 0, y: 0, on: 0 });

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ width, height });
  };

  useEffect(() => {
    cupRef.current = createCup();
  }, [resetToken]);

  // Keep the latest layout and callback for the loop without restarting it.
  const rimRef = useRef(rim);
  const onStatsRef = useRef(onStats);
  useEffect(() => {
    rimRef.current = rim;
    geom.current.cx = cx;
    geom.current.cy = cy;
    onStatsRef.current = onStats;
    center.value = { x: cx, y: cy };
  }, [rim, cx, cy, onStats, center]);

  // Simulation loop.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let frames = 0;
    let simTotal = 0;
    let windowStart = last;

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      const t0 = performance.now();
      const cup = cupRef.current;
      const inp = inputs.current;
      const t = touch.current;

      if (t.active && !isFull(cup)) {
        pour(cup, { x: t.x, y: t.y, height: inp.height, flow: inp.flow, vx: t.vx, vy: t.vy }, dt);
      }
      settle(cup, dt, inp.gravity);
      paint(cup, pixels.current);
      const img = Skia.Image.MakeImage(IMAGE_INFO, Skia.Data.fromBytes(pixels.current), N * 4);
      if (img) {
        image.value = img;
        // Free images the UI thread can no longer be drawing.
        recent.current.push(img);
        while (recent.current.length > 3) recent.current.shift()?.dispose?.();
      }
      // The surface rises toward the rim as the cup fills.
      const fill = fillLevel(cup);
      const g = geom.current;
      g.r = g.cx > 0 ? rimRef.current * (0.72 + 0.28 * fill) : 0;
      surfaceR.value = g.r;

      simTotal += performance.now() - t0;
      frames++;
      if (now - windowStart >= 500) {
        onStatsRef.current({
          fps: (frames * 1000) / (now - windowStart),
          simMs: simTotal / frames,
          fill,
          full: isFull(cup),
        });
        frames = 0;
        simTotal = 0;
        windowStart = now;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // The loop reads everything through refs and shared values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toCup = (x: number, y: number) => {
    const { cx: gx, cy: gy, r } = geom.current;
    if (r <= 0) return null;
    const nx = (x - (gx - r)) / (2 * r);
    const ny = (y - (gy - r)) / (2 * r);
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
        vx: (e.velocityX / (2 * p.r)) * VELOCITY_SCALE,
        vy: (e.velocityY / (2 * p.r)) * VELOCITY_SCALE,
      };
      pitcher.value = { x: e.x, y: e.y, on: p.inside ? 1 : 0 };
    },
    onFinalize: () => {
      touch.current.active = false;
      pitcher.value = { ...pitcher.value, on: 0 };
    },
  });

  const surfaceClip = useDerivedValue(() => {
    const r = surfaceR.value;
    const c = center.value;
    return Skia.RRectXY(Skia.XYWHRect(c.x - r, c.y - r, 2 * r, 2 * r), r, r);
  });
  const imgX = useDerivedValue(() => center.value.x - surfaceR.value);
  const imgY = useDerivedValue(() => center.value.y - surfaceR.value);
  const imgSize = useDerivedValue(() => 2 * surfaceR.value);
  const pitcherX = useDerivedValue(() => pitcher.value.x);
  const pitcherY = useDerivedValue(() => pitcher.value.y);
  const pitcherOpacity = useDerivedValue(() => pitcher.value.on * 0.6);

  return (
    <GestureDetector gesture={pan}>
      <View style={styles.root} onLayout={onLayout}>
        <Canvas style={styles.root}>
          {/* Cup: rim, inner wall, then the liquid surface. */}
          <Circle cx={cx} cy={cy} r={rim} color="#FBF8F3" />
          <Circle cx={cx} cy={cy} r={rim} color="#D9D2C7" style="stroke" strokeWidth={2} />
          <Circle cx={cx} cy={cy} r={rim * 0.97} color="#ECE6DC" />
          <Group clip={surfaceClip}>
            <Image
              image={image}
              x={imgX}
              y={imgY}
              width={imgSize}
              height={imgSize}
              fit="fill"
              sampling={{ filter: FilterMode.Linear, mipmap: MipmapMode.None }}
            />
          </Group>
          <Circle cx={cx} cy={cy} r={surfaceR} color="rgba(60,35,20,0.25)" style="stroke" strokeWidth={2} />
          <Circle cx={pitcherX} cy={pitcherY} r={14} color="#FFFFFF" opacity={pitcherOpacity} />
        </Canvas>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
