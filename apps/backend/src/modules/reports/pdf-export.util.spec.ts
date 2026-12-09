import { buildPdfDocumentBuffer } from './utils/pdf-export.util';

describe('pdf-export.util', () => {
  it('builds a valid %PDF-1.4 binary buffer with xref and %%EOF', () => {
    const buffer = buildPdfDocumentBuffer('Report Title (ETB)', [
      'Line 1: Revenue = 1500.00',
      'Line 2: Special chars (test) \\ slash',
    ]);
    const text = buffer.toString('utf8');

    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.endsWith('%%EOF\n')).toBe(true);
    expect(text).toContain('/Type /Catalog');
    expect(text).toContain('/BaseFont /Helvetica');
    expect(text).toContain('xref\n0 6\n');
  });

  it('paginates cleanly when line count exceeds a single page', () => {
    const lines = Array.from({ length: 65 }, (_, i) => `Passenger Row #${i + 1}`);
    const buffer = buildPdfDocumentBuffer('Long Manifest', lines);
    const text = buffer.toString('utf8');

    expect(text).toContain('/Count 2');
    expect(text).toContain('Passenger Row #65');
  });
});
