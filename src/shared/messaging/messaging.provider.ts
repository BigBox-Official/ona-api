import type { OtpChannel } from '@prisma-generated/client';

export interface OtpMessage {
  phone: string;
  code: string;
  channel: OtpChannel;
}

/** The link an open-link guest uses to change their reply. */
export interface EditLinkMessage {
  phone: string;
  guestName: string;
  /** "Tolu & Marco". */
  coupleNames: string;
  /** A credential: never log it. */
  url: string;
}

/** How phone messages are sent. Every message is billed, so all sends go through here. */
export abstract class MessagingProvider {
  abstract sendOtp(message: OtpMessage): Promise<void>;
  abstract sendEditLink(message: EditLinkMessage): Promise<void>;
}
