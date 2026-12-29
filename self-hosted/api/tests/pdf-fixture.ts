// Minimal valid PDF generator for tests. The optional pad argument appends
// '%' bytes AFTER the %%EOF trailer (ignored by pdf.js) so the fixture can
// satisfy the >=10 KiB OCR size floor. Multi-page fixtures repeat the same
// text operators on every page.

export function makePdf(text: string, pad = 0): Buffer {
  return makePdfPages(text, 1, pad);
}

export function makeMultiPagePdf(text: string, pages: number, pad = 0): Buffer {
  return makePdfPages(text, pages, pad);
}

function makePdfPages(text: string, pages: number, pad = 0): Buffer {
  const pageIds = Array.from({ length: pages }, (_, i) => 3 + i * 2);
  const fontId = 3 + pages * 2;
  const stream = `BT /F1 24 Tf 100 700 Td (${text.replace(/[()\\]/g, '\\$&')}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages} >>`,
  ];
  for (const pageId of pageIds) {
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${pageId + 1} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`);
    objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  return finishPdf(objects, pad);
}

function finishPdf(objects: string[], pad = 0): Buffer {
  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefStart = out.length;
  out += `xref\n0 ${objects.length + 1}\n`;
  out += '0000000000 65535 f \n';
  for (let i = 0; i < objects.length; i++) {
    out += `${String(offsets[i + 1]).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  const body = Buffer.from(out, 'latin1');
  if (pad <= 0) return body;
  return Buffer.concat([body, Buffer.alloc(pad, 0x25)]);
}
