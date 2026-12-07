import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

export const REINVITE_GUESTS = ['keep', 'remove'] as const;

export class ReinviteMemberDto {
  @ApiPropertyOptional({
    enum: REINVITE_GUESTS,
    enumName: 'ReinviteGuests',
    default: 'keep',
    description: 'What happens to the guests the removed account added',
  })
  @IsOptional()
  @IsIn(REINVITE_GUESTS, { message: 'Choose to keep or remove their guests.' })
  guests?: (typeof REINVITE_GUESTS)[number];
}
