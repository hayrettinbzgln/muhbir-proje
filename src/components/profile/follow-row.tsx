import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { BellButton } from '@/components/ui/bell-button';
import { Icon } from '@/components/ui/icon';
import { ArticleLogo } from '@/components/ui/source-logo';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type FollowRowProps = {
  name: string;
  /** Yalnızca sitede: simgesi için adresi */
  siteUrl?: string;
  /** Kırmızı uyarı (ör. siteden haber alınamıyor) */
  warning?: string | null;
  notify: boolean;
  onToggleNotify: (value: boolean) => void;
  removeLabel: string;
  onRemove: () => void;
  /** Silme sürüyor */
  removing: boolean;
  error: string | null;
  /** Verilirse ada dokununca açılır */
  onOpen?: () => void;
};

/** Kelimeler ve Siteler listesinin satırı: ad ve bildirim durumu, sağda zil ve silme düğmesi. */
export function FollowRow(props: FollowRowProps) {
  const { name, siteUrl, warning, notify, removing, error, onOpen } = props;
  const theme = useTheme();

  const label = (
    <>
      {siteUrl ? <ArticleLogo name={name} url={siteUrl} size={36} /> : null}
      <View style={styles.texts}>
        <ThemedText type="name" style={styles.nameText}>
          {name}
        </ThemedText>
        <ThemedText type="meta" themeColor="textSecondary">
          {notify ? 'Bildirim açık' : 'Bildirim kapalı'}
        </ThemedText>
        {[warning, error].map((message, index) =>
          message ? (
            <ThemedText key={index} type="small" themeColor="danger">
              {message}
            </ThemedText>
          ) : null,
        )}
      </View>
    </>
  );

  return (
    <View style={[styles.row, { borderTopColor: theme.line }, removing && styles.removing]}>
      {onOpen ? (
        <Pressable
          accessibilityRole="button"
          accessibilityHint="Bu sitenin haberlerini açar"
          disabled={removing}
          onPress={onOpen}
          style={({ pressed }) => [styles.label, pressed && styles.pressed]}>
          {label}
        </Pressable>
      ) : (
        <View style={styles.label}>{label}</View>
      )}
      <BellButton name={name} on={notify} onChange={props.onToggleNotify} disabled={removing} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.removeLabel}
        accessibilityState={{ disabled: removing }}
        disabled={removing}
        onPress={props.onRemove}
        style={({ pressed }) => [styles.remove, pressed && styles.pressed]}>
        <Icon name="trash" size={20} color="textSecondary" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 76,
    borderTopWidth: 1,
    paddingVertical: Spacing.two,
  },
  label: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  // Uzun ad alt satıra iner, tuşlar yerinde kalır
  texts: { flex: 1, gap: 2 },
  nameText: { fontSize: 20, lineHeight: 24 },
  remove: { width: 44, height: 44, marginRight: -12, alignItems: 'center', justifyContent: 'center' },
  removing: { opacity: 0.4 },
  pressed: { opacity: 0.6 },
});
