import drinks from '../../data/drinks-mvp.json';
import { PlaceholderScreen } from '@/ui/placeholder-screen';

const regions = new Set(drinks.drinks.map((d) => d.region));

export default function DrinksScreen() {
  return (
    <PlaceholderScreen
      title={{ en: 'Drinks', zh_Hant: '飲品' }}
      summary={{
        en: 'Recipe cards with a layer cross-section, scalable quantities and step-by-step guides.',
        zh_Hant: '有分層剖面、份量可縮放、步驟清楚的飲品配方卡。',
      }}
      facts={[`${drinks.drinks.length} drinks in the MVP list`, `${regions.size} regions`]}
      next="Recipe card layout after the data schema is frozen (Phase 1)."
    />
  );
}
