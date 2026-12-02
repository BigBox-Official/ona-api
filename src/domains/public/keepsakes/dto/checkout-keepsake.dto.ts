import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';
import {
  KEEPSAKE_DESIGNS,
  type KeepsakeDesign,
} from '@ona-domain/keepsake-designs';

export class CheckoutKeepsakeDto {
  @ApiProperty({ enum: KEEPSAKE_DESIGNS, enumName: 'KeepsakeDesign' })
  @IsIn(KEEPSAKE_DESIGNS)
  design!: KeepsakeDesign;

  @ApiPropertyOptional({
    description:
      "Where the buyer's browser goes after paying; the reference is added to it (`?reference=…`). Must be on the web app's own origin (a universal link works for the app). Default: the wedding's page in the web app.",
    example: 'https://onarsvp.com/weddings/…/keepsake',
  })
  @IsOptional()
  @IsUrl({ require_tld: false, protocols: ['http', 'https'] })
  @MaxLength(500)
  returnUrl?: string;
}

export const STORE_PLATFORMS = ['apple', 'google'] as const;

export class RedeemStorePurchaseDto {
  @ApiProperty({ enum: STORE_PLATFORMS })
  @IsIn(STORE_PLATFORMS)
  platform!: (typeof STORE_PLATFORMS)[number];

  @ApiProperty({
    description:
      "Apple's signed transaction (JWS) or Google's purchase token, as the store gave it to the app. The app must have set the wedding's id as the purchase's account reference (Apple `appAccountToken`, Google `obfuscatedAccountId`).",
  })
  @IsString()
  @MaxLength(20000)
  receipt!: string;
}
