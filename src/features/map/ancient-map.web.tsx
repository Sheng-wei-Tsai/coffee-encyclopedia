import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import { useSyncExternalStore } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import type { AncientMapCanvasProps } from './ancient-map-canvas';

export type { AncientMapCanvasProps, MapMarker } from './ancient-map-canvas';

const noopSubscribe = () => () => {};

/**
 * Web: load CanvasKit (public/canvaskit.wasm, copied by `setup-skia-web` on
 * postinstall), then code-split the Skia canvas so nothing Skia runs before it.
 * Skia only runs in the browser: server rendering shows the placeholder.
 */
export function AncientMap(props: AncientMapCanvasProps) {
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
      getComponent={() => import('./ancient-map-canvas')}
      componentProps={props}
      fallback={fallback}
    />
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#A8BFC0' },
});
