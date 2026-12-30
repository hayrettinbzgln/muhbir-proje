import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CityList } from '@/components/profile/city-list';
import { ThemedText } from '@/components/themed-text';
import { CancelButton } from '@/components/ui/text-button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { City } from '@/lib/profile-rules';
import { useAuth } from '@/providers/auth-provider';

/** Profil'den açılan şehir seçme ekranı. Seçince kaydedilir ve kapanır; hatada açık kalır. */
export default function SehirSecScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { profile, updateProfile } = useAuth();
  const [savingId, setSavingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Kayıt bitince yalnızca ekran hâlâ açıksa kapatılır (yoksa alttaki ekran kapanırdı)
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  function close() {
    if (router.canGoBack()) router.back();
  }

  async function select(city: City) {
    if (savingId !== null) return;
    if (city.id === profile?.city_id) {
      close();
      return;
    }
    setError(null);
    setSavingId(city.id);
    const result = await updateProfile({ city_id: city.id });
    if (!mountedRef.current) return;
    setSavingId(null);
    if (result.error) setError('Şehrin kaydedilemedi. İnternet bağlantını kontrol edip tekrar dene.');
    else close();
  }

  return (
    <SafeAreaView edges={['bottom']} style={[styles.fill, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          headerLeft: () => (
            <CancelButton onPress={close} />
          ),
        }}
      />
      <View style={styles.content}>
        {error ? (
          <ThemedText type="small" themeColor="danger">
            {error}
          </ThemedText>
        ) : null}
        <CityList
          selectedId={profile?.city_id ?? null}
          onSelect={select}
          savingId={savingId}
          disabled={savingId !== null}
          avoidKeyboard
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flex: 1, paddingHorizontal: Spacing.four, paddingTop: Spacing.three, gap: Spacing.two },
});
