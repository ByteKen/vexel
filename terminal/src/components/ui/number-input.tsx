import { useState } from 'react';
import {
  commitNumberDraft,
  isAllowedNumericDraft,
  parseLiveNumberDraft,
  stepNumberValue,
} from '@/lib/number-input-utils';
import type { InputHTMLAttributes } from 'react';

export interface NumberInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue' | 'onChange' | 'step' | 'min' | 'max'> {
  value: number;
  onValueChange: (val: number) => void;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  formatValue?: (val: number) => string;
}

/**
 * Controlled numeric text input that preserves an editable local string draft while focused
 * so users can freely clear/delete the existing value before typing a new number, then clamps
 * or restores cleanly on blur/Enter and supports ArrowUp/ArrowDown stepping.
 */
export function NumberInput({
  value,
  onValueChange,
  min,
  max,
  step = 1,
  integer = false,
  formatValue,
  onFocus,
  onBlur,
  onKeyDown,
  ...rest
}: NumberInputProps) {
  const format = (n: number) => (formatValue ? formatValue(n) : String(n));
  const externalText = format(value);
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(externalText);
  const allowNegative = min === undefined || min < 0;

  const commit = (raw: string) => {
    const next = commitNumberDraft(raw, value, { min, max, integer });
    if (next !== value) onValueChange(next);
    setDraft(format(next));
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      autoComplete="off"
      spellCheck={false}
      value={focused ? draft : externalText}
      onFocus={(e) => {
        setFocused(true);
        setDraft(externalText);
        onFocus?.(e);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        if (!isAllowedNumericDraft(raw, { allowNegative, integer })) return;
        setDraft(raw);
        const live = parseLiveNumberDraft(raw, { min, max, integer });
        if (live !== null && live !== value) onValueChange(live);
      }}
      onBlur={(e) => {
        commit(draft);
        setFocused(false);
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const base = commitNumberDraft(draft, value, { min, max, integer });
          const next = stepNumberValue(base, e.key === 'ArrowUp' ? 1 : -1, { step, min, max, integer });
          setDraft(format(next));
          if (next !== value) onValueChange(next);
        } else if (e.key === 'Enter') {
          commit(draft);
        } else if (e.key === 'Escape') {
          setDraft(externalText);
          setFocused(false);
          e.currentTarget.blur();
        }
        onKeyDown?.(e);
      }}
    />
  );
}
