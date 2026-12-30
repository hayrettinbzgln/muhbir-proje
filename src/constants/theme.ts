export { Colors, LogoColors, ProviderColors, SCRIM, SHEET_SCRIM, TAB_BAR_SHADOW, WelcomeColors, type ThemeColor } from './colors';

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Yüzen alt menü ölçüleri */
export const TabBar = { height: 68, side: 16, radius: 34 } as const;

/** Büyük ekran başlığının üstündeki boşluk (güvenli alanın altından) */
export const TITLE_TOP = 36;

export const MaxContentWidth = 800;
