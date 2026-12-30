import { StyleSheet, View } from 'react-native';

import { AuthScreen } from '@/components/ui/auth-screen';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/providers/auth-provider';

/** Giriş yapılmış ama profil okunamamışsa (ör. internet yok) gösterilir. */
export default function ProfilHatasiScreen() {
  const { reloadProfile, signOut } = useAuth();

  return (
    <AuthScreen
      title="Bağlanamadık"
      subtitle="Profilin yüklenemedi. İnternet bağlantını kontrol edip tekrar dene.">
      <View style={styles.buttons}>
        <Button title="Tekrar dene" onPress={reloadProfile} />
        <Button title="Çıkış yap" variant="secondary" onPress={signOut} />
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({ buttons: { gap: 12 } });
