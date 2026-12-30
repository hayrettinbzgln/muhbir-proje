import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import type { ThemeColor } from '@/constants/theme';

type TextButtonProps = {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  /** true: altı çizili */
  underline?: boolean;
  themeColor?: ThemeColor;
  expanded?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Kutusuz düğme: kalın yeşil yazı, 44 yüksek dokunma alanı. */
export function TextButton({ title, onPress, disabled, underline, themeColor, expanded, style }: TextButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, expanded }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.dimmed, style]}>
      <ThemedText type="link" themeColor={disabled ? 'textSecondary' : themeColor} style={underline && styles.underline}>
        {title}
      </ThemedText>
    </Pressable>
  );
}

/** Alttan açılan sayfaların başlığındaki "Vazgeç" */
export function CancelButton({ onPress, disabled }: Pick<TextButtonProps, 'onPress' | 'disabled'>) {
  return <TextButton title="Vazgeç" onPress={onPress} disabled={disabled} style={styles.inHeader} />;
}

const styles = StyleSheet.create({
  button: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  inHeader: { alignSelf: 'center' },
  underline: { textDecorationLine: 'underline' },
  dimmed: { opacity: 0.6 },
});
