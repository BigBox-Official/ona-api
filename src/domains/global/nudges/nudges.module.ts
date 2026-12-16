import { Module } from '@nestjs/common';
import { NudgesController } from './nudges.controller';
import { NudgesMeController } from './nudges-me.controller';
import { NudgesService } from './services/nudges.service';

@Module({
  controllers: [NudgesController, NudgesMeController],
  providers: [NudgesService],
  exports: [NudgesService],
})
export class NudgesModule {}
