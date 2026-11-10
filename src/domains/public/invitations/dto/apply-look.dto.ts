import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsUUID,
} from 'class-validator';
import { LOOK_FIELDS, type LookField } from '../utils/invitation-look';

/** "Use it for all N invitations": copies one invitation's look onto the rest. */
export class ApplyLookDto {
  @ApiProperty({ description: 'The invitation whose look the others take' })
  @IsUUID('all', { message: 'Choose the invitation to copy the look from.' })
  fromInvitationId!: string;

  @ApiProperty({ enum: LOOK_FIELDS, isArray: true, example: LOOK_FIELDS })
  @IsArray({ message: 'Choose what to copy.' })
  @ArrayMinSize(1, { message: 'Choose at least one thing to copy.' })
  @ArrayUnique({ message: 'Choose each thing once.' })
  @IsIn(LOOK_FIELDS, {
    each: true,
    message: `Choose from: ${LOOK_FIELDS.join(', ')}.`,
  })
  fields!: LookField[];
}
