import {
  normalizeEmail,
  normalizeEthiopianContactPhone,
  normalizeEthiopianPhone,
  normalizeIdentifier,
} from '../src/modules/auth/utils/identifier.util';

describe('identifier.util', () => {
  it('normalizes email casing and whitespace', () => {
    expect(normalizeEmail('  Abebe.Kebede@Example.COM  ')).toBe(
      'abebe.kebede@example.com',
    );
  });

  it('normalizes Ethiopian mobile and office formats (01/07/09 and +251) to E.164', () => {
    expect(normalizeEthiopianPhone('0911223344')).toBe('+251911223344');
    expect(normalizeEthiopianPhone('0712345678')).toBe('+251712345678');
    expect(normalizeEthiopianPhone('+251911223344')).toBe('+251911223344');
    expect(normalizeEthiopianContactPhone('0115512345')).toBe('+251115512345');
  });

  it('detects phone vs email identifiers accurately', () => {
    expect(normalizeIdentifier('0911223344')).toEqual({
      kind: 'phone',
      value: '+251911223344',
    });
    expect(normalizeIdentifier('USER@BTE.ET')).toEqual({
      kind: 'email',
      value: 'user@bte.et',
    });
  });
});
