import { Module } from '@nestjs/common';
import { AuthModule } from '@domains/global/auth/auth.module';
import { UsersModule } from '@domains/global/users/users.module';
import { AdminSharedModule } from '../admin-shared.module';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';

@Module({
  imports: [AdminSharedModule, AuthModule, UsersModule],
  controllers: [AdminUsersController],
  providers: [AdminUsersService],
})
export class AdminUsersModule {}
