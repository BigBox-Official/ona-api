import type { InvitationKind } from '@ona-domain/invitation-content';
import {
  EventDateField,
  EventKindField,
  EventNameField,
  NoDateYetField,
  TimeZoneField,
} from '@common/decorators/validation/event-fields';

export class CreateInvitationDto {
  @EventKindField()
  kind!: InvitationKind;

  @EventNameField()
  name?: string;

  @EventDateField()
  date?: string;

  @NoDateYetField()
  noDateYet?: boolean;

  /** Defaults to the wedding's. */
  @TimeZoneField({ optional: true })
  timezone?: string;
}
