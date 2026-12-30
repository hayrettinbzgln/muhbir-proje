import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ChangeText } from '@/components/home/change-text';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  changeInfo,
  formatNumber,
  formatTemperature,
  summaryNote,
  summaryRates,
  weatherInfo,
  type HomeHeader,
} from '@/lib/home-rules';

/** Manşetin altındaki özet: hava, dolar, euro, gram altın. Dokununca Piyasalar açılır. */
export function SummaryRow({ header, now }: { header: HomeHeader; now: number }) {
  const theme = useTheme();
  const router = useRouter();
  const { city, weather } = header;
  const rates = summaryRates(header.rates);
  const note = summaryNote(header, now);
  const hasWeather = city !== null && weather !== null;
  const hasValues = hasWeather || rates.length > 0;
  if (!hasValues && city !== null) return null;

  const label = [
    hasWeather
      ? `${city.name} ${formatTemperature(weather.temperature)}, ${weatherInfo(weather.code, weather.isDay).label}`
      : null,
    ...rates.map((r) => {
      const change = changeInfo(r.changePct);
      return `${r.name} ${formatNumber(r.selling, 2)} lira${change ? `, ${change.spoken}` : ''}`;
    }),
    note,
  ]
    .filter(Boolean)
    .join('. ');

  return (
    <View style={[styles.wrap, { borderTopColor: theme.text }]}>
      {city === null ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.navigate('/sehir-sec')}
          style={({ pressed }) => [styles.pickCity, pressed && styles.pressed]}>
          <Icon name="mappin.and.ellipse" size={18} color="accent" />
          <ThemedText type="link">Şehrini seç</ThemedText>
        </Pressable>
      ) : null}
      {hasValues ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint="Bütün kurları açar"
          onPress={() => router.navigate('/piyasalar')}
          style={({ pressed }) => [styles.box, pressed && styles.pressed]}>
          <View style={styles.items}>
            {hasWeather ? (
              <View style={styles.item}>
                <ThemedText type="number">{formatTemperature(weather.temperature)}</ThemedText>
                <ThemedText type="meta" themeColor="textSecondary">
                  {city.name}
                </ThemedText>
              </View>
            ) : null}
            {rates.map((rate) => (
              <View key={rate.code} style={styles.item}>
                <ThemedText type="number">{formatNumber(rate.selling, rate.selling >= 1000 ? 0 : 2)}</ThemedText>
                <View style={styles.label}>
                  <ThemedText type="meta" themeColor="textSecondary">
                    {rate.name}
                  </ThemedText>
                  <ChangeText value={rate.changePct} />
                </View>
              </View>
            ))}
          </View>
          {note ? (
            <ThemedText type="meta" themeColor="textSecondary">
              {note}
            </ThemedText>
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: Spacing.four, marginTop: 18, borderTopWidth: 2 },
  pickCity: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44, alignSelf: 'flex-start' },
  box: { paddingVertical: 14, gap: 10 },
  // Büyük yazıda sığmayan değer alt satıra iner
  items: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, rowGap: Spacing.two },
  item: { flexShrink: 1 },
  label: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  pressed: { opacity: 0.6 },
});
