import { createHmac, timingSafeEqual } from 'node:crypto';
import type { NudgeStage } from '@ona-domain/nudges';

/**
 * What a link in a "bring them back" email carries: who, which wedding and
 * stage, and until when. The link works without signing in and does nothing but
 * record an answer or stop the reminders (DESIGN-SYNC §25), so the token is
 * single-purpose: its key is derived under its own label, and it holds no
 * personal details.
 */
export type NudgeTokenPurpose = 'answer' | 'stop';

export interface NudgeTokenPayload {
  /** What the link may do: record an answer, or stop the reminders. */
  p: NudgeTokenPurpose;
  /** User id. */
  u: string;
  /** Wedding id, or null for stage A. */
  w: string | null;
  s: NudgeStage;
  /** Expiry, seconds since the epoch. */
  exp: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const b64 = (value: Buffer | string) =>
  Buffer.from(value).toString('base64url');
const sign = (secret: string, body: string) =>
  createHmac('sha256', `${secret}:ona:nudge-token`).update(body).digest();

export function signNudgeToken(
  secret: string,
  payload: NudgeTokenPayload,
): string {
  const body = b64(JSON.stringify(payload));
  return `${body}.${b64(sign(secret, body))}`;
}

/** The payload, or null for a forged, damaged or expired token. */
export function verifyNudgeToken(
  secret: string,
  token: string,
  purpose: NudgeTokenPurpose,
  now = new Date(),
): NudgeTokenPayload | null {
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra !== undefined) return null;
  const given = Buffer.from(signature, 'base64url');
  const expected = sign(secret, body);
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return null;
  try {
    const payload = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8'),
    ) as NudgeTokenPayload;
    if (
      payload.p !== purpose ||
      typeof payload.u !== 'string' ||
      !UUID.test(payload.u) ||
      (payload.w !== null &&
        (typeof payload.w !== 'string' || !UUID.test(payload.w))) ||
      typeof payload.exp !== 'number'
    )
      return null;
    return payload.exp * 1000 > now.getTime() ? payload : null;
  } catch {
    return null;
  }
}
