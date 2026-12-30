/** Kullanıcının durumuna uyan açılış ekranı (saf; testi home-route.test.ts). */

export type HomeRoute = '/giris' | '/profil-hatasi' | '/onboarding' | '/';

export type HomeState = {
  signedIn: boolean;
  /** Profil okunamadı (ör. internet yok) */
  profileError: boolean;
  onboardingCompleted: boolean;
};

export function homeRoute({ signedIn, profileError, onboardingCompleted }: HomeState): HomeRoute {
  if (!signedIn) return '/giris';
  if (profileError) return '/profil-hatasi';
  return onboardingCompleted ? '/' : '/onboarding';
}
