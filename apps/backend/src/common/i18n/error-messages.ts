import type { LanguageCode } from '../../database/database.types';

const AMHARIC_ERROR_MESSAGES: Record<string, string> = {
  VALIDATION_ERROR: 'የገባው መረጃ ትክክል አይደለም።',
  BAD_REQUEST: 'ልክ ያልሆነ ጥያቄ ነው።',
  UNAUTHORIZED: 'ማረጋገጫ ያስፈልጋል ወይም ልክ አይደለም።',
  INVALID_CREDENTIALS: 'መለያ ወይም የይለፍ ቃል ትክክል አይደለም።',
  TOKEN_EXPIRED: 'የመግቢያ ጊዜው አልፏል። እባክዎ እንደገና ይግቡ።',
  INVALID_OR_REVOKED_REFRESH_TOKEN: 'የማደሻ ቶከኑ ልክ አይደለም ወይም ተሰርዟል።',
  FORBIDDEN: 'ይህን ተግባር ለማከናወን ፈቃድ የለዎትም።',
  FORBIDDEN_ROLE: 'የተጠቃሚ ሚናዎ ይህን ተግባር አይፈቅድም።',
  CROSS_TENANT_ACCESS: 'የሌላ አጓጓዥ ድርጅት መረጃ መድረስ አይቻልም።',
  ACCOUNT_NOT_VERIFIED: 'መለያዎ ገና አልተረጋገጠም። እባክዎ መለያዎን ያረጋግጡ።',
  ACCOUNT_SUSPENDED: 'መለያዎ ታግዷል። እባክዎ አስተዳዳሪውን ያነጋግሩ።',
  ACCOUNT_INACTIVE: 'መለያዎ ቦዝኗል። እባክዎ አስተዳዳሪውን ያነጋግሩ።',
  OPERATOR_NOT_APPROVED: 'የአጓጓዥ ድርጅትዎ ገና አልጸደቀም።',
  NOT_FOUND: 'የተጠየቀው መረጃ አልተገኘም።',
  ACCOUNT_EXISTS: 'በዚህ ኢሜይል ወይም ስልክ ቁጥር የተመዘገበ መለያ አለ።',
  INVALID_OR_EXPIRED_OTP: 'የማረጋገጫ ኮዱ ልክ አይደለም ወይም ጊዜው አልፏል።',
  INVALID_OR_EXPIRED_RESET_TOKEN: 'የይለፍ ቃል ማደሻ ቶከኑ ልክ አይደለም ወይም ጊዜው አልፏል።',
  RATE_LIMIT_EXCEEDED: 'በጣም ብዙ ሙከራዎች ተደርገዋል። እባክዎ ትንሽ ቆይተው ይሞክሩ።',
  INTERNAL_SERVER_ERROR: 'ያልተጠበቀ የውስጥ ስህተት ተከስቷል።',
};

/**
 * Resolves preferred response language ('en' | 'am') from an incoming Accept-Language header.
 */
export function resolveAcceptLanguage(
  rawHeader?: string | string[] | null,
): LanguageCode {
  const value = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (typeof value === 'string' && value.trim().toLowerCase().startsWith('am')) {
    return 'am';
  }
  return 'en';
}

/**
 * Returns the localized Amharic error message when Accept-Language is 'am' and a translation exists.
 */
export function localizeErrorMessage(
  code: string,
  defaultMessage: string,
  language: LanguageCode,
): string {
  if (language === 'am') {
    return AMHARIC_ERROR_MESSAGES[code] ?? defaultMessage;
  }
  return defaultMessage;
}
