// Expo Push API. Hata metinlerinde push token geçebilir: yalnızca hata kodu ve HTTP durumu dışarı verilir.
// Kaynak: https://docs.expo.dev/push-notifications/sending-notifications/

import { RETRY_WAITS_MS } from './config.ts';

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  sound: 'default';
  ttl: number;
  /** Aynı konunun telefonda duran eskisinin yerine geçer */
  collapseId: string;
  threadId: string;
}

export type Ticket = { ok: true; id: string } | { ok: false; error: string; retry: boolean };
export type Receipt = { ok: boolean; error: string | null };

export interface ExpoClient {
  /** Her ileti için aynı sırada bir sonuç; istek bütünüyle başarısızsa hepsi hata olur */
  send: (messages: PushMessage[]) => Promise<Ticket[]>;
  receipts: (ids: string[]) => Promise<Record<string, Receipt>>;
}

const TIMEOUT_MS = 20_000;

class ExpoError extends Error {
  constructor(message: string, readonly retry: boolean) {
    super(message);
  }
}

interface Reply {
  status?: string;
  id?: string;
  details?: { error?: string };
}

const errorCode = (reply: Reply) => reply.details?.error ?? 'unknown_error';

export function expoClient(accessToken: string | null, pause: (ms: number) => Promise<void>, fetcher: typeof fetch = fetch): ExpoClient {
  async function post(path: string, body: unknown): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetcher(`https://exp.host/--/api/v2/push/${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) return ((await res.json()) as { data?: unknown }).data;
      await res.body?.cancel();
      const retry = res.status === 429 || res.status >= 500;
      if (!retry || attempt >= RETRY_WAITS_MS.length) throw new ExpoError(`http_${res.status}`, retry);
      await pause(RETRY_WAITS_MS[attempt]);
    }
  }

  return {
    async send(messages) {
      let data: unknown;
      try {
        data = await post('send', messages);
      } catch (err) {
        // Bağlantı kopması ya da zaman aşımı: ileti gitmiş olabilir, ikinci kez gönderilmez
        const failure = err instanceof ExpoError ? { error: err.message, retry: err.retry } : { error: 'unknown_outcome', retry: false };
        return messages.map(() => ({ ok: false, ...failure }));
      }
      const replies = Array.isArray(data) ? (data as Reply[]) : [];
      return messages.map((_, i): Ticket => {
        const reply = replies[i];
        if (!reply) return { ok: false, error: 'unknown_outcome', retry: false };
        if (reply.status === 'ok' && reply.id) return { ok: true, id: reply.id };
        const error = errorCode(reply);
        return { ok: false, error, retry: error === 'MessageRateExceeded' };
      });
    },

    async receipts(ids) {
      const data = ((await post('getReceipts', { ids })) ?? {}) as Record<string, Reply>;
      return Object.fromEntries(
        Object.entries(data).map(([id, reply]) => [id, { ok: reply.status === 'ok', error: reply.status === 'ok' ? null : errorCode(reply) }]),
      );
    },
  };
}
