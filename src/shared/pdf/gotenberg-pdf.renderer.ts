import { countPdfPages, PdfRenderer, type RenderedPdf } from './pdf-renderer';
import { TimeHelpers } from '@utils/functions/time-utils';

const TIMEOUT_MS = TimeHelpers.secondsToMs(90);

/**
 * Gotenberg's Chromium route (https://gotenberg.dev): headless Chromium in its
 * own container, called over HTTP, so the API image carries no browser. Plain
 * `fetch` and `FormData`; no client library.
 */
export class GotenbergPdfRenderer extends PdfRenderer {
  constructor(private readonly baseUrl: string) {
    super();
  }

  async render(html: string): Promise<RenderedPdf> {
    const form = new FormData();
    form.append('files', new Blob([html], { type: 'text/html' }), 'index.html');
    form.append('preferCssPageSize', 'true');
    form.append('printBackground', 'true');
    // Wait for the web fonts, so they're embedded rather than fallbacks.
    form.append('skipNetworkIdleEvent', 'false');
    for (const side of [
      'marginTop',
      'marginBottom',
      'marginLeft',
      'marginRight',
    ]) {
      form.append(side, '0');
    }

    const res = await fetch(`${this.baseUrl}/forms/chromium/convert/html`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`Gotenberg answered ${res.status}.`);
    }
    const pdf = Buffer.from(await res.arrayBuffer());
    return { pdf, pages: countPdfPages(pdf) };
  }

  async renderImage(
    html: string,
    size: { width: number; height: number },
  ): Promise<Buffer> {
    const form = new FormData();
    form.append('files', new Blob([html], { type: 'text/html' }), 'index.html');
    form.append('format', 'png');
    form.append('width', String(size.width));
    form.append('height', String(size.height));
    // Wait for the web fonts, so the picture isn't set in fallbacks.
    form.append('skipNetworkIdleEvent', 'false');

    const res = await fetch(`${this.baseUrl}/forms/chromium/screenshot/html`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`Gotenberg answered ${res.status}.`);
    }
    return Buffer.from(await res.arrayBuffer());
  }
}
