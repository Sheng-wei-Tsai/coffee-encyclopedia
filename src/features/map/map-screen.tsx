import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import routes from '../../../data/coffee-routes.json';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { AncientMap, type MapMarker } from './ancient-map';
import { activeEvent, routeProgress, type LonLat } from './core/geo';
import { TimelineScrubber } from './timeline-scrubber';

const MIN_YEAR = 800;
const MAX_YEAR = 1600;
/** Years per second while playing. */
const PLAY_SPEED = 120;

const route = routes.routes[0];
const waypoints = route.waypoints as unknown as LonLat[];
const events = [...routes.events].sort((a, b) => a.year - b.year);
const stops = route.stops.map((s) => ({
  waypoint: s.waypoint,
  year: events.find((e) => e.placeId === s.placeId)?.year ?? MAX_YEAR,
}));

export function MapScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const [year, setYear] = useState(MIN_YEAR);
  const [playing, setPlaying] = useState(false);
  // Latest year for the play loop, which starts once and must not restart on every frame.
  const yearRef = useRef(year);
  useEffect(() => {
    yearRef.current = year;
  }, [year]);

  // Play: advance the timeline on animation frames; stop at the end.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const next = Math.min(yearRef.current + ((now - last) / 1000) * PLAY_SPEED, MAX_YEAR);
      last = now;
      setYear(next);
      if (next >= MAX_YEAR) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const shownYear = Math.round(year);
  const current = activeEvent(events, year);
  const end = routeProgress(waypoints, stops, year);

  const markers: MapMarker[] = useMemo(
    () =>
      routes.places.map((p) => {
        const e = events.find((ev) => ev.placeId === p.id);
        return {
          id: p.id,
          label: p.name.en,
          lon: p.lon,
          lat: p.lat,
          reached: !!e && e.year <= shownYear,
          active: current?.placeId === p.id,
        };
      }),
    [shownYear, current?.placeId],
  );

  const onScrub = (y: number) => {
    setPlaying(false);
    setYear(y);
  };

  const togglePlay = () => {
    if (!playing && year >= MAX_YEAR) setYear(MIN_YEAR);
    setPlaying((p) => !p);
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={[styles.map, Platform.OS === 'web' ? styles.mapWeb : { marginTop: insets.top }]}>
        <AncientMap routeWaypoints={waypoints} routeEnd={end} markers={markers} />
      </View>

      <ThemedView
        style={[
          styles.panel,
          { paddingBottom: insets.bottom + (Platform.OS === 'web' ? Spacing.three : BottomTabInset + Spacing.two) },
        ]}>
        <View style={styles.panelInner}>
          <View style={styles.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={playing ? 'Pause timeline' : 'Play timeline'}
              onPress={togglePlay}
              style={({ pressed }) => [styles.play, pressed && { opacity: 0.7 }]}>
              <ThemedText type="smallBold" style={styles.playText}>
                {playing ? 'Pause' : 'Play'}
              </ThemedText>
            </Pressable>
            <View style={styles.scrubber}>
              <TimelineScrubber
                minYear={MIN_YEAR}
                maxYear={MAX_YEAR}
                year={shownYear}
                onChange={onScrub}
                ticks={events.map((e) => ({ year: e.year, legend: e.isLegend }))}
              />
            </View>
          </View>

          {current ? (
            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText type="small" themeColor="textSecondary">
                {current.isLegend ? `Legend · c. ${current.year}` : `c. ${current.year}`}
                {current.reviewed_by === null ? ' · draft, needs review' : ''}
              </ThemedText>
              <ThemedText type="smallBold">
                {current.title.en} · {current.title.zh_Hant}
              </ThemedText>
              <ThemedText type="small">{current.story.en}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {current.story.zh_Hant}
              </ThemedText>
            </ThemedView>
          ) : (
            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText type="small" themeColor="textSecondary">
                Press Play or drag the timeline to follow coffee out of Ethiopia.
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                按 Play 或拖動時間軸，跟著咖啡從衣索比亞出發。
              </ThemedText>
            </ThemedView>
          )}
        </View>
      </ThemedView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  map: { flex: 1, overflow: 'hidden' },
  // Web draws the tab bar as a floating strip at the top.
  mapWeb: { marginTop: Spacing.six + Spacing.three },
  panel: { paddingTop: Spacing.three, paddingHorizontal: Spacing.three },
  panelInner: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  scrubber: { flex: 1 },
  play: {
    backgroundColor: '#6B3B22',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.three,
    marginBottom: 20,
  },
  playText: { color: '#fff' },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one, minHeight: 120 },
});
