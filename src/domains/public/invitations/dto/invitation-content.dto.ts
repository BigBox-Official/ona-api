import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsDateOnly } from '@common/decorators/validation/date-only/date-only.decorator';
import { IsHttpsUrl } from '@common/decorators/validation/https-url/https-url.decorator';
import {
  CONTENT_LIMITS,
  CURRENCIES,
  DRESS_PALETTE_IDS,
  GIFT_ICONS,
  HEX_COLOUR,
  LOCAL_TIME,
  type AsoebiSection,
  type Currency,
  type CustomColour,
  type DayItem,
  type DaySection,
  type DressPaletteId,
  type DressSection,
  type FaqItem,
  type FaqSection,
  type GiftAccount,
  type GiftIcon,
  type GiftIdea,
  type GiftsSection,
  type InvitationContent,
  type Money,
  type RsvpSection,
  type SectionKey,
  type StayPlace,
  type StaySection,
  type ThanksSection,
  type WhereSection,
} from '@ona-domain/invitation-content';

// Drafts can be incomplete: the checklist says what's missing. What's typed must
// still be well-formed and within size limits.

const OptionalText = (max: number) =>
  applyDecorators(
    ApiPropertyOptional({ maxLength: max }),
    IsOptional(),
    IsString(),
    MaxLength(max, { message: `Keep this under ${max} characters.` }),
  );

const RequiredText = (max: number, message: string) =>
  applyDecorators(
    ApiProperty({ maxLength: max }),
    IsString({ message }),
    IsNotEmpty({ message }),
    MaxLength(max, { message: `Keep this under ${max} characters.` }),
  );

const List = (item: () => new () => object, noun: string) =>
  applyDecorators(
    // Swagger reads `type` lazily only when the function is itself named `type`.
    ApiProperty({ type: () => item(), isArray: true }),
    IsArray(),
    ArrayMaxSize(CONTENT_LIMITS.items, {
      message: `That's a lot of ${noun}. Keep it to ${CONTENT_LIMITS.items}.`,
    }),
    ValidateNested({ each: true }),
    Type(item),
  );

const Switch = (description?: string) =>
  applyDecorators(
    ApiProperty({ description }),
    IsBoolean({ message: 'Send true or false.' }),
  );

const OptionalTime = () =>
  applyDecorators(
    ApiPropertyOptional({ example: '16:00' }),
    IsOptional(),
    Matches(LOCAL_TIME, { message: 'Use a 24-hour time, like 16:00.' }),
  );

const OptionalDate = () =>
  applyDecorators(
    ApiPropertyOptional({ example: '2027-05-01', format: 'date' }),
    IsOptional(),
    IsDateOnly(),
  );

const CurrencyField = () =>
  applyDecorators(
    ApiProperty({ enum: CURRENCIES }),
    IsIn(CURRENCIES, {
      message: `Pick one of these currencies: ${CURRENCIES.join(', ')}.`,
    }),
  );

export class WhereSectionDto implements WhereSection {
  @Switch('Show on invitation')
  shown!: boolean;

  @OptionalText(CONTENT_LIMITS.title)
  venue?: string;

  @OptionalText(CONTENT_LIMITS.line)
  address?: string;

  @OptionalTime()
  startTime?: string;

  @OptionalText(CONTENT_LIMITS.text)
  notes?: string;

  @Switch('Show "Open in Maps"')
  showMaps!: boolean;
}

export class DayItemDto implements DayItem {
  @OptionalTime()
  time?: string;

  @RequiredText(CONTENT_LIMITS.title, 'Say what happens, like "Ceremony".')
  title!: string;

  @OptionalText(CONTENT_LIMITS.line)
  note?: string;
}

export class DaySectionDto implements DaySection {
  @Switch('Show on invitation')
  shown!: boolean;

  @List(() => DayItemDto, 'moments')
  items!: DayItemDto[];
}

export class CustomColourDto implements CustomColour {
  @ApiProperty({ example: '#1F6F6B' })
  @Matches(HEX_COLOUR, { message: 'Pick a colour.' })
  hex!: string;

  /** Ignored on save: the server names the colour from the curated list. */
  @ApiProperty({
    readOnly: true,
    description: 'Nearest curated name, set by the server',
  })
  @IsOptional()
  @IsString()
  name!: string;
}

export class DressSectionDto implements DressSection {
  @Switch('Show on invitation')
  shown!: boolean;

  @OptionalText(CONTENT_LIMITS.title)
  code?: string;

  @OptionalText(CONTENT_LIMITS.line)
  guidance?: string;

  @ApiPropertyOptional({ enum: DRESS_PALETTE_IDS })
  @IsOptional()
  @IsIn(DRESS_PALETTE_IDS, { message: 'Pick one of the palettes.' })
  palette?: DressPaletteId;

  @ApiProperty({ type: () => CustomColourDto, isArray: true })
  @IsArray()
  @ArrayMaxSize(CONTENT_LIMITS.customColours, {
    message: `Pick up to ${CONTENT_LIMITS.customColours} colours.`,
  })
  @ValidateNested({ each: true })
  @Type(() => CustomColourDto)
  custom!: CustomColourDto[];
}

export class MoneyDto implements Money {
  @ApiProperty({
    description: 'Minor units (kobo, cents, pence)',
    example: 4500000,
  })
  @IsInt({ message: 'Enter the price as a whole amount.' })
  @Min(0, { message: 'Enter a price of 0 or more.' })
  @Max(1_000_000_000_000, { message: 'That price looks too high.' })
  amount!: number;

  @CurrencyField()
  currency!: Currency;
}

export class AsoebiSectionDto implements AsoebiSection {
  @Switch('Show on invitation')
  shown!: boolean;

  @OptionalText(CONTENT_LIMITS.sectionTitle)
  title?: string;

  @OptionalText(CONTENT_LIMITS.title)
  fabric?: string;

  @ApiPropertyOptional({ type: () => MoneyDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => MoneyDto)
  price?: MoneyDto;

  @OptionalText(60)
  priceUnit?: string;

  @OptionalDate()
  orderBy?: string;

  @OptionalText(CONTENT_LIMITS.text)
  howToOrder?: string;
}

export class StayPlaceDto implements StayPlace {
  @RequiredText(CONTENT_LIMITS.title, 'Add the name of the place.')
  name!: string;

  @OptionalText(CONTENT_LIMITS.line)
  description?: string;

  @OptionalText(60)
  bookingCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsHttpsUrl()
  @MaxLength(2000)
  mapsUrl?: string;
}

export class StaySectionDto implements StaySection {
  @Switch('Show on invitation')
  shown!: boolean;

  @List(() => StayPlaceDto, 'places')
  places!: StayPlaceDto[];
}

export class GiftIdeaDto implements GiftIdea {
  @RequiredText(CONTENT_LIMITS.title, 'Name the gift.')
  name!: string;

  @ApiProperty({ enum: GIFT_ICONS })
  @IsIn(GIFT_ICONS, { message: 'Pick one of the icons.' })
  icon!: GiftIcon;

  @OptionalText(CONTENT_LIMITS.line)
  note?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsHttpsUrl()
  @MaxLength(2000)
  url?: string;
}

export class GiftAccountDto implements GiftAccount {
  @OptionalText(60)
  label?: string;

  @CurrencyField()
  currency!: Currency;

  @RequiredText(CONTENT_LIMITS.title, 'Add the bank.')
  bank!: string;

  @RequiredText(40, 'Add the account number.')
  accountNumber!: string;

  @OptionalText(20)
  sortCode?: string;

  @OptionalText(20)
  routing?: string;

  @OptionalText(40)
  iban?: string;

  @RequiredText(CONTENT_LIMITS.title, 'Add the name on the account.')
  accountName!: string;

  @OptionalText(60)
  reference?: string;
}

export class GiftsSectionDto implements GiftsSection {
  @Switch('Show on invitation')
  shown!: boolean;

  @List(() => GiftIdeaDto, 'gift ideas')
  ideas!: GiftIdeaDto[];

  @List(() => GiftAccountDto, 'accounts')
  accounts!: GiftAccountDto[];
}

export class FaqItemDto implements FaqItem {
  @RequiredText(CONTENT_LIMITS.line, 'Add the question.')
  question!: string;

  @RequiredText(CONTENT_LIMITS.text, 'Add the answer.')
  answer!: string;
}

export class FaqSectionDto implements FaqSection {
  @Switch('Show on invitation')
  shown!: boolean;

  @List(() => FaqItemDto, 'questions')
  items!: FaqItemDto[];
}

export class RsvpSectionDto implements RsvpSection {
  @OptionalDate()
  replyBy?: string;

  @ApiProperty({ minimum: 0, maximum: CONTENT_LIMITS.maxPlusOnes })
  @IsInt({ message: 'Choose how many plus-ones.' })
  @Min(0, { message: 'Choose 0 or more plus-ones.' })
  @Max(CONTENT_LIMITS.maxPlusOnes, {
    message: `Choose up to ${CONTENT_LIMITS.maxPlusOnes} plus-ones.`,
  })
  defaultPlusOnes!: number;

  @Switch('Ask for dietary needs')
  askDietary!: boolean;

  @Switch('Ask for a song request')
  askSong!: boolean;

  @Switch('Ask for a note to the couple')
  askNote!: boolean;
}

export class ThanksSectionDto implements ThanksSection {
  @OptionalText(CONTENT_LIMITS.text)
  message?: string;
}

const Section = (dto: () => new () => object) =>
  applyDecorators(
    ApiProperty({ type: () => dto() }),
    ValidateNested(),
    Type(dto),
    IsDefined({ message: 'Send every section.' }),
  );

export const SECTION_DTOS: Record<SectionKey, new () => object> = {
  where: WhereSectionDto,
  day: DaySectionDto,
  dress: DressSectionDto,
  asoebi: AsoebiSectionDto,
  stay: StaySectionDto,
  gifts: GiftsSectionDto,
  faq: FaqSectionDto,
  rsvp: RsvpSectionDto,
  thanks: ThanksSectionDto,
};

/** The whole draft. Every section is sent; a section that's off keeps its details. */
export class InvitationContentDto implements InvitationContent {
  @Section(() => WhereSectionDto)
  where!: WhereSectionDto;

  @Section(() => DaySectionDto)
  day!: DaySectionDto;

  @Section(() => DressSectionDto)
  dress!: DressSectionDto;

  @Section(() => AsoebiSectionDto)
  asoebi!: AsoebiSectionDto;

  @Section(() => StaySectionDto)
  stay!: StaySectionDto;

  @Section(() => GiftsSectionDto)
  gifts!: GiftsSectionDto;

  @Section(() => FaqSectionDto)
  faq!: FaqSectionDto;

  @Section(() => RsvpSectionDto)
  rsvp!: RsvpSectionDto;

  @Section(() => ThanksSectionDto)
  thanks!: ThanksSectionDto;
}

const OptionalSection = (dto: () => new () => object) =>
  applyDecorators(
    ApiPropertyOptional({ type: () => dto() }),
    IsOptional(),
    ValidateNested(),
    Type(dto),
  );

/** Sections filled in during the wizard. Anything left out starts empty. */
export class WizardSectionsDto implements Partial<InvitationContent> {
  @OptionalSection(() => WhereSectionDto)
  where?: WhereSectionDto;

  @OptionalSection(() => DaySectionDto)
  day?: DaySectionDto;

  @OptionalSection(() => DressSectionDto)
  dress?: DressSectionDto;

  @OptionalSection(() => AsoebiSectionDto)
  asoebi?: AsoebiSectionDto;

  @OptionalSection(() => StaySectionDto)
  stay?: StaySectionDto;

  @OptionalSection(() => GiftsSectionDto)
  gifts?: GiftsSectionDto;

  @OptionalSection(() => FaqSectionDto)
  faq?: FaqSectionDto;

  @OptionalSection(() => RsvpSectionDto)
  rsvp?: RsvpSectionDto;

  @OptionalSection(() => ThanksSectionDto)
  thanks?: ThanksSectionDto;
}
