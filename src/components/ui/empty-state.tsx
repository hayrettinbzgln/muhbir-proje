import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { ReporterPose, type PoseName } from '@/components/ui/reporter-pose';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type EmptyStateProps = {
  pose: PoseName;
  title: string;
  text: string;
  button?: { title: string; onPress: () => void };
};

/** Boş ekran: başlığın altında çizgi, solda muhabir, kısa başlık, açıklama ve varsa düğme. */
export function EmptyState({ pose, title, text, button }: EmptyStateProps) {
  const theme = useTheme();
  return (
    <View style={styles.side}>
      <View style={[styles.wrap, { borderTopColor: theme.line }]}>
        <ReporterPose pose={pose} />
        <ThemedText type="name" accessibilityRole="header" style={styles.title}>
          {title}
        </ThemedText>
        <ThemedText themeColor="textSecondary">{text}</ThemedText>
        {button ? (
          <View style={styles.button}>
            <Button title={button.title} onPress={button.onPress} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  side: { paddingHorizontal: Spacing.four },
  wrap: { marginTop: 18, paddingTop: 28, borderTopWidth: 1, alignItems: 'flex-start' },
  title: { fontSize: 26, lineHeight: 30, marginTop: Spacing.three, marginBottom: Spacing.two },
  button: { marginTop: 20 },
});
