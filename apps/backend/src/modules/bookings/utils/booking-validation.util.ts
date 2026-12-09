import { randomBytes } from 'node:crypto';
import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../common/exceptions/domain.exception';
import { currentEatDateString } from '../../../common/utils/eat-time.util';
import { normalizeEthiopianPhone } from '../../auth/utils/identifier.util';
import type { TravelerInputDto } from '../dto/bookings.dto';

export interface NormalizedTraveler {
  seatLabel: string;
  fullName: string;
  phone: string;
  idReference: string | null;
}

/**
 * Normalizes traveler payloads and checks 1-to-1 bijection against the exact seats locked by the hold (`BR-036`, `SD-06`).
 */
export function validateAndNormalizeTravelers(
  heldSeatLabels: ReadonlyArray<string>,
  travelers: ReadonlyArray<TravelerInputDto>,
): NormalizedTraveler[] {
  const heldSet = new Set(heldSeatLabels);
  const seenSeatLabels = new Set<string>();
  const normalized: NormalizedTraveler[] = [];

  for (const traveler of travelers) {
    const seatLabel = traveler.seatLabel.trim();
    const fullName = traveler.fullName.trim();
    if (seatLabel.length === 0 || fullName.length < 2) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'TRAVELER_SEAT_MISMATCH',
        'Every traveler must specify a valid seatLabel and fullName.',
      );
    }

    if (seenSeatLabels.has(seatLabel)) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'TRAVELER_SEAT_MISMATCH',
        `Duplicate traveler entry submitted for seat ${seatLabel}.`,
      );
    }

    if (!heldSet.has(seatLabel)) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'TRAVELER_SEAT_MISMATCH',
        `Seat ${seatLabel} is not part of the referenced seat hold.`,
      );
    }

    seenSeatLabels.add(seatLabel);

    const rawIdRef =
      typeof traveler.idReference === 'string'
        ? traveler.idReference.trim()
        : '';

    normalized.push({
      seatLabel,
      fullName,
      phone: normalizeEthiopianPhone(traveler.phone),
      idReference: rawIdRef.length > 0 ? rawIdRef : null,
    });
  }

  if (normalized.length !== heldSet.size) {
    const uncovered = heldSeatLabels.filter((s) => !seenSeatLabels.has(s));
    throw new DomainException(
      HttpStatus.BAD_REQUEST,
      'TRAVELER_SEAT_MISMATCH',
      `Traveler details are missing for held seat(s): ${uncovered.join(', ')}.`,
    );
  }

  return normalized;
}

/**
 * Generates a compact globally-unique human-readable booking reference (`<= 20` chars, `BR-035`).
 */
export function buildBookingReference(now: Date = new Date()): string {
  const compactEatDate = currentEatDateString(now).replace(/-/g, '').slice(2);
  const suffix = randomBytes(3).toString('hex').toUpperCase();
  return `BTE-${compactEatDate}-${suffix}`;
}
