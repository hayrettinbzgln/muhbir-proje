import { useWindowDimensions } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { screenTitleSize } from '@/lib/title-size';

/** Ekranın büyük adı (Takip, Profil…). Uzun ad kesilmez, sığana kadar küçülür. reserved: yanındaki düğmenin yeri. */
export function ScreenTitle({ title, reserved = 0 }: { title: string; reserved?: number }) {
  const { width } = useWindowDimensions();
  return (
    <ThemedText
      type="display"
      accessibilityRole="header"
      // Zaten büyük; telefonun yazı ayarıyla büyürse uzun başlıklar diğerlerinden küçük kalırdı
      allowFontScaling={false}
      style={[{ flexShrink: 1 }, screenTitleSize(title, width - 2 * Spacing.four - reserved)]}>
      {title}
    </ThemedText>
  );
}
