import { PlaceholderScreen } from '@/ui/placeholder-screen';

export default function LatteScreen() {
  return (
    <PlaceholderScreen
      title={{ en: 'Latte Art', zh_Hant: '拉花' }}
      summary={{
        en: 'Pour with your finger, tilt the cup with your phone.',
        zh_Hant: '手指當拉花鋼杯，手機傾斜就是傾斜咖啡杯。',
      }}
      facts={['Fluid core: src/features/latte-sim/core/fluid.ts', 'Levels: dot → heart → tulip → rosetta → swan']}
      next="Render the foam field with Skia; finger = pour point, sliders for height and flow, DeviceMotion tilt."
    />
  );
}
