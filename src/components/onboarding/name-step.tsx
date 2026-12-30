import { useState } from 'react';

import { StepFrame } from '@/components/onboarding/step-frame';
import { TextField } from '@/components/ui/text-field';
import { NAME_MAX_LENGTH, validateDisplayName } from '@/lib/profile-rules';
import { suggestedName } from '@/lib/social-auth';
import { useAuth } from '@/providers/auth-provider';

/** Adımlardan önce, yalnızca profilde ad yoksa (Google ya da Apple ad vermediyse). Atlanabilir. */
export function NameStep({ onNext }: { onNext: () => void }) {
  const { session, updateProfile, signOut } = useAuth();
  const [text, setText] = useState(() => suggestedName(session?.user.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function next() {
    if (busy) return;
    const check = validateDisplayName(text);
    if (!check.ok) {
      setError(check.message);
      return;
    }
    setError(null);
    setBusy(true);
    const result = await updateProfile({ display_name: check.name });
    setBusy(false);
    if (result.error) setError('Adın kaydedilemedi. İnternet bağlantını kontrol edip tekrar dene.');
    else onNext();
  }

  return (
    <StepFrame
      title="Sana nasıl seslenelim?"
      description="Adın yalnızca profilinde görünür. Sonra değiştirebilirsin."
      onSignOut={signOut}
      buttonTitle="Devam"
      buttonDisabled={!text.trim()}
      busy={busy}
      onNext={next}
      secondary={{ title: 'Şimdi değil', onPress: onNext }}
      error={error}>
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
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={next}
        editable={!busy}
      />
    </StepFrame>
  );
}
