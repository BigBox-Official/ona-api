import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

@ExposeSwagger()
export class NudgeGroupEntity {
  @ApiProperty({
    description:
      'People (a person with two weddings counts twice, once per wedding) who reached this stage in the period.',
  })
  people!: number;

  @ApiProperty({
    description:
      'Of them, how many are no longer in the stage now (A: has a wedding; B: has a live invitation; C: has guests; D: has sent or had an open-link reply).',
  })
  movedOn!: number;
}

@ExposeSwagger()
export class NudgeSentEntity extends NudgeGroupEntity {
  @ApiProperty({ description: 'Emails actually sent.' })
  emails!: number;

  @ApiProperty({
    description:
      'People whose link opened the app or web app within 7 days of an email (`POST /me/came-back`).',
  })
  cameBackWithin7Days!: number;

  @ApiProperty({
    description:
      'People who turned "Tips and reminders" off (a stop link, or the setting).',
  })
  stopped!: number;
}

@ExposeSwagger()
export class NudgeAnswerCountEntity {
  @ApiProperty({ example: 'later' })
  answer!: string;

  @ApiProperty()
  count!: number;
}

@ExposeSwagger()
export class NudgeStageFunnelEntity {
  @ApiProperty({ enum: ['a', 'b', 'c', 'd'] })
  stage!: string;

  @ApiProperty({ type: NudgeSentEntity, description: 'Got emails.' })
  @Type(() => NudgeSentEntity)
  sent!: NudgeSentEntity;

  @ApiProperty({
    type: NudgeGroupEntity,
    description:
      'The 10% holdout: would have got them, got nothing. Compare `movedOn` rates.',
  })
  @Type(() => NudgeGroupEntity)
  holdout!: NudgeGroupEntity;

  @ApiProperty({
    type: NudgeAnswerCountEntity,
    isArray: true,
    description: 'Answers to the last email, by type.',
  })
  @Type(() => NudgeAnswerCountEntity)
  answers!: NudgeAnswerCountEntity[];
}

@ExposeSwagger()
export class NudgeFunnelEntity {
  @ApiProperty({
    description:
      'Whether the daily job is switched on (`NUDGES_ENABLED`). False with zero counts means off, not "nothing sent yet".',
  })
  enabled!: boolean;

  @ApiProperty()
  lastDays!: number;

  @ApiProperty({ type: NudgeStageFunnelEntity, isArray: true })
  @Type(() => NudgeStageFunnelEntity)
  stages!: NudgeStageFunnelEntity[];
}
