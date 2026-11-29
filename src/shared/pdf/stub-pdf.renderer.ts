import { PdfRenderer, type RenderedPdf } from './pdf-renderer';

/**
 * Development and tests without Gotenberg: a valid PDF of blank pages, one
 * per `data-page` in the HTML, so page counts and downloads behave as they
 * would. Tests read `lastHtml` to check what went in.
 */
export class StubPdfRenderer extends PdfRenderer {
  lastHtml: string | null = null;

  render(html: string): Promise<RenderedPdf> {
    this.lastHtml = html;
    const pages = Math.max(1, html.match(/\bdata-page\b/g)?.length ?? 0);
    return Promise.resolve({ pdf: blankPdf(pages), pages });
  }

  /** A valid 1×1 PNG, whatever the size asked for. */
  renderImage(html: string): Promise<Buffer> {
    this.lastHtml = html;
    return Promise.resolve(Buffer.from(TINY_PNG, 'base64'));
  }
}

const TINY_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function blankPdf(pages: number): Buffer {
  const objects: string[] = [];
  const kids = Array.from({ length: pages }, (_, i) => `${i + 3} 0 R`);
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages} >>`);
  for (let i = 0; i < pages; i++) {
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>');
  }
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}
