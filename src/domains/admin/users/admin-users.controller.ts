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
import { DeletionPreviewWeddingEntity } from '@domains/global/users/entities/deletion-preview.entity';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminBaseController } from '../admin-base.controller';
import { SuspendDto } from '../dto/suspend.dto';
import { AdminUsersService } from './admin-users.service';
import { AdminUserFilterDto } from './dto/admin-user-filter.dto';
import { ChangeRoleDto } from './dto/change-role.dto';
import {
  AdminUserDetailEntity,
  AdminUserEntity,
  RoleChangedEntity,
  SignedOutEntity,
  TemporaryPasswordEntity,
} from './entities/admin-user.entity';
import { Constants } from '@utils/constants/constants';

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
    description: `Not your own. Making an admin needs an active account with an email or phone (\`409 ADMIN_NEEDS_CONTACT\`) and returns \`temporaryPassword\` once: they sign in to ${Constants.APP_NAME} Admin with it, choose their own, then set up two-step. Removing an admin deletes their admin password and two-step set-up and ends their ${Constants.APP_NAME} Admin sessions at once; their app sign-in is untouched.`,
    type: RoleChangedEntity,
  })
  changeRole(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeRoleDto,
  ) {
    return this.users.changeRole(admin, id, dto.role);
  }

  @Post(':id/admin-password/reset')
  @ApiDoc({
    summary: 'Reset another admin’s password',
    description: `A new temporary password, returned once, and every ${Constants.APP_NAME} Admin session they have ends. Two-step stays set up. Not your own (\`409 CANNOT_ACT_ON_SELF\`); admins only (\`409 NOT_AN_ADMIN\`). Audit: \`user.admin_password_reset\`.`,
    status: 200,
    type: TemporaryPasswordEntity,
  })
  resetAdminPassword(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.users.resetAdminPassword(admin, id);
  }

  @Post(':id/admin-2fa/reset')
  @ApiDoc({
    summary: 'Reset another admin’s two-step sign-in',
    description: `For a lost phone and lost recovery codes: both stop working, their ${Constants.APP_NAME} Admin sessions end, and they set it up again at their next sign-in. Check it’s really them first. Not your own. Audit: \`user.admin_2fa_reset\`.`,
    status: 204,
  })
  resetTwoStep(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.users.resetTwoStep(admin, id);
  }

  @Get(':id/deletion-preview')
  @ApiDoc({
    summary: 'What deleting this account would do to each wedding',
    description:
      'The same as `GET /me/deletion-preview`, from the same rule `DELETE /admin/users/:id` uses: `transfers` (to `successorName`, the co-host who joined first), `offline`, or `leaves`.',
    type: DeletionPreviewWeddingEntity,
    isArray: true,
  })
  deletionPreview(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.deletionPreview(id);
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
