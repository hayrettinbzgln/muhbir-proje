import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { InfoRow, LinkRow, SettingsSection } from '@/components/profile/settings-rows';
import { ThemedText } from '@/components/themed-text';
import { TabScroll } from '@/components/ui/tab-screen';
import { TextButton } from '@/components/ui/text-button';
import { Spacing } from '@/constants/theme';
import { ensureCities, useCities } from '@/hooks/use-cities';
import { KEYWORD_LIMIT } from '@/lib/keyword-rules';
import { accountLabel, methodsLabel, signInMethods } from '@/lib/sign-in-methods';
import { SOURCE_LIMIT } from '@/lib/source-rules';
import { THEME_OPTIONS, toThemeChoice } from '@/lib/settings-rules';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

/** Takip sayıları ve hangi kullanıcıya ait oldukları (kullanıcı değişince eski sayı gösterilmez). */
type Counts = { ownerId: string | null; keywords: number | null; sources: number | null };

/** Yalnızca sayı alınır (liste değil). RLS zaten kendi satırlarıyla sınırlı. Alınamazsa null. */
async function fetchCount(table: 'user_keywords' | 'user_sources', userId: string): Promise<number | null> {
  try {
    const result = await supabase.from(table).select('user_id', { count: 'exact', head: true }).eq('user_id', userId);
    if (result.error) throw result.error;
    return result.count ?? null;
  } catch (err) {
    console.warn('Takip sayısı alınamadı:', err);
    return null;
  }
}

export default function ProfilScreen() {
  const { profile, session, signOut } = useAuth();
  const router = useRouter();
  const userId = session?.user.id ?? null;
  const [loading, setLoading] = useState(false);
  const [stored, setStored] = useState<Counts>({ ownerId: null, keywords: null, sources: null });
  const requestRef = useRef(0);
  const { cities, error: citiesError } = useCities();
  const cityId = profile?.city_id ?? null;
  // Şehir listesi gelene kadar (ya da alınamadıysa) değer boş kalır
  const cityName =
    cityId === null ? 'Seçilmedi' : (cities?.find((city) => city.id === cityId)?.name ?? (citiesError ? '—' : null));

  // Şehirler alınamadıysa Profil her odağa geldiğinde yeniden denenir (alındıysa istek atılmaz)
  useFocusEffect(
    useCallback(() => {
      ensureCities();
    }, []),
  );

  // Profil her odağa geldiğinde sayılar yeniden alınır
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      const request = ++requestRef.current;
      (async () => {
        const [keywords, sources] = await Promise.all([
          fetchCount('user_keywords', userId),
          fetchCount('user_sources', userId),
        ]);
        // Daha yeni bir istek başladıysa bu sonuç eski: yok sayılır
        if (request !== requestRef.current) return;
        setStored({ ownerId: userId, keywords, sources });
      })();
    }, [userId]),
  );

  // Başka kullanıcının sayısı ya da alınamamış sayı gösterilmez
  const counts = stored.ownerId === userId ? stored : null;

  async function cikisYap() {
    setLoading(true);
    await signOut(); // Başarılıysa kök düzen giriş ekranına döndürür
    setLoading(false);
  }

  const methods = signInMethods(session?.user);
  const themeLabel = THEME_OPTIONS.find((option) => option.value === toThemeChoice(profile?.theme))?.label;

  return (
    <TabScroll title={profile?.display_name || 'Profil'}>
      <View style={styles.content}>
        <ThemedText themeColor="textSecondary">{session ? accountLabel(session.user.email) : null}</ThemedText>
        {/* navigate: hızlı çift dokunuşta iki sayfa açılmaz */}
        <SettingsSection title="Haberlerin">
          <LinkRow
            title="Kelimeler"
            value={countText(counts?.keywords, KEYWORD_LIMIT)}
            onPress={() => router.navigate('/kelimeler')}
          />
          <LinkRow
            title="Siteler"
            value={countText(counts?.sources, SOURCE_LIMIT)}
            onPress={() => router.navigate('/siteler')}
          />
          <LinkRow title="Şehir" value={cityName} onPress={() => router.navigate('/sehir-sec')} />
          <LinkRow title="Bildirim ayarları" onPress={() => router.navigate('/bildirim-ayarlari')} />
        </SettingsSection>
        <SettingsSection title="Hesabın">
          <LinkRow
            title="Ad"
            value={profile?.display_name ?? 'Eklenmedi'}
            onPress={() => router.navigate('/ad-duzenle')}
          />
          <LinkRow title="Tema" value={themeLabel} onPress={() => router.navigate('/tema')} />
          {methods.social.length > 0 ? <InfoRow title="Giriş yöntemi" value={methodsLabel(methods)} /> : null}
          {methods.password ? (
            <LinkRow title="Şifre değiştir" onPress={() => router.navigate('/sifre-degistir')} />
          ) : null}
        </SettingsSection>
        <SettingsSection title="Uygulama">
          <LinkRow title="Hakkında" onPress={() => router.navigate('/hakkinda')} />
        </SettingsSection>
        {/* İki uçta dursunlar: yanlışlıkla dokunulmasın */}
        <View style={styles.bottomRow}>
          <TextButton title="Çıkış yap" onPress={cikisYap} disabled={loading} />
          <TextButton title="Hesabımı sil" themeColor="danger" onPress={() => router.navigate('/hesap-sil')} />
        </View>
      </View>
    </TabScroll>
  );
}

function countText(count: number | null | undefined, limit: number): string | null {
  return count == null ? null : `${count} / ${limit}`;
}

const styles = StyleSheet.create({
  content: { gap: Spacing.four },
  bottomRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: Spacing.four },
});
