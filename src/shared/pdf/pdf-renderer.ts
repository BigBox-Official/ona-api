export interface RenderedPdf {
  pdf: Buffer;
  /** Null when it can't be read from the file. */
  pages: number | null;
}

/**
 * HTML in, PDF out. The page size comes from the HTML's own `@page` rule;
 * backgrounds always print. Fonts the HTML loads are embedded and subset by
 * the browser that renders it.
 */
export abstract class PdfRenderer {
  abstract render(html: string): Promise<RenderedPdf>;
}

/** Page objects in a PDF (`/Type /Page`, not `/Pages`). */
export function countPdfPages(pdf: Buffer): number | null {
  const count = pdf.toString('latin1').match(/\/Type\s*\/Page(?!s)\b/g)?.length;
  return count || null;
}
