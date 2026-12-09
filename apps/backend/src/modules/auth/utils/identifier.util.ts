export const ETHIOPIAN_PHONE_REGEX = /^(\+251|0)[79][0-9]{8}$/;
export const ETHIOPIAN_CONTACT_PHONE_REGEX = /^(\+251|0)[179][0-9]{8}$/;

/**
 * Normalizes an email address to lowercase trimmed canonical form.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Normalizes an Ethiopian mobile or landline number (01.../07.../09... or +251...) to E.164 (+251...).
 */
export function normalizeEthiopianContactPhone(phone: string): string {
  const trimmed = phone.trim();
  if (trimmed.startsWith('0') && trimmed.length === 10) {
    return `+251${trimmed.slice(1)}`;
  }
  return trimmed;
}

/**
 * Normalizes an Ethiopian mobile number (09.../07... or +2519.../+2517...) to E.164 (+251...).
 */
export function normalizeEthiopianPhone(phone: string): string {
  return normalizeEthiopianContactPhone(phone);
}

export type NormalizedIdentifier =
  | { kind: 'email'; value: string }
  | { kind: 'phone'; value: string };

/**
 * Normalizes a login/verification identifier into either canonical email or E.164 Ethiopian phone.
 */
export function normalizeIdentifier(identifier: string): NormalizedIdentifier {
  const trimmed = identifier.trim();
  if (ETHIOPIAN_PHONE_REGEX.test(trimmed)) {
    return {
      kind: 'phone',
      value: normalizeEthiopianPhone(trimmed),
    };
  }
  return {
    kind: 'email',
    value: normalizeEmail(trimmed),
  };
}
