import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class PartyInvitationParamsDto {
  @ApiProperty()
  @IsUUID()
  id!: string;

  @ApiProperty()
  @IsUUID()
  invitationId!: string;
}
