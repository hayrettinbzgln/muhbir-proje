import { useCallback, useRef, useState } from 'react';

/** want: denenen seçim (true = ekle). Satır sonradan bu duruma geldiyse hata artık gösterilmez. */
export type RowError = { message: string; want: boolean };

/** Bir istek bu sürede bitmezse satır beklemeden çıkar; kullanıcı ekranda kilitlenmez. */
const TASK_TIMEOUT_MS = 20_000;
const TIMEOUT_MESSAGE = 'Yanıt alınamadı. İnternet bağlantını kontrol edip tekrar dene.';

function withTimeout(task: () => Promise<string | null>): Promise<string | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(TIMEOUT_MESSAGE), TASK_TIMEOUT_MS);
    task()
      .catch((err: unknown) => {
        console.warn('Seçim kaydedilemedi:', err);
        return 'Bir şeyler ters gitti. Tekrar dene.';
      })
      .then((message) => {
        clearTimeout(timer);
        resolve(message);
      });
  });
}

/**
 * Anında kaydedilen seçim satırları (onboarding'deki kanallar ve kelimeler): her satırın kendi beklemesi ve hatası.
 * serial: istekler sırayla gider (kelime deposu aynı anda tek ekleme kabul eder); satırlar yine ayrı ayrı bekler.
 */
export function useRowTasks({ serial = false }: { serial?: boolean } = {}) {
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const [errors, setErrors] = useState<Readonly<Record<string, RowError | undefined>>>({});
  // Süren işler: başarılıysa true
  const runningRef = useRef(new Map<string, Promise<boolean>>());
  const tailRef = useRef<Promise<unknown>>(Promise.resolve());

  /** İşi başlatır. İş, hata metni ya da (başarıda) null döndürür. Aynı satırın işi sürüyorsa yenisi başlamaz. */
  const run = useCallback(
    (key: string, want: boolean, task: () => Promise<string | null>): Promise<boolean> => {
      const existing = runningRef.current.get(key);
      if (existing) return existing;
      setPending((prev) => new Set(prev).add(key));
      setErrors((prev) => ({ ...prev, [key]: undefined }));
      const started = serial ? tailRef.current.then(() => withTimeout(task)) : withTimeout(task);
      const result = started.then((message) => {
        runningRef.current.delete(key);
        setPending((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
        if (message !== null) setErrors((prev) => ({ ...prev, [key]: { message, want } }));
        return message === null;
      });
      tailRef.current = result;
      runningRef.current.set(key, result);
      return result;
    },
    [serial],
  );

  /** Süren bütün işleri bekler; beklenenlerden biri başarısızsa false. */
  const settle = useCallback(async (): Promise<boolean> => {
    let ok = true;
    while (runningRef.current.size > 0) {
      const results = await Promise.all(runningRef.current.values());
      if (results.includes(false)) ok = false;
    }
    return ok;
  }, []);

  return { pending, errors, run, settle };
}

export type RowTasks = ReturnType<typeof useRowTasks>;
