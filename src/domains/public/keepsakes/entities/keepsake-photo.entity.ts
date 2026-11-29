import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

@ExposeSwagger()
export class KeepsakePhotoEntity {
  @ApiProperty({
    format: 'uuid',
    description:
      'Send this as `photoId` when making a Signature keepsake. A new upload replaces the photo and gets a new id.',
  })
  photoId!: string;

  @ApiProperty({ type: 'integer', description: 'Pixels wide, once upright' })
  width!: number;

  @ApiProperty({ type: 'integer', description: 'Pixels tall, once upright' })
  height!: number;

  @ApiProperty({
    description:
      'Under 1200 px wide: it may look blurry in print. Show "This photo is small and may look blurry in print."',
  })
  lowRes!: boolean;

  @ApiProperty({
    description:
      'A small preview, as a signed link that works for an hour. Ask again for a fresh one.',
  })
  thumbnailUrl!: string;
}
