import {
  currentEatDateString,
  eatDateRangeToUtc,
  formatEatIso,
} from '../src/common/utils/eat-time.util';

describe('EAT time utilities', () => {
  it('formats UTC instants as UTC+03:00 ISO strings including midnight rollover', () => {
    expect(formatEatIso('2026-08-15T06:00:00Z')).toBe(
      '2026-08-15T09:00:00+03:00',
    );
    expect(formatEatIso('2026-08-15T22:30:15Z')).toBe(
      '2026-08-16T01:30:15+03:00',
    );
  });

  it('rejects invalid date inputs in formatEatIso', () => {
    expect(() => formatEatIso('not-a-date')).toThrow(TypeError);
  });

  it('converts an EAT calendar date into exact UTC [00:00+03:00, next 00:00+03:00) half-open bounds', () => {
    const { startUtc, endUtc } = eatDateRangeToUtc('2026-08-15');
    expect(startUtc.toISOString()).toBe('2026-08-14T21:00:00.000Z');
    expect(endUtc.toISOString()).toBe('2026-08-15T21:00:00.000Z');
  });

  it('rejects malformed or non-existent calendar dates in eatDateRangeToUtc', () => {
    expect(() => eatDateRangeToUtc('2026-02-30')).toThrow(TypeError);
    expect(() => eatDateRangeToUtc('08-15-2026')).toThrow(TypeError);
  });

  it('computes the current EAT calendar date across UTC midnight boundaries', () => {
    expect(currentEatDateString(new Date('2026-08-14T20:59:59Z'))).toBe(
      '2026-08-14',
    );
    expect(currentEatDateString(new Date('2026-08-14T21:00:00Z'))).toBe(
      '2026-08-15',
    );
  });
});
