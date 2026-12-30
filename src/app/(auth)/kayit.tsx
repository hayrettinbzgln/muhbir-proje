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
import { MIN_PASSWORD_LENGTH, PASSWORD_TOO_SHORT } from '@/lib/password-rules';
import { supabase } from '@/lib/supabase';

export default function KayitScreen() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [socialBusy, setSocialBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reporter = useRef<ReporterHandle>(null);
  const [info, setInfo] = useState<string | null>(null);

  function fail(message: string) {
    setError(message);
    reporter.current?.shake();
  }

  async function kayitOl() {
    if (socialBusy) return;
    const displayName = name.trim();
    if (!displayName || !email.trim() || !password) {
      fail('Ad, e-posta ve şifre alanlarını doldur.');
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      fail(PASSWORD_TOO_SHORT);
      return;
    }
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        // Profil tetikleyicisi adı buradan okuyor
        options: { data: { display_name: displayName } },
      });
      if (error) {
        fail(authHataMesaji(error));
      } else if (!data.session) {
        // E-posta doğrulaması açıksa oturum hemen gelmez (yayın aşamasında böyle olacak)
        setInfo('Hesabın oluşturuldu. E-postana gelen bağlantıyla adresini doğrula.');
      }
      // Oturum geldiyse yönlendirmeyi kök düzen (_layout) yapar.
    } catch (e) {
      fail(authHataMesaji(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthScreen title="Kayıt ol" subtitle="Takip ettiğin konulardaki haberler anında sana gelsin." reporter={reporter}>
      <View style={styles.form}>
        <WatchedField
          reporter={reporter}
          label="Ad"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
          autoComplete="given-name"
          textContentType="givenName"
        />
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
          autoComplete="new-password"
          textContentType="newPassword"
          placeholder={`En az ${MIN_PASSWORD_LENGTH} karakter`}
          onSubmitEditing={kayitOl}
        />
        {error ? <ThemedText type="small" themeColor="danger">{error}</ThemedText> : null}
        {info ? <ThemedText type="small" themeColor="positive">{info}</ThemedText> : null}
        <Button title="Kayıt ol" onPress={kayitOl} loading={loading} disabled={socialBusy} />
        <SocialSignIn disabled={loading} onBusyChange={setSocialBusy} onError={() => reporter.current?.shake()} />
        <LegalNotice />
      </View>

      <View style={styles.links}>
        <Link href="/giris" style={styles.link}>
          <ThemedText type="link">Zaten hesabın var mı? Giriş yap</ThemedText>
        </Link>
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 20 },
  links: { alignItems: 'flex-start' },
  // Dokunma alanı 44
  link: { paddingVertical: 11 },
});
