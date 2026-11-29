import { createHash, createHmac } from 'node:crypto';

/**
 * AWS Signature Version 4 for S3-compatible stores (Cloudflare R2), over
 * `node:crypto`, so the S3 SDK isn't needed for four calls. Region is always
 * `auto` for R2, service `s3`.
 */
export interface SigV4Credentials {
  accessKeyId: string;
  secretAccessKey: string;
}

const DEFAULT_REGION = 'auto';
const SERVICE = 's3';

const sha256Hex = (data: string | Buffer) =>
  createHash('sha256').update(data).digest('hex');
const hmac = (key: string | Buffer, data: string) =>
  createHmac('sha256', key).update(data).digest();

/** RFC 3986 encoding, as SigV4 wants it (`/` kept in paths only). */
export function encodeRfc3986(value: string, keepSlash = false): string {
  const encoded = encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return keepSlash ? encoded.replace(/%2F/g, '/') : encoded;
}

const amzDate = (now: Date) =>
  now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

function signingKey(secret: string, day: string, region: string): Buffer {
  return hmac(
    hmac(hmac(hmac(`AWS4${secret}`, day), region), SERVICE),
    'aws4_request',
  );
}

function canonicalQuery(query: Record<string, string>): string {
  return Object.entries(query)
    .map(([name, value]) => [encodeRfc3986(name), encodeRfc3986(value)])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, value]) => `${name}=${value}`)
    .join('&');
}

/** A GET link anyone can use until `now + expiresInSeconds` (7 days at most). */
export function presignUrl(options: {
  method: 'GET';
  url: URL;
  credentials: SigV4Credentials;
  expiresInSeconds: number;
  /** Extra signed query parameters, e.g. `response-content-disposition`. */
  query?: Record<string, string>;
  now?: Date;
  /** R2 is always `auto`; other stores name theirs. */
  region?: string;
}): string {
  const { url, credentials, expiresInSeconds } = options;
  const date = amzDate(options.now ?? new Date());
  const day = date.slice(0, 8);
  const region = options.region ?? DEFAULT_REGION;
  const scope = `${day}/${region}/${SERVICE}/aws4_request`;
  const query: Record<string, string> = {
    ...options.query,
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${credentials.accessKeyId}/${scope}`,
    'X-Amz-Date': date,
    'X-Amz-Expires': String(expiresInSeconds),
    'X-Amz-SignedHeaders': 'host',
  };
  const canonicalRequest = [
    options.method,
    encodeRfc3986(decodeURIComponent(url.pathname), true),
    canonicalQuery(query),
    `host:${url.host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const signature = createHmac(
    'sha256',
    signingKey(credentials.secretAccessKey, day, region),
  )
    .update(
      ['AWS4-HMAC-SHA256', date, scope, sha256Hex(canonicalRequest)].join('\n'),
    )
    .digest('hex');
  return `${url.origin}${url.pathname}?${canonicalQuery(query)}&X-Amz-Signature=${signature}`;
}

/** Headers for a request with the credentials in the `Authorization` header. */
export function signHeaders(options: {
  method: string;
  url: URL;
  credentials: SigV4Credentials;
  body?: Buffer;
  headers?: Record<string, string>;
  now?: Date;
  region?: string;
}): Record<string, string> {
  const { url, credentials } = options;
  const date = amzDate(options.now ?? new Date());
  const day = date.slice(0, 8);
  const region = options.region ?? DEFAULT_REGION;
  const scope = `${day}/${region}/${SERVICE}/aws4_request`;
  const payloadHash = sha256Hex(options.body ?? '');
  const headers: Record<string, string> = {
    ...options.headers,
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': date,
  };
  const names = Object.keys(headers)
    .map((name) => name.toLowerCase())
    .sort();
  const byLowerName = Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [
      name.toLowerCase(),
      value.trim(),
    ]),
  );
  const canonicalRequest = [
    options.method,
    encodeRfc3986(decodeURIComponent(url.pathname), true),
    canonicalQuery(Object.fromEntries(url.searchParams)),
    names.map((name) => `${name}:${byLowerName[name]}\n`).join(''),
    names.join(';'),
    payloadHash,
  ].join('\n');
  const signature = createHmac(
    'sha256',
    signingKey(credentials.secretAccessKey, day, region),
  )
    .update(
      ['AWS4-HMAC-SHA256', date, scope, sha256Hex(canonicalRequest)].join('\n'),
    )
    .digest('hex');
  return {
    ...headers,
    authorization: `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`,
  };
}
