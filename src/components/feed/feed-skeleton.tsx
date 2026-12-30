import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { NewsRowFrame, newsRowStyles } from '@/components/feed/news-row';
import { useTheme } from '@/hooks/use-theme';

/** Bundan kısa süren yüklemede taslak hiç görünmez (bir an çıkıp kaybolması göz yorar) */
const DELAY_MS = 150;
/** Soluklaşıp geri gelmenin yarısı */
const PULSE_MS = 800;

type FeedSkeletonProps = {
  /** home: büyük haber, çift, tek satırlar · list: görselli satırlar · text: görselsiz satırlar (kelimeler, bildirimler) */
  layout: 'home' | 'list' | 'text';
  /** Başlıkların üstünde kategori satırı olacak (Karışık) */
  category?: boolean;
  label?: string;
};

/** İlk yüklemede haberlerin yerini tutan gri bloklar; ölçüleri NewsRow'unkilerdir, haberler gelince sayfa zıplamaz. */
export function FeedSkeleton({ layout, category = false, label = 'Haberler yükleniyor' }: FeedSkeletonProps) {
  const still = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const opacity = useSharedValue(1);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!visible || still) return;
    opacity.set(withRepeat(withTiming(0.5, { duration: PULSE_MS, easing: Easing.inOut(Easing.ease) }), -1, true));
    return () => cancelAnimation(opacity);
  }, [opacity, still, visible]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={!visible && styles.hidden}>
      <Animated.View aria-hidden style={pulse}>
        {layout === 'home' ? (
          <>
            <Row variant="big" category={category} first />
            <NewsRowFrame>
              <View style={styles.pair}>
                <Cell category={category} />
                <Cell category={category} />
              </View>
            </NewsRowFrame>
            <Row variant="row" category={category} />
            <Row variant="row" category={category} />
          </>
        ) : (
          [0, 1, 2, 3, 4].map((i) => <Row key={i} variant={layout === 'list' ? 'row' : 'text'} first={i === 0} />)
        )}
      </Animated.View>
    </View>
  );
}

function Block({ style }: { style: object }) {
  return <View style={[{ backgroundColor: useTheme().surface }, style]} />;
}

/** Bir yazı satırı: blok harf boyunda, kapladığı yer satır yüksekliğinde */
function Line({ height, width }: { height: number; width: `${number}%` }) {
  return (
    <View style={{ height, justifyContent: 'center' }}>
      <Block style={{ width, height: Math.round(height * 0.6) }} />
    </View>
  );
}

/** NewsRow'un başlık bölümü: varsa kategori satırı, altında başlık */
function Headline({ category, children }: { category: boolean; children: ReactNode }) {
  return (
    <View style={newsRowStyles.headline}>
      {category ? <Line height={18} width="30%" /> : null}
      <View>{children}</View>
    </View>
  );
}

function Meta() {
  return (
    <View style={newsRowStyles.meta}>
      <Block style={styles.logo} />
      <View style={newsRowStyles.metaText}>
        <Line height={18} width="60%" />
      </View>
    </View>
  );
}

type RowProps = { variant: 'big' | 'row' | 'text'; category?: boolean; first?: boolean };

function Row({ variant, category = false, first }: RowProps) {
  const line = variant === 'big' ? 30 : 23;
  return (
    <NewsRowFrame first={first}>
      <View style={newsRowStyles.press}>
        <View style={newsRowStyles.row}>
          <View style={newsRowStyles.texts}>
            <Headline category={category}>
              <Line height={line} width="100%" />
              <Line height={line} width="92%" />
              {variant === 'text' ? null : <Line height={line} width="55%" />}
            </Headline>
          </View>
          {variant === 'text' ? null : <Block style={variant === 'big' ? newsRowStyles.bigImage : newsRowStyles.image} />}
        </View>
        <Meta />
      </View>
    </NewsRowFrame>
  );
}

function Cell({ category }: { category: boolean }) {
  return (
    <View style={[newsRowStyles.cell, newsRowStyles.press]}>
      <Headline category={category}>
        <Line height={23} width="100%" />
        <Line height={23} width="90%" />
        <Line height={23} width="50%" />
      </Headline>
      <Meta />
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { opacity: 0 },
  // HomePair'deki çizgi ve iki yanındaki boşluk kadar
  pair: { flexDirection: 'row', gap: 32 },
  logo: { width: 28, height: 28 },
});
