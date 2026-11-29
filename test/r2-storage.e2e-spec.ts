import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { R2FileStorage } from '../src/shared/storage/r2-file-storage';
import { presignUrl, signHeaders } from '../src/shared/storage/sigv4';

// AWS's published S3 examples (Signature Version 4 docs).
const AWS = {
  accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
};

describe('R2 file storage (e2e)', () => {
  it('signs a presigned URL exactly as AWS documents', () => {
    const url = presignUrl({
      method: 'GET',
      url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'),
      credentials: AWS,
      expiresInSeconds: 86400,
      now: new Date('2013-05-24T00:00:00Z'),
      region: 'us-east-1',
    });
    expect(url).toContain(
      'X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404',
    );
  });

  it('signs request headers exactly as AWS documents', () => {
    const headers = signHeaders({
      method: 'GET',
      url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'),
      credentials: AWS,
      headers: { range: 'bytes=0-9' },
      now: new Date('2013-05-24T00:00:00Z'),
      region: 'us-east-1',
    });
    expect(headers.authorization).toContain(
      'Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    );
  });

  describe('against a fake bucket', () => {
    const objects = new Map<string, { body: Buffer; type: string }>();
    const seen: Array<{ method: string; auth: string; path: string }> = [];
    let server: Server;
    let storage: R2FileStorage;

    beforeAll(async () => {
      server = createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          const path = req.url ?? '';
          seen.push({
            method: req.method ?? '',
            auth: String(req.headers.authorization),
            path,
          });
          if (req.method === 'PUT') {
            objects.set(path, {
              body: Buffer.concat(chunks),
              type: String(req.headers['content-type']),
            });
            res.writeHead(200).end();
          } else if (req.method === 'GET') {
            const found = objects.get(path);
            if (!found) return void res.writeHead(404).end();
            res.writeHead(200).end(found.body);
          } else {
            objects.delete(path);
            res.writeHead(204).end();
          }
        });
      });
      await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
      storage = new R2FileStorage({
        ...AWS,
        bucket: 'ona-files',
        endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      });
    });

    afterAll(() => server.close());

    it('puts, gets and deletes, signing every call', async () => {
      await storage.put('keepsake-abc.pdf', Buffer.from('%PDF-1.7'), {
        contentType: 'application/pdf',
      });
      expect(objects.get('/ona-files/keepsake-abc.pdf')?.type).toBe(
        'application/pdf',
      );
      expect((await storage.get('keepsake-abc.pdf'))?.toString()).toBe(
        '%PDF-1.7',
      );
      await storage.delete('keepsake-abc.pdf');
      expect(await storage.get('keepsake-abc.pdf')).toBeNull();
      // Deleting what isn't there is fine.
      await storage.delete('keepsake-abc.pdf');
      for (const call of seen) {
        expect(call.auth).toMatch(
          /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=/,
        );
      }
    });

    it('makes a presigned link with the file name, never past the window', async () => {
      const link = new URL(
        await storage.downloadUrl('keepsake-abc.pdf', {
          expiresAt: new Date(Date.now() + 600_000),
          filename: 'tolu-marco-guest-book.pdf',
        }),
      );
      expect(link.pathname).toBe('/ona-files/keepsake-abc.pdf');
      expect(link.searchParams.get('X-Amz-Expires')).toMatch(/^(59\d|600)$/);
      expect(link.searchParams.get('response-content-disposition')).toBe(
        'attachment; filename="tolu-marco-guest-book.pdf"',
      );
      expect(link.searchParams.get('X-Amz-Signature')).toMatch(
        /^[0-9a-f]{64}$/,
      );
      // Seven days is R2's ceiling.
      const long = new URL(
        await storage.downloadUrl('keepsake-abc.pdf', {
          expiresAt: new Date(Date.now() + 30 * 86_400_000),
          filename: 'x.pdf',
        }),
      );
      expect(long.searchParams.get('X-Amz-Expires')).toBe('604800');
    });

    it('refuses a key that is not a flat file name', async () => {
      await expect(
        storage.put('../etc/passwd', Buffer.from('x'), {
          contentType: 'text/plain',
        }),
      ).rejects.toThrow('Invalid file key.');
    });
  });
});
