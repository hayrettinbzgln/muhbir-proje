import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ProviderColors } from '@/constants/theme';
import { PROVIDER_NAMES, type SocialProvider } from '@/lib/sign-in-methods';

const HEIGHT = 38;
/** Görünen boy 38, dokunma alanı 44 */
const HIT_SLOP = { top: 3, bottom: 3 };
/** Apple'ın kuralı: yazı, düğme yüksekliğinin %43'ü. Google aynı boyda: Apple ondan küçük olamaz. */
const FONT_SIZE = 16;
// Üst sınır: daha fazlasında yazı logoya fazla yaklaşır
const MAX_SCALE = 1.3;
/** Apple'ın logo dosyası 31 × 44; boşluğu dosyanın içindedir, kırpılmaz. Google'ın G'si aynı kutunun ortasında durur. */
const LOGO_RATIO = 31 / 44;
const G_SIZE = 17;

/** Telefonun yazı ayarıyla düğme, yazı ve logo aynı oranda büyür. */
export function useProviderButtonScale(): number {
  return Math.min(Math.max(useWindowDimensions().fontScale, 1), MAX_SCALE);
}

export function useProviderButtonHeight(): number {
  return Math.round(HEIGHT * useProviderButtonScale());
}

type ProviderButtonProps = { provider: SocialProvider; onPress: () => void; busy: boolean; disabled: boolean };

/** Apple ve Google düğmesi: iki temada da beyaz zemin, ince çerçeve. Renkler ve logolar marka kurallarından gelir. */
export function ProviderButton({ provider, onPress, busy, disabled }: ProviderButtonProps) {
  const scale = useProviderButtonScale();
  const height = useProviderButtonHeight();
  const inactive = busy || disabled;
  const title = `${PROVIDER_NAMES[provider]} ile devam et`;
  const color = ProviderColors[provider];
  const logoWidth = LOGO_RATIO * height;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      hitSlop={HIT_SLOP}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { minHeight: height, paddingHorizontal: logoWidth + 12 },
        (pressed || (inactive && !busy)) && styles.dimmed,
      ]}>
      <View style={[styles.logoBox, { width: logoWidth }]}>
        {provider === 'apple' ? (
          <Image source={require('@/assets/images/apple-logo-black.svg')} style={{ width: logoWidth, height }} />
        ) : (
          <Image
            source={require('@/assets/images/google-g.svg')}
            style={{ width: G_SIZE * scale, height: G_SIZE * scale }}
          />
        )}
      </View>
      {busy ? (
        <ActivityIndicator size="small" color={color} />
      ) : (
        <ThemedText type="medium" maxFontSizeMultiplier={MAX_SCALE} style={[styles.title, { color }]}>
          {title}
        </ThemedText>
      )}
      {/* Çerçeve en üstte: Apple dosyasının beyaz zemini çizgiyi örtmesin */}
      <View style={styles.border} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: 'center', justifyContent: 'center', backgroundColor: ProviderColors.background },
  logoBox: { position: 'absolute', left: 8, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: FONT_SIZE, lineHeight: 20, textAlign: 'center' },
  border: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 1,
    borderColor: ProviderColors.border,
    pointerEvents: 'none',
  },
  dimmed: { opacity: 0.6 },
});
