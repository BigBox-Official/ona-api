import type { OnApplicationBootstrap } from '@nestjs/common';
import { LoggerService } from '@shared/logger/logger.service';
import { countPdfPages, PdfRenderer, type RenderedPdf } from './pdf-renderer';
import { TimeHelpers } from '@utils/functions/time-utils';

const TIMEOUT_MS = TimeHelpers.secondsToMs(90);

/**
 * Gotenberg's Chromium route (https://gotenberg.dev): headless Chromium in its
 * own container, called over HTTP, so the API image carries no browser. Plain
 * `fetch` and `FormData`; no client library.
 */
export class GotenbergPdfRenderer
  extends PdfRenderer
  implements OnApplicationBootstrap
{
  constructor(
    private readonly baseUrl: string,
    private readonly logger?: LoggerService,
  ) {
    super();
  }

  /** At start-up, say in the log whether Gotenberg answers (it never stops the API). */
  async onApplicationBootstrap() {
    try {
      const res = await fetch(`${this.baseUrl}/health`, {
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error(`answered ${res.status}`);
      this.logger?.log(
        `Gotenberg is reachable at ${this.baseUrl}`,
        GotenbergPdfRenderer.name,
      );
    } catch (error) {
      this.logger?.error(
        `Gotenberg is NOT reachable at ${this.baseUrl}: ${describe(error)}. Keepsakes and note pictures will fail until it is.`,
        undefined,
        GotenbergPdfRenderer.name,
      );
    }
  }

  /** `fetch` with a message that says what went wrong, not just "fetch failed". */
  private async post(path: string, form: FormData) {
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        const detail = (await res.text().catch(() => '')).slice(0, 200);
        throw new Error(
          `Gotenberg answered ${res.status}${detail ? `: ${detail}` : ''}`,
        );
      }
      return res;
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Gotenberg')) {
        throw error;
      }
      throw new Error(
        `Gotenberg at ${this.baseUrl} did not answer: ${describe(error)}`,
      );
    }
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

    const res = await this.post('/forms/chromium/convert/html', form);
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

    const res = await this.post('/forms/chromium/screenshot/html', form);
    return Buffer.from(await res.arrayBuffer());
  }
}

/** "ECONNREFUSED", "ENOTFOUND", "The operation was aborted due to timeout"… */
function describe(error: unknown): string {
  const e = error as Error & { cause?: { code?: string; message?: string } };
  return e.cause?.code ?? e.cause?.message ?? e.message ?? String(error);
}
