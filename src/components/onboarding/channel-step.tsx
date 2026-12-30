import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { StepFrame } from '@/components/onboarding/step-frame';
import { ThemedText } from '@/components/themed-text';
import { MarkBox } from '@/components/ui/mark-box';
import { RetryRow } from '@/components/ui/retry-row';
import { SourceLogo } from '@/components/ui/source-logo';
import { Spacing } from '@/constants/theme';
import type { RowTasks } from '@/hooks/use-row-tasks';
import { useSources, type CatalogSource } from '@/hooks/use-sources';
import { useTheme } from '@/hooks/use-theme';

type ChannelStepProps = { tasks: RowTasks; onBack: () => void; onNext: () => void };

const BUSY_MESSAGE = 'Önceki istek sürüyor. Biraz sonra tekrar dene.';

/** 2. adım: büyük kanallar. Dokununca takip edilir (bildirim kapalı), tekrar dokununca bırakılır. */
export function ChannelStep({ tasks, onBack, onNext }: ChannelStepProps) {
  const theme = useTheme();
  const sources = useSources({ refreshIfLoaded: false, withCatalog: true });
  const { items, loaded, loadError, retry, catalog, featuredItems, retryCatalog, follow, remove } = sources;
  const [busy, setBusy] = useState(false);
  const followedIds = new Set(items.map((item) => item.source_id));

  function toggle(channel: CatalogSource, followed: boolean) {
    tasks.run(channel.id, !followed, async () => {
      const result = followed ? await remove(channel.id) : await follow(channel.id);
      if (result.status === 'error') return result.message;
      return result.status === 'busy' ? BUSY_MESSAGE : null;
    });
  }

  async function next() {
    if (busy) return;
    setBusy(true);
    // Süren istekler beklenir; biri başarısızsa ekranda kalınır ve satırındaki hata görünür
    const ok = await tasks.settle();
    setBusy(false);
    if (ok) onNext();
  }

  return (
    <StepFrame
      step={2}
      title="Hangi kanalları takip etmek istersin?"
      onBack={onBack}
      buttonTitle="Devam"
      busy={busy}
      onNext={next}>
      <ScrollView>
        {catalog.error ? <RetryRow text="Kanallar yüklenemedi." onRetry={retryCatalog} /> : null}
        {loadError && !loaded ? <RetryRow text="Siteler yüklenemedi." onRetry={retry} /> : null}
        {(catalog.loading || !loaded) && !catalog.error && !loadError ? (
          <ActivityIndicator color={theme.textSecondary} style={styles.loading} />
        ) : null}
        {/* Eski seçimler bilinmeden satırlar gösterilmez (takipteki kanal seçilmemiş görünmesin) */}
        {(loaded ? featuredItems : []).map((channel) => {
          const followed = followedIds.has(channel.id);
          const pending = tasks.pending.has(channel.id);
          const error = tasks.errors[channel.id];
          return (
            <View key={channel.id} style={[styles.rowWrap, { borderTopColor: theme.line }]}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: followed, busy: pending, disabled: pending || busy }}
                disabled={pending || busy}
                onPress={() => toggle(channel, followed)}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                <SourceLogo name={channel.name} site={channel} size={44} />
                <ThemedText type="name" style={styles.name}>
                  {channel.name}
                </ThemedText>
                <MarkBox checked={followed} pending={pending} />
              </Pressable>
              {error && error.want !== followed ? (
                <ThemedText type="small" themeColor="danger" style={styles.error}>
                  {error.message}
                </ThemedText>
              ) : null}
            </View>
          );
        })}
      </ScrollView>
    </StepFrame>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: Spacing.four },
  rowWrap: { borderTopWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 76, paddingVertical: Spacing.two },
  name: { flex: 1 },
  pressed: { opacity: 0.6 },
  error: { paddingBottom: Spacing.two },
});
