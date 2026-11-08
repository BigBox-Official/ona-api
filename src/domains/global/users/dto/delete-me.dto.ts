import { ApiProperty } from '@nestjs/swagger';
import { Equals } from 'class-validator';

export class DeleteMeDto {
  @ApiProperty({ enum: ['DELETE'] })
  @Equals('DELETE', { message: 'Type DELETE to confirm.' })
  confirm!: 'DELETE';
}
