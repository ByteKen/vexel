import { describe, expect, it } from 'vitest';
import {
  commitNumberDraft,
  isAllowedNumericDraft,
  parseLiveNumberDraft,
  stepNumberValue,
} from '@/lib/number-input-utils';

describe('number-input-utils', () => {
  it('allows clearing to empty and typing intermediate decimal or negative drafts', () => {
    expect(isAllowedNumericDraft('', { allowNegative: false, integer: false })).toBe(true);
    expect(isAllowedNumericDraft('0.', { allowNegative: false, integer: false })).toBe(true);
    expect(isAllowedNumericDraft('.25', { allowNegative: false, integer: false })).toBe(true);
    expect(isAllowedNumericDraft('-', { allowNegative: true, integer: true })).toBe(true);
    expect(isAllowedNumericDraft('-', { allowNegative: false, integer: false })).toBe(false);
    expect(isAllowedNumericDraft('1.5', { allowNegative: false, integer: true })).toBe(false);
    expect(isAllowedNumericDraft('12abc', { allowNegative: true, integer: false })).toBe(false);
  });

  it('defers live commits on empty or below-min partial drafts so users can delete and retype freely', () => {
    expect(parseLiveNumberDraft('', { min: 100 })).toBeNull();
    expect(parseLiveNumberDraft('-', { min: -200, max: 200 })).toBeNull();
    expect(parseLiveNumberDraft('25', { min: 100 })).toBeNull();
    expect(parseLiveNumberDraft('25000', { min: 100 })).toBe(25000);
    expect(parseLiveNumberDraft('0.5', { min: 0.05, max: 20 })).toBe(0.5);
  });

  it('restores fallback on empty blur and clamps out-of-range commits cleanly', () => {
    expect(commitNumberDraft('', 10_000, { min: 100 })).toBe(10_000);
    expect(commitNumberDraft('-', 0, { min: -200, max: 200, integer: true })).toBe(0);
    expect(commitNumberDraft('50', 10_000, { min: 100, max: 500_000 })).toBe(100);
    expect(commitNumberDraft('999', 20, { min: 1, max: 500, integer: true })).toBe(500);
    expect(commitNumberDraft('14.6', 14, { min: 1, max: 500, integer: true })).toBe(15);
  });

  it('steps cleanly by fractional increments without floating-point drift', () => {
    expect(stepNumberValue(0.1, 1, { step: 0.2, min: 0 })).toBe(0.3);
    expect(stepNumberValue(0.5, -1, { step: 0.25, min: 0.25 })).toBe(0.25);
    expect(stepNumberValue(0.25, -1, { step: 0.25, min: 0.25 })).toBe(0.25);
    expect(stepNumberValue(10, 1, { step: 5, max: 12, integer: true })).toBe(12);
  });
});
