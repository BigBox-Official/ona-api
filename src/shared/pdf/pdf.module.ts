import { Global, Module } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';
import { GotenbergPdfRenderer } from './gotenberg-pdf.renderer';
import { PdfRenderer } from './pdf-renderer';
import { StubPdfRenderer } from './stub-pdf.renderer';

@Global()
@Module({
  providers: [
    {
      provide: PdfRenderer,
      inject: [CustomConfigService, LoggerService],
      useFactory: (config: CustomConfigService, logger: LoggerService) => {
        const url = config.env.pdf.gotenbergUrl;
        if (url) return new GotenbergPdfRenderer(url, logger);
        if (config.env.production) {
          throw new Error(
            'GOTENBERG_URL is not set. Keepsake PDFs need it in production.',
          );
        }
        return new StubPdfRenderer();
      },
    },
  ],
  exports: [PdfRenderer],
})
export class PdfModule {}
