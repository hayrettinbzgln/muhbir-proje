import { Pressable, StyleSheet } from 'react-native';

import { Icon } from '@/components/ui/icon';

type BellButtonProps = {
  /** Kelimenin ya da sitenin adı (ekran okuyucu için) */
  name: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
};

/** Listelerdeki bildirim tuşu: kapalıyken üstü çizili zil, açıkken içi yeşil dolu zil. Kutusu yok. */
export function BellButton({ name, on, onChange, disabled = false }: BellButtonProps) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={`${name} bildirimleri`}
      accessibilityState={{ checked: on, disabled }}
      disabled={disabled}
      onPress={() => onChange(!on)}
      style={({ pressed }) => [styles.touch, pressed && styles.pressed]}>
      <Icon name={on ? 'bell.fill' : 'bell.slash'} size={24} color={on ? 'accent' : 'text'} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  touch: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
