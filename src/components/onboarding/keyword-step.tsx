import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { StepFrame } from '@/components/onboarding/step-frame';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { RetryRow } from '@/components/ui/retry-row';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useCities } from '@/hooks/use-cities';
import { useKeywords } from '@/hooks/use-keywords';
import type { RowTasks } from '@/hooks/use-row-tasks';
import { useTheme } from '@/hooks/use-theme';
import { normalizeKeyword } from '@/lib/keyword-rules';
import { useAuth } from '@/providers/auth-provider';

const SUGGESTIONS = [
  'Galatasaray',
  'Fenerbahçe',
  'Beşiktaş',
  'Trabzonspor',
  'Deprem',
  'Ekonomi',
  'Altın',
  'Dolar',
  'Yapay zeka',
  'Teknoloji',
  'Eğitim',
  'Sağlık',
  'Sinema',
];

const BUSY_MESSAGE = 'Önceki istek sürüyor. Biraz sonra tekrar dene.';
/** Yazılan kelimenin iş anahtarı (önerilerin anahtarı normalleştirilmiş kelimedir; onlar boşlukla başlamaz) */
const OWN_KEY = ' own';

type KeywordStepProps = { tasks: RowTasks; onBack: () => void; onNext: () => void };

/** 3. adım: kelimeler. Dokununca takip edilir (bildirim açık), tekrar dokununca çıkarılır. */
export function KeywordStep({ tasks, onBack, onNext }: KeywordStepProps) {
  const theme = useTheme();
  const { profile } = useAuth();
  const { cities } = useCities();
  const { items, loaded, loadError, retry, refresh, add, remove } = useKeywords({ refreshIfLoaded: false });
  const [text, setText] = useState('');
  // Yazılan kelimenin hatası, metin değişince gizlenir
  const [triedText, setTriedText] = useState('');
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  // Yazma alanı içeriğin sonunda: klavye açılınca görünür kalsın
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => scrollRef.current?.scrollToEnd({ animated: true }));
    return () => show.remove();
  }, []);

  const cityName = cities?.find((city) => city.id === profile?.city_id)?.name;
  const suggested = (cityName ? [cityName, ...SUGGESTIONS] : SUGGESTIONS).map((label) => ({
    label,
    term: normalizeKeyword(label),
  }));
  const suggestedTerms = new Set(suggested.map((chip) => chip.term));
  // Kendi yazdıkları önerilerden sonra, eklenme sırasıyla (depoda en yeni üstte)
  const own = items
    .filter((item) => !suggestedTerms.has(item.term))
    .map((item) => ({ label: item.display_term, term: item.term }))
    .reverse();
  const chips = [...suggested, ...own];
  const followed = new Map(items.map((item) => [item.term, item.keyword_id]));

  function toggle(label: string, term: string) {
    const keywordId = followed.get(term);
    tasks.run(term, keywordId === undefined, async () => {
      if (keywordId !== undefined) {
        const result = await remove(keywordId);
        if (result.status === 'error') return result.message;
        return result.status === 'busy' ? BUSY_MESSAGE : null;
      }
      const result = await add(label, true);
      switch (result.status) {
        case 'already_following':
          // Bu arada başka yerden eklenmiş: liste yenilenince seçili görünür
          refresh();
          return null;
        case 'invalid':
        case 'error':
          return result.message;
        case 'busy':
          return BUSY_MESSAGE;
        default:
          return null;
      }
    });
  }

  /** Yazılan kelimeyi ekler; başarılıysa (ya da zaten takipteyse) alan boşalır. */
  function addOwn(): Promise<boolean> {
    const clearText = () => setText((current) => (current === text ? '' : current));
    setTriedText(text);
    return tasks.run(OWN_KEY, true, async () => {
      const result = await add(text, true);
      switch (result.status) {
        case 'already_following':
          // Zaten seçili; liste eskiyse yenilenince görünür
          refresh();
          clearText();
          return null;
        case 'added':
          clearText();
          return null;
        case 'invalid':
        case 'error':
          return result.message;
        case 'busy':
          return BUSY_MESSAGE;
        default:
          return null;
      }
    });
  }

  async function next() {
    if (busy) return;
    setBusy(true);
    // Yazılıp "Ekle"ye basılmamış kelime de kaybolmaz; süren istekler beklenir
    if (text.trim()) addOwn();
    const ok = await tasks.settle();
    setBusy(false);
    if (ok) onNext();
  }

  const ownPending = tasks.pending.has(OWN_KEY);
  const ownError = tasks.errors[OWN_KEY];
  const chipErrors = chips.filter(({ term }) => {
    const chipError = tasks.errors[term];
    return chipError && chipError.want !== followed.has(term);
  });
  const nothingChosen = loaded && items.length === 0 && tasks.pending.size === 0 && !text.trim();

  return (
    <StepFrame
      step={3}
      title="Hangi konuları kaçırmak istemezsin?"
      onBack={onBack}
      buttonTitle={nothingChosen ? 'Atla' : 'Devam'}
      busy={busy}
      onNext={next}>
      <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {loadError && !loaded ? (
          <RetryRow text="Kelimeler yüklenemedi." onRetry={retry} />
        ) : !loaded ? (
          <ActivityIndicator color={theme.textSecondary} />
        ) : null}
        <View style={styles.chips}>
          {chips.map(({ label, term }) => {
            const selected = followed.has(term);
            const pending = tasks.pending.has(term);
            const disabled = pending || busy || !loaded;
            return (
              <Pressable
                key={term}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected, busy: pending, disabled }}
                disabled={disabled}
                onPress={() => toggle(label, term)}
                style={({ pressed }) => [
                  styles.chip,
                  { borderColor: selected ? theme.accentFill : theme.text },
                  selected && { backgroundColor: theme.accentFill },
                  (pressed || pending || !loaded) && styles.dimmed,
                ]}>
                <Icon name={selected ? 'checkmark' : 'plus'} size={16} color={selected ? 'onAccent' : 'text'} />
                <ThemedText type="bold" themeColor={selected ? 'onAccent' : 'text'} style={styles.chipText}>
                  {label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
        {chipErrors.map(({ label, term }) => (
          <ThemedText key={term} type="small" themeColor="danger">
            “{label}”: {tasks.errors[term]?.message}
          </ThemedText>
        ))}

        <View style={styles.ownRow}>
          <View style={styles.ownField}>
            <TextField
              label="Kendi kelimeni yaz"
              placeholder="Örneğin: Merkez Bankası"
              value={text}
              onChangeText={setText}
              maxLength={60}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              submitBehavior="submit"
              onSubmitEditing={addOwn}
              editable={!ownPending && !busy}
            />
          </View>
          <Button title="Ekle" onPress={addOwn} loading={ownPending} disabled={!loaded || busy || !text.trim()} />
        </View>
        {ownError && text === triedText ? (
          <ThemedText type="small" themeColor="danger">
            {ownError.message}
          </ThemedText>
        ) : null}
      </ScrollView>
    </StepFrame>
  );
}

const styles = StyleSheet.create({
  content: { gap: Spacing.three, paddingBottom: Spacing.three },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 46,
    borderWidth: 1.5,
    paddingLeft: 13,
    paddingRight: 17,
    paddingVertical: Spacing.one,
  },
  chipText: { flexShrink: 1 },
  dimmed: { opacity: 0.5 },
  ownRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  ownField: { flex: 1 },
});
