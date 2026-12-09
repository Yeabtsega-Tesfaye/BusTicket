import { buildCsvBuffer, formatCsvCell } from './utils/csv-export.util';

describe('csv-export.util', () => {
  it('escapes formula prefixes and RFC 4180 quotes cleanly', () => {
    expect(formatCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(formatCsvCell('+251911000000')).toBe("'+251911000000");
    expect(formatCsvCell('-100')).toBe("'-100");
    expect(formatCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(formatCsvCell('Abebe, Kebede')).toBe('"Abebe, Kebede"');
    expect(formatCsvCell(1250.5)).toBe('1250.5');
    expect(formatCsvCell(null)).toBe('');
  });

  it('produces CRLF-delimited UTF-8 CSV buffer', () => {
    const buffer = buildCsvBuffer(
      ['name', 'amount'],
      [['Selam Bus', 500]],
    );
    expect(buffer.toString('utf8')).toBe('name,amount\r\nSelam Bus,500\r\n');
  });
});
