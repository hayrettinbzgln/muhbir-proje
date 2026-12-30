import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/hooks/use-theme';

type ToggleProps = {
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel: string;
  disabled?: boolean;
};

/** Köşeli aç/kapa anahtarı (ayar satırları için). Listelerdeki bildirim tuşu bu değil, BellButton'dır. */
export function Toggle({ value, onValueChange, accessibilityLabel, disabled = false }: ToggleProps) {
  const theme = useTheme();
  const target = value ? TRAVEL : 0;
  const offset = useSharedValue(target);

  useEffect(() => {
    // "Hareketi azalt" açıksa kare doğrudan yerine geçer
    offset.set(withTiming(target, { duration: 150, reduceMotion: ReduceMotion.System }));
  }, [offset, target]);

  const knobPosition = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={({ pressed }) => [styles.touch, pressed && styles.pressed, disabled && styles.disabled]}>
      <View
        style={[
          styles.track,
          value ? { backgroundColor: theme.accentFill, borderColor: theme.accentFill } : { borderColor: theme.textSecondary },
        ]}>
        <Animated.View
          style={[styles.knob, { backgroundColor: value ? theme.onAccent : theme.textSecondary }, knobPosition]}
        />
      </View>
    </Pressable>
  );
}

const WIDTH = 44;
const KNOB = 16;
/** Çerçeve (2) ve iç boşluk (2) */
const EDGE = 2;
const TRAVEL = WIDTH - KNOB - 4 * EDGE;

const styles = StyleSheet.create({
  touch: { width: WIDTH, height: 44, justifyContent: 'center' },
  track: { width: WIDTH, height: 24, borderWidth: EDGE, padding: EDGE },
  knob: { width: KNOB, height: KNOB },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.4 },
});
