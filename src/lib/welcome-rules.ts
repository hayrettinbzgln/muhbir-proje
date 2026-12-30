/** Girişten ve kayıttan sonraki karşılamanın kuralları. Saf modül: testi welcome-rules.test.ts. */

/** known: ilk oturum okuması bitti mi · welcome: bu oturum karşılanıyor mu */
export type SessionEntry = { known: boolean; userId: string | null; welcome: boolean };

export const UNKNOWN_ENTRY: SessionEntry = { known: false, userId: null, welcome: false };

/** Karşılama yalnızca uygulama açıkken "oturum yok → giriş yapıldı" geçişinde başlar. event: Supabase'in olay adı */
export function nextEntry(previous: SessionEntry, event: string, userId: string | null): SessionEntry {
  // Aynı oturumun yenilenmesi sürmekte olan karşılamayı ne başlatır ne bozar
  if (previous.known && previous.userId === userId) return previous;
  const signedInNow = previous.known && previous.userId === null && userId !== null && event === 'SIGNED_IN';
  return { known: true, userId, welcome: signedInNow };
}

/** Karşılama bitti ya da profil okunamadı. Başka kullanıcının karşılamasına dokunmaz. */
export function endWelcome(entry: SessionEntry, userId: string): SessionEntry {
  return entry.welcome && entry.userId === userId ? { ...entry, welcome: false } : entry;
}

export type WelcomeKind = 'giris' | 'kayit';
export type WelcomeMessage = { kind: WelcomeKind; title: string; subtitle: string };

export function welcomeMessage(profile: { display_name: string | null; onboarding_completed: boolean }): WelcomeMessage {
  const name = profile.display_name?.trim().split(/\s+/)[0];
  const withName = (text: string) => (name ? `${text}, ${name}` : text);
  return profile.onboarding_completed
    ? { kind: 'giris', title: withName('Tekrar hoş geldin'), subtitle: 'Haberlerin hazırlanıyor.' }
    : {
        kind: 'kayit',
        title: withName('Aramıza hoş geldin'),
        subtitle: "Birkaç adımda Muhbir'i sana göre ayarlayalım.",
      };
}

/** Hesap bu girişle mi açıldı (iki zamanı da sunucu yazar). Yalnızca profil gelene kadarki duruşu seçer. */
export function looksNew(user: { created_at: string; last_sign_in_at?: string }): boolean {
  const gap = Date.parse(user.last_sign_in_at ?? '') - Date.parse(user.created_at);
  return Math.abs(gap) < 60_000;
}
