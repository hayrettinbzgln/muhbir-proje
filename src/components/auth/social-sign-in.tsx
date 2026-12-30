import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { ProviderButton, useProviderButtonHeight } from '@/components/auth/provider-button';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import type { SocialProvider } from '@/lib/sign-in-methods';
import { isAppleAvailable, signInWithProvider } from '@/lib/social-auth';

/** Apple penceresi bu telefonda var mı; null: henüz bilinmiyor (yalnızca iOS'ta sorulur) */
export function useAppleAvailable(): boolean | null {
  const [available, setAvailable] = useState<boolean | null>(Platform.OS === 'ios' ? null : false);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let active = true;
    isAppleAvailable().then((value) => {
      if (active) setAvailable(value);
    });
    return () => {
      active = false;
    };
  }, []);
  return available;
}

type SocialSignInProps = {
  /** E-posta formu gönderiliyor */
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onError: () => void;
};

/** Giriş ve kayıt ekranında formun altı: çizgi, "ya da", Apple ve Google düğmeleri. */
export function SocialSignIn({ disabled, onBusyChange, onError }: SocialSignInProps) {
  const theme = useTheme();
  const appleAvailable = useAppleAvailable();
  const buttonHeight = useProviderButtonHeight();
  const [busy, setBusy] = useState<SocialProvider | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function start(provider: SocialProvider) {
    if (busy || disabled) return;
    setError(null);
    setBusy(provider);
    onBusyChange(true);
    // Başarılıysa yönlendirmeyi kök düzen yapar
    const result = await signInWithProvider(provider);
    if (result.status === 'failed') {
      setError(result.message);
      onError();
    }
    setBusy(null);
    onBusyChange(false);
  }

  const line = <View style={[styles.line, { backgroundColor: theme.line }]} />;
  return (
    <View style={styles.wrap}>
      <View style={styles.divider}>
        {line}
        <ThemedText type="meta" themeColor="textSecondary">
          ya da
        </ThemedText>
        {line}
      </View>
      {appleAvailable ? (
        <ProviderButton
          provider="apple"
          onPress={() => start('apple')}
          busy={busy === 'apple'}
          disabled={disabled || busy !== null}
        />
      ) : appleAvailable === null ? (
        // Yeri ayrılır: düğme gelince alttakiler kaymasın
        <View style={{ height: buttonHeight }} />
      ) : null}
      <ProviderButton
        provider="google"
        onPress={() => start('google')}
        busy={busy === 'google'}
        disabled={disabled || busy !== null}
      />
      {error ? (
        <ThemedText type="small" themeColor="danger" accessibilityLiveRegion="polite">
          {error}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  // Formun aralığı 20: çizginin altı da üstü kadar boş
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  line: { flex: 1, height: 1 },
});
