import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Ayar bölümü: başlık ve altında çizgiyle ayrılan satırlar. */
export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View>
      <ThemedText type="name" accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </ThemedText>
      {children}
    </View>
  );
}

type LinkRowProps = { title: string; value?: string | null; onPress: () => void };

/** Başka sayfaya götüren satır: başlık, sağda değer (bilinmiyorsa boş) ve ok. */
export function LinkRow({ title, value = null, onPress }: LinkRowProps) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value === null ? title : `${title}, ${value}`}
      onPress={onPress}
      style={({ pressed }) => [settingsRow, { borderBottomColor: theme.line }, pressed && styles.pressed]}>
      <ThemedText style={styles.title}>{title}</ThemedText>
      <ThemedText themeColor="textSecondary" numberOfLines={1} style={styles.value}>
        {value ?? ''}
      </ThemedText>
      <Icon name="chevron.right" size={14} color="textSecondary" />
    </Pressable>
  );
}

/** Yalnızca bilgi veren satır: dokunulmaz, ok yok. */
export function InfoRow({ title, value }: { title: string; value: string }) {
  const theme = useTheme();
  return (
    <View accessible accessibilityLabel={`${title}, ${value}`} style={[settingsRow, { borderBottomColor: theme.line }]}>
      <ThemedText style={styles.title}>{title}</ThemedText>
      <ThemedText themeColor="textSecondary" style={styles.value}>
        {value}
      </ThemedText>
    </View>
  );
}

type OptionRowProps = { title: string; selected: boolean; onPress: () => void };

/** Tek seçimli listede bir seçenek; seçili olanda onay işareti. */
export function OptionRow({ title, selected, onPress }: OptionRowProps) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [settingsRow, { borderBottomColor: theme.line }, pressed && styles.pressed]}>
      <ThemedText style={[styles.title, styles.fill]}>{title}</ThemedText>
      {selected ? <Icon name="checkmark" size={18} color="accent" /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { paddingBottom: Spacing.one },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 54,
    paddingVertical: Spacing.two,
    borderBottomWidth: 1,
  },
  title: { fontSize: 17, lineHeight: 23, flexShrink: 1 },
  fill: { flex: 1 },
  // Uzun değer tek satırda kısalır; ok yerinde kalır
  value: { flex: 1, textAlign: 'right' },
  pressed: { opacity: 0.6 },
});

/** Ayar satırının ortak ölçüleri (Bildirim ayarları da kullanır) */
export const settingsRow = styles.row;
