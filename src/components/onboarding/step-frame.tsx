import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { TextButton } from '@/components/ui/text-button';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useKeyboardVisible } from '@/hooks/use-keyboard-visible';
import { useTheme } from '@/hooks/use-theme';

type StepFrameProps = {
  /** Verilmezse adım göstergesi çizilmez (izin sayfası onboarding dışında da açılır) */
  step?: 1 | 2 | 3 | 4;
  title: string;
  description?: string;
  /** 1. adım dışında */
  onBack?: () => void;
  /** 1. adımda */
  onSignOut?: () => void;
  buttonTitle: string;
  buttonDisabled?: boolean;
  /** "Devam" / "Bitir" kaydı sürüyor */
  busy: boolean;
  onNext: () => void;
  /** Asıl düğmenin altındaki ikinci seçenek ("Şimdi değil") */
  secondary?: { title: string; onPress: () => void };
  /** Butonun üstündeki hata */
  error?: string | null;
  children: ReactNode;
};

const STEPS = [1, 2, 3, 4];

/** Onboarding adımlarının ortak iskeleti: üstte gösterge, ortada içerik, altta hep görünen buton. */
export function StepFrame(props: StepFrameProps) {
  const theme = useTheme();
  const { step } = props;
  // Klavye açıkken başlık gizlenir: içerik ve buton küçük ekrana sığsın
  const keyboardOpen = useKeyboardVisible();

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.inner}>
          <View style={styles.topBar}>
            {props.onBack ? (
              <TextButton title="Geri" onPress={props.onBack} disabled={props.busy} />
            ) : props.onSignOut ? (
              <TextButton title="Çıkış yap" onPress={props.onSignOut} />
            ) : null}
            {step === undefined ? null : (
              <View accessible accessibilityLabel={`Adım ${step}, toplam ${STEPS.length}`} style={styles.progress}>
                {STEPS.map((part) => (
                  <View
                    key={part}
                    style={[styles.part, { backgroundColor: part <= step ? theme.accentFill : theme.line }]}
                  />
                ))}
              </View>
            )}
          </View>

          {keyboardOpen ? null : (
            <View style={styles.header}>
              <ThemedText type="heading" accessibilityRole="header" style={styles.title}>
                {props.title}
              </ThemedText>
              {props.description ? <ThemedText themeColor="textSecondary">{props.description}</ThemedText> : null}
            </View>
          )}

          <View style={styles.fill}>{props.children}</View>

          <View style={styles.footer}>
            {props.error ? (
              <ThemedText type="small" themeColor="danger">
                {props.error}
              </ThemedText>
            ) : null}
            <Button
              title={props.buttonTitle}
              onPress={props.onNext}
              loading={props.busy}
              disabled={props.buttonDisabled}
            />
            {props.secondary ? (
              <TextButton
                title={props.secondary.title}
                onPress={props.secondary.onPress}
                disabled={props.busy}
                style={styles.secondary}
              />
            ) : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  inner: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  progress: { flexDirection: 'row', gap: 6 },
  part: { width: 26, height: 5 },
  header: { gap: Spacing.two },
  title: { fontSize: 34, lineHeight: 38 },
  secondary: { alignSelf: 'center' },
  footer: { gap: Spacing.two, paddingBottom: Spacing.three },
});
