import { Stack, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { ProviderButton } from '@/components/auth/provider-button';
import { useAppleAvailable } from '@/components/auth/social-sign-in';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { TextButton } from '@/components/ui/text-button';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { deleteAccount, type DeleteProof } from '@/lib/delete-account';
import type { DeleteFailure } from '@/lib/delete-account-rules';
import { accountLabel, PROVIDER_NAMES, signInMethods, type SocialProvider } from '@/lib/sign-in-methods';
import { reauthenticate } from '@/lib/social-auth';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

const DELETED_ITEMS = ['Adın ve şehrin', 'Kelimelerin', 'Sitelerin', 'Kaydettiğin haberler', 'Okuma geçmişin'];

/** Profil'in en altından açılan hesap silme ekranı: şifre (şifresi yoksa sağlayıcıyla yeniden giriş), son uyarı, silme. */
export default function HesapSilScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { session, signOut } = useAuth();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyProvider, setBusyProvider] = useState<SocialProvider | null>(null);
  const [failure, setFailure] = useState<DeleteFailure | null>(null);
  // Uyarı açıkken ya da istek sürerken ikinci dokunuş yok sayılır (durum güncellenmeden de)
  const lockedRef = useRef(false);
  const methods = signInMethods(session?.user);
  const appleAvailable = useAppleAvailable();
  // Apple penceresi yalnızca iPhone'da açılır
  const providers = methods.social.filter((provider) => provider !== 'apple' || appleAvailable);

  function askToDelete(run: () => Promise<void>) {
    if (lockedRef.current) return;
    lockedRef.current = true;
    const unlock = () => {
      lockedRef.current = false;
    };
    Alert.alert(
      'Hesabın silinsin mi?',
      'Bu işlem geri alınamaz.',
      [
        { text: 'Vazgeç', style: 'cancel', onPress: unlock },
        { text: 'Hesabımı sil', style: 'destructive', onPress: run },
      ],
      { onDismiss: unlock },
    );
  }

  async function deleteWithPassword() {
    setFailure(null);
    setBusy(true);
    await runDelete({ password });
    finish();
  }

  async function deleteWithProvider(provider: SocialProvider) {
    if (!session) return finish();
    setFailure(null);
    setBusy(true);
    setBusyProvider(provider);
    const login = await reauthenticate(provider, { id: session.user.id, email: session.user.email });
    if (login.status === 'ok') {
      const deleted = await runDelete({ login: { provider, token: login.token } });
      // Hesap silindiyse oturumları da silinmiştir
      if (!deleted) await login.close();
    } else if (login.status === 'failed') {
      setFailure({ message: login.message, uncertain: false });
    }
    finish();
  }

  function finish() {
    setBusy(false);
    setBusyProvider(null);
    lockedRef.current = false;
  }

  async function runDelete(proof: DeleteProof): Promise<boolean> {
    const result = await deleteAccount(proof);
    if (result === null) {
      if (methods.social.includes('apple')) {
        Alert.alert(
          'Hesabın silindi',
          'Apple bağlantısını da kaldırmak istersen iPhone Ayarları’nda adına dokun, “Apple ile Giriş Yap” bölümünden Muhbir’i sil.',
        );
      }
      // Yalnızca bu telefondaki oturum kapatılır; kök düzen giriş ekranına döndürür
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) console.warn('Silinen hesabın oturumu sunucuda kapatılamadı:', error);
    } else {
      setFailure(result);
    }
    return result === null;
  }

  return (
    <>
      {/* Silme sürerken ekrandan çıkılmaz: sonuç görülsün */}
      <Stack.Screen options={{ gestureEnabled: !busy, headerBackVisible: !busy }} />
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets>
        <View>
          <ThemedText type="meta" themeColor="textSecondary">
            Silinecek hesap
          </ThemedText>
          <ThemedText>{session ? accountLabel(session.user.email) : null}</ThemedText>
        </View>
        <View>
          <ThemedText type="meta" themeColor="textSecondary">
            Hesabınla birlikte silinecekler
          </ThemedText>
          {DELETED_ITEMS.map((item) => (
            <ThemedText key={item}>• {item}</ThemedText>
          ))}
        </View>
        <ThemedText type="bold" themeColor="danger">Bu işlem geri alınamaz.</ThemedText>
        {methods.password ? (
          <TextField
            label="Onaylamak için şifreni yaz"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
            editable={!busy}
          />
        ) : providers.length > 0 ? (
          <ThemedText>
            {`Senin olduğunu anlamamız için ${providers.map((p) => PROVIDER_NAMES[p]).join(' ya da ')} ile bir kez daha giriş yap. Hesabın girişten hemen sonra silinir.`}
          </ThemedText>
        ) : appleAvailable === null ? null : (
          <ThemedText>Bu hesap Apple ile açılmış. Silmek için Muhbir’i iPhone’unda aç ya da Hakkında’daki “Bize yaz” ile bize ulaş.</ThemedText>
        )}
        {failure ? (
          <ThemedText type="small" themeColor="danger">
            {failure.message}
          </ThemedText>
        ) : null}
        {methods.password ? (
          <>
            <Button
              title="Hesabımı sil"
              variant="danger"
              onPress={() => askToDelete(deleteWithPassword)}
              loading={busy}
              disabled={!password}
            />
            <TextButton
              title="Mevcut şifreni unuttun mu?"
              onPress={() => router.navigate('/sifre-yenile')}
              disabled={busy}
            />
          </>
        ) : (
          <View style={styles.providers}>
            {providers.map((provider) => (
              <ProviderButton
                key={provider}
                provider={provider}
                onPress={() => askToDelete(() => deleteWithProvider(provider))}
                busy={busyProvider === provider}
                disabled={busy}
              />
            ))}
          </View>
        )}
        {failure?.uncertain ? (
          <Button title="Çıkış yap" variant="secondary" onPress={signOut} disabled={busy} />
        ) : null}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four, gap: 20 },
  providers: { gap: 10 },
});
