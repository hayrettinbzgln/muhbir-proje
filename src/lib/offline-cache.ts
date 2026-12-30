import { decodeRecord, encodeRecord, type OfflineRecord } from './offline-rules.ts';

/** İnternetsiz kullanım kopyalarının deposu. Saklama yeri dışarıdan verilir (node ile denenebilsin); testi offline-cache.test.ts. */

type Storage = {
  getAllKeys: () => Promise<readonly string[]>;
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

const PREFIX = 'muhbir.offline:';

export function createOfflineCache(storage: Storage, now: () => number = Date.now) {
  let owner: string | null = null;
  /** Sahibin kayıtları: açılışta bir kez okunur, ekranlar beklemeden buradan alır */
  let records = new Map<string, OfflineRecord>();
  /** Sahip değişince artar: eski sahibin sıradaki yazmaları atlanır */
  let epoch = 0;
  // Yazma ve silme sırayla gider: süren bir yazma silmeden sonra tamamlanamaz
  let tail: Promise<unknown> = Promise.resolve();

  function inOrder(task: () => Promise<void>): Promise<void> {
    const result = tail.then(task).catch((err: unknown) => console.warn('İnternetsiz kopya deposu:', err));
    tail = result;
    return result;
  }

  async function removeExcept(prefix: string | null) {
    for (const key of await storage.getAllKeys()) {
      if (key.startsWith(PREFIX) && !(prefix && key.startsWith(prefix))) await storage.removeItem(key);
    }
  }

  return {
    /** Depoyu bu kullanıcıya bağlar ve kayıtlarını okur; başkasınınkileri, eskileri ve bozukları siler. Hata vermez. */
    open(userId: string): Promise<void> {
      if (owner === userId) return inOrder(async () => {});
      owner = userId;
      records = new Map();
      const mine = ++epoch;
      const prefix = `${PREFIX}${userId}:`;
      return inOrder(async () => {
        await removeExcept(prefix);
        const keys = (await storage.getAllKeys()).filter((key) => key.startsWith(prefix));
        await Promise.all(
          keys.map(async (key) => {
            const record = decodeRecord(await storage.getItem(key).catch(() => null), userId, now());
            if (!record) await storage.removeItem(key);
            else if (mine === epoch) records.set(key.slice(prefix.length), record);
          }),
        );
      });
    },

    /** Çıkış, hesap silme, oturumun reddedilmesi: her şey silinir. */
    close(): Promise<void> {
      owner = null;
      records = new Map();
      epoch += 1;
      return inOrder(() => removeExcept(null));
    },

    read(userId: string, name: string): OfflineRecord | null {
      return owner === userId ? (records.get(name) ?? null) : null;
    },

    /** Arkada yazar. Sahip bu arada değiştiyse hiçbir şey yazılmaz. */
    write(userId: string, name: string, data: unknown): void {
      if (owner !== userId) return;
      const record = { savedAt: now(), data };
      records.set(name, record);
      const mine = epoch;
      inOrder(async () => {
        if (mine === epoch) await storage.setItem(`${PREFIX}${userId}:${name}`, encodeRecord(userId, record));
      });
    },
  };
}
