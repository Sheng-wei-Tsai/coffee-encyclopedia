import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import { useSyncExternalStore } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import type { LatteStageProps } from './latte-types';

export type { LatteInputs, LatteStageProps, LatteStats } from './latte-types';

const noopSubscribe = () => () => {};

/** Web: load CanvasKit in the browser only, then code-split the Skia stage. */
export function LatteCup(props: LatteStageProps) {
  const inBrowser = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const fallback = (
    <View style={styles.loading}>
      <ActivityIndicator />
    </View>
  );
  if (!inBrowser) return fallback;

  return (
    <WithSkiaWeb
      opts={{ locateFile: (file: string) => `/${file}` }}
      getComponent={() => import('./latte-stage-auto')}
      componentProps={props}
      fallback={fallback}
    />
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
