import { errorMessage, isNetworkError } from './error-utils.ts';

/**
 * Hata bildiriminin süzgeci. Sentry'ye giden kayıt burada izin listesiyle YENİDEN kurulur: listede olmayan hiçbir alan gitmez.
 * Kullanıcı kimliği, ad, e-posta, şehir, kelime ve site hiçbir alana yazılmaz. Paket import edilmez (node ile denenir).
 */

/** Aynı hata bir oturumda en çok bu kadar kez gider */
export const MAX_SAME_ERROR = 5;
/** Geliştirmede yalnızca bu adı taşıyan hatalar gider */
export const TEST_ERROR_NAME = 'DenemeHatasi';

const MAX_TEXT = 500;

export type CrashFrame = {
  filename?: string;
  abs_path?: string;
  function?: string;
  lineno?: number;
  colno?: number;
  in_app?: boolean;
  platform?: string;
  module?: string;
  instruction_addr?: string;
  image_addr?: string;
  addr_mode?: string;
};
export type CrashException = {
  type?: string;
  value?: string;
  mechanism?: { type: string; handled?: boolean };
  stacktrace?: { frames?: CrashFrame[] };
};
/** Sentry olayının baktığımız alanları; gelen olayda başka alanlar da olabilir, onlar atılır. */
export type CrashEvent = {
  event_id?: string;
  timestamp?: number;
  platform?: string;
  level?: string;
  release?: string;
  environment?: string;
  sdk?: unknown;
  exception?: { values?: CrashException[] };
  debug_meta?: { images?: object[] };
  contexts?: Record<string, Record<string, unknown> | undefined>;
  tags?: Record<string, unknown>;
};

/** Metindeki kimlik taşıyabilecek parçaları kapatır. */
export function maskText(text: string): string {
  return (
    text
      // Adresin sorgu ve parça kısmı ile içindeki kullanıcı adı
      .replace(/\b([a-z][a-z0-9+.-]*:\/\/)([^\s"'<>]*)/gi, (_, scheme: string, rest: string) => {
        const [path, ...query] = rest.split(/(?=[?#])/);
        return scheme + path.replace(/^[^/@]*@/, '') + (query.length > 0 ? '?[gizli]' : '');
      })
      .replace(/\beyJ[\w-]+(\.[\w-]*){1,2}/g, '[jwt]')
      .replace(/\bExpo(nent)?PushToken\[[^\]]*\]?/g, '[push]')
      .replace(/[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+/gu, '[e-posta]')
      .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[uuid]')
      // Cihaz bildirim adresi gibi uzun onaltılık diziler
      .replace(/\b[0-9a-f]{32,}\b/gi, '[kod]')
      .slice(0, MAX_TEXT)
  );
}

/** Dosya yolu: sorgu kısmı ve bilgisayarın ya da telefonun kendi klasörleri (kullanıcı adı içerebilir) atılır. */
export function cleanPath(path: string): string {
  const plain = path.replace(/\\/g, '/').replace(/(\/\/&|[?#]).*$/, '');
  const modules = plain.lastIndexOf('node_modules/');
  if (modules >= 0) return plain.slice(modules);
  const source = plain.lastIndexOf('/src/');
  if (source >= 0) return plain.slice(source + 1);
  // Paketin kendisi: "app:///main.jsbundle"
  if (/^app:\/\/\/[^/]+$/.test(plain)) return plain;
  return plain.slice(plain.lastIndexOf('/') + 1);
}

/** Yalnızca değeri olan alanları taşır. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

const text = (value: unknown) => (typeof value === 'string' ? maskText(value) : undefined);
const path = (value: unknown) => (typeof value === 'string' ? cleanPath(value) : undefined);

/** Yerel değişkenler (`vars`) ve kaynak satırları (`context_line`…) listede olmadığı için gitmez. */
function scrubFrame(frame: CrashFrame): CrashFrame {
  return compact({
    filename: path(frame.filename),
    abs_path: path(frame.abs_path),
    function: text(frame.function),
    lineno: frame.lineno,
    colno: frame.colno,
    in_app: frame.in_app,
    platform: frame.platform,
    module: text(frame.module),
    instruction_addr: frame.instruction_addr,
    image_addr: frame.image_addr,
    addr_mode: frame.addr_mode,
  });
}

function scrubException({ type, value, mechanism, stacktrace }: CrashException): CrashException {
  return compact({
    type: text(type),
    value: text(value),
    mechanism: mechanism ? compact({ type: mechanism.type, handled: mechanism.handled }) : undefined,
    stacktrace: stacktrace ? { frames: stacktrace.frames?.map(scrubFrame) } : undefined,
  });
}

/** Kaynak haritasını bulmaya yarayan kimlikler; kişiyle ilgisi yoktur, maskelenirse satır numaraları çözülemez. */
function scrubImage(image: Record<string, unknown>): object {
  const { type, debug_id, image_addr, image_size, arch } = image;
  return compact({ type, debug_id, image_addr, image_size, arch, code_file: path(image.code_file) });
}

function scrubContexts(contexts: NonNullable<CrashEvent['contexts']>) {
  const { device, os } = contexts;
  return compact({
    // Cihaz adı (`name`) ve kimliği (`id`) alınmaz
    device: device ? compact({ model: text(device.model), family: text(device.family) }) : undefined,
    os: os ? compact({ name: text(os.name), version: text(os.version) }) : undefined,
  });
}

/** Ekranın kalıp adı: "site/[id]". Kalıba benzemeyen değer (adres, sorgu) etiket olmaz. */
export function screenPattern(segments: readonly string[]): string {
  const pattern = segments.join('/') || 'index';
  return /^[a-z0-9()[\]/+_-]{1,100}$/i.test(pattern) ? pattern : 'bilinmiyor';
}

/** Süzülmüş yeni olay; hata taşımayan kayıt (düz mesaj) gitmez. */
export function scrubEvent(event: CrashEvent): CrashEvent | null {
  const values = event.exception?.values ?? [];
  if (values.length === 0) return null;
  const screen = event.tags?.ekran;
  return compact({
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    release: event.release,
    environment: event.environment,
    sdk: event.sdk,
    exception: { values: values.map(scrubException) },
    debug_meta: event.debug_meta?.images
      ? { images: event.debug_meta.images.map((image) => scrubImage(image as Record<string, unknown>)) }
      : undefined,
    contexts: event.contexts ? scrubContexts(event.contexts) : undefined,
    tags: typeof screen === 'string' ? { ekran: screenPattern([screen]) } : undefined,
  });
}

/** Uygulamanın kendi iptal ettiği istek */
export function isAbortError(error: unknown): boolean {
  if (typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError') return true;
  return /^(AbortError|aborted)\b|operation was aborted|(signal|request) (is|was) aborted/i.test(errorMessage(error));
}

const isExpected = (error: unknown) => isNetworkError(error) || isAbortError(error);

type Gate = { development: boolean };

/** Olayı gönderilecek hâle getirir ya da eler (null). Sayaç oturum boyunca durur. */
export function createCrashFilter({ development }: Gate) {
  const sent = new Map<string, number>();

  return (event: CrashEvent, original?: unknown): CrashEvent | null => {
    const values = event.exception?.values ?? [];
    if (development && !values.some((e) => e.type === TEST_ERROR_NAME)) return null;
    // Asıl hata başka bir hatayla sarılmış olabilir
    if (isExpected(original) || values.some((e) => isExpected({ name: e.type, message: e.value }))) return null;

    const clean = scrubEvent(event);
    if (!clean) return null;
    const key = JSON.stringify(
      clean.exception?.values?.map(({ type, value, stacktrace }) => [type, value, stacktrace?.frames?.at(-1)]),
    );
    const count = sent.get(key) ?? 0;
    if (count >= MAX_SAME_ERROR) return null;
    sent.set(key, count + 1);
    return clean;
  };
}
