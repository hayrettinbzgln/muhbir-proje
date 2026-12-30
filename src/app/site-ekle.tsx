import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, SectionList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CatalogRow } from '@/components/siteler/catalog-row';
import { SourceNoticeText } from '@/components/siteler/source-notice';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { RetryRow } from '@/components/ui/retry-row';
import { ScreenTitle } from '@/components/ui/screen-title';
import { TextButton } from '@/components/ui/text-button';
import { TextField } from '@/components/ui/text-field';
import { TextTabs } from '@/components/ui/text-tabs';
import { Spacing, TITLE_TOP } from '@/constants/theme';
import { useRowTasks } from '@/hooks/use-row-tasks';
import { useSources, type CatalogSource } from '@/hooks/use-sources';
import { useTheme } from '@/hooks/use-theme';
import { CATALOG_FILTERS, catalogSections, looksLikeAddress, type CatalogFilter } from '@/lib/catalog-rules';
import { SOURCE_LIMIT, SOURCE_URL_MAX_LENGTH, sourceErrorMessage } from '@/lib/source-rules';

const LIMIT_MESSAGE = sourceErrorMessage('limit_reached');
const BUSY_MESSAGE = 'Önceki istek sürüyor. Biraz sonra tekrar dene.';

/**
 * Siteler ekranından alttan açılan "Site ekle" sayfası: hazır siteler (ada, adrese ve kategoriye göre süzülür);
 * katalogda olmayan site adresi yazılarak eklenir.
 * Adresle ekleme sürerken sayfa kapatılabilir; istek depoda sürer ve sonuç Siteler ekranında görünür (Y51).
 */
export default function SiteEkleScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const sources = useSources({ refreshIfLoaded: false, withCatalog: true });
  const { items, add, adding, loaded, loadError, catalog, follow, remove, clearNotice } = sources;
  const { run, pending, errors } = useRowTasks();

  const [text, setText] = useState('');
  const [filter, setFilter] = useState<CatalogFilter>('all');
  const [formError, setFormError] = useState<string | null>(null);

  // Sayfa hâlâ açık mı (sonuç yalnızca açıksa burada işlenir; değilse Siteler ekranı gösterir)
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const searching = text.trim() !== '';
  const atLimit = loaded && items.length >= SOURCE_LIMIT;
  const followedIds = useMemo(() => new Set(items.map((item) => item.source_id)), [items]);
  const sections = useMemo(() => catalogSections(catalog.items, filter, text), [catalog.items, filter, text]);
  // Katalog alınamadıysa da adresle ekleme çalışır
  const catalogReady = catalog.items.length > 0 || catalog.error;
  const canAddAddress = searching && catalogReady && sections.length === 0 && looksLikeAddress(text);

  const close = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, [router]);

  const submitAddress = useCallback(async () => {
    if (!canAddAddress || !loaded || atLimit || adding) return;
    setFormError(null);
    // Bildirim kapalı başlar (Y53); Siteler ekranından açılır
    const result = await add(text, false);
    if (!mountedRef.current) return;
    switch (result.status) {
      case 'added':
        // Başarı bilgisi depoda kalır; alttaki ekran (Siteler ya da Takip) gösterir
        close();
        break;
      case 'already_following':
      case 'error':
        // Burada gösterildi: Siteler ekranında ikinci kez görünmesin
        clearNotice(result.noticeId);
        setFormError(result.message);
        break;
      case 'invalid':
        setFormError(result.message);
        break;
      default:
        // busy / ignored: değişiklik yok
        break;
    }
  }, [canAddAddress, loaded, atLimit, adding, add, text, close, clearNotice]);

  function changeText(value: string) {
    setText(value);
    // Yazmaya başlayınca eski hata kalkar
    setFormError(null);
  }

  // Arama bütün katalogda yapılır; kategoriye dokununca arama biter ve kategori açılır
  function changeFilter(value: CatalogFilter) {
    setFilter(value);
    changeText('');
  }

  const toggle = useCallback(
    (source: CatalogSource, followed: boolean) => {
      run(source.id, !followed, async () => {
        const result = followed ? await remove(source.id) : await follow(source.id);
        if (result.status === 'error') return result.message;
        return result.status === 'busy' ? BUSY_MESSAGE : null;
      });
    },
    [run, remove, follow],
  );

  return (
    <View style={[styles.fill, { backgroundColor: theme.background }]}>
      {/* iOS'ta sayfa kart olarak açılır, durum çubuğunun altında kalmaz */}
      <View style={[styles.title, { paddingTop: TITLE_TOP + (Platform.OS === 'ios' ? 0 : insets.top) }]}>
        <ScreenTitle title="Site ekle" reserved={64} />
        <TextButton title="Bitti" onPress={close} style={styles.done} />
      </View>
      <View style={styles.top}>
        <TextField
          label="Site adı veya adresi"
          placeholder="Örneğin: NTV ya da ntv.com.tr"
          value={text}
          onChangeText={changeText}
          maxLength={SOURCE_URL_MAX_LENGTH}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="done"
          submitBehavior="blurAndSubmit"
          onSubmitEditing={submitAddress}
        />
        {atLimit ? (
          <ThemedText type="small" themeColor="danger">
            {LIMIT_MESSAGE}
          </ThemedText>
        ) : null}
        <SourceNoticeText keepSpace />
        {/* Takip listesi henüz yoksa: neyin takipte olduğu bilinmeden seçim yapılmaz */}
        {!loaded && loadError ? <RetryRow text="Siteler yüklenemedi." onRetry={sources.retry} /> : null}
      </View>
      <TextTabs items={CATALOG_FILTERS} value={searching ? 'all' : filter} onChange={changeFilter} />
      <SectionList
        // Kategori değişince liste baştan başlar
        key={filter}
        style={styles.fill}
        contentContainerStyle={{ paddingBottom: insets.bottom + Spacing.five }}
        // Klavye açıkken satırlar ilk dokunuşta çalışır; kaydırınca klavye kapanır
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        stickySectionHeadersEnabled={false}
        initialNumToRender={14}
        sections={sections}
        keyExtractor={(source) => source.id}
        renderSectionHeader={({ section }) =>
          section.title ? (
            <ThemedText type="smallBold" themeColor="textSecondary" accessibilityRole="header" style={styles.sectionTitle}>
              {section.title}
            </ThemedText>
          ) : null
        }
        renderItem={({ item }) => {
          const followed = followedIds.has(item.id);
          const error = errors[item.id];
          return (
            <CatalogRow
              source={item}
              followed={followed}
              pending={pending.has(item.id) || (!loaded && !loadError)}
              disabled={!loaded || (atLimit && !followed)}
              error={error && error.want !== followed ? error.message : null}
              onToggle={toggle}
            />
          );
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            {catalog.error ? <RetryRow text="Site listesi yüklenemedi." onRetry={sources.retryCatalog} /> : null}
            {!catalogReady ? (
              <ActivityIndicator color={theme.textSecondary} />
            ) : canAddAddress ? (
              <>
                <Button
                  title={`${displayAddress(text)} adresini ekle`}
                  onPress={submitAddress}
                  loading={adding}
                  disabled={!loaded || atLimit}
                />
                <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
                  {adding
                    ? 'Site kontrol ediliyor… Bu en fazla 20 saniye sürebilir.'
                    : 'Haberlerini RSS ile paylaşan siteler eklenebilir.'}
                </ThemedText>
                {formError ? (
                  <ThemedText type="small" themeColor="danger" style={styles.centerText}>
                    {formError}
                  </ThemedText>
                ) : null}
              </>
            ) : searching ? (
              <ThemedText themeColor="textSecondary" style={styles.centerText}>
                Bulunamadı. Sitenin adresini yazarak ekleyebilirsin.
              </ThemedText>
            ) : null}
          </View>
        }
      />
    </View>
  );
}

/** Düğmede görünen adres: "https://www.ornek.com/" → "ornek.com" */
function displayAddress(text: string): string {
  return text
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/+$/, '');
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  title: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
  },
  done: { alignSelf: 'center' },
  top: { paddingHorizontal: Spacing.four, paddingTop: 20, paddingBottom: Spacing.two, gap: Spacing.two },
  sectionTitle: { paddingHorizontal: Spacing.four, paddingTop: Spacing.four, paddingBottom: Spacing.two },
  empty: { padding: Spacing.four, gap: Spacing.two },
  centerText: { textAlign: 'center' },
});
