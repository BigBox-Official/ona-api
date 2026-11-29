import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

@ExposeSwagger()
export class NoteCardEntity {
  @ApiProperty({ enum: ['image/png'] })
  contentType!: 'image/png';

  @ApiProperty({
    type: 'integer',
    description:
      'Pixels wide (9 : 16, made for a phone screen or a WhatsApp status)',
  })
  width!: number;

  @ApiProperty({ type: 'integer', description: 'Pixels tall' })
  height!: number;

  @ApiProperty({
    description:
      'The picture, base64. Nothing is stored on our side: turn it into a file for the share sheet or save-to-photos, and ask again for another.',
  })
  base64!: string;
}
