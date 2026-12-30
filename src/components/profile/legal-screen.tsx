import { Stack, useRouter } from 'expo-router';
import { useNavigationState } from 'expo-router/react-navigation';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { TextButton } from '@/components/ui/text-button';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useHomeRoute } from '@/hooks/use-home-route';
import { useTheme } from '@/hooks/use-theme';
import type { LegalText } from '@/lib/legal-texts';

/** Gizlilik ve koşullar sayfası: metni `legal-texts.ts`teki veriden çizer. Oturum olmadan da açılır. */
export function LegalScreen({ text }: { text: LegalText }) {
  const theme = useTheme();
  const router = useRouter();
  const home = useHomeRoute();
  // Oturum değişince alttaki ekranlar silinebilir; sayı değişirse başlık yeniden çizilir
  const alone = useNavigationState((state) => state.index === 0);

  return (
    <>
      {/* Arkada ekran yoksa geri oku da yoktur: kullanıcının durumuna uyan ekrana çıkış */}
      {alone ? (
        <Stack.Screen options={{ headerLeft: () => <TextButton title="Kapat" onPress={() => router.replace(home)} style={styles.close} /> }} />
      ) : null}
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic">
        <ThemedText type="small" themeColor="textSecondary">
          Yürürlük tarihi: {text.effectiveDate}
        </ThemedText>
        {text.sections.map((section) => (
          <View key={section.title} style={styles.section}>
            <ThemedText type="name" accessibilityRole="header">
              {section.title}
            </ThemedText>
            {section.blocks.map((block, index) =>
              typeof block === 'string' ? (
                <ThemedText key={index} selectable>
                  {block}
                </ThemedText>
              ) : (
                <View key={index} style={styles.list}>
                  {block.map((item) => (
                    <View key={item} style={styles.item}>
                      <ThemedText themeColor="textSecondary" accessible={false}>
                        •
                      </ThemedText>
                      <ThemedText selectable style={styles.itemText}>
                        {item}
                      </ThemedText>
                    </View>
                  ))}
                </View>
              ),
            )}
          </View>
        ))}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.six,
    gap: Spacing.five,
  },
  close: { alignSelf: 'center' },
  section: { gap: 12 },
  list: { gap: 10 },
  item: { flexDirection: 'row', gap: 10 },
  itemText: { flex: 1 },
});
