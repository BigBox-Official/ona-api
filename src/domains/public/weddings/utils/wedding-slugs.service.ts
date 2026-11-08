import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma-generated/client';
import { DatabaseService } from '@shared/database/database.service';
import { SLUG_MAX, slugProblem } from '@ona-domain/slug';
import { slugify } from '@utils/functions/slugify';

type Db = Pick<Prisma.TransactionClient, 'wedding' | 'slugAlias'>;

/** Wedding link names. A slug is taken if a wedding uses it now or used it before. */
@Injectable()
export class WeddingSlugsService {
  constructor(private readonly db: DatabaseService) {}

  /** Who holds a slug: a wedding's current one, or one it used before. */
  async holder(
    slug: string,
    db: Db = this.db,
  ): Promise<{ weddingId: string; alias: boolean } | null> {
    const wedding = await db.wedding.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (wedding) return { weddingId: wedding.id, alias: false };

    const alias = await db.slugAlias.findUnique({
      where: { slug },
      select: { weddingId: true },
    });
    return alias ? { weddingId: alias.weddingId, alias: true } : null;
  }

  /** "tolu-marco", then "tolu-marco-2" and so on. Names with no Latin letters get a random one. */
  async suggest(nameA: string, nameB: string): Promise<string> {
    const base = slugify(`${nameA} ${nameB}`)
      .slice(0, SLUG_MAX - 4)
      .replace(/-+$/, '');
    if (slugProblem(base)) return `wedding-${randomBytes(4).toString('hex')}`;

    let slug = base;
    for (let n = 2; await this.holder(slug); n++) slug = `${base}-${n}`;
    return slug;
  }
}
