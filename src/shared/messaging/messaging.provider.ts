import type { OtpChannelName } from '@ona-domain/accounts';

export interface OtpMessage {
  phone: string;
  code: string;
  channel: OtpChannelName;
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

/** How a phone message went: WhatsApp first, SMS as the fallback. */
export type PhoneChannel = 'whatsapp' | 'sms';

/** How phone messages are sent. Every message is billed, so all sends go through here. */
export abstract class MessagingProvider {
  abstract sendOtp(message: OtpMessage): Promise<void>;
  /** Resolves with the channel it went by, so the guest can be told where to look. */
  abstract sendEditLink(message: EditLinkMessage): Promise<PhoneChannel>;
}
