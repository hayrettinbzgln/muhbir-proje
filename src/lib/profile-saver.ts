/**
 * Profil kayıtlarını sıraya koyar. Bu dosya hiçbir şey import etmez (node ile denenebilsin diye).
 * - İstekler tek tek gider: eski bir istek yenisinin üstüne yazamaz.
 * - Beklerken yerini yeni seçime bırakan alanlar hiç gönderilmez; son seçim kalır.
 * - Hatada sunucudaki satır yeniden okunur; kayıt aslında yapılmışsa başarı sayılır.
 */

export type SaveResult = { error: Error | null };

type SaverIO<T extends object> = {
  write: (changes: Partial<T>) => Promise<void>;
  read: () => Promise<T>;
  /** Sunucudaki kesin değerler */
  onServer: (values: Partial<T>) => void;
  /** Hemen gösterilen, henüz kesinleşmemiş seçimler */
  onDraft: (draft: Partial<T>) => void;
};

export function createProfileSaver<T extends object>(io: SaverIO<T>) {
  let counter = 0;
  let draft: Partial<T> = {};
  let tail: Promise<unknown> = Promise.resolve();
  /** Alan başına en yeni kaydın numarası */
  const latest = new Map<keyof T, number>();

  /** changes içinden, yerini daha yeni bir seçim almamış alanlar */
  function currentOnly(changes: Partial<T>, seq: number): Partial<T> {
    const result: Partial<T> = {};
    for (const key of Object.keys(changes) as (keyof T)[]) {
      if (latest.get(key) === seq) result[key] = changes[key];
    }
    return result;
  }

  async function run(changes: Partial<T>, seq: number): Promise<SaveResult> {
    const wanted = currentOnly(changes, seq);
    if (Object.keys(wanted).length === 0) return { error: null };
    let error: Error | null = null;
    try {
      await io.write(wanted);
      io.onServer(wanted);
    } catch (err) {
      console.warn('Profil kaydedilemedi:', err);
      error = err instanceof Error ? err : new Error('Profil kaydedilemedi');
      try {
        const row = await io.read();
        io.onServer(row);
        // Yanıt kaybolmuş ama kayıt yapılmış olabilir
        if ((Object.keys(wanted) as (keyof T)[]).every((key) => row[key] === wanted[key])) error = null;
      } catch (readError) {
        console.warn('Profil yeniden okunamadı:', readError);
      }
    }
    // Yeni seçim yapılmamış alanlarda artık sunucudaki değer gösterilir
    const settled = currentOnly(wanted, seq);
    const next = { ...draft };
    for (const key of Object.keys(settled) as (keyof T)[]) delete next[key];
    draft = next;
    io.onDraft(draft);
    // Bütün alanların yerini yeni seçim aldıysa bu hata kullanıcıyı ilgilendirmez
    return { error: Object.keys(settled).length === 0 ? null : error };
  }

  /** optimistic: seçim, sunucu yanıtı beklenmeden gösterilir */
  return function save(changes: Partial<T>, optimistic: boolean): Promise<SaveResult> {
    const seq = ++counter;
    for (const key of Object.keys(changes) as (keyof T)[]) latest.set(key, seq);
    if (optimistic) {
      draft = { ...draft, ...changes };
      io.onDraft(draft);
    }
    const result = tail.then(() => run(changes, seq));
    tail = result;
    return result;
  };
}
