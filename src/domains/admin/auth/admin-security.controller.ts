import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminBaseController } from '../admin-base.controller';
import { AdminSecurityService } from './admin-security.service';
import {
  ChangePasswordDto,
  CodeDto,
  PasswordAndCodeDto,
  PasswordCheckDto,
} from './dto/admin-sign-in.dto';
import {
  AdminSecurityEntity,
  RecoveryCodesEntity,
  TotpSetupEntity,
} from './entities/admin-sign-in.entity';
import { Constants } from '@utils/constants/constants';

/** The signed-in admin's own password and two-step set-up. */
@Controller('auth')
export class AdminSecurityController extends AdminBaseController {
  constructor(private readonly security: AdminSecurityService) {
    super();
  }

  @Get('security')
  @ApiDoc({
    summary: 'Your password and two-step sign-in',
    type: AdminSecurityEntity,
  })
  overview(@CurrentUser() admin: AuthUser) {
    return this.security.overview(admin);
  }

  @Post('password')
  @ApiDoc({
    summary: 'Change your password',
    description: `Wrong current password: \`422 WRONG_PASSWORD\` (field \`currentPassword\`). Rules as at first sign-in (\`422 WEAK_PASSWORD\`). Your other ${Constants.APP_NAME} Admin sessions are signed out; this one stays.`,
    status: 204,
    raw: true,
  })
  async changePassword(
    @CurrentUser() admin: AuthUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<void> {
    await this.security.changePassword(
      admin,
      dto.currentPassword,
      dto.newPassword,
    );
  }

  @Post('recovery-codes')
  @ApiDoc({
    summary: 'Get new recovery codes',
    description:
      'Needs your password and a current code. Returns 10 codes once; the old ones stop working.',
    status: 200,
    type: RecoveryCodesEntity,
  })
  recoveryCodes(
    @CurrentUser() admin: AuthUser,
    @Body() dto: PasswordAndCodeDto,
  ) {
    return this.security.newRecoveryCodes(admin, dto.password, dto.code);
  }

  @Post('totp/replace')
  @ApiDoc({
    summary: 'Move two-step sign-in to a new phone: get a new key',
    description:
      'Needs your password. The old phone keeps working until the new one is confirmed.',
    status: 200,
    type: TotpSetupEntity,
  })
  startReplacing(
    @CurrentUser() admin: AuthUser,
    @Body() dto: PasswordCheckDto,
  ) {
    return this.security.startReplacingPhone(admin, dto.password);
  }

  @Post('totp/replace/confirm')
  @ApiDoc({
    summary: 'Confirm the new phone with its code',
    description: 'The old phone stops working. Recovery codes are kept.',
    status: 204,
    raw: true,
  })
  async confirmReplacing(
    @CurrentUser() admin: AuthUser,
    @Body() dto: CodeDto,
  ): Promise<void> {
    await this.security.confirmReplacingPhone(admin, dto.code);
  }
}
