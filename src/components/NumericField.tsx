import { useEffect, useState } from 'react';

interface NumericFieldProps {
  value: number;
  onChange: (val: number) => void;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
}

/**
 * Editable numeric input that lets users freely backspace/clear the field
 * and type any new number without snapping back to min/default mid-keystroke.
 * Valid values commit live; out-of-range or empty inputs clamp/revert on blur or Enter.
 */
export function NumericField({
  value,
  onChange,
  min,
  max,
  step,
  integer = false,
  disabled = false,
  className = '',
  placeholder,
}: NumericFieldProps) {
  const [draft, setDraft] = useState<string>(String(value));
  const [focused, setFocused] = useState(false);

  // Sync external value changes (presets, auto-calc) only when user is not actively typing
  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const clampAndRound = (rawNum: number): number => {
    let n = integer ? Math.round(rawNum) : rawNum;
    if (min !== undefined && n < min) n = min;
    if (max !== undefined && n > max) n = max;
    return n;
  };

  const commitIfValid = (text: string) => {
    const trimmed = text.trim();
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
      setDraft(String(value));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const finalVal = clampAndRound(parsed);
    onChange(finalVal);
    setDraft(String(finalVal));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);

    const trimmed = raw.trim();
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;

    // Live-update parent only when the typed value is already within allowed bounds
    const inMin = min === undefined || parsed >= min;
    const inMax = max === undefined || parsed <= max;
    if (inMin && inMax) {
      onChange(integer ? Math.round(parsed) : parsed);
    }
  };

  return (
    <input
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      dir="ltr"
      disabled={disabled}
      placeholder={placeholder}
      value={draft}
      onFocus={(e) => {
        setFocused(true);
        e.target.select();
      }}
      onChange={handleChange}
      onBlur={() => {
        setFocused(false);
        commitIfValid(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitIfValid(draft);
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          setDraft(String(value));
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const inc = step ?? (integer ? 1 : 0.1);
          const base = draft.trim() === '' || !Number.isFinite(Number(draft)) ? value : Number(draft);
          const next = clampAndRound(base + (e.key === 'ArrowUp' ? inc : -inc));
          const rounded = integer ? next : Number(next.toFixed(4));
          setDraft(String(rounded));
          onChange(rounded);
        }
      }}
      className={className}
    />
  );
}
