import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { CancelButton } from '@/components/ui/text-button';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { NAME_MAX_LENGTH, validateDisplayName } from '@/lib/profile-rules';
import { useAuth } from '@/providers/auth-provider';

/** Profil'den alttan açılan ad düzenleme sayfası. Başarıda kapanır, hatada açık kalır. */
export default function AdDuzenleScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { profile, updateProfile } = useAuth();
  const [text, setText] = useState(profile?.display_name ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Kayıt bitince yalnızca sayfa hâlâ açıksa kapatılır (yoksa alttaki ekran kapanırdı)
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  function close() {
    if (router.canGoBack()) router.back();
  }

  async function save() {
    if (saving) return;
    const check = validateDisplayName(text);
    if (!check.ok) {
      setError(check.message);
      return;
    }
    if (check.name === profile?.display_name) {
      close();
      return;
    }
    setError(null);
    setSaving(true);
    const result = await updateProfile({ display_name: check.name });
    if (!mountedRef.current) return;
    setSaving(false);
    if (result.error) setError('Adın kaydedilemedi. İnternet bağlantını kontrol edip tekrar dene.');
    else close();
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerLeft: () => (
            <CancelButton onPress={close} />
          ),
        }}
      />
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic">
        <TextField
          label="Ad"
          value={text}
          onChangeText={(value) => {
            setText(value);
            setError(null);
          }}
          maxLength={NAME_MAX_LENGTH}
          autoCapitalize="words"
          autoComplete="given-name"
          textContentType="givenName"
          autoFocus
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={save}
          editable={!saving}
        />
        {error ? (
          <ThemedText type="small" themeColor="danger">
            {error}
          </ThemedText>
        ) : null}
        <Button title="Kaydet" onPress={save} loading={saving} disabled={!text.trim()} />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four, gap: 20 },
});
