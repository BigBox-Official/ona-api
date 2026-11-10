import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { WeddingRole } from '@prisma-generated/client';

export type DeletionOutcome = 'transfers' | 'offline' | 'leaves';

/** What deleting the account does to one wedding (DESIGN §19.11). */
@ExposeSwagger()
export class DeletionPreviewWeddingEntity {
  @ApiProperty({ format: 'uuid' })
  weddingId!: string;

  @ApiProperty()
  nameA!: string;

  @ApiProperty()
  nameB!: string;

  @ApiProperty({ enum: WeddingRole, enumName: 'WeddingRole' })
  role!: WeddingRole;

  @ApiProperty({
    enum: ['transfers', 'offline', 'leaves'],
    description:
      'transfers: you own it and a co-host takes over (you become a co-host if you restore). offline: you own it and no co-host can take over, so its invitations stop working. leaves: you help with it; it carries on without you.',
  })
  outcome!: DeletionOutcome;

  @ApiPropertyOptional({
    type: 'string',
    nullable: true,
    description: 'transfers only: the co-host who takes over',
  })
  successorName?: string | null;

  @ApiPropertyOptional({
    description: 'offline only: invitations that go offline',
  })
  invitations?: number;

  @ApiPropertyOptional({
    description: 'offline only: of those, the ones guests can open now',
  })
  liveInvitations?: number;

  @ApiPropertyOptional({
    description: 'offline only: parties on the guest list',
  })
  parties?: number;
}
