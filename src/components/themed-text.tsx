import { StyleSheet, Text, type TextProps } from 'react-native';

import { font } from '@/constants/fonts';
import type { ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Yazı biçimleri. Başlıklar Newsreader, geri kalan her şey Roboto.
 * display: ekran adı · heading: büyük haber başlığı · name: kelime, site ve bölüm adı · number: özet değeri
 * default / medium / bold: 16 · small / smallBold: 14 · meta: 13 (kaynak, zaman, etiket) · link: yeşil, kalın 16
 */
export type TextType =
  | 'display'
  | 'heading'
  | 'name'
  | 'number'
  | 'default'
  | 'medium'
  | 'bold'
  | 'small'
  | 'smallBold'
  | 'meta'
  | 'link';

export type ThemedTextProps = TextProps & { type?: TextType; themeColor?: ThemeColor };

const KINDS = {
  display: 'serif',
  heading: 'serif',
  name: 'serif',
  number: 'serif',
  default: 'regular',
  medium: 'medium',
  bold: 'bold',
  small: 'regular',
  smallBold: 'bold',
  meta: 'regular',
  link: 'bold',
} as const;

// Telefonun büyük yazı ayarı: küçük yazılar iki katına kadar büyür, zaten büyük olanlar daha az
const MAX_SCALE: Partial<Record<TextType, number>> = { display: 1.2, heading: 1.4, name: 1.5, number: 1.3 };

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const color = theme[themeColor ?? (type === 'link' ? 'accent' : 'text')];

  return (
    <Text
      maxFontSizeMultiplier={MAX_SCALE[type] ?? 2}
      style={[{ color }, font(KINDS[type]), styles[type], style]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  // Satır aralığı dar: büyük harflerin üstündeki işaretler (İ, Ş, Ğ) kesilmesin diye üstte iç boşluk
  display: { fontSize: 58, lineHeight: 54, letterSpacing: -1.8, paddingTop: 8, marginTop: -8 },
  heading: { fontSize: 27, lineHeight: 30, letterSpacing: -0.5 },
  name: { fontSize: 24, lineHeight: 27, letterSpacing: -0.3 },
  number: { fontSize: 25, lineHeight: 28, fontVariant: ['lining-nums'] },
  default: { fontSize: 16, lineHeight: 22 },
  medium: { fontSize: 16, lineHeight: 22 },
  bold: { fontSize: 16, lineHeight: 22 },
  small: { fontSize: 14, lineHeight: 20 },
  smallBold: { fontSize: 14, lineHeight: 20 },
  meta: { fontSize: 13, lineHeight: 18 },
  link: { fontSize: 16, lineHeight: 22 },
});
