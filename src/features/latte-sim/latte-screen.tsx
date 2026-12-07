import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Slider } from '@/ui/slider';

import { LatteCup, type LatteInputs, type LatteStats } from './latte-cup';
import { useDeviceTilt } from './use-device-tilt';

const ACCENT = '#6B3B22';

export function LatteScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { tilt, status, requestPermission, calibrate } = useDeviceTilt();

  const [height, setHeight] = useState(0.15);
  const [flow, setFlow] = useState(0.6);
  const [manualTilt, setManualTilt] = useState({ x: 0, y: 0 });
  const [resetToken, setResetToken] = useState(0);
  const [stats, setStats] = useState<LatteStats>({ fps: 0, simMs: 0, fill: 0, full: false, engine: 'gpu' });

  const inputs = useRef<LatteInputs>({ height, flow, gravity: { x: 0, y: 0 } });
  useEffect(() => {
    inputs.current.height = height;
    inputs.current.flow = flow;
  }, [height, flow]);

  // Gravity comes from the sensor when it is live, otherwise from the sliders.
  const live = status === 'live';
  useEffect(() => {
    if (!live) {
      inputs.current.gravity = manualTilt;
      return;
    }
    let raf = 0;
    const follow = () => {
      inputs.current.gravity = tilt.current;
      raf = requestAnimationFrame(follow);
    };
    raf = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(raf);
  }, [live, manualTilt, tilt]);

  const onStats = useCallback((s: LatteStats) => setStats(s), []);

  const newCup = () => {
    setResetToken((t) => t + 1);
    if (live) calibrate();
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={[styles.stage, Platform.OS === 'web' ? styles.stageWeb : { marginTop: insets.top }]}>
        <LatteCup inputs={inputs} resetToken={resetToken} onStats={onStats} background={theme.background} />
        <View pointerEvents="none" style={styles.hud}>
          <ThemedText type="small" themeColor="textSecondary">
            {stats.engine.toUpperCase()} · {stats.fps.toFixed(0)} fps · js {stats.simMs.toFixed(1)} ms · {Math.round(stats.fill * 100)}%
            {stats.full ? ' · full' : ''}
          </ThemedText>
        </View>
      </View>

      <ScrollView
        style={styles.controls}
        contentContainerStyle={[
          styles.controlsInner,
          { paddingBottom: insets.bottom + (Platform.OS === 'web' ? Spacing.three : BottomTabInset + Spacing.two) },
        ]}>
        <ThemedText type="small" themeColor="textSecondary">
          Hold your finger on the cup to pour. Start high to blend, then drop low and wiggle to draw.
          手指按住杯面倒奶：先拉高融合，再壓低、左右晃動畫出圖案。
        </ThemedText>

        <View style={styles.row}>
          <View style={styles.col}>
            <Slider label="Pitcher height" value={height} onChange={setHeight} ends={['Low · draw', 'High · blend']} />
          </View>
          <View style={styles.col}>
            <Slider label="Flow" value={flow} onChange={setFlow} ends={['Thin', 'Heavy']} />
          </View>
        </View>

        {live ? (
          <ThemedText type="small" themeColor="textSecondary">
            Tilt: live from the gyroscope. Tap “Level” to zero it.
          </ThemedText>
        ) : (
          <View style={styles.row}>
            <View style={styles.col}>
              <Slider
                label="Tilt left / right"
                value={manualTilt.x}
                min={-1}
                max={1}
                onChange={(x) => setManualTilt((t) => ({ ...t, x }))}
                ends={['Left', 'Right']}
              />
            </View>
            <View style={styles.col}>
              <Slider
                label="Tilt away / toward"
                value={manualTilt.y}
                min={-1}
                max={1}
                onChange={(y) => setManualTilt((t) => ({ ...t, y }))}
                ends={['Away', 'Toward']}
              />
            </View>
          </View>
        )}

        <View style={styles.buttons}>
          <Button label="New cup" onPress={newCup} />
          {live && <Button label="Level" onPress={calibrate} secondary />}
          {!live && <Button label="Level tilt" onPress={() => setManualTilt({ x: 0, y: 0 })} secondary />}
          {status === 'needs-permission' && <Button label="Use gyroscope" onPress={requestPermission} secondary />}
        </View>
      </ScrollView>
    </View>
  );
}

function Button({ label, onPress, secondary }: { label: string; onPress: () => void; secondary?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.button, secondary && styles.buttonSecondary, pressed && { opacity: 0.7 }]}>
      <ThemedText type="smallBold" style={{ color: secondary ? ACCENT : '#fff' }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  stage: { flex: 1, minHeight: 260 },
  stageWeb: { marginTop: Spacing.six + Spacing.three },
  hud: { position: 'absolute', left: Spacing.three, top: Spacing.two },
  controls: { flexGrow: 0 },
  controlsInner: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.two,
  },
  row: { flexDirection: 'row', gap: Spacing.four },
  col: { flex: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  button: {
    backgroundColor: ACCENT,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.three,
  },
  buttonSecondary: { backgroundColor: 'transparent', borderWidth: 1, borderColor: ACCENT },
});
