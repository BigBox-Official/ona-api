import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Put,
  Query,
} from '@nestjs/common';
import { ApiParam } from '@nestjs/swagger';
import { IsIn, Matches } from 'class-validator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import {
  KEEPSAKE_DESIGNS,
  type KeepsakeDesign,
} from '@ona-domain/keepsake-designs';
import type { AuthUser } from '@utils/types/auth-user.type';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { AdminBaseController } from '../admin-base.controller';
import { AdminKeepsakesService } from './admin-keepsakes.service';
import { SetKeepsakePriceDto } from './dto/set-keepsake-price.dto';
import { AdminKeepsakePriceEntity } from './entities/admin-keepsake-price.entity';
import { AdminKeepsakeFilterDto } from './dto/admin-keepsake-filter.dto';
import { AdminKeepsakeListItemEntity } from './entities/admin-keepsake-list.entity';

/** `/admin/keepsakes/prices/:design/:currency` */
class PriceParamsDto {
  @IsIn(KEEPSAKE_DESIGNS)
  design!: KeepsakeDesign;

  @Matches(/^[A-Z]{3}$/, {
    message: 'Use a three-letter currency code in capitals.',
  })
  currency!: string;
}

@Controller('keepsakes')
export class AdminKeepsakesController extends AdminBaseController {
  constructor(private readonly keepsakes: AdminKeepsakesService) {
    super();
  }

  @Get('prices')
  @ApiDoc({
    summary: 'What each keepsake design costs, per currency',
    description:
      'Every price row, by design then currency. Zero is free. A design with no row in a currency isn’t for sale there (Classic with no row is free). A wedding is charged in its own currency; with none priced for it, in USD.',
    type: AdminKeepsakePriceEntity,
    isArray: true,
  })
  prices() {
    return this.keepsakes.prices();
  }

  @Put('prices')
  @ApiDoc({
    summary: 'Set the price of one design in one currency',
    description:
      'Creates or replaces it (minor units; 0 is free). Doesn’t change what anyone already paid. Audit: `keepsake_price.set`.',
    type: AdminKeepsakePriceEntity,
  })
  setPrice(@CurrentUser() admin: AuthUser, @Body() dto: SetKeepsakePriceDto) {
    return this.keepsakes.setPrice(admin, dto);
  }

  @Delete('prices/:design/:currency')
  @HttpCode(204)
  @ApiParam({ name: 'design', enum: KEEPSAKE_DESIGNS })
  @ApiParam({
    name: 'currency',
    description: 'ISO currency code in capitals, e.g. NGN',
    example: 'NGN',
  })
  @ApiDoc({
    summary: 'Stop selling a design in a currency',
    description:
      'Removes the row: the design is no longer for sale in that currency (Classic becomes free again). Audit: `keepsake_price.removed`.',
    status: 204,
    raw: true,
  })
  async removePrice(
    @CurrentUser() admin: AuthUser,
    @Param() { design, currency }: PriceParamsDto,
  ): Promise<void> {
    await this.keepsakes.removePrice(admin, design, currency);
  }

  @Get()
  @ApiDoc({
    summary: 'Keepsake jobs across the platform, newest first',
    description:
      'Filter by `status` (Home links failed ones here) or `weddingId`. Status, pages, size and dates only: files are never downloadable from admin.',
    type: AdminKeepsakeListItemEntity,
    isArray: true,
    isPaginated: true,
  })
  list(@Query() filter: AdminKeepsakeFilterDto) {
    return this.keepsakes.list(filter);
  }
}
