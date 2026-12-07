import { Canvas, Circle, Group, Path, Rect } from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { ISLANDS_PATH, SEAS_PATH } from './coastlines';
import { fitMap, MAP_HEIGHT, MAP_WIDTH, project, toSvgPath, type LonLat } from './core/geo';

export interface MapMarker {
  id: string;
  label: string;
  lon: number;
  lat: number;
  reached: boolean;
  active: boolean;
}

export interface AncientMapCanvasProps {
  routeWaypoints: readonly LonLat[];
  /** Fraction of the route drawn, 0–1. */
  routeEnd: number;
  markers: MapMarker[];
}

const COLORS = {
  sea: '#A8BFC0',
  land: '#E8DBBE',
  coast: '#8A7556',
  route: '#6B3B22',
  marker: '#6B3B22',
  markerIdle: '#B9A88A',
  label: '#3D2A1C',
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;

/** Skia map with pinch-to-zoom and pan. Loaded lazily on web, after CanvasKit. */
export default function AncientMapCanvas({ routeWaypoints, routeEnd, markers }: AncientMapCanvasProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Map units → screen: screen = map * scale + (tx, ty).
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const fitScale = useSharedValue(1);
  const end = useSharedValue(routeEnd);

  const reset = (w: number, h: number) => {
    const fit = fitMap(w, h);
    fitScale.value = fit.scale;
    scale.value = fit.scale;
    tx.value = fit.x;
    ty.value = fit.y;
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ width, height });
    reset(width, height);
  };

  useEffect(() => {
    end.value = withTiming(routeEnd, { duration: 120 });
  }, [routeEnd, end]);

  const pinch = usePinchGesture({
    onUpdate: (e) => {
      const min = fitScale.value * MIN_ZOOM;
      const max = fitScale.value * MAX_ZOOM;
      const next = Math.min(Math.max(scale.value * e.scaleChange, min), max);
      const k = next / scale.value;
      tx.value = e.focalX - (e.focalX - tx.value) * k;
      ty.value = e.focalY - (e.focalY - ty.value) * k;
      scale.value = next;
    },
  });
  const pan = usePanGesture({
    onUpdate: (e) => {
      tx.value += e.changeX;
      ty.value += e.changeY;
    },
  });
  const gesture = useSimultaneousGestures(pinch, pan);

  const transform = useDerivedValue(() => [
    { translateX: tx.value },
    { translateY: ty.value },
    { scale: scale.value },
  ]);
  // Keep line widths and marker sizes constant on screen while zooming.
  const coastWidth = useDerivedValue(() => 1 / scale.value);
  const routeWidth = useDerivedValue(() => 3 / scale.value);
  const markerR = useDerivedValue(() => 6 / scale.value);
  const activeR = useDerivedValue(() => 9 / scale.value);

  const routePath = toSvgPath(routeWaypoints);

  return (
    <View style={[styles.root, { backgroundColor: COLORS.sea }]}>
      <GestureDetector gesture={gesture}>
        <View style={styles.root} onLayout={onLayout}>
          <Canvas style={styles.root}>
            <Group transform={transform}>
              <Rect x={0} y={0} width={MAP_WIDTH} height={MAP_HEIGHT} color={COLORS.land} />
              <Path path={SEAS_PATH} color={COLORS.sea} />
              <Path path={SEAS_PATH} color={COLORS.coast} style="stroke" strokeWidth={coastWidth} />
              <Path path={ISLANDS_PATH} color={COLORS.land} />
              <Path path={ISLANDS_PATH} color={COLORS.coast} style="stroke" strokeWidth={coastWidth} />
              <Path
                path={routePath}
                color={COLORS.route}
                style="stroke"
                strokeWidth={routeWidth}
                strokeCap="round"
                strokeJoin="round"
                end={end}
              />
              {markers.map((m) => {
                const p = project([m.lon, m.lat]);
                return (
                  <Group key={m.id}>
                    {m.active && <Circle cx={p.x} cy={p.y} r={activeR} color={COLORS.route} opacity={0.25} />}
                    <Circle cx={p.x} cy={p.y} r={markerR} color={m.reached ? COLORS.marker : COLORS.markerIdle} />
                  </Group>
                );
              })}
            </Group>
          </Canvas>
          {markers.map((m) => (
            <MarkerLabel key={m.id} marker={m} scale={scale} tx={tx} ty={ty} />
          ))}
        </View>
      </GestureDetector>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Reset map zoom"
        onPress={() => reset(size.width, size.height)}
        style={({ pressed }) => [styles.reset, pressed && { opacity: 0.6 }]}>
        <Text style={styles.resetText}>Reset</Text>
      </Pressable>
    </View>
  );
}

function MarkerLabel({
  marker,
  scale,
  tx,
  ty,
}: {
  marker: MapMarker;
  scale: SharedValue<number>;
  tx: SharedValue<number>;
  ty: SharedValue<number>;
}) {
  const p = project([marker.lon, marker.lat]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: p.x * scale.value + tx.value + 10 }, { translateY: p.y * scale.value + ty.value - 9 }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[styles.label, style]}>
      <Text style={[styles.labelText, !marker.reached && styles.labelIdle]}>{marker.label}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  label: { position: 'absolute', left: 0, top: 0 },
  labelText: { color: COLORS.label, fontSize: 13, fontWeight: '600' },
  labelIdle: { opacity: 0.45 },
  reset: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.85)',
  },
  resetText: { color: COLORS.label, fontSize: 13, fontWeight: '600' },
});
