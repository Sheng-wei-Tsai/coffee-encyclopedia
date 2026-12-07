import {
  AlphaType,
  Canvas,
  ColorType,
  Fill,
  Group,
  ImageShader,
  Shader,
  Skia,
  type SkImage,
} from '@shopify/react-native-skia';
import { useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';

import { createCup, DEFAULT_CUP, fillLevel, isFull, pack, pour, settle } from './core/pour';
import { cupLayout, surfaceRadius, type LatteStageProps } from './latte-types';
import { StonewareCup } from './stoneware-cup';
import { StreamMarker } from './stream-marker';
import { surfaceShader } from './surface-shader';
import { usePourGesture, type SurfaceGeometry } from './use-pour-gesture';

export type { LatteInputs, LatteStageProps, LatteStats } from './latte-types';

/** Dye-grid size: the field image handed to the surface shader. */
const M = DEFAULT_CUP.gridSize * DEFAULT_CUP.dyeScale;
const IMAGE_INFO = {
  width: M,
  height: M,
  alphaType: AlphaType.Opaque,
  colorType: ColorType.RGBA_8888,
};

/**
 * CPU fallback: runs the fluid sim on the JS thread each animation frame and
 * draws the foam field with Skia. Loaded lazily on web, after CanvasKit.
 */
export default function LatteStage({ inputs, resetToken, onStats }: LatteStageProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { cx, cy, rim, wallR, streamR } = cupLayout(size.width, size.height);

  const cupRef = useRef(createCup());
  const pixels = useRef(new Uint8Array(M * M * 4));
  const recent = useRef<SkImage[]>([]);
  const geom = useRef<SurfaceGeometry>({ cx: 0, cy: 0, r: 0 });
  const { pan, touch, pitcher } = usePourGesture(geom);

  // Start from an empty field so the shader always has an image to sample.
  const [blank] = useState(() =>
    Skia.Image.MakeImage(IMAGE_INFO, Skia.Data.fromBytes(new Uint8Array(M * M * 4).fill(255)), M * 4),
  );
  const image = useSharedValue<SkImage | null>(blank);
  const surfaceR = useSharedValue(0);
  const center = useSharedValue({ x: 0, y: 0 });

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
      const fill = fillLevel(cup);
      const g = geom.current;
      g.r = g.cx > 0 ? surfaceRadius(wallRef.current, fill) : 0;
      surfaceR.value = g.r;

      simTotal += performance.now() - t0;
      frames++;
      if (now - windowStart >= 500) {
        onStatsRef.current({
          fps: (frames * 1000) / (now - windowStart),
          simMs: simTotal / frames,
          fill,
          full: isFull(cup),
          engine: 'cpu',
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
          <StreamMarker pitcher={pitcher} radius={streamR} />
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
