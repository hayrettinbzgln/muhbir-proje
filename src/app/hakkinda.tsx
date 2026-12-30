import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';

import { LinkRow, SettingsSection } from '@/components/profile/settings-rows';
import { WeatherCredit } from '@/components/profile/weather-credit';
import { ThemedText } from '@/components/themed-text';
import { InlineLink } from '@/components/ui/inline-link';
import { APP_NAME, CREDIT_URLS, SUPPORT_EMAIL, SUPPORT_MAIL_URL, WEB_URLS } from '@/constants/app-info';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { openUrl } from '@/lib/open-url';

// Yayın paketinde bu dal silinir, dosya pakete girmez
const TestErrorRows = __DEV__
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('@/components/profile/test-error-rows') as typeof import('@/components/profile/test-error-rows')).TestErrorRows
  : null;

/** Profil'den açılan sayfa: simge, sürüm, metinler, destek ve veri kaynakları. */
export default function HakkindaScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [mailFailed, setMailFailed] = useState(false);
  const version = Constants.expoConfig?.version;

  async function writeToUs() {
    setMailFailed(false);
    try {
      await Linking.openURL(SUPPORT_MAIL_URL);
    } catch (err) {
      console.warn('E-posta uygulaması açılamadı:', err);
      setMailFailed(true);
    }
  }

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic">
      <View style={styles.app}>
        <Image source={require('@/assets/images/icon.png')} accessible={false} style={styles.icon} />
        <View style={styles.appText}>
          <ThemedText type="heading" accessibilityRole="header">
            {APP_NAME}
          </ThemedText>
          {version ? <ThemedText themeColor="textSecondary">Sürüm {version}</ThemedText> : null}
        </View>
      </View>

      <View>
        <LinkRow title="Gizlilik politikası" onPress={() => router.navigate('/gizlilik')} />
        <LinkRow title="Kullanım koşulları" onPress={() => router.navigate('/kosullar')} />
        <LinkRow title="Web sitesi" onPress={() => openUrl(WEB_URLS.home)} />
        <LinkRow title="Bize yaz" onPress={writeToUs} />
        {mailFailed ? (
          <View style={styles.mail} accessibilityLiveRegion="polite">
            <ThemedText type="small" themeColor="danger">
              E-posta uygulaması açılamadı. Bize şu adresten yazabilirsin:
            </ThemedText>
            <ThemedText type="bold" selectable>
              {SUPPORT_EMAIL}
            </ThemedText>
          </View>
        ) : null}
      </View>

      <SettingsSection title="Veri kaynakları">
        <View style={styles.credits}>
          <WeatherCredit />
          <ThemedText type="small" themeColor="textSecondary">
            Döviz kurları: <InlineLink title="TCMB" onPress={() => openUrl(CREDIT_URLS.tcmb)} />
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Altın fiyatları: <InlineLink title="Gramhane" onPress={() => openUrl(CREDIT_URLS.gramhane)} />, ona
            ulaşılamazsa <InlineLink title="Trunçgil" onPress={() => openUrl(CREDIT_URLS.truncgil)} />
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Haberlerin hakları, her haberde adı yazan kaynağa aittir.
          </ThemedText>
        </View>
      </SettingsSection>

      {TestErrorRows ? <TestErrorRows /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three, paddingBottom: Spacing.five, gap: Spacing.five },
  app: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  appText: { flexShrink: 1, gap: Spacing.one },
  // Köşeli tasarımın tek istisnası: ana ekrandaki simge gibi yuvarlatılır
  icon: { width: 88, height: 88, borderRadius: 20 },
  mail: { gap: Spacing.one, paddingTop: Spacing.three },
  credits: { gap: Spacing.two, paddingTop: Spacing.one },
});
