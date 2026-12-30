import { Image } from 'expo-image';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type ComponentProps, type RefObject } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { FIELD_FONT_SIZE, FIELD_MAX_SCALE, TextField } from '@/components/ui/text-field';
import { font } from '@/constants/fonts';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useScreenVisible } from '@/hooks/use-screen-visible';
import { useTheme } from '@/hooks/use-theme';
import { cursorAfterEdit, eyeOffsetX, gazeRatio, headAngle, textBeforeCursor } from '@/lib/reporter-gaze';

const HEADS = {
  light: require('@/assets/images/muhabir/bas-acik.svg'),
  dark: require('@/assets/images/muhabir/bas-koyu.svg'),
};
const HANDS = {
  light: require('@/assets/images/muhabir/eller-acik.svg'),
  dark: require('@/assets/images/muhabir/eller-koyu.svg'),
};

const WIDTH = 140;
const HEIGHT = 106.4;
/** Çizimin bu yüksekliği çizginin üst kenarıdır; aşağısına yalnızca parmaklar taşar */
const LINE_Y = 85;
const RIGHT = -6;
/** Başlığın yanında muhabire ayrılan genişlik */
export const REPORTER_SPACE = WIDTH + RIGHT;
/** Baş yükselir ve sallanırken üstten ve yandan kesilmesin */
const PAD_TOP = 30;
const PAD_SIDE = 20;

const HIDDEN_Y = 21.7;
const LOOKING_Y = -4.2;
const EYE = 11.2;
const EYE_Y = 75.6;
const EYE_DROP = 0.7;

const EASE = Easing.bezier(0.2, 0.8, 0.3, 1);
const RISE = { duration: 500, easing: EASE, reduceMotion: ReduceMotion.System };
const SINK = { duration: 340, easing: EASE, reduceMotion: ReduceMotion.System };
const GAZE = { duration: 160, easing: Easing.out(Easing.ease), reduceMotion: ReduceMotion.System };
const HANDS_IN = { duration: 200, easing: EASE, reduceMotion: ReduceMotion.System };
const HANDS_OUT = { duration: 160, easing: Easing.inOut(Easing.ease), reduceMotion: ReduceMotion.System };
const FADE = { duration: 50, reduceMotion: ReduceMotion.System };

const REPEAT_MS = 4200;
/** Bir alandan öbürüne geçerken blur ile focus arasında beklenen süre */
const LEAVE_MS = 80;

/** idle: boşta, şapkası arada kalkar · look: yazıyı izler · secret: şifre yazılıyor, kıpırdamaz */
type Pose = 'idle' | 'look' | 'secret';

export type ReporterHandle = {
  /** Yazı alanı seçili: imlece kadar olan yazıyı izler */
  look: (textToCursor: string, fieldWidth: number) => void;
  /** Şifre alanı seçildi. Bilerek hiçbir değer almaz: şifreyle ilgili başka bilgi buraya gelmez. */
  hide: () => void;
  leave: () => void;
  /** Hata */
  shake: () => void;
};

/** Çizginin arkasından bakan muhabir. Süstür: okunmaz, dokunulmaz. Değerleri ref ile alır, form yeniden çizilmez. */
export function PeekingReporter({ ref }: { ref: RefObject<ReporterHandle | null> }) {
  const theme = useTheme();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const still = useReducedMotion();
  const visible = useScreenVisible();
  const [pose, setPose] = useState<Pose>('idle');
  const [ruler, setRuler] = useState('');
  const poseRef = useRef<Pose>('idle');
  const measured = useRef(0);
  const field = useRef(0);
  const leaving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const headY = useSharedValue(HIDDEN_Y);
  const angle = useSharedValue(0);
  const eyeX = useSharedValue(0);
  const eyeY = useSharedValue(0);
  const lid = useSharedValue(1);
  const hop = useSharedValue(0);
  const sway = useSharedValue(0);
  const grip = useSharedValue(0);
  const handsOpacity = useSharedValue(0);

  const aim = useCallback(
    (ratio: number) => {
      angle.set(withTiming(headAngle(ratio), RISE));
      eyeX.set(withTiming(eyeOffsetX(ratio), GAZE));
    },
    [angle, eyeX],
  );

  const changePose = useCallback(
    (next: Pose) => {
      clearTimeout(leaving.current);
      const before = poseRef.current;
      poseRef.current = next;
      setPose(next);
      if (next === 'look' && before !== 'look') {
        headY.set(withTiming(LOOKING_Y, RISE));
        eyeY.set(withTiming(EYE_DROP, GAZE));
        grip.set(withDelay(100, withTiming(1, HANDS_IN), ReduceMotion.System));
        handsOpacity.set(withDelay(100, withTiming(1, FADE), ReduceMotion.System));
      } else if (next !== 'look' && before === 'look') {
        headY.set(withTiming(HIDDEN_Y, SINK));
        angle.set(withTiming(0, SINK));
        eyeX.set(withTiming(0, GAZE));
        eyeY.set(withTiming(0, GAZE));
        grip.set(withTiming(0, HANDS_OUT));
        handsOpacity.set(withDelay(120, withTiming(0, FADE), ReduceMotion.System));
      }
    },
    [angle, eyeX, eyeY, grip, handsOpacity, headY],
  );

  useImperativeHandle(
    ref,
    () => ({
      look(text, fieldWidth) {
        field.current = fieldWidth;
        if (text === '') measured.current = 0;
        setRuler(text);
        changePose('look');
        // Yazının yeni genişliği gelince (onLayout) yeniden nişan alınır
        aim(gazeRatio(measured.current, fieldWidth));
      },
      hide() {
        setRuler('');
        changePose('secret');
      },
      leave() {
        clearTimeout(leaving.current);
        leaving.current = setTimeout(() => changePose('idle'), LEAVE_MS);
      },
      shake() {
        if (still) return;
        const step = { duration: 380 / 3, easing: Easing.linear };
        sway.set(withSequence(withTiming(-5, step), withTiming(4, step), withTiming(0, step)));
      },
    }),
    [aim, changePose, still, sway],
  );

  useEffect(() => () => clearTimeout(leaving.current), []);

  // Boşta şapka kalkar, bakarken göz kırpar; şifrede ve ekran arkadayken ikisi de durur
  useEffect(() => {
    if (still || !visible || pose === 'secret') return;
    const timer = setInterval(() => {
      if (pose === 'look') {
        lid.set(withSequence(withTiming(0.1, { duration: 90 }), withTiming(1, { duration: 90 })));
      } else {
        const half = { duration: 350, easing: Easing.inOut(Easing.ease) };
        hop.set(withSequence(withTiming(-3.5, half), withTiming(0, half)));
      }
    }, REPEAT_MS);
    return () => {
      clearInterval(timer);
      hop.set(withTiming(0, { duration: 100 }));
      lid.set(withTiming(1, { duration: 90 }));
    };
  }, [hop, lid, pose, still, visible]);

  const headStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: sway.get() },
      { translateY: headY.get() + hop.get() },
      { rotate: `${angle.get()}deg` },
    ],
  }));
  const eyesStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: eyeX.get() }, { translateY: eyeY.get() }, { scaleY: lid.get() }],
  }));
  const handsStyle = useAnimatedStyle(() => ({
    opacity: handsOpacity.get(),
    transform: [{ scaleY: grip.get() }],
  }));

  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.reporter}>
      <View style={styles.curtain}>
        <Animated.View style={[styles.head, headStyle]}>
          <Image source={HEADS[scheme]} accessible={false} style={styles.drawing} />
          <Animated.View style={[styles.eyes, eyesStyle]}>
            <View style={[styles.eye, { left: 58.8 - EYE / 2, backgroundColor: theme.background }]} />
            <View style={[styles.eye, { left: 81.2 - EYE / 2, backgroundColor: theme.background }]} />
          </Animated.View>
        </Animated.View>
      </View>
      <Animated.View style={[styles.hands, handsStyle]}>
        <Image source={HANDS[scheme]} accessible={false} style={styles.drawing} />
      </Animated.View>
      {/* Cetvel: alandaki yazının imlece kadarki genişliği */}
      <View style={styles.rulerBox}>
        <View style={styles.rulerLine}>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={FIELD_MAX_SCALE}
            onLayout={(event) => {
              measured.current = event.nativeEvent.layout.width;
              if (poseRef.current === 'look') aim(gazeRatio(measured.current, field.current));
            }}
            style={[styles.ruler, font('regular')]}>
            {ruler}
          </Text>
        </View>
      </View>
    </View>
  );
}

type WatchedFieldProps = Omit<
  ComponentProps<typeof TextField>,
  'onFocus' | 'onBlur' | 'onLayout' | 'onSelectionChange' | 'secureTextEntry'
> & {
  value: string;
  onChangeText: (text: string) => void;
  reporter: RefObject<ReporterHandle | null>;
};

/** Muhabirin izlediği yazı alanı (ad, e-posta). Şifre alanında KULLANILMAZ: orada yalnızca `hide` ve `leave` çağrılır. */
export function WatchedField({ reporter, value, onChangeText, ...rest }: WatchedFieldProps) {
  const width = useRef(0);
  const text = useRef(value);
  const cursor = useRef(value.length);
  const focused = useRef(false);

  function look() {
    if (focused.current) reporter.current?.look(textBeforeCursor(text.current, cursor.current), width.current);
  }

  return (
    <TextField
      {...rest}
      value={value}
      onLayout={(event) => {
        width.current = event.nativeEvent.layout.width;
      }}
      onFocus={() => {
        focused.current = true;
        look();
      }}
      onBlur={() => {
        focused.current = false;
        reporter.current?.leave();
      }}
      onChangeText={(next) => {
        cursor.current = cursorAfterEdit(text.current, next);
        text.current = next;
        onChangeText(next);
        look();
      }}
      onSelectionChange={(event) => {
        cursor.current = event.nativeEvent.selection.end;
        look();
      }}
    />
  );
}

const styles = StyleSheet.create({
  reporter: {
    position: 'absolute',
    right: RIGHT,
    // Çizginin içinde durur: çizimin LINE_Y yüksekliği çizginin üst kenarına oturur
    top: -LINE_Y,
    width: WIDTH,
    height: HEIGHT,
    pointerEvents: 'none',
  },
  curtain: {
    position: 'absolute',
    top: -PAD_TOP,
    left: -PAD_SIDE,
    width: WIDTH + 2 * PAD_SIDE,
    height: LINE_Y + PAD_TOP,
    overflow: 'hidden',
  },
  drawing: { width: WIDTH, height: HEIGHT },
  // Kutular dönme ve ölçekleme noktasının iki katı yüksektir: nokta kutunun ortasına düşer (70; 85,4 · 77 · 75,6)
  head: { position: 'absolute', top: PAD_TOP, left: PAD_SIDE, width: WIDTH, height: 2 * 85.4 },
  hands: { position: 'absolute', top: 0, left: 0, width: WIDTH, height: 2 * 77 },
  eyes: { position: 'absolute', top: 0, left: 0, width: WIDTH, height: 2 * EYE_Y },
  eye: { position: 'absolute', top: EYE_Y - EYE / 2, width: EYE, height: EYE, borderRadius: EYE / 2 },
  rulerBox: { position: 'absolute', width: 0, height: 0, overflow: 'hidden', opacity: 0 },
  // Geniş satır: yazı alt satıra geçmeden ölçülür
  rulerLine: { position: 'absolute', width: 5000, alignItems: 'flex-start' },
  ruler: { fontSize: FIELD_FONT_SIZE },
});
