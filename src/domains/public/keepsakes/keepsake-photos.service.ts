import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { HttpException, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma-generated/client';
import sharp from 'sharp';
import { EntitlementsService } from '@domains/public/invitations/services/entitlements.service';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import { DatabaseService } from '@shared/database/database.service';
import { LoggerService } from '@shared/logger/logger.service';
import { FileStorage } from '@shared/storage/file-storage';
import { randomToken } from '@utils/functions/random-token';
import { sanitizeToClass } from '@utils/functions/serialization';
import { TimeHelpers } from '@utils/functions/time-utils';
import { KeepsakePhotoEntity } from './entities/keepsake-photo.entity';
import { keepsakeUnavailable } from './utils/keepsake-errors';

/** A photo narrower than this may look soft on a printed page. */
const LOW_RES_BELOW = 1200;
/** The copy in the PDF: as wide as a full-bleed A4 needs, kept near this size. */
const PRINT_WIDTH = 1800;
const PRINT_TARGET_BYTES = 350 * 1024;
const THUMBNAIL_WIDTH = 320;
/** Refuses an image that would take more memory than a 10 MB file should need. */
const MAX_PIXELS = 60_000_000;
const THUMBNAIL_LINK_HOURS = 1;

const noPhoto = () =>
  new NotFoundException({
    code: 'KEEPSAKE_PHOTO_NOT_FOUND',
    message: 'There’s no cover photo yet. Add one first.',
  });

/**
 * The Signature keepsake's cover photo (DESIGN §19.15): one per wedding, and
 * uploading again replaces it. The app crops and converts to JPEG on the phone;
 * the server accepts JPEG or PNG, turns it upright, strips every bit of
 * metadata (GPS especially), and keeps only a print copy and a thumbnail. The
 * original is never stored. Private files, deleted with the guest data.
 */
@Injectable()
export class KeepsakePhotosService {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
    private readonly entitlements: EntitlementsService,
    private readonly storage: FileStorage,
    private readonly logger: LoggerService,
  ) {}

  /**
   * Owner and co-hosts, only once the wedding has unlocked Signature (the
   * photo is for that design, and Ona keeps photos only for weddings that use
   * them; decided 20 Nov 2026), and on a past wedding, which is when the book
   * is made, until the guest details are deleted. Looking at and removing the
   * photo never need Signature, so one left after a refund can still be seen
   * and deleted; it stays until the retention purge, so unlocking again
   * doesn't lose it.
   */
  async upload(userId: string, weddingId: string, body: unknown) {
    await this.policy.wedding(userId, weddingId, 'keepsake', { read: true });
    const purged = await this.db.wedding.count({
      where: { id: weddingId, guestSummary: { not: Prisma.DbNull } },
    });
    if (purged) throw keepsakeUnavailable();
    // Before the image is looked at, so a refusal costs no processing.
    if (!(await this.entitlements.canMakeKeepsake(weddingId, 'signature'))) {
      throw new HttpException(
        {
          code: 'KEEPSAKE_LOCKED',
          message: 'Unlock Signature to add a cover photo.',
          field: 'design',
        },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }
    if (!Buffer.isBuffer(body) || !body.length) {
      throw new UnsupportedMediaTypeException({
        code: 'UNSUPPORTED_PHOTO',
        message: 'Send a JPEG or PNG photo.',
      });
    }

    const { print, thumbnail, width, height } = await this.process(body);
    const printKey = `keepsake-photo-${randomToken()}.jpg`;
    const thumbnailKey = `keepsake-photo-${randomToken()}-thumb.jpg`;
    await this.storage.put(printKey, print, { contentType: 'image/jpeg' });
    await this.storage.put(thumbnailKey, thumbnail, {
      contentType: 'image/jpeg',
    });

    // The new copies first, then the swap, then the old files: whatever fails
    // in between, a wedding never ends up pointing at a file that isn't there.
    let replaced: { printKey: string; thumbnailKey: string } | null = null;
    let row;
    try {
      row = await this.db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`keepsake-photo:${weddingId}`}, 0))`;
        const old = await tx.keepsakePhoto.findUnique({ where: { weddingId } });
        replaced = old
          ? { printKey: old.printKey, thumbnailKey: old.thumbnailKey }
          : null;
        if (old) await tx.keepsakePhoto.delete({ where: { weddingId } });
        const created = await tx.keepsakePhoto.create({
          data: {
            weddingId,
            printKey,
            thumbnailKey,
            width,
            height,
            lowRes: width < LOW_RES_BELOW,
            uploadedByUserId: userId,
          },
        });
        await tx.auditLog.create({
          data: {
            weddingId,
            actorUserId: userId,
            action: 'keepsake_photo',
            meta: { change: old ? 'replaced' : 'uploaded', width, height },
          },
        });
        return created;
      });
    } catch (error) {
      await this.storage.delete(printKey);
      await this.storage.delete(thumbnailKey);
      throw error;
    }
    if (replaced) await this.deleteFiles(replaced);
    return this.toEntity(row);
  }

  async get(userId: string, weddingId: string) {
    await this.policy.wedding(userId, weddingId, 'keepsake', { read: true });
    const row = await this.db.keepsakePhoto.findUnique({
      where: { weddingId },
    });
    if (!row) throw noPhoto();
    return this.toEntity(row);
  }

  async remove(userId: string, weddingId: string): Promise<void> {
    await this.policy.wedding(userId, weddingId, 'keepsake', { read: true });
    const row = await this.db.keepsakePhoto.findUnique({
      where: { weddingId },
    });
    if (!row) return;
    await this.db.$transaction(async (tx) => {
      await tx.keepsakePhoto.delete({ where: { weddingId } });
      await tx.auditLog.create({
        data: {
          weddingId,
          actorUserId: userId,
          action: 'keepsake_photo',
          meta: { change: 'removed' },
        },
      });
    });
    await this.deleteFiles(row);
  }

  /**
   * For a Signature keepsake request that names a photo: it must be the
   * wedding's current one. A replaced or removed photo is refused, so the book
   * never silently uses a different picture than the one the couple chose.
   */
  async assertCurrent(weddingId: string, photoId: string): Promise<void> {
    const row = await this.db.keepsakePhoto.findUnique({
      where: { weddingId },
    });
    if (!row) {
      throw new UnprocessableEntityException({
        code: 'KEEPSAKE_PHOTO_NOT_FOUND',
        message: 'That photo is gone. Add it again, or make the book without.',
        field: 'photoId',
      });
    }
    if (row.id !== photoId) {
      throw new ConflictException({
        code: 'KEEPSAKE_PHOTO_REPLACED',
        message: 'That photo was replaced. Use the new one.',
        field: 'photoId',
      });
    }
  }

  /** The print copy, for the PDF. Null if it can't be read. */
  async printCopy(weddingId: string): Promise<string | null> {
    const row = await this.db.keepsakePhoto.findUnique({
      where: { weddingId },
    });
    if (!row) return null;
    const bytes = await this.storage.get(row.printKey);
    if (!bytes) {
      this.logger.warn(
        `Keepsake photo file missing for wedding ${weddingId}`,
        KeepsakePhotosService.name,
      );
      return null;
    }
    return `data:image/jpeg;base64,${bytes.toString('base64')}`;
  }

  /** The retention purge, a wedding's removal: the photo goes with the guests. */
  async forgetWedding(weddingId: string): Promise<void> {
    const row = await this.db.keepsakePhoto.findUnique({
      where: { weddingId },
    });
    if (!row) return;
    await this.deleteFiles(row);
    await this.db.keepsakePhoto.delete({ where: { weddingId } });
  }

  private async deleteFiles(keys: { printKey: string; thumbnailKey: string }) {
    await this.storage.delete(keys.printKey);
    await this.storage.delete(keys.thumbnailKey);
  }

  /**
   * Upright, metadata stripped (sharp drops it unless asked to keep it),
   * flattened onto white if it has see-through parts, re-encoded as JPEG. The
   * print copy steps down in quality until it's near 350 KB.
   */
  private async process(input: Buffer) {
    let meta: sharp.Metadata;
    try {
      meta = await sharp(input, { limitInputPixels: MAX_PIXELS }).metadata();
    } catch {
      throw this.unreadable();
    }
    if (meta.format !== 'jpeg' && meta.format !== 'png') {
      throw new UnsupportedMediaTypeException({
        code: 'UNSUPPORTED_PHOTO',
        message: 'Send a JPEG or PNG photo.',
      });
    }
    if (!meta.width || !meta.height) throw this.unreadable();
    const sideways = (meta.orientation ?? 1) >= 5;
    const width = sideways ? meta.height : meta.width;
    const height = sideways ? meta.width : meta.height;

    try {
      const upright = () =>
        sharp(input, { limitInputPixels: MAX_PIXELS })
          .rotate()
          .flatten({ background: '#ffffff' });
      let print = Buffer.alloc(0);
      for (const quality of [82, 74, 66, 58, 50]) {
        print = await upright()
          .resize({ width: PRINT_WIDTH, withoutEnlargement: true })
          .jpeg({ quality, mozjpeg: true })
          .toBuffer();
        if (print.length <= PRINT_TARGET_BYTES) break;
      }
      const thumbnail = await upright()
        .resize({ width: THUMBNAIL_WIDTH, withoutEnlargement: true })
        .jpeg({ quality: 70, mozjpeg: true })
        .toBuffer();
      return { print, thumbnail, width, height };
    } catch {
      throw this.unreadable();
    }
  }

  private unreadable() {
    return new UnprocessableEntityException({
      code: 'UNREADABLE_PHOTO',
      message: 'We couldn’t read that photo. Try another one.',
    });
  }

  private async toEntity(row: {
    id: string;
    width: number;
    height: number;
    lowRes: boolean;
    thumbnailKey: string;
  }) {
    return sanitizeToClass(KeepsakePhotoEntity, {
      photoId: row.id,
      width: row.width,
      height: row.height,
      lowRes: row.lowRes,
      thumbnailUrl: await this.storage.downloadUrl(row.thumbnailKey, {
        expiresAt: new Date(
          Date.now() + TimeHelpers.hoursToMs(THUMBNAIL_LINK_HOURS),
        ),
        filename: 'cover-photo-preview.jpg',
      }),
    });
  }
}
