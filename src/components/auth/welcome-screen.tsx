import type { User } from '@supabase/supabase-js';
import { Image, type ImageSource } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Keyboard, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { font } from '@/constants/fonts';
import { Spacing, WelcomeColors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { welcomeTitleSize } from '@/lib/title-size';
import { looksNew, welcomeMessage, type WelcomeMessage } from '@/lib/welcome-rules';
import { useAuth } from '@/providers/auth-provider';

const DRAWINGS = {
  light: {
    face: require('@/assets/images/muhabir/yuz-acik.svg'),
    hat: require('@/assets/images/muhabir/sapka-acik.svg'),
    paper: require('@/assets/images/muhabir/gazete-acik.svg'),
  },
  dark: {
    face: require('@/assets/images/muhabir/yuz-koyu.svg'),
    hat: require('@/assets/images/muhabir/sapka-koyu.svg'),
    paper: require('@/assets/images/muhabir/gazete-koyu.svg'),
  },
} satisfies Record<string, Record<string, ImageSource>>;

const SIZE = 216;
const EYE = 13.5;
const EYE_Y = 92.7;
/** Şapkanın dönme noktası */
const HAT_PIVOT = { x: 144, y: 75.6 };
/** Muhabir gazetenin arkasındayken: yalnızca şapkası görünür */
const HEAD_DOWN = 18;
const PAPER_UP = -9.9;
/** Kayıtta muhabirin geldiği yer */
const RISE = 54;
const LINE = 120;

const EASE = Easing.bezier(0.2, 0.8, 0.3, 1);
const IN_OUT = Easing.bezier(0.42, 0, 0.58, 1);
const MOVE = { duration: 520, easing: EASE, reduceMotion: ReduceMotion.System };
const APPEAR = { duration: 320, easing: EASE, reduceMotion: ReduceMotion.System };
const SALUTE = { duration: 1000, easing: IN_OUT, reduceMotion: ReduceMotion.System };

/** Profil geldikten sonraki zamanlar (ms) */
const TIMES = {
  giris: { salute: 750, title: 450, subtitle: 600, close: 2300 },
  kayit: { salute: 600, title: 300, subtitle: 450, close: 2600 },
} as const;
const SLIDE_MS = 420;
/** "Hareketi azalt" açıkken kaymanın yerine */
const FADE_MS = 200;

/** Girişten ve kayıttan sonra bütün sayfaların üstünde duran karşılama. Kök düzende bir kez durur. */
export function WelcomeScreen() {
  const { session, profile, welcoming, finishWelcome } = useAuth();
  if (!welcoming || !session) return null;
  return (
    <Welcome
      key={session.user.id}
      user={session.user}
      message={profile ? welcomeMessage(profile) : null}
      onFinish={finishWelcome}
    />
  );
}

/** Profil gelene kadar yazının kaplayacağı yer için tahmin */
function expectedMessage(user: User): WelcomeMessage {
  const { display_name, full_name, name } = user.user_metadata;
  const known = [display_name, full_name, name].find((value) => typeof value === 'string');
  // Ad bilinmiyorsa sıradan uzunlukta bir ad kadar yer
  return welcomeMessage({ display_name: known ?? 'Muhabir', onboarding_completed: !looksNew(user) });
}

type WelcomeProps = {
  user: User;
  /** null: profil okunuyor; yazı ve hareket başlamaz */
  message: WelcomeMessage | null;
  onFinish: () => void;
};

function Welcome({ user, message, onFinish }: WelcomeProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colors = WelcomeColors[scheme];
  const drawings = DRAWINGS[scheme];
  const { width, height } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const still = useReducedMotion();
  const kind = message?.kind ?? null;
  const [closing, setClosing] = useState(false);
  const words = useRef<ComponentRef<typeof View>>(null);
  // Yeni hesapta muhabir profil gelene kadar çizilmez: kayıt hareketi saydamdan başlar, görünüp kaybolmasın
  const [startsHidden] = useState(() => !still && looksNew(user));
  // Yazının yeri baştan ayrılır: profil gelince muhabir yer değiştirmesin (tahmin görünmez ve okunmaz)
  const shown = message ?? expectedMessage(user);

  const head = useSharedValue(still ? 0 : HEAD_DOWN);
  const paper = useSharedValue(still ? 0 : PAPER_UP);
  const rise = useSharedValue(startsHidden ? RISE : 0);
  const reporterOpacity = useSharedValue(startsHidden ? 0 : 1);
  const salute = useSharedValue(0);
  const title = useSharedValue(0);
  const subtitle = useSharedValue(0);
  const line = useSharedValue(still ? 0 : -LINE);
  const slide = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => Keyboard.dismiss(), []);

  useEffect(() => {
    if (still) return;
    line.set(withRepeat(withTiming(LINE, { duration: 1100, easing: IN_OUT }), -1));
  }, [line, still]);

  const close = useCallback(() => setClosing(true), []);

  useEffect(() => {
    if (!kind) return;
    const times = TIMES[kind];
    const later = (ms: number, value: number, config: typeof MOVE) =>
      withDelay(ms, withTiming(value, config), ReduceMotion.System);
    if (kind === 'giris') {
      rise.set(0);
      reporterOpacity.set(1);
      head.set(later(250, 0, MOVE));
      paper.set(later(250, 0, MOVE));
    } else {
      head.set(0);
      paper.set(0);
      rise.set(still ? 0 : RISE);
      reporterOpacity.set(still ? 1 : 0);
      rise.set(withTiming(0, MOVE));
      reporterOpacity.set(withTiming(1, MOVE));
    }
    if (!still) salute.set(later(times.salute, 1, SALUTE));
    title.set(later(times.title, 1, APPEAR));
    subtitle.set(later(times.subtitle, 1, APPEAR));
    // Ekran okuyucu yazıya geçer ve onu bir kez okur
    if (process.env.EXPO_OS !== 'web' && words.current) AccessibilityInfo.sendAccessibilityEvent(words.current, 'focus');

    const timer = setTimeout(close, times.close);
    return () => clearTimeout(timer);
  }, [close, head, kind, paper, reporterOpacity, rise, salute, still, subtitle, title]);

  useEffect(() => {
    if (!closing) return;
    if (still) opacity.set(withTiming(0, { duration: FADE_MS, reduceMotion: ReduceMotion.Never }));
    else slide.set(withTiming(1, { duration: SLIDE_MS, easing: Easing.bezier(0.5, 0, 0.2, 1) }));
    const timer = setTimeout(onFinish, still ? FADE_MS : SLIDE_MS);
    return () => clearTimeout(timer);
  }, [closing, onFinish, opacity, slide, still]);

  const screenStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: -height * slide.get() }],
  }));
  const reporterStyle = useAnimatedStyle(() => ({
    opacity: reporterOpacity.get(),
    transform: [{ translateY: rise.get() }],
  }));
  const headStyle = useAnimatedStyle(() => ({ transform: [{ translateY: head.get() }] }));
  const paperStyle = useAnimatedStyle(() => ({ transform: [{ translateY: paper.get() }] }));
  const hatStyle = useAnimatedStyle(() => {
    // %35'te kalkar, %60'a kadar öyle durur, sonra iner
    const lifted = interpolate(salute.get(), [0, 0.35, 0.6, 1], [0, 1, 1, 0]);
    return { transform: [{ translateY: -18 * lifted }, { rotate: `${16 * lifted}deg` }] };
  });
  const titleStyle = useAnimatedStyle(() => ({
    opacity: title.get(),
    transform: [{ translateY: 10 * (1 - title.get()) }],
  }));
  const subtitleStyle = useAnimatedStyle(() => ({ opacity: subtitle.get() }));
  const lineStyle = useAnimatedStyle(() => ({ transform: [{ translateX: line.get() }] }));

  const eye = { backgroundColor: colors.background };
  return (
    <Animated.View
      accessibilityViewIsModal
      style={[styles.screen, { backgroundColor: colors.background }, closing && styles.closing, screenStyle]}>
      <StatusBar style="light" />
      {/* Profil gelmeden altta gösterilecek sayfa yoktur, o yüzden dokunma da ondan sonra işler */}
      <Pressable accessible={false} disabled={!message} onPress={close} style={styles.content}>
        <Animated.View
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.reporter, reporterStyle]}>
          <Animated.View style={[styles.layer, headStyle]}>
            <Image source={drawings.face} accessible={false} style={styles.layer} />
            <View style={[styles.eye, { left: 93.6 - EYE / 2 }, eye]} />
            <View style={[styles.eye, { left: 122.4 - EYE / 2 }, eye]} />
            <Animated.View style={[styles.hat, hatStyle]}>
              <Image source={drawings.hat} accessible={false} style={styles.layer} />
            </Animated.View>
          </Animated.View>
          <Animated.View style={[styles.layer, paperStyle]}>
            <Image source={drawings.paper} accessible={false} style={styles.layer} />
          </Animated.View>
        </Animated.View>
        <View
          ref={words}
          accessible={!!message}
          accessibilityElementsHidden={!message}
          importantForAccessibility={message ? 'auto' : 'no-hide-descendants'}
          aria-hidden={!message}
          accessibilityLabel={message ? `${message.title}. ${message.subtitle}` : undefined}
          style={styles.words}>
          <Animated.View style={titleStyle}>
            <Text
              allowFontScaling={false}
              style={[
                styles.title,
                font('serif'),
                welcomeTitleSize(shown.title, width - 2 * Spacing.five),
                { color: colors.text },
              ]}>
              {shown.title}
            </Text>
          </Animated.View>
          <Animated.View style={subtitleStyle}>
            <Text maxFontSizeMultiplier={1.4} style={[styles.subtitle, font('regular'), { color: colors.text }]}>
              {shown.subtitle}
            </Text>
          </Animated.View>
        </View>
      </Pressable>
      <View
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.line, { bottom: bottom + 58 }]}>
        <View style={[styles.lineTrack, { backgroundColor: colors.text }]} />
        <Animated.View style={[styles.linePart, { backgroundColor: colors.text }, lineStyle]} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, zIndex: 1 },
  // Kapanırken alttaki sayfa kullanılabilir
  closing: { pointerEvents: 'none' },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.five,
    paddingBottom: 40,
  },
  reporter: { width: SIZE, height: SIZE, marginBottom: 28 },
  layer: { position: 'absolute', top: 0, left: 0, width: SIZE, height: SIZE },
  // Kutu, dönme noktasının iki katıdır: nokta kutunun ortasına düşer
  hat: { position: 'absolute', top: 0, left: 0, width: 2 * HAT_PIVOT.x, height: 2 * HAT_PIVOT.y },
  eye: { position: 'absolute', top: EYE_Y - EYE / 2, width: EYE, height: EYE, borderRadius: EYE / 2 },
  words: { alignItems: 'center', gap: 10 },
  title: { textAlign: 'center' },
  subtitle: { fontSize: 17, lineHeight: 25, textAlign: 'center', maxWidth: 290 },
  line: { position: 'absolute', alignSelf: 'center', width: LINE, height: 2, overflow: 'hidden' },
  lineTrack: { ...StyleSheet.absoluteFill, opacity: 0.25 },
  linePart: { width: LINE, height: 2 },
});
