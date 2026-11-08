import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, ValidateNested } from 'class-validator';
import { GuestPhoneField } from '@common/decorators/validation/guest-phone/guest-phone.decorator';
import type { PartySide } from '@ona-domain/guest-book';
import {
  AllowanceField,
  InvitationIdsField,
  MemberInputDto,
  MembersField,
  PartyEmailField,
  PartyNameField,
  PartySideField,
} from './party-fields';

/**
 * Edit guest. Fields left out stay as they are; null clears phone or email.
 * `members` and `invitationIds` replace the whole list when sent.
 */
export class UpdatePartyDto {
  @PartyNameField({ optional: true })
  name?: string;

  @GuestPhoneField()
  phone?: string | null;

  @PartyEmailField()
  email?: string | null;

  @PartySideField()
  side?: PartySide;

  @AllowanceField()
  allowance?: number;

  /** Members with an `id` are kept and updated, new ones added, missing ones removed. */
  @MembersField()
  @ValidateNested({ each: true })
  members?: MemberInputDto[];

  @InvitationIdsField()
  invitationIds?: string[];

  /** Confirms taking the party off events where they've already replied. */
  @ApiPropertyOptional({
    description:
      "Needed to take the party off an event they've replied to. Without it the request gets 409 REMOVES_REPLIES.",
  })
  @IsOptional()
  @IsBoolean()
  removeReplies?: boolean;
}
