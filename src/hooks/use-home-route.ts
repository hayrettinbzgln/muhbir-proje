import { homeRoute, type HomeRoute } from '@/lib/home-route';
import { useAuth } from '@/providers/auth-provider';

/** Kullanıcının şu anki durumuna uyan açılış ekranı. Profil yüklenirken kullanılmaz. */
export function useHomeRoute(): HomeRoute {
  const { session, profile, profileError } = useAuth();
  return homeRoute({ signedIn: !!session, profileError, onboardingCompleted: !!profile?.onboarding_completed });
}
