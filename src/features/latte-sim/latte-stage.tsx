import {
  AlphaType,
  BlurMask,
  Canvas,
  Circle,
  ColorType,
  Fill,
  Group,
  ImageShader,
  Shader,
  Skia,
  type SkImage,
} from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, Platform, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';

import { createCup, DEFAULT_CUP, fillLevel, isFull, pack, pour, settle } from './core/pour';
import { StonewareCup } from './stoneware-cup';
import { surfaceShader } from './surface-shader';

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
  /** Average simulation + pack time per frame, ms. */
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

/** Dye-grid size: the field image handed to the surface shader. */
const M = DEFAULT_CUP.gridSize * DEFAULT_CUP.dyeScale;
const IMAGE_INFO = {
  width: M,
  height: M,
  alphaType: AlphaType.Opaque,
  colorType: ColorType.RGBA_8888,
};

/**
 * The cup: runs the fluid sim on the JS thread each animation frame and draws
 * the foam field with Skia. Loaded lazily on web, after CanvasKit.
 */
export default function LatteStage({ inputs, resetToken, onStats }: LatteStageProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const cx = size.width / 2;
  const cy = size.height / 2;
  // Outer lip; leave room for the table shadow (offset ~0.08 r, blur ~0.07 r).
  const rim = Math.max(Math.min(size.width, size.height) / 2 / 1.2, 0);
  const wallR = rim * 0.9;

  const cupRef = useRef(createCup());
  const pixels = useRef(new Uint8Array(M * M * 4));
  const recent = useRef<SkImage[]>([]);
  const touch = useRef({ active: false, x: 0.5, y: 0.5, vx: 0, vy: 0 });
  const geom = useRef({ cx: 0, cy: 0, r: 0 });

  // Start from an empty field so the shader always has an image to sample.
  const [blank] = useState(() =>
    Skia.Image.MakeImage(IMAGE_INFO, Skia.Data.fromBytes(new Uint8Array(M * M * 4).fill(255)), M * 4),
  );
  const image = useSharedValue<SkImage | null>(blank);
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
  const wallRef = useRef(wallR);
  const onStatsRef = useRef(onStats);
  useEffect(() => {
    wallRef.current = wallR;
    geom.current.cx = cx;
    geom.current.cy = cy;
    onStatsRef.current = onStats;
    center.value = { x: cx, y: cy };
  }, [wallR, cx, cy, onStats, center]);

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
      pack(cup, pixels.current);
      const img = Skia.Image.MakeImage(IMAGE_INFO, Skia.Data.fromBytes(pixels.current), M * 4);
      if (img) {
        image.value = img;
        // Free images the UI thread can no longer be drawing.
        recent.current.push(img);
        while (recent.current.length > 3) recent.current.shift()?.dispose?.();
      }
      // The surface rises up the wall as the cup fills.
      const fill = fillLevel(cup);
      const g = geom.current;
      g.r = g.cx > 0 ? wallRef.current * (0.8 + 0.2 * fill) : 0;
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

  const surfaceClip = useDerivedValue(() => {
    const r = surfaceR.value;
    const c = center.value;
    return Skia.RRectXY(Skia.XYWHRect(c.x - r, c.y - r, 2 * r, 2 * r), r, r);
  });
  const fieldRect = useDerivedValue(() => {
    const r = surfaceR.value;
    const c = center.value;
    return Skia.XYWHRect(c.x - r, c.y - r, 2 * r, 2 * r);
  });
  const uniforms = useDerivedValue(() => ({
    center: [center.value.x, center.value.y],
    radius: Math.max(surfaceR.value, 1),
    seed: 3.7,
  }));
  const pitcherX = useDerivedValue(() => pitcher.value.x);
  const pitcherY = useDerivedValue(() => pitcher.value.y);
  const streamOpacity = useDerivedValue(() => pitcher.value.on * 0.95);
  const rippleOpacity = useDerivedValue(() => pitcher.value.on * 0.35);
  const streamR = Math.max(wallR * 0.045, 4);

  return (
    <GestureDetector gesture={pan}>
      <View style={styles.root} onLayout={onLayout}>
        <Canvas style={styles.root}>
          <StonewareCup cx={cx} cy={cy} r={rim} wallR={wallR} />
          <Group clip={surfaceClip}>
            <Fill>
              <Shader source={surfaceShader} uniforms={uniforms}>
                <ImageShader image={image} fit="fill" rect={fieldRect} sampling={MITCHELL} />
              </Shader>
            </Fill>
          </Group>
          {/* The milk stream landing: a soft ring where it breaks the surface, and the stream itself. */}
          <Circle cx={pitcherX} cy={pitcherY} r={streamR * 1.9} color="#FFF8EE" opacity={rippleOpacity} style="stroke" strokeWidth={1.5}>
            <BlurMask blur={1.5} style="normal" />
          </Circle>
          <Circle cx={pitcherX} cy={pitcherY} r={streamR} color="#FFFDF8" opacity={streamOpacity}>
            <BlurMask blur={2} style="solid" />
          </Circle>
        </Canvas>
      </View>
    </GestureDetector>
  );
}

/** Mitchell cubic: smooth contours from the coarse field without ringing. */
const MITCHELL = { B: 1 / 3, C: 1 / 3 };

const styles = StyleSheet.create({
  root: { flex: 1 },
});
