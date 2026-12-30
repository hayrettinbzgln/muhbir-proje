import { useEffect, useSyncExternalStore } from 'react';

import { compareTurkish, type City } from '@/lib/profile-rules';
import { supabase } from '@/lib/supabase';

/** Şehirler herkes için aynıdır ve değişmez: uygulama açıkken bir kez alınır, bütün ekranlar aynı listeyi görür. */
type CitiesState = { cities: City[] | null; error: boolean };

const TIMEOUT_MS = 15_000;

let state: CitiesState = { cities: null, error: false };
let loading = false;
const listeners = new Set<() => void>();

function setState(next: CitiesState) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => state;

/** Liste yoksa ister; alındıysa ya da istek sürüyorsa bir şey yapmaz. "Tekrar dene" de bunu çağırır. */
export async function ensureCities(): Promise<void> {
  if (state.cities || loading) return;
  loading = true;
  if (state.error) setState({ cities: null, error: false });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const { data, error } = await supabase.from('cities').select('id, name').abortSignal(controller.signal);
    if (error) throw error;
    setState({ cities: data.sort((a, b) => compareTurkish(a.name, b.name)), error: false });
  } catch (err) {
    console.warn('Şehirler alınamadı:', err);
    setState({ cities: null, error: true });
  } finally {
    clearTimeout(timer);
    loading = false;
  }
}

export function useCities(): CitiesState {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  useEffect(() => {
    ensureCities();
  }, []);
  return current;
}
