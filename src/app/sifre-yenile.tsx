import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';

import { NoPasswordNotice } from '@/components/auth/no-password-notice';
import { PasswordResetForm } from '@/components/auth/password-reset-form';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { signInMethods } from '@/lib/sign-in-methods';
import { useAuth } from '@/providers/auth-provider';

/** Oturum açıkken "Mevcut şifreni unuttun mu?": kod hesabın kendi e-postasına gider. */
export default function SifreYenileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { session, signOut } = useAuth();
  const email = session?.user.email;
  const methods = signInMethods(session?.user);
  if (!methods.password) return <NoPasswordNotice social={methods.social} />;
  if (!email) return null;

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets>
      <PasswordResetForm
        initialEmail={email}
        emailFixed
        onDone={() => router.dismissTo('/profil')}
        // Bu telefondaki eski oturum da geçersizdir: çıkınca kök düzen giriş ekranını açar
        onLogin={signOut}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four },
});
