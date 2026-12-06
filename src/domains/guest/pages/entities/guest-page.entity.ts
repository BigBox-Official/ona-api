import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import {
  AsoebiSectionDto,
  DaySectionDto,
  DressSectionDto,
  FaqSectionDto,
  GiftsSectionDto,
  RsvpSectionDto,
  StaySectionDto,
  ThanksSectionDto,
  WhereSectionDto,
} from '@domains/public/invitations/dto/invitation-content.dto';
import { INVITATION_KINDS } from '@ona-domain/invitation-content';
import { EMBLEMS, type EmblemId } from '@ona-domain/emblems';
import {
  NAME_STYLES,
  PALETTES,
  THEMES,
  type NameStyle,
  type Palette,
  type Theme,
} from '@ona-domain/look';
import {
  GuestReplyEntity,
  GuestReplyMemberEntity,
} from '../../rsvp/entities/guest-reply.entity';

const nameStyle = { enum: NAME_STYLES, enumName: 'NameStyle' } as const;
const emblem = { enum: EMBLEMS, enumName: 'Emblem' } as const;
const theme = { enum: THEMES, enumName: 'Theme' } as const;
const palette = { enum: PALETTES, enumName: 'Palette' } as const;

/** The link preview's copy, and what a preview image is drawn from. */
@ExposeSwagger()
export class GuestPageOgEntity {
  @ApiProperty({ example: "Tolu & Marco · You're invited" })
  title!: string;

  @ApiProperty({
    example: 'For Mr & Mrs Okafor + 2 · Traditional, 11 June 2027',
  })
  description!: string;

  @ApiProperty() nameA!: string;
  @ApiProperty() nameB!: string;
  @ApiProperty(nameStyle) nameStyle!: NameStyle;
  @ApiProperty(emblem) emblem!: EmblemId;
  @ApiProperty(theme) theme!: Theme;
  @ApiProperty(palette) palette!: Palette;

  @ApiProperty({ example: 'T&M' })
  monogram!: string;

  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'Null behind a code',
  })
  eventName!: string | null;

  @ApiProperty({ type: 'string', format: 'date', nullable: true })
  date!: string | null;

  @ApiProperty({
    type: 'string',
    format: 'date',
    nullable: true,
    description: 'Null when not set, behind a code, or after the event',
  })
  replyBy!: string | null;

  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'Personal links only',
  })
  guestFirstName!: string | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: 'Personal links only, while replies are open',
  })
  plusOnes!: number | null;
}

/** The song playing on the page. */
@ExposeSwagger()
export class GuestPageTrackEntity {
  @ApiProperty() title!: string;
  @ApiProperty() version!: string;
  @ApiProperty() opusUrl!: string;
  @ApiProperty() aacUrl!: string;
}

/** The track as the invitation holds it. */
@ExposeSwagger()
export class GuestInvitationTrackEntity extends GuestPageTrackEntity {
  @ApiProperty() id!: string;
  @ApiProperty() durationSec!: number;
}

@ExposeSwagger()
export class GuestInvitationEventEntity {
  @ApiProperty({ enum: INVITATION_KINDS, enumName: 'InvitationKind' })
  kind!: string;

  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'Set for kind `other`',
  })
  name!: string | null;

  @ApiProperty({ type: 'string', format: 'date', nullable: true })
  date!: string | null;

  @ApiProperty()
  noDateYet!: boolean;

  @ApiProperty({ description: 'IANA time zone where the event happens' })
  timezone!: string;
}

@ExposeSwagger()
export class GuestSwatchEntity {
  @ApiProperty({ example: '#B4532A' })
  hex!: string;

  @ApiProperty({ example: 'Terracotta' })
  name!: string;
}

/** The dress section as guests get it: with its colours already resolved. */
@ExposeSwagger()
export class GuestDressSectionEntity extends DressSectionDto {
  @ApiProperty({
    type: () => GuestSwatchEntity,
    isArray: true,
    description: 'The palette’s colours, then the couple’s own, each named',
  })
  swatches!: GuestSwatchEntity[];
}

/**
 * An invitation's content as a guest is sent it. A section the couple switched
 * off, or switched on without what it needs, is not here at all (so `shown` is
 * always true on the ones that are). `rsvp` and `thanks` are always here.
 */
@ExposeSwagger()
export class GuestInvitationContentEntity {
  @ApiPropertyOptional({ type: () => WhereSectionDto }) where?: WhereSectionDto;
  @ApiPropertyOptional({ type: () => DaySectionDto }) day?: DaySectionDto;
  @ApiPropertyOptional({ type: () => GuestDressSectionEntity })
  dress?: GuestDressSectionEntity;
  @ApiPropertyOptional({ type: () => AsoebiSectionDto })
  asoebi?: AsoebiSectionDto;
  @ApiPropertyOptional({ type: () => StaySectionDto }) stay?: StaySectionDto;
  @ApiPropertyOptional({ type: () => GiftsSectionDto }) gifts?: GiftsSectionDto;
  @ApiPropertyOptional({ type: () => FaqSectionDto }) faq?: FaqSectionDto;
  @ApiProperty({ type: () => RsvpSectionDto }) rsvp!: RsvpSectionDto;
  @ApiProperty({ type: () => ThanksSectionDto }) thanks!: ThanksSectionDto;
}

/**
 * The invitation a page draws: the published snapshot (the draft, for a
 * preview) with the couple's live names. Less of it while the page is behind a
 * code that wasn't entered (names and look only) and after the event (names,
 * look and emblem only), so everything past the look is optional.
 */
@ExposeSwagger()
export class GuestInvitationEntity {
  @ApiProperty() nameA!: string;
  @ApiProperty() nameB!: string;
  @ApiProperty(nameStyle) nameStyle!: NameStyle;
  @ApiProperty(theme) theme!: Theme;
  @ApiProperty(palette) palette!: Palette;

  @ApiPropertyOptional(emblem) emblem?: EmblemId;

  @ApiPropertyOptional({
    description: 'ISO currency code, for gifts and aso-ebi',
  })
  currency?: string;

  @ApiPropertyOptional({
    type: () => GuestInvitationTrackEntity,
    nullable: true,
  })
  music?: GuestInvitationTrackEntity | null;

  @ApiPropertyOptional({ type: () => GuestInvitationEventEntity })
  event?: GuestInvitationEventEntity;

  @ApiPropertyOptional({
    type: () => GuestInvitationContentEntity,
    description:
      'Only the sections a guest should see: switched on and filled in. The rest are left out, not flagged.',
  })
  content?: GuestInvitationContentEntity;
}

@ExposeSwagger()
export class GuestPageAskEntity {
  @ApiProperty() dietary!: boolean;
  @ApiProperty() song!: boolean;
  @ApiProperty() note!: boolean;
}

/** When and where the event is, as the page words it. */
@ExposeSwagger()
export class GuestPageEventEntity {
  @ApiProperty({
    example: 'White wedding',
    description: 'What to call the event: its name, else its kind’s label',
  })
  label!: string;

  @ApiPropertyOptional({
    type: 'integer',
    format: 'int64',
    nullable: true,
    description:
      'When it starts, in milliseconds since 1970 (a JSON number). Live pages only; null without a date',
  })
  startsAt?: number | null;

  @ApiPropertyOptional({
    description: 'Whether `startsAt` has a time of day. Live pages only',
  })
  hasTime?: boolean;

  @ApiPropertyOptional({
    type: 'string',
    format: 'date',
    nullable: true,
    description: 'YYYY-MM-DD. Ended pages only (a live page has `startsAt`)',
  })
  date?: string | null;

  @ApiProperty() timezone!: string;

  @ApiPropertyOptional({
    type: 'string',
    nullable: true,
    example: '11 June',
    description: 'Live pages only',
  })
  dayMonth?: string | null;

  @ApiProperty({
    type: 'string',
    nullable: true,
    example: 'Friday, 11 June 2027',
  })
  fullDate!: string | null;
}

/**
 * One guest page, from any kind of link. What is filled in depends on the
 * page: a page behind an unentered code (`locked`) has only the routing
 * fields, and an `ended` page has only names, date and the thank-you.
 */
@ExposeSwagger()
export class GuestPageEntity {
  @ApiProperty({ enum: ['personal', 'open', 'edit', 'preview'] })
  mode!: 'personal' | 'open' | 'edit' | 'preview';

  @ApiProperty({
    enum: ['live', 'ended'],
    description: '`ended` from the day after the event: a thank-you, no RSVP',
  })
  state!: 'live' | 'ended';

  @ApiProperty({
    description: 'Where this API is, for the page’s own calls: `/api`',
  })
  api!: string;

  @ApiProperty()
  invitationId!: string;

  @ApiProperty({
    description:
      '"Code to open" and not unlocked: show the code screen. Unlock with `POST /public/unlock`, then ask for the page again with the cookie it sets',
  })
  locked!: boolean;

  @ApiProperty({
    type: 'string',
    nullable: true,
    example: 'Mr & Mrs Adeyemi',
    description: 'Personal links',
  })
  greeting!: string | null;

  @ApiProperty({
    type: 'string',
    nullable: true,
    description:
      'Set when an open link is not taking replies: show it instead of the form',
  })
  closedMessage!: string | null;

  @ApiProperty({ type: () => GuestPageOgEntity })
  og!: GuestPageOgEntity;

  @ApiProperty({ type: () => GuestInvitationEntity })
  invitation!: GuestInvitationEntity;

  @ApiPropertyOptional({
    description: 'Personal links: the guest’s own token, for replying',
  })
  token?: string;

  @ApiPropertyOptional({ description: 'Open links: the code to reply with' })
  openLinkCode?: string;

  @ApiPropertyOptional({ example: 'Tolu & Marco' })
  couple?: string;

  @ApiPropertyOptional({ description: 'The first name in the couple’s order' })
  firstNameA?: string;

  @ApiPropertyOptional({ description: 'Plus-ones this guest may bring' })
  allowance?: number;

  @ApiPropertyOptional({
    type: 'string',
    nullable: true,
    description: 'Prefills the form',
  })
  guestName?: string | null;

  @ApiPropertyOptional({
    type: () => GuestReplyMemberEntity,
    isArray: true,
    description: 'The party’s named people, the guest first',
  })
  members?: GuestReplyMemberEntity[];

  @ApiPropertyOptional({
    type: () => GuestReplyEntity,
    nullable: true,
    description: 'Their earlier reply, if any',
  })
  reply?: GuestReplyEntity | null;

  @ApiPropertyOptional({
    type: () => GuestPageAskEntity,
    description: 'Which optional questions the form asks',
  })
  ask?: GuestPageAskEntity;

  @ApiPropertyOptional({ description: 'Not taking replies' })
  closed?: boolean;

  @ApiPropertyOptional({
    type: () => GuestPageEventEntity,
    nullable: true,
    description: 'Null on an ended page behind a code',
  })
  event?: GuestPageEventEntity | null;

  @ApiPropertyOptional({ type: () => GuestPageTrackEntity, nullable: true })
  music?: GuestPageTrackEntity | null;

  @ApiPropertyOptional({
    type: 'string',
    nullable: true,
    description: 'The couple’s thank-you message',
  })
  thanks?: string | null;
}

/** The wedding’s link name changed: the same link under its current name. */
@ExposeSwagger()
export class GuestPageMovedEntity {
  @ApiProperty({
    description:
      'The wedding’s current link name (slug): ask for the same link under it',
  })
  movedTo!: string;
}
