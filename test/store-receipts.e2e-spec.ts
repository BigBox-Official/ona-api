import { execFileSync } from 'node:child_process';
import {
  createPrivateKey,
  generateKeyPairSync,
  X509Certificate,
} from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportJWK, SignJWT } from 'jose';
import { AppleStoreVerifier } from '../src/shared/payments/apple-store.verifier';
import { GoogleStoreVerifier } from '../src/shared/payments/google-store.verifier';
import { StorePurchaseInvalid } from '../src/shared/payments/store-receipt-verifier';
import { StoreVerifiers } from '../src/shared/payments/store-verifiers';

const BUNDLE = 'app.ona.test';
const WEDDING = 'de000000-0000-4000-8000-000000000001';

const openssl = (cwd: string, ...args: string[]) =>
  execFileSync('openssl', args, { cwd, stdio: 'pipe' });

/** A root → intermediate → leaf chain shaped like Apple's (with its marker extensions). */
function makeChain(options: { markers?: boolean } = {}) {
  const markers = options.markers ?? true;
  const dir = mkdtempSync(join(tmpdir(), 'ona-apple-'));
  const ext = (name: string, oid: string | null) =>
    writeFileSync(
      join(dir, `${name}.cnf`),
      `[ext]\nbasicConstraints=${name === 'leaf' ? 'CA:FALSE' : 'CA:TRUE'}\n${
        oid && markers ? `${oid}=ASN1:NULL\n` : ''
      }`,
    );
  ext('root', null);
  ext('mid', '1.2.840.113635.100.6.2.1');
  ext('leaf', '1.2.840.113635.100.6.11.1');
  for (const name of ['root', 'mid', 'leaf']) {
    openssl(
      dir,
      'ecparam',
      '-name',
      'prime256v1',
      '-genkey',
      '-noout',
      '-out',
      `${name}.key`,
    );
  }
  openssl(
    dir,
    'req',
    '-x509',
    '-new',
    '-key',
    'root.key',
    '-subj',
    '/CN=Test Root',
    '-days',
    '2',
    '-out',
    'root.pem',
    '-extensions',
    'ext',
    '-config',
    'root.cnf',
  );
  for (const [name, signer] of [
    ['mid', 'root'],
    ['leaf', 'mid'],
  ] as const) {
    openssl(
      dir,
      'req',
      '-new',
      '-key',
      `${name}.key`,
      '-subj',
      `/CN=Test ${name}`,
      '-out',
      `${name}.csr`,
    );
    openssl(
      dir,
      'x509',
      '-req',
      '-in',
      `${name}.csr`,
      '-CA',
      `${signer}.pem`,
      '-CAkey',
      `${signer}.key`,
      '-CAcreateserial',
      '-days',
      '2',
      '-out',
      `${name}.pem`,
      '-extfile',
      `${name}.cnf`,
      '-extensions',
      'ext',
    );
  }
  const read = (file: string) => readFileSync(join(dir, file), 'utf8');
  const der = (file: string) =>
    new X509Certificate(read(file)).raw.toString('base64');
  const chain = {
    rootPem: read('root.pem'),
    x5c: [der('leaf.pem'), der('mid.pem'), der('root.pem')],
    leafKey: createPrivateKey(read('leaf.key')),
  };
  rmSync(dir, { recursive: true, force: true });
  return chain;
}

describe('Apple receipts (e2e)', () => {
  const chain = makeChain();
  const verifier = new AppleStoreVerifier({
    bundleId: BUNDLE,
    acceptSandbox: true,
    rootCertificatePems: [chain.rootPem],
  });

  const sign = (
    payload: object,
    opts: { x5c?: string[]; key?: ReturnType<typeof createPrivateKey> } = {},
  ) =>
    new SignJWT(payload as Record<string, unknown>)
      .setProtectedHeader({ alg: 'ES256', x5c: opts.x5c ?? chain.x5c })
      .sign(opts.key ?? chain.leafKey);

  const transaction = (extra: object = {}) => ({
    transactionId: '2000000000000002',
    originalTransactionId: '2000000000000001',
    bundleId: BUNDLE,
    productId: 'ona.keepsake.signature',
    type: 'Non-Consumable',
    appAccountToken: WEDDING.toUpperCase(),
    environment: 'Production',
    price: 19990,
    currency: 'USD',
    ...extra,
  });

  it('accepts a genuine transaction and reads what it says', async () => {
    const purchase = await verifier.verifyPurchase(await sign(transaction()));
    expect(purchase).toEqual({
      reference: '2000000000000001',
      productId: 'ona.keepsake.signature',
      accountReference: WEDDING,
      amount: 1999,
      currency: 'USD',
    });
  });

  it('turns thousandths into minor units for zero-decimal currencies', async () => {
    const purchase = await verifier.verifyPurchase(
      await sign(transaction({ price: 1200000, currency: 'JPY' })),
    );
    expect(purchase.amount).toBe(1200);
  });

  it('refuses a transaction signed by a key outside the chain', async () => {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    await expect(
      verifier.verifyPurchase(await sign(transaction(), { key: privateKey })),
    ).rejects.toBeInstanceOf(StorePurchaseInvalid);
  });

  it('refuses a chain that does not lead to the trusted root', async () => {
    const other = makeChain();
    await expect(
      verifier.verifyPurchase(
        await sign(transaction(), { x5c: other.x5c, key: other.leafKey }),
      ),
    ).rejects.toBeInstanceOf(StorePurchaseInvalid);
  });

  it('refuses certificates without the Apple markers', async () => {
    const plain = makeChain({ markers: false });
    const strict = new AppleStoreVerifier({
      bundleId: BUNDLE,
      acceptSandbox: true,
      rootCertificatePems: [plain.rootPem],
    });
    const jws = await new SignJWT(transaction() as Record<string, unknown>)
      .setProtectedHeader({ alg: 'ES256', x5c: plain.x5c })
      .sign(plain.leafKey);
    await expect(strict.verifyPurchase(jws)).rejects.toBeInstanceOf(
      StorePurchaseInvalid,
    );
  });

  it('refuses another app, a revoked or consumable purchase, and junk', async () => {
    for (const extra of [
      { bundleId: 'someone.elses.app' },
      { revocationDate: 1_700_000_000_000 },
      { type: 'Consumable' },
    ]) {
      await expect(
        verifier.verifyPurchase(await sign(transaction(extra))),
      ).rejects.toBeInstanceOf(StorePurchaseInvalid);
    }
    await expect(verifier.verifyPurchase('not a jws')).rejects.toBeInstanceOf(
      StorePurchaseInvalid,
    );
  });

  it('accepts Sandbox only while allowed', async () => {
    const sandbox = await sign(transaction({ environment: 'Sandbox' }));
    await expect(verifier.verifyPurchase(sandbox)).resolves.toBeTruthy();
    const closed = new AppleStoreVerifier({
      bundleId: BUNDLE,
      acceptSandbox: false,
      rootCertificatePems: [chain.rootPem],
    });
    await expect(closed.verifyPurchase(sandbox)).rejects.toBeInstanceOf(
      StorePurchaseInvalid,
    );
  });

  describe('notifications', () => {
    const body = async (notificationType: string, tx = transaction()) =>
      Buffer.from(
        JSON.stringify({
          signedPayload: await sign({
            notificationType,
            data: {
              bundleId: BUNDLE,
              environment: 'Production',
              signedTransactionInfo: await sign(tx),
            },
          }),
        }),
      );

    it('reads a refund by the purchase’s original transaction id', async () => {
      await expect(
        verifier.readNotification(await body('REFUND')),
      ).resolves.toEqual({ kind: 'refunded', reference: '2000000000000001' });
      await expect(
        verifier.readNotification(await body('REVOKE')),
      ).resolves.toEqual({ kind: 'refunded', reference: '2000000000000001' });
    });

    it('ignores other kinds and refuses one it cannot vouch for', async () => {
      await expect(
        verifier.readNotification(await body('DID_RENEW')),
      ).resolves.toEqual({ kind: 'ignored' });
      const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
      const forged = Buffer.from(
        JSON.stringify({
          signedPayload: await sign(
            { notificationType: 'REFUND' },
            { key: privateKey },
          ),
        }),
      );
      await expect(verifier.readNotification(forged)).rejects.toBeInstanceOf(
        StorePurchaseInvalid,
      );
      await expect(
        verifier.readNotification(Buffer.from('nope')),
      ).rejects.toBeInstanceOf(StorePurchaseInvalid);
    });
  });
});

describe('Google Play purchases (e2e)', () => {
  const PACKAGE = 'app.ona.test';
  const AUDIENCE =
    'https://api.example.test/api/v1/payments/store/google/notifications';
  const PUSH_ACCOUNT = 'push@ona-test.iam.gserviceaccount.com';

  let server: Server;
  let verifier: GoogleStoreVerifier;
  let pushKey: CryptoKey;
  let acknowledged: string[];
  let purchaseBody: object;
  let purchaseStatus: number;
  let tokenCalls: number;

  beforeAll(async () => {
    const service = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const push = generateKeyPairSync('rsa', { modulusLength: 2048 });
    pushKey = push.privateKey as unknown as CryptoKey;
    const jwk = {
      ...(await exportJWK(push.publicKey)),
      kid: 'k1',
      alg: 'RS256',
      use: 'sig',
    };

    server = createServer((request, response) => {
      const send = (status: number, body: object) => {
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(JSON.stringify(body));
      };
      const url = request.url ?? '';
      if (url === '/token') {
        tokenCalls++;
        return send(200, { access_token: 'ya29.test', expires_in: 3600 });
      }
      if (url === '/certs') return send(200, { keys: [jwk] });
      if (request.headers.authorization !== 'Bearer ya29.test') {
        return send(401, {});
      }
      if (url.includes(':acknowledge')) {
        acknowledged.push(decodeURIComponent(url.split('/tokens/')[1]));
        return send(200, {});
      }
      if (url.includes('/productsv2/tokens/')) {
        return send(purchaseStatus, purchaseBody);
      }
      send(404, {});
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    verifier = new GoogleStoreVerifier({
      packageName: PACKAGE,
      serviceAccount: {
        client_email: 'ona@ona-test.iam.gserviceaccount.com',
        private_key: service.privateKey
          .export({ type: 'pkcs8', format: 'pem' })
          .toString(),
      },
      pubsubAudience: AUDIENCE,
      pubsubServiceAccountEmail: PUSH_ACCOUNT,
      apiBase: base,
      tokenUrl: `${base}/token`,
      jwksUrl: `${base}/certs`,
    });
  });

  afterAll(() => new Promise((resolve) => server.close(resolve)));

  beforeEach(() => {
    acknowledged = [];
    tokenCalls = 0;
    purchaseStatus = 200;
    purchaseBody = {
      productLineItem: [{ productId: 'ona.keepsake.heirloom' }],
      purchaseStateContext: { purchaseState: 'PURCHASED' },
      orderId: 'GPA.1234-5678-9012-34567',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      externalAccountIdentifiers: { obfuscatedExternalAccountId: WEDDING },
    };
  });

  const receipt = (productId = 'ona.keepsake.heirloom') =>
    JSON.stringify({ productId, purchaseToken: 'token-abc/1' });

  it('asks Google, reads the order and the wedding, and acknowledges', async () => {
    const purchase = await verifier.verifyPurchase(receipt());
    expect(purchase).toEqual({
      reference: 'GPA.1234-5678-9012-34567',
      productId: 'ona.keepsake.heirloom',
      accountReference: WEDDING,
      amount: null,
      currency: null,
    });
    expect(acknowledged).toEqual(['token-abc/1:acknowledge']);
  });

  it('does not acknowledge twice, and reuses its access token', async () => {
    purchaseBody = {
      ...purchaseBody,
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
    };
    await verifier.verifyPurchase(receipt());
    await verifier.verifyPurchase(receipt());
    expect(acknowledged).toEqual([]);
    expect(tokenCalls).toBeLessThanOrEqual(1);
  });

  it('refuses a pending or cancelled purchase, another product, and a token Google never issued', async () => {
    purchaseBody = {
      ...purchaseBody,
      purchaseStateContext: { purchaseState: 'PENDING' },
    };
    await expect(verifier.verifyPurchase(receipt())).rejects.toBeInstanceOf(
      StorePurchaseInvalid,
    );
    purchaseBody = {
      ...purchaseBody,
      purchaseStateContext: { purchaseState: 'PURCHASED' },
    };
    await expect(
      verifier.verifyPurchase(receipt('ona.keepsake.signature')),
    ).rejects.toBeInstanceOf(StorePurchaseInvalid);
    purchaseStatus = 400;
    await expect(verifier.verifyPurchase(receipt())).rejects.toBeInstanceOf(
      StorePurchaseInvalid,
    );
    await expect(verifier.verifyPurchase('nonsense')).rejects.toBeInstanceOf(
      StorePurchaseInvalid,
    );
  });

  it('is an outage, not a refusal, when Google fails', async () => {
    purchaseStatus = 500;
    await expect(verifier.verifyPurchase(receipt())).rejects.not.toBeInstanceOf(
      StorePurchaseInvalid,
    );
  });

  describe('notifications', () => {
    const bearer = (
      claims: Record<string, unknown> = {},
      key = pushKey,
      audience = AUDIENCE,
    ) =>
      new SignJWT({ email: PUSH_ACCOUNT, email_verified: true, ...claims })
        .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
        .setIssuer('https://accounts.google.com')
        .setAudience(audience)
        .setExpirationTime('5m')
        .sign(key)
        .then((token) => `Bearer ${token}`);

    const push = (notification: object) =>
      Buffer.from(
        JSON.stringify({
          message: {
            data: Buffer.from(JSON.stringify(notification)).toString('base64'),
          },
        }),
      );
    const voided = {
      packageName: PACKAGE,
      voidedPurchaseNotification: { orderId: 'GPA.1', productType: 1 },
    };

    it('reads a voided in-app purchase by order id', async () => {
      await expect(
        verifier.readNotification(push(voided), await bearer()),
      ).resolves.toEqual({ kind: 'refunded', reference: 'GPA.1' });
    });

    it('ignores other notifications', async () => {
      await expect(
        verifier.readNotification(
          push({
            packageName: PACKAGE,
            oneTimeProductNotification: { notificationType: 1 },
          }),
          await bearer(),
        ),
      ).resolves.toEqual({ kind: 'ignored' });
      await expect(
        verifier.readNotification(
          push({
            ...voided,
            voidedPurchaseNotification: { orderId: 'GPA.2', productType: 2 },
          }),
          await bearer(),
        ),
      ).resolves.toEqual({ kind: 'ignored' });
    });

    it('refuses a request without Google’s token, or with the wrong one', async () => {
      const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
      const cases: Array<string | undefined> = [
        undefined,
        'Bearer junk',
        await bearer({}, other.privateKey as unknown as CryptoKey),
        await bearer({ email: 'someone@else.test' }),
        await bearer({ email_verified: false }),
        await bearer({}, pushKey, 'https://elsewhere.test'),
      ];
      for (const authorization of cases) {
        await expect(
          verifier.readNotification(push(voided), authorization),
        ).rejects.toBeInstanceOf(StorePurchaseInvalid);
      }
    });

    it('refuses a notification for another app', async () => {
      await expect(
        verifier.readNotification(
          push({ ...voided, packageName: 'someone.elses.app' }),
          await bearer(),
        ),
      ).rejects.toBeInstanceOf(StorePurchaseInvalid);
    });
  });
});

describe('Store verifiers (e2e)', () => {
  it('answers 503 for a platform that is not set up', async () => {
    const none = new StoreVerifiers(null, null);
    await expect(none.verifyPurchase('apple', 'x')).rejects.toMatchObject({
      status: 503,
    });
    await expect(
      none.readNotification('google', Buffer.from('{}')),
    ).rejects.toMatchObject({ status: 503 });
  });
});
