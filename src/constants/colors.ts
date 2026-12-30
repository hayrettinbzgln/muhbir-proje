/**
 * Renk paleti: kağıt zemin, mürekkep yazı, tek vurgu rengi yeşil.
 * Bileşenlerde elle renk yazılmaz; hepsi buradan gelir. Saf modül: kontrastlar colors.test.ts'te denenir.
 */
export const Colors = {
  light: {
    background: '#FBFAF7',
    text: '#14150F',
    textSecondary: '#575A52',
    /** İnce ayırma çizgisi */
    line: '#D9D5CB',
    /** Gömük yüzey: görsel yeri, basılı satır */
    surface: '#ECE8E1',
    /** Yeşil yazı, simge ve çizgi */
    accent: '#1E5B4F',
    /** Yeşil dolgu: düğme, kutu, anahtar, seçili çip */
    accentFill: '#1E5B4F',
    /** Yeşil dolgunun üstündeki yazı ve simge */
    onAccent: '#FFFFFF',
    /** Hata ve azalış */
    danger: '#B3261E',
    /** Başarı ve artış: `accent` ile aynı (uygulamada tek yeşil vardır) */
    positive: '#1E5B4F',
  },
  dark: {
    background: '#131411',
    text: '#F3F0E8',
    textSecondary: '#A9ADA3',
    line: '#33362F',
    surface: '#23251F',
    accent: '#4DB39B',
    accentFill: '#2B7A69',
    onAccent: '#FFFFFF',
    danger: '#F2A29A',
    positive: '#4DB39B',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** Girişten sonraki karşılama: yeşil zemin; yazı, çizgi ve muhabir iki temada da kağıt rengi */
export const WelcomeColors = {
  light: { background: '#1E5B4F', text: '#FBFAF7' },
  dark: { background: '#0F2F29', text: '#FBFAF7' },
} as const;

/** Site simgesi kutusu iki temada da beyazdır (simgeler beyaz zemine göre çizilmiş). */
export const LogoColors = { background: '#FFFFFF', text: '#14150F' } as const;

/** Apple ve Google düğmesi, iki temada da aynı: zemin, çerçeve ve yazı renkleri marka kurallarından, değiştirilmez */
export const ProviderColors = {
  background: '#FFFFFF',
  border: '#747775',
  apple: '#000000',
  google: '#1F1F1F',
} as const;

/** Görselin üstünde durum çubuğu okunsun diye üstteki hafif karartma */
export const SCRIM = ['rgba(0, 0, 0, 0.55)', 'rgba(0, 0, 0, 0)'] as const;

/** Alttan açılan menünün arkasındaki karartma */
export const SHEET_SCRIM = 'rgba(0, 0, 0, 0.45)';

/** Yüzen alt menünün gölgesi */
export const TAB_BAR_SHADOW = '0px 10px 28px rgba(20, 21, 15, 0.16)';
