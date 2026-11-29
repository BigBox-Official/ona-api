import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  StreamableFile,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { TimeHelpers } from '@utils/functions/time-utils';
import { ApiTags } from '@nestjs/swagger';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { AllowPendingDeletion } from '@common/decorators/allow-pending-deletion/allow-pending-deletion.decorator';
import { AuthorizedUserEntity } from '@domains/global/auth/entities/authorized-user.entity';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import type { AuthUser } from '@utils/types/auth-user.type';
import {
  ConnectIdentityDto,
  ConnectIdentityParamsDto,
} from './dto/connect-identity.dto';
import { DeleteMeDto } from './dto/delete-me.dto';
import { UpdateMeDto } from './dto/update-me.dto';
import { IdentityEntity } from './entities/identity.entity';
import { SessionEntity } from './entities/session.entity';
import { UserEntity } from './entities/user.entity';
import { DeletionPreviewWeddingEntity } from './entities/deletion-preview.entity';
import { UsersService } from './users.service';

@ApiTags('Account')
@Controller('me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('export')
  @Throttle({ default: { limit: 5, ttl: TimeHelpers.hoursToMs(1) } })
  @ApiDoc({
    summary: 'Download everything',
    description:
      'A JSON file: the account, sign-in methods, devices, and every wedding with the guests you can see. Logged.',
    raw: true,
  })
  async export(@CurrentUser('id') userId: string) {
    const data = await this.users.exportAccount(userId);
    const date = new Date().toISOString().slice(0, 10);
    return new StreamableFile(Buffer.from(JSON.stringify(data, null, 2)), {
      type: 'application/json; charset=utf-8',
      disposition: `attachment; filename="ona-export-${date}.json"`,
    });
  }

  @Get()
  @AllowPendingDeletion()
  @ApiDoc({
    summary: 'Get my account',
    description:
      'Open to an account waiting to be deleted too: `pendingDeletion` says when it is wiped.',
    type: UserEntity,
  })
  getMe(@CurrentUser('id') userId: string) {
    return this.users.getMe(userId);
  }

  @Patch()
  @ApiDoc({
    summary: 'Update my account. Changing the phone needs a code.',
    type: UserEntity,
  })
  updateMe(@CurrentUser('id') userId: string, @Body() dto: UpdateMeDto) {
    return this.users.updateMe(userId, dto);
  }

  @Get('deletion-preview')
  @ApiDoc({
    summary: 'What deleting my account would do to each wedding',
    description:
      'For the confirmation screen: weddings going offline (with their invitation and guest counts), then those a co-host takes over (successorName), then those you help with. Uses the same rule as DELETE /me.',
    type: DeletionPreviewWeddingEntity,
    isArray: true,
  })
  deletionPreview(@CurrentUser('id') userId: string) {
    return this.users.deletionPreview(userId);
  }

  @Post('restore')
  @HttpCode(200)
  @AllowPendingDeletion()
  @ApiDoc({
    summary: 'Restore my deleted account',
    description:
      'For an account set to be deleted (signing in after deleting no longer restores it). Brings back the weddings that went offline with it, with their invitations live again. A wedding handed to a co-host stays theirs: this account is a co-host there. Returns a fresh session without the deletion mark, so the old tokens stop working. Safe to repeat.',
    type: AuthorizedUserEntity,
  })
  restoreMe(
    @CurrentUser('id') userId: string,
    @CurrentUser('sessionId') sessionId: string,
  ) {
    return this.users.restoreMe(userId, sessionId);
  }

  @Delete()
  @ApiDoc({ summary: 'Delete my account', status: 204, raw: true })
  async deleteMe(
    @CurrentUser('id') userId: string,
    @Body() _dto: DeleteMeDto,
  ): Promise<void> {
    await this.users.deleteMe(userId);
  }

  @Get('identities')
  @ApiDoc({
    summary: 'List my sign-in methods',
    type: IdentityEntity,
    isArray: true,
  })
  listIdentities(@CurrentUser('id') userId: string) {
    return this.users.listIdentities(userId);
  }

  @Post('identities/:provider')
  @ApiDoc({
    summary: 'Connect a sign-in method',
    status: 201,
    type: IdentityEntity,
    isArray: true,
  })
  connectIdentity(
    @CurrentUser('id') userId: string,
    @Param() { provider }: ConnectIdentityParamsDto,
    @Body() dto: ConnectIdentityDto,
  ) {
    return this.users.connectIdentity(userId, provider, dto);
  }

  // @Delete('identities/:id')
  // @ApiDoc({ summary: 'Disconnect a sign-in method', status: 204, raw: true })
  // async removeIdentity(
  //   @CurrentUser('id') userId: string,
  //   @Param('id', ParseUUIDPipe) id: string,
  // ): Promise<void> {
  //   /* For now, you can't remove identities */
  //   // await this.users.removeIdentity(userId, id);
  // }

  @Get('sessions')
  @ApiDoc({
    summary: 'List my signed-in devices',
    type: SessionEntity,
    isArray: true,
  })
  listSessions(@CurrentUser() user: AuthUser) {
    return this.users.listSessions(user);
  }

  @Delete('sessions/:id')
  @ApiDoc({ summary: 'Sign out a device', status: 204, raw: true })
  async revokeSession(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.users.revokeSession(userId, id);
  }
}
