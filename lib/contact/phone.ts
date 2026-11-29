/** Digits only, max 10 (US). Strips a leading country-code `1` when 11 digits. */
export function normalizePhoneDigits(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) {
    return digits.slice(1);
  }
  return digits.slice(0, 10);
}

/**
 * Formats as the user types into `(XXX) XXX-XXXX`.
 * Incomplete values stay partially formatted so backspacing feels natural.
 */
export function formatPhoneInput(value: string): string {
  const digits = normalizePhoneDigits(value);
  if (digits.length === 0) return '';
  if (digits.length < 4) return `(${digits}`;
  if (digits.length < 7) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export function isCompleteUsPhone(value: string): boolean {
  return normalizePhoneDigits(value).length === 10;
}

/** Canonical display/storage form once a number is complete. */
export function formatUsPhone(value: string): string {
  const digits = normalizePhoneDigits(value);
  if (digits.length !== 10) return value.trim();
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}
