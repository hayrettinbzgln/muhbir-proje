// delete-account: kullanıcının kendi hesabını, şifresini (şifresi yoksa Google/Apple ile yeni girişini) doğruladıktan sonra kalıcı olarak siler.
// Karar akışı logic.ts'te (ağsız test edilir); burada yalnızca kimlik, gövde ve gerçek bağımlılıklar var.
//
// verify_jwt = true ile yüklenir ve kodda auth.getClaims ile ikinci kez doğrulanır.
// Kullanıcı kimliği YALNIZCA doğrulanmış JWT'nin `sub` alanından alınır.
// Şifre, e-posta, token ve iç hata metni loglanmaz, yanıtta yer almaz.
// Kullanıcı tabloları profiles üzerinden cascade ile silinir; sources.created_by null olur.

import { isAuthRetryableFetchError } from 'npm:@supabase/supabase-js@2.117.2';

import { passwordCheckClient, serviceClient, userClient } from '../_shared/clients.ts';
import { deleteAccount, type DeleteAccountDeps, type DeleteErrorCode, HTTP_STATUS } from './logic.ts';

const MAX_BODY_BYTES = 8 * 1024;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function fail(code: DeleteErrorCode, stage: string): Response {
  console.log(JSON.stringify({ event: 'delete_account', result: code, stage }));
  return json({ error: code }, HTTP_STATUS[code]);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });

  const authorization = req.headers.get('Authorization') ?? '';
  const token = /^Bearer\s+(\S+)$/i.exec(authorization)?.[1];
  if (!token) return fail('unauthorized', 'no_token');
  let userId: string | undefined;
  let sessionId: unknown;
  try {
    const { data, error } = await userClient(authorization).auth.getClaims(token);
    const sub = data?.claims?.sub;
    if (!error && typeof sub === 'string' && sub !== '') userId = sub;
    sessionId = data?.claims?.session_id;
  } catch {
    // aşağıda unauthorized
  }
  if (!userId) return fail('unauthorized', 'claims');

  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return fail('invalid_request', 'body_size');
    body = JSON.parse(text);
  } catch {
    return fail('invalid_request', 'body_json');
  }

  const deps: DeleteAccountDeps = {
    async getEmail(id) {
      const { data, error } = await serviceClient().auth.admin.getUserById(id);
      if (error?.status === 404) return null;
      if (error) throw new Error('get_user');
      return data.user?.email ?? null;
    },
    async verifyPassword(email, password) {
      const checker = passwordCheckClient();
      const { data, error } = await checker.auth.signInWithPassword({ email, password });
      if (error) {
        if (error.code === 'invalid_credentials') return { status: 'invalid' };
        return { status: error.status === 429 ? 'rate_limited' : 'error' };
      }
      // Doğrulama için açılan oturum, silme başarısız olursa geride kalmasın
      const closed = await checker.auth.signOut({ scope: 'local' });
      if (closed.error) console.log(JSON.stringify({ event: 'delete_account', stage: 'close_check_session' }));
      return { status: 'ok', userId: data.user.id };
    },
    async verifyLogin(loginToken) {
      const checker = passwordCheckClient();
      const { data, error } = await checker.auth.getClaims(loginToken);
      if (error || !data) return { status: isAuthRetryableFetchError(error) ? 'error' : 'invalid' };
      // İmza yetmez: oturum hâlâ yaşıyor mu ve kullanıcının kimlikleri neler
      const { data: account, error: userError } = await checker.auth.getUser(loginToken);
      if (userError) return { status: isAuthRetryableFetchError(userError) ? 'error' : 'invalid' };
      if (account.user.id !== data.claims.sub) return { status: 'invalid' };
      return {
        status: 'ok',
        userId: account.user.id,
        sessionId: data.claims.session_id,
        amr: data.claims.amr,
        identities: (account.user.identities ?? []).map((i) => ({ provider: i.provider, lastSignInAt: i.last_sign_in_at })),
      };
    },
    async deleteUser(id) {
      const { error } = await serviceClient().auth.admin.deleteUser(id);
      if (error) throw new Error('delete');
    },
  };

  const outcome = await deleteAccount({ userId, sessionId }, body, deps);
  if (!outcome.ok) return fail(outcome.code, outcome.stage);
  console.log(JSON.stringify({ event: 'delete_account', result: 'deleted' }));
  return json({ deleted: true });
});
