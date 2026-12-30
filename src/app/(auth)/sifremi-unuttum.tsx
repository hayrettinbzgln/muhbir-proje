import { useRouter } from 'expo-router';

import { PasswordResetForm } from '@/components/auth/password-reset-form';
import { AuthScreen } from '@/components/ui/auth-screen';
import { typedLoginEmail } from '@/lib/login-email';

/** Girişte açılır. Yenileme bitince kök düzen kullanıcıyı kendisi içeri alır. */
export default function SifremiUnuttumScreen() {
  const router = useRouter();
  // Giriş ekranı altta durur: üstüne yenisi açılmaz, bu ekran kapanır
  const backToLogin = () => router.dismissTo('/giris');

  return (
    <AuthScreen title="Şifremi unuttum">
      <PasswordResetForm initialEmail={typedLoginEmail()} onLogin={backToLogin} onBack={backToLogin} />
    </AuthScreen>
  );
}
