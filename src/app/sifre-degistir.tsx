import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { NoPasswordNotice } from '@/components/auth/no-password-notice';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { TextButton } from '@/components/ui/text-button';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { changePassword } from '@/lib/change-password';
import { MIN_PASSWORD_LENGTH, passwordFormProblem } from '@/lib/password-rules';
import { signInMethods } from '@/lib/sign-in-methods';
import { useAuth } from '@/providers/auth-provider';

type Message = { ok: boolean; text: string };

/** Profil'den açılan şifre değiştirme ekranı. */
export default function SifreDegistirScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { session } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  async function submit() {
    const user = session?.user;
    if (busy || !user?.email) return;
    const problem = passwordFormProblem(current, next, repeat);
    if (problem) {
      setMessage({ ok: false, text: problem });
      return;
    }
    setMessage(null);
    setBusy(true);
    const result = await changePassword({ id: user.id, email: user.email }, current, next);
    setBusy(false);
    if (!result.ok) {
      setMessage({ ok: false, text: result.message });
      return;
    }
    setCurrent('');
    setNext('');
    setRepeat('');
    setMessage({
      ok: true,
      text: result.othersSignedOut
        ? 'Şifren değişti.'
        : 'Şifren değişti, ama diğer cihazlardaki oturumların kapatıldığı doğrulanamadı. O cihazlardan çıkış yapmanı öneririz.',
    });
  }

  const methods = signInMethods(session?.user);
  if (!methods.password) return <NoPasswordNotice social={methods.social} />;

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets>
      <TextField
        label="Mevcut şifre"
        value={current}
        onChangeText={setCurrent}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        editable={!busy}
      />
      <TextField
        label="Yeni şifre"
        value={next}
        onChangeText={setNext}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        placeholder={`En az ${MIN_PASSWORD_LENGTH} karakter`}
        editable={!busy}
      />
      <TextField
        label="Yeni şifre (tekrar)"
        value={repeat}
        onChangeText={setRepeat}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        onSubmitEditing={submit}
        editable={!busy}
      />
      {message ? (
        <ThemedText type="small" themeColor={message.ok ? 'positive' : 'danger'}>
          {message.text}
        </ThemedText>
      ) : null}
      <Button title="Şifreyi değiştir" onPress={submit} loading={busy} disabled={!current || !next || !repeat} />
      <TextButton
        title="Mevcut şifreni unuttun mu?"
        onPress={() => router.navigate('/sifre-yenile')}
        disabled={busy}
      />
      <ThemedText type="small" themeColor="textSecondary">
        Şifren değişince diğer cihazlardaki oturumların kapatılır.
      </ThemedText>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four, gap: 20 },
});
