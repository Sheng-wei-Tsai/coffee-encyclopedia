import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

export interface TimelineScrubberProps {
  minYear: number;
  maxYear: number;
  year: number;
  onChange: (year: number) => void;
  /** Years to mark on the track (story events). */
  ticks: { year: number; legend?: boolean }[];
}

const THUMB = 22;

/** Drag or tap anywhere on the track to pick a year. */
export function TimelineScrubber({ minYear, maxYear, year, onChange, ticks }: TimelineScrubberProps) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const trackWidth = useSharedValue(0);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    setWidth(w);
    trackWidth.value = w;
  };

  const pickAt = (x: number) => {
    'worklet';
    const w = trackWidth.value;
    if (w <= 0) return;
    const t = Math.min(Math.max(x / w, 0), 1);
    scheduleOnRN(onChange, Math.round(minYear + t * (maxYear - minYear)));
  };

  const pan = usePanGesture({
    minDistance: 0,
    onBegin: (e) => pickAt(e.x),
    onUpdate: (e) => pickAt(e.x),
  });

  const toX = (y: number) => ((y - minYear) / (maxYear - minYear)) * width;

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Timeline"
      accessibilityValue={{ min: minYear, max: maxYear, now: year, text: `Year ${year}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) =>
        onChange(Math.min(Math.max(year + (e.nativeEvent.actionName === 'increment' ? 50 : -50), minYear), maxYear))
      }>
      <GestureDetector gesture={pan}>
        <View style={styles.hit} onLayout={onLayout}>
          <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]} />
          <View style={[styles.fill, { width: toX(year), backgroundColor: '#6B3B22' }]} />
          {ticks.map((t) => (
            <View
              key={t.year}
              style={[
                styles.tick,
                { left: toX(t.year) - 1, backgroundColor: t.legend ? theme.textSecondary : '#6B3B22' },
              ]}
            />
          ))}
          <View style={[styles.thumb, { left: toX(year) - THUMB / 2, borderColor: '#6B3B22' }]} />
        </View>
      </GestureDetector>
      <View style={styles.labels}>
        <ThemedText type="small" themeColor="textSecondary">
          {minYear}
        </ThemedText>
        <ThemedText type="smallBold">{year}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {maxYear}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hit: { height: 36, justifyContent: 'center' },
  track: { position: 'absolute', left: 0, right: 0, height: 4, borderRadius: 2 },
  fill: { position: 'absolute', left: 0, height: 4, borderRadius: 2 },
  tick: { position: 'absolute', width: 2, height: 14, borderRadius: 1 },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 3,
    backgroundColor: '#fff',
  },
  labels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
});
