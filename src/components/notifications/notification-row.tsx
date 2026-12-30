import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Icon, type IconName } from '@/components/ui/icon';
import { ArticleLogo } from '@/components/ui/source-logo';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { NotificationItem } from '@/lib/notification-rules';
import { formatRelativeTime } from '@/lib/relative-time';

const ICONS: Record<string, IconName> = {
  keyword: 'number',
  city_digest: 'newspaper',
  city_instant: 'building.2',
};

type NotificationRowProps = { item: NotificationItem; first: boolean; onPress: (item: NotificationItem) => void };

/** Bildirim satırı: solda konu simgesi ya da site logosu. Okunmamış olan yeşil noktalı ve koyu, okunan silik. */
export const NotificationRow = memo(function NotificationRow({ item, first, onPress }: NotificationRowProps) {
  const theme = useTheme();
  const time = formatRelativeTime(item.at);
  const color = item.is_read ? 'textSecondary' : 'text';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[item.is_read ? null : 'Okunmadı', item.title, item.body, time].filter(Boolean).join('. ')}
      onPress={() => onPress(item)}
      style={({ pressed }) => [
        styles.row,
        !first && { borderTopWidth: 1, borderTopColor: theme.line },
        pressed && styles.pressed,
      ]}>
      <View style={styles.icon}>
        {item.type === 'source' ? (
          <ArticleLogo name={item.topic_name} url={item.article_url ?? ''} size={28} />
        ) : (
          <Icon name={ICONS[item.type] ?? 'bell'} color={item.is_read ? 'textSecondary' : 'accent'} />
        )}
      </View>
      <View style={styles.texts}>
        <ThemedText type="name" themeColor={color} style={styles.title}>
          {item.title}
        </ThemedText>
        <ThemedText themeColor={color}>{item.body}</ThemedText>
        <ThemedText type="meta" themeColor="textSecondary">
          {time}
        </ThemedText>
      </View>
      <View style={[styles.dot, !item.is_read && { backgroundColor: theme.accentFill }]} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.three, marginHorizontal: Spacing.four, paddingVertical: 18 },
  pressed: { opacity: 0.6 },
  icon: { width: 28, alignItems: 'center' },
  texts: { flex: 1, gap: Spacing.one },
  title: { fontSize: 20, lineHeight: 25 },
  dot: { width: 9, height: 9, borderRadius: 5, marginTop: 9 },
});
