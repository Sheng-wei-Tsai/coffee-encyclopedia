import { Platform, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Localised = { en: string; zh_Hant: string };

export interface PlaceholderScreenProps {
  title: Localised;
  summary: Localised;
  /** Short facts shown under the summary, e.g. "31 drinks in the MVP list". */
  facts?: string[];
  /** What Phase 0 builds for this tab. */
  next: string;
}

/** Temporary tab body until each feature module lands. */
export function PlaceholderScreen({ title, summary, facts = [], next }: PlaceholderScreenProps) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={[
        styles.content,
        {
          // Web draws the tab bar as a floating strip at the top.
          paddingTop: insets.top + (Platform.OS === 'web' ? Spacing.six + Spacing.five : Spacing.five),
          paddingBottom: insets.bottom + BottomTabInset + Spacing.four,
        },
      ]}>
      <ThemedView style={styles.inner}>
        <ThemedText type="subtitle">{title.en}</ThemedText>
        <ThemedText type="default" themeColor="textSecondary">
          {title.zh_Hant}
        </ThemedText>

        <ThemedText style={styles.block}>{summary.en}</ThemedText>
        <ThemedText themeColor="textSecondary">{summary.zh_Hant}</ThemedText>

        {facts.length > 0 && (
          <ThemedView type="backgroundElement" style={styles.card}>
            {facts.map((f) => (
              <ThemedText key={f} type="small">
                • {f}
              </ThemedText>
            ))}
          </ThemedView>
        )}

        <ThemedText type="smallBold" style={styles.block}>
          Phase 0 next
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {next}
        </ThemedText>
      </ThemedView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
  },
  inner: {
    flexGrow: 1,
    maxWidth: MaxContentWidth,
    gap: Spacing.two,
  },
  block: {
    marginTop: Spacing.four,
  },
  card: {
    marginTop: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.one,
  },
});
