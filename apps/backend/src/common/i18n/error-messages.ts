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
  OPERATOR_SUSPENDED: 'የአጓጓዥ ድርጅትዎ ታግዷል። አዲስ መስመር፣ አውቶቡስ ወይም ጉዞ ማከል አይቻልም።',
  NOT_FOUND: 'የተጠየቀው መረጃ አልተገኘም።',
  OPERATOR_NOT_FOUND: 'አጓጓዥ ድርጅቱ አልተገኘም።',
  STAFF_NOT_FOUND: 'የሰራተኛ መለያው አልተገኘም።',
  LOCATION_NOT_FOUND: 'ቦታው አልተገኘም።',
  BUS_NOT_FOUND: 'አውቶቡሱ አልተገኘም።',
  ROUTE_NOT_FOUND: 'መስመሩ አልተገኘም።',
  ACCOUNT_EXISTS: 'በዚህ ኢሜይል ወይም ስልክ ቁጥር የተመዘገበ መለያ አለ።',
  OPERATOR_EXISTS: 'በዚህ የንግድ ስም ወይም ፈቃድ ቁጥር የተመዘገበ አጓጓዥ አለ።',
  LOCATION_EXISTS: 'ይህ ከተማ እና መናኸሪያ አስቀድሞ ተመዝግቧል።',
  DUPLICATE_PLATE_NUMBER: 'ይህ የሰሌዳ ቁጥር አስቀድሞ ተመዝግቧል።',
  DUPLICATE_DIRECT_ROUTE: 'ተመሳሳይ መነሻና መድረሻ ያለው ንቁ ቀጥታ መስመር አስቀድሞ አለ።',
  SAME_ORIGIN_DESTINATION: 'የመነሻና የመድረሻ ቦታዎች መለያየት አለባቸው።',
  INACTIVE_LOCATION: 'የተመረጠው ቦታ ንቁ አይደለም።',
  BUS_HAS_ACTIVE_BOOKED_TRIPS: 'ንቁ ቦታ ማስያዝ ባለበት ጉዞ የተመደበ አውቶቡስን ማቦዘን አይቻልም።',
  ROUTE_HAS_ACTIVE_BOOKED_TRIPS: 'ንቁ ቦታ ማስያዝ ባለበት ጉዞ የተመደበ መስመርን ማቦዘን አይቻልም።',
  SEAT_LAYOUT_LOCKED: 'ንቁ ቦታ ማስያዝ ባለበት ጉዞ የተመደበ አውቶቡስ የመቀመጫ አቀማመጥ መቀየር አይቻልም።',
  SEAT_CAPACITY_MISMATCH: 'የመቀመጫዎች ብዛት ከአውቶቡሱ ጠቅላላ አቅም ጋር መመሳሰል አለበት።',
  REJECTION_REASON_REQUIRED: 'አጓጓዥ ጥያቄን ውድቅ ለማድረግ ምክንያት መጻፍ ግዴታ ነው።',
  ALREADY_REVIEWED: 'ይህ የአጓጓዥ ጥያቄ አስቀድሞ ተገምግሟል።',
  BUS_SCHEDULE_OVERLAP: 'አውቶቡሱ በተመረጠው የጊዜ ክልል ውስጥ ሌላ የሚደራረብ ጉዞ ተመድቦበታል።',
  INCOMPATIBLE_BUS_SEAT_MAP: 'ተተኪው አውቶቡስ አስቀድመው የተያዙ ወይም የተመዘገቡ መቀመጫዎችን በሙሉ አያካትትም።',
  TRIP_NOT_FOUND: 'ጉዞው አልተገኘም።',
  TRIP_NOT_BOOKABLE: 'ይህ ጉዞ ለቦታ ማስያዝ ዝግጁ አይደለም ወይም የመዝጊያ ጊዜው አልፏል።',
  PAST_TRAVEL_DATE: 'የጉዞ ቀን ወደፊት ወይም ዛሬ መሆን አለበት።',
  TRIP_ALREADY_FINALIZED: 'ጉዞው አስቀድሞ የመጨረሻ ሁኔታ ላይ ነው።',
  TRIP_NOT_EDITABLE: 'የተሰረዘ ወይም የተጠናቀቀ ጉዞ ማስተካከል አይቻልም።',
  TRIP_NOT_CANCELLABLE: 'ይህን ጉዞ መሰረዝ አይቻልም።',
  STAFF_ALREADY_ASSIGNED: 'ሰራተኛው አስቀድሞ በዚህ ጉዞ ላይ ተመድቧል።',
  ASSIGNMENT_NOT_FOUND: 'የሰራተኛ የጉዞ ምደባ አልተገኘም።',
  ROUTE_INACTIVE: 'የተመረጠው መስመር ንቁ አይደለም።',
  BUS_NOT_ACTIVE: 'የተመረጠው አውቶቡስ ንቁ አይደለም።',
  SEAT_LAYOUT_NOT_FINALIZED: 'የተመረጠው አውቶቡስ የመቀመጫ አቀማመጥ ገና አልተጠናቀቀም።',
  INVALID_DEPARTURE_TIME: 'የመነሻ ሰዓት ወደፊት እና ከመድረሻ ሰዓት በፊት መሆን አለበት።',
  SEATS_UNAVAILABLE: 'ከተመረጡት መቀመጫዎች አንዱ ወይም ከዚያ በላይ አሁን ክፍት አይደሉም።',
  INVALID_SEAT_SELECTION: 'የተመረጡት መቀመጫዎች ልክ አይደሉም ወይም በዚህ ጉዞ ላይ አይገኙም።',
  HOLD_NOT_FOUND: 'የመቀመጫ ማቆያው አልተገኘም።',
  HOLD_EXPIRED: 'የመቀመጫ ማቆያ ጊዜው አልፏል። እባክዎ መቀመጫዎችን እንደገና ይምረጡ።',
  HOLD_NOT_ACTIVE: 'የመቀመጫ ማቆያው አሁን ንቁ አይደለም።',
  HOLD_ALREADY_CONSUMED: 'አስቀድሞ ክፍያ የተፈጸመበት የመቀመጫ ማቆያ መልቀቅ ወይም መጠቀም አይቻልም።',
  BOOKING_NOT_FOUND: 'የቦታ ማስያዝ መረጃው አልተገኘም።',
  BOOKING_ALREADY_EXISTS_FOR_HOLD: 'ለዚህ የመቀመጫ ማቆያ ቦታ ማስያዝ አስቀድሞ ተፈጥሯል።',
  TRAVELER_SEAT_MISMATCH: 'የተጓዦች ዝርዝር ከተያዙት መቀመጫዎች ጋር በአንድ ለአንድ መመሳሰል አለበት።',
  IDEMPOTENCY_KEY_CONFLICT: 'ይህ Idempotency-Key በተለየ የመረጃ ይዘት ቀድሞ ጥቅም ላይ ውሏል።',
  PAYMENT_NOT_FOUND: 'የክፍያ መረጃው አልተገኘም።',
  PAYMENT_GATEWAY_UNAVAILABLE: 'የክፍያ አገልግሎት አቅራቢው በጊዜያዊነት አይገኝም። እባክዎ ትንሽ ቆይተው ይሞክሩ።',
  INVALID_WEBHOOK_SIGNATURE: 'የዌብሁክ ዲጂታል ፊርማ ልክ አይደለም።',
  BOOKING_NOT_PAYABLE: 'ይህ ቦታ ማስያዝ አሁን ክፍያ ሊፈጸምበት አይችልም።',
  TICKET_NOT_FOUND: 'የኤሌክትሮኒክስ ቲኬቱ አልተገኘም።',
  NOTIFICATION_NOT_FOUND: 'ማሳወቂያው አልተገኘም።',
  STAFF_NOT_ASSIGNED_TO_TRIP: 'ለዚህ ጉዞ ቲኬቶችን የማረጋገጥ ምደባ የለዎትም።',
  CONFLICT_NOT_FOUND: 'የማመሳሰል ግጭት መረጃው አልተገኘም።',
  CONFLICT_ALREADY_RESOLVED: 'ይህ የማመሳሰል ግጭት አስቀድሞ ተፈቷል።',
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
