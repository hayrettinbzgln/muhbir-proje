// send-notifications akışı: üret → sahiplen → gönder → sonucu yaz → makbuzları denetle.
// Ağ ve veritabanı dışarıdan verilir; testte sahtesi kullanılır. Rapora token, başlık ve metin girmez, yalnızca sayılar.

import {
  DAILY_LIMIT,
  MAX_ATTEMPTS,
  MAX_SEPARATE,
  PUSH_CHUNK,
  RECEIPT_AFTER_MS,
  RECEIPT_CHUNK,
  RUN_DEADLINE_MS,
  TICKET_MAX_AGE_MS,
  TTL_SECONDS,
} from './config.ts';
import type { ExpoClient, PushMessage, Ticket } from './expo.ts';
import { scheduleFor, type QuietHours } from './schedule.ts';

export interface NotificationUser extends QuietHours {
  user_id: string;
}

export interface ClaimedItem {
  id: string;
  type: 'keyword' | 'source' | 'city_digest' | 'city_instant';
  topic_key: string;
  topic_name: string;
  title: string;
  body: string;
  article_count: number;
  /** Bu tur dahil kaçıncı deneme */
  attempts: number;
}

export interface ClaimedUser {
  user_id: string;
  sent_today: number;
  devices: { id: string; token: string }[];
  items: ClaimedItem[];
}

export type Schedule = Record<string, { at: string; digest_at: string }>;

export interface ItemResult {
  id: string;
  status: 'sent' | 'skipped' | 'failed' | 'retry';
  push_id: string | null;
  error: string | null;
}

export interface StoredTicket {
  id: string;
  device_id: string;
  created_at: string;
}

export interface Deps {
  now: () => number;
  newId: () => string;
  expo: ExpoClient;
  loadUsers: () => Promise<NotificationUser[]>;
  build: (schedule: Schedule) => Promise<Record<string, number>>;
  claim: (schedule: Schedule) => Promise<ClaimedUser[]>;
  record: (items: ItemResult[], tickets: { id: string; device_id: string }[], deadDevices: string[]) => Promise<void>;
  loadTickets: (before: Date, limit: number) => Promise<StoredTicket[]>;
  deleteTickets: (ids: string[]) => Promise<void>;
  deleteDevices: (ids: string[]) => Promise<void>;
}

/** Telefona gidecek tek bildirim; birden çok kaydı birlikte taşıyabilir */
export interface Push {
  id: string;
  items: ClaimedItem[];
  title: string;
  body: string;
  topic: string;
}

export function safeMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String((err as { message?: unknown } | null)?.message ?? err);
  return message
    .replace(/Expo(nent)?PushToken\[[^\]]*\]/g, '[token]')
    .replace(/https?:\/\/\S+/g, '[adres]')
    .slice(0, 200);
}

/** Bir kullanıcının bu turdaki bildirimleri: toplu mu ayrı mı, günlük sınır kaldı mı */
export function planPushes(user: ClaimedUser, newId: () => string): { pushes: Push[]; skipped: ItemResult[] } {
  const skip = (items: ClaimedItem[], error: string): ItemResult[] =>
    items.map((item) => ({ id: item.id, status: 'skipped', push_id: null, error }));
  if (user.devices.length === 0) return { pushes: [], skipped: skip(user.items, 'no_device') };

  const pushes: Push[] =
    user.items.length > MAX_SEPARATE
      ? [{
          id: newId(),
          items: user.items,
          title: `${user.items.length} konuda ${user.items.reduce((sum, item) => sum + item.article_count, 0)} yeni haber`,
          body: user.items.map((item) => (item.type === 'city_digest' ? `${item.topic_name} özeti` : item.topic_name)).join(', '),
          topic: 'toplu',
        }]
      : user.items.map((item) => ({ id: newId(), items: [item], title: item.title, body: item.body, topic: item.topic_key }));

  const left = Math.max(0, DAILY_LIMIT - user.sent_today);
  return { pushes: pushes.slice(0, left), skipped: skip(pushes.slice(left).flatMap((p) => p.items), 'daily_limit') };
}

export function toMessage(push: Push, token: string): PushMessage {
  return {
    to: token,
    title: push.title,
    body: push.body,
    data: { notificationId: push.items[0].id, bundle: push.items.length > 1 },
    sound: 'default',
    ttl: TTL_SECONDS,
    collapseId: push.topic,
    threadId: push.topic,
  };
}

/** Bir bildirimin bütün telefonlardaki sonucundan kayıtların sonucu: bir telefona bile gittiyse gönderilmiş sayılır */
export function resultOf(push: Push, tickets: Ticket[]): ItemResult[] {
  const failures = tickets.filter((t) => !t.ok);
  const delivered = failures.length < tickets.length;
  const retryable = !delivered && failures.some((t) => t.retry);
  const onlyDead = !delivered && failures.every((t) => t.error === 'DeviceNotRegistered');
  return push.items.map((item) => {
    if (delivered) return { id: item.id, status: 'sent', push_id: push.id, error: null };
    if (onlyDead) return { id: item.id, status: 'skipped', push_id: null, error: 'no_device' };
    const again = retryable && item.attempts < MAX_ATTEMPTS;
    return { id: item.id, status: again ? 'retry' : 'failed', push_id: null, error: failures[0]?.error ?? null };
  });
}

interface Outgoing {
  push: Push;
  deviceId: string;
  message: PushMessage;
}

async function deliver(deps: Deps, users: ClaimedUser[]) {
  const results: ItemResult[] = [];
  const outgoing: Outgoing[] = [];
  const pushes: Push[] = [];
  for (const user of users) {
    const plan = planPushes(user, deps.newId);
    results.push(...plan.skipped);
    pushes.push(...plan.pushes);
    for (const push of plan.pushes) {
      for (const device of user.devices) outgoing.push({ push, deviceId: device.id, message: toMessage(push, device.token) });
    }
  }

  const byPush = new Map<string, Ticket[]>();
  const tickets: { id: string; device_id: string }[] = [];
  const dead = new Set<string>();
  for (let i = 0; i < outgoing.length; i += PUSH_CHUNK) {
    const chunk = outgoing.slice(i, i + PUSH_CHUNK);
    const replies = await deps.expo.send(chunk.map((o) => o.message));
    for (const [j, ticket] of replies.entries()) {
      const { push, deviceId } = chunk[j];
      byPush.set(push.id, [...(byPush.get(push.id) ?? []), ticket]);
      if (ticket.ok) tickets.push({ id: ticket.id, device_id: deviceId });
      else if (ticket.error === 'DeviceNotRegistered') dead.add(deviceId);
    }
  }
  for (const push of pushes) results.push(...resultOf(push, byPush.get(push.id) ?? []));
  await deps.record(results, tickets, [...dead]);
  return { results, messages: outgoing.length, deadDevices: dead.size };
}

async function checkReceipts(deps: Deps) {
  const now = deps.now();
  const report = { checked: 0, receiptErrors: {} as Record<string, number>, deadDevices: 0 };
  const stored = await deps.loadTickets(new Date(now - RECEIPT_AFTER_MS), RECEIPT_CHUNK);
  if (stored.length === 0) return report;

  const receipts = await deps.expo.receipts(stored.map((t) => t.id));
  const done: string[] = [];
  const dead = new Set<string>();
  for (const ticket of stored) {
    const receipt = receipts[ticket.id];
    if (!receipt) {
      // Makbuz henüz hazır değilse sonraki tura kalır; bir günü geçtiyse artık gelmez
      if (now - Date.parse(ticket.created_at) > TICKET_MAX_AGE_MS) done.push(ticket.id);
      continue;
    }
    report.checked += 1;
    done.push(ticket.id);
    if (receipt.error) {
      report.receiptErrors[receipt.error] = (report.receiptErrors[receipt.error] ?? 0) + 1;
      if (receipt.error === 'DeviceNotRegistered') dead.add(ticket.device_id);
    }
  }
  if (done.length > 0) await deps.deleteTickets(done);
  if (dead.size > 0) await deps.deleteDevices([...dead]);
  report.deadDevices = dead.size;
  return report;
}

export async function run(deps: Deps) {
  const started = deps.now();
  const errors: string[] = [];
  const counts = { sent: 0, skipped: 0, failed: 0, retry: 0 };
  let built: Record<string, number> = {};
  let messages = 0;
  let deadDevices = 0;

  try {
    const users = await deps.loadUsers();
    const schedule: Schedule = Object.fromEntries(users.map((u) => [u.user_id, scheduleFor(started, u)]));
    built = await deps.build(schedule);
    while (deps.now() - started < RUN_DEADLINE_MS) {
      const claimed = await deps.claim(schedule);
      if (claimed.length === 0) break;
      const round = await deliver(deps, claimed);
      for (const result of round.results) counts[result.status] += 1;
      messages += round.messages;
      deadDevices += round.deadDevices;
      // Yeniden denenecek kayıt varsa sonraki tur beklenir; hemen alınırsa denemeler aynı dakikada biter
      if (round.results.some((r) => r.status === 'retry')) break;
    }
  } catch (err) {
    errors.push(`gönderim: ${safeMessage(err)}`);
  }

  let receipts = { checked: 0, receiptErrors: {} as Record<string, number>, deadDevices: 0 };
  try {
    receipts = await checkReceipts(deps);
  } catch (err) {
    errors.push(`makbuz: ${safeMessage(err)}`);
  }

  return {
    ok: errors.length === 0 && counts.failed === 0,
    built,
    messages,
    ...counts,
    receipts: receipts.checked,
    receiptErrors: receipts.receiptErrors,
    deadDevices: deadDevices + receipts.deadDevices,
    errors,
    durationMs: deps.now() - started,
  };
}
