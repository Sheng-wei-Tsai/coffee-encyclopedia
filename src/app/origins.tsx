import { PlaceholderScreen } from '@/ui/placeholder-screen';

export default function OriginsScreen() {
  return (
    <PlaceholderScreen
      title={{ en: 'Origins', zh_Hant: '產地' }}
      summary={{
        en: 'Altitude, varieties, process and a flavour radar for each growing region.',
        zh_Hant: '每個產區的海拔、品種、處理法與風味雷達圖。',
      }}
      facts={['12 origins in the MVP']}
      next="Write the Ethiopia origin card as the content template."
    />
  );
}
