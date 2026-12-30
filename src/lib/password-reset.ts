import { resetSendError } from '@/lib/auth-errors';
import { unregisterOtherDevices } from '@/lib/device-store';
import { AuthTimeoutError, createIsolatedClient, withAuthTimeout } from '@/lib/isolated-auth';
import { createPasswordReset, type PasswordReset } from '@/lib/password-reset-flow';
import { supabase } from '@/lib/supabase';

export function startPasswordReset(): PasswordReset {
  return createPasswordReset({
    createClient: createIsolatedClient,
    forgetOtherDevices: unregisterOtherDevices,
    signIn: (email, password) => supabase.auth.signInWithPassword({ email, password }),
    withTimeout: withAuthTimeout,
  });
}

/** unanswered: yanıt gelmedi, kod yine de gönderilmiş olabilir */
export type SendCodeResult = { status: 'sent' | 'unanswered' } | { status: 'failed'; message: string };

export async function sendResetCode(email: string): Promise<SendCodeResult> {
  try {
    const { error } = await withAuthTimeout(supabase.auth.resetPasswordForEmail(email));
    return error ? { status: 'failed', message: resetSendError(error) } : { status: 'sent' };
  } catch (err) {
    if (err instanceof AuthTimeoutError) return { status: 'unanswered' };
    return { status: 'failed', message: resetSendError(err) };
  }
}
