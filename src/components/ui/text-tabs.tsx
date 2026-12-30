import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { font } from '@/constants/fonts';
import { Spacing } from '@/constants/theme';

type TextTabsProps<T extends string> = {
  items: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

/** Yazı sekmeleri: seçili olan kalın ve yeşil. Sığmayanlar yana kaydırılır. */
export function TextTabs<T extends string>({ items, value, onChange }: TextTabsProps<T>) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={styles.scroll}
      contentContainerStyle={styles.row}>
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <Pressable
            key={item.value}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(item.value)}
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
            <ThemedText themeColor={selected ? 'accent' : 'textSecondary'} style={font(selected ? 'bold' : 'medium')}>
              {item.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Yatay liste dikeyde büyümesin
  scroll: { flexGrow: 0, flexShrink: 0 },
  row: { gap: 22, paddingHorizontal: Spacing.four },
  tab: { minHeight: 48, justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
