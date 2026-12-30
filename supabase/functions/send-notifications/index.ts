// send-notifications: bekleyen bildirimleri üretir, Expo üzerinden telefonlara gönderir, makbuzları denetler.
// pg_cron + pg_net 15 dakikada bir çağırır; kullanıcı isteğiyle çalışmaz. Kuralların sayıları config.ts'te.
//
// ÖNEMLİ: verify_jwt = false ile yüklenir (pg_cron JWT göndermez). Yetki kontrolü ingest-news ile aynıdır:
// x-ingest-secret başlığı Vault'taki değerle verify_ingest_secret() üzerinden karşılaştırılır.
// İsteğe bağlı secret: EXPO_ACCESS_TOKEN (Expo hesabında "enhanced security" açılırsa gerekir).

import { serviceClient } from '../_shared/clients.ts';
import { TOPIC_GAP_HOURS, USERS_PER_CLAIM } from './config.ts';
import { expoClient } from './expo.ts';
import { run, safeMessage, type ClaimedUser, type Deps, type NotificationUser } from './logic.ts';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const db = serviceClient();
/** Adres satırına sığması için kimlikle silme parça parça yapılır */
const ID_CHUNK = 100;

async function deleteByIds(table: 'push_tickets' | 'devices', ids: string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const { error } = await db.from(table).delete().in('id', ids.slice(i, i + ID_CHUNK));
    if (error) throw error;
  }
}

const deps: Deps = {
  now: () => Date.now(),
  newId: () => crypto.randomUUID(),
  expo: expoClient(Deno.env.get('EXPO_ACCESS_TOKEN')?.trim() || null, (ms) => new Promise((resolve) => setTimeout(resolve, ms))),

  async loadUsers() {
    const { data, error } = await db.rpc('notification_users');
    if (error) throw error;
    return (data ?? []) as NotificationUser[];
  },
  async build(schedule) {
    const { data, error } = await db.rpc('build_notifications', { p_schedule: schedule, p_gap: `${TOPIC_GAP_HOURS} hours` });
    if (error) throw error;
    return data as Record<string, number>;
  },
  async claim(schedule) {
    const { data, error } = await db.rpc('claim_notifications', { p_schedule: schedule, p_users: USERS_PER_CLAIM });
    if (error) throw error;
    return (data ?? []) as ClaimedUser[];
  },
  async record(items, tickets, deadDevices) {
    const { error } = await db.rpc('record_push_round', { p_items: items, p_tickets: tickets, p_dead: deadDevices });
    if (error) throw error;
  },
  async loadTickets(before, limit) {
    const { data, error } = await db
      .from('push_tickets')
      .select('id, device_id, created_at')
      .lt('created_at', before.toISOString())
      .order('created_at')
      .limit(limit);
    if (error) throw error;
    return data;
  },
  deleteTickets: (ids) => deleteByIds('push_tickets', ids),
  deleteDevices: (ids) => deleteByIds('devices', ids),
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  // Biçim uymuyorsa veritabanına hiç gitmeden reddet
  const secret = req.headers.get('x-ingest-secret') ?? '';
  if (!/^[0-9a-f]{64}$/.test(secret)) return json({ error: 'unauthorized' }, 401);
  const { data: valid, error: authError } = await db.rpc('verify_ingest_secret', { p_secret: secret });
  if (authError) {
    console.error(`verify_ingest_secret başarısız: ${authError.message}`);
    return json({ error: 'auth_check_failed' }, 500);
  }
  if (valid !== true) return json({ error: 'unauthorized' }, 401);

  try {
    const result = await run(deps);
    (result.ok ? console.log : console.error)(JSON.stringify({ event: 'send_notifications', ...result }));
    return json(result);
  } catch (err) {
    console.error(`send-notifications başarısız: ${safeMessage(err)}`);
    return json({ error: 'server_error' }, 500);
  }
});
