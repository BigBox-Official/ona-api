import { Injectable } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { Constants } from '@utils/constants/constants';
import { EmailService, type EmailAttachment } from '../email.service';
import { renderEmail } from '../render-email';
import {
  emailDate,
  emailDateTime,
  emailMoney,
  romanYear,
} from '../utils/email-format';
import { deepCover, emailLook } from '../utils/look-colours';

const DESIGN_NAMES: Record<string, string> = {
  classic: 'Classic',
  heirloom: 'Heirloom',
  signature: 'Signature',
};

const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

/** Emails to a couple's hosts about their wedding: keepsake, guest list, deadline. */
@Injectable()
export class WeddingEmailsService {
  constructor(
    private readonly email: EmailService,
    private readonly config: CustomConfigService,
  ) {}

  /** The keepsake, attached. Rejects if it can't be sent. */
  keepsakeReady(input: {
    to: string;
    nameA: string;
    nameB: string;
    theme: string;
    palette: string;
    design: string;
    pages: number | null;
    pdf: Buffer;
    fileName: string;
    /** The year of the wedding's last event, for the cover. */
    year: number | null;
    hours: number;
    /** The day guest details are deleted; null when they're kept. */
    purgeDate: string | null;
  }): Promise<void> {
    const couple = `${input.nameA} & ${input.nameB}`;
    const designLabel = DESIGN_NAMES[input.design] ?? DESIGN_NAMES.classic;
    const subject = `${couple} · Your guest book keepsake`;
    const keepsakeUrl = `${this.config.env.appBaseUrl}/keepsake`;
    const purge = input.purgeDate ? emailDate(input.purgeDate) : null;
    const fileMeta = [
      designLabel,
      ...(input.pages ? [`${input.pages} pages`] : []),
      megabytes(input.pdf.length),
    ].join(' · ');
    return this.email.send({
      to: input.to,
      subject,
      text: [
        `Your keepsake is ready\n\n${couple}'s guest book: who came, every note and the songs they asked for, in the ${designLabel} design. The PDF is attached to this email.`,
        `Save this copy somewhere safe. ${Constants.APP_NAME} doesn't keep keepsakes: the download in the app stops working in ${input.hours} hours, but this attachment is yours for good.`,
        `You can make it again as often as you like${purge ? ` until guest details are deleted on ${purge}` : ''}: ${keepsakeUrl}`,
      ].join('\n\n'),
      html: renderEmail('keepsake-ready', {
        title: subject,
        preheader:
          'Who came, every note and every song, in one book. The PDF is attached.',
        nameA: input.nameA,
        nameB: input.nameB,
        coverColor: deepCover(input.theme, input.palette),
        coverYear: input.year ? romanYear(input.year) : '',
        designLabel,
        fileName: input.fileName,
        fileMeta,
        hours: input.hours,
        purgeDate: purge,
        keepsakeUrl,
      }),
      attachments: [
        {
          filename: input.fileName,
          content: input.pdf,
          contentType: 'application/pdf',
        },
      ],
    });
  }

  /** The full guest list on deletion day. Rejects if it can't be sent (the purge retries). */
  guestListCopy(input: {
    to: string;
    nameA: string;
    nameB: string;
    count: number;
    attachment: EmailAttachment;
  }): Promise<void> {
    const couple = `${input.nameA} & ${input.nameB}`;
    const subject = `Your guest list for ${couple}`;
    return this.email.send({
      to: input.to,
      subject,
      text: [
        `As set in Privacy & data, the guest details for ${couple} have now been deleted from ${Constants.APP_NAME}.`,
        'Your full guest list is attached. It includes phone numbers and emails, so keep it somewhere safe.',
      ].join('\n\n'),
      html: renderEmail('guest-list-copy', {
        title: subject,
        preheader: 'Your full guest list is attached.',
        coupleNames: couple,
        fileName: input.attachment.filename,
        fileMeta: `${input.count} ${input.count === 1 ? 'party' : 'parties'} · names, contacts, replies, notes`,
      }),
      attachments: [input.attachment],
    });
  }

  /** "Signature is unlocked": the payment, tied to the wedding and the design. */
  receipt(input: {
    to: string;
    design: string;
    nameA: string;
    nameB: string;
    amount: number;
    currency: string;
    provider: string;
    reference: string;
    paidAt: Date;
    paidBy: string | null;
  }): Promise<void> {
    const couple = `${input.nameA} & ${input.nameB}`;
    const designName = DESIGN_NAMES[input.design] ?? DESIGN_NAMES.classic;
    const provider =
      input.provider.charAt(0).toUpperCase() + input.provider.slice(1);
    const subject = `Receipt · ${designName} keepsake for ${couple}`;
    const keepsakeUrl = `${this.config.env.appBaseUrl}/keepsake`;
    const rows = [
      { label: 'Item', value: `Guest book keepsake · ${designName}` },
      { label: 'Wedding', value: couple },
      { label: 'Amount', value: emailMoney(input.amount, input.currency) },
      { label: 'Paid with', value: provider },
      { label: 'Reference', value: input.reference },
      { label: 'Date', value: emailDateTime(input.paidAt) },
      ...(input.paidBy ? [{ label: 'Paid by', value: input.paidBy }] : []),
    ];
    return this.email.send({
      to: input.to,
      subject,
      // "Reply to this email with the reference."
      replyTo: this.config.env.email.replyTo,
      text: [
        `${designName} is unlocked for ${couple}`,
        rows.map((row) => `${row.label}: ${row.value}`).join('\n'),
        `Make the ${designName} PDF: ${keepsakeUrl}`,
        'Something wrong with this payment? Reply to this email with the reference.',
      ].join('\n\n'),
      html: renderEmail('receipt', {
        title: subject,
        preheader: `${emailMoney(input.amount, input.currency)} paid with ${provider}. ${designName} is unlocked for your wedding.`,
        designName,
        coupleNames: couple,
        rows,
        ctaText: `Make the ${designName} PDF`,
        keepsakeUrl,
      }),
    });
  }

  /** The morning after the last event: the day in numbers and what to do while it's fresh. */
  congratulations(input: {
    nameA: string;
    nameB: string;
    theme: string;
    palette: string;
    /** The last event's date (`YYYY-MM-DD`) and where it happened, if the couple said. */
    lastEvent: string;
    came: number;
    notes: number;
    songs: number;
    quote: { text: string; from: string } | null;
    /** The day guest details are deleted; null when they're kept. */
    purgeDate: string | null;
  }): { subject: string; text: string; html: string } {
    const couple = `${input.nameA} & ${input.nameB}`;
    const base = this.config.env.appBaseUrl;
    const subject = `Congratulations, ${couple} 🎉`;
    const listBody = input.purgeDate
      ? `Guest details are deleted on ${emailDate(input.purgeDate)}, as you chose. Save a copy, or keep them longer, before then.`
      : 'Save a copy of who came and how they replied.';
    return {
      subject,
      text: [
        `Congratulations, ${couple} 🎉`,
        `Married, ${emailDate(input.lastEvent)}`,
        'From all of us at Ona: we hope it was everything you wanted.',
        `${input.came} came to celebrate · ${input.notes} notes for you · ${input.songs} songs requested`,
        ...(input.quote
          ? [
              `"${input.quote.text}" (${input.quote.from}, one of ${input.notes} notes from your guests)`,
            ]
          : []),
        `While it's fresh\n1. Make your guest book keepsake: ${base}/keepsake\n2. Download your guest list.${input.purgeDate ? ` Guest details are deleted on ${emailDate(input.purgeDate)}, as you chose.` : ''}\n3. Your guests see your thank-you page. You can change the message in your invitation.`,
      ].join('\n\n'),
      html: renderEmail('wedding-complete', {
        title: subject,
        preheader: `${input.came} people came to celebrate. Here’s what to do while it’s fresh.`,
        strips: emailLook(input.theme, input.palette).strips,
        eyebrow: `Married · ${emailDate(input.lastEvent)}`,
        coupleNames: couple,
        came: input.came,
        notes: input.notes,
        songs: input.songs,
        quote: input.quote,
        listBody,
        thanksBody:
          'Their invitation links now show your thank-you message. You can change it in your invitation.',
        keepsakeUrl: `${base}/keepsake`,
        exportUrl: `${base}/export`,
      }),
    };
  }

  /**
   * The deadline reminder's email: its own message, handed to the delivery
   * queue to send with the push (and after quiet hours).
   */
  retentionReminder(input: {
    nameA: string;
    nameB: string;
    days: number;
    deleteOn: string;
  }): { subject: string; text: string; html: string } {
    const couple = `${input.nameA} & ${input.nameB}`;
    const deleteDate = emailDate(input.deleteOn);
    const base = this.config.env.appBaseUrl;
    const subject = `${couple} · Guest details are deleted in ${input.days} days`;
    return {
      subject,
      text: [
        `Guest details are deleted in ${input.days} days`,
        `On ${deleteDate}, as you chose in Privacy & data, ${Constants.APP_NAME} deletes your guests' names, contacts, notes and replies. Only a summary stays.`,
        `1. Download your guest list: ${base}/export\n2. Make your keepsake: ${base}/keepsake\n3. Or keep them longer in Privacy & data.`,
        "On the day, we'll also email the full list to you and your co-hosts.",
      ].join('\n\n'),
      html: renderEmail('retention-reminder', {
        title: subject,
        preheader: `Download your guest list or make your keepsake before ${deleteDate}.`,
        coupleNames: couple,
        days: input.days,
        deleteDate,
        exportUrl: `${base}/export`,
        keepsakeUrl: `${base}/keepsake`,
      }),
    };
  }
}
