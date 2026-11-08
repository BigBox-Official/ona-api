import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class MergePartyDto {
  /** The party to keep. The one in the URL moves into it and is removed. */
  @ApiProperty({ description: 'The party to keep' })
  @IsUUID('all', { message: 'Pick the guest to keep.' })
  intoId!: string;
}
