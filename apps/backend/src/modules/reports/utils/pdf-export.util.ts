const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN_LEFT = 48;
const TOP_Y = 790;
const LINE_HEIGHT = 15;
const MAX_LINES_PER_PAGE = 46;

function normalizePdfText(text: string): string {
  // Type1 WinAnsi Helvetica supports printable ASCII 0x20..0x7E; escape PDF string delimiters.
  let out = '';
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (ch === '\\' || ch === '(' || ch === ')') {
      out += `\\${ch}`;
    } else if (code >= 0x20 && code <= 0x7e) {
      out += ch;
    } else if (ch === '\t') {
      out += ' ';
    } else {
      out += '?';
    }
  }
  return out;
}

function buildPageContentStream(lines: readonly string[]): string {
  const ops: string[] = ['BT', '/F1 10 Tf', `${MARGIN_LEFT} ${TOP_Y} Td`, `${LINE_HEIGHT} TL`];
  lines.forEach((line, index) => {
    const escaped = normalizePdfText(line);
    if (index === 0) {
      ops.push(`(${escaped}) Tj`);
    } else {
      ops.push(`T* (${escaped}) Tj`);
    }
  });
  ops.push('ET');
  return ops.join('\n');
}

function paginateLines(title: string, lines: readonly string[]): string[][] {
  const allLines = [title, '='.repeat(Math.min(title.length, 76)), ...lines];
  const pages: string[][] = [];
  for (let i = 0; i < allLines.length; i += MAX_LINES_PER_PAGE) {
    pages.push(allLines.slice(i, i + MAX_LINES_PER_PAGE));
  }
  return pages.length > 0 ? pages : [[title]];
}

/**
 * Generates a dependency-free, standards-compliant `%PDF-1.4` multi-page document buffer.
 */
export function buildPdfDocumentBuffer(
  title: string,
  lines: readonly string[],
): Buffer {
  const pageChunks = paginateLines(title, lines);
  const objects: string[] = [];

  // Object 1: Catalog, Object 2: Pages container, Object 3: Font Helvetica
  const pageObjectIds: number[] = [];
  const baseObjId = 4;
  for (let i = 0; i < pageChunks.length; i++) {
    pageObjectIds.push(baseObjId + i * 2);
  }

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds
      .map((id) => `${id} 0 R`)
      .join(' ')}] /Count ${pageObjectIds.length} >>\nendobj\n`,
  );
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  );

  pageChunks.forEach((chunk, index) => {
    const pageObjId = baseObjId + index * 2;
    const contentObjId = pageObjId + 1;
    const stream = buildPageContentStream(chunk);
    const streamLength = Buffer.byteLength(stream, 'utf8');

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${streamLength} >>\nstream\n${stream}\nendstream\nendobj\n`,
    );
  });

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n', 'utf8')];
  const offsets: number[] = [0];
  let byteCursor = chunks[0]!.length;

  for (const objStr of objects) {
    offsets.push(byteCursor);
    const buf = Buffer.from(objStr, 'utf8');
    chunks.push(buf);
    byteCursor += buf.length;
  }

  const xrefStart = byteCursor;
  const xrefLines = [
    `xref\n0 ${offsets.length}\n`,
    '0000000000 65535 f \n',
    ...offsets
      .slice(1)
      .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`,
  ];
  chunks.push(Buffer.from(xrefLines.join(''), 'utf8'));

  return Buffer.concat(chunks);
}
