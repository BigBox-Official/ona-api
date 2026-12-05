import { NestFactory } from '@nestjs/core';
import { NestNodeApplication, NodeAdapter } from '@nestjs/platform-node';
import { AppModule, ObserveInstrument } from './app.module';
import { API_DOCUMENTS, setupApp } from './app.setup';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';

async function bootstrap() {
  // The adapter has no hop count (as with Fastify): a number would be read as an
  // address and trust nothing, so every visitor would share the proxy's address.
  if (/^\d+$/.test(process.env.TRUST_PROXY?.trim() ?? '')) {
    throw new Error(
      'TRUST_PROXY is a list of proxy addresses or subnets (for example 10.0.0.0/8), not a number of proxies.',
    );
  }
  const app = await NestFactory.create<NestNodeApplication>(
    AppModule,
    // Read directly because the adapter exists before the config module loads.
    new NodeAdapter({ trustProxy: process.env.TRUST_PROXY || undefined }),
    { instrument: ObserveInstrument },
  );

  setupApp(app);

  // A temporary check for TRUST_PROXY, off unless CHECK_CLIENT_IP=true: logs how
  // each of the first 30 requests arrived (the address the API will limit by,
  // the forwarded-for header and the socket), never a path or any header that
  // holds a credential. Addresses are personal data: switch it off after.
  if (process.env.CHECK_CLIENT_IP === 'true') {
    let remaining = 30;
    const checkLogger = app.get(LoggerService);
    app.use(
      (
        req: {
          ip?: string;
          method: string;
          headers: Record<string, string | string[] | undefined>;
          socket: { remoteAddress?: string };
        },
        _res: unknown,
        next: () => void,
      ) => {
        if (remaining > 0 && !req.method.startsWith('OPTIONS')) {
          remaining -= 1;
          checkLogger.log(
            `ip=${req.ip} forwardedFor=${req.headers['x-forwarded-for'] ?? '-'} cloudflare=${req.headers['cf-connecting-ip'] ?? '-'} socket=${req.socket.remoteAddress} trustProxy=${process.env.TRUST_PROXY ? `${process.env.TRUST_PROXY.length} characters, starts ${process.env.TRUST_PROXY.slice(0, 12)}` : 'unset'}`,
            'ClientIpCheck',
          );
        }
        next();
      },
    );
  }

  const { port, production } = app.get(CustomConfigService).env;
  await app.listen(port);

  const logger = app.get(LoggerService);
  logger.log(`Application running on: http://localhost:${port}`, 'Bootstrap');
  if (!production) {
    for (const doc of API_DOCUMENTS) {
      logger.log(
        `${doc.title} docs: http://localhost:${port}/${doc.path}`,
        'Bootstrap',
      );
    }
  }
}
void bootstrap();
