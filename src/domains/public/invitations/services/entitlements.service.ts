import { Injectable } from '@nestjs/common';
import {
  KEEPSAKE_DESIGNS,
  isKeepsakeDesign,
  type KeepsakeDesign,
  priceOf,
} from '@ona-domain/keepsake-designs';
import { DatabaseService } from '@shared/database/database.service';
import { Constants } from '@utils/constants/constants';

export interface KeepsakeDesignEntitlement {
  design: KeepsakeDesign;
  /** Free here, or paid for by this wedding. */
  unlocked: boolean;
  /** Minor units in `currency`; 0 is free; null means not for sale. */
  price: number | null;
}

export interface KeepsakeEntitlement {
  /** The currency the prices are in: the wedding's own where priced. */
  currency: string;
  designs: KeepsakeDesignEntitlement[];
}

/** What a wedding can use. Every wedding can publish in v1. */
@Injectable()
export class EntitlementsService {
  constructor(private readonly db: DatabaseService) {}

  canPublish(_weddingId: string): Promise<boolean> {
    return Promise.resolve(true);
  }

  /**
   * Each design is separate: free in the wedding's currency (price 0), or
   * bought by this wedding. A refunded purchase doesn't count. The prices are
   * the wedding's currency's; with none set for it, the fallback currency's.
   */
  async keepsakeEntitlement(weddingId: string): Promise<KeepsakeEntitlement> {
    const [wedding, purchases, prices] = await Promise.all([
      this.db.wedding.findUniqueOrThrow({
        where: { id: weddingId },
        select: { currency: true },
      }),
      // Given by an admin, or paid for; and not taken back or refunded.
      this.db.keepsakePurchase.findMany({
        where: {
          weddingId,
          revokedAt: null,
          OR: [
            { grantedByUserId: { not: null } },
            { transaction: { is: { status: 'paid' } } },
          ],
        },
        select: { design: true },
      }),
      this.db.keepsakePrice.findMany(),
    ]);
    const designPrices = prices.flatMap((p) =>
      isKeepsakeDesign(p.design) ? [{ ...p, design: p.design }] : [],
    );
    const priced = new Set(prices.map((p) => p.currency));
    const currency = priced.has(wedding.currency)
      ? wedding.currency
      : Constants.KEEPSAKE_FALLBACK_CURRENCY;
    const bought = new Set(purchases.map((p) => p.design));
    return {
      currency,
      designs: KEEPSAKE_DESIGNS.map((design) => {
        const price = priceOf(design, currency, designPrices);
        return { design, price, unlocked: price === 0 || bought.has(design) };
      }),
    };
  }

  async canMakeKeepsake(
    weddingId: string,
    design: KeepsakeDesign,
  ): Promise<boolean> {
    const { designs } = await this.keepsakeEntitlement(weddingId);
    return designs.find((d) => d.design === design)?.unlocked ?? false;
  }
}
