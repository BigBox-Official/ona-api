import { Injectable } from '@nestjs/common';
import type { OpenLink } from '@prisma-generated/client';
import { replyByPassed } from '@ona-domain/guest-reply';
import {
  eventLabel,
  type InvitationKind,
} from '@ona-domain/invitation-content';
import { eventHasPassed } from '@ona-domain/wedding-dates';
import { pageOg, type PageOg } from './page-og';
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
/** `ended` once the event's day has gone by: names, date and a thank-you, no RSVP. */
export type PageState = 'live' | 'ended';

/**
 * What a guest link shows, independent of how it's drawn: the server-rendered
 * page uses it today, and a separate front end (say, a Next.js app) can fetch
 * the same thing as JSON from `/v1/public/pages`.
 */
export interface GuestPage {
  kind: PageKind;
  mode: InviteMode;
  state: PageState;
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
  /** The link preview: meta tag copy and what a preview image is drawn from. */
  og: PageOg;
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

  /**
   * The token decides; the wedding's link name in the URL must be its own.
   * After the retention purge no token is left, so any token under the
   * wedding's link name shows its thank-you page, with no guest name.
   */
  async personal(weddingSlug: string, token: string): Promise<PageResult> {
    const record = await this.links.personal(token);
    const match = await this.links.weddingBySlug(weddingSlug);
    if (match.state === 'none') return null;
    if (!record) {
      const ended = await this.links.purgedWeddingInvitation(match.weddingId);
      if (!ended) return null;
      if (match.state === 'alias') return { movedTo: match.currentSlug };
      return this.page({
        mode: 'personal',
        invitation: ended,
        greeting: null,
        allowance: 0,
      });
    }
    if (match.weddingId !== record.invitation.weddingId) return null;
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
    // A preview shows the draft as it would look live, whatever the date.
    const ended = input.mode !== 'preview' && eventHasPassed(event);

    if (ended) return this.endedPage(input, locked);

    const data = locked
      ? {
          mode: input.mode,
          state: 'live',
          api: '/api',
          invitationId: invitation.id,
          locked: true,
        }
      : {
          mode: input.mode,
          state: 'live',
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
            label: eventLabel({
              kind: event.kind as InvitationKind,
              name: event.name,
            }),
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

    return {
      page: {
        kind: kindOf(input.mode),
        mode: input.mode,
        state: 'live',
        invitationId: invitation.id,
        snapshot,
        greeting: input.greeting,
        guestName,
        allowance: input.allowance,
        locked,
        closedMessage: input.closedMessage ?? null,
        og: pageOg({
          snapshot,
          greeting: input.greeting,
          guestName,
          allowance: input.allowance,
          locked,
          ended: false,
        }),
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
  /**
   * The thank-you page after the event: no RSVP, no music, no script (so no
   * opens are recorded). Behind a code that was never entered, it keeps to
   * the names, as the code screen does.
   */
  private endedPage(input: PageInput, locked: boolean): PageResult {
    const { invitation } = input;
    const { snapshot } = invitation;
    const { event, content } = snapshot;
    return {
      page: {
        kind: kindOf(input.mode),
        mode: input.mode,
        state: 'ended',
        invitationId: invitation.id,
        snapshot,
        greeting: input.greeting,
        guestName: null,
        allowance: 0,
        locked,
        closedMessage: null,
        og: pageOg({
          snapshot,
          greeting: input.greeting,
          guestName: input.record?.party.members[0]?.name ?? null,
          allowance: input.allowance,
          locked,
          ended: true,
        }),
        data: {
          mode: input.mode,
          state: 'ended',
          invitationId: invitation.id,
          locked,
          couple: coupleNames(invitation),
          event: locked
            ? null
            : {
                label: eventLabel({
                  kind: event.kind as InvitationKind,
                  name: event.name,
                }),
                date: event.date,
                timezone: event.timezone,
                fullDate: event.date ? fullDate(event.date) : null,
              },
          thanks: locked ? null : (content.thanks.message ?? null),
        },
        mediaOrigins: [],
      },
    };
  }
}

function kindOf(mode: InviteMode): PageKind {
  return mode === 'preview' ? 'preview' : mode === 'open' ? 'open' : 'personal';
}

function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}
