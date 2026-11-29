import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { AdminBaseController } from '../admin-base.controller';
import { AdminTransactionsService } from './admin-transactions.service';
import {
  AdminTransactionFilterDto,
  AdminTransactionSummaryDto,
} from './dto/admin-transaction-filter.dto';
import {
  AdminTransactionDetailEntity,
  AdminTransactionEntity,
} from './entities/admin-transaction.entity';
import { AdminTransactionSummaryEntity } from './entities/admin-transaction-summary.entity';

@Controller('transactions')
export class AdminTransactionsController extends AdminBaseController {
  constructor(private readonly transactions: AdminTransactionsService) {
    super();
  }

  @Get()
  @ApiDoc({
    summary: 'Transactions across the platform, newest first',
    description:
      'Every payment and store purchase, with what it paid for. `search` takes our reference or the provider’s id (the start of either is enough) or a buyer’s or transaction’s UUID. Filter by `status`, `provider`, `currency`, `weddingId`, `refunded=true` (refunded in full or in part) and `from` (inclusive) / `to` (exclusive), by when the checkout began. Admin grants aren’t transactions and never appear. Buyers are an id only.',
    type: AdminTransactionEntity,
    isArray: true,
    isPaginated: true,
  })
  list(@Query() filter: AdminTransactionFilterDto) {
    return this.transactions.list(filter);
  }

  @Get('summary')
  @ApiDoc({
    summary: 'Revenue totals, per currency',
    description:
      'Paid count, gross (the price paid, before refunds), refunded, net and pending checkouts, per currency and per provider, for the same `provider`, `currency`, `weddingId`, `from` and `to` filters. `groupBy=day|month` also splits each currency by when the checkout began (UTC), oldest first, for a chart. Currencies are never added together. A fee a buyer paid on top of the price isn’t revenue.',
    type: AdminTransactionSummaryEntity,
  })
  summary(@Query() filter: AdminTransactionSummaryDto) {
    return this.transactions.summary(filter);
  }

  @Get(':id')
  @ApiDoc({
    summary: 'One transaction in full',
    description:
      'Everything in the list row, plus each refund the provider confirmed (its own refund id, the amount, when) and the buyer’s name (never contact details). `404` for an unknown id.',
    type: AdminTransactionDetailEntity,
  })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.transactions.detail(id);
  }
}
