import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { CustomConfigService } from '@shared/config/config.service';
import type { DatabaseService } from '@shared/database/database.service';
import type { LoggerService } from '@shared/logger/logger.service';
import { EmailService } from '../src/shared/email/email.service';
import { redact } from '../src/utils/functions/redact';

describe('Resend email (e2e)', () => {
  const requests: Array<{ auth: string; body: Record<string, unknown> }> = [];
  let status = 200;
  let server: Server;
  let apiUrl: string;

  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        requests.push({
          auth: String(req.headers.authorization),
          body: JSON.parse(Buffer.concat(chunks).toString()) as Record<
            string,
            unknown
          >,
        });
        res.statusCode = status;
        res.setHeader('content-type', 'application/json');
        res.end(
          status === 200
            ? '{"id":"abc"}'
            : '{"name":"validation_error","message":"to@secret.example is bad"}',
        );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));
  beforeEach(() => {
    requests.length = 0;
    status = 200;
  });

  // `null` is no key: `undefined` would quietly take the default.
  function emailService(production = true, key: string | null = 're_x') {
    const config = {
      env: {
        production,
        email: {
          resendApiKey: key ?? undefined,
          from: 'Ona <no-reply@mail.onarsvp.com>',
          replyTo: 'hello@onarsvp.com',
          apiUrl,
        },
      },
    } as unknown as CustomConfigService;
    return new EmailService(
      config,
      {
        log: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
      } as unknown as LoggerService,
      {} as unknown as DatabaseService,
    );
  }

  it('starts in production with a key, and not without one', () => {
    expect(() => emailService(true, 're_x').onModuleInit()).not.toThrow();
    expect(() => emailService(true, null).onModuleInit()).toThrow(
      'No email provider is configured.',
    );
  });

  it('sends from no-reply and replies to hello by default', async () => {
    await emailService().send({
      to: 'owner@example.com',
      subject: 'Hello',
      text: 'Body',
    });
    expect(requests[0].auth).toBe('Bearer re_x');
    expect(requests[0].body).toMatchObject({
      from: 'Ona <no-reply@mail.onarsvp.com>',
      to: ['owner@example.com'],
      subject: 'Hello',
      text: 'Body',
    });
    // No Reply-To unless the email asks for one.
    expect(requests[0].body).not.toHaveProperty('reply_to');
  });

  it('uses the sender as Reply-To for a contact message', async () => {
    await emailService().send({
      to: 'hello@onarsvp.com',
      subject: 'Contact',
      text: 'Hi',
      replyTo: 'guest@example.com',
    });
    expect(requests[0].body.reply_to).toBe('guest@example.com');
  });

  it('sends attachments as base64', async () => {
    await emailService().send({
      to: 'owner@example.com',
      subject: 'Keepsake',
      text: 'Attached',
      attachments: [
        {
          filename: 'book.pdf',
          content: Buffer.from('%PDF-test'),
          contentType: 'application/pdf',
        },
      ],
    });
    expect(requests[0].body.attachments).toEqual([
      {
        filename: 'book.pdf',
        content: Buffer.from('%PDF-test').toString('base64'),
        content_type: 'application/pdf',
      },
    ]);
  });

  it('rejects when Resend refuses, without echoing the address', async () => {
    status = 422;
    const failure = emailService().send({
      to: 'secret@example.com',
      subject: 'Hi',
      text: 'Body',
    });
    await expect(failure).rejects.toThrow(
      'Resend refused the email: 422 (validation_error).',
    );
    await failure.catch((error: Error) => {
      expect(error.message).not.toContain('secret');
    });
  });

  it('never sends without a key outside production', async () => {
    await emailService(false, null).send({
      to: 'owner@example.com',
      subject: 'Hi',
      text: 'Body',
    });
    expect(requests).toHaveLength(0);
  });

  it('masks Resend keys in logs', () => {
    expect(redact('key re_AbCdEfGh12345678_xyz used')).toBe(
      'key [REDACTED] used',
    );
  });
});
