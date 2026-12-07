import { useRef, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

export interface SliderProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
  /** Text under the left and right ends. */
  ends?: [string, string];
  /** Accessibility step for increment/decrement. */
  step?: number;
  accent?: string;
}

const THUMB = 20;

/** Horizontal slider: drag or tap anywhere on the track. */
export function Slider({
  label,
  value,
  min = 0,
  max = 1,
  onChange,
  ends,
  step = (max - min) / 10,
  accent = '#6B3B22',
}: SliderProps) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);

  const onLayout = (e: LayoutChangeEvent) => {
    widthRef.current = e.nativeEvent.layout.width;
    setWidth(widthRef.current);
  };

  const pick = (x: number) => {
    const w = widthRef.current;
    if (w <= 0) return;
    const t = Math.min(Math.max(x / w, 0), 1);
    onChange(min + t * (max - min));
  };

  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onBegin: (e) => pick(e.x),
    onUpdate: (e) => pick(e.x),
  });

  const t = (value - min) / (max - min);
  const clamp = (v: number) => Math.min(Math.max(v, min), max);

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) =>
        onChange(clamp(value + (e.nativeEvent.actionName === 'increment' ? step : -step)))
      }>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <GestureDetector gesture={pan}>
        <View style={styles.hit} onLayout={onLayout}>
          <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]} />
          <View style={[styles.fill, { width: t * width, backgroundColor: accent }]} />
          <View style={[styles.thumb, { left: t * width - THUMB / 2, borderColor: accent }]} />
        </View>
      </GestureDetector>
      {ends && (
        <View style={styles.ends}>
          <ThemedText type="small" themeColor="textSecondary">
            {ends[0]}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {ends[1]}
          </ThemedText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  hit: { height: 32, justifyContent: 'center' },
  track: { position: 'absolute', left: 0, right: 0, height: 4, borderRadius: 2 },
  fill: { position: 'absolute', left: 0, height: 4, borderRadius: 2 },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 3,
    backgroundColor: '#fff',
  },
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
});
