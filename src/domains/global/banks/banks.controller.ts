import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Ip,
  Post,
  Query,
} from '@nestjs/common';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsIn, IsString, Matches } from 'class-validator';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { OptionalAuth } from '@common/decorators/optional-auth/optional-auth.decorator';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import {
  BANK_COUNTRIES,
  type BankCountry,
  RESOLVABLE_BANK_COUNTRIES,
} from '@ona-domain/banks';
import type { AuthUser } from '@utils/types/auth-user.type';
import { TimeHelpers } from '@utils/functions/time-utils';
import { BanksService } from './banks.service';

const upperCase = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class ListBanksDto {
  @ApiProperty({ enum: BANK_COUNTRIES, enumName: 'BankCountry' })
  @Transform(upperCase)
  @IsIn(BANK_COUNTRIES, {
    message: `Choose one of ${BANK_COUNTRIES.join(', ')}.`,
  })
  country!: BankCountry;
}

export class ResolveAccountDto {
  @ApiProperty({
    enum: BANK_COUNTRIES,
    enumName: 'BankCountry',
    description: `Account names can be looked up in ${RESOLVABLE_BANK_COUNTRIES.join(' and ')} only`,
  })
  @Transform(upperCase)
  @IsIn(BANK_COUNTRIES, {
    message: `Choose one of ${BANK_COUNTRIES.join(', ')}.`,
  })
  country!: BankCountry;

  @ApiProperty({ description: "A bank's `code` from the list" })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Choose a bank.' })
  @Matches(/^[A-Za-z0-9-]{2,12}$/, { message: 'Choose a bank from the list.' })
  bankCode!: string;

  @ApiProperty({ example: '0001234567' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/[\s-]/g, '') : value,
  )
  @IsString({ message: 'Enter the account number.' })
  @Matches(/^\d{6,20}$/, {
    message: 'Enter the account number using digits only.',
  })
  accountNumber!: string;
}

@ExposeSwagger()
export class BankEntity {
  @ApiProperty({ example: 'Access Bank' })
  name!: string;

  @ApiProperty({
    example: '044',
    description: 'Send this to look up an account',
  })
  code!: string;
}

@ExposeSwagger()
export class ResolvedAccountEntity {
  @ApiProperty({
    enum: ['verified', 'unverified'],
    description:
      '`unverified` means the lookup service could not answer: the account can still be saved',
  })
  status!: 'verified' | 'unverified';

  @ApiProperty({ type: 'string', nullable: true, example: 'Okafor Ada Grace' })
  accountName!: string | null;
}

// Open: the wizard (gifts bank account) runs before sign-up.
@ApiTags('Banks')
@Controller('banks')
export class BanksController {
  constructor(private readonly banks: BanksService) {}

  @IsPublic()
  @Get()
  @Throttle({ default: { limit: 30, ttl: TimeHelpers.minuteToMs(1) } })
  @Header('Cache-Control', `private, max-age=${TimeHelpers.hoursToSeconds(1)}`)
  @ApiDoc({
    summary: 'List the banks in a country',
    description:
      'Nigeria, Ghana, Kenya and South Africa, sorted by name. Cached for a day on our side.',
    type: BankEntity,
    isArray: true,
  })
  list(@Query() { country }: ListBanksDto) {
    return this.banks.list(country);
  }

  // Signed in or not: a signed-in caller is limited by account, others by address.
  @OptionalAuth()
  @Post('resolve')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: TimeHelpers.minuteToMs(1) } })
  @ApiDoc({
    summary: "Look up an account holder's name",
    description:
      'Nigeria and Ghana only (`422 COUNTRY_NOT_SUPPORTED` elsewhere). Never cached. No such account is `422 ACCOUNT_NOT_FOUND`; if the lookup service is down the answer is `unverified`, so the account can still be saved. Open to anyone, since the wizard runs before sign-up: 10 lookups an hour per address, or 20 per account when signed in.',
    type: ResolvedAccountEntity,
  })
  resolve(
    @Body() dto: ResolveAccountDto,
    @Ip() ip: string,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.banks.resolve(
      { userId: user?.id, ip },
      dto.country,
      dto.bankCode,
      dto.accountNumber,
    );
  }
}
