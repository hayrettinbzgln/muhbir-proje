import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { OptionRow } from '@/components/profile/settings-rows';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { THEME_OPTIONS, toThemeChoice, type ThemeChoice } from '@/lib/settings-rules';
import { useAuth } from '@/providers/auth-provider';

/** Profil'den açılan tema seçimi. Seçim hemen uygulanır; kaydedilemezse eski seçime döner. */
export default function TemaScreen() {
  const theme = useTheme();
  const { profile, updateProfile } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const selected = toThemeChoice(profile?.theme);

  async function select(value: ThemeChoice) {
    if (value === selected) return;
    setError(null);
    const result = await updateProfile({ theme: value }, { optimistic: true });
    if (result.error) setError('Tema kaydedilemedi. İnternet bağlantını kontrol edip tekrar dene.');
  }

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic">
      <View>
        {THEME_OPTIONS.map((option) => (
          <OptionRow
            key={option.value}
            title={option.label}
            selected={option.value === selected}
            onPress={() => select(option.value)}
          />
        ))}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        “Sistem” seçiliyken telefonunun açık/koyu ayarı kullanılır.
      </ThemedText>
      {error ? (
        <ThemedText type="small" themeColor="danger">
          {error}
        </ThemedText>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.five, gap: Spacing.three },
});
