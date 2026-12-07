import { PlaceholderScreen } from '@/ui/placeholder-screen';

export default function AncientMapScreen() {
  return (
    <PlaceholderScreen
      title={{ en: 'Ancient Map', zh_Hant: '咖啡古地圖' }}
      summary={{
        en: 'Follow coffee from the Ethiopian highlands to your cup, one chapter at a time.',
        zh_Hant: '從衣索比亞高原一路到你的杯子，一章一章看咖啡怎麼傳遍世界。',
      }}
      facts={['9 story chapters', 'Timeline scrubber with animated routes']}
      next="Hand-drawn SVG map in Skia with pinch/pan, and a timeline scrubber that draws Ethiopia → Yemen → Istanbul."
    />
  );
}
