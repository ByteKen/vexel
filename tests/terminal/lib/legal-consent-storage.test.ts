import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  acceptLegalConsent, hasAcceptedLegalConsent, LEGAL_CONSENT_VERSION, resetLegalConsent,
} from '@/lib/persistence/legal-consent-storage';

function makeMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => { map.delete(k); },
    setItem: (k, v) => { map.set(k, String(v)); },
  };
}

describe('legal-consent-storage', () => {
  const origWindow = globalThis.window;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { localStorage: makeMemoryStorage() },
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow });
  });

  it('defaults to false for first-time users and persists acceptance across calls', () => {
    expect(hasAcceptedLegalConsent()).toBe(false);
    acceptLegalConsent();
    expect(hasAcceptedLegalConsent()).toBe(true);
    resetLegalConsent();
    expect(hasAcceptedLegalConsent()).toBe(false);
  });

  it('re-prompts if stored consent version is outdated or malformed', () => {
    window.localStorage.setItem('vexel.legal-consent.v1', JSON.stringify({ version: 'old-v0', acceptedAt: 123 }));
    expect(hasAcceptedLegalConsent()).toBe(false);
    window.localStorage.setItem('vexel.legal-consent.v1', '{bad-json');
    expect(hasAcceptedLegalConsent()).toBe(false);
    window.localStorage.setItem('vexel.legal-consent.v1', JSON.stringify({ version: LEGAL_CONSENT_VERSION, acceptedAt: 456 }));
    expect(hasAcceptedLegalConsent()).toBe(true);
  });
});
