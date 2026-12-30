import { Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { TextButton } from '@/components/ui/text-button';
import { TextField } from '@/components/ui/text-field';
import { sendResetCode, startPasswordReset } from '@/lib/password-reset';
import type { PasswordReset } from '@/lib/password-reset-flow';
import { cleanCode, cleanEmail, CODE_LENGTH, resendSecondsLeft, resetFormProblem } from '@/lib/password-reset-rules';
import { MIN_PASSWORD_LENGTH } from '@/lib/password-rules';

// Hesap var mı yok mu belli etmemek için her durumda aynı
const SENT = `Bu e-posta ile kayıtlı bir hesap varsa ${CODE_LENGTH} haneli bir kod gönderdik.`;
const UNANSWERED = 'Yanıt alınamadı, ama kod gelmiş olabilir. E-postanı kontrol et; gelmediyse tekrar gönder.';
const OTHERS_UNKNOWN =
  'Diğer cihazlardaki oturumların kapatıldığı doğrulanamadı. O cihazlardan çıkış yapmanı öneririz.';

type Message = { ok: boolean; text: string };
type Busy = 'send' | 'reset' | null;

type PasswordResetFormProps = {
  initialEmail: string;
  /** true: hesabın kendi adresi, değiştirilemez */
  emailFixed?: boolean;
  /** Şifre yenilendi ve yeni oturum açıldı */
  onDone?: () => void;
  /** Şifre yenilendi ama giriş yapılamadı: giriş ekranına götürür */
  onLogin: () => void;
  /** Verilirse altta "Girişe dön" görünür */
  onBack?: () => void;
};

/** Şifremi unuttum: önce e-postaya kod, sonra kod ve yeni şifre. Giriş ekranı ve Profil aynı formu kullanır. */
export function PasswordResetForm({ initialEmail, emailFixed = false, onDone, onLogin, onBack }: PasswordResetFormProps) {
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  // Kodun gönderildiği an; null: henüz birinci adım
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [codeAccepted, setCodeAccepted] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [message, setMessage] = useState<Message | null>(null);
  // İstek sürerken ikinci dokunuş yok sayılır (durum güncellenmeden de)
  const lockedRef = useRef(false);
  const resetRef = useRef<PasswordReset | null>(null);

  // Ekran kapanınca kodla açılmış oturum sunucuda kalmasın
  useEffect(
    () => () => {
      resetRef.current?.close();
      resetRef.current = null;
    },
    [],
  );

  async function once(kind: Exclude<Busy, null>, task: () => Promise<void>) {
    if (lockedRef.current) return;
    lockedRef.current = true;
    setMessage(null);
    setBusy(kind);
    try {
      await task();
    } finally {
      lockedRef.current = false;
      setBusy(null);
    }
  }

  function sendCode() {
    const address = cleanEmail(email);
    if (!address) {
      setMessage({ ok: false, text: 'E-posta adresini gir.' });
      return;
    }
    once('send', async () => {
      const result = await sendResetCode(address);
      if (result.status === 'failed') {
        setMessage({ ok: false, text: result.message });
        return;
      }
      setEmail(address);
      setCode('');
      setSentAt(Date.now());
      setMessage(result.status === 'sent' ? { ok: true, text: SENT } : { ok: false, text: UNANSWERED });
    });
  }

  function renew() {
    const problem = resetFormProblem(code, next, repeat);
    if (problem) {
      setMessage({ ok: false, text: problem });
      return;
    }
    once('reset', async () => {
      resetRef.current ??= startPasswordReset();
      const result = await resetRef.current.submit(cleanEmail(email), code, next);
      if (!result.ok) {
        setCodeAccepted(result.codeAccepted);
        setMessage({ ok: false, text: result.message });
        return;
      }
      setCode('');
      setNext('');
      setRepeat('');
      if (!result.signedIn) {
        setNeedsLogin(true);
        setMessage({
          ok: true,
          text: `Şifren yenilendi. Yeni şifrenle giriş yap.${result.othersSignedOut ? '' : ` ${OTHERS_UNKNOWN}`}`,
        });
        return;
      }
      // Ekran kapandığı için sonuç uyarı penceresiyle söylenir
      if (!result.othersSignedOut) Alert.alert('Şifren yenilendi', OTHERS_UNKNOWN);
      else if (emailFixed) Alert.alert('Şifren yenilendi', 'Diğer cihazlardaki oturumların kapatıldı.');
      onDone?.();
    });
  }

  function changeEmail() {
    resetRef.current?.close();
    setCodeAccepted(false);
    setSentAt(null);
    setCode('');
    setNext('');
    setRepeat('');
    setMessage(null);
  }

  const note = message ? (
    <ThemedText type="small" themeColor={message.ok ? 'positive' : 'danger'}>
      {message.text}
    </ThemedText>
  ) : null;

  let content;
  if (needsLogin) {
    content = (
      <>
        {note}
        <Button title="Giriş yap" onPress={onLogin} />
      </>
    );
  } else if (sentAt === null) {
    content = (
      <>
        <ThemedText themeColor="textSecondary">E-posta adresine {CODE_LENGTH} haneli bir kod göndereceğiz.</ThemedText>
        {emailFixed ? (
          <FixedEmail email={email} />
        ) : (
          <TextField
            label="E-posta"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            placeholder="ornek@eposta.com"
            onSubmitEditing={sendCode}
            editable={busy === null}
          />
        )}
        {note}
        <Button title="Kod gönder" onPress={sendCode} loading={busy === 'send'} />
      </>
    );
  } else {
    content = (
      <>
        <FixedEmail email={email} />
        {message?.ok ? note : null}
        <TextField
          label="Kod"
          value={code}
          onChangeText={(text) => setCode(cleanCode(text))}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          placeholder={`${CODE_LENGTH} haneli kod`}
          // Kabul edilen kod yeniden istenmez, yalnızca başka şifre denenir
          editable={busy === null && !codeAccepted}
          style={codeAccepted && styles.dimmed}
        />
        <TextField
          label="Yeni şifre"
          value={next}
          onChangeText={setNext}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          placeholder={`En az ${MIN_PASSWORD_LENGTH} karakter`}
          editable={busy === null}
        />
        <TextField
          label="Yeni şifre (tekrar)"
          value={repeat}
          onChangeText={setRepeat}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          onSubmitEditing={renew}
          editable={busy === null}
        />
        {message?.ok ? null : note}
        <Button title="Şifreyi yenile" onPress={renew} loading={busy === 'reset'} disabled={busy === 'send'} />
        <View>
          {codeAccepted ? null : <ResendButton sentAt={sentAt} onPress={sendCode} disabled={busy !== null} />}
          {emailFixed ? null : (
            <TextButton title="E-postayı değiştir" onPress={changeEmail} disabled={busy !== null} />
          )}
        </View>
      </>
    );
  }

  return (
    <View style={styles.form}>
      {/* İstek sürerken ekrandan çıkılmaz: sonuç görülsün */}
      <Stack.Screen options={{ gestureEnabled: busy === null, headerBackVisible: busy === null }} />
      {content}
      {onBack && !needsLogin ? <TextButton title="Girişe dön" onPress={onBack} disabled={busy !== null} /> : null}
    </View>
  );
}

function FixedEmail({ email }: { email: string }) {
  return (
    <View>
      <ThemedText type="meta" themeColor="textSecondary">
        E-posta
      </ThemedText>
      <ThemedText>{email}</ThemedText>
    </View>
  );
}

/** Geri sayım gönderme anından hesaplanır: uygulama arka plana gidip gelse de doğru kalır. */
function ResendButton({ sentAt, onPress, disabled }: { sentAt: number; onPress: () => void; disabled: boolean }) {
  const [now, setNow] = useState(sentAt);
  // Yeniden gönderilince sayaç eski saatle kalmasın
  const left = resendSecondsLeft(sentAt, Math.max(now, sentAt));

  useEffect(() => {
    if (left === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [left]);

  return (
    <TextButton
      title={left > 0 ? `Kodu tekrar gönder (${left})` : 'Kodu tekrar gönder'}
      onPress={onPress}
      disabled={disabled || left > 0}
    />
  );
}

const styles = StyleSheet.create({
  form: { gap: 20 },
  dimmed: { opacity: 0.5 },
});
