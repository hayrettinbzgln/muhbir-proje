import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { MarkBox } from '@/components/ui/mark-box';
import { SourceLogo } from '@/components/ui/source-logo';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { CatalogSource } from '@/lib/catalog-rules';

type Props = {
  source: CatalogSource;
  followed: boolean;
  pending: boolean;
  /** Şu an eklenemez/bırakılamaz (sınır dolu ya da takip listesi henüz yok) */
  disabled: boolean;
  error: string | null;
  onToggle: (source: CatalogSource, followed: boolean) => void;
};

/** Katalog satırı: simge, ad, sağda + (ekle) ya da ✓ (takipte; dokununca bırakılır). */
export const CatalogRow = memo(function CatalogRow({ source, followed, pending, disabled, error, onToggle }: Props) {
  const theme = useTheme();

  return (
    <View style={[styles.wrap, { borderTopColor: theme.line }]}>
      <View style={styles.row}>
        <SourceLogo name={source.name} site={source} size={44} />
        <ThemedText type="name" style={styles.name}>
          {source.name}
        </ThemedText>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={source.name}
          accessibilityHint={followed ? 'Takibi bırakır' : 'Takip eder'}
          accessibilityState={{ checked: followed, busy: pending, disabled: pending || disabled }}
          disabled={pending || disabled}
          onPress={() => onToggle(source, followed)}
          style={({ pressed }) => [(pressed || disabled) && styles.dimmed]}>
          <MarkBox checked={followed} pending={pending} />
        </Pressable>
      </View>
      {error ? (
        <ThemedText type="small" themeColor="danger" style={styles.error}>
          {error}
        </ThemedText>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { marginHorizontal: Spacing.four, borderTopWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 76, paddingVertical: Spacing.two },
  name: { flex: 1 },
  dimmed: { opacity: 0.5 },
  error: { paddingBottom: Spacing.two },
});
