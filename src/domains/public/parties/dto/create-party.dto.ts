import { ValidateNested } from 'class-validator';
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

/** One guest, from the Add guest form. */
export class CreatePartyDto {
  @PartyNameField()
  name!: string;

  @GuestPhoneField()
  phone?: string | null;

  @PartyEmailField()
  email?: string | null;

  /** Defaults to both. */
  @PartySideField()
  side?: PartySide;

  /** Defaults to the first event's default plus-ones. */
  @AllowanceField()
  allowance?: number;

  /** Defaults to the main guest, named like the party. */
  @MembersField()
  @ValidateNested({ each: true })
  members?: MemberInputDto[];

  @InvitationIdsField()
  invitationIds?: string[];
}
