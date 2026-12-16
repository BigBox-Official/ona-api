import { TimeHelpers } from '@utils/functions/time-utils';
import type { EmailMessage } from './email.service';

export interface ResendSettings {
  from: string;
  replyTo: string;
  apiUrl: string;
}

const SEND_TIMEOUT_MS = TimeHelpers.secondsToMs(15);

/**
 * Sends one email through Resend's HTTP API (`POST /emails`), with no SDK.
 * Rejects on any failure so callers' retry rules (the retention purge, the
 * contact form's "stored first") work. The error names Resend's status and
 * error type only: never the recipient, subject or body, which can hold guest
 * details.
 */
export async function sendWithResend(
  settings: ResendSettings,
  apiKey: string,
  message: EmailMessage,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${settings.apiUrl}/emails`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: message.from ?? settings.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        ...(message.html ? { html: message.html } : {}),
        // Only the emails that invite a reply carry one.
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
        ...(message.headers ? { headers: message.headers } : {}),
        ...(message.attachments?.length
          ? {
              attachments: message.attachments.map((attachment) => ({
                filename: attachment.filename,
                content: Buffer.from(attachment.content).toString('base64'),
                content_type: attachment.contentType,
              })),
            }
          : {}),
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(
      `Resend could not be reached: ${error instanceof Error ? error.name : 'unknown error'}.`,
    );
  }

  if (response.ok) return;

  let kind = '';
  try {
    const body = (await response.json()) as { name?: unknown };
    if (typeof body.name === 'string') kind = ` (${body.name})`;
  } catch {
    // An unreadable error body still fails the send.
  }
  throw new Error(`Resend refused the email: ${response.status}${kind}.`);
}
