import { Pressable, StyleSheet, View } from 'react-native';

import { ArticlePressable } from '@/components/feed/article-pressable';
import { ThemedText } from '@/components/themed-text';
import { ArticleLogo } from '@/components/ui/source-logo';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatClock, type ChannelArticle } from '@/lib/home-rules';

const LOGO = 36;
/** Çizgide en fazla bu kadar kutu; fazlaysa sonuncusu "+6" */
const MAX_BOXES = 5;

/** Kim ne zaman yazdı: kanal simgeleri ve saatleri, ilk yazan solda. Dokununca kanalların listesi açılır. */
export function ChannelTimeline({ channels, onPress }: { channels: readonly ChannelArticle[]; onPress: () => void }) {
  const theme = useTheme();
  const shown = channels.length > MAX_BOXES ? channels.slice(0, MAX_BOXES - 1) : channels;
  const rest = channels.length - shown.length;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`İlk yazan ${channels[0].sourceName}, saat ${formatClock(channels[0].sortAt)}. Toplam ${channels.length} kanal.`}
      accessibilityHint="Kanalların listesini açar"
      onPress={onPress}
      style={({ pressed }) => [styles.timeline, pressed && styles.pressed]}>
      <View style={[styles.line, { backgroundColor: theme.accent }]} />
      {shown.map((channel) => (
        <View key={channel.id} style={styles.cell}>
          <ArticleLogo name={channel.sourceName} url={channel.url} size={LOGO} />
          <ThemedText type="meta" maxFontSizeMultiplier={1.2} themeColor="textSecondary" style={styles.clock}>
            {formatClock(channel.sortAt)}
          </ThemedText>
        </View>
      ))}
      {rest > 0 ? (
        <View style={styles.cell}>
          <View style={[styles.more, { backgroundColor: theme.surface }]}>
            <ThemedText type="smallBold" maxFontSizeMultiplier={1.2}>
              +{rest}
            </ThemedText>
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

type ChannelListProps = {
  channels: readonly ChannelArticle[];
  readIds: ReadonlySet<string>;
  onPress: (channel: ChannelArticle) => void;
};

/** Zaman çizgisinin açık hâli: her kanalın saati ve kendi başlığı. */
export function ChannelList({ channels, readIds, onPress }: ChannelListProps) {
  const theme = useTheme();
  return (
    <View style={[styles.list, { borderLeftColor: theme.accent }]}>
      {channels.map((channel, index) => {
        const meta = `${channel.sourceName}, ${formatClock(channel.sortAt)}${index === 0 ? ', ilk yazan' : ''}`;
        const read = readIds.has(channel.id);
        return (
          <ArticlePressable
            key={channel.id}
            article={{ id: channel.id, url: channel.url, title: channel.title, source_name: channel.sourceName, image_url: null }}
            accessibilityLabel={`${meta}. ${channel.title}${read ? '. Okundu' : ''}`}
            onPress={() => onPress(channel)}
            style={({ pressed }) => [styles.listRow, pressed && styles.pressed]}>
            <ArticleLogo name={channel.sourceName} url={channel.url} size={LOGO} />
            <View style={styles.listText}>
              <ThemedText type="meta" themeColor="textSecondary">
                {meta}
              </ThemedText>
              <ThemedText type="medium" themeColor={read ? 'textSecondary' : 'text'}>
                {channel.title}
              </ThemedText>
            </View>
          </ArticlePressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  timeline: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 22, marginHorizontal: Spacing.four },
  line: { position: 'absolute', left: 18, right: 18, top: 17, height: 2 },
  cell: { width: 44, alignItems: 'center', gap: 6 },
  clock: { fontVariant: ['tabular-nums'] },
  more: { width: LOGO, height: LOGO, alignItems: 'center', justifyContent: 'center' },
  list: { marginTop: 18, marginHorizontal: Spacing.four, borderLeftWidth: 2 },
  listRow: { flexDirection: 'row', gap: 12, paddingLeft: 14, paddingBottom: Spacing.three, minHeight: 52 },
  listText: { flex: 1, gap: 2 },
  pressed: { opacity: 0.6 },
});
