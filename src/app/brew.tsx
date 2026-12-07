import methods from '../../data/brew-methods.json';
import { PlaceholderScreen } from '@/ui/placeholder-screen';

const families = Object.values(methods._meta.families).map((f) => f.en);

export default function BrewScreen() {
  return (
    <PlaceholderScreen
      title={{ en: 'Brewing', zh_Hant: '沖煮' }}
      summary={{
        en: 'Guided timers, a ratio calculator and taste diagnosis for every method.',
        zh_Hant: '每種沖煮法都有引導計時、粉水比計算與口味診斷。',
      }}
      facts={[`${methods.methods.length} methods`, `${families.length} families: ${families.join(', ')}`]}
      next="Guided timer with haptics (Phase 2)."
    />
  );
}
