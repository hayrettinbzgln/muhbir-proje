import { Newsreader_600SemiBold } from '@expo-google-fonts/newsreader/600SemiBold';
import { Roboto_400Regular } from '@expo-google-fonts/roboto/400Regular';
import { Roboto_500Medium } from '@expo-google-fonts/roboto/500Medium';
import { Roboto_700Bold } from '@expo-google-fonts/roboto/700Bold';
import type { TextStyle } from 'react-native';

/** Kök düzenin yüklediği yazı tipleri. Yalnızca kullanılan dört kalınlık pakete girer. */
export const FONT_ASSETS = { Newsreader_600SemiBold, Roboto_400Regular, Roboto_500Medium, Roboto_700Bold };

type FontKind = 'serif' | 'regular' | 'medium' | 'bold';

const FAMILIES = {
  serif: 'Newsreader_600SemiBold',
  regular: 'Roboto_400Regular',
  medium: 'Roboto_500Medium',
  bold: 'Roboto_700Bold',
} as const satisfies Record<FontKind, keyof typeof FONT_ASSETS>;

// Yazı tipleri yüklenemezse sistem yazısı, kalınlığıyla
const FALLBACK = { serif: '600', regular: '400', medium: '500', bold: '700' } as const;

let available = true;

/** Yazı tipleri yüklenemediyse kök düzen, ilk ekran çizilmeden önce çağırır. */
export function fallBackToSystemFonts(): void {
  available = false;
}

/** Yazı tipi stili. Her kalınlık ayrı ailedir; özel yazı tipiyle birlikte fontWeight verilmez. */
export function font(kind: FontKind): Pick<TextStyle, 'fontFamily' | 'fontWeight'> {
  return available ? { fontFamily: FAMILIES[kind] } : { fontWeight: FALLBACK[kind] };
}
