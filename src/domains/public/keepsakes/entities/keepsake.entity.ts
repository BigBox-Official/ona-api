import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { KEEPSAKE_DESIGNS } from '@ona-domain/keepsake-designs';
import { KeepsakeStatus } from '@prisma-generated/client';

@ExposeSwagger()
export class KeepsakeEntity {
  @ApiProperty({ format: 'uuid', description: 'Poll with this' })
  jobId!: string;

  @ApiProperty({
    enum: KeepsakeStatus,
    enumName: 'KeepsakeStatus',
    description:
      'queued and making: poll again. ready: download it. failed: make it again. expired: the file was deleted (download window over, or guests deleted).',
  })
  status!: KeepsakeStatus;

  @ApiProperty({ enum: KEEPSAKE_DESIGNS, enumName: 'KeepsakeDesign' })
  design!: (typeof KEEPSAKE_DESIGNS)[number];

  @ApiPropertyOptional({ type: 'integer', nullable: true })
  pages?: number | null;

  @ApiPropertyOptional({ type: 'integer', nullable: true })
  bytes?: number | null;

  @ApiPropertyOptional({
    type: 'string',
    nullable: true,
    description: 'ready only: a signed link that works until expiresAt',
  })
  downloadUrl?: string | null;

  @ApiPropertyOptional({
    type: 'string',
    nullable: true,
    description:
      'ready only: the link to share, on the web app (`/d/{code}`). It works until expiresAt; the page asks `GET /public/keepsake-downloads/:code` for a fresh download.',
  })
  shareUrl?: string | null;

  @ApiPropertyOptional({
    type: 'string',
    format: 'date-time',
    nullable: true,
    description: 'When the download stops working and the file is deleted',
  })
  expiresAt?: Date | null;
}
