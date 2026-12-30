import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

type ButtonProps = {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  /** primary: yeşil dolu · secondary: çerçeveli · danger: geri alınamayan iş */
  variant?: 'primary' | 'secondary' | 'danger';
};

export function Button({ title, onPress, loading = false, disabled = false, variant = 'primary' }: ButtonProps) {
  const theme = useTheme();
  const inactive = disabled || loading;
  const [fill, border, label] = (
    {
      primary: ['accentFill', 'accentFill', 'onAccent'],
      secondary: ['background', 'text', 'text'],
      danger: ['danger', 'danger', 'background'],
    } as const
  )[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: theme[fill], borderColor: theme[border] },
        (pressed || inactive) && styles.dimmed,
      ]}>
      {loading ? (
        <ActivityIndicator color={theme[label]} />
      ) : (
        <ThemedText type="bold" themeColor={label} style={styles.title}>
          {title}
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  dimmed: { opacity: 0.6 },
  title: { textAlign: 'center' },
});
