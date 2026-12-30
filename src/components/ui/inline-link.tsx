import { ThemedText } from '@/components/themed-text';

type InlineLinkProps = { title: string; onPress: () => void };

/** Cümlenin içindeki bağlantı: kalın yeşil yazı, boyu cümleyle aynı (14). */
export function InlineLink({ title, onPress }: InlineLinkProps) {
  return (
    <ThemedText type="smallBold" themeColor="accent" accessibilityRole="link" onPress={onPress}>
      {title}
    </ThemedText>
  );
}
