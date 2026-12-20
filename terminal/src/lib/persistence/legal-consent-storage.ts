const LEGAL_CONSENT_STORAGE_KEY = 'vexel.legal-consent.v1';
export const LEGAL_CONSENT_VERSION = '2026-12-v1';

interface StoredConsent {
  version: string;
  acceptedAt: number;
}

/** Returns true if the user has already accepted the current Vexel Terms & Privacy notice. */
export function hasAcceptedLegalConsent(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(LEGAL_CONSENT_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<StoredConsent>;
    return parsed.version === LEGAL_CONSENT_VERSION && typeof parsed.acceptedAt === 'number';
  } catch {
    return false;
  }
}

/** Persists first-time Terms & Privacy acceptance so returning launches skip the prompt. */
export function acceptLegalConsent(): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: StoredConsent = { version: LEGAL_CONSENT_VERSION, acceptedAt: Date.now() };
    window.localStorage.setItem(LEGAL_CONSENT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

/** Resets stored legal acceptance (used by tests or explicit reset flows). */
export function resetLegalConsent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGAL_CONSENT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
