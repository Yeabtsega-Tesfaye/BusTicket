import { DomainException } from '../src/common/exceptions/domain.exception';
import {
  buildBookingReference,
  validateAndNormalizeTravelers,
} from '../src/modules/bookings/utils/booking-validation.util';

describe('Booking traveler validation and reference generator', () => {
  it('validates 1-to-1 seat coverage and normalizes Ethiopian phone numbers and idReference', () => {
    const normalized = validateAndNormalizeTravelers(
      ['1A', '1B'],
      [
        {
          seatLabel: ' 1B ',
          fullName: ' Tigist Bekele ',
          phone: '0911223344',
          idReference: '  ET-ID-991 ',
        },
        {
          seatLabel: '1A',
          fullName: 'Abebe Kebede',
          phone: '+251922334455',
          idReference: '   ',
        },
      ],
    );

    expect(normalized).toEqual([
      {
        seatLabel: '1B',
        fullName: 'Tigist Bekele',
        phone: '+251911223344',
        idReference: 'ET-ID-991',
      },
      {
        seatLabel: '1A',
        fullName: 'Abebe Kebede',
        phone: '+251922334455',
        idReference: null,
      },
    ]);
  });

  it('rejects duplicate, foreign, or uncovered seat labels with TRAVELER_SEAT_MISMATCH', () => {
    expect(() =>
      validateAndNormalizeTravelers(
        ['1A', '1B'],
        [
          { seatLabel: '1A', fullName: 'Abebe', phone: '0911223344' },
          { seatLabel: '1A', fullName: 'Bekele', phone: '0911223355' },
        ],
      ),
    ).toThrow(DomainException);

    expect(() =>
      validateAndNormalizeTravelers(
        ['1A', '1B'],
        [
          { seatLabel: '1A', fullName: 'Abebe', phone: '0911223344' },
          { seatLabel: '2A', fullName: 'Bekele', phone: '0911223355' },
        ],
      ),
    ).toThrow(DomainException);

    expect(() =>
      validateAndNormalizeTravelers(
        ['1A', '1B'],
        [{ seatLabel: '1A', fullName: 'Abebe', phone: '0911223344' }],
      ),
    ).toThrow(DomainException);
  });

  it('formats unique references matching BTE-YYMMDD-XXXXXX within 20 chars', () => {
    const ref = buildBookingReference(new Date('2026-08-15T12:00:00Z'));
    expect(ref).toMatch(/^BTE-260815-[0-9A-F]{6}$/);
    expect(ref.length).toBeLessThanOrEqual(20);
  });
});
