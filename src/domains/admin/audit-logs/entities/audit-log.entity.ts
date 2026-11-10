import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { AuditAction } from '@prisma-generated/client';

@ExposeSwagger()
export class AuditLogEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: AuditAction, enumName: 'AuditAction' })
  action!: AuditAction;

  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'For admin actions: what, like "user.suspended"',
  })
  operation!: string | null;

  @ApiProperty({ type: 'string', format: 'uuid', nullable: true })
  weddingId!: string | null;

  @ApiProperty({
    type: 'string',
    nullable: true,
    description: '"Tolu & Marco", while the wedding exists',
  })
  weddingNames!: string | null;

  @ApiProperty({ type: 'string', format: 'uuid', nullable: true })
  actorUserId!: string | null;

  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'The actor’s account name, while it has one',
  })
  actorName!: string | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Depends on the action: an export’s preset and count, a merge’s parties, an admin action’s target and reason…',
  })
  @Transform(({ obj }: { obj: { meta?: unknown } }) => obj.meta ?? {})
  meta!: Record<string, unknown>;

  @ApiProperty()
  at!: Date;
}
