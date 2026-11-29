import { Body, Controller, Ip, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { AuthTokensEntity } from '@domains/global/auth/entities/authorized-user.entity';
import { SessionsService } from '@domains/global/auth/services/sessions.service';
import { TimeHelpers } from '@utils/functions/time-utils';
import { AdminSignInService } from './admin-sign-in.service';
import {
  AdminRefreshDto,
  AdminSignInDto,
  ChallengeCodeDto,
  ChallengeDto,
  ChallengePasswordDto,
  ChallengeRecoveryDto,
} from './dto/admin-sign-in.dto';
import {
  AdminSessionTokensEntity,
  EnrolledEntity,
  RecoverySignInEntity,
  SignInChallengeEntity,
  TotpSetupEntity,
} from './entities/admin-sign-in.entity';
import { Constants } from '@utils/constants/constants';

// On top of the lockout, which counts failures; this counts every request.
const PER_MINUTE = { default: { limit: 10, ttl: TimeHelpers.minuteToMs(1) } };

/**
 * Ona Admin sign-in: email or phone and password, then an authenticator code.
 * The only way to get a session admin routes accept. Not behind
 * `AdminBaseController`: there's no session yet.
 */
@ApiTags('Admin sign-in')
@Controller('auth')
export class AdminSignInController {
  constructor(
    private readonly signIn: AdminSignInService,
    private readonly sessions: SessionsService,
  ) {}

  @IsPublic()
  @Throttle(PER_MINUTE)
  @Post('sign-in')
  @ApiDoc({
    summary: 'Sign in with email or phone and password',
    description:
      'A correct password returns the next step and a challenge, never tokens. Every failure is `401 INVALID_CREDENTIALS` (unknown account, not an admin, wrong or expired password). `403 ACCOUNT_SUSPENDED` only after a correct password. 5 failures for the same email or phone from one address: `429 SIGN_IN_LOCKED` with `retryAfter` (seconds).',
    status: 200,
    type: SignInChallengeEntity,
  })
  start(@Body() dto: AdminSignInDto, @Ip() ip: string) {
    return this.signIn.signIn(dto, ip);
  }

  @IsPublic()
  @Throttle(PER_MINUTE)
  @Post('sign-in/password')
  @ApiDoc({
    summary: 'First sign-in: replace the temporary password',
    description:
      'For `next: change_password`. Rules: at least 12 characters, not a common password, nothing from your name, email or phone (`422 WEAK_PASSWORD`, field `newPassword`). Returns the next step: `enroll`, or `totp` if two-step is already set up (after a reset).',
    status: 200,
    type: SignInChallengeEntity,
  })
  choosePassword(@Body() dto: ChallengePasswordDto) {
    return this.signIn.choosePassword(dto.challengeToken, dto.newPassword);
  }

  @IsPublic()
  @Throttle(PER_MINUTE)
  @Post('sign-in/totp/setup')
  @ApiDoc({
    summary: 'Set up the authenticator app',
    description:
      'For `next: enroll`. Returns the QR content and the key to type. Calling it again makes a new key; only the one confirmed counts.',
    status: 200,
    type: TotpSetupEntity,
  })
  setUp(@Body() dto: ChallengeDto) {
    return this.signIn.startEnrolment(dto.challengeToken);
  }

  @IsPublic()
  @Throttle(PER_MINUTE)
  @Post('sign-in/totp/confirm')
  @ApiDoc({
    summary: 'Confirm the authenticator with its code, and sign in',
    description:
      'Turns two-step sign-in on, returns 10 recovery codes (once) and the session. Wrong codes: `401 INVALID_CODE`, counted towards the lockout.',
    status: 200,
    type: EnrolledEntity,
  })
  confirm(@Body() dto: ChallengeCodeDto) {
    return this.signIn.confirmEnrolment(dto.challengeToken, dto.code);
  }

  @IsPublic()
  @Throttle(PER_MINUTE)
  @Post('sign-in/totp')
  @ApiDoc({
    summary: 'Finish signing in with the authenticator code',
    description:
      'For `next: totp`. Each code works once. Wrong codes: `401 INVALID_CODE`, counted towards the lockout. `401 SIGN_IN_EXPIRED` after 5 minutes: start again.',
    status: 200,
    type: AdminSessionTokensEntity,
  })
  verify(@Body() dto: ChallengeCodeDto) {
    return this.signIn.verifyCode(dto.challengeToken, dto.code);
  }

  @IsPublic()
  @Throttle(PER_MINUTE)
  @Post('sign-in/recovery')
  @ApiDoc({
    summary: 'Finish signing in with a recovery code',
    description:
      'For `next: totp` when the phone is lost. The code stops working, the admin is emailed and it’s audit-logged (`user.recovery_code_used`).',
    status: 200,
    type: RecoverySignInEntity,
  })
  recover(@Body() dto: ChallengeRecoveryDto) {
    return this.signIn.useRecoveryCode(dto.challengeToken, dto.recoveryCode);
  }

  @IsPublic()
  @Throttle({ default: { limit: 30, ttl: TimeHelpers.minuteToMs(1) } })
  @Post('refresh')
  @ApiDoc({
    summary: `Swap an ${Constants.APP_NAME} Admin refresh token`,
    description: `${Constants.APP_NAME} Admin sessions only (app sessions use \`/auth/refresh\`). Sessions end 12 hours after sign-in, or after 30 minutes without an admin request: then \`401 INVALID_REFRESH_TOKEN\`, sign in again.`,
    status: 200,
    type: AuthTokensEntity,
  })
  refresh(@Body() dto: AdminRefreshDto) {
    return this.sessions.refresh(dto.refresh, 'admin');
  }

  @ApiBearerAuth('access-token')
  @Post('sign-out')
  @ApiDoc({
    summary: `Sign out of ${Constants.APP_NAME} Admin`,
    status: 204,
    raw: true,
  })
  async signOut(@CurrentUser('sessionId') sessionId: string): Promise<void> {
    await this.sessions.revoke(sessionId);
  }
}
