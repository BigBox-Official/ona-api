import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

@ExposeSwagger()
export class SlugAvailabilityEntity {
  @ApiProperty({ example: 'tolu-marco' })
  slug!: string;

  @ApiProperty()
  available!: boolean;

  @ApiPropertyOptional({ description: 'Why not, and what to do' })
  message?: string;
}
