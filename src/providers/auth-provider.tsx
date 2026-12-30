import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { registerDevice, unregisterDevice } from '@/lib/device-store';
import { isNetworkError } from '@/lib/error-utils';
import { offlineCache } from '@/lib/offline-store';
import { createProfileSaver, type SaveResult } from '@/lib/profile-saver';
import { connection, readStoredSession, supabase } from '@/lib/supabase';
import { endWelcome, nextEntry, UNKNOWN_ENTRY } from '@/lib/welcome-rules';
import type { Tables } from '@/types/database.types';

type Profile = Pick<
  Tables<'profiles'>,
  | 'id'
  | 'display_name'
  | 'city_id'
  | 'onboarding_completed'
  | 'theme'
  | 'city_mode'
  | 'quiet_hours_enabled'
  | 'quiet_start'
  | 'quiet_end'
>;

const PROFILE_COLUMNS =
  'id, display_name, city_id, onboarding_completed, theme, city_mode, quiet_hours_enabled, quiet_start, quiet_end';

/** Kullanıcının değiştirebildiği profil alanları; yalnızca verilenler yazılır. */
type ProfileChanges = Partial<Omit<Profile, 'id' | 'onboarding_completed'>>;

/** Profil kaydı bu sürede bitmezse hata sayılır (kullanıcı ekranda beklemede kalmasın). */
const SAVE_TIMEOUT_MS = 15_000;
/** Hatadan sonra sunucudaki değerin yeniden okunması */
const REREAD_TIMEOUT_MS = 5_000;
/** Açılışta süresi dolmuş oturumun yenilenmesi en çok bu kadar beklenir; sonra telefondaki oturumla devam edilir */
const SESSION_WAIT_MS = 2_000;

/** Son bilinen profil. Kurulumu bitmemiş kullanıcınınki saklanmaz: kurulum zaten internet ister. */
function readSavedProfile(userId: string): Profile | null {
  const saved = offlineCache.read(userId, 'profile')?.data as Partial<Profile> | undefined;
  return saved?.id === userId && saved.onboarding_completed === true ? (saved as Profile) : null;
}

/** Hangi kullanıcının profili ve nereden geldi. profile null: okunamadı */
type FetchedProfile = { userId: string; profile: Profile | null; fromPhone: boolean };

/** İşi süre sınırıyla çalıştırır; süre dolunca istek iptal edilir. */
async function withTimeout<R>(ms: number, task: (signal: AbortSignal) => PromiseLike<R>): Promise<R> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await task(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

type AuthContextValue = {
  session: Session | null;
  profile: Profile | null;
  /** İlk oturum ve profil okuması bitene kadar true */
  loading: boolean;
  /** Profil okunamadıysa (ör. ağ hatası) true */
  profileError: boolean;
  /** Karşılama ekranı açık: uygulama açıkken giriş ya da kayıt yapıldı */
  welcoming: boolean;
  finishWelcome: () => void;
  reloadProfile: () => Promise<void>;
  /**
   * Verilen alanları kaydeder; başarıda bellekteki profil de güncellenir. Kayıtlar sırayla gider, son seçim kalır.
   * optimistic: `profile` seçimi hemen gösterir, hatada sunucudaki değere döner.
   */
  updateProfile: (changes: ProfileChanges, options?: { optimistic?: boolean }) => Promise<SaveResult>;
  completeOnboarding: () => Promise<SaveResult>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  // İlk oturum okuması bitti mi ve bu oturum karşılanıyor mu
  const [entry, setEntry] = useState(UNKNOWN_ENTRY);
  // Profil sonucu hangi kullanıcıya ait olduğuyla saklanır; kullanıcı değişince eski sonuç geçersiz sayılır.
  const [reloadKey, setReloadKey] = useState(0);
  const [fetched, setFetched] = useState<FetchedProfile | null>(null);

  // Hemen gösterilen, henüz kesinleşmemiş seçimler (kullanıcısıyla birlikte)
  const [draft, setDraft] = useState<{ userId: string; changes: Partial<Profile> } | null>(null);

  const userId = session?.user.id;
  const current = fetched && fetched.userId === userId ? fetched : null;
  const profile = useMemo(() => {
    const saved = current?.profile ?? null;
    return saved && draft && draft.userId === saved.id ? { ...saved, ...draft.changes } : saved;
  }, [current, draft]);
  const profileError = !!current && current.profile === null;

  // Oturum değişikliklerini dinle. Bu callback içinde başka Supabase çağrısı
  // yapılmaz (kilitlenme riski); profil okuması aşağıdaki useEffect'te.
  useEffect(() => {
    let answered = false;
    const accept = (event: string, next: Session | null) => {
      answered = true;
      connection.setSignedIn(!!next);
      // Çıkış, hesap silme ya da sunucunun oturumu reddetmesi: internetsiz kullanım kopyaları silinir
      if (!next) offlineCache.close();
      setSession(next);
      setEntry((e) => nextEntry(e, event, next?.user.id ?? null));
    };

    (async () => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const wait = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), SESSION_WAIT_MS);
      });
      const result = await Promise.race([supabase.auth.getSession(), wait]);
      clearTimeout(timer);
      // İnternet yokken süresi dolmuş oturum yenilenemez ama telefonda durur: kullanıcının oturumu açık sayılır.
      // Sunucu oturumu reddettiyse auth-js onu silmiştir, giriş ekranı açılır.
      const next = result?.data.session ?? (await readStoredSession());
      if (!answered) accept('INITIAL_SESSION', next);
    })();

    const { data } = supabase.auth.onAuthStateChange((event, newSession) => {
      // "Açılışta oturum yok" haberine bakılmaz: internetsizken de gelir, karar yukarıda verilir
      if (event === 'INITIAL_SESSION' && !newSession) return;
      accept(event, newSession);
    });

    return () => {
      answered = true;
      data.subscription.unsubscribe();
    };
  }, []);

  // İnternet yokken bakılacak anlar: uygulama öne gelince (habere dokununca openUrl bakar)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') connection.poke();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      // Ekranlar kopyaları hazır bulsun diye profilden önce açılır
      await offlineCache.open(userId);
      if (cancelled) return;
      const saved = readSavedProfile(userId);
      // İlk açılışta son bilinen profil hemen kullanılır, yenisi arkada istenir
      if (saved && reloadKey === 0) setFetched({ userId, profile: saved, fromPhone: true });
      const { data, error } = await supabase
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .eq('id', userId)
        .maybeSingle();
      if (cancelled) return;
      if (data) {
        setFetched({ userId, profile: data, fromPhone: false });
      } else if (saved && isNetworkError(error)) {
        setFetched({ userId, profile: saved, fromPhone: true });
      } else {
        setFetched({ userId, profile: null, fromPhone: false });
        // Profil okunamadı: karşılama kalkar, hata ekranı görünür
        setEntry((e) => endWelcome(e, userId));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, reloadKey]);

  // Sunucudan gelen ya da sunucuya yazılan profil saklanır
  useEffect(() => {
    if (current?.profile?.onboarding_completed && !current.fromPhone) {
      offlineCache.write(current.userId, 'profile', current.profile);
    }
  }, [current]);

  const savedProfileInUse = current?.fromPhone === true;
  useEffect(() => {
    if (savedProfileInUse) return connection.onReconnect(() => setReloadKey((k) => k + 1));
  }, [savedProfileInUse]);

  const finishWelcome = useCallback(() => {
    if (userId) setEntry((e) => endWelcome(e, userId));
  }, [userId]);

  const reloadProfile = useCallback(async () => {
    setFetched(null); // yeniden yüklenirken "yükleniyor" durumuna dön
    setReloadKey((k) => k + 1);
  }, []);

  // Sıra ve taslak kullanıcıya bağlıdır: eski kullanıcının sonucu yenisinin profiline yazılmaz
  const saveProfile = useMemo(() => {
    if (!userId) return null;
    return createProfileSaver<Profile>({
      write: async (changes) => {
        const { error } = await withTimeout(SAVE_TIMEOUT_MS, (signal) =>
          supabase
            .from('profiles')
            .update(changes)
            .eq('id', userId)
            // Satır geri istenir: hiçbir satır değişmediyse sessizce başarı sayılmasın
            .select('id')
            .abortSignal(signal)
            .single(),
        );
        if (error) throw error;
      },
      read: async () => {
        const { data, error } = await withTimeout(REREAD_TIMEOUT_MS, (signal) =>
          supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).abortSignal(signal).single(),
        );
        if (error) throw error;
        return data;
      },
      onServer: (values) =>
        setFetched((f) => (f?.userId === userId && f.profile ? { ...f, profile: { ...f.profile, ...values } } : f)),
      onDraft: (changes) => setDraft({ userId, changes }),
    });
  }, [userId]);

  const updateProfile = useCallback(
    async (changes: ProfileChanges, { optimistic = false }: { optimistic?: boolean } = {}): Promise<SaveResult> =>
      saveProfile ? saveProfile(changes, optimistic) : { error: new Error('Oturum yok') },
    [saveProfile],
  );
  const completeOnboarding = useCallback(
    async (): Promise<SaveResult> =>
      saveProfile ? saveProfile({ onboarding_completed: true }, false) : { error: new Error('Oturum yok') },
    [saveProfile],
  );

  const signOut = useCallback(async () => {
    // Bu telefona artık bu hesabın bildirimi gelmesin (silme oturum ister, o yüzden önce)
    await unregisterDevice();
    // Yalnızca bu telefon: öbürleri açık kalır
    const { error } = await connection.abandonRefreshDuring(() => supabase.auth.signOut({ scope: 'local' }));
    if (!error) return;
    console.warn('Çıkış yapılamadı:', error.message);
    // Oturum hâlâ açıksa telefon bildirim almaya devam eder
    const { data } = await supabase.auth.getSession();
    if (data.session) registerDevice();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      // Oturum varken profil henüz gelmediyse de yükleniyor say (yanlış ekrana yönlendirmeyi önler)
      loading: !entry.known || (!!userId && !profile && !profileError),
      profileError,
      welcoming: entry.welcome,
      finishWelcome,
      reloadProfile,
      updateProfile,
      completeOnboarding,
      signOut,
    }),
    [session, profile, entry, userId, profileError, finishWelcome, reloadProfile, updateProfile, completeOnboarding, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth, AuthProvider içinde kullanılmalı');
  return ctx;
}
