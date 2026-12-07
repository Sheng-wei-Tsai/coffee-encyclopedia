import type { ImageSourcePropType } from 'react-native';

// Placeholder icons from the Expo template until the illustration style is decided (Phase 1).
const home: ImageSourcePropType = require('@/assets/images/tabIcons/home.png');
const explore: ImageSourcePropType = require('@/assets/images/tabIcons/explore.png');

export const TABS = [
  { name: 'index', href: '/', label: 'Map', icon: home },
  { name: 'origins', href: '/origins', label: 'Origins', icon: explore },
  { name: 'drinks', href: '/drinks', label: 'Drinks', icon: explore },
  { name: 'brew', href: '/brew', label: 'Brewing', icon: explore },
  { name: 'latte', href: '/latte', label: 'Latte Art', icon: explore },
] as const;
