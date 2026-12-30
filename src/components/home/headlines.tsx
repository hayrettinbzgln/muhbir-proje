import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn } from 'react-native-reanimated';

import { ArticleImage } from '@/components/feed/article-image';
import { ArticlePressable } from '@/components/feed/article-pressable';
import { ChannelList, ChannelTimeline } from '@/components/home/channel-timeline';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { TextButton } from '@/components/ui/text-button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ChannelArticle, Headline } from '@/lib/home-rules';
import { headlineSize } from '@/lib/title-size';

export const HERO_IMAGE_HEIGHT = 340;
/** Başlık bloğu görselin üstüne bu kadar biner */
export const HERO_OVERLAP = 56;
/** Başlık bloğunun sağındaki boşluk (görsel oradan görünür) */
const HERO_RIGHT = 48;
const SWIPE_DISTANCE = 50;

type HeadlinesProps = {
  /** En az bir olay */
  headlines: readonly Headline[];
  /** Bu oturumda okunanlar (sunucu bilgisi yenilenmeden de silik görünsün) */
  readIds: ReadonlySet<string>;
  /** Görsel yokken başlığın üstünde bırakılacak boşluk (durum çubuğu ve arama düğmesi) */
  topSpace: number;
  /** Görseli olmayan (ya da görseli açılmayan) haberler */
  onImageMissing: (url: string) => void;
  missingImages: ReadonlySet<string>;
  index: number;
  onIndexChange: (index: number) => void;
  onOpen: (item: Headline) => void;
  onOpenChannel: (channel: ChannelArticle) => void;
};

/** Manşet: birçok kanalın yazdığı olaylar, her seferinde bir tane. Oklarla ya da yana kaydırarak geçilir. */
export function Headlines(props: HeadlinesProps) {
  const { headlines, readIds, topSpace, missingImages, index, onIndexChange, onOpen } = props;
  const theme = useTheme();
  const { width, fontScale } = useWindowDimensions();
  // Kanal listesi hangi olayda açık; olay değişince kapanır
  const [openId, setOpenId] = useState<string | null>(null);

  const item = headlines[index];
  const { channels } = item;
  const open = openId === item.id && channels.length > 0;
  const read = item.isRead || readIds.has(item.id);
  const hasImage = item.imageUrl !== null && !missingImages.has(item.imageUrl);
  const size = headlineSize(item.title, width - HERO_RIGHT - Spacing.four, Math.min(fontScale, 1.2));

  function step(by: 1 | -1) {
    const next = index + by;
    if (next < 0 || next >= headlines.length) return;
    setOpenId(null);
    onIndexChange(next);
  }

  // Yalnızca belirgin yatay hareket sayılır; dikey hareket listeyi kaydırır. Sol kenar iOS geri hareketine bırakılır.
  const swipe = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-20, 20])
    .failOffsetY([-14, 14])
    .hitSlop({ left: -24 })
    .onEnd((event) => {
      if (Math.abs(event.translationX) >= SWIPE_DISTANCE) step(event.translationX < 0 ? 1 : -1);
    });

  return (
    <GestureDetector gesture={swipe}>
      <View collapsable={false}>
        {/* "Hareketi azalt" açıksa geçiş kendiliğinden hareketsizdir */}
        <Animated.View key={item.id} entering={FadeIn.duration(180)}>
          <ArticlePressable
            article={{ id: item.id, url: item.url, title: item.title, source_name: item.sourceName, image_url: item.imageUrl }}
            accessibilityLabel={`${item.title}. ${item.sourceName}, ${item.channelCount} kanalda${read ? '. Okundu' : ''}`}
            onPress={() => onOpen(item)}
            style={({ pressed }) => pressed && styles.pressed}>
            {hasImage ? (
              <ArticleImage url={item.imageUrl} onMissing={props.onImageMissing} style={styles.image} />
            ) : null}
            <View
              style={[
                styles.titleBlock,
                { backgroundColor: theme.background },
                hasImage ? styles.overlap : { paddingTop: topSpace },
              ]}>
              <ThemedText type="display" themeColor={read ? 'textSecondary' : 'text'} style={size}>
                {item.title}
              </ThemedText>
            </View>
          </ArticlePressable>

          {open ? (
            <ChannelList channels={channels} readIds={readIds} onPress={props.onOpenChannel} />
          ) : channels.length > 0 ? (
            <ChannelTimeline channels={channels} onPress={() => setOpenId(item.id)} />
          ) : null}
        </Animated.View>

        <View style={styles.actions}>
          {channels.length > 0 ? (
            <TextButton
              title={open ? 'Kapat' : `${channels.length} kanal nasıl yazdı?`}
              underline
              expanded={open}
              onPress={() => setOpenId(open ? null : item.id)}
              style={styles.toggle}
            />
          ) : (
            <ThemedText themeColor="textSecondary" style={styles.toggle}>
              {item.channelCount} kanalda
            </ThemedText>
          )}
          {headlines.length > 1 ? (
            <View style={styles.arrows}>
              <Arrow direction="back" disabled={index === 0} onPress={() => step(-1)} />
              <ThemedText
                maxFontSizeMultiplier={1.4}
                accessibilityLabel={`${headlines.length} olaydan ${index + 1}.`}
                style={styles.position}>
                {index + 1} / {headlines.length}
              </ThemedText>
              <Arrow direction="forward" disabled={index === headlines.length - 1} onPress={() => step(1)} />
            </View>
          ) : null}
        </View>
      </View>
    </GestureDetector>
  );
}

type ArrowProps = { direction: 'back' | 'forward'; disabled: boolean; onPress: () => void };

function Arrow({ direction, disabled, onPress }: ArrowProps) {
  const back = direction === 'back';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={back ? 'Önceki olay' : 'Sonraki olay'}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.arrow, pressed && styles.pressed, disabled && styles.disabled]}>
      <Icon name={back ? 'arrow.left' : 'arrow.right'} color={disabled ? 'textSecondary' : 'text'} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  image: { width: '100%', height: HERO_IMAGE_HEIGHT },
  titleBlock: { marginRight: HERO_RIGHT, paddingLeft: Spacing.four },
  overlap: { marginTop: -HERO_OVERLAP, paddingTop: 22 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    paddingHorizontal: Spacing.four,
    minHeight: 56,
  },
  toggle: { flexShrink: 1 },
  arrows: { flexDirection: 'row', alignItems: 'center', marginRight: -12 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  position: { fontSize: 15, fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
});
