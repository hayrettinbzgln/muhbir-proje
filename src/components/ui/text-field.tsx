import type { ComponentProps } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { font } from '@/constants/fonts';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

type TextFieldProps = ComponentProps<typeof TextInput> & { label: string };

/** Muhabirin cetveli de aynı yazıyla ölçer */
export const FIELD_FONT_SIZE = 18;
export const FIELD_MAX_SCALE = 1.6;

/** Yazı alanı: üstte küçük etiket, altta kalın çizgi; kutu yok. */
export function TextField({ label, style, ...rest }: TextFieldProps) {
  const theme = useTheme();
  const scheme = useColorScheme();

  return (
    <View style={[styles.wrapper, { borderBottomColor: theme.text }]}>
      <ThemedText type="meta" themeColor="textSecondary">
        {label}
      </ThemedText>
      <TextInput
        accessibilityLabel={label}
        keyboardAppearance={scheme === 'dark' ? 'dark' : 'light'}
        placeholderTextColor={theme.textSecondary}
        selectionColor={theme.accent}
        maxFontSizeMultiplier={FIELD_MAX_SCALE}
        style={[styles.input, font('regular'), { color: theme.text }, style]}
        {...rest}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { borderBottomWidth: 2, paddingBottom: 2 },
  input: { minHeight: 44, fontSize: FIELD_FONT_SIZE, paddingVertical: 6, paddingHorizontal: 0 },
});
