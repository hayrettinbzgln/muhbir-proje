import { Image } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { useScreenVisible } from '@/hooks/use-screen-visible';
import { useTheme } from '@/hooks/use-theme';

/** kayit: ayraç takıyor · uyku: uyuyor · mercek: büyüteçle arıyor · soru: soru işareti · ag: internet yok */
export type PoseName = 'kayit' | 'uyku' | 'mercek' | 'soru' | 'ag';

/** [muhabir, kıpırdayan parça] */
const DRAWINGS = {
  kayit: {
    light: [require('@/assets/images/muhabir/kayit-muhabir-acik.svg'), require('@/assets/images/muhabir/kayit-parca-acik.svg')],
    dark: [require('@/assets/images/muhabir/kayit-muhabir-koyu.svg'), require('@/assets/images/muhabir/kayit-parca-koyu.svg')],
  },
  uyku: {
    light: [require('@/assets/images/muhabir/uyku-muhabir-acik.svg'), require('@/assets/images/muhabir/uyku-parca-acik.svg')],
    dark: [require('@/assets/images/muhabir/uyku-muhabir-koyu.svg'), require('@/assets/images/muhabir/uyku-parca-koyu.svg')],
  },
  mercek: {
    light: [require('@/assets/images/muhabir/mercek-muhabir-acik.svg'), require('@/assets/images/muhabir/mercek-parca-acik.svg')],
    dark: [require('@/assets/images/muhabir/mercek-muhabir-koyu.svg'), require('@/assets/images/muhabir/mercek-parca-koyu.svg')],
  },
  soru: {
    light: [require('@/assets/images/muhabir/soru-muhabir-acik.svg'), require('@/assets/images/muhabir/soru-parca-acik.svg')],
    dark: [require('@/assets/images/muhabir/soru-muhabir-koyu.svg'), require('@/assets/images/muhabir/soru-parca-koyu.svg')],
  },
  ag: {
    light: [require('@/assets/images/muhabir/ag-muhabir-acik.svg'), require('@/assets/images/muhabir/ag-parca-acik.svg')],
    dark: [require('@/assets/images/muhabir/ag-muhabir-koyu.svg'), require('@/assets/images/muhabir/ag-parca-koyu.svg')],
  },
};

const SIZE = 128;
/** Çizim alanındaki (240 × 240) ölçüyü ekrandaki boya çevirir. Aşağıdaki bütün sayılar çizim alanındadır. */
const px = (n: number) => (n * SIZE) / 240;

const EYE = px(15);
/** Göz merkezleri. Uyuyanın gözü çizimin kendisindedir. */
const EYES: Record<PoseName, { x: readonly [number, number]; y: number } | null> = {
  kayit: { x: [px(113), px(145)], y: px(106) },
  mercek: { x: [px(101), px(137)], y: px(103) },
  soru: { x: [px(113), px(145)], y: px(102) },
  ag: { x: [px(113), px(145)], y: px(102) },
  uyku: null,
};
/** Büyütecin tutulduğu yer: parça bunun çevresinde döner */
const GRIP = { x: px(205), y: px(161) };
/** Ayracın kalktığı ve uyku harflerinin kaydığı yol */
const LIFT = px(7.14);
const DRIFT = px(4.29);

const BLINK_MS = 4600;
const SMOOTH = Easing.inOut(Easing.ease);

/** Boş ekranlardaki muhabir. Süstür: ekran okuyucu görmez. Ekran arkadayken ve "hareketi azalt" açıkken kıpırdamaz. */
export function ReporterPose({ pose }: { pose: PoseName }) {
  const theme = useTheme();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const still = useReducedMotion();
  const visible = useScreenVisible();
  const [reporter, part] = DRAWINGS[pose][scheme];
  const eyes = EYES[pose];

  const lid = useSharedValue(1);
  const y = useSharedValue(0);
  const angle = useSharedValue(0);
  const opacity = useSharedValue(1);
  const moving = !still && visible;

  useEffect(() => {
    if (!moving || pose === 'uyku') return;
    const timer = setInterval(() => {
      lid.set(withSequence(withTiming(0.1, { duration: 90 }), withTiming(1, { duration: 90 })));
    }, BLINK_MS);
    return () => {
      clearInterval(timer);
      lid.set(1);
    };
  }, [lid, moving, pose]);

  useEffect(() => {
    if (!moving) return;
    if (pose === 'kayit') {
      // 4,2 saniyelik turun sonunda ayraç kalkıp yerine iner
      const lift = withDelay(2940, withTiming(-LIFT, { duration: 420, easing: SMOOTH }));
      y.set(withRepeat(withSequence(lift, withTiming(0, { duration: 840, easing: SMOOTH })), -1));
    } else if (pose === 'mercek') {
      angle.set(withRepeat(withTiming(-3, { duration: 1700, easing: SMOOTH }), -1, true));
    } else if (pose === 'uyku') {
      const breath = { duration: 1500, easing: SMOOTH };
      opacity.set(0.3);
      y.set(DRIFT);
      opacity.set(withRepeat(withTiming(1, breath), -1, true));
      y.set(withRepeat(withTiming(0, breath), -1, true));
    }
    return () => {
      for (const [value, rest] of [[y, 0], [angle, 0], [opacity, 1]] as const) {
        cancelAnimation(value);
        value.set(rest);
      }
    };
  }, [angle, moving, opacity, pose, y]);

  const eyesStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: lid.get() }] }));
  const partStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: y.get() }, { rotate: `${angle.get()}deg` }],
  }));

  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.pose}>
      <Image source={reporter} accessible={false} style={styles.drawing} />
      {eyes ? (
        <Animated.View style={[styles.eyes, { height: 2 * eyes.y }, eyesStyle]}>
          {eyes.x.map((x) => (
            <View
              key={x}
              style={[styles.eye, { left: x - EYE / 2, top: eyes.y - EYE / 2, backgroundColor: theme.background }]}
            />
          ))}
        </Animated.View>
      ) : null}
      <Animated.View style={[styles.part, partStyle]}>
        <Image source={part} accessible={false} style={styles.drawing} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Çizimin solundaki boş pay kadar sola: muhabir yazıyla aynı hizada başlar
  pose: { width: SIZE, height: SIZE, marginLeft: -px(11.43), pointerEvents: 'none' },
  drawing: { width: SIZE, height: SIZE },
  // Kutular dönme ve kapanma noktasının iki katıdır: nokta kutunun ortasına düşer
  eyes: { position: 'absolute', top: 0, left: 0, width: SIZE },
  eye: { position: 'absolute', width: EYE, height: EYE, borderRadius: EYE / 2 },
  part: { position: 'absolute', top: 0, left: 0, width: 2 * GRIP.x, height: 2 * GRIP.y },
});
