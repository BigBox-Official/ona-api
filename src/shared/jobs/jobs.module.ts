import { Global, Module } from '@nestjs/common';
import { JobsService } from './jobs.service';
import { NotifyService } from './notify.service';

@Global()
@Module({
  providers: [JobsService, NotifyService],
  exports: [JobsService, NotifyService],
})
export class JobsModule {}
