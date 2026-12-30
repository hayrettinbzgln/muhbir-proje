import { ThemedText } from '@/components/themed-text';
import { changeInfo } from '@/lib/home-rules';

const MARKS = { up: '▲', down: '▼', flat: '–' } as const;
const COLORS = { up: 'positive', down: 'danger', flat: 'textSecondary' } as const;

/** Günlük değişim: ok ve istenirse yüzde. Yön yalnızca renkle değil okla da anlatılır. Bilinmiyorsa çizilmez. */
export function ChangeText({ value, showPercent = false }: { value: number | null; showPercent?: boolean }) {
  const change = changeInfo(value);
  if (!change) return null;
  return (
    <ThemedText type="meta" themeColor={COLORS[change.direction]} accessibilityLabel={change.spoken}>
      {showPercent ? `${MARKS[change.direction]} ${change.text}` : MARKS[change.direction]}
    </ThemedText>
  );
}
