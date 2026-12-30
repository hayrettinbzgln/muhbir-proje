import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LegalNotice } from '@/components/auth/legal-notice';
import { WatchedField, type ReporterHandle } from '@/components/auth/peeking-reporter';
import { SocialSignIn } from '@/components/auth/social-sign-in';
import { ThemedText } from '@/components/themed-text';
import { AuthScreen } from '@/components/ui/auth-screen';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { authHataMesaji } from '@/lib/auth-errors';
import { rememberLoginEmail } from '@/lib/login-email';
import { supabase } from '@/lib/supabase';

export default function GirisScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [socialBusy, setSocialBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reporter = useRef<ReporterHandle>(null);

  function fail(message: string) {
    setError(message);
    reporter.current?.shake();
  }

  async function girisYap() {
    if (socialBusy) return;
    if (!email.trim() || !password) {
      fail('E-postanı ve şifreni gir.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      // Başarılıysa yönlendirmeyi kök düzen (_layout) kendisi yapar.
      if (error) fail(authHataMesaji(error));
    } catch (e) {
      fail(authHataMesaji(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthScreen title="Giriş yap" subtitle="Muhbir'e hoş geldin." reporter={reporter}>
      <View style={styles.form}>
        <WatchedField
          reporter={reporter}
          label="E-posta"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          placeholder="ornek@eposta.com"
        />
        <TextField
          label="Şifre"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          onFocus={() => reporter.current?.hide()}
          onBlur={() => reporter.current?.leave()}
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          onSubmitEditing={girisYap}
        />
        {error ? <ThemedText type="small" themeColor="danger">{error}</ThemedText> : null}
        <Button title="Giriş yap" onPress={girisYap} loading={loading} disabled={socialBusy} />
        <SocialSignIn disabled={loading} onBusyChange={setSocialBusy} onError={() => reporter.current?.shake()} />
      </View>

      <View style={styles.links}>
        <Link href="/sifremi-unuttum" onPress={() => rememberLoginEmail(email)} style={styles.link}>
          <ThemedText type="link">Şifremi unuttum</ThemedText>
        </Link>
        <Link href="/kayit" style={styles.link}>
          <ThemedText type="link">Hesabın yok mu? Kayıt ol</ThemedText>
        </Link>
      </View>
      {/* Google ya da Apple ile ilk giriş yeni hesap açar */}
      <LegalNotice />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 20 },
  links: { alignItems: 'flex-start' },
  // Dokunma alanı 44
  link: { paddingVertical: 11 },
});
