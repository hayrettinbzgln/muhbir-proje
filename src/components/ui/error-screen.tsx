import type { ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Component, useEffect, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CrashScreenTag } from '@/components/crash-screen-tag';
import { EmptyState } from '@/components/ui/empty-state';
import { Colors, Spacing, TITLE_TOP } from '@/constants/theme';
import { reportScreenError } from '@/lib/crash-reports';

const TITLE = 'Bir şeyler ters gitti';
const TEXT = 'Sayfa açılamadı. Yeniden deneyebilirsin.';
const BUTTON = 'Yeniden dene';

/** İçindeki çizilemezse yedeği çizer; hata ekranının kendi hatası uygulamayı kapatmasın. */
class Guard extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Düz yedek: yazı tipi, simge, muhabir ve güvenli alan bilgisi istemez. */
function PlainError({ retry }: { retry: () => void }) {
  const colors = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  return (
    <View style={[styles.plain, { backgroundColor: colors.background }]}>
      <Text accessibilityRole="header" style={[styles.plainTitle, { color: colors.text }]}>
        {TITLE}
      </Text>
      <Text style={[styles.plainText, { color: colors.textSecondary }]}>{TEXT}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={retry}
        style={[styles.plainButton, { backgroundColor: colors.accentFill }]}>
        <Text style={[styles.plainText, { color: colors.onAccent }]}>{BUTTON}</Text>
      </Pressable>
    </View>
  );
}

/**
 * Bir ekran çizilemezse onun yerine çıkar (kök düzenin ErrorBoundary'si). Hatanın ayrıntısı gösterilmez.
 * Oturum, tema ve yazı tipi hazır olmadan da çizilir. "Yeniden dene" uygulamayı baştan
 * kurar ve açılış ekranına döner (bozuk bir sayfada kilitlenilmez); yine olmazsa burada kalınır.
 */
export function ErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const dark = useColorScheme() === 'dark';
  const again = () => {
    void retry();
  };

  // Alttaki etiketin efekti önce çalışır: bildirim, hatanın çıktığı ekranın adını taşır
  useEffect(() => reportScreenError(error), [error]);

  return (
    <>
      <Guard fallback={null}>
        <CrashScreenTag frozen />
      </Guard>
      <Guard fallback={<PlainError retry={again} />}>
        <StatusBar style={dark ? 'light' : 'dark'} />
        <SafeAreaView style={[styles.fill, { backgroundColor: Colors[dark ? 'dark' : 'light'].background }]}>
          <ScrollView contentContainerStyle={styles.content}>
            <EmptyState pose="soru" title={TITLE} text={TEXT} button={{ title: BUTTON, onPress: again }} />
          </ScrollView>
        </SafeAreaView>
      </Guard>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingTop: TITLE_TOP, paddingBottom: Spacing.five },
  plain: { flex: 1, justifyContent: 'center', alignItems: 'flex-start', gap: Spacing.three, padding: Spacing.four },
  plainTitle: { fontSize: 24, lineHeight: 30 },
  plainText: { fontSize: 16, lineHeight: 22 },
  plainButton: { minHeight: 48, justifyContent: 'center', paddingHorizontal: Spacing.four },
});
