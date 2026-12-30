import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { useTheme } from '@/hooks/use-theme';

/** Seçme kutusu: boşken +, seçiliyken yeşil dolu ✓. Dokunmayı saran satır ya da düğme yönetir. */
export function MarkBox({ checked, pending = false }: { checked: boolean; pending?: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.box,
        checked ? { backgroundColor: theme.accentFill, borderColor: theme.accentFill } : { borderColor: theme.text },
      ]}>
      {pending ? (
        <ActivityIndicator size="small" color={checked ? theme.onAccent : theme.text} />
      ) : (
        <Icon name={checked ? 'checkmark' : 'plus'} color={checked ? 'onAccent' : 'text'} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: 48, height: 48, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
