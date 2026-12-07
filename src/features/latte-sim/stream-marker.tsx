import { BlurMask, Circle } from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

/** The milk stream landing: a soft ring where it breaks the surface, and the stream itself. */
export function StreamMarker({
  pitcher,
  radius,
}: {
  pitcher: SharedValue<{ x: number; y: number; on: number }>;
  radius: number;
}) {
  const x = useDerivedValue(() => pitcher.value.x);
  const y = useDerivedValue(() => pitcher.value.y);
  const stream = useDerivedValue(() => pitcher.value.on * 0.95);
  const ripple = useDerivedValue(() => pitcher.value.on * 0.35);
  return (
    <>
      <Circle cx={x} cy={y} r={radius * 1.9} color="#FFF8EE" opacity={ripple} style="stroke" strokeWidth={1.5}>
        <BlurMask blur={1.5} style="normal" />
      </Circle>
      <Circle cx={x} cy={y} r={radius} color="#FFFDF8" opacity={stream}>
        <BlurMask blur={2} style="solid" />
      </Circle>
    </>
  );
}
