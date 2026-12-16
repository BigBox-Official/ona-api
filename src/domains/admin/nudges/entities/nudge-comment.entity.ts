import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

/** What someone wrote after "Something was confusing". Nothing says who. */
@ExposeSwagger()
export class NudgeCommentEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['a', 'b', 'c', 'd'] })
  stage!: string;

  @ApiProperty({
    description:
      'Free text from the public, up to 500 characters. Show it as plain text, never as markup or a link.',
  })
  detail!: string;

  @ApiProperty({ type: Date })
  answeredAt!: Date;
}
