// Supabase istemcileri (Y57). Anahtarlar yalnızca Edge Function ortamından (Deno.env) okunur; koda yazılmaz.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.117.2';

const NO_SESSION = { persistSession: false, autoRefreshToken: false } as const;

function newKey(envName: string): string | null {
  // Yeni anahtar sistemi: {"default": "sb_..."} biçiminde JSON
  const raw = Deno.env.get(envName);
  if (!raw) return null;
  try {
    return JSON.parse(raw)?.default ?? null;
  } catch {
    return null; // eski anahtara düş
  }
}

export function serviceKey(): string {
  // Yeni anahtar sistemi (sb_secret_...) varsa onu, yoksa eski service_role anahtarını kullan
  return newKey('SUPABASE_SECRET_KEYS') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
}

function publishableKey(): string {
  return newKey('SUPABASE_PUBLISHABLE_KEYS') ?? Deno.env.get('SUPABASE_ANON_KEY')!;
}

/** service_role: RLS'i atlar. Yalnızca gerektiği yerde (rapor Bölüm 5 a "Hangi çağrı hangi kimlikle"). */
export function serviceClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, serviceKey(), { auth: NO_SESSION });
}

/** Şifre doğrulaması için ayrı istemci: kullanıcı JWT'si ya da yönetici yetkisi taşımaz, oturumu saklamaz. */
export function passwordCheckClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, publishableKey(), { auth: NO_SESSION });
}

/** Kullanıcının kendi JWT'siyle: RLS ve auth.uid() o kullanıcıya göre çalışır. */
export function userClient(authorization: string): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, publishableKey(), {
    auth: NO_SESSION,
    global: { headers: { Authorization: authorization } },
  });
}
