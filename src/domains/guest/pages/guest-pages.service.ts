import { Injectable } from '@nestjs/common';
import type { OpenLink } from '@prisma-generated/client';
import { replyByPassed } from '@ona-domain/guest-reply';
import {
  GuestLinksService,
  type GuestInvitation,
  type GuestRecord,
} from '../links/guest-links.service';
import { UnlockService } from '../links/unlock.service';
import { coupleNames, toReplyEntity } from '../rsvp/rsvp.service';
import type { GuestSnapshot } from '@domains/public/invitations/utils/guest-snapshot';
import {
  dayMonth,
  fullDate,
  zonedInstant,
} from '../invite-render/template/format';

export type InviteMode = 'personal' | 'open' | 'edit' | 'preview';
export type PageKind = 'personal' | 'open' | 'preview';

/**
 * What a guest link shows, independent of how it's drawn: the server-rendered
 * page uses it today, and a separate front end (say, a Next.js app) can fetch
 * the same thing as JSON from `/v1/public/pages`.
 */
export interface GuestPage {
  kind: PageKind;
  mode: InviteMode;
  invitationId: string;
  /** The published invitation (the draft, for a preview). */
  snapshot: GuestSnapshot;
  /** "Mr & Mrs Adeyemi" on a personal link. */
  greeting: string | null;
  /** The guest's own name, prefilled in the form. */
  guestName: string | null;
  /** Plus-ones this guest may bring. */
  allowance: number;
  /** "Code to open", not yet unlocked: show only the code screen. */
  locked: boolean;
  /** Set when an open link isn't taking replies. */
  closedMessage: string | null;
  /** What the page's script needs. Only routing fields when locked. */
  data: Record<string, unknown>;
  /** Where the music is served from, for the Content-Security-Policy. */
  mediaOrigins: string[];
}

export type PageResult =
  | { page: GuestPage }
  /** The wedding's link name changed: the same link under its current name. */
  | { movedTo: string }
  | null;

interface PageInput {
  mode: InviteMode;
  invitation: GuestInvitation;
  greeting: string | null;
  allowance: number;
  record?: GuestRecord;
  openLink?: OpenLink;
  locked?: boolean;
  closedMessage?: string | null;
}

/**
 * Turns a guest link into what its page shows. Null means the link leads
 * nowhere: callers answer the same way whatever the reason.
 */
@Injectable()
export class GuestPagesService {
  constructor(
    private readonly links: GuestLinksService,
    private readonly unlock: UnlockService,
  ) {}

  /** The token decides; the wedding's link name in the URL must be its own. */
  async personal(weddingSlug: string, token: string): Promise<PageResult> {
    const record = await this.links.personal(token);
    if (!record) return null;
    const match = await this.links.weddingBySlug(weddingSlug);
    if (
      match.state === 'none' ||
      match.weddingId !== record.invitation.weddingId
    ) {
      return null;
    }
    if (match.state === 'alias') {
      return { movedTo: match.currentSlug };
    }
    return this.page({
      mode: 'personal',
      invitation: record.invitation,
      greeting: record.party.name,
      allowance: record.party.allowance,
      record,
    });
  }

  async open(
    weddingSlug: string,
    invitationSlug: string,
    code: string | undefined,
    cookies: string | undefined,
  ): Promise<PageResult> {
    const match = await this.links.weddingBySlug(weddingSlug);
    if (match.state === 'none') return null;
    if (match.state === 'alias') return { movedTo: match.currentSlug };
    const invitation = await this.links.invitationBySlugs(
      match.weddingId,
      invitationSlug,
    );
    if (!invitation) return null;

    let link: OpenLink;
    if (code) {
      const found = await this.links.openLink(code);
      if (!found || found.invitation.id !== invitation.id) return null;
      link = found.link;
    } else {
      link = await this.links.defaultLink(invitation.id);
    }

    const content = invitation.snapshot.content;
    const closed =
      !link.accepting ||
      (link.closeOnReplyBy &&
        replyByPassed(content.rsvp.replyBy, invitation.timezone));
    return this.page({
      mode: 'open',
      invitation,
      greeting: null,
      allowance: link.plusOnes ?? content.rsvp.defaultPlusOnes,
      openLink: link,
      locked: !this.unlock.isUnlocked(invitation, cookies),
      closedMessage: closed
        ? `This link isn't taking replies any more. Contact ${coupleNames(invitation)} if you'd still like to reply.`
        : null,
    });
  }

  /** An open-link guest back to change their reply. The edit link bypasses any code. */
  async edit(editToken: string): Promise<PageResult> {
    const record = await this.links.edit(editToken);
    if (!record) return null;
    return this.page({
      mode: 'edit',
      invitation: record.invitation,
      greeting: null,
      allowance: record.party.allowance,
      record,
    });
  }

  async preview(invitationId: string, token: string): Promise<PageResult> {
    const invitation = await this.links.preview(invitationId, token);
    if (!invitation) return null;
    return this.page({
      mode: 'preview',
      invitation,
      greeting: null,
      allowance: invitation.snapshot.content.rsvp.defaultPlusOnes,
    });
  }

  private page(input: PageInput): PageResult {
    const { invitation, record } = input;
    const { snapshot } = invitation;
    const { event, content, music } = snapshot;
    const members = record?.party.members ?? [];
    const guestName = members[0]?.name ?? null;
    const locked = input.locked ?? false;

    const data = locked
      ? {
          mode: input.mode,
          api: '/api',
          invitationId: invitation.id,
          locked: true,
        }
      : {
          mode: input.mode,
          api: '/api',
          invitationId: invitation.id,
          locked: false,
          token: input.mode === 'personal' ? record?.token : undefined,
          openLinkCode: input.openLink?.code,
          couple: coupleNames(invitation),
          firstNameA: snapshot.nameA,
          allowance: input.allowance,
          guestName,
          members: members.map(({ name, type, diet, dietNote }) => ({
            name,
            type,
            diet,
            dietNote,
          })),
          reply:
            record && record.response !== 'none'
              ? toReplyEntity(record, { withContact: input.mode === 'edit' })
              : null,
          ask: {
            dietary: content.rsvp.askDietary,
            song: content.rsvp.askSong,
            note: content.rsvp.askNote,
          },
          closed: Boolean(input.closedMessage),
          event: {
            startsAt: event.date
              ? zonedInstant(
                  event.date,
                  content.where.startTime,
                  event.timezone,
                )
              : null,
            hasTime: Boolean(content.where.startTime),
            timezone: event.timezone,
            dayMonth: event.date ? dayMonth(event.date) : null,
            fullDate: event.date ? fullDate(event.date) : null,
          },
          music: music && {
            title: music.title,
            version: music.version,
            opusUrl: music.opusUrl,
            aacUrl: music.aacUrl,
          },
          thanks: content.thanks.message ?? null,
        };

    const kind: PageKind =
      input.mode === 'preview'
        ? 'preview'
        : input.mode === 'open'
          ? 'open'
          : 'personal';
    return {
      page: {
        kind,
        mode: input.mode,
        invitationId: invitation.id,
        snapshot,
        greeting: input.greeting,
        guestName,
        allowance: input.allowance,
        locked,
        closedMessage: input.closedMessage ?? null,
        data,
        mediaOrigins: music
          ? [
              ...new Set(
                [music.opusUrl, music.aacUrl].map(originOf).filter(Boolean),
              ),
            ]
          : [],
      },
    };
  }
}

function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}
