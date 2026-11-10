import { Injectable } from '@nestjs/common';

/** The paywall slot. Every wedding can publish in v1. */
@Injectable()
export class EntitlementsService {
  canPublish(_weddingId: string): Promise<boolean> {
    return Promise.resolve(true);
  }

  /** The keepsake may become a paid feature (DESIGN §19.15). */
  canMakeKeepsake(_weddingId: string): Promise<boolean> {
    return Promise.resolve(true);
  }
}
