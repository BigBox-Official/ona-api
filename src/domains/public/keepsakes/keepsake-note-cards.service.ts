import { randomInt } from 'node:crypto';
import {
  HttpStatus,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isContributor } from '@domains/public/parties/utils/contributor-rules';
import { LIVE_RECORD } from '@domains/public/parties/utils/party-queries';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import { DatabaseService } from '@shared/database/database.service';
import { LoggerService } from '@shared/logger/logger.service';
import { PdfRenderer } from '@shared/pdf/pdf-renderer';
import { sanitizeToClass } from '@utils/functions/serialization';
import { NoteCardDto } from './dto/note-card.dto';
import { NoteCardEntity } from './entities/note-card.entity';
import { NOTE_CARD_VARIANTS, noteCardPage } from './template/note-card-page';
import { lookOf } from '@ona-domain/look';

const CARD = { width: 1080, height: 1920 } as const;

const noteNotFound = () =>
  new NotFoundException({
    code: 'NOTE_NOT_FOUND',
    message: 'There’s no note from that guest to share.',
  });

/**
 * One guest's note as a picture to share (WhatsApp, a status, the camera
 * roll). Free for everyone. Made on request and handed straight back, so
 * nothing is stored; the note is the reply's `message`, found by party and
 * invitation. It carries the note and a name, never contact details.
 */
@Injectable()
export class KeepsakeNoteCardsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
    private readonly renderer: PdfRenderer,
    private readonly logger: LoggerService,
  ) {}

  async make(
    userId: string,
    partyId: string,
    invitationId: string,
    dto: NoteCardDto,
  ) {
    // Whoever can see the guest can see their note, past weddings included
    // (until the purge, which deletes the notes with the guests).
    const { member, party } = await this.policy.party(
      userId,
      partyId,
      'addGuests',
      { read: true },
    );
    if (
      isContributor(member) &&
      !member.allowedInvitationIds.includes(invitationId)
    ) {
      throw noteNotFound();
    }

    const record = await this.db.partyInvitation.findFirst({
      where: {
        partyId,
        invitationId,
        pendingApproval: false,
        response: { not: 'none' },
        ...LIVE_RECORD,
      },
      select: {
        message: true,
        party: {
          select: {
            approval: true,
            members: {
              orderBy: { position: 'asc' },
              take: 1,
              select: { name: true },
            },
          },
        },
        invitation: {
          select: {
            theme: true,
            palette: true,
            nameStyle: true,
            emblem: true,
          },
        },
      },
    });
    const text = record?.message?.trim();
    if (!record || !text || record.party.approval === 'pending') {
      throw noteNotFound();
    }

    const wedding = await this.db.wedding.findUniqueOrThrow({
      where: { id: party.weddingId },
      select: { nameA: true, nameB: true },
    });
    const full = (record.party.members[0]?.name ?? '')
      .trim()
      .replace(/\s+/g, ' ');
    const from = dto.noteNames === 'full' ? full : (full.split(' ')[0] ?? '');

    let png: Buffer;
    try {
      png = await this.renderer.renderImage(
        noteCardPage(
          {
            nameA: wedding.nameA,
            nameB: wedding.nameB,
            look: lookOf(record.invitation),
          },
          { text, from },
          dto.style ?? NOTE_CARD_VARIANTS[randomInt(NOTE_CARD_VARIANTS.length)],
        ),
        CARD,
      );
    } catch (error) {
      this.logger.error(
        `Note card for party ${partyId} failed: ${(error as Error).message}`,
        undefined,
        KeepsakeNoteCardsService.name,
      );
      throw new HttpException(
        {
          code: 'NOTE_IMAGE_UNAVAILABLE',
          message: 'We couldn’t make the picture. Please try again shortly.',
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return sanitizeToClass(NoteCardEntity, {
      contentType: 'image/png',
      ...CARD,
      base64: png.toString('base64'),
    });
  }
}
