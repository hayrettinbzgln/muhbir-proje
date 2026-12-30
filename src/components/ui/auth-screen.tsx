import type { ReactNode, RefObject } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PeekingReporter, REPORTER_SPACE, type ReporterHandle } from '@/components/auth/peeking-reporter';
import { ThemedText } from '@/components/themed-text';
import { ScreenTitle } from '@/components/ui/screen-title';
import { MaxContentWidth, Spacing, TITLE_TOP } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type AuthScreenProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** Verilirse başlığın yanında, çizginin arkasında muhabir durur (yalnızca giriş ve kayıt) */
  reporter?: RefObject<ReporterHandle | null>;
};

/** Giriş, kayıt, şifre ve bağlantı hatası ekranlarının ortak iskeleti (klavye açılınca kayar). */
export function AuthScreen({ title, subtitle, children, reporter }: AuthScreenProps) {
  const theme = useTheme();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={styles.inner}>
            {reporter ? (
              <View style={styles.reporterHeader}>
                <View style={styles.reporterText}>
                  <ScreenTitle title={title} reserved={REPORTER_SPACE} />
                  {subtitle ? <ThemedText themeColor="textSecondary">{subtitle}</ThemedText> : null}
                </View>
                <View style={[styles.line, { backgroundColor: theme.text }]}>
                  <PeekingReporter ref={reporter} />
                </View>
              </View>
            ) : (
              <View style={styles.header}>
                <ScreenTitle title={title} />
                {subtitle ? <ThemedText themeColor="textSecondary">{subtitle}</ThemedText> : null}
              </View>
            )}
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: Spacing.four, paddingTop: TITLE_TOP },
  inner: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.four },
  header: { gap: Spacing.two },
  // Çizgiden forma 26: 24'ü `inner` aralığı
  reporterHeader: { minHeight: 100, justifyContent: 'flex-end', marginBottom: 2 },
  reporterText: { gap: Spacing.two, marginRight: REPORTER_SPACE, paddingBottom: 14 },
  line: { height: 2 },
});
