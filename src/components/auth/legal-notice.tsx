import { useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { InlineLink } from '@/components/ui/inline-link';

/** Giriş ve kayıt ekranındaki koşullar cümlesi. Metinler üstte açılır: geri dönünce formda yazılanlar durur. */
export function LegalNotice() {
  const router = useRouter();
  return (
    <ThemedText type="small" themeColor="textSecondary" style={styles.text}>
      Devam ederek <InlineLink title="Kullanım koşullarını" onPress={() => router.navigate('/kosullar')} /> kabul etmiş
      olursun. <InlineLink title="Gizlilik politikası" onPress={() => router.navigate('/gizlilik')} />
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  // Satırlar aralıklı: iki bağlantıya parmakla ayrı ayrı dokunulabilsin
  text: { lineHeight: 26 },
});
