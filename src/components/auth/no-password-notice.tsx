import { ScrollView, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { PROVIDER_NAMES, type SocialProvider } from '@/lib/sign-in-methods';

/** Şifre ekranları, şifresi olmayan kullanıcıda. */
export function NoPasswordNotice({ social }: { social: SocialProvider[] }) {
  const theme = useTheme();
  const names = social.map((provider) => PROVIDER_NAMES[provider]).join(' ya da ');
  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic">
      <ThemedText type="name">Bu hesabın şifresi yok</ThemedText>
      <ThemedText themeColor="textSecondary">
        {`Muhbir'e ${names} ile giriyorsun. Şifreni değiştirmek istersen bunu ${names} hesabının ayarlarından yapabilirsin.`}
      </ThemedText>
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { padding: Spacing.four, gap: 10 } });
