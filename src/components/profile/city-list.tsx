import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { ensureCities, useCities } from '@/hooks/use-cities';
import { useTheme } from '@/hooks/use-theme';
import { searchCities, type City } from '@/lib/profile-rules';

type CityListProps = {
  selectedId: number | null;
  onSelect: (city: City) => void;
  /** Kaydı süren şehir: satırında gösterge döner */
  savingId?: number | null;
  /** Kayıt sürerken başka şehir seçilemez */
  disabled?: boolean;
  /** Ekran klavyeye göre kendisi küçülmüyorsa: listenin sonu klavyenin altında kalmaz */
  avoidKeyboard?: boolean;
};

/** Aranabilir şehir listesi. Onboarding ve Profil aynısını kullanır; bulunduğu alanı doldurur. */
export function CityList({
  selectedId,
  onSelect,
  savingId = null,
  disabled = false,
  avoidKeyboard = false,
}: CityListProps) {
  const theme = useTheme();
  const { cities, error } = useCities();
  const [query, setQuery] = useState('');

  if (!cities) {
    return (
      <View style={styles.center}>
        {error ? (
          <>
            <ThemedText themeColor="textSecondary">Şehirler yüklenemedi.</ThemedText>
            <Button title="Tekrar dene" onPress={ensureCities} />
          </>
        ) : (
          <ActivityIndicator color={theme.textSecondary} />
        )}
      </View>
    );
  }

  const selectedName = cities.find((city) => city.id === selectedId)?.name;

  return (
    <View style={styles.fill}>
      <TextField
        label="Şehir ara"
        placeholder="Örneğin: Bursa"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="done"
      />
      {/* Uzun listede seçili satır görünmeyebilir */}
      {selectedName ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.selected}>
          Seçili: {selectedName}
        </ThemedText>
      ) : null}
      <FlatList
        style={styles.fill}
        data={searchCities(cities, query)}
        keyExtractor={(city) => String(city.id)}
        // Klavye açıkken şehir ilk dokunuşta seçilir
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets={avoidKeyboard}
        ListEmptyComponent={
          <ThemedText themeColor="textSecondary" style={styles.empty}>
            Şehir bulunamadı.
          </ThemedText>
        }
        renderItem={({ item }) => {
          const selected = item.id === selectedId;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected, disabled, busy: item.id === savingId }}
              disabled={disabled}
              onPress={() => onSelect(item)}
              style={({ pressed }) => [
                styles.row,
                { borderBottomColor: theme.line },
                pressed && styles.pressed,
              ]}>
              <ThemedText style={styles.name}>{item.name}</ThemedText>
              {item.id === savingId ? (
                <ActivityIndicator size="small" color={theme.textSecondary} />
              ) : selected ? (
                <Icon name="checkmark" size={18} color="accent" />
              ) : null}
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.three },
  selected: { paddingTop: Spacing.two },
  empty: { paddingVertical: Spacing.four, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 54,
    borderBottomWidth: 1,
  },
  name: { flex: 1, fontSize: 17, lineHeight: 23 },
  pressed: { opacity: 0.6 },
});
