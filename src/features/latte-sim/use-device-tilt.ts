import { DeviceMotion } from 'expo-sensors';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { createTiltFilter } from './core/tilt';

export type TiltStatus = 'checking' | 'live' | 'needs-permission' | 'unavailable';

/**
 * Cup tilt from DeviceMotion, zeroed when the screen opens. `tilt.current` is
 * read every frame by the sim loop, so updates do not re-render.
 */
export function useDeviceTilt() {
  const [filter] = useState(createTiltFilter);
  const tilt = useRef({ x: 0, y: 0 });
  const [status, setStatus] = useState<TiltStatus>('checking');
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    DeviceMotion.isAvailableAsync()
      .then((ok) => {
        if (cancelled) return;
        if (ok) setEnabled(true);
        // Mobile Safari only reports motion after a permission prompt from a tap.
        else setStatus(Platform.OS === 'web' && 'DeviceMotionEvent' in globalThis ? 'needs-permission' : 'unavailable');
      })
      .catch(() => !cancelled && setStatus('unavailable'));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    try {
      DeviceMotion.setUpdateInterval(16);
    } catch {
      // Not supported everywhere on web; the default rate is fine.
    }
    filter.calibrate();
    let heard = false;
    let sub: { remove(): void } | null = null;
    try {
      sub = DeviceMotion.addListener((m) => {
        if (!m.rotation) return;
        tilt.current = filter.update(m.rotation.beta, m.rotation.gamma);
        if (!heard) {
          heard = true;
          setStatus('live');
        }
      });
    } catch {
      // Some desktop browsers report the sensor as available but cannot subscribe.
    }
    // Desktop browsers expose the API but never send readings.
    const timer = setTimeout(() => {
      if (!heard) setStatus('unavailable');
    }, 1500);
    return () => {
      clearTimeout(timer);
      sub?.remove();
    };
  }, [enabled, filter]);

  /** Call from a tap handler. */
  const requestPermission = useCallback(async () => {
    try {
      const res = await DeviceMotion.requestPermissionsAsync();
      if (res.granted && (await DeviceMotion.isAvailableAsync())) setEnabled(true);
      else setStatus('unavailable');
    } catch {
      setStatus('unavailable');
    }
  }, []);

  const calibrate = useCallback(() => filter.calibrate(), [filter]);

  return { tilt, status, requestPermission, calibrate };
}
