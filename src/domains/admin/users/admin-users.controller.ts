import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { DeleteMeDto } from '@domains/global/users/dto/delete-me.dto';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminBaseController } from '../admin-base.controller';
import { SuspendDto } from '../dto/suspend.dto';
import { AdminUsersService } from './admin-users.service';
import { AdminUserFilterDto } from './dto/admin-user-filter.dto';
import { ChangeRoleDto } from './dto/change-role.dto';
import {
  AdminUserDetailEntity,
  AdminUserEntity,
  SignedOutEntity,
} from './entities/admin-user.entity';

@Controller('users')
export class AdminUsersController extends AdminBaseController {
  constructor(private readonly users: AdminUsersService) {
    super();
  }

  @Get()
  @ApiDoc({
    summary: 'Accounts, newest first',
    description:
      '`search` matches the name or email (any part, ignoring case), a phone number however it’s typed, or an exact account id.',
    type: AdminUserEntity,
    isArray: true,
    isPaginated: true,
  })
  list(@Query() filter: AdminUserFilterDto) {
    return this.users.list(filter);
  }

  @Get(':id')
  @ApiDoc({
    summary: 'One account: sign-in methods, devices and weddings',
    type: AdminUserDetailEntity,
  })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.detail(id);
  }

  @Patch(':id/role')
  @ApiDoc({
    summary: 'Make an account an admin, or a user again',
    description:
      'Not your own. Only an active account can be made an admin; it takes effect at their next token refresh. A demotion applies at once.',
    type: AdminUserDetailEntity,
  })
  changeRole(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeRoleDto,
  ) {
    return this.users.changeRole(admin, id, dto.role);
  }

  @Post(':id/suspend')
  @ApiDoc({
    summary: 'Suspend an account',
    description:
      'Signs out every device and refuses sign-in (`403 ACCOUNT_SUSPENDED`) until lifted. Their weddings carry on; suspend those separately. Not admins (demote first) or yourself. Sending it again updates the reason.',
    type: AdminUserDetailEntity,
  })
  suspend(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SuspendDto,
  ) {
    return this.users.suspend(admin, id, dto.reason);
  }

  @Delete(':id/suspend')
  @ApiDoc({
    summary: 'Lift a suspension',
    description: 'They can sign in again. Their old sessions stay signed out.',
    type: AdminUserDetailEntity,
  })
  unsuspend(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.users.unsuspend(admin, id);
  }

  @Post(':id/sign-out')
  @ApiDoc({
    summary: 'Sign an account out of every device',
    description: 'They can sign straight back in; suspend to stop that.',
    status: 200,
    type: SignedOutEntity,
  })
  signOut(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.users.signOut(admin, id);
  }

  @Delete(':id/sessions/:sessionId')
  @ApiDoc({ summary: 'Sign one device out', status: 204 })
  revokeSession(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ) {
    return this.users.revokeSession(admin, id, sessionId);
  }

  @Delete(':id')
  @ApiDoc({
    summary: 'Delete an account',
    description:
      'Exactly what `DELETE /me` does: signed out, owned weddings handed to the first co-host or taken offline, details purged after 30 days. Signing in within that time restores it, so suspend as well to keep someone out. Not admins or yourself. Body: `{ confirm: "DELETE" }`.',
    status: 204,
  })
  delete(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() _confirm: DeleteMeDto,
  ) {
    return this.users.delete(admin, id);
  }
}
