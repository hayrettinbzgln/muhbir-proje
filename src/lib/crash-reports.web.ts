/** Web'de çökme takibi yok: Sentry pakete girmez. */
export const crashReportsEnabled = false;

export function setCrashScreen(_screen: string): void {}

export function reportScreenError(_error: unknown): void {}
